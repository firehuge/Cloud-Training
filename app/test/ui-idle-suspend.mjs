// Idle auto-suspend and restore, locally on this machine. It starts its own Cloud Simulator on a free port with a
// short IDLE_TIMEOUT_MS, plus a small pretend cloud (and stub terraform/aws commands) so no Docker, simulator or
// remote server is needed:
//   CHROME=/usr/bin/google-chrome node test/ui-idle-suspend.mjs
// Checks the API behaviour and drives the page in headless Chrome, failing on console errors and outside requests.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..');
const TIMEOUT = Number(process.env.IDLE_TIMEOUT_MS || 4000);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-idle-'));
const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// ---------- pretend cloud and stub commands ----------
const BIN = path.join(TMP, 'bin'); fs.mkdirSync(BIN);
const STUB_STATE = path.join(TMP, 'cloud.json');
fs.writeFileSync(path.join(TMP, 'cloud.mjs'), String.raw`import fs from 'node:fs';
import http from 'node:http';
const STATE = new URL('./cloud.json', import.meta.url).pathname;
const load = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } };
const save = (s) => { fs.writeFileSync(STATE + '.tmp', JSON.stringify(s)); fs.renameSync(STATE + '.tmp', STATE); };
const acct = (s, k) => (s[k] ||= { vpcs: [], buckets: [] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mode = process.argv[2];
if (mode === 'serve') {
  http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString('utf8');
    const url = new URL(req.url, 'http://x');
    const xml = (t) => { res.setHeader('content-type', 'text/xml'); res.end(t); };
    const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (url.pathname === '/_localstack/health' || url.pathname === '/health' || url.pathname === '/moto-api/config') return json({ version: 'stub' });
    const s = load();
    const key = /Credential=([^/,]+)/.exec(req.headers.authorization || '')?.[1] || 'anon';
    const a = acct(s, key);
    if (req.headers['x-amz-target']) return json(/ListTables/.test(req.headers['x-amz-target']) ? { TableNames: [] } : /ListQueues/.test(req.headers['x-amz-target']) ? { QueueUrls: [] } : /DescribeLogGroups/.test(req.headers['x-amz-target']) ? { logGroups: [] } : {});
    if (url.pathname.startsWith('/2015-03-31/functions')) return json({ Functions: [] });
    if (url.pathname.startsWith('/2013-04-01/hostedzone')) return xml('<ListHostedZonesResponse xmlns="https://route53.amazonaws.com/doc/2013-04-01/"><HostedZones></HostedZones><IsTruncated>false</IsTruncated><MaxItems>100</MaxItems></ListHostedZonesResponse>');
    const form = new URLSearchParams(body), action = form.get('Action') || url.searchParams.get('Action');
    if (action) {
      const wrap = (n, inner) => xml('<' + n + 'Response xmlns="http://x"><' + n + 'Result>' + inner + '</' + n + 'Result><ResponseMetadata><RequestId>r</RequestId></ResponseMetadata></' + n + 'Response>');
      if (action === 'DescribeVpcs') return xml('<DescribeVpcsResponse xmlns="http://ec2.amazonaws.com/doc/2016-11-15/"><requestId>r</requestId><vpcSet>' + a.vpcs.map((v) => '<item><vpcId>' + v.id + '</vpcId><state>available</state><cidrBlock>' + v.cidr + '</cidrBlock><isDefault>false</isDefault><tagSet><item><key>Name</key><value>' + v.name + '</value></item></tagSet></item>').join('') + '</vpcSet></DescribeVpcsResponse>');
      if (action.startsWith('Describe')) return xml('<' + action + 'Response xmlns="http://ec2.amazonaws.com/doc/2016-11-15/"><requestId>r</requestId></' + action + 'Response>');
      if (action === 'GetAccountAuthorizationDetails') return wrap(action, '<UserDetailList/><RoleDetailList/><GroupDetailList/><Policies/><IsTruncated>false</IsTruncated>');
      if (action === 'ListRoles') return wrap(action, '<Roles/><IsTruncated>false</IsTruncated>');
      if (action === 'ListUsers') return wrap(action, '<Users/><IsTruncated>false</IsTruncated>');
      if (action === 'ListTopics' || action === 'ListSubscriptions') return wrap(action, '');
      if (action === 'ListCertificates') return json({ CertificateSummaryList: [] });
      return wrap(action, '');
    }
    if (req.method === 'GET' && url.pathname === '/') return xml('<?xml version="1.0" encoding="UTF-8"?><ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Owner><ID>o</ID></Owner><Buckets>' + a.buckets.map((b) => '<Bucket><Name>' + b + '</Name><CreationDate>2026-01-01T00:00:00.000Z</CreationDate></Bucket>').join('') + '</Buckets></ListAllMyBucketsResult>');
    const b = /^\/([^/?]+)/.exec(url.pathname)?.[1];
    if (b && req.method === 'DELETE') { a.buckets = a.buckets.filter((x) => x !== b); save(s); res.statusCode = 204; return res.end(); }
    if (b && req.method === 'GET') {
      if (url.searchParams.has('versions')) return xml('<ListVersionsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>' + b + '</Name><IsTruncated>false</IsTruncated></ListVersionsResult>');
      if (url.searchParams.has('tagging')) { res.statusCode = 404; return xml('<Error><Code>NoSuchTagSet</Code></Error>'); }
      return xml('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>' + b + '</Name><IsTruncated>false</IsTruncated><KeyCount>0</KeyCount></ListBucketResult>');
    }
    res.statusCode = 404; xml('<Error><Code>NotFound</Code></Error>');
  }).listen(0, '127.0.0.1', function () { fs.writeFileSync(process.env.STUB_PORT_FILE, String(this.address().port)); });
} else if (mode === 'terraform') {
  const args = process.argv.slice(3), cmd = args[0], cwd = process.cwd(), key = process.env.AWS_ACCESS_KEY_ID || 'anon';
  const stateFile = cwd + '/terraform.tfstate';
  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return null; } };
  if (cmd === 'init') { fs.mkdirSync(cwd + '/.terraform', { recursive: true }); console.log('Terraform has been successfully initialized!'); process.exit(0); }
  if (cmd === 'apply') {
    // The "job" workspace gets a slow apply, so the job is still running well past the idle timeout.
    if (/idle-job-/.test(cwd)) await sleep(Number(fs.readFileSync(new URL('./apply-ms', import.meta.url), 'utf8')));
    const s = load(), a = acct(s, key);
    if (!a.vpcs.some((v) => v.name === 'sandbox-vpc')) a.vpcs.push({ id: 'vpc-' + Math.random().toString(16).slice(2, 10), name: 'sandbox-vpc', cidr: '10.50.0.0/16' });
    save(s);
    fs.writeFileSync(stateFile, JSON.stringify({ version: 4, terraform_version: '1.9.8', resources: [{ mode: 'managed', type: 'aws_vpc', name: 'sandbox', instances: [{ attributes: { id: a.vpcs[0].id, tags: { Name: 'sandbox-vpc' } } }] }] }));
    console.log('Apply complete! Resources: 1 added, 0 changed, 0 destroyed.');
    process.exit(0);
  }
  if (cmd === 'destroy') {
    const s = load(), a = acct(s, key); a.vpcs = []; save(s);
    fs.writeFileSync(stateFile, JSON.stringify({ version: 4, resources: [] }));
    console.log('Destroy complete! Resources: 1 destroyed.');
    process.exit(0);
  }
  if (cmd === 'plan') {
    const s = load(), a = acct(s, key), st = readState();
    if ((st?.resources || []).length && a.vpcs.length) { console.log('No changes. Your infrastructure matches the configuration.'); process.exit(0); }
    console.log('Plan: 1 to add'); process.exit(args.includes('-detailed-exitcode') ? 2 : 0);
  }
  process.exit(0);
} else if (mode === 'aws') {
  const args = process.argv.slice(3), key = process.env.AWS_ACCESS_KEY_ID || 'anon', s = load(), a = acct(s, key), j = args.join(' ');
  let m;
  if ((m = /^s3 mb s3:\/\/(\S+)/.exec(j))) { if (!a.buckets.includes(m[1])) a.buckets.push(m[1]); save(s); console.log('make_bucket: ' + m[1]); process.exit(0); }
  if ((m = /^s3 rb s3:\/\/(\S+)/.exec(j))) { a.buckets = a.buckets.filter((x) => x !== m[1]); save(s); process.exit(0); }
  if (/^ec2 delete-vpc/.test(j)) { const id = args[args.indexOf('--vpc-id') + 1]; a.vpcs = a.vpcs.filter((v) => v.id !== id); save(s); process.exit(0); }
  console.log('{}'); process.exit(0);
}
`);
for (const t of ['terraform', 'aws']) { fs.writeFileSync(path.join(BIN, t), `#!/bin/sh
exec node ${path.join(TMP, 'cloud.mjs')} ${t} "$@"
`, { mode: 0o755 }); }
fs.writeFileSync(path.join(TMP, 'apply-ms'), String(Math.ceil(TIMEOUT * 3.5)));
const portFile = path.join(TMP, 'port');
const stub = spawn(process.execPath, [path.join(TMP, 'cloud.mjs'), 'serve'], { env: { ...process.env, STUB_STATE, STUB_PORT_FILE: portFile }, stdio: 'ignore' });
for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
const CLOUD = 'http://127.0.0.1:' + fs.readFileSync(portFile, 'utf8');
const PORT = await free(), BASE = `http://127.0.0.1:${PORT}`, DATA = path.join(TMP, 'data');
const serverLog = fs.openSync(path.join(TMP, 'server.log'), 'w');
const server = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PATH: BIN + ':' + process.env.PATH, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, IDLE_TIMEOUT_MS: String(TIMEOUT), STUB_APPLY_MS: String(Math.ceil(TIMEOUT * 3.5)), STUB_STATE, LOCALSTACK_URL: CLOUD, MOTO_URL: CLOUD, AZURE_ENDPOINT: CLOUD, GCP_ENDPOINT: CLOUD, ENABLED_CLOUDS: 'aws', APP_PASSWORD: '', TF_CONCURRENCY: '4' }, stdio: ['ignore', serverLog, serverLog] });
let cleaned = false;
const cleanup = () => { if (cleaned) return; cleaned = true; for (const p of [server, stub]) { try { p.kill('SIGKILL'); } catch { /* gone */ } } if (!process.env.KEEP_TMP) fs.rmSync(TMP, { recursive: true, force: true }); };
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(1); });
let up = false;
for (let i = 0; i < 150 && !up; i++) { up = await fetch(BASE + '/healthz').then((r) => r.ok, () => false); if (!up) await new Promise((r) => setTimeout(r, 100)); }
if (!up) { console.log('The server did not start.'); cleanup(); process.exit(1); }

const stamp = Date.now().toString(36);
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 800)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookies = new Map();
async function call(ws, path, method = 'GET', body, { noCookie = false } = {}) {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'x-workspace': ws, ...(!noCookie && cookies.has(ws) ? { cookie: cookies.get(ws) } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  if (noCookie && r.headers.get('set-cookie')) cookies.delete(ws);
  const set = r.headers.get('set-cookie'); if (set) cookies.set(ws, set.split(';')[0]);
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
async function run(ws, line, project = 'sandbox') {
  const r = await fetch(BASE + '/api/run', { method: 'POST', headers: { 'x-workspace': ws, 'content-type': 'application/json', ...(cookies.has(ws) ? { cookie: cookies.get(ws) } : {}) }, body: JSON.stringify({ project, line }) });
  const text = await r.text(), at = text.lastIndexOf('\x1e');
  return { text: at < 0 ? text : text.slice(0, at), code: at < 0 ? 1 : JSON.parse(text.slice(at + 1)).code };
}
const status = async (ws) => (await call(ws, '/workspace/idle')).data;
const topo = async (ws) => (await call(ws, '/topology?fresh=1')).data;
const userVpcs = (t) => (t.vpcs || []).filter((v) => !v.isDefault).map((v) => v.name).sort();
async function waitFor(fn, ms, every = 300) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(every); } return null; }

// ---------- 1. an active workspace, and one running a job, are not suspended ----------
const act = 'idle-active-' + stamp;
await call(act, '/workspace');
await call(act, '/projects/sandbox/files');
check('apply for the active workspace', (await run(act, 'terraform init')).code === 0);
check('apply creates the sandbox VPC', /Apply complete/.test((await run(act, 'terraform apply -auto-approve')).text));
const beats = [];
const keepAlive = setInterval(() => { const t = Date.now(); call(act, '/workspace/activity', 'POST', {}).then((r) => beats.push({ ms: Date.now() - t, suspended: r.data.suspended, pausing: r.data.pausing })); }, Math.max(500, TIMEOUT / 3));
await sleep(TIMEOUT * 2.5);
clearInterval(keepAlive);
let st = await status(act);
check('active workspace is not suspended while it is used', !st.suspended && !st.pausing, JSON.stringify(st) + ' beats=' + JSON.stringify(beats));
check('keep-alive answers promptly and never sees the workspace paused', beats.length >= 3 && beats.every((b) => b.ms < 1000 && !b.suspended && !b.pausing), JSON.stringify(beats));
check('active workspace still has its VPC', userVpcs(await topo(act)).includes('sandbox-vpc'));

const job = 'idle-job-' + stamp;
await call(job, '/workspace');
await call(job, '/projects/sandbox/files');
await run(job, 'terraform init');
const applying = run(job, 'terraform apply -auto-approve');
let jobDone = false; applying.then(() => { jobDone = true; });
const seenRunning = [];
const end = Date.now() + TIMEOUT * 2.5;
while (Date.now() < end && !jobDone) { seenRunning.push(await status(job)); await sleep(400); }
check('the Terraform job was still running past the idle timeout', seenRunning.length > 0 && !jobDone, 'done early');
check('workspace with a running Terraform job is not suspended', seenRunning.length > 0 && seenRunning.every((s) => !s.suspended), JSON.stringify(seenRunning.at(-1)));
check('the job finishes normally', /Apply complete/.test((await applying).text));

// ---------- 2. an idle workspace is suspended; files, progress and PIN stay ----------
const idleWs = 'idle-pin-' + stamp;
await call(idleWs, '/workspace');
const pinSet = await call(idleWs, '/workspace/pin', 'POST', { pin: '2468' });
check('PIN set', pinSet.data.ok === true, JSON.stringify(pinSet.data) + ' cookie=' + cookies.get(idleWs));
const filesBefore = (await call(idleWs, '/projects/sandbox/files')).data.files;
await call(idleWs, '/projects/sandbox/files/notes.md', 'PUT', { content: '# my notes\nkeep me\n' });
const pinApply = await run(idleWs, 'terraform apply -auto-approve'); check('apply in the PIN workspace', /Apply complete/.test(pinApply.text), pinApply.text.slice(-500));
check('CLI bucket created', (await run(idleWs, 'aws s3 mb s3://idle-cli-' + stamp)).code === 0);
const progressBefore = (await call(idleWs, '/progress')).data;
const suspended = await waitFor(async () => { const s = await status(idleWs); return s.suspended && !s.pausing ? s : null; }, TIMEOUT * 12);
check('idle workspace is suspended after the timeout', !!suspended, JSON.stringify(await status(idleWs)));
check('suspend summary names the cloud and resources', suspended?.summary?.resources >= 2 && suspended.summary.clouds.includes('localstack'), JSON.stringify(suspended?.summary));
// Status and topology polling do not wake it.
for (let i = 0; i < 3; i++) { await status(idleWs); await topo(idleWs); }
await sleep(500);
check('background polling does not restore a paused workspace', (await status(idleWs)).suspended === true);
// Locked: a request without the PIN is refused and does not restore.
// A browser that has not unlocked it: no unlock cookie is sent.
const locked = await call(idleWs, '/workspace', 'GET', undefined, { noCookie: true });
check('paused workspace with a PIN still asks for the PIN', locked.status === 423, locked.status);
check('a refused request does not restore it', (await call(idleWs, '/workspace/access')).data.pin === true && (await status(idleWs)).suspended === true);
const refusedAct = await call(idleWs, '/workspace/activity', 'POST', {}, { noCookie: true });
check('activity without the unlock cookie is refused and does not restore it', refusedAct.status === 423 && (await status(idleWs)).suspended === true, refusedAct.status);
const unlock = await call(idleWs, '/workspace/unlock', 'POST', { pin: '2468' });
check('the PIN still unlocks it', unlock.data.ok === true, JSON.stringify(unlock.data));

// ---------- 3. returning restores ----------
const back = await call(idleWs, '/workspace/activity', 'POST', {});
check('returning restores the workspace', back.data.restored === true && back.data.suspended === false, JSON.stringify(back.data));
const t = await topo(idleWs);
check('Terraform VPC is back', userVpcs(t).includes('sandbox-vpc'), JSON.stringify(userVpcs(t)));
check('CLI bucket is back', (t.buckets || []).some((b) => b.name === 'idle-cli-' + stamp), JSON.stringify((t.buckets || []).map((b) => b.name)));
const filesAfter = (await call(idleWs, '/projects/sandbox/files')).data.files;
check('learner files are kept, including new notes', filesAfter.some((f) => f.name === 'notes.md' && f.content.includes('keep me')) && filesBefore.every((f) => filesAfter.some((g) => g.name === f.name)), JSON.stringify(filesAfter.map((f) => f.name)));
const progressAfter = (await call(idleWs, '/progress')).data;
check('lab progress is kept', JSON.stringify(progressAfter.labs.map((l) => l.best)) === JSON.stringify(progressBefore.labs.map((l) => l.best)));
check('plan after restore is clean', /No changes/.test((await run(idleWs, 'terraform plan -detailed-exitcode')).text));
const again = await Promise.all([call(idleWs, '/workspace/activity', 'POST', {}), call(idleWs, '/workspace/resume', 'POST', {})]);
check('restoring an active workspace does nothing', again.every((r) => r.data.suspended === false && !r.data.restored));

// ---------- browser ----------
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
const ui = 'idle-ui-' + stamp;
try {
  await page.goto(BASE); await page.fill('dialog input', ui); await page.click('dialog button.primary'); await page.waitForSelector('.lab');
  await page.click('#views [data-view=cli]');
  await page.fill('#cmd', 'terraform apply -auto-approve'); await page.press('#cmd', 'Enter');
  await page.waitForFunction(() => document.getElementById('stopBtn').hidden, null, { timeout: 240_000 });
  await page.waitForTimeout(1000);
  check('browser shows the VPC before the pause', await page.locator('#canvas .node', { hasText: 'sandbox-vpc' }).count() > 0);
  await page.click('#wsButton');
  const note = await page.locator('.idlerow').textContent();
  check('workspace dialog explains idle auto-pause', /Idle auto-pause/.test(note) && /restored automatically/.test(note), note);
  check('workspace dialog offers Pause now', await page.locator('[data-pause]').count() === 1);
  await page.keyboard.press('Escape');
  // Leave the page open without touching it. Its background refresh must not keep it awake.
  const banner = page.locator('#idleBanner');
  await banner.waitFor({ state: 'visible', timeout: TIMEOUT * 15 });
  const pausedText = await banner.textContent();
  check('open page shows that the sandbox was paused', /paused/.test(pausedText), pausedText);
  check('paused workspace freed its VPC', !userVpcs(await topo(ui)).includes('sandbox-vpc') || (await status(ui)).suspended, JSON.stringify(userVpcs(await topo(ui))));
  await sleep(TIMEOUT * 2);
  check('the paused banner stays while nobody is there', (await status(ui)).suspended === true && /paused/.test(await banner.textContent()));
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/idle-paused.png' });
  // The user comes back and clicks.
  // Record every banner text change, even one that lasts only a few milliseconds on a fast local stub.
  const seen = [];
  await page.evaluate(() => { const b = document.getElementById('idleBanner'); window.__idleSeen = [b.textContent]; new MutationObserver(() => window.__idleSeen.push(b.textContent)).observe(b, { childList: true, characterData: true, subtree: true }); });
  const watch = setInterval(async () => { try { seen.push(await banner.textContent()); } catch { /* gone */ } }, 100);
  await page.mouse.click(640, 400);
  const restored = await waitFor(async () => { const s = await status(ui); return !s.suspended && !s.restoring ? s : null; }, 180_000);
  await page.waitForTimeout(2500);
  clearInterval(watch);
  seen.push(...(await page.evaluate(() => window.__idleSeen || [])));
  check('clicking restores the workspace', !!restored, JSON.stringify(await status(ui)));
  check('browser showed the restoring banner', seen.some((s) => /Welcome back/.test(s) && /restoring your workspace resources/.test(s)), JSON.stringify([...new Set(seen)]));
  check('banner is gone after restore', await banner.isHidden());
  await page.waitForFunction(() => [...document.querySelectorAll('#canvas .node')].some((n) => n.textContent.includes('sandbox-vpc')), null, { timeout: 30_000 }).catch(() => {});
  check('canvas shows the VPC again', await page.locator('#canvas .node', { hasText: 'sandbox-vpc' }).count() > 0);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/idle-restored.png' });
  // Pause now from the workspace dialog, then Resume now.
  await page.click('#wsButton'); await page.click('[data-pause]');
  await banner.waitFor({ state: 'visible', timeout: 120_000 });
  check('Pause now pauses the workspace', (await status(ui)).suspended === true);
  await page.click('#idleResume');
  await waitFor(async () => !(await status(ui)).suspended, 180_000);
  await page.waitForTimeout(2000);
  check('Resume now restores the workspace', (await status(ui)).suspended === false && await page.locator('#canvas .node', { hasText: 'sandbox-vpc' }).count() > 0);
} catch (e) { check('browser flow finished', false, e.stack); }
check('no console errors', problems.length === 0, problems.join('\n'));
check('no external requests', outside.length === 0, outside.join('\n'));
await browser.close();
console.log(passed + ' passed, ' + failed + ' failed');
cleanup();
process.exit(failed ? 1 : 0);
