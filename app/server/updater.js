import fs from 'node:fs';
import path from 'node:path';
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import { APP_VERSION, CLOUDS, CLOUD_NAMES, DATA_DIR, ENABLED_CLOUDS } from './config.js';
import { UserError } from './workspaces.js';

// Updates come from the GitHub Releases of this project, and only when someone presses the button.
// This server never installs anything itself: it has no Docker socket and no root rights. It leaves a small
// request in a folder it shares with the host. There, cloud-simulator-update (started by systemd) downloads
// the release, checks the signature again with its own copy of the key, and installs it.
const REPO = 'firehuge/Cloud-Training';
const API = process.env.UPDATE_API_URL || `https://api.github.com/repos/${REPO}/releases/latest`;
const DIR = path.resolve(process.env.UPDATE_TRIGGER_DIR || path.join(DATA_DIR, 'update-trigger'));
const LAST = path.join(DATA_DIR, 'update-check.json');
const file = (name) => path.join(DIR, name);

/** Every release is signed with the private half of this key, which is never in the repository. */
export const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAeOT08wwwad+T0p4gz+p2Jda9dLhJaKscVUEeemO5wa4=
-----END PUBLIC KEY-----
`;

// ---------- versions, signatures and checksums ----------
const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
export function parseVersion(text) {
  const m = SEMVER.exec(String(text ?? '').trim());
  if (!m) throw new UserError(`"${String(text).slice(0, 40)}" is not a version number.`);
  return { numbers: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] };
}
/** Below zero when a is older than b, zero when equal. 2.2.0-beta.1 comes before 2.2.0. */
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  for (let i = 0; i < 3; i++) if (x.numbers[i] !== y.numbers[i]) return x.numbers[i] - y.numbers[i];
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1; if (q === undefined) return 1;
    if (p === q) continue;
    const n = /^\d+$/.test(p), k = /^\d+$/.test(q);
    if (n && k) return Number(p) - Number(q);
    if (n !== k) return n ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}
export const newer = (a, b) => compareVersions(a, b) > 0;

export function verifySignature(sums, signature, key = PUBLIC_KEY) {
  try { return signature.length === 64 && verify(null, sums, createPublicKey(key), signature); } catch { return false; }
}
/** The one checksum for this exact file name, or null when it is missing or listed twice. */
export function checksumFor(sums, name) {
  const hits = sums.toString().split('\n').map((l) => /^([0-9a-f]{64}) [ *](.+)$/.exec(l)).filter((m) => m?.[2] === name);
  return hits.length === 1 ? hits[0][1] : null;
}
export const verifyChecksum = (data, sums, name) => { const want = checksumFor(sums, name); return want !== null && createHash('sha256').update(data).digest('hex') === want; };

// ---------- checking ----------
async function get(url, limit) {
  let r; try { r = await fetch(url, { headers: { 'User-Agent': `cloud-simulator/${APP_VERSION}`, Accept: 'application/vnd.github+json, application/octet-stream' }, signal: AbortSignal.timeout(12_000) }); } catch { throw new UserError('This server could not reach GitHub, so it does not know if there is a newer version. If it has no internet access, use the offline steps below.'); }
  if (r.status === 404) throw new UserError('No release has been published yet.');
  if (r.status === 403 || r.status === 429) throw new UserError('GitHub is limiting requests from this network. Try again in an hour.');
  if (!r.ok) throw new UserError(`GitHub answered with an error (${r.status}). Try again later.`);
  const parts = []; let size = 0;
  try { for await (const chunk of r.body) { size += chunk.length; if (size > limit) throw new Error('too big'); parts.push(chunk); } } catch { throw new UserError('The answer from GitHub stopped half way. Try again.'); }
  return Buffer.concat(parts);
}
export const tarballName = (version) => `cloud-simulator-${version}.tar.gz`;

/** Reads the newest release. It is offered only when its list of checksums has a valid signature. */
export async function readRelease(fetchBytes = get, key = PUBLIC_KEY) {
  let r; try { r = JSON.parse(await fetchBytes(API, 1_000_000)); } catch (e) { throw e instanceof UserError ? e : new UserError('GitHub sent an answer this app could not read.'); }
  const version = String(r?.tag_name ?? '').replace(/^v/, ''); parseVersion(version);
  const assets = (Array.isArray(r.assets) ? r.assets : []).slice(0, 50).map((a) => ({ name: String(a.name), size: Number(a.size) || 0, url: String(a.browser_download_url) }));
  const out = { version, tag: String(r.tag_name), notes: String(r.body || '').slice(0, 20_000), publishedAt: r.published_at || null, page: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(r.tag_name)}`, assets: assets.map(({ name, size }) => ({ name, size })), available: newer(version, APP_VERSION), signed: null, problem: null };
  if (!out.available) return out;
  const find = (name) => assets.find((a) => a.name === name), sums = find('SHA256SUMS'), sig = find('SHA256SUMS.sig');
  if (!sums || !sig || !find(tarballName(version))) out.problem = 'This release is not complete yet. Try again later.';
  else {
    const list = await fetchBytes(sums.url, 100_000);
    out.signed = verifySignature(list, await fetchBytes(sig.url, 1000), key) && checksumFor(list, tarballName(version)) !== null;
    if (!out.signed) out.problem = 'The signature of this release is not valid, so it cannot be installed. Do not install it by hand either.';
  }
  return out;
}

const readJson = (f, limit = 100_000) => { try { return fs.statSync(f).size > limit ? null : JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
function writeJson(f, value) { const tmp = `${f}.${randomUUID()}.tmp`; fs.writeFileSync(tmp, JSON.stringify(value, null, 1) + '\n', { mode: 0o644 }); fs.renameSync(tmp, f); }

let checking = null;
export function checkForUpdate() {
  checking ||= readRelease().then((r) => ({ ok: true, ...r }), (e) => { if (!(e instanceof UserError)) throw e; return { ok: false, message: e.message }; })
    .then((r) => { try { writeJson(LAST, { ...r, at: new Date().toISOString(), checkedBy: APP_VERSION }); } catch (e) { console.error(e); } }).finally(() => { checking = null; });
  return checking;
}

// ---------- clouds ----------
/** The only lists a request may name. The host updater has the same list and checks it again. AWS is always part of it. */
export const CLOUD_SETS = ['aws', 'aws,azure', 'aws,gcp', 'aws,oci', 'aws,azure,gcp', 'aws,azure,oci', 'aws,gcp,oci', 'aws,azure,gcp,oci'];
/** Returns the list when it is one of CLOUD_SETS and null when none was given. Anything else is refused, not repaired. */
export function parseClouds(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !CLOUD_SETS.includes(value)) throw new UserError(`The clouds must be one of these lists: ${CLOUD_SETS.join(' or ')}.`);
  return value;
}
const INSTALLED = ENABLED_CLOUDS.join(',');

// ---------- installing ----------
/** True when the host side is installed and this server may leave a request for it. */
function canApply() {
  if (readJson(file('host.json'))?.installed !== true) return false;
  try { fs.accessSync(DIR, fs.constants.W_OK); return true; } catch { return false; }
}
const RUNNING_LIMIT = 5 * 60_000, PICKUP_LIMIT = 60_000;
function progress(now = Date.now()) {
  const asked = readJson(file('request.json')), s = readJson(file('status.json'));
  if (asked && asked.id !== s?.id) {
    const slow = now - asked.at > PICKUP_LIMIT;
    return { state: slow ? 'failed' : 'queued', version: String(asked.version), clouds: CLOUD_SETS.includes(asked.clouds) ? asked.clouds : null, percent: 2, message: slow ? 'The updater on the server did not start. The server administrator can look with: sudo systemctl status cloud-simulator-update.path' : 'Waiting for the server to start the update.' };
  }
  if (!s || !['running', 'done', 'failed'].includes(s.state)) return null;
  const out = { state: s.state, version: String(s.version || ''), from: String(s.from || ''), clouds: CLOUD_SETS.includes(s.clouds) ? s.clouds : null, percent: Math.max(0, Math.min(100, Number(s.percent) || 0)), message: String(s.message || '').slice(0, 500), rolledBack: s.rolledBack === true, updatedAt: s.updatedAt || null };
  if (s.state === 'running' && now - Date.parse(s.updatedAt) > RUNNING_LIMIT) return { ...out, state: 'failed', message: 'The update stopped without finishing. The server administrator can read /var/log/cloud-simulator-update.log.' };
  return out;
}
const busy = (p) => p?.state === 'queued' || p?.state === 'running';

export function updateStatus() {
  const last = readJson(LAST);
  // A check made by an older version may offer the version that is running now.
  return { current: APP_VERSION, canApply: canApply(), last: last?.checkedBy === APP_VERSION ? last : null, progress: progress(),
    clouds: { installed: ENABLED_CLOUDS, all: CLOUDS.map((id) => ({ id, name: CLOUD_NAMES[id] })), canChange: canApply() && readJson(file('host.json'))?.clouds === true } };
}
/**
 * Asks the host for a newer version, for other clouds, or for both at once. Other clouds on the installed version
 * need no release: the host runs its own installer again.
 */
export function requestUpdate(version, cloudList) {
  const clouds = parseClouds(cloudList), changed = clouds !== null && clouds !== INSTALLED;
  const { last, progress: p, clouds: { canChange } } = updateStatus();
  if (!canApply()) throw new UserError('This server cannot install updates from the web page. Use the command shown in the Updates window.', 409);
  if (busy(p)) throw new UserError('An update is already running.', 409);
  if (changed && !canChange) throw new UserError('The updater on this server is too old to change the clouds. Use the command shown in the Updates window.', 409);
  if (clouds !== null && version === APP_VERSION) {
    if (!changed) throw new UserError('These clouds are installed already.', 409);
  } else {
    if (!last?.ok || last.version !== version) throw new UserError('Check for updates first.', 409);
    if (!last.available || !newer(version, APP_VERSION)) throw new UserError('That version is not newer than the one installed.', 409);
    if (!last.signed) throw new UserError(last.problem || 'The signature of this release was not checked.', 409);
  }
  fs.rmSync(file('request.json'), { force: true, recursive: true });
  writeJson(file('request.json'), { id: randomUUID(), version, tag: `v${version}`, ...(changed ? { clouds } : {}), at: Date.now() });
  return updateStatus();
}
