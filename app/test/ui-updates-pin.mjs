// The Updates window and workspace PINs in headless Chrome, with a pretend GitHub and a pretend host updater.
// It starts its own server on free ports, so nothing else needs to run:
//   CHROME=/usr/bin/google-chrome SHOTS=/tmp/shots node test/ui-updates-pin.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { chromium } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-ui-')), VERSION = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'))).version;
let passed = 0, failed = 0; const problems = [];
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 600)); } };

// ---------- a copy of the app that trusts a throwaway key, so signatures are really checked ----------
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
for (const d of ['server', 'public', 'labs', 'terraform']) fs.cpSync(path.join(APP, d), path.join(TMP, 'app', d), { recursive: true });
fs.copyFileSync(path.join(APP, 'package.json'), path.join(TMP, 'app/package.json')); fs.symlinkSync(path.join(APP, 'node_modules'), path.join(TMP, 'app/node_modules'));
const updaterFile = path.join(TMP, 'app/server/updater.js'); fs.writeFileSync(updaterFile, fs.readFileSync(updaterFile, 'utf8').replace(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----\n/, publicKey.export({ type: 'spki', format: 'pem' })));

let github = { status: 404 };
const sums = Buffer.from(`${createHash('sha256').update('x').digest('hex')}  cloud-simulator-9.9.9.tar.gz\n`), sig = sign(null, sums, privateKey);
const mock = http.createServer((req, res) => {
  if (req.url === '/latest') { res.statusCode = github.status; return res.end(JSON.stringify(github.body || {})); }
  res.end({ '/SHA256SUMS': sums, '/SHA256SUMS.sig': github.badSig ? Buffer.alloc(64) : sig }[req.url]);
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r)); const hub = `http://127.0.0.1:${mock.address().port}`;
const release = (tag) => ({ tag_name: tag, body: '## What is new\n- <img src=x onerror=alert(1)> stays text', published_at: '2027-01-05T10:00:00Z', assets: ['cloud-simulator-9.9.9.tar.gz', 'SHA256SUMS', 'SHA256SUMS.sig'].map((name) => ({ name, size: 1234567, browser_download_url: `${hub}/${name}` })) });

const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const PORT = await free(), BASE = `http://127.0.0.1:${PORT}`, DATA = path.join(TMP, 'data'), TRIGGER = path.join(DATA, 'update-trigger');
fs.mkdirSync(TRIGGER, { recursive: true });
let server, clouds = 'aws';
async function start() {
  server = spawn(process.execPath, ['server/index.js'], { cwd: path.join(TMP, 'app'), env: { ...process.env, PORT, HOST: '127.0.0.1', DATA_DIR: DATA, UPDATE_API_URL: hub + '/latest', LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', ENABLED_CLOUDS: clouds, APP_PASSWORD: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/healthz').then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('The server did not start.');
}
const stopServer = () => new Promise((r) => { server.once('exit', r); server.kill('SIGKILL'); });
await start();

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let restarting = false;
const watchPage = (page) => {
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !(restarting && /Failed to load resource/.test(m.text()))) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('page: ' + e.message)); page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) problems.push('outside: ' + r.url()); });
};
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage(); watchPage(page);
const shot = async (n) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); } };
const text = (sel) => page.locator(sel).textContent();
const ready = (p = page, name) => p.waitForFunction((n) => document.getElementById('wsButton').textContent.startsWith(n + ' ') && document.querySelector('#labs button'), name);
const api = (ws, route, { method = 'GET', body, cookie } = {}) => fetch(BASE + '/api' + route, { method, headers: { 'x-workspace': ws, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });

try {
  // ---------- PIN: a new sandbox ----------
  await page.goto(BASE); await page.fill('#dialog [name=n]', 'ann'); await page.fill('#dialog [name=pin]', '4821'); await shot('pin-1-welcome'); await page.click('#dialog button.primary'); await ready(page, 'ann');
  check('version in the header', (await text('#version')) === 'v' + VERSION);
  const meta = fs.readFileSync(path.join(DATA, 'ws/ann/meta.json'), 'utf8'); check('only a hash is stored', /"hash"/.test(meta) && !meta.includes('4821'));
  const cookie = (await ctx.cookies(BASE + '/api')).find((c) => c.name === 'cloud_simulator_unlocked'); check('cookie is HttpOnly and SameSite=Lax', cookie?.httpOnly && cookie.sameSite === 'Lax', JSON.stringify(cookie));
  await page.reload(); await ready(page, 'ann'); check('still unlocked after a reload', !(await page.locator('#dialog').evaluate((d) => d.open)));

  // ---------- PIN: every route is closed without it ----------
  const routes = [['GET', '/workspace'], ['GET', '/workspace/export'], ['POST', '/workspace/reset', {}], ['POST', '/workspace/import', {}], ['POST', '/run', { line: 'ls', project: 'sandbox' }], ['POST', '/create', {}], ['POST', '/act', {}], ['POST', '/stop', {}], ['GET', '/projects/sandbox/files'], ['PUT', '/projects/sandbox/files/a.tf', { content: '' }], ['DELETE', '/projects/sandbox/files/main.tf'], ['GET', '/labs'], ['GET', '/progress'], ['GET', '/topology'], ['DELETE', '/exam'], ['POST', '/workspace/engine', { engine: 'moto' }], ['POST', '/workspace/pin', { pin: '9999' }]];
  for (const [method, route, body] of routes) check(`${method} ${route} is locked`, (await api('ann', route, { method, body })).status === 423);
  check('health and access still answer', (await api('ann', '/health')).ok && (await (await api('ann', '/workspace/access')).json()).unlocked === false);
  check('a made-up cookie does not help', (await api('ann', '/workspace', { cookie: cookie.name + '=' + cookie.value.slice(0, -4) + 'AAAA' })).status === 423); check('the real cookie does', (await api('ann', '/workspace', { cookie: cookie.name + '=' + cookie.value })).ok);
  check('the export has no PIN in it', !/"pin"|"hash"/.test(await (await api('ann', '/workspace/export', { cookie: cookie.name + '=' + cookie.value })).text()));

  // ---------- PIN: another browser ----------
  const other = await (await browser.newContext()).newPage(); watchPage(other);
  await other.goto(BASE); await other.fill('#dialog [name=n]', 'ann'); await other.click('#dialog button.primary'); await other.waitForFunction(() => /ann is locked/.test(document.querySelector('#dialog h2').textContent)); check('another browser is asked for the PIN', true);
  await other.fill('#dialog [name=pin]', '1111'); await other.click('#dialog button.primary'); await other.waitForFunction(() => /not right/.test(document.querySelector('#dialog [data-note]').textContent)); check('a wrong PIN is refused', (await other.locator('#dialog').evaluate((d) => d.open)) && !(await other.evaluate(() => localStorage.cptWorkspace)));
  if (process.env.SHOTS) await other.screenshot({ path: path.join(process.env.SHOTS, 'pin-2-wrong.png') });
  await other.fill('#dialog [name=pin]', '4821'); await other.click('#dialog button.primary'); await ready(other, 'ann'); check('the right PIN opens it', true);

  // ---------- PIN: change, lock, remove ----------
  await page.click('#wsButton'); check('the sandbox window shows PIN on', /PIN: on/.test(await text('#dialog .pinrow'))); await shot('pin-3-sandbox'); await page.click('#dialog [data-pin]');
  await page.fill('#dialog [name=current]', '0000'); await page.fill('#dialog [name=pin]', '777777'); await page.fill('#dialog [name=again]', '777777'); await page.click('#dialog button.primary'); await page.waitForFunction(() => /not right/.test(document.querySelector('#dialog [data-note]').textContent)); check('changing needs the current PIN', true);
  await page.fill('#dialog [name=current]', '4821'); await page.fill('#dialog [name=pin]', '777777'); await page.fill('#dialog [name=again]', '777778'); await page.click('#dialog button.primary'); await page.waitForFunction(() => /not the same/.test(document.querySelector('#dialog [data-note]').textContent));
  await page.fill('#dialog [name=current]', '4821'); await page.fill('#dialog [name=pin]', '777777'); await page.fill('#dialog [name=again]', '777777'); await page.click('#dialog button.primary'); await page.waitForFunction(() => /PIN is set/.test(document.getElementById('toast').textContent));
  await other.reload(); await other.waitForFunction(() => /ann is locked/.test(document.querySelector('#dialog h2')?.textContent || '')); check('a changed PIN locks the other browser', true);
  await page.click('#wsButton'); await page.click('#dialog [data-lock]'); await page.waitForFunction(() => /ann is locked/.test(document.querySelector('#dialog h2')?.textContent || '')); check('Lock now', true); await shot('pin-4-locked');
  await page.keyboard.press('Escape'); check('Escape does not get past the lock', await page.locator('#dialog').evaluate((d) => d.open));
  await page.fill('#dialog [name=pin]', '777777'); await page.keyboard.press('Enter'); await ready(page, 'ann');
  await page.click('#wsButton'); await page.click('#dialog [data-pin]'); await page.fill('#dialog [name=current]', '777777'); await page.click('#dialog button.primary'); await page.waitForFunction(() => /PIN is removed/.test(document.getElementById('toast').textContent)); check('the PIN can be removed', !/"pin"/.test(fs.readFileSync(path.join(DATA, 'ws/ann/meta.json'), 'utf8')) && (await api('ann', '/workspace')).ok);

  // ---------- no PIN: nothing extra, and no takeover ----------
  await page.click('#wsButton'); await page.fill('#dialog [name=n]', 'free'); await page.click('#dialog button.primary'); await ready(page, 'free'); check('a sandbox without a PIN opens at once', !(await page.locator('#dialog').evaluate((d) => d.open)));
  await page.click('#wsButton'); await page.fill('#dialog [name=n]', 'ann'); await page.fill('#dialog [name=pin]', '1234'); await page.click('#dialog button.primary'); await page.waitForFunction(() => /already exists/.test(document.querySelector('#dialog [data-note]').textContent)); check('a typed PIN does not take over a sandbox in use', (await api('ann', '/workspace')).ok); await page.click('#dialog [data-x]');
  for (let i = 0; i < 5; i++) await api('slow', '/workspace/pin', { method: 'POST', body: { pin: '5555', create: true } });
  for (let i = 0; i < 5; i++) await api('slow', '/workspace/unlock', { method: 'POST', body: { pin: '0000' } });
  check('guessing slows down', /Wait \d+ seconds/.test((await (await api('slow', '/workspace/unlock', { method: 'POST', body: { pin: '5555' } })).json()).error));

  // ---------- updates ----------
  const openUpdates = async () => { await page.click('#updatesButton'); await page.waitForSelector('#updates[open]'); };
  const doCheck = async (re) => { await page.click('#updates [data-check]'); await page.waitForFunction((s) => new RegExp(s).test(document.getElementById('updates').textContent), re); };
  await openUpdates(); check('installed version', (await text('#installedVersion')) === VERSION); await doCheck('No release has been published'); check('no release yet', true); await shot('update-1-none');
  github = { status: 200, body: release('v' + VERSION) }; await doCheck('You have the newest version'); check('up to date', true);
  github = { status: 403 }; await doCheck('limiting requests');
  github = { status: 200, body: release('v9.9.9') }; await doCheck('Version 9.9.9 is available'); check('no Install button without the host updater, but a command', !(await page.locator('#updates [data-install]').count()) && /curl -fsSL .*bootstrap\.sh \| sudo bash/.test(await text('#updates'))); check('release notes are plain text', !(await page.locator('#updates img').count()) && /<img/.test(await text('#updates .relnotes'))); await shot('update-2-command');
  check('apply is refused without the host updater', (await api('free', '/update/apply', { method: 'POST', body: { version: '9.9.9' } })).status === 409);
  fs.writeFileSync(path.join(TRIGGER, 'host.json'), '{"installed":true}');
  github.badSig = true; await doCheck('signature of this release is not valid'); check('a bad signature cannot be installed', !(await page.locator('#updates [data-install]').count()) && (await api('free', '/update/apply', { method: 'POST', body: { version: '9.9.9' } })).status === 409); await shot('update-3-badsig');
  github.badSig = false; await doCheck('saves a copy'); check('apply refuses another version', (await api('free', '/update/apply', { method: 'POST', body: { version: '9.9.8' } })).status === 409 && !fs.existsSync(path.join(TRIGGER, 'request.json')));
  check('update routes need the app header', (await fetch(BASE + '/api/update/apply', { method: 'POST' })).status === 400);

  // ---------- clouds on the installed version ----------
  const REQUEST = path.join(TRIGGER, 'request.json'), box = (id) => page.locator(`#updates [data-cloud="${id}"]`), line = (id) => page.locator(`#updates label:has([data-cloud="${id}"]) span`).textContent();
  const readRequest = () => JSON.parse(fs.readFileSync(REQUEST, 'utf8')), apply = (body) => api('free', '/update/apply', { method: 'POST', body });
  check('AWS is ticked and locked', await box('aws').isChecked() && await box('aws').isDisabled() && /always/.test(await line('aws')));
  check('Azure and Google Cloud can be added', !(await box('azure').isChecked()) && !(await box('gcp').isChecked()) && await box('azure').isEnabled() && await box('gcp').isEnabled() && /can be added/.test(await line('azure')) && /can be added/.test(await line('gcp')));
  check('one cloud needs no switcher', !(await page.locator('#clouds').isVisible()));
  await box('gcp').check(); check('an older host updater: a command instead of a button', !(await page.locator('#updates [data-clouds]').count()) && /install\.sh --keep-settings --clouds aws,gcp/.test(await text('#updates')));
  check('an older host updater: the route refuses too', (await apply({ version: VERSION, clouds: 'aws,gcp' })).status === 409 && !fs.existsSync(REQUEST));
  fs.writeFileSync(path.join(TRIGGER, 'host.json'), '{"installed":true,"clouds":true}'); await doCheck('Apply cloud changes'); check('the ticks stay after a check', await box('gcp').isChecked() && /Will be added/.test(await line('gcp')));
  for (const bad of ['', 'gcp', 'azure', 'azure,gcp', 'aws,oracle', 'aws,oci,gcp', 'aws,gcp,azure', 'aws,aws', 'aws,', 'AWS', ' aws', 'aws,azure ', 'aws;reboot', 'aws,gcp\nx', '$(id)', '--purge', ['aws', 'gcp'], { aws: true }, true, 1]) check('refused: ' + JSON.stringify(bad), (await apply({ version: VERSION, clouds: bad })).status === 400 && (await apply({ version: '9.9.9', clouds: bad })).status === 400 && !fs.existsSync(REQUEST));
  check('nothing to change is refused', (await apply({ version: VERSION, clouds: 'aws' })).status === 409 && (await apply({ version: VERSION })).status === 409 && !fs.existsSync(REQUEST));
  check('clouds do not let an older or unknown version in', (await apply({ version: '1.0.0', clouds: 'aws,gcp' })).status === 409 && (await apply({ version: '9.9.8', clouds: 'aws,gcp' })).status === 409 && !fs.existsSync(REQUEST));
  await box('azure').check(); await shot('clouds-1-picked'); await page.click('#updates [data-clouds]'); check('a change of clouds asks once more', /Yes, change to AWS, Azure, Google Cloud now/.test(await text('#updates [data-clouds]')) && /interrupted/.test(await text('#updates')) && !fs.existsSync(REQUEST)); await shot('clouds-2-sure');
  await box('azure').uncheck(); check('another tick takes the question back', (await text('#updates [data-clouds]')) === 'Apply cloud changes'); await box('azure').check();
  await page.click('#updates [data-clouds]'); await page.click('#updates [data-clouds]'); await page.waitForSelector('#updates progress'); const first = readRequest(); check('the request keeps the version and names the clouds', first.version === VERSION && first.clouds === 'aws,azure,gcp' && /^[0-9a-f-]{36}$/.test(first.id), JSON.stringify(first));
  check('a second change is refused while one runs', (await apply({ version: VERSION, clouds: 'aws,gcp' })).status === 409);
  const cloudStatus = (id, o) => { fs.rmSync(REQUEST, { force: true }); fs.writeFileSync(path.join(TRIGGER, 'status.json'), JSON.stringify({ id, version: VERSION, from: VERSION, updatedAt: new Date().toISOString(), ...o })); };
  cloudStatus(first.id, { clouds: 'aws,azure,gcp', state: 'running', percent: 40, message: 'Building and starting' }); await page.waitForFunction(() => /Changing the clouds to AWS, Azure, Google Cloud[^]*Building and starting/.test(document.getElementById('updates').textContent)); await shot('clouds-3-progress');
  cloudStatus(first.id, { clouds: 'aws,azure,gcp', state: 'failed', percent: 96, message: 'The clouds could not be changed. The server is running with AWS again.', rolledBack: true }); await page.waitForFunction(() => /last change of clouds did not finish[^]*running with AWS again/.test(document.getElementById('updates').textContent)); check('a failed change says so and can be tried again', await page.locator('#updates [data-clouds]').count() && !(await box('aws').isEnabled())); await shot('clouds-4-failed');
  await box('azure').uncheck(); await page.click('#updates [data-clouds]'); await page.click('#updates [data-clouds]'); await page.waitForSelector('#updates progress'); const second = readRequest(); check('the second request has only Google Cloud added', second.clouds === 'aws,gcp');
  restarting = true; await stopServer(); clouds = 'aws,gcp'; cloudStatus(second.id, { clouds, state: 'done', percent: 100, message: 'Installed clouds: AWS, Google Cloud.' }); await start();
  await page.waitForFunction(() => document.querySelector('#clouds [data-cloud="gcp"]')?.offsetWidth > 0, null, { timeout: 30_000 }); restarting = false; await ready(page, 'free');
  check('the page reloads with the new cloud, and only that one', !(await page.locator('#clouds [data-cloud="azure"]').isVisible()) && (await text('#version')) === 'v' + VERSION);
  await openUpdates(); check('Google Cloud is shown as installed', await box('gcp').isChecked() && (await line('gcp')) === 'Installed' && /can be added/.test(await line('azure')) && !(await page.locator('#updates [data-clouds]').count()));
  await box('gcp').uncheck(); check('taking a cloud away warns first', /Will be removed/.test(await line('gcp')) && /what was built there is gone/.test(await text('#updates'))); await shot('clouds-5-remove'); await box('gcp').check();

  await shot('update-4-offer'); await page.click('#updates [data-install]'); check('it asks once more', /interrupted/.test(await text('#updates')) && !fs.existsSync(path.join(TRIGGER, 'request.json')));
  await page.click('#updates [data-install]'); await page.waitForSelector('#updates progress'); const asked = JSON.parse(fs.readFileSync(path.join(TRIGGER, 'request.json'), 'utf8')); check('the request names the version', asked.version === '9.9.9' && asked.tag === 'v9.9.9' && !('clouds' in asked) && Date.now() - asked.at < 10_000 && /^[0-9a-f-]{36}$/.test(asked.id));
  check('a second request is refused', (await api('free', '/update/apply', { method: 'POST', body: { version: '9.9.9' } })).status === 409);
  const status = (o) => fs.writeFileSync(path.join(TRIGGER, 'status.json'), JSON.stringify({ id: asked.id, version: '9.9.9', from: VERSION, updatedAt: new Date().toISOString(), ...o }));
  fs.rmSync(path.join(TRIGGER, 'request.json')); status({ state: 'running', percent: 55, message: 'Building and starting' }); await page.waitForFunction(() => /Building and starting/.test(document.getElementById('updates').textContent)); check('real progress is shown', (await page.locator('#updates progress').getAttribute('value')) === '55'); await shot('update-5-progress');
  status({ state: 'failed', percent: 96, message: 'Version 9.9.9 did not start. Version ' + VERSION + ' was put back and is running.', rolledBack: true }); await page.waitForFunction(() => /did not finish/.test(document.getElementById('updates').textContent)); check('a failed update says so and can be tried again', await page.locator('#updates [data-install]').count()); await shot('update-6-failed');
  // The real thing: the server goes away and comes back as the new version.
  await box('azure').check(); await page.click('#updates [data-install]'); check('the question names the clouds', /install 9\.9\.9 with AWS, Azure, Google Cloud now/.test(await text('#updates [data-install]'))); await shot('clouds-6-with-update'); await page.click('#updates [data-install]'); await page.waitForSelector('#updates progress'); const again = JSON.parse(fs.readFileSync(path.join(TRIGGER, 'request.json'), 'utf8')); check('one request can carry a new version and new clouds', again.version === '9.9.9' && again.clouds === 'aws,azure,gcp', JSON.stringify(again)); fs.rmSync(path.join(TRIGGER, 'request.json'));
  restarting = true; await stopServer(); await page.waitForTimeout(2500); const pkg = path.join(TMP, 'app/package.json'); fs.writeFileSync(pkg, fs.readFileSync(pkg, 'utf8').replace(`"version": "${VERSION}"`, '"version": "9.9.9"')); status({ id: again.id, state: 'done', percent: 100, message: 'Version 9.9.9 is installed.', clouds: 'aws,azure,gcp' }); clouds = 'aws,azure,gcp'; await start();
  await page.waitForFunction(() => document.getElementById('version').textContent === 'v9.9.9', null, { timeout: 30_000 }); restarting = false; await page.waitForFunction(() => document.querySelector('#clouds [data-cloud="azure"]').offsetWidth > 0, null, { timeout: 10_000 }); check('the page reloads on the new version, with the added cloud', true);
  await openUpdates(); check('the old offer is gone', !(await page.locator('#updates [data-install]').count())); await page.click('#updates .actions button');
  await new Promise((r) => mock.close(r)); mock.closeAllConnections?.(); await openUpdates(); await doCheck('could not reach GitHub'); check('no internet gives a clear message', true); await shot('update-7-offline');
  for (const w of [1024, 1280, 1920]) { await page.setViewportSize({ width: w, height: 800 }); check('the header fits at ' + w, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.top button')].every((b) => { const r = b.getBoundingClientRect(); return !r.width || r.right <= innerWidth + 1; }))); await shot('header-' + w); }
} catch (e) { check('the test ran to the end', false, e.stack); await shot('stopped-here'); }
check('no console or page errors, no requests to other sites', !problems.length, problems.join('\n'));
await browser.close(); await stopServer(); mock.close(); fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
