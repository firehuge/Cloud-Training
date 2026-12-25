// The Admin Server Status Dashboard in headless Chrome. It starts its own Cloud Simulator servers on free ports, plus the small
// pretend cloud and stub terraform/aws commands from the idle-suspend test, so no Docker or simulator is needed:
//   CHROME=/usr/bin/google-chrome SHOTS=/tmp/shots node test/ui-admin.mjs
// Checks the disabled, logged-out and logged-in views, Pause, Resume, the 2-step Delete, Sign out, the 1280px header,
// and fails on console errors and outside requests.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-admin-ui-'));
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
fs.writeFileSync(path.join(TMP, 'apply-ms'), String(20000));
const portFile = path.join(TMP, 'port');
const stub = spawn(process.execPath, [path.join(TMP, 'cloud.mjs'), 'serve'], { env: { ...process.env, STUB_STATE, STUB_PORT_FILE: portFile }, stdio: 'ignore' });
for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
const CLOUD = 'http://127.0.0.1:' + fs.readFileSync(portFile, 'utf8');
const PORT = await free(), OFF_PORT = await free(), BASE = `http://127.0.0.1:${PORT}`, OFF = `http://127.0.0.1:${OFF_PORT}`, DATA = path.join(TMP, 'data');
const servers = [];
async function start(port, extra) {
  const s = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PATH: BIN + ':' + process.env.PATH, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: port === PORT ? DATA : path.join(TMP, 'off-data'), IDLE_TIMEOUT_MINUTES: '0', LOCALSTACK_URL: CLOUD, MOTO_URL: CLOUD, AZURE_ENDPOINT: CLOUD, GCP_ENDPOINT: CLOUD, OCI_ENDPOINT: CLOUD, ENABLED_CLOUDS: 'aws,azure,gcp', OCI_ENABLED: '', APP_PASSWORD: '', ADMIN_PASSWORD: '', ...extra }, stdio: ['ignore', 'ignore', 'inherit'] });
  servers.push(s);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) { if (await fetch(base + '/healthz').then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('The server did not start.');
}
let cleaned = false;
const cleanup = () => { if (cleaned) return; cleaned = true; for (const p of [...servers, stub]) { try { p.kill('SIGKILL'); } catch { /* gone */ } } if (!process.env.KEEP_TMP) fs.rmSync(TMP, { recursive: true, force: true }); };
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(1); });
{ const d = path.join(DATA, 'ws', 'ann'); fs.mkdirSync(d, { recursive: true }); const { hashPin } = await import('../server/pin.js'); fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ cloud: 'aws', engine: 'localstack', progress: {}, history: [], pin: hashPin('4821') })); }
await start(PORT, { ADMIN_PASSWORD: 'admin-ui-pass' });
await start(OFF_PORT, {});

let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 800)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(ws, p, method = 'GET', body) {
  const r = await fetch(BASE + '/api' + p, { method, headers: { 'x-workspace': ws, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
async function run(ws, line) {
  const r = await fetch(BASE + '/api/run', { method: 'POST', headers: { 'x-workspace': ws, 'content-type': 'application/json' }, body: JSON.stringify({ project: 'sandbox', line }) });
  const text = await r.text(), at = text.lastIndexOf('\x1e');
  return at < 0 ? text : text.slice(0, at);
}
async function adminApi(p, method = 'GET', body, cookie) {
  const r = await fetch(BASE + '/api/admin' + p, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

// ---------- workspaces: ann (deployed, PIN), bob (deployed), gone-soon (deployed), and an empty one ----------
for (const ws of ['bob', 'gone-soon']) {
  await call(ws, '/projects/sandbox/files');
  check(ws + ': apply', /Apply complete/.test(await run(ws, 'terraform init') + await run(ws, 'terraform apply -auto-approve')));
}
await call('empty-one', '/workspace');
fs.mkdirSync(path.join(DATA, 'ws', 'empty-one'), { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const problems = [], outside = [];
function watch(page, base) {
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('page: ' + e.message));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
  page.on('dialog', (d) => { problems.push('browser dialog: ' + d.message()); d.dismiss(); });
}
const shot = async (page, n) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); } };
async function enter(page, base, name) {
  await page.goto(base); await page.evaluate(() => localStorage.clear()); await page.goto(base);
  await page.fill('dialog[open] input[name=n]', name); await page.click('dialog[open] button.primary'); await page.waitForSelector('.lab');
}
const rowState = (page, id) => page.locator(`#adminTable tr[data-ws="${id}"]`).getAttribute('data-state');
async function waitRow(page, id, state) { for (let i = 0; i < 100; i++) { if ((await rowState(page, id).catch(() => null)) === state) return true; await sleep(150); } return false; }

try {
  // ---------- disabled ----------
  const off = await browser.newPage({ viewport: { width: 1280, height: 800 } }); watch(off, OFF);
  await enter(off, OFF, 'visitor');
  check('Admin button is in the top bar', await off.locator('#adminButton').isVisible());
  await off.click('#adminButton'); await off.waitForSelector('#adminDisabled');
  const offText = await off.locator('#admin').textContent();
  check('disabled view explains --admin-password and ADMIN_PASSWORD', /--admin-password/.test(offText) && /ADMIN_PASSWORD/.test(offText), offText);
  check('disabled view has no password field or admin controls', (await off.locator('#admin input').count()) === 0 && (await off.locator('#adminTable').count()) === 0);
  await shot(off, 'admin-disabled');
  await off.click('#admin [data-close]');
  check('disabled API answers 403', (await fetch(OFF + '/api/admin/status')).status === 403);
  await off.close();

  // ---------- header at 1280 ----------
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); watch(page, BASE);
  await enter(page, BASE, 'header-check-name-24ch');
  for (const w of [1024, 1280, 1920]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(250);
    const fit = await page.evaluate(() => { const tops = [...document.querySelectorAll('.top button')].filter((b) => b.getBoundingClientRect().width).map((b) => Math.round(b.getBoundingClientRect().top)); return { ok: document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.top button')].every((b) => { const r = b.getBoundingClientRect(); return !r.width || r.right <= innerWidth + 1; }), rows: new Set(tops).size, ws: document.getElementById('wsButton').offsetWidth }; });
    check('the header fits on one row at ' + w, fit.ok, JSON.stringify(fit));
    await shot(page, 'admin-header-' + w);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // ---------- logged out ----------
  await page.click('#adminButton'); await page.waitForSelector('#adminLogin');
  check('logged-out view asks for the password', await page.locator('#adminPassword').isVisible());
  check('no dashboard before signing in', (await page.locator('#adminKpis').count()) === 0);
  await page.fill('#adminPassword', 'wrong-password'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /not right/.test(document.getElementById('adminLoginError')?.textContent || ''));
  check('wrong password shows an error (Enter submits)', /not right/.test(await page.locator('#adminLoginError').textContent()));
  await shot(page, 'admin-wrong-password');
  await page.fill('#adminPassword', 'admin-ui-pass'); await page.keyboard.press('Enter');
  await page.waitForSelector('#adminKpis');
  check('right password opens the dashboard', true);
  const cookie = (await page.context().cookies()).find((c) => c.name === 'cloud_simulator_admin');
  check('admin cookie is HttpOnly and SameSite=Strict', cookie?.httpOnly && cookie.sameSite === 'Strict', JSON.stringify(cookie));

  // ---------- dashboard ----------
  check('four KPI cards', (await page.locator('#adminKpis .kpi').count()) === 4);
  const kpiText = await page.locator('#adminKpis').textContent();
  check('KPI cards name workspaces, Terraform queue, disk and idle timeout', /Workspaces/.test(kpiText) && /Terraform queue/.test(kpiText) && /max 2/.test(kpiText) && /Disk usage/.test(kpiText) && /Idle timeout/.test(kpiText) && /AWS, Azure, GCP/.test(kpiText), kpiText);
  for (const id of ['ann', 'bob', 'gone-soon']) check('table lists ' + id, (await page.locator(`#adminTable tr[data-ws="${id}"]`).count()) === 1);
  check('PIN badge on ann', (await page.locator('#adminTable tr[data-ws="ann"] .pinBadge').count()) === 1);
  check('no PIN badge on bob', (await page.locator('#adminTable tr[data-ws="bob"] .pinBadge').count()) === 0);
  check('filter pills All / Active / Paused / Busy', (await page.locator('#admin .pill').count()) === 4);
  check('Refresh and Sign out buttons', (await page.locator('#adminRefresh').count()) === 1 && (await page.locator('#adminSignOut').count()) === 1);
  await shot(page, 'admin-dashboard');

  // search and filters
  await page.fill('#adminSearch', 'gon');
  check('search narrows the table', (await page.locator('#adminTable tbody tr[data-ws]').count()) === 1 && (await rowState(page, 'gone-soon')) !== null);
  await page.fill('#adminSearch', '');
  await page.click('#admin .pill[data-filter=paused]');
  check('Paused filter hides active workspaces', (await page.locator('#adminTable tbody tr[data-ws]').count()) === 0);
  await page.click('#admin .pill[data-filter=all]');

  // ---------- pause / resume ----------
  await page.click('#adminTable tr[data-ws="bob"] [data-pause]');
  check('Pause pauses bob', await waitRow(page, 'bob', 'paused'), await rowState(page, 'bob'));
  check('paused bob offers Resume', (await page.locator('#adminTable tr[data-ws="bob"] [data-resume]').count()) === 1);
  await page.click('#admin .pill[data-filter=paused]');
  check('Paused filter shows bob', (await page.locator('#adminTable tbody tr[data-ws]').count()) === 1 && (await rowState(page, 'bob')) === 'paused');
  await shot(page, 'admin-paused');
  await page.click('#admin .pill[data-filter=all]');
  await page.click('#adminRefresh');
  await page.waitForTimeout(500);
  check('Refresh keeps bob paused', (await rowState(page, 'bob')) === 'paused');
  await page.click('#adminTable tr[data-ws="bob"] [data-resume]');
  check('Resume makes bob active', await waitRow(page, 'bob', 'active'), await rowState(page, 'bob'));
  check('bob has its VPC back after resume', /No changes/.test(await run('bob', 'terraform plan -detailed-exitcode')));

  // ---------- 2-step delete ----------
  await page.click('#adminTable tr[data-ws="gone-soon"] [data-delete]');
  check('Delete asks for confirmation inline', (await page.locator('#adminTable tr[data-ws="gone-soon"] [data-confirm]').count()) === 1 && (await page.locator('#adminTable tr[data-ws="gone-soon"] [data-cancel]').count()) === 1);
  await shot(page, 'admin-delete-confirm');
  await page.click('#adminTable tr[data-ws="gone-soon"] [data-cancel]');
  check('Cancel keeps the workspace', (await page.locator('#adminTable tr[data-ws="gone-soon"] [data-delete]').count()) === 1 && fs.existsSync(path.join(DATA, 'ws', 'gone-soon')));
  await page.click('#adminTable tr[data-ws="gone-soon"] [data-delete]');
  await page.click('#adminTable tr[data-ws="gone-soon"] [data-confirm]');
  let gone = false;
  for (let i = 0; i < 100 && !gone; i++) { gone = (await page.locator('#adminTable tr[data-ws="gone-soon"]').count()) === 0 && !fs.existsSync(path.join(DATA, 'ws', 'gone-soon')); if (!gone) await sleep(150); }
  check('Confirm deletes the workspace', gone);
  await shot(page, 'admin-deleted');

  // ---------- sign out ----------
  await page.click('#adminSignOut'); await page.waitForSelector('#adminLogin');
  check('Sign out returns to the password form', (await page.locator('#adminKpis').count()) === 0);
  check('Sign out clears the cookie', !(await page.context().cookies()).some((c) => c.name === 'cloud_simulator_admin' && c.value));
  await page.keyboard.press('Escape');
  await page.reload(); await page.waitForSelector('.lab');
  await page.click('#adminButton'); await page.waitForSelector('#adminLogin');
  check('still signed out after reload', true);
} catch (e) { check('browser flow finished', false, e.stack); }
check('no console errors', problems.length === 0, problems.join('\n'));
check('no external requests', outside.length === 0, outside.join('\n'));
await browser.close();
console.log(passed + ' passed, ' + failed + ' failed');
cleanup();
process.exit(failed ? 1 : 0);
