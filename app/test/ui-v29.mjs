// v2.9.0: FinOps Cert Prep, the 7th Guided Course, the Rosetta Stone, progress reports and admin CSV export.
//   CHROME=/usr/bin/google-chrome node test/ui-v29.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-v29-'));
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 600)); } };
const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const PORT = await free(), BASE = `http://127.0.0.1:${PORT}`;
const DATA = path.join(TMP, 'data');
fs.mkdirSync(path.join(DATA, 'ws', 'learner'), { recursive: true });
const server = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, ENABLED_CLOUDS: 'aws,azure,gcp,oci', LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', OCI_ENDPOINT: 'http://127.0.0.1:9', APP_PASSWORD: '', ADMIN_PASSWORD: 'adm-secret', IDLE_TIMEOUT_MINUTES: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
const view = (v) => page.click('#views [data-view=' + v + ']');

try {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE);
  await page.fill('dialog input', 'learner');
  await page.click('dialog button.primary');
  await page.waitForSelector('.lab');
  await page.waitForTimeout(500);

  await view('cert');
  const cert = page.locator('#certView');
  await cert.locator('[data-track=finops]').click();
  const exams = await cert.locator('.certHead [data-exam]').allTextContents();
  check('FinOps tab lists FOCP and FOCUS', exams.some((t) => t.includes('FOCP')) && exams.some((t) => t.includes('FOCUS')), exams.join(' | '));
  await cert.locator('[data-exam=focp]').click();
  await cert.locator('.question').waitFor();
  check('FOCP practice question is shown', /Question 1 of 24/.test(await cert.locator('.qhead').textContent()), await cert.locator('.qhead').textContent());
  check('FOCP score note names the FinOps Foundation', /FinOps Foundation/.test(await cert.locator('.score').textContent()));
  await cert.locator('[data-tab=notes]').click();
  await cert.locator('.notes').waitFor();
  check('FOCP study notes are shown', /FinOps|Showback|commitment/i.test(await cert.locator('.notes').textContent()));
  await cert.locator('[data-exam=focus]').click();
  await cert.locator('.notes').waitFor();
  check('FOCUS study notes mention EffectiveCost', /EffectiveCost/.test(await cert.locator('.notes').textContent()));
  await cert.locator('[data-tab=practice]').click();
  await cert.locator('.question').waitFor();
  check('FOCUS practice question is shown', /Question 1 of 24/.test(await cert.locator('.qhead').textContent()), await cert.locator('.qhead').textContent());

  await view('courses');
  const courses = page.locator('#coursesView');
  await courses.locator('.course').first().waitFor();
  const titles = await courses.locator('.courseTitle').allTextContents();
  check('seven guided courses, including FinOps', titles.length === 7 && titles.some((t) => /FinOps/.test(t)), titles.join(' | '));
  const fin = courses.locator('[data-course=finops]');
  if (await fin.locator('.courseBody').isHidden()) await fin.locator('[data-toggle]').click();
  check('FinOps course links notes, labs and exams', (await fin.locator('[data-course-notes]').count()) >= 2 && (await fin.locator('[data-course-lab]').count()) >= 1 && (await fin.locator('[data-course-exam=focp]').count()) === 1 && (await fin.locator('[data-course-exam=focus]').count()) === 1);

  await courses.locator('#rosettaOpen').click();
  const dlg = page.locator('#rosetta');
  await dlg.locator('#rosettaFind').waitFor();
  const heads = await dlg.locator('thead th').allTextContents();
  check('Rosetta Stone shows all four clouds', ['AWS', 'Azure', 'Google Cloud', 'Oracle Cloud'].every((n) => heads.includes(n)), heads.join(' | '));
  const all = await dlg.locator('tbody tr').count();
  await dlg.locator('#rosettaCategory').selectOption('Networking');
  const net = await dlg.locator('tbody tr').count();
  check('category filter narrows the Rosetta Stone', net > 0 && net < all && (await dlg.locator('tbody tr').evaluateAll((rows) => rows.every((r) => r.dataset.category === 'Networking'))), `${net} of ${all}`);
  await dlg.locator('#rosettaCategory').selectOption('all');
  await dlg.locator('#rosettaFind').fill('reserved public ip');
  check('keyword search finds the reserved IP row', (await dlg.locator('tbody tr').count()) >= 1 && /Reserved public IP/.test(await dlg.locator('tbody').textContent()));
  const copy = dlg.locator('[data-copy]').first();
  const want = await copy.getAttribute('data-copy');
  await copy.click();
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('copy button copies the snippet', clip === want || (await copy.textContent()) === 'Copied', JSON.stringify({ clip, want, label: await copy.textContent() }));
  await dlg.locator('[data-close]').click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    courses.locator('#exportReport').click(),
  ]);
  check('progress report filename includes the workspace', download.suggestedFilename() === 'cloud-simulator-progress-learner.html', download.suggestedFilename());
  const reportPath = path.join(TMP, 'report.html');
  await download.saveAs(reportPath);
  const html = fs.readFileSync(reportPath, 'utf8');
  check('progress report is self-contained HTML with workspace stats', /<!doctype html>/i.test(html) && html.includes('learner') && /Labs complete/.test(html) && /Guided courses/.test(html) && /Cert Prep/.test(html) && /@media print/.test(html) && !/https?:\/\//.test(html), html.slice(0, 200));

  const unauth = await fetch(BASE + '/api/admin/export.csv');
  check('CSV export rejects an unauthenticated request', unauth.status === 401, unauth.status);
  await page.click('#adminButton');
  await page.locator('#adminPassword').waitFor();
  await page.fill('#adminPassword', 'adm-secret');
  await page.click('#adminSignIn');
  await page.locator('#adminExport').waitFor();
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#adminExport'),
  ]);
  check('admin CSV download name', csv.suggestedFilename() === 'cloud-simulator-workspaces.csv', csv.suggestedFilename());
  const csvPath = path.join(TMP, 'export.csv');
  await csv.saveAs(csvPath);
  const csvText = fs.readFileSync(csvPath, 'utf8');
  check('admin CSV has the header and the learner workspace', csvText.startsWith('workspace_id,state,has_pin,last_activity_at,idle_minutes,disk_bytes,clouds,completed_labs') && csvText.includes('learner'), csvText.slice(0, 300));
  await page.locator('#admin [data-close]').last().click();

  for (const w of [1024, 1280, 1920]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(150);
    const fit = await page.evaluate(() => {
      const top = document.querySelector('.top').getBoundingClientRect();
      const buttons = [...document.querySelectorAll('.top button, .top select')].filter((b) => b.offsetParent);
      const rows = new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
      return { overflow: document.documentElement.scrollWidth > innerWidth, height: top.height, rows: rows.size };
    });
    check('the header fits on one row at ' + w, !fit.overflow && fit.height < 70, JSON.stringify(fit));
  }
} catch (e) { check('ui ran to the end', false, e.stack); }

check('no console or page errors', !problems.length, problems.join('\n'));
check('no requests to other sites', !outside.length, outside.join('\n'));
await browser.close();
server.kill('SIGKILL');
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed (${problems.length} console errors, ${outside.length} requests to other sites)`);
process.exit(failed ? 1 : 0);
