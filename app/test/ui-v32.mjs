// v3.2.0: Custom Lab Builder and JSON lab packs, admin cohort tags and the Lab & Drill Completion Heatmap.
//   CHROME=/usr/bin/google-chrome node test/ui-v32.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { LABS } from '../server/labs.js';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-v32-'));
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 600)); } };
const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const PORT = await free(), BASE = 'http://127.0.0.1:' + PORT;
const DATA = path.join(TMP, 'data');
fs.mkdirSync(path.join(DATA, 'ws'), { recursive: true });
// Three more workspaces for the heatmap: two in cohort Alpha, one without a cohort.
const doneLab = (space, lab) => Object.fromEntries(lab.steps.map((st) => [space + ':' + lab.id + '.' + st.id, true]));
const mk = (name, cohort, progress) => { const d = path.join(DATA, 'ws', name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ cloud: 'aws', engine: 'localstack', progress, history: [{ at: new Date().toISOString(), project: 'sandbox', command: 'terraform init', code: 0 }], ...(cohort ? { cohort } : {}) })); };
mk('heat-a', 'Alpha', { ...doneLab('localstack', LABS[0]), ...doneLab('localstack', LABS[1]), 'localstack:drill1.done': true });
mk('heat-b', 'Alpha', { ...doneLab('localstack', LABS[0]) });
mk('heat-c', '', { ...doneLab('localstack', LABS[0]) });

const server = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, ENABLED_CLOUDS: 'aws,azure,gcp,oci', LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', OCI_ENDPOINT: 'http://127.0.0.1:9', APP_PASSWORD: '', ADMIN_PASSWORD: 'adm-secret', IDLE_TIMEOUT_MINUTES: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
page.on('dialog', (d) => d.accept());
const labs = page.locator('#labs');
const headerFits = async (w) => {
  await page.setViewportSize({ width: w, height: 800 });
  await page.waitForTimeout(150);
  const fit = await page.evaluate(() => {
    const top = document.querySelector('.top').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.top button, .top select')].filter((b) => b.offsetParent);
    const rows = new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
    return { overflow: document.documentElement.scrollWidth > innerWidth, height: top.height, rows: rows.size, navButtons: document.querySelectorAll('#views button').length };
  });
  check('the header fits on one row at ' + w, !fit.overflow && fit.height < 70, JSON.stringify(fit));
  check('no new top-level nav buttons at ' + w, fit.navButtons === 9, String(fit.navButtons));
};
const login = async (ws) => {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE);
  await page.fill('dialog input', ws);
  await page.click('dialog button.primary');
  await page.waitForSelector('.lab');
  await page.waitForTimeout(500);
};
const SOLUTION = 'resource "aws_s3_bucket" "team_logs" {\n  bucket = "team-logs-bucket"\n}\n';

try {
  await login('v32learner');
  check('Custom Labs entry is in the Labs panel', (await labs.locator('[data-custom-open]').count()) === 1);
  const order = await page.evaluate(() => { const kids = [...document.getElementById('labs').children]; return [kids.findIndex((k) => k.matches('[data-drills-open]')), kids.findIndex((k) => k.matches('[data-custom-open]'))]; });
  check('Custom Labs sits right next to Incident Drills', order[0] === 0 && order[1] === 1, JSON.stringify(order));
  await labs.locator('[data-custom-open]').click();
  await labs.locator('[data-new]').waitFor();
  check('Custom Labs view opens with create, export and import', (await labs.locator('[data-export-all]').count()) === 1 && (await labs.locator('[data-import]').count()) === 1);
  check('empty state is shown', (await labs.locator('#customEmpty').count()) === 1);
  for (const w of [1024, 1280, 1920]) await headerFits(w);
  await page.setViewportSize({ width: 1360, height: 900 });

  // ---------- create ----------
  await labs.locator('[data-new]').click();
  await page.waitForSelector('#customForm');
  await page.fill('#customForm [name=title]', 'Team Logs Bucket');
  await page.selectOption('#customForm [name=cloud]', 'aws');
  await page.selectOption('#customForm [name=difficulty]', 'Intermediate');
  await page.fill('#customForm [name=scenario]', 'Create an S3 bucket named team-logs-bucket for the team logs.');
  await page.fill('#customForm [name=starterTf]', '# Start here: write your bucket below.\n');
  await page.fill('#customForm [name=solutionTf]', SOLUTION);
  await page.fill('#customForm [name=hint1]', 'Think about which AWS service stores files.');
  await page.fill('#customForm [name=hint2]', 'Use the aws_s3_bucket resource.');
  await page.fill('#customForm [name=hint3]', SOLUTION);
  // default check row is hcl_resource
  await page.fill('#checkRows [data-check] [data-c-rtype]', 'aws_s3_bucket');
  await page.fill('#checkRows [data-check] [data-c-name]', 'team_logs');
  await page.fill('#checkRows [data-check] [data-c-label]', 'Declares the team_logs bucket');
  await labs.locator('[data-add-check]').click();
  const row2 = labs.locator('#checkRows [data-check]').nth(1);
  await row2.locator('[data-c-type]').selectOption('contains');
  await row2.locator('[data-c-value]').fill('team-logs-bucket');
  await labs.locator('#customForm button[type=submit]').click();
  await labs.locator('[data-custom="custom-team-logs-bucket"]').waitFor();
  check('the new custom lab is listed with its custom-<slug> ID', /custom-team-logs-bucket/.test(await labs.locator('[data-custom="custom-team-logs-bucket"]').textContent()));
  check('save message is shown', /Saved "Team Logs Bucket"/.test(await labs.locator('#customMsg').textContent()));

  // ---------- open and solve ----------
  await labs.locator('[data-open-lab="custom-team-logs-bucket"]').click();
  await page.waitForSelector('#customLabBanner');
  await page.waitForFunction(() => /Start here/.test(document.querySelector('#code').value));
  check('Open Lab loads the starter Terraform', /Start here/.test(await page.inputValue('#code')));
  check('the editor shows the custom project', /custom-team-logs-bucket/.test(await page.locator('#conProject').textContent()), await page.locator('#conProject').textContent());
  check('the custom lab banner shows the scenario', /team-logs-bucket for the team logs/.test(await labs.locator('#customLabBanner .customScenario').textContent()));
  check('editor Hints and Diff buttons are available for a custom lab', (await page.locator('#hintsBtn').isVisible()) && (await page.locator('#diffBtn').isVisible()));
  await labs.locator('#customLabBanner [data-verify]').click();
  await page.waitForSelector('#customResults');
  check('Verify fails on the starter', /Not complete yet/.test(await labs.locator('#customResults').textContent()), await labs.locator('#customResults').textContent());
  for (let i = 1; i <= 3; i++) {
    await labs.locator('#customLabBanner [data-hint-next]').click();
    check('hint ' + i + '/3 is shown', (await labs.locator('#customLabBanner .hintItem[data-hint="' + i + '"]').count()) === 1);
  }
  check('hint button ends at 3/3 and is disabled', (await labs.locator('#customLabBanner [data-hint-next]').isDisabled()) && /3\/3/.test(await labs.locator('#customLabBanner [data-hint-next]').textContent()));
  check('hints are shown progressively, all three', (await labs.locator('#customLabBanner .hintItem').count()) === 3);

  await labs.locator('#customLabBanner [data-diff]').click();
  await page.locator('#assistDialog[open]').waitFor();
  check('Diff vs. Solution compares against the custom solution', /aws_s3_bucket/.test(await page.locator('#assistDialog .diffTable').textContent()));
  await page.click('#assistDialog [data-apply]');
  await page.waitForFunction((sol) => document.querySelector('#code').value === sol, SOLUTION);
  check('Apply Solution puts the custom solution in the editor', (await page.inputValue('#code')) === SOLUTION);
  await labs.locator('#customLabBanner [data-verify]').click();
  await page.waitForFunction(() => /Custom lab complete/.test(document.querySelector('#customResults')?.textContent || ''));
  check('Verify passes with the solution', (await labs.locator('#customResults .res.good').count()) === 2);
  check('the banner marks the lab completed', /Completed/.test(await labs.locator('#customLabBanner .ticketHead').textContent()));

  await page.reload();
  await page.waitForSelector('[data-custom-open]');
  check('custom lab completion persists across reload', /1\/1 completed/.test(await labs.locator('[data-custom-open]').textContent()), await labs.locator('[data-custom-open]').textContent());

  // ---------- export / import ----------
  await labs.locator('[data-custom-open]').click();
  await labs.locator('[data-export-all]').waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), labs.locator('[data-export-all]').click()]);
  check('lab pack downloads as cloud-simulator-lab-pack-<workspace>.json', dl.suggestedFilename() === 'cloud-simulator-lab-pack-v32learner.json', dl.suggestedFilename());
  const packPath = path.join(TMP, 'pack.json');
  await dl.saveAs(packPath);
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  check('lab pack uses the versioned schema', pack.format === 'cloud-simulator-lab-pack-v1' && pack.labs.length === 1 && pack.labs[0].id === 'custom-team-logs-bucket' && pack.labs[0].checks.length === 2, JSON.stringify(pack).slice(0, 300));
  const [dl1] = await Promise.all([page.waitForEvent('download'), labs.locator('[data-export-one="custom-team-logs-bucket"]').click()]);
  check('one lab exports as cloud-simulator-lab-pack-<lab>.json', dl1.suggestedFilename() === 'cloud-simulator-lab-pack-team-logs-bucket.json', dl1.suggestedFilename());

  await labs.locator('[data-import-file]').setInputFiles(packPath);
  await page.waitForFunction(() => /Imported 1 custom lab/.test(document.getElementById('customMsg')?.textContent || ''));
  check('importing the pack adds the lab (renamed to avoid a duplicate ID)', (await labs.locator('[data-custom="custom-team-logs-bucket-2"]').count()) === 1 && /Renamed/.test(await labs.locator('#customMsg').textContent()), await labs.locator('#customList').textContent());
  // learner cohort tag in the sandbox dialog
  await page.click('#wsButton');
  await page.waitForSelector('#wsCohort');
  await page.fill('#wsCohort', 'Alpha');
  await page.click('dialog button.primary');
  await page.waitForTimeout(400);
  const info = await fetch(BASE + '/api/workspace', { headers: { 'x-workspace': 'v32learner' } }).then((r) => r.json());
  check('a learner can set the cohort tag in the sandbox dialog', info.cohort === 'Alpha', JSON.stringify(info.cohort));

  // ---------- admin ----------
  await page.click('#adminButton');
  await page.waitForSelector('#adminPassword');
  await page.fill('#adminPassword', 'adm-secret');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#adminHeatmap');
  const admin = page.locator('#admin');
  check('the workspace table has a Cohort column', /Cohort/.test(await admin.locator('#adminTable thead').textContent()));
  check('cohort filter lists All Cohorts, (No Cohort) and Alpha', JSON.stringify(await admin.locator('#adminCohort option').allTextContents()) === JSON.stringify(['All Cohorts', '(No Cohort)', 'Alpha']), JSON.stringify(await admin.locator('#adminCohort option').allTextContents()));
  check('heatmap shows 48 built-in labs and 12 drills', (await admin.locator('.heatCell[data-kind=lab]').count()) === 48 && (await admin.locator('.heatCell[data-kind=drill]').count()) === 12);
  const cell = async (id) => admin.locator('.heatCell[data-heat="' + id + '"]').getAttribute('data-completed');
  // 4 workspaces: heat-a, heat-b, heat-c completed lab1; v32learner did not
  check('heatmap counts lab1 completions across all workspaces', (await cell('lab1')) === '3' && (await admin.locator('.heatCell[data-heat=lab1]').getAttribute('data-total')) === '4', await cell('lab1'));
  check('heatmap counts lab2 completions', (await cell('lab2')) === '1');
  check('heatmap counts drill completions', (await cell('aws-drill1')) === '1' && (await cell('oci-drill3')) === '0');
  check('heatmap cells carry a tooltip with the title and completed / total', /Lab: .*3 \/ 4 workspaces \(75%\)/.test(await admin.locator('.heatCell[data-heat=lab1]').getAttribute('title')), await admin.locator('.heatCell[data-heat=lab1]').getAttribute('title'));
  check('labs with high completion are green, zero completion muted', /h3/.test(await admin.locator('.heatCell[data-heat=lab1]').getAttribute('class')) && /\bh0\b/.test(await admin.locator('.heatCell[data-heat=gcp-lab12]').getAttribute('class')));
  check('most stuck labs are highlighted', (await admin.locator('.heatCell.stuck').count()) > 0 && /Most Stuck \/ Lowest Completion/.test(await admin.locator('#heatStuck').textContent()) && (await admin.locator('#heatStuck .stuckItem').count()) > 0);
  check('a fully completed lab is not marked stuck', !(await admin.locator('.heatCell.stuck[data-heat=lab1]').count()));

  // set cohort for heat-c through the inline editor
  await admin.locator('[data-cohort="heat-c"]').click();
  await admin.locator('[data-cohort-form="heat-c"] input').fill('Beta<script>');
  await admin.locator('[data-cohort-form="heat-c"] button[type=submit]').click();
  await page.waitForFunction(() => /Beta/.test(document.querySelector('#adminTable tr[data-ws="heat-c"] .cohortCell')?.textContent || ''));
  check('admin can set a cohort tag inline, and it is sanitized', (await admin.locator('#adminTable tr[data-ws="heat-c"] .cohortTag').textContent()) === 'Betascript', await admin.locator('#adminTable tr[data-ws="heat-c"] .cohortCell').textContent());
  check('learner cohort shows in the table', (await admin.locator('#adminTable tr[data-ws="v32learner"] .cohortTag').textContent()) === 'Alpha');

  await admin.locator('#adminCohort').selectOption('Alpha');
  await page.waitForTimeout(200);
  check('cohort filter narrows the workspace table', (await admin.locator('#adminTable tbody tr[data-ws]').count()) === 3 && (await admin.locator('#adminTable tr[data-ws="heat-c"]').count()) === 0);
  check('cohort filter updates the heatmap totals', (await admin.locator('.heatCell[data-heat=lab1]').getAttribute('data-total')) === '3' && (await cell('lab1')) === '2' && (await cell('lab2')) === '1');
  check('heatmap scope names the cohort', /cohort Alpha/.test(await admin.locator('#heatScope').textContent()));
  await admin.locator('#adminCohort').selectOption('none');
  await page.waitForTimeout(200);
  check('(No Cohort) shows only workspaces without a tag', (await admin.locator('#adminTable tbody tr[data-ws]').count()) === 0 || (await admin.locator('#adminNoRows').count()) === 1, await admin.locator('#adminTable').textContent());
  await admin.locator('#adminCohort').selectOption('Betascript');
  await page.waitForTimeout(200);
  check('filtering by the new cohort shows heat-c only', (await admin.locator('#adminTable tbody tr[data-ws]').count()) === 1 && (await admin.locator('.heatCell[data-heat=lab1]').getAttribute('data-total')) === '1');
  await admin.locator('#adminCohort').selectOption('all');

  const [csvDl] = await Promise.all([page.waitForEvent('download'), admin.locator('#adminExport').click()]);
  const csvPath = path.join(TMP, 'export.csv');
  await csvDl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  check('Export CSV includes the cohort column', csv.split(/\r?\n/)[0].endsWith(',cohort'), csv.split(/\r?\n/)[0]);
  check('Export CSV has the cohort values', /heat-a,.*,Alpha\r?$|,Alpha$/m.test(csv) && csv.includes('Betascript'), csv);
  await page.screenshot({ path: path.join(TMP, 'admin.png') }).catch(() => {});
  for (const w of [1024, 1280, 1920]) await headerFits(w);
} catch (e) { check('ui ran to the end', false, e.stack); }

check('no console or page errors', !problems.length, problems.join('\n'));
check('no requests to other sites', !outside.length, outside.join('\n'));
await browser.close();
server.kill('SIGKILL');
fs.rmSync(TMP, { recursive: true, force: true });
console.log(passed + ' passed, ' + failed + ' failed (' + problems.length + ' console errors, ' + outside.length + ' requests to other sites)');
process.exit(failed ? 1 : 0);
