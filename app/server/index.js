import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { timingSafeEqual, createHash } from 'node:crypto';
import express from 'express';
import { zipSync, strToU8 } from 'fflate';
import { ListObjectVersionsCommand } from '@aws-sdk/client-s3';
import { APP_VERSION, ROOT, PORT, HOST, AZ_BIN, AZURE, AZURE_ENABLED, CLOUDS, CLOUD_NAMES, ENABLED_CLOUDS, ENGINES, GCLOUD_BIN, GCP, GCP_ENABLED, OCI, OCI_BIN, OCI_ENABLED, howToEnable, AWS_BIN, TF_BIN, APP_PASSWORD, DATA_DIR } from './config.js';
import { UserError, getWorkspace, saveWorkspace, resetWorkspace, accountId, projectDir, engineHealth, spaceOf, isUsed } from './workspaces.js';
import { runLine, stop, listFiles, checkFile, tfState, shellQuote, ensureData, writeOverrideFor } from './runner.js';
import { readTopology, clients, getObjectText, filterLogs, writeFlowLogs } from './topology.js';
import { compilePattern, PatternError } from './logpattern.js';
import { startGateways } from './gateway.js';
import { demoTopology } from './demo.js';
import { trace } from './trace.js';
import { CREATORS, act } from './create.js';
import { LABS, render } from './labs.js';
import { startAzureGateway } from './azure-gateway.js';
import { emptyAzure, readAzure } from './azure-topology.js';
import { azureTrace, blobText } from './azure-trace.js';
import { AZURE_CREATORS, azureAct } from './azure-create.js';
import { AZURE_LABS } from './labs-azure.js';
import { startGcpGateway } from './gcp-gateway.js';
import { emptyGcp, readGcp } from './gcp-topology.js';
import { gcpTrace, objectText } from './gcp-trace.js';
import { GCP_CREATORS, gcpAct } from './gcp-create.js';
import { GCP_LABS } from './labs-gcp.js';
import { decide } from './iam-eval.js';
import * as exam from './exam.js';
import { exportWorkspace, exportZip, importWorkspace } from './portable.js';
import { guess, hashPin, isUnlocked, lock, unlock, validPin } from './pin.js';
import { checkForUpdate, requestUpdate, updateStatus } from './updater.js';
import { startOciGateway } from './oci-gateway.js';
import { emptyOci, readOci } from './oci-topology.js';
import { ociObjectText, ociTrace } from './oci-trace.js';
import { OCI_CREATORS, ociAct } from './oci-create.js';
import { OCI_LABS } from './labs-oci.js';
import { adminRouter } from './admin.js';
import { findLab, hintsFor, labCloud, solutionFiles } from './hints.js';
import { DRILLS, drillById, publicDrill, verifyDrill } from './drills.js';
import { readCustom, publicCustom, saveCustom, deleteCustom, findCustom, exportPack, importPack, verifyCustom, markCustomDone, customDone, isCustomProject, CUSTOM_ID } from './custom-labs.js';
import { setCohort } from './workspaces.js';
import { ensureActive, idleStatus, isSuspended, jobEnd, jobStart, restoreWorkspace, startSweeper, suspendWorkspace, touch } from './idle.js';

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" });
  if (!APP_PASSWORD || req.path === '/healthz') return next();
  const hash = (s) => createHash('sha256').update(s).digest();
  const given = Buffer.from((req.get('authorization') || '').replace(/^Basic /, ''), 'base64').toString().split(':').slice(1).join(':');
  if (timingSafeEqual(hash(given), hash(APP_PASSWORD))) return next();
  res.set('WWW-Authenticate', 'Basic realm="Cloud Simulator"').status(401).send('Password required.');
});
app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.use(express.static(path.join(ROOT, 'public')));
app.use('/api/workspace/import', express.json({ limit: '6mb' }));
app.use('/api/custom-labs/import', express.json({ limit: '5mb' }));
app.use(express.json({ limit: '1mb' }));

// The admin dashboard is for the whole server, so workspace names and PINs do not apply to it.
app.use('/api/admin', adminRouter({ forgetTopo: (name) => topo.delete(name) }));
const api = express.Router();
app.use('/api', api);
const tool = (bin, args, re) => new Promise((r) => execFile(bin, args, { timeout: 20_000 }, (_e, out = '') => r(re.exec(out)?.[1] || null)));
const tools = Promise.all([tool(AWS_BIN, ['--version'], /aws-cli\/(\S+)/), tool(TF_BIN, ['version'], /Terraform v(\S+)/), AZURE_ENABLED && tool(AZ_BIN, ['--version'], /azure-cli\s+(\S+)/), GCP_ENABLED && tool(GCLOUD_BIN, ['version'], /Google Cloud SDK (\S+)/), OCI_ENABLED && tool(OCI_BIN, ['--version'], /\b(\d+\.\d+\.\d+)\b/)]).then(([aws, terraform, az, gcloud, oci]) => ({ aws, terraform, ...(az ? { az } : {}), ...(gcloud ? { gcloud } : {}), ...(oci ? { oci } : {}) }));

/** What each cloud plugs into the shared routes below. */
const PARTS = {
  aws: { cli: 'aws', labs: LABS, makers: CREATORS, act, read: readTopology, empty: (ws) => demoTopology(ws.engine), spaces: Object.keys(ENGINES) },
  azure: { cli: 'az', labs: AZURE_LABS, makers: AZURE_CREATORS, act: azureAct, read: readAzure, empty: emptyAzure, spaces: ['azure'], trace: azureTrace, file: (page) => page.blob && blobText(page.blob) },
  gcp: { cli: 'gcloud', labs: GCP_LABS, makers: GCP_CREATORS, act: gcpAct, read: readGcp, empty: emptyGcp, spaces: ['gcp'], trace: gcpTrace, file: (page) => page.object && objectText(page.object) },
  oci: { cli: 'oci', labs: OCI_LABS, makers: OCI_CREATORS, act: ociAct, read: readOci, empty: emptyOci, spaces: ['oci'], trace: ociTrace, file: (page, ws) => page.object && ociObjectText(page.object, ws) },
};
const partsOf = (ws) => PARTS[ws.cloud];

api.get('/health', async (_req, res) => {
  const engines = {};
  await Promise.all(Object.entries(ENGINES).map(async ([k, e]) => { engines[k] = { label: e.label, alb: e.alb, rds: e.rds, waf: e.waf, lambdaRuns: e.lambdaRuns, ...(await engineHealth(k)) }; }));
  const extra = async (k, label, enabled) => ({ label, enabled, ...(enabled ? await engineHealth(k).then(({ up, version }) => ({ up, version })) : { up: false, how: howToEnable(k) }) });
  const [azure, gcp, oci] = await Promise.all([extra('azure', AZURE.label, AZURE_ENABLED), extra('gcp', GCP.label, GCP_ENABLED), extra('oci', OCI.label, OCI_ENABLED)]);
  res.json({ version: APP_VERSION, engines, clouds: { aws: { label: 'AWS', enabled: true }, azure, gcp, oci }, tools: await tools });
});
// The custom header doubles as cross-site request protection: other websites cannot send it.
api.use((req, _res, next) => { req.ws = getWorkspace(req.get('x-workspace')); next(); });

// ---------- updates (for the whole server, so a locked workspace does not matter) ----------
api.get('/update/status', (_req, res) => res.json(updateStatus()));
api.post('/update/check', async (_req, res) => { await checkForUpdate(); res.json(updateStatus()); });
api.post('/update/apply', (req, res) => res.status(202).json(requestUpdate(String(req.body?.version || ''), req.body?.clouds)));

// ---------- workspace PIN ----------
const access = (req) => ({ name: req.ws.name, used: isUsed(req.ws), pin: !!req.ws.pin, unlocked: isUnlocked(req, req.ws) });
/** A wrong PIN is an ordinary answer to a question, not a failed request, so it comes back as ok: false. */
const wrong = ({ wait }) => ({ ok: false, error: wait ? `Too many wrong PINs. Wait ${wait} seconds, then try again.` : 'That PIN is not right.' });
api.get('/workspace/access', (req, res) => res.json(access(req)));
api.post('/workspace/unlock', (req, res) => {
  if (!req.ws.pin) return res.json({ ok: true });
  const r = guess(req.ws.name, req.body?.pin, req.ws.pin); if (!r.ok) return res.json(wrong(r));
  unlock(req, res, req.ws); res.json({ ok: true });
});
api.post('/workspace/lock', (req, res) => { lock(req, res, req.ws); res.json({ ok: true }); });
// Everything below this line works on the workspace itself.
api.use((req, _res, next) => { if (!isUnlocked(req, req.ws)) throw new UserError(`The sandbox "${req.ws.name}" is locked with a PIN.`, 423); next(); });

// ---------- idle auto-suspend ----------
let topoClear = () => {};
// Only requests that mean somebody is using the workspace count as activity. The canvas refresh (GET /topology),
// the Terraform state view and the status checks repeat by themselves, so they neither keep a workspace awake
// nor wake a paused one.
const QUIET_GET = [/^\/topology$/, /^\/workspace\/idle$/, /^\/projects\/[^/]+\/state$/];
const quiet = (req) => req.method === 'GET' && QUIET_GET.some((re) => re.test(req.path));
api.get('/workspace/idle', (req, res) => res.json(idleStatus(req.ws)));
/** Somebody is there: a click, a key press or coming back to the tab. Restores a paused workspace. */
api.post('/workspace/activity', async (req, res) => {
  // Record the visit first, so a pause that is being prepared sees it and gives up.
  touch(req.ws);
  const was = isSuspended(req.ws);
  const r = was ? await restoreWorkspace(req.ws) : null;
  if (r?.restored) topoClear(req.ws.name);
  res.json({ ...idleStatus(req.ws), restored: !!r?.restored });
});
/** Pause now, for example before leaving for the day. */
api.post('/workspace/pause', async (req, res) => {
  const r = await suspendWorkspace(req.ws, { force: true });
  if (!r.suspended) throw new UserError(r.reason === 'busy' ? 'A command is still running in this sandbox. Wait for it to finish, then pause.' : r.error || 'Nothing is deployed in this sandbox, so there is nothing to pause.');
  topoClear(req.ws.name);
  res.json(idleStatus(req.ws));
});
api.post('/workspace/resume', async (req, res) => { await restoreWorkspace(req.ws); touch(req.ws); topoClear(req.ws.name); res.json(idleStatus(req.ws)); });
api.use(async (req, res, next) => {
  if (quiet(req) || /^\/workspace\/(pause|resume|activity)$/.test(req.path)) return next();
  const ws = req.ws;
  jobStart(ws.name);
  // A long command keeps the workspace busy until it ends, and counts as activity when it ends.
  res.once('close', () => { jobEnd(ws.name); touch(ws); });
  try { const r = await ensureActive(ws); if (r?.restored) topoClear(ws.name); } catch (e) { return next(e); }
  touch(ws);
  next();
});
/** Sets, changes or removes the PIN. create: true is the first visit, and must not take over someone's workspace. */
api.post('/workspace/pin', (req, res) => {
  const { pin = '', current, create } = req.body || {}, ws = req.ws;
  if (pin !== '' && !validPin(pin)) throw new UserError('A PIN is 4 to 8 digits.');
  if (create && isUsed(ws)) throw new UserError(`The sandbox "${ws.name}" already exists. Open it without a PIN first, or pick another name.`, 409);
  if (ws.pin) { const r = guess(ws.name, current, ws.pin); if (!r.ok) return res.json(wrong(r)); }
  if (pin) ws.pin = hashPin(pin); else delete ws.pin;
  saveWorkspace(ws); unlock(req, res, ws); res.json({ ok: true, name: ws.name, pin: !!ws.pin });
});

const info = (ws) => { const space = spaceOf(ws) + ':'; return { name: ws.name, pin: !!ws.pin, cloud: ws.cloud, clouds: ENABLED_CLOUDS, engine: ws.engine, cohort: ws.cohort || '', account: accountId(ws), progress: Object.fromEntries(Object.entries(ws.progress).filter(([k]) => k.startsWith(space)).map(([k, v]) => [k.slice(space.length), v])) }; };
const engineDown = (ws, what) => new UserError(`The simulated ${CLOUD_NAMES[ws.cloud]} engine is not running${what}`, 503);
const awsOnly = (req, _res, next) => { if (req.ws.cloud !== 'aws') throw new UserError('This tool works with AWS. Pick AWS at the top of the page.'); next(); };
api.get('/workspace', (req, res) => res.json(info(req.ws)));
api.post('/workspace/engine', (req, res) => {
  if (!Object.hasOwn(ENGINES, req.body.engine)) throw new UserError('Unknown engine.');
  req.ws.engine = req.body.engine; saveWorkspace(req.ws); res.json(info(req.ws));
});
api.post('/workspace/cloud', (req, res) => {
  if (!CLOUDS.includes(req.body.cloud)) throw new UserError('Unknown cloud.');
  if (!ENABLED_CLOUDS.includes(req.body.cloud)) throw new UserError(howToEnable(req.body.cloud));
  req.ws.cloud = req.body.cloud; saveWorkspace(req.ws); topo.delete(req.ws.name); res.json(info(req.ws));
});
api.post('/workspace/cohort', (req, res) => { const cohort = setCohort(req.ws, req.body?.cohort); res.json({ ok: true, cohort }); });
api.post('/workspace/reset', (req, res) => { if (req.ws.idle) { req.ws.idle.suspended = false; } fs.rmSync(path.join(req.ws.dir, 'suspended'), { recursive: true, force: true }); resetWorkspace(req.ws); topo.delete(req.ws.name); res.json(info(req.ws)); });

api.get('/workspace/export', (req, res) => {
  const zip = req.query.type === 'zip', name = `cloud-simulator-${req.ws.name}-${new Date().toISOString().slice(0, 10)}.${zip ? 'zip' : 'json'}`;
  res.set('Content-Disposition', `attachment; filename="${name}"`);
  if (zip) res.type('application/zip').send(exportZip(req.ws)); else res.type('application/json').send(JSON.stringify(exportWorkspace(req.ws), null, 2));
});
api.post('/workspace/import', (req, res) => { const done = importWorkspace(req.ws, req.body); topo.delete(req.ws.name); res.json({ ...done, ...info(req.ws) }); });

// ---------- progress and exam practice ----------
api.get('/progress', (req, res) => {
  const ws = req.ws;
  const labs = ENABLED_CLOUDS.flatMap((cloud) => PARTS[cloud].labs.map((l) => [cloud, l])).map(([cloud, l]) => {
    const by = Object.fromEntries(PARTS[cloud].spaces.map((e) => [e, l.steps.filter((s) => ws.progress[`${e}:${l.id}.${s.id}`]).length]));
    const best = Math.max(...Object.values(by)); return { id: l.id, cloud, title: l.title, minutes: l.minutes, engine: l.engine || null, total: l.steps.length, best, by, done: best === l.steps.length };
  });
  res.json({ labs, completed: labs.filter((l) => l.done).length, exam: exam.summary(ws), recent: ws.history.slice(-12).reverse() });
});
api.get('/exam', (req, res) => res.json(exam.summary(req.ws)));
api.post('/exam/answer', (req, res) => res.json(exam.answer(req.ws, req.body)));
api.post('/exam/mock', (req, res) => res.json(exam.mock(req.ws, req.body)));
api.delete('/exam', (req, res) => res.json(exam.clear(req.ws)));
api.post('/exam/cards', (req, res) => res.json(exam.card(req.ws, req.body || {})));
api.post('/exam/cards/reset', (req, res) => res.json(exam.resetCards(req.ws, req.body || {})));

// ---------- topology ----------
const topo = new Map();
async function topology(ws, fresh = false) {
  const key = `${spaceOf(ws)}:${accountId(ws)}`, hit = topo.get(ws.name);
  if (!fresh && hit?.key === key && Date.now() - hit.at < 1500) return hit.value;
  const up = (await engineHealth(spaceOf(ws))).up;
  const value = up ? partsOf(ws).read(ws) : Promise.resolve(partsOf(ws).empty(ws));
  topo.set(ws.name, { key, at: Date.now(), value });
  value.catch(() => topo.delete(ws.name));
  return value;
}
api.get('/topology', async (req, res) => res.json(await topology(req.ws, req.query.fresh === '1')));

const traced = new Set();
api.post('/trace', async (req, res) => {
  const { from, to, protocol, port, project, at } = req.body, t = await topology(req.ws, true);
  const { trace: ownTrace, file } = partsOf(req.ws);
  if (ownTrace) {
    const r = ownTrace(t, { from, to, protocol: ['tcp', 'udp', 'icmp'].includes(protocol) ? protocol : 'tcp', port });
    const b = r.page && await file(r.page, req.ws);
    if (b) { r.page.html = /html/.test(b.type) ? b.text : `<pre>${b.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`; }
    if (project) traced.add(`${accountId(req.ws)}:${project}`);
    return res.json(r);
  }
  const r = trace(t, { from, to, protocol: ['tcp', 'udp', 'icmp'].includes(protocol) ? protocol : 'tcp', port, at: Number.isNaN(Date.parse(at)) ? undefined : new Date(at).toISOString() });
  if (r.page?.s3) {
    const { text, type } = await getObjectText(req.ws, r.page.s3.bucket, r.page.s3.key);
    r.page.html = /html/.test(type) || /\.html?$/.test(r.page.s3.key) ? text : `<pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  }
  if (project) traced.add(`${accountId(req.ws)}:${project}`);
  if (!t.demo) await writeFlowLogs(req.ws, t.account, r.flows).catch((e) => { r.logError = e.name; });
  res.json(r);
});

// ---------- IAM ----------
const checked = new Map();
api.use(['/iam', '/logs'], awsOnly);
api.get('/iam', async (req, res) => {
  const t = await topology(req.ws, req.query.fresh === '1');
  const resources = [...t.buckets.flatMap((b) => [`arn:aws:s3:::${b.name}`, `arn:aws:s3:::${b.name}/*`, ...b.objects.slice(0, 5).map((o) => `arn:aws:s3:::${b.name}/${o.key}`)]), ...[t.tables, t.queues, t.topics, t.lambdas, t.roles].flatMap((l) => l.map((x) => x.arn)), ...t.instances.map((i) => `arn:aws:ec2:us-east-1:${t.account}:instance/${i.id}`), '*'];
  res.json({ principals: t.principals.map((p) => ({ ...p, usedBy: t.instances.filter((i) => i.role === p.id).map((i) => i.name) })), resources });
});
api.post('/iam/evaluate', async (req, res) => {
  const { principal, action, resource, context, draft, project } = req.body, t = await topology(req.ws), p = t.principals.find((x) => x.id === principal);
  if (!p) throw new UserError('Pick a role or user first. If the list is empty, apply lab 4 or lab 8.');
  if (!/^[a-z0-9-]+:[A-Za-z]+$/.test(action || '')) throw new UserError('Write the action as service:Action, for example s3:GetObject.');
  if (resource !== '*' && !/^arn:aws[\w-]*:[\w-]+:[\w-]*:\d*:.+/.test(resource || '')) throw new UserError('Write the resource as a full ARN, or * for all.');
  const ctx = Object.fromEntries(Object.entries(context && typeof context === 'object' ? context : {}).filter(([k, v]) => /^[\w-]+:[\w/.-]+$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, String(v)]));
  let who = p;
  if (String(draft || '').trim()) {
    let doc; try { doc = JSON.parse(draft); } catch (e) { throw new UserError(`The draft policy is not valid JSON: ${e.message}`); }
    if (!doc?.Statement) throw new UserError('A policy needs a Statement.');
    who = { ...p, policies: [...p.policies, { name: 'your draft', type: 'Draft, not saved', doc }] };
  }
  const r = decide(t, { principal: who, action, resource, context: ctx });
  if (project) { const k = `${accountId(req.ws)}:${project}`; checked.set(k, new Set([...(checked.get(k) || []), action.toLowerCase()])); }
  res.json(r);
});

// ---------- streaming commands ----------
/** Plain text output as it happens. The last line starts with \x1e and carries the result as JSON. */
function stream(res, work) {
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const emit = (s) => { if (s && !res.writableEnded && !res.destroyed) res.write(s); };
  // The command keeps going if the browser tab closes, so Terraform never loses its state half way.
  return work(emit).then((r) => ({ code: 0, ...r }), (e) => { if (!(e instanceof UserError)) console.error(e); emit((e instanceof UserError ? e.message : 'Something went wrong on the server.') + '\n'); return { code: 1 }; })
    .then((r) => { if (!res.destroyed) res.end('\x1e' + JSON.stringify(r)); });
}
api.post('/run', (req, res) => stream(res, async (emit) => {
  const line = String(req.body.line || '').trim();
  if (!line || line.length > 20_000) throw new UserError('Type a command first.');
  let as = null;
  if (req.body.as) {
    const t = await topology(req.ws, true), principal = (t.principals || []).find((p) => p.id === req.body.as);
    if (!principal) throw new UserError('That role or user no longer exists. Pick another identity under "Run as".');
    as = { t, principal };
  }
  const code = await runLine(req.ws, req.body.project, line, emit, as);
  topo.delete(req.ws.name);
  return { code };
}));
api.post('/stop', (req, res) => res.json({ stopped: stop(req.ws, req.body.project) }));

/** Runs one command of the cloud's own CLI for the palette, showing it in the console and handing back its JSON. */
const cliStep = (ws, project, emit) => async (args) => {
  const line = `${partsOf(ws).cli} ` + args.map(shellQuote).join(' ');
  emit(`$ ${line}\n`);
  let out = '';
  const code = await runLine(ws, project, line, (d) => { out += d; emit(d); });
  if (code) throw new UserError('That step failed, so the remaining steps were skipped.');
  try { return out.trim() ? JSON.parse(out) : {}; } catch { return {}; }
};
api.post('/create', (req, res) => stream(res, async (emit) => {
  const { type, params = {}, project } = req.body;
  const { makers, cli } = partsOf(req.ws);
  if (!Object.hasOwn(makers, type)) throw new UserError('Unknown resource type.');
  const t = await topology(req.ws, true); if (t.demo) throw engineDown(req.ws, ', so nothing can be created.');
  const folder = projectDir(req.ws, project);
  const dir = {
    zip: (file, name, text) => fs.writeFileSync(path.join(folder, file), zipSync({ [name]: strToU8(text) })),
    write: (file, text) => { checkFile(file, text); fs.writeFileSync(path.join(folder, file), text); },
    remove: (file) => { checkFile(file, ''); fs.rmSync(path.join(folder, file), { force: true }); },
  };
  try { const run = cliStep(req.ws, project, emit); return { id: await makers[type]({ [cli]: run, p: params, t, dir }) }; } finally { topo.delete(req.ws.name); }
}));
api.post('/act', (req, res) => stream(res, async (emit) => {
  const t = await topology(req.ws, true);
  if (t.demo) throw engineDown(req.ws, '.');
  const run = cliStep(req.ws, req.body.project, emit);
  try { const own = partsOf(req.ws); await own.act({ [own.cli]: run, t }, { id: String(req.body.id), verb: req.body.verb }); return {}; } finally { topo.delete(req.ws.name); }
}));

// ---------- project files ----------
api.get('/projects/:p/files', (req, res) => { const dir = projectDir(req.ws, req.params.p); res.json({ files: listFiles(dir), override: writeOverrideFor(req.ws, dir) }); });
api.put('/projects/:p/files/:name', (req, res) => {
  checkFile(req.params.name, req.body.content);
  const dir = projectDir(req.ws, req.params.p);
  if (listFiles(dir).length >= 30 && !fs.existsSync(path.join(dir, req.params.name))) throw new UserError('A project can hold up to 30 files.');
  fs.writeFileSync(path.join(dir, req.params.name), req.body.content); res.json({ ok: true });
});
api.delete('/projects/:p/files/:name', (req, res) => { checkFile(req.params.name, ''); fs.rmSync(path.join(projectDir(req.ws, req.params.p), req.params.name), { force: true }); res.json({ ok: true }); });
api.post('/projects/:p/restore', (req, res) => {
  if (isCustomProject(req.params.p)) {
    const lab = findCustom(req.ws, req.params.p); if (!lab) throw new UserError('Unknown project.');
    fs.writeFileSync(path.join(projectDir(req.ws, req.params.p), 'main.tf'), lab.starterTf); return res.json({ ok: true });
  }
  projectDir(req.ws, req.params.p); fs.cpSync(path.join(ROOT, 'labs', req.params.p), projectDir(req.ws, req.params.p), { recursive: true }); freshen(req.ws, req.params.p, true); res.json({ ok: true }); });
api.get('/projects/:p/state', (req, res) => res.json(tfState(projectDir(req.ws, req.params.p)).map(({ attributes, ...r }) => r)));

// ---------- labs ----------
const SAMPLE = [{ level: 'INFO', path: '/cart', status: 200, ms: 41 }, { level: 'INFO', path: '/checkout', status: 200, ms: 1830 }, { level: 'ERROR', path: '/checkout', status: 502, ms: 3004, msg: 'payment service timeout' }, { level: 'WARN', path: '/login', status: 401, ms: 65 }, { level: 'ERROR', path: '/cart', status: 500, ms: 12, msg: 'null cart id' }];
/** CloudWatch rejects events older than 14 days, so the sample file gets current timestamps. */
function freshen(ws, project, force = false) {
  if (project !== 'lab5') return;
  const f = path.join(projectDir(ws, project), 'events.json');
  if (!force && fs.existsSync(f) && fs.readFileSync(f, 'utf8').trim() !== '[]') return;
  const now = Date.now() - 60_000;
  fs.writeFileSync(f, JSON.stringify(SAMPLE.map((m, i) => ({ timestamp: now + i * 1000, message: JSON.stringify(m) })), null, 2) + '\n');
}
const outputs = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'terraform.tfstate'), 'utf8')).outputs || {}; } catch { return {}; } };
api.get('/labs', (req, res) => {
  if (req.ws.cloud === 'aws') freshen(req.ws, 'lab5');
  res.json(partsOf(req.ws).labs.map((l) => render(l, accountId(req.ws), outputs(projectDir(req.ws, l.id)))));
});
api.post('/labs/:id/verify', async (req, res) => {
  const lab = partsOf(req.ws).labs.find((l) => l.id === req.params.id); if (!lab) throw new UserError('Unknown lab.', 404);
  const t = await topology(req.ws, true); if (t.demo) throw engineDown(req.ws, ', so there is nothing to check.');
  const ws = req.ws, space = spaceOf(ws), key = (s) => `${space}:${lab.id}.${s}`;
  const ctx = {
    t, lab, history: ws.history, state: tfState(projectDir(ws, lab.id)), traced: traced.has(`${accountId(ws)}:${lab.id}`), checked: (a) => !!checked.get(`${accountId(ws)}:${lab.id}`)?.has(a.toLowerCase()), done: (s) => !!ws.progress[key(s)],
    logs: (group) => filterLogs(ws, { group }).catch(() => []),
    versions: async (Bucket, Key) => { try { return ((await (await clients(ws)).s3.send(new ListObjectVersionsCommand({ Bucket, Prefix: Key }))).Versions || []).length; } catch { return 0; } },
  };
  const steps = [];
  for (const s of lab.steps) {
    const r = await s.check(ctx);
    // A finished step stays finished: the last step of lab 6 removes what the first one built.
    if (r.ok) ws.progress[key(s.id)] = true;
    steps.push({ id: s.id, ok: r.ok || ctx.done(s.id), detail: r.ok || !ctx.done(s.id) ? r.detail : 'Done earlier.' });
  }
  saveWorkspace(ws);
  res.json({ steps, passed: steps.every((s) => s.ok) });
});

// ---------- progressive hints and solutions ----------
api.get('/labs/:id/assist', (req, res) => {
  const lab = findLab(req.params.id); if (!lab) throw new UserError('Unknown lab.', 404);
  const cloud = labCloud(lab.id);
  if (!ENABLED_CLOUDS.includes(cloud)) throw new UserError(howToEnable(cloud));
  const fill = (h) => h.replaceAll('{{account}}', cloud === req.ws.cloud ? accountId(req.ws) : '<account>');
  res.json({ id: lab.id, cloud, title: lab.title, hints: hintsFor(lab.id).map(fill), solution: solutionFiles(lab.id) });
});

// ---------- break-fix incident drills ----------
const drillDone = (ws, d) => d.cloud === 'aws' ? !!(ws.progress[`localstack:${d.project}.done`] || ws.progress[`moto:${d.project}.done`]) : !!ws.progress[`${d.cloud}:${d.project}.done`];
api.get('/drills', (req, res) => res.json(DRILLS.filter((d) => ENABLED_CLOUDS.includes(d.cloud)).map((d) => publicDrill(d, drillDone(req.ws, d)))));
const drillFor = (req) => {
  const d = drillById(req.params.id); if (!d) throw new UserError('Unknown drill.', 404);
  if (!ENABLED_CLOUDS.includes(d.cloud)) throw new UserError(howToEnable(d.cloud));
  if (d.cloud !== req.ws.cloud) throw new UserError(`This drill is on ${CLOUD_NAMES[d.cloud]}. Switch to ${CLOUD_NAMES[d.cloud]} first.`);
  return d;
};
/** Opens the drill folder. restart: true puts the broken Terraform back. */
api.post('/drills/:id/load', (req, res) => {
  const d = drillFor(req), dir = projectDir(req.ws, d.project), file = path.join(dir, 'main.tf');
  if (req.body?.restart || !fs.existsSync(file)) fs.writeFileSync(file, d.brokenTf);
  res.json({ project: d.project, cloud: d.cloud });
});
api.get('/drills/:id/solution', (req, res) => { const d = drillFor(req); res.json({ id: d.id, solution: { 'main.tf': d.solutionTf } }); });
api.post('/drills/:id/verify', async (req, res) => {
  const d = drillFor(req), ws = req.ws;
  const tf = fs.readFileSync(path.join(projectDir(ws, d.project), 'main.tf'), 'utf8');
  let t = null; try { t = await topology(ws, true); } catch { t = null; }
  const r = verifyDrill(d, tf, t);
  if (r.passed) { ws.progress[`${spaceOf(ws)}:${d.project}.done`] = true; saveWorkspace(ws); }
  res.json({ ...r, done: drillDone(ws, d) });
});

// ---------- v3.2.0: custom labs and JSON lab packs ----------
const customFor = (req) => {
  const id = req.params.id;
  if (!CUSTOM_ID.test(id || '')) throw new UserError('Unknown custom lab.', 404);
  const lab = findCustom(req.ws, id); if (!lab) throw new UserError('There is no custom lab "' + id + '".', 404);
  return lab;
};
api.get('/custom-labs', (req, res) => { const labs = readCustom(req.ws); res.json({ labs: labs.map((l) => publicCustom(req.ws, l)), max: 50, cohort: req.ws.cohort || '' }); });
api.post('/custom-labs', (req, res) => { const lab = saveCustom(req.ws, req.body || {}); res.status(201).json(publicCustom(req.ws, lab)); });
api.get('/custom-labs/export', (req, res) => {
  const { pack, filename } = exportPack(req.ws, req.query.id ? String(req.query.id) : undefined);
  res.set('Content-Disposition', 'attachment; filename="' + filename + '"');
  res.type('application/json').send(JSON.stringify(pack, null, 2));
});
api.post('/custom-labs/import', (req, res) => {
  const body = req.body || {};
  const pack = body && typeof body === 'object' && body.pack !== undefined ? body.pack : body;
  res.json(importPack(req.ws, pack, body?.mode === 'replace' ? 'replace' : 'keep'));
});
api.get('/custom-labs/:id', (req, res) => res.json(publicCustom(req.ws, customFor(req))));
api.put('/custom-labs/:id', (req, res) => { const lab = customFor(req); res.json(publicCustom(req.ws, saveCustom(req.ws, req.body || {}, { id: lab.id }))); });
api.delete('/custom-labs/:id', (req, res) => { const lab = customFor(req); deleteCustom(req.ws, lab.id); res.json({ ok: true, deleted: lab.id }); });
/** Opens the custom lab folder in its own cloud. restart: true puts the starter Terraform back. */
api.post('/custom-labs/:id/load', (req, res) => {
  const lab = customFor(req);
  if (!ENABLED_CLOUDS.includes(lab.cloud)) throw new UserError(howToEnable(lab.cloud));
  if (lab.cloud !== req.ws.cloud) throw new UserError('This custom lab is on ' + CLOUD_NAMES[lab.cloud] + '. Switch to ' + CLOUD_NAMES[lab.cloud] + ' first.');
  const dir = projectDir(req.ws, lab.id), file = path.join(dir, 'main.tf');
  if (req.body?.restart || !fs.existsSync(file)) fs.writeFileSync(file, lab.starterTf);
  res.json({ project: lab.id, cloud: lab.cloud });
});
api.get('/custom-labs/:id/assist', (req, res) => { const lab = customFor(req); res.json({ id: lab.id, cloud: lab.cloud, title: lab.title, hints: lab.hints, solution: { 'main.tf': lab.solutionTf } }); });
api.post('/custom-labs/:id/verify', (req, res) => {
  const lab = customFor(req), ws = req.ws;
  if (lab.cloud !== ws.cloud) throw new UserError('This custom lab is on ' + CLOUD_NAMES[lab.cloud] + '. Switch to ' + CLOUD_NAMES[lab.cloud] + ' first.');
  const file = path.join(projectDir(ws, lab.id), 'main.tf');
  const tf = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const r = verifyCustom(lab, tf);
  if (r.passed) markCustomDone(ws, lab.id);
  res.json({ ...r, done: customDone(ws, lab.id) });
});

// ---------- logs ----------
api.get('/logs', async (req, res) => {
  const { group, pattern } = req.query;
  let match; try { match = compilePattern(pattern); } catch (e) { if (e instanceof PatternError) throw new UserError(e.message); throw e; }
  if (!(await engineHealth(req.ws.engine)).up) return res.json([]);
  const events = await filterLogs(req.ws, { group: String(group), limit: 5000 }).catch((e) => { if (e.name === 'ResourceNotFoundException') throw new UserError('That log group no longer exists.', 404); throw e; });
  res.json(events.filter((e) => match(e.message)).sort((a, b) => b.at - a.at).slice(0, 500));
});

app.use((err, _req, res, _next) => {
  if (res.headersSent) return res.end();
  const known = err instanceof UserError || err.type?.startsWith('entity.');
  if (!known) console.error(err);
  res.status(known ? err.status || 400 : 502).json({ error: known ? err.message : `The simulated ${CLOUD_NAMES[_req.ws?.cloud || 'aws']} engine returned an error (${err.name || 'unknown'}).` });
});

ensureData();
await startGateways();
if (AZURE_ENABLED) await startAzureGateway();
if (GCP_ENABLED) await startGcpGateway();
if (OCI_ENABLED) await startOciGateway();
topoClear = (name) => topo.delete(name);
startSweeper();
const server = app.listen(PORT, HOST, () => console.log(`Cloud Simulator on http://${HOST}:${PORT} (data in ${DATA_DIR})`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); });
