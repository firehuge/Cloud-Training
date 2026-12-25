import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { ADMIN_PASSWORD, APP_PASSWORD, APP_VERSION, CLOUDS, DATA_DIR, ENABLED_CLOUDS, ENGINES } from './config.js';
import { UserError, engineHealth, forgetWorkspace, getWorkspace } from './workspaces.js';
import { getConcurrencyStatus, workspaceRunning } from './runner.js';
import { IDLE_TIMEOUT_MS, forgetIdle, idleStatus, isBusy, isSuspended, pending, restoreWorkspace, suspendWorkspace, touch } from './idle.js';
import { forgetPin } from './pin.js';
import { LABS } from './labs.js';
import { AZURE_LABS } from './labs-azure.js';
import { GCP_LABS } from './labs-gcp.js';
import { OCI_LABS } from './labs-oci.js';
import { DRILLS } from './drills.js';
import { setCohort, cleanCohort } from './workspaces.js';

/**
 * Admin Server Status Dashboard. It is off until ADMIN_PASSWORD (or, failing that, APP_PASSWORD) is set.
 * The admin signs in with that password and gets a signed, HttpOnly session cookie, like the workspace PIN cookie.
 */

const NAME = /^[a-z0-9][a-z0-9-]{0,23}$/;
const sha = (s) => createHash('sha256').update(String(s)).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));

/** Which password opens the dashboard: ADMIN_PASSWORD, else APP_PASSWORD, else none (dashboard off). */
export function adminPassword(env = process.env) {
  if (env === process.env) {
    if (ADMIN_PASSWORD) return { password: ADMIN_PASSWORD, source: 'admin' };
    if (APP_PASSWORD) return { password: APP_PASSWORD, source: 'app' };
    return { password: '', source: null };
  }
  if (env.ADMIN_PASSWORD) return { password: env.ADMIN_PASSWORD, source: 'admin' };
  if (env.APP_PASSWORD) return { password: env.APP_PASSWORD, source: 'app' };
  return { password: '', source: null };
}
export const DISABLED_MESSAGE = 'The admin dashboard is turned off. On the server, run ./install.sh --keep-settings --admin-password <password>, or set ADMIN_PASSWORD in the .env file and restart the server.';

// ---------- session cookie ----------
// The key lives only in memory, so a restart signs the admin out. The cookie is tied to the password, so changing it signs out too.
const KEY = randomBytes(32), COOKIE = 'cloud_simulator_admin', HOURS = 12;
const sign = (text) => createHmac('sha256', KEY).update(text).digest('base64url');
const proof = (password) => createHmac('sha256', KEY).update('admin:' + password).digest('base64url').slice(0, 32);
const macSame = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function isAdmin(req) {
  const { password } = adminPassword();
  if (!password) return false;
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const [body, mac] = (raw || '').split('.');
  if (!body || !mac || !macSame(mac, sign(body))) return false;
  try {
    const { until, who } = JSON.parse(Buffer.from(body, 'base64url'));
    return until > Date.now() && typeof who === 'string' && macSame(who, proof(password));
  } catch { return false; }
}
const secureOf = (req) => (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');
function setSession(req, res, password) {
  const body = Buffer.from(JSON.stringify({ until: Date.now() + HOURS * 3600_000, who: proof(password) })).toString('base64url');
  res.append('Set-Cookie', COOKIE + '=' + body + '.' + sign(body) + '; Path=/api/admin; HttpOnly; SameSite=Strict' + secureOf(req));
}
function clearSession(req, res) {
  res.append('Set-Cookie', COOKIE + '=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0' + secureOf(req));
}

// ---------- wrong passwords slow down ----------
// After 5 wrong passwords in a row from one address, it waits 30 seconds, then twice as long each time, up to 15 minutes.
const FREE = 5, fails = new Map();
const clientOf = (req) => req.socket?.remoteAddress || req.ip || 'unknown';
function waitSeconds(who, now = Date.now()) {
  const f = fails.get(who);
  return f && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
}
function recordGuess(who, ok, now = Date.now()) {
  if (ok) { fails.delete(who); return 0; }
  const count = (fails.get(who)?.count || 0) + 1;
  fails.set(who, { count, until: count < FREE ? 0 : now + Math.min(900, 30 * 2 ** (count - FREE)) * 1000 });
  if (fails.size > 10_000) for (const [k, f] of fails) if (f.until < now) fails.delete(k);
  return waitSeconds(who, now);
}

// ---------- workspace facts ----------
const wsRoot = () => path.join(DATA_DIR, 'ws');
const dirOf = (id) => path.join(wsRoot(), id);
async function exists(id) {
  if (!NAME.test(id || '')) return false;
  try { return (await fs.promises.stat(dirOf(id))).isDirectory(); } catch { return false; }
}
export function knownWorkspaces() {
  try { return fs.readdirSync(wsRoot()).filter((n) => NAME.test(n) && fs.statSync(path.join(wsRoot(), n)).isDirectory()).sort(); } catch { return []; }
}

/** Bytes used by a folder, counted with fs.promises.stat only. Symbolic links are not followed. */
export async function diskBytes(dir) {
  let total = 0, entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    try {
      if (e.isDirectory()) total += await diskBytes(p);
      else if (e.isFile()) total += (await fs.promises.stat(p)).size;
    } catch { /* removed while counting */ }
  }
  return total;
}

const SPACE_CLOUD = [[/^localstack-\d+$/, 'aws'], [/^moto-\d+$/, 'aws'], [/^azure-\d+$/, 'azure'], [/^gcp-\d+$/, 'gcp'], [/^oci-\d+$/, 'oci']];
const LAB_SETS = { aws: [LABS, ['localstack', 'moto']], azure: [AZURE_LABS, ['azure']], gcp: [GCP_LABS, ['gcp']], oci: [OCI_LABS, ['oci']] };
/** Labs finished in at least one engine, counted the same way as the Progress page. */
function completedLabs(progress) {
  let n = 0;
  for (const [labs, spaces] of Object.values(LAB_SETS)) for (const l of labs) {
    if (spaces.some((e) => l.steps.every((s) => progress?.[e + ':' + l.id + '.' + s.id]))) n++;
  }
  return n;
}
/** Which built-in labs and break-fix drills a workspace has finished, as catalog IDs. */
function completions(progress) {
  const labsDone = [], drillsDone = [];
  for (const [cloud, [labs, spaces]] of Object.entries(LAB_SETS)) {
    for (const l of labs) if (spaces.some((e) => l.steps.every((s) => progress?.[e + ':' + l.id + '.' + s.id]))) labsDone.push(l.id);
    for (const d of DRILLS.filter((x) => x.cloud === cloud)) if (spaces.some((e) => progress?.[e + ':' + d.project + '.done'])) drillsDone.push(d.id);
  }
  return { labsDone, drillsDone };
}
const customLabCount = (dir) => { try { const l = JSON.parse(fs.readFileSync(path.join(dir, 'custom-labs.json'), 'utf8')).labs; return Array.isArray(l) ? l.length : 0; } catch { return 0; } };

export const heatmapCatalog = () => ({
  labs: Object.entries(LAB_SETS).flatMap(([cloud, [labs]]) => labs.map((l, i) => ({ id: l.id, cloud, number: i + 1, title: l.title }))),
  drills: DRILLS.map((d) => ({ id: d.id, cloud: d.cloud, title: d.title, severity: d.severity })),
});

/**
 * Completion counts per built-in lab and drill. cohort: undefined = all workspaces, '' = workspaces without a cohort,
 * otherwise only workspaces with that tag (case-insensitive).
 */
export function buildHeatmap(workspaces, cohort) {
  const wanted = cohort === undefined || cohort === null || cohort === 'all' ? null : String(cohort).toLowerCase();
  const rows = workspaces.filter((w) => wanted === null || (w.cohort || '').toLowerCase() === wanted);
  const total = rows.length;
  const cat = heatmapCatalog();
  const cell = (item, key) => {
    const completed = rows.filter((w) => (w[key] || []).includes(item.id)).length;
    return { ...item, completed, total, pct: total ? Math.round((100 * completed) / total) : 0 };
  };
  const labs = cat.labs.map((l) => cell(l, 'labsDone')), drills = cat.drills.map((d) => cell(d, 'drillsDone'));
  const all = [...labs.map((x) => ({ ...x, kind: 'lab' })), ...drills.map((x) => ({ ...x, kind: 'drill' }))];
  const lowest = total ? Math.min(...all.map((x) => x.completed)) : 0;
  const stuck = total ? all.filter((x) => x.completed === lowest && x.completed < total).sort((a, b) => a.completed - b.completed).slice(0, 5).map((x) => ({ id: x.id, kind: x.kind, cloud: x.cloud, title: x.title, completed: x.completed, total, pct: x.pct })) : [];
  return { total, labs, drills, stuck };
}
export const cohortList = (workspaces) => [...new Set(workspaces.map((w) => w.cohort).filter(Boolean))].sort((a, b) => a.localeCompare(b));

const readMeta = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch { return null; } };

async function workspaceInfo(id, now) {
  const dir = dirOf(id), ws = getWorkspace(id), idle = idleStatus(ws);
  let folders = [];
  try { folders = (await fs.promises.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* gone */ }
  const clouds = CLOUDS.filter((c) => folders.some((f) => SPACE_CLOUD.some(([re, cloud]) => cloud === c && re.test(f))));
  const meta = readMeta(dir);
  const last = ws.idle?.lastActiveAt || (meta?.idle?.lastActiveAt ?? null);
  let state;
  if (idle.restoring) state = 'restoring';
  else if (isBusy(ws)) state = 'busy';
  else if (isSuspended(ws)) state = 'paused';
  else if (!clouds.length && !(ws.history || []).length && !Object.keys(ws.progress || {}).length) state = 'empty';
  else state = 'active';
  return {
    id, state,
    hasPin: !!ws.pin,
    lastActivityAt: last ? new Date(last).toISOString() : null,
    idleMinutes: last ? Math.max(0, Math.floor((now - last) / 60_000)) : null,
    pausedAt: idle.suspended ? idle.suspendedAt : null,
    diskBytes: await diskBytes(dir),
    clouds,
    completedLabs: meta ? completedLabs(meta.progress || ws.progress) : 0,
    engine: ws.engine, cloud: ws.cloud,
    cohort: typeof ws.cohort === 'string' ? ws.cohort : '',
    ...completions(meta?.progress || ws.progress || {}),
    customLabs: customLabCount(dir),
  };
}

async function engineStatus() {
  const out = {};
  await Promise.all(Object.entries(ENGINES).map(async ([k, e]) => { const h = await engineHealth(k); out[k] = { label: e.label, cloud: 'aws', enabled: true, up: !!h.up, ...(h.version ? { version: h.version } : {}) }; }));
  for (const c of ['azure', 'gcp', 'oci']) {
    const enabled = ENABLED_CLOUDS.includes(c);
    const h = enabled ? await engineHealth(c) : { up: false };
    out[c] = { label: { azure: 'floci-az', gcp: 'floci-gcp', oci: 'floci-oci' }[c], cloud: c, enabled, up: !!h.up, ...(h.version ? { version: h.version } : {}) };
  }
  return out;
}

export async function adminStatus() {
  const now = Date.now(), mem = process.memoryUsage();
  const workspaces = [];
  for (const id of knownWorkspaces()) workspaces.push(await workspaceInfo(id, now));
  const summary = { totalWorkspaces: workspaces.length, active: 0, paused: 0, busy: 0, restoring: 0, empty: 0, totalDiskBytes: 0 };
  for (const w of workspaces) { summary[w.state]++; summary.totalDiskBytes += w.diskBytes; }
  return {
    server: {
      version: APP_VERSION,
      uptimeSec: Math.floor(process.uptime()),
      idleTimeoutMinutes: IDLE_TIMEOUT_MS / 60_000,
      clouds: [...ENABLED_CLOUDS],
      memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed },
      engineStatus: await engineStatus(),
    },
    concurrency: getConcurrencyStatus(),
    summary,
    workspaces,
    cohorts: cohortList(workspaces),
    heatmap: buildHeatmap(workspaces),
    at: new Date(now).toISOString(),
  };
}

/** One CSV cell: RFC 4180 quoting, and a leading apostrophe when a spreadsheet would treat the value as a formula. */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

export function workspacesCsv(workspaces) {
  const header = ['workspace_id', 'state', 'has_pin', 'last_activity_at', 'idle_minutes', 'disk_bytes', 'clouds', 'completed_labs', 'cohort'];
  const lines = [header.join(',')];
  for (const w of workspaces) {
    lines.push([
      w.id, w.state, w.hasPin ? 'true' : 'false', w.lastActivityAt || '', w.idleMinutes === null || w.idleMinutes === undefined ? '' : w.idleMinutes,
      w.diskBytes ?? 0, (w.clouds || []).join(' '), w.completedLabs ?? 0, w.cohort || '',
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

// ---------- routes ----------
export function adminRouter({ forgetTopo = () => {} } = {}) {
  const r = express.Router();
  r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const config = (req) => { const { source } = adminPassword(); return { enabled: !!source, passwordSource: source, authenticated: isAdmin(req) }; };
  r.get('/config', (req, res) => res.json(config(req)));

  // Everything else needs the dashboard to be turned on.
  r.use((_req, _res, next) => { if (!adminPassword().source) throw new UserError(DISABLED_MESSAGE, 403); next(); });

  r.post('/login', (req, res) => {
    const { password } = adminPassword(), who = clientOf(req);
    // Like a wrong PIN, a wrong password is an ordinary answer (ok: false), not a failed request.
    const wait = waitSeconds(who);
    if (wait) return res.json({ ok: false, wait, error: 'Too many wrong passwords. Wait ' + wait + ' seconds, then try again.' });
    const given = typeof req.body?.password === 'string' ? req.body.password : '';
    const ok = given.length > 0 && same(given, password);
    const after = recordGuess(who, ok);
    if (!ok) return res.json({ ok: false, wait: after, error: after ? 'That password is not right. Too many wrong passwords: wait ' + after + ' seconds.' : 'That password is not right.' });
    setSession(req, res, password);
    res.json({ ok: true, enabled: true, passwordSource: adminPassword().source, authenticated: true });
  });
  r.post('/logout', (req, res) => { clearSession(req, res); res.json({ ok: true }); });

  r.use((req, _res, next) => { if (!isAdmin(req)) throw new UserError('Sign in to the admin dashboard first.', 401); next(); });

  r.get('/status', async (_req, res) => res.json(await adminStatus()));

  r.get('/export.csv', async (_req, res) => {
    const status = await adminStatus();
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="cloud-simulator-workspaces.csv"');
    res.send(workspacesCsv(status.workspaces));
  });

  const load = async (req) => {
    const id = req.params.id;
    if (!(await exists(id))) throw new UserError('There is no workspace "' + String(id).slice(0, 40) + '".', 404);
    return getWorkspace(id);
  };
  const one = async (id) => (await workspaceInfo(id, Date.now()));

  r.post('/workspace/:id/cohort', async (req, res) => {
    const ws = await load(req);
    let cohort;
    try { cohort = cleanCohort(req.body?.cohort); } catch (e) { throw new UserError(e.message); }
    setCohort(ws, cohort);
    res.json({ ok: true, id: ws.name, cohort, workspace: await one(ws.name) });
  });

  r.post('/workspaces/:id/pause', async (req, res) => {
    const ws = await load(req);
    if (isSuspended(ws)) return res.json({ ok: true, already: true, workspace: await one(ws.name) });
    if (isBusy(ws)) throw new UserError('Workspace "' + ws.name + '" is busy. Wait for its command to finish, then pause it.', 409);
    const result = await suspendWorkspace(ws, { force: true });
    if (!result.suspended) {
      if (result.reason === 'busy') throw new UserError('Workspace "' + ws.name + '" is busy. Wait for its command to finish, then pause it.', 409);
      if (result.error) throw new UserError('Pausing "' + ws.name + '" failed: ' + result.error, 502);
      // Nothing is deployed, so there is nothing to free. It stays as it is.
      return res.json({ ok: true, paused: false, reason: result.reason, workspace: await one(ws.name) });
    }
    forgetTopo(ws.name);
    res.json({ ok: true, paused: true, workspace: await one(ws.name) });
  });

  r.post('/workspaces/:id/resume', async (req, res) => {
    const ws = await load(req);
    if (!isSuspended(ws)) return res.json({ ok: true, already: true, workspace: await one(ws.name) });
    const result = await restoreWorkspace(ws);
    if (!result.restored) throw new UserError(result.error || 'Resuming "' + ws.name + '" did not finish.', 503);
    touch(ws); forgetTopo(ws.name);
    res.json({ ok: true, resumed: true, warnings: result.warnings || [], workspace: await one(ws.name) });
  });

  r.delete('/workspaces/:id', async (req, res) => {
    const ws = await load(req);
    if (isBusy(ws) || workspaceRunning(ws.name) || pending(ws.name)) throw new UserError('Workspace "' + ws.name + '" is busy or has a command running. Wait for it to finish, then delete it.', 409);
    // Free what is deployed in the simulators first, the same way a pause does, so nothing is left behind.
    let freed = null;
    if (!isSuspended(ws)) {
      const s = await suspendWorkspace(ws, { force: true });
      if (!s.suspended && s.reason === 'busy') throw new UserError('Workspace "' + ws.name + '" is busy. Wait for it to finish, then delete it.', 409);
      freed = !!s.suspended;
    }
    if (isBusy(ws) || workspaceRunning(ws.name)) throw new UserError('Workspace "' + ws.name + '" is busy. Wait for it to finish, then delete it.', 409);
    await fs.promises.rm(ws.dir, { recursive: true, force: true });
    forgetWorkspace(ws.name); forgetIdle(ws.name); forgetPin(ws.name); forgetTopo(ws.name);
    res.json({ ok: true, deleted: ws.name, freedResources: freed });
  });

  r.use((_req, res) => res.status(404).json({ error: 'Unknown admin request.' }));
  r.use((err, _req, res, _next) => {
    const known = err instanceof UserError || err.type?.startsWith('entity.');
    if (!known) console.error(err);
    if (!res.headersSent) res.status(known ? err.status || 400 : 500).json({ error: known ? err.message : 'The admin request failed.' });
  });
  return r;
}
