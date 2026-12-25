// Cert Prep with 20 exams and the Guided Courses view, in headless Chrome.
// It starts its own local server (no Docker or cloud simulators needed):
//   CHROME=/usr/bin/google-chrome SHOTS=/tmp/shots node test/ui-courses-certs.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { EXAMS, QUESTIONS } from '../public/questions.js';
import { EXAM_NOTES } from '../public/study.js';
import { COURSES } from '../public/courses.js';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-courses-'));
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 500)); } };
const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const PORT = await free(), BASE = `http://127.0.0.1:${PORT}`;
let server;
async function start(clouds) {
  server = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: path.join(TMP, clouds.replaceAll(',', '-')), ENABLED_CLOUDS: clouds, LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', OCI_ENDPOINT: 'http://127.0.0.1:9', APP_PASSWORD: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/healthz').then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('The server did not start.');
}
const stop = () => new Promise((r) => { if (!server || server.exitCode !== null) return r(); server.once('exit', r); server.kill('SIGKILL'); });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let page = await browser.newPage({ viewport: { width: 1360, height: 860 } }), problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
let cert = page.locator('#certView'), courses = page.locator('#coursesView');
const view = (v) => page.click('#views [data-view=' + v + ']');
const shot = async (n) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
async function enter(name) {
  await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.goto(BASE);
  await page.fill('dialog input', name); await page.click('dialog button.primary'); await page.waitForSelector('.lab'); await page.waitForTimeout(600);
}
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
async function answer(right) {
  const id = await cert.locator('.question').getAttribute('data-q'), q = byId.get(id);
  const picks = right ? q.correct : q.options.map((_, i) => i).filter((i) => !q.correct.includes(i)).slice(0, q.correct.length);
  for (const i of picks) await cert.locator(`.question input[value="${i}"]`).check();
  return q;
}

try {
  await start('aws,azure,gcp,oci');
  await enter('courses-' + Date.now().toString(36));
  check('Courses is in the top bar', await page.locator('#views [data-view=courses]').count() === 1);

  await view('cert'); await cert.locator('.question').waitFor();
  const tracks = await cert.locator('[data-track]').allTextContents();
  check('Cert Prep has AWS, Azure, Google Cloud, Oracle Cloud, Terraform and FinOps tabs', tracks.join() === 'AWS,Azure,Google Cloud,Oracle Cloud,Terraform,FinOps', tracks.join());
  const seen = [];
  for (const track of ['aws', 'azure', 'gcp', 'oci', 'terraform', 'finops']) {
    await cert.locator('[data-track=' + track + ']').click();
    const exams = await cert.locator('.certHead [data-exam]').evaluateAll((ns) => ns.map((n) => n.dataset.exam));
    const want = Object.entries(EXAMS).filter(([, e]) => e.cloud === track).map(([k]) => k);
    check(track + ' lists its exams', exams.join() === want.join(), exams.join() + ' vs ' + want.join());
    for (const exam of exams) {
      seen.push(exam);
      await cert.locator(`[data-exam=${exam}]`).click();
      await cert.locator('.question').waitFor();
      const n = QUESTIONS.filter((q) => q.exam === exam).length;
      check(exam + ' shows its questions', (await cert.locator('.qhead').first().textContent()).includes('of ' + n), await cert.locator('.qhead').first().textContent());
      const q = await answer(true); await cert.locator('[data-answer]').click(); await cert.locator('.result.good').waitFor();
      check(exam + ' explains every option', (await cert.locator('.question em').count()) === q.options.length && q.exam === exam);
      check(exam + ' names its publisher', !(await cert.locator('.score').textContent()).includes('undefined'));
      if (q.lab) check(exam + ' hands-on link', /Practice this hands-on/.test(await cert.locator('.handson').textContent()));
    }
    await cert.locator('[data-tab=notes]').click();
    for (const exam of exams) {
      await cert.locator(`.certHead [data-exam=${exam}]`).click();
      const sections = await cert.locator('[data-study]').count();
      const wantNotes = EXAM_NOTES[exam] ? Object.keys(EXAM_NOTES[exam]).length : null;
      if (wantNotes) check(exam + ' study notes', sections === wantNotes && (await cert.locator('.notes li').count()) >= wantNotes, sections);
      else check(exam + ' cloud study notes', sections >= 9, sections);
    }
    await cert.locator('[data-tab=practice]').click();
  }
  check('all 20 exams rendered', seen.length === 20 && new Set(seen).size === 20, seen.join());
  await shot('certs');

  // timed mock on a new exam
  await cert.locator('[data-track=terraform]').click(); await cert.locator('[data-exam=tf003]').click();
  await cert.locator('[data-mock]').click(); await cert.locator('#examClock').waitFor();
  check('Terraform mock has a clock', /^\d+:\d\d$/.test(await cert.locator('#examClock').textContent()), await cert.locator('#examClock').textContent());
  check('mock has 20 questions', (await cert.locator('.dots button').count()) === 20);
  for (let i = 0; i < 20; i++) { await cert.locator(`.dots [data-go="${i}"]`).click(); await answer(i > 1); }
  check('no explanations during the mock', !(await cert.locator('.question em').count()));
  await cert.locator('[data-finish]').click(); await cert.locator('.domGrid').waitFor();
  check('Terraform mock result', /TA-003 mock exam: 90%/.test(await cert.locator('h3').first().textContent()), await cert.locator('h3').first().textContent());
  await cert.locator('[data-leave]').click();

  await view('progress'); await page.waitForSelector('#progressView [data-exam]');
  check('progress lists 20 exams', (await page.locator('#progressView [data-exam]').count()) === 20, await page.locator('#progressView [data-exam]').count());

  // courses
  await view('courses'); await courses.locator('.course').first().waitFor();
  const titles = await courses.locator('.courseTitle').allTextContents();
  check('seven guided courses', titles.length === 7 && COURSES.every((c) => titles.includes(c.title)), titles.join(' | '));
  check('each course shows level, time, clouds and progress', (await courses.locator('.course .badge').count()) === 7 && (await courses.locator('.courseCount').count()) === 7 && (await courses.locator('.courseBar').count()) === 7);
  for (const c of COURSES) {
    const card = courses.locator(`[data-course=${c.id}]`);
    if ((await card.locator('.courseBody').isHidden())) await card.locator('[data-toggle]').click();
    check(c.id + ' expands its modules', !(await card.locator('.courseBody').isHidden()) && (await card.locator('.courseModule').count()) === c.modules.length);
    check(c.id + ' has Open Lab, Read Notes and Practice Exam buttons', (await card.locator('[data-course-lab]').count()) > 0 && (await card.locator('[data-course-notes]').count()) > 0 && (await card.locator('[data-course-exam]').count()) > 0);
  }
  await shot('courses');
  const tfCard = courses.locator('[data-course=terraform]');
  const before = await tfCard.locator('.courseCount').textContent();
  check('Terraform course counts the mock answers already given', /^[1-9]\//.test(before), before);

  // deep links
  const net = courses.locator('[data-course=networking-101]');
  if (await net.locator('.courseBody').isHidden()) await net.locator('[data-toggle]').click();
  await net.locator('[data-course-notes]').first().click(); await cert.locator('.notes').waitFor();
  check('Read Notes opens study notes', await page.locator('#certView .notes').isVisible() && /network/i.test(await cert.locator('.notes').textContent()));
  await view('courses'); await courses.locator('.course').first().waitFor();
  const net2 = courses.locator('[data-course=networking-101]');
  if (await net2.locator('.courseBody').isHidden()) await net2.locator('[data-toggle]').click();
  await net2.locator('[data-course-exam]').first().click(); await cert.locator('.question').waitFor();
  check('Practice Exam opens that exam', (await cert.locator('.certHead [data-exam][aria-pressed=true]').getAttribute('data-exam')) === 'saa');
  await view('courses'); await courses.locator('.course').first().waitFor();
  const net3 = courses.locator('[data-course=networking-101]');
  if (await net3.locator('.courseBody').isHidden()) await net3.locator('[data-toggle]').click();
  await net3.locator('[data-course-lab=lab1]').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.view === 'terraform');
  check('Open Lab opens the lab', /Lab 1/.test(await page.locator('#labs').textContent()), (await page.locator('#labs').textContent()).slice(0, 200));

  // progress updates from cert answers
  await view('courses'); await courses.locator('.course').first().waitFor();
  const after = await courses.locator('[data-course=terraform] .courseCount').textContent();
  check('Terraform course progress moved after practice', !/^0\//.test(after), after);
  const netCount = await courses.locator('[data-course=networking-101] .courseCount').textContent();
  check('Networking course shows its step count', /^\d+\/\d+ steps completed$/.test(netCount), netCount);

  await page.close();
  await stop();
  // AWS-only server: optional clouds are marked off, notes and questions still work
  await start('aws');
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } }); cert = page.locator('#certView'); courses = page.locator('#coursesView');
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('page: ' + e.message));
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
  await enter('aws-only-' + Date.now().toString(36));
  await view('courses'); await courses.locator('.course').first().waitFor();
  const card = courses.locator('[data-course=networking-101]');
  if (await card.locator('.courseBody').isHidden()) await card.locator('[data-toggle]').click();
  check('labs of clouds that are off are marked', (await card.locator('.courseStep .warn').count()) >= 1 && /not enabled on this server/.test(await card.textContent()));
  check('no Open Lab button for a cloud that is off', (await card.locator('[data-course-lab=azure-lab1]').count()) === 0);
  await card.locator('[data-course-notes=az900]').click(); await cert.locator('.notes').waitFor();
  check('Azure notes still open when Azure is off', /Virtual Network|subnet/i.test(await cert.locator('.notes').textContent()));
  await cert.locator('[data-tab=practice]').click(); await cert.locator('[data-track=azure]').click(); await cert.locator('.question').waitFor();
  check('Azure questions still work when Azure is off', (await cert.locator('.question').count()) === 1);
  await view('courses'); await courses.locator('[data-course=multicloud]').waitFor();
  const multi = courses.locator('[data-course=multicloud]');
  if (await multi.locator('.courseBody').isHidden()) await multi.locator('[data-toggle]').click();
  await multi.locator('[data-course-sheet]').click(); await cert.locator('#sheetFind').waitFor();
  check('translator link opens the cross-cloud translator', await cert.locator('#sheetFind').isVisible());
  await shot('courses-aws-only');
} catch (e) { check('ui ran to the end', false, e.stack); }

check('no console or page errors', !problems.length, problems.join('\n'));
check('no requests to other sites', !outside.length, outside.join('\n'));
await browser.close(); await stop();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed (${problems.length} console errors, ${outside.length} requests to other sites)`);
process.exit(failed ? 1 : 0);
