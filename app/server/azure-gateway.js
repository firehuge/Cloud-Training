import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { AZURE, DATA_DIR } from './config.js';
import { inCidr, parseCidr } from '../public/cidr.js';

/**
 * Terraform and the Azure CLI keep using real Azure host names, such as management.azure.com and
 * <vault>.vault.azure.net. HTTPS_PROXY sends them here, on localhost only. The gateway answers those names
 * with its own certificate, passes the request on to the simulator, and refuses every other address. So the
 * learner's code needs no changes, nothing needs DNS, and no Azure command can reach the internet.
 */
const ARM = ['management.azure.com', 'management.core.windows.net'], LOGIN = ['login.microsoftonline.com', 'graph.microsoft.com'];
const DATA = /^([a-z0-9-]+)\.(vault\.azure\.net|(?:blob|queue|table|dfs)\.core\.windows\.net)$/;
const NAMES = [...ARM, ...LOGIN, '*.vault.azure.net', ...['blob', 'queue', 'table', 'dfs'].map((s) => `*.${s}.core.windows.net`)];
export const allowedHost = (host) => [...ARM, ...LOGIN].includes(host) || DATA.test(host);

/** Which subscription a management path is about, or null. */
export const subscriptionOf = (url) => /^\/subscriptions\/([^/?]+)/i.exec(url)?.[1].toLowerCase() || null;

let port = 0;
export const CA_FILE = path.join(DATA_DIR, 'azure-gateway', 'ca-bundle.pem');
/** The user name in the proxy address tells the gateway whose subscription a command may touch. */
export const proxyUrl = (subscription) => `http://${subscription}:x@127.0.0.1:${port}`;

function certificate() {
  const dir = path.dirname(CA_FILE), f = (n) => path.join(dir, n);
  if (!fs.existsSync(f('done'))) {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' }), key = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
    fs.writeFileSync(f('ext'), `subjectAltName=${NAMES.map((n) => 'DNS:' + n).join(',')}\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n`);
    ssl('req', '-x509', ...key, '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '3650', '-subj', '/CN=Cloud Simulator Azure gateway', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
    ssl('req', ...key, '-keyout', 'leaf.key', '-out', 'leaf.csr', '-subj', '/CN=management.azure.com');
    ssl('x509', '-req', '-in', 'leaf.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', String(Date.now()), '-days', '3649', '-extfile', 'ext', '-out', 'leaf.pem');
    // Only this certificate is trusted by the Azure commands: there is no real host they should ever reach.
    fs.copyFileSync(f('ca.pem'), CA_FILE); fs.rmSync(f('ca.key')); fs.writeFileSync(f('done'), '');
  }
  return { key: fs.readFileSync(f('leaf.key')), cert: fs.readFileSync(f('leaf.pem')) };
}

const armError = (res, status, code, message) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { code, message } })); };
const owned = new Map();
/** Storage accounts and vaults have global names, so check that this one is in the caller's subscription. */
async function owns(sub, name, vault) {
  const key = `${sub}/${vault}/${name}`; if (Date.now() - (owned.get(key) || 0) < 10_000) return true;
  const r = await fetch(`${AZURE.url}/subscriptions/${sub}/providers/${vault ? 'Microsoft.KeyVault/vaults' : 'Microsoft.Storage/storageAccounts'}?api-version=2023-01-01`);
  const ok = r.ok && ((await r.json()).value || []).some((x) => x.name.toLowerCase() === name);
  if (ok) { if (owned.size > 5000) owned.clear(); owned.set(key, Date.now()); }
  return ok;
}

const ADDRESSED = /^(\/subscriptions\/[^/]+)\/resourceGroups\/[^/]+\/providers\/Microsoft\.Network\/(publicIPAddresses|networkInterfaces)\/[^/?]+(?=\?|$)/i;
const ipText = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
const promised = new Map(), queues = new Map();
/** The simulator gives every network card 10.0.0.4 and every public IP 20.0.0.4. Azure hands out free addresses, so do that here. */
async function addAddresses(url, body) {
  const [id, base, type] = ADDRESSED.exec(url), key = id.toLowerCase(), read = async (p) => { const r = await fetch(`${AZURE.url}${p}?api-version=2024-05-01`); return r.ok ? r.json() : null; };
  const old = await read(id);
  if (/^public/i.test(type)) {
    const h = createHash('sha256').update(key).digest();
    body.properties = { ...body.properties, ipAddress: old?.properties?.ipAddress || `20.${40 + (h[0] % 80)}.${h[1]}.${1 + (h[2] % 254)}` };
    return body;
  }
  const others = ((await read(`${base}/providers/Microsoft.Network/networkInterfaces`))?.value || []).filter((n) => n.id.toLowerCase() !== key);
  const configs = (n) => (n?.properties?.ipConfigurations || []).map((c) => c.properties || {}), low = (s) => String(s?.id || '').toLowerCase();
  const used = new Set();
  for (const n of others) for (const c of configs(n)) used.add(`${low(c.subnet)} ${c.privateIPAddress}`);
  for (const [k, p] of promised) if (Date.now() - p.at > 60_000) promised.delete(k); else if (k !== key) for (const x of p.taken) used.add(x);
  const taken = [];
  for (const [i, c] of configs(body).entries()) {
    const subnet = low(c.subnet), had = configs(old)[i], home = (await read(c.subnet?.id))?.properties, range = parseCidr(home?.addressPrefix || home?.addressPrefixes?.[0] || '');
    if (!range || /^static$/i.test(c.privateIPAllocationMethod)) continue;
    if (had && low(had.subnet) === subnet && inCidr(had.privateIPAddress, `${ipText(range.base)}/${range.prefix}`)) c.privateIPAddress = had.privateIPAddress;
    // Azure keeps the first four addresses and the last one of every subnet for itself.
    else for (let n = range.base + 4; n < range.base + 2 ** (32 - range.prefix) - 1; n++) if (!used.has(`${subnet} ${ipText(n)}`)) { c.privateIPAddress = ipText(n); break; }
    used.add(`${subnet} ${c.privateIPAddress}`); taken.push(`${subnet} ${c.privateIPAddress}`);
  }
  promised.set(key, { at: Date.now(), taken });
  return body;
}
/** One at a time per subscription: Terraform creates several cards at once and they must not share an address. */
function queued(sub, work) { const p = (queues.get(sub) || Promise.resolve()).then(work, work); queues.set(sub, p.catch(() => {})); return p; }

/** The simulator answers every directory search with the same made-up app. The Azure CLI needs the managed identity the learner named. */
async function identity(sub, url) {
  const id = /servicePrincipalNames\/any\(c:c eq '([0-9a-f-]{36})'\)/i.exec(decodeURIComponent(url.replaceAll('+', ' ')))?.[1].toLowerCase(); if (!id) return null;
  const r = await fetch(`${AZURE.url}/subscriptions/${sub}/providers/Microsoft.ManagedIdentity/userAssignedIdentities?api-version=2023-01-31`);
  const x = r.ok && ((await r.json()).value || []).find((i) => [i.properties?.principalId, i.properties?.clientId].some((v) => v?.toLowerCase() === id));
  return x ? { id: x.properties.principalId, appId: x.properties.clientId, displayName: x.name, servicePrincipalType: 'ManagedIdentity', servicePrincipalNames: [x.properties.clientId] } : null;
}

async function forward(req, res) {
  const host = req.headers.host?.replace(/:443$/, '').toLowerCase() || '', sub = req.socket.subscription, data = DATA.exec(host);
  if (!allowedHost(host)) return armError(res, 403, 'Forbidden', 'This address is not part of the simulator.');
  if (ARM.includes(host)) {
    const asked = subscriptionOf(req.url);
    if (asked && asked !== sub) return armError(res, 404, 'SubscriptionNotFound', `The subscription '${asked}' could not be found.`);
    if (/^\/subscriptions\/?(\?|$)/i.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ value: [subscription(sub)] })); }
  }
  if (host === 'graph.microsoft.com' && req.method === 'GET' && /^\/v1\.0\/servicePrincipals\?/i.test(req.url)) {
    let who = null; try { who = await identity(sub, req.url); } catch { /* not a search we understand, so the simulator answers it */ }
    if (who) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ value: [who] })); }
  }
  if (data && !(await owns(sub, data[1], data[2].startsWith('vault')))) return armError(res, 404, 'ResourceNotFound', `${host} does not exist in this simulated subscription.`);
  let body = null; const headers = { ...req.headers, host, 'x-forwarded-proto': 'https' };
  if (req.method === 'PUT' && ARM.includes(host) && ADDRESSED.test(req.url)) {
    const parts = []; let size = 0; for await (const c of req) { parts.push(c); if ((size += c.length) > 1_000_000) return armError(res, 413, 'RequestTooLarge', 'The request is too large.'); }
    let json = null; body = Buffer.concat(parts); try { json = JSON.parse(body); } catch { /* the simulator explains what is wrong with it */ }
    if (json) body = Buffer.from(JSON.stringify(await queued(sub, () => addAddresses(req.url, json))));
    delete headers['transfer-encoding']; headers['content-length'] = body.length;
  }
  const up = http.request(AZURE.url + req.url, { method: req.method, headers }, (r) => {
    const headers = { ...r.headers };
    // Real Azure takes a while to build things, so clients wait at least 10 seconds before they check. Here it
    // is instant. The second header is the one HashiCorp's own Azure SDK reads to skip that wait.
    if (ARM.includes(host)) { headers['x-go-azure-sdk-skip-polling-delay'] = 'true'; if (r.statusCode === 202 || r.headers['azure-asyncoperation']) headers['retry-after'] = '1'; }
    res.writeHead(r.statusCode, headers); r.pipe(res); r.on('error', () => res.destroy());
  });
  up.on('error', () => (res.headersSent ? res.destroy() : armError(res, 503, 'ServiceUnavailable', 'The simulated Azure engine did not answer.')));
  res.on('close', () => up.destroy());
  if (body) up.end(body); else req.pipe(up);
}
export const subscription = (id) => ({ id: `/subscriptions/${id}`, subscriptionId: id, tenantId: AZURE.tenant, displayName: 'Cloud Simulator', state: 'Enabled', authorizationSource: 'RoleBased', subscriptionPolicies: { locationPlacementId: 'Public_2014-09-01', quotaId: 'PayAsYouGo_2014-09-01', spendingLimit: 'Off' } });

export async function startAzureGateway() {
  const inner = https.createServer(certificate(), (req, res) => forward(req, res).catch(() => { if (!res.headersSent) armError(res, 503, 'ServiceUnavailable', 'The simulated Azure engine did not answer.'); else res.destroy(); }));
  inner.on('secureConnection', (s) => { s.subscription = s._parent?.subscription; }); inner.on('tlsClientError', () => {});
  const refuse = 'Cloud Simulator only connects to the simulated Azure cloud.\n';
  const door = http.createServer((_req, res) => res.writeHead(403, { 'content-type': 'text/plain' }).end(refuse));
  door.on('connect', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const sub = Buffer.from((req.headers['proxy-authorization'] || '').replace(/^Basic /i, ''), 'base64').toString().split(':')[0].toLowerCase(), [host, p] = req.url.toLowerCase().split(':');
    if (!sub || p !== '443' || !allowedHost(host)) return socket.end(`HTTP/1.1 403 Forbidden\r\ncontent-length: ${refuse.length}\r\nconnection: close\r\n\r\n${refuse}`);
    socket.subscription = sub; socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) socket.unshift(head);
    inner.emit('connection', socket);
  });
  await new Promise((r) => door.listen(0, '127.0.0.1', r));
  door.unref(); port = door.address().port;
  return port;
}
