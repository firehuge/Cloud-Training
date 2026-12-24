import http from 'node:http';
import { GCP } from './config.js';
import { caFile, openDoor } from './proxy-door.js';

/**
 * Terraform and gcloud keep using the real Google host names, such as compute.googleapis.com. HTTPS_PROXY sends
 * them here, on localhost only (see proxy-door.js). The gateway passes requests on to the simulator, keeps every
 * workspace inside its own project, and adds the few things the simulator does not have: the token check that
 * gcloud makes, the list of projects, and Compute Engine's batch address, which gcloud uses for many commands.
 */
const APIS = ['bigquery', 'cloudbilling', 'cloudfunctions', 'cloudkms', 'cloudresourcemanager', 'cloudscheduler', 'cloudtasks', 'compute', 'container', 'dns', 'eventarc', 'iam', 'iamcredentials', 'logging', 'monitoring', 'oauth2', 'pubsub', 'run', 'secretmanager', 'serviceusage', 'sqladmin', 'storage', 'www'];
// Certificates allow a * only for a whole label, and *.googleapis.com also covers us-central1-run.googleapis.com.
const HOST = new RegExp(`^(?:${APIS.join('|')}|[a-z]+-[a-z]+\\d+-run)\\.googleapis\\.com$`);
export const allowedHost = (host) => HOST.test(host);

let port = 0;
export const GCP_CA_FILE = caFile('gcp-gateway');
/** The user name in the proxy address tells the gateway which project a command may touch. */
export const gcpProxyUrl = (project) => `http://${project}:x@127.0.0.1:${port}`;

const reply = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
const refuse = (status, reason, message) => ({ status, body: { error: { code: status, message, status: reason, errors: [{ message, domain: 'global', reason: status === 404 ? 'notFound' : 'forbidden' }] } } });

// ---------- who may touch what ----------
/** Public images live in Google's own projects. Everyone may read them. */
const IMAGES = ['debian-cloud', 'ubuntu-os-cloud', 'rocky-linux-cloud', 'centos-cloud', 'cos-cloud'];
const numbers = new Map();
/** The simulator gives each project a number. Google's APIs accept it wherever they accept the project ID. */
export async function projectNumber(project) {
  if (!numbers.has(project)) {
    const r = await fetch(`${GCP.url}/v1/projects/${project}`, { signal: AbortSignal.timeout(5000) }), n = r.ok && (await r.json()).projectNumber;
    if (!n) return ''; if (numbers.size > 5000) numbers.clear(); numbers.set(project, String(n));
  }
  return numbers.get(project);
}
const decoded = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** Every project a request names, in its address or its JSON text. */
export function projectsIn(url, text = '') {
  const [route, query = ''] = url.split('?'), path = decoded(route), out = new Set();
  // Object names may contain anything, so in Cloud Storage addresses only the query can name a project.
  if (!/^\/(?:(?:upload|download|batch)\/)?storage\/v1\//.test(path)) for (const [, p] of path.matchAll(/(?:^|\/)projects\/([^/:?]+)/g)) out.add(p);
  for (const [k, v] of new URLSearchParams(query)) { if (['project', 'userProject', 'projectId'].includes(k)) out.add(v); for (const [, p] of v.matchAll(/(?:^|\/)projects\/([^/:?]+)/g)) out.add(p); }
  for (const [, p] of text.matchAll(/(?:"|\/)projects\/([a-z0-9-]+)(?=[/"])/g)) out.add(p);
  return [...out];
}
const bucketsIn = (url) => [...url.split('?')[0].matchAll(/\/b\/([^/]+)/g)].map((m) => decoded(m[1]));
const owned = new Map();
/** Bucket names are global, so check that this one is in the caller's project. */
async function ownsBucket(project, bucket) {
  const key = `${project}/${bucket}`; if (Date.now() - (owned.get(key) || 0) < 10_000) return true;
  const r = await fetch(`${GCP.url}/storage/v1/b?project=${project}&maxResults=1000`, { signal: AbortSignal.timeout(5000) });
  const ok = r.ok && ((await r.json()).items || []).some((b) => b.name === bucket);
  if (ok) { if (owned.size > 5000) owned.clear(); owned.set(key, Date.now()); }
  return ok;
}
async function refusal(project, host, method, url, text) {
  for (const p of projectsIn(url, text)) {
    if (p === project || (IMAGES.includes(p) && (method === 'GET' ? host.startsWith('compute') : text))) continue;
    if (p === '-') { if (projectOf(/serviceAccounts\/([^/:?]+)/.exec(decoded(url))?.[1]) === project) continue; } else if (/^\d+$/.test(p) && p === await projectNumber(project)) continue;
    return refuse(403, 'PERMISSION_DENIED', `Permission denied on resource project ${p}. Your simulated project is ${project}.`);
  }
  const path = decoded(url.split('?')[0]), xml = host.startsWith('storage') && !/^\/(?:(?:upload|download|batch|resumable)\/|storage\/v1)/.test(path) && path.split('/')[1];
  if (/^\/(?:(?:upload|download)\/)?storage\/v1\/b(?:\/|$)/.test(path) || xml) for (const b of xml ? [xml] : bucketsIn(url)) if (!(await ownsBucket(project, b))) return refuse(404, 'NOT_FOUND', `The specified bucket does not exist: ${b}`);
  if (host.startsWith('cloudresourcemanager') && method !== 'GET' && /^\/v\d+\/projects(?:\/[^/:]+)?$/.test(path)) return refuse(403, 'PERMISSION_DENIED', 'Every workspace has one simulated project, so projects cannot be created, changed or deleted here.');
  return null;
}
/** Service account addresses name their project: NAME@PROJECT.iam.gserviceaccount.com */
const projectOf = (email) => /^[^@]+@([^.]+)\.iam\.gserviceaccount\.com$/.exec(email || '')?.[1] || '';

// ---------- passing requests on ----------
const MAX = 1_000_000;
async function readBody(req, limit) {
  const parts = []; let size = 0;
  for await (const c of req) { if ((size += c.length) > limit) return null; parts.push(c); }
  return Buffer.concat(parts);
}
/** Things that the simulator does not answer the way gcloud expects. */
async function own(project, host, method, url) {
  const path = decoded(url.split('?')[0]);
  if (host.startsWith('oauth2') || (host.startsWith('www') && /^\/oauth2\//.test(path))) return /tokeninfo$/.test(path) ? { status: 200, body: { email: GCP.user, email_verified: 'true', expires_in: '3599', scope: 'https://www.googleapis.com/auth/cloud-platform' } } : refuse(404, 'NOT_FOUND', 'Not part of the simulator.');
  if (host.startsWith('cloudresourcemanager') && method === 'GET' && /^\/v1\/projects\/?$/.test(path)) { const r = await fetch(`${GCP.url}/v1/projects/${project}`); return { status: 200, body: { projects: r.ok ? [await r.json()] : [] } }; }
  // Managed folders are not simulated, and no bucket has any. gcloud asks for them when it deletes a bucket.
  if (method === 'GET' && /^\/storage\/v1\/b\/[^/]+\/managedFolders\/?$/.test(path)) return { status: 200, body: { kind: 'storage#managedFolders', items: [] } };
  return null;
}
/**
 * gcloud reads a policy etag as bytes and writes it back in URL-safe base64 (- and _ instead of + and /).
 * The simulator compares etags as text, so put the standard alphabet back on requests that write a policy.
 */
export const standardEtags = (text) => text.replace(/("etag"\s*:\s*")([^"]*)(")/g, (_, a, e, b) => a + e.replaceAll('-', '+').replaceAll('_', '/') + b);
const ask = (host, { method, url, headers = {}, text = '' }) => new Promise((resolve, reject) => {
  const r = http.request(GCP.url + url, { method, headers: { 'content-type': 'application/json', ...headers, host, 'content-length': Buffer.byteLength(text) } }, (a) => { const parts = []; a.on('data', (d) => parts.push(d)); a.on('end', () => resolve({ status: a.statusCode, headers: a.headers, text: Buffer.concat(parts).toString() })); a.on('error', reject); });
  r.on('error', reject); r.setTimeout(60_000, () => r.destroy(new Error('timeout'))); r.end(text);
});

/** Google checks files and secrets with this checksum, and the clients check that Google did. */
export function crc32c(bytes) { let c = 0xffffffff; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
const NEW_RULE = /^\/compute\/v1\/projects\/[^/]+\/(?:global|regions\/[^/]+)\/forwardingRules(?:\?|$)/, ENDPOINTS = /\/listNetworkEndpoints(?:\?|$)/, ADD_VERSION = /\/secrets\/[^/]+:addVersion(?:\?|$)/;
const EVERYWHERE = /^(\/compute\/v1\/projects\/[^/]+)\/aggregated\/(addresses|backendServices|forwardingRules|healthChecks|targetHttpProxies|urlMaps)(\?.*)?$/;
const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
/**
 * Answers that differ from Google's in a way that breaks Terraform or gcloud:
 * - A forwarding rule without a protocol uses TCP.
 * - gcloud names the image of a new VM or disk by its family view. The simulator knows families by the older address.
 * - Compute changes are finished at once here, so say so. Otherwise Terraform waits 10 seconds before it looks again.
 * - The servers in an endpoint group are listed by name, not by full address.
 * - "Everywhere" lists include the global resources, not only those in regions and zones.
 * - A new secret version says that its checksum was checked, so do that check.
 */
const mended = (host, method, url) => (host.startsWith('compute') && (!['GET', 'HEAD'].includes(method) || EVERYWHERE.test(url))) || ADD_VERSION.test(url);
async function askMended(host, q) {
  if (host.startsWith('compute') && q.method === 'POST') q = { ...q, text: q.text?.replace(/\/zones\/[\w-]+\/imageFamilyViews\/([\w-]+)/g, '/global/images/family/$1') };
  let sent = q.text && parsed(q.text);
  if (sent && q.method === 'POST' && NEW_RULE.test(q.url) && !sent.IPProtocol) q = { ...q, text: JSON.stringify({ ...sent, IPProtocol: 'TCP' }) };
  if (ADD_VERSION.test(q.url) && sent?.payload?.dataCrc32c !== undefined) {
    if (String(crc32c(Buffer.from(sent.payload.data || '', 'base64'))) !== String(sent.payload.dataCrc32c)) return { status: 400, headers: {}, text: JSON.stringify(refuse(400, 'INVALID_ARGUMENT', 'The checksum does not match the data.').body) };
  } else sent = null;
  const a = await ask(host, q); let got = a.status < 300 && mended(host, q.method, q.url) ? parsed(a.text) : null; if (!got) return a;
  if (sent) got.clientSpecifiedPayloadChecksum = true;
  if (ENDPOINTS.test(q.url)) for (const x of got.items || []) if (x.networkEndpoint?.instance) x.networkEndpoint.instance = x.networkEndpoint.instance.split('/').pop();
  const [, base, kind, query = ''] = q.method === 'GET' && EVERYWHERE.exec(q.url) || [];
  if (kind && !got.items?.global) { const all = await ask(host, { method: 'GET', url: `${base}/global/${kind}${query}` }), items = all.status === 200 && parsed(all.text)?.items; if (items?.length) got.items = { ...got.items, global: { [kind]: items } }; }
  for (let i = 0; i < 50 && got.kind === 'compute#operation' && got.status !== 'DONE'; i++) {
    const path = got.selfLink?.replace(/^https?:\/\/[^/]+/, ''), next = path && await ask(host, { method: 'GET', url: path }), op = next?.status === 200 && parsed(next.text);
    if (!op) break; got = op; if (op.status !== 'DONE') await new Promise((r) => setTimeout(r, 20));
  }
  return { ...a, text: JSON.stringify(got) };
}

/** Splits a multipart/mixed batch into its requests. Each part holds one HTTP request as text. */
export function readBatch(type, text) {
  const mark = /boundary="?([^";]+)"?/i.exec(type || '')?.[1]; if (!mark) return null;
  return text.split(`--${mark}`).slice(1).filter((p) => !/^--\s*$/.test(p)).map((part) => {
    const [head, inner = '', ...rest] = part.replace(/^\r?\n/, '').split(/\r?\n\r?\n/), id = /^content-id:\s*<?([^>\r\n]*)>?/im.exec(head)?.[1] || '';
    const [line, ...lines] = inner.split(/\r?\n/), [method = '', target = ''] = line.split(' ');
    const headers = Object.fromEntries(lines.map((l) => /^([\w-]+):\s*(.*)$/.exec(l)).filter((m) => m && /^(accept|content-type|if-match|x-goog-[\w-]+)$/i.test(m[1])).map((m) => [m[1].toLowerCase(), m[2]]));
    return { id, method, url: target.replace(/^https?:\/\/[^/]+/i, ''), headers, text: rest.join('\r\n\r\n').trim() };
  }).filter((p) => p.url.startsWith('/'));
}
async function batch(project, host, req, res) {
  const body = await readBody(req, MAX), parts = body && readBatch(req.headers['content-type'], body.toString());
  if (!parts?.length || parts.length > 1000) { const no = refuse(400, 'INVALID_ARGUMENT', 'The batch request could not be read.'); return reply(res, no.status, no.body); }
  const mark = 'batch_cloud_simulator', out = [];
  for (const p of parts) {
    if (/:setIamPolicy(?:\?|$)/.test(p.url)) p.text = standardEtags(p.text);
    const no = await refusal(project, host, p.method, p.url, p.text), a = no ? { status: no.status, text: JSON.stringify(no.body), headers: {} } : await askMended(host, p);
    out.push(`--${mark}\r\nContent-Type: application/http\r\nContent-ID: <response-${p.id}>\r\n\r\nHTTP/1.1 ${a.status} ${http.STATUS_CODES[a.status] || ''}\r\nContent-Type: application/json; charset=UTF-8\r\n${a.headers.etag ? `ETag: ${a.headers.etag}\r\n` : ''}Content-Length: ${Buffer.byteLength(a.text)}\r\n\r\n${a.text}\r\n`);
  }
  res.writeHead(200, { 'content-type': `multipart/mixed; boundary=${mark}` }); res.end(out.join('') + `--${mark}--\r\n`);
}

async function forward(req, res, project) {
  const host = req.headers.host?.replace(/:443$/, '').toLowerCase() || '', { method, url } = req;
  if (!allowedHost(host)) { const no = refuse(403, 'PERMISSION_DENIED', 'This address is not part of the simulator.'); return reply(res, no.status, no.body); }
  if (method === 'POST' && /^\/batch\/compute\//.test(url)) return batch(project, host, req, res);
  const files = /^\/(?:upload|download|resumable)\//.test(url) || /^\/storage\/v1\/b\/[^/]+\/o\//.test(url) || (host.startsWith('storage') && !/^\/(?:batch\/)?storage\/v1/.test(url));
  // The simulator would run a storage batch without asking whose buckets are in it.
  if (/^\/batch\//.test(url)) { const no = refuse(404, 'NOT_FOUND', 'Batch requests are not part of the simulator for this service.'); return reply(res, no.status, no.body); }
  let body = null;
  if (!files && !['GET', 'HEAD'].includes(method)) { body = await readBody(req, MAX); if (!body) { const no = refuse(413, 'INVALID_ARGUMENT', 'The request is too large.'); return reply(res, no.status, no.body); } }
  const answer = await refusal(project, host, method, url, body?.toString() || '') || await own(project, host, method, url);
  if (answer) { req.resume(); return reply(res, answer.status, answer.body); }
  if (mended(host, method, url)) {
    const a = await askMended(host, { method, url, text: body?.toString() || '', headers: { 'content-type': req.headers['content-type'] || 'application/json' } });
    res.writeHead(a.status, { 'content-type': a.headers['content-type'] || 'application/json', 'content-length': Buffer.byteLength(a.text), ...(a.headers.etag ? { etag: a.headers.etag } : {}) }); return res.end(a.text);
  }
  if (body && /:setIamPolicy(?:\?|$)/.test(url)) body = Buffer.from(standardEtags(body.toString()));
  const headers = { ...req.headers, host }; if (body) { delete headers['transfer-encoding']; headers['content-length'] = body.length; }
  const up = http.request(GCP.url + url, { method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
  up.on('error', () => (res.headersSent ? res.destroy() : down(res)));
  res.on('close', () => up.destroy());
  if (body) up.end(body); else req.pipe(up);
}
const down = (res) => { const no = refuse(503, 'UNAVAILABLE', 'The simulated Google Cloud engine did not answer.'); reply(res, no.status, no.body); };

export async function startGcpGateway() {
  port = await openDoor({ folder: 'gcp-gateway', title: 'Cloud Simulator Google Cloud gateway', names: ['*.googleapis.com'], first: 'googleapis.com', cloud: 'Google', allowed: allowedHost, handle: forward, crashed: down });
  return port;
}
