// v3.1.0: timed mock exam upgrades (navigator grid, flag for review, pause/resume, scaled score report),
// weak-domain adaptive drill, and interactive study flashcards.
//   CHROME=/usr/bin/google-chrome node test/ui-v31.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { QUESTIONS } from '../public/questions.js';
import { FLASHCARDS } from '../public/flashcards.js';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-v31-'));
let passed = 0, failed = 0;
const check = (n, ok, info = '') => { if (ok) passed++; else { failed++; console.log('  FAIL', n, String(info).slice(0, 600)); } };
const free = () => new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const PORT = await free(), BASE = 'http://127.0.0.1:' + PORT;
const DATA = path.join(TMP, 'data');
fs.mkdirSync(path.join(DATA, 'ws'), { recursive: true });
const server = spawn(process.execPath, ['server/index.js'], { cwd: APP, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, ENABLED_CLOUDS: 'aws,azure,gcp,oci', LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', OCI_ENDPOINT: 'http://127.0.0.1:9', APP_PASSWORD: '', ADMIN_PASSWORD: 'adm-secret', IDLE_TIMEOUT_MINUTES: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await context.newPage();
const problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
page.on('dialog', (d) => d.accept());
const cert = page.locator('#certView');
const view = (v) => page.click('#views [data-view=' + v + ']');
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
const secs = (t) => { const [m, s] = t.trim().split(':').map(Number); return m * 60 + s; };
async function answerCurrent(right, scope = '.question') {
  const id = await cert.locator(scope).first().getAttribute('data-q'), q = byId.get(id);
  const picks = right ? q.correct : q.options.map((_, i) => i).filter((i) => !q.correct.includes(i)).slice(0, q.correct.length);
  for (const i of picks) await cert.locator(scope + ' input[value="' + i + '"]').first().check();
  return q;
}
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

try {
  await login('v31learner');
  await view('cert');
  await cert.locator('[data-mock]').waitFor();
  check('Cert Prep has a Flashcards tab', (await cert.locator('[data-tab=flashcards]').count()) === 1);
  check('practice offers Weak-Domain Drill and Domain Mastery', (await cert.locator('.filters [data-drill=clf]').count()) === 1 && (await cert.locator('.mastery').count()) === 1);
  check('a cross-exam Drill Weakest Domains option exists', (await cert.locator('[data-drill=all]').count()) >= 1);

  // ---------- timed mock exam ----------
  await cert.locator('[data-exam=saa]').click();
  await cert.locator('[data-mock]').click();
  await cert.locator('#examClock').waitFor();
  const t0 = secs(await cert.locator('#examClock').textContent());
  await page.waitForTimeout(2300);
  const t1 = secs(await cert.locator('#examClock').textContent());
  check('the countdown timer ticks down', t1 < t0 && t0 - t1 <= 4, t0 + ' -> ' + t1);
  check('navigator grid lists 20 questions', (await cert.locator('.dots button').count()) === 20);
  check('questions start unanswered', (await cert.locator('.dots button.unanswered').count()) === 20);
  check('Flag for Review button is on the question', /Flag for Review/.test(await cert.locator('[data-flag]').textContent()));

  await cert.locator('[data-pause]').first().click();
  const p0 = secs(await cert.locator('#examClock').textContent());
  check('pause hides the question and shows Paused', (await cert.locator('.pausedBox').count()) === 1 && (await cert.locator('.question').count()) === 0 && /Paused/.test(await cert.locator('.timerBox').textContent()));
  await page.waitForTimeout(2200);
  const p1 = secs(await cert.locator('#examClock').textContent());
  check('the timer stops while paused', p0 === p1, p0 + ' vs ' + p1);
  await cert.locator('.pausedBox [data-pause]').click();
  check('resume shows the question again', (await cert.locator('.question').count()) === 1);
  await page.waitForTimeout(2200);
  const p2 = secs(await cert.locator('#examClock').textContent());
  check('the timer runs again after resume', p2 < p1, p1 + ' -> ' + p2);

  // answer question 1 right, flag it
  await answerCurrent(true);
  check('answering marks the grid cell answered', (await cert.locator('.dots [data-go="0"].answered').count()) === 1);
  await cert.locator('[data-flag]').click();
  check('Flag for Review marks the navigator grid', (await cert.locator('.dots [data-go="0"].flag').count()) === 1);
  // question 2: wrong and flagged
  await cert.locator('.dots [data-go="1"]').click();
  check('jumping via the grid works', (await cert.locator('.dots [aria-current]').getAttribute('data-go')) === '1');
  await answerCurrent(false);
  await cert.locator('[data-flag]').click();
  // question 3: wrong, not flagged
  await cert.locator('.dots [data-go="2"]').click();
  await answerCurrent(false);
  for (let i = 3; i < 20; i++) { await cert.locator('.dots [data-go="' + i + '"]').click(); await answerCurrent(true); }
  await cert.locator('[data-onlyflagged]').click();
  check('Review Flagged Only filters the grid to flagged questions', (await cert.locator('.dots button').count()) === 2, await cert.locator('.dots button').count());
  await cert.locator('.dots [data-go="1"]').click();
  check('a flagged question can be opened from the filtered grid', (await cert.locator('.dots [aria-current]').getAttribute('data-go')) === '1' && (await cert.locator('[data-flag]').getAttribute('aria-pressed')) === 'true');
  await cert.locator('[data-onlyflagged]').click();
  check('turning the filter off shows all 20 again', (await cert.locator('.dots button').count()) === 20);
  check('grid shows 20 answered', (await cert.locator('.dots button.answered').count()) === 20);

  await cert.locator('[data-finish]').click();
  await cert.locator('.scoreReport').waitFor();
  const scaled = Number(await cert.locator('#scaledScore').textContent());
  check('scaled score is 100 + 900 x 18/20 = 910', scaled === 910, scaled);
  check('pass badge shows Pass against the SAA pass mark 720', /Pass/.test(await cert.locator('#passBadge').textContent()) && /720/.test(await cert.locator('.scaledMeta').textContent()));
  check('time taken is shown', /^\d+:\d\d$/.test((await cert.locator('#timeTaken').textContent()).trim()));
  check('existing result heading is kept', /SAA-C03 mock exam: 90%/.test(await cert.locator('h3').first().textContent()));
  const doms = await cert.locator('.domGrid .dom').count();
  check('domain breakdown has a bar per SAA domain', doms === 4, doms);
  const domText = await cert.locator('.domGrid').textContent();
  check('domain breakdown shows percent and correct/total', /\d+% \(\d+\/\d+\)/.test(domText), domText);
  const widths = await cert.locator('.domGrid .bar i').evaluateAll((els) => els.map((e) => e.style.width));
  check('domain bars have widths', widths.length === 4 && widths.every((w) => /%$/.test(w)), widths.join());
  check('all 20 questions are in the review by default', (await cert.locator('details.review').count()) === 20);
  const bothBtn = cert.locator('[data-review=both]');
  check('Review Missed & Flagged filter exists', /Review Missed & Flagged \(3\)/.test(await bothBtn.textContent()), await bothBtn.textContent());
  await bothBtn.click();
  check('Review Missed & Flagged shows the 2 missed plus the 1 flagged-but-correct', (await cert.locator('details.review').count()) === 3, await cert.locator('details.review').count());
  check('review shows per-option explanations and the learner choice', (await cert.locator('details.review .opt em').count()) > 3 && (await cert.locator('details.review').first().textContent()).includes('your answer'));
  await cert.locator('[data-review=flagged]').click();
  check('Flagged filter shows the 2 flagged questions', (await cert.locator('details.review').count()) === 2);
  await cert.locator('[data-review=missed]').click();
  check('Missed filter shows the 2 wrong questions', (await cert.locator('details.review').count()) === 2);
  await cert.locator('[data-review=all]').click();
  check('All filter restores 20', (await cert.locator('details.review').count()) === 20);

  // auto-submit at 00:00 (shorten the clock by reloading state is not possible, so use a fake clock)
  await cert.locator('[data-leave]').click();

  // ---------- weak-domain drill ----------
  const exam = await fetch(BASE + '/api/exam', { headers: { 'x-workspace': 'v31learner' } }).then((r) => r.json());
  const missed = exam.study.missed.filter((id) => id.startsWith('saa-'));
  check('missed mock questions are recorded in study history', missed.length === 2, JSON.stringify(exam.study.missed));
  check('per-domain attempt counts are recorded', Object.values(exam.study.domains.saa || {}).reduce((n, d) => n + d.attempts, 0) === 20, JSON.stringify(exam.study.domains));
  await cert.locator('.filters [data-drill=saa]').click();
  await cert.locator('[data-drill-q]').waitFor();
  check('drill is not labelled diagnostic when there is history', (await cert.locator('.diagNote').count()) === 0);
  const first = await cert.locator('[data-drill-q]').getAttribute('data-drill-q');
  check('Weak-Domain Drill starts with a recently missed question', missed.includes(first), first + ' not in ' + missed.join());
  const levels = await cert.locator('.mastery .lvl').allTextContents();
  check('Domain Mastery shows levels', levels.length === 4 && levels.every((l) => /Strong|Needs Work|Weak|Not tried/.test(l)), levels.join(' | '));
  const seen = [first];
  await answerCurrent(true, '[data-drill-q] .question');
  await cert.locator('[data-danswer]').click();
  await cert.locator('.result').waitFor();
  await cert.locator('[data-dnext]').click();
  const second = await cert.locator('[data-drill-q]').getAttribute('data-drill-q');
  seen.push(second);
  check('the second drill question is the other missed question', missed.includes(second) && second !== first, seen.join());
  await cert.locator('[data-leave]').click();

  // diagnostic for an exam with no history
  await cert.locator('[data-track=oci]').click();
  await cert.locator('.filters [data-drill]').first().waitFor();
  await cert.locator('.filters [data-drill]:not([data-drill=all])').click();
  await cert.locator('[data-drill-q]').waitFor();
  check('an exam with no history gets a labelled diagnostic set', (await cert.locator('.diagNote').count()) === 1 && /Diagnostic/.test(await cert.locator('.diagNote').textContent()));
  await cert.locator('[data-drill=all]').first().click(); await cert.getByText('Weak-Domain Drill: all exams').waitFor();
  await cert.locator('[data-drill-q]').waitFor();
  check('cross-exam drill works', /Weak-Domain Drill: all exams/.test(await cert.textContent()), await cert.locator('.qhead').first().textContent());
  await cert.locator('[data-leave]').click();

  // portable export includes study
  const exported = await fetch(BASE + '/api/workspace/export', { headers: { 'x-workspace': 'v31learner' } }).then((r) => r.json());
  check('export carries weak-domain history', Array.isArray(exported.exam.study?.missed), JSON.stringify(exported.exam.study).slice(0, 200));

  // ---------- flashcards ----------
  await cert.locator('[data-tab=flashcards]').click();
  await cert.locator('#fcCard').waitFor();
  check('flashcards deck has all cards', /of 120/.test(await cert.locator('#fcPos').textContent()) || /of \d+/.test(await cert.locator('#fcPos').textContent()), await cert.locator('#fcPos').textContent());
  check('bank has at least 120 cards', FLASHCARDS.length >= 120);
  for (const [t, label] of [['aws', 'AWS'], ['azure', 'Azure'], ['gcp', 'Google Cloud'], ['oci', 'Oracle Cloud'], ['finops', 'FinOps / FOCUS']]) {
    await cert.locator('[data-ftrack=' + t + ']').click();
    const n = FLASHCARDS.filter((c) => c.track === t).length;
    const pos = await cert.locator('#fcPos').textContent();
    const trackLabel = await cert.locator('.fcTop').textContent();
    check('track filter ' + t + ' shows its ' + n + ' cards', pos.includes('of ' + n) && trackLabel.includes(label) && n >= 20, pos + ' | ' + trackLabel);
  }
  await cert.locator('[data-ftrack=all]').click();
  check('All track shows every card', (await cert.locator('#fcPos').textContent()).includes('of ' + FLASHCARDS.length));

  check('card starts on the front', (await cert.locator('#fcCard.flipped').count()) === 0);
  await cert.locator('#fcCard').click();
  await page.waitForTimeout(500);
  check('clicking the card flips it', (await cert.locator('#fcCard.flipped').count()) === 1);
  await page.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  check('Space flips the card back', (await cert.locator('#fcCard.flipped').count()) === 0);
  const posA = await cert.locator('#fcPos').textContent();
  await page.keyboard.press('ArrowRight');
  const posB = await cert.locator('#fcPos').textContent();
  check('ArrowRight moves to the next card', posA.includes('Card 1 ') && posB.includes('Card 2 '), posA + ' / ' + posB);
  await page.keyboard.press('ArrowLeft');
  check('ArrowLeft moves back', (await cert.locator('#fcPos').textContent()).includes('Card 1 '));
  const id1 = await cert.locator('#fcState').getAttribute('data-card');
  await page.keyboard.press('k');
  await page.waitForFunction(() => /1 mastered/.test(document.querySelector('#fcCounts')?.textContent || ''));
  check('K marks Know It and updates the mastered count', /1 mastered, 0 to review/.test(await cert.locator('#fcCounts').textContent()), await cert.locator('#fcCounts').textContent());
  const id2 = await cert.locator('#fcState').getAttribute('data-card');
  check('Know It advances to the next card', id2 !== id1);
  await cert.locator('[data-again]').click();
  await page.waitForFunction(() => /1 to review/.test(document.querySelector('#fcCounts')?.textContent || ''));
  check('Review Again updates the review count', /1 mastered, 1 to review/.test(await cert.locator('#fcCounts').textContent()), await cert.locator('#fcCounts').textContent());
  await page.keyboard.press('r');
  await page.waitForFunction(() => /2 to review/.test(document.querySelector('#fcCounts')?.textContent || ''));
  check('R marks Review Again', /2 to review/.test(await cert.locator('#fcCounts').textContent()));

  await cert.locator('[data-fdeck=mastered]').click();
  check('Mastered deck filter shows only mastered cards', (await cert.locator('#fcPos').textContent()).includes('of 1') && (await cert.locator('#fcState').textContent()) === 'Mastered');
  await cert.locator('[data-fdeck=review]').click();
  check('Needs Review deck filter shows review cards', (await cert.locator('#fcPos').textContent()).includes('of 2'));
  await cert.locator('[data-fdeck=all]').click();
  const before = await cert.locator('#fcState').getAttribute('data-card');
  await cert.locator('[data-shuffle]').click();
  check('Shuffle keeps the deck size', (await cert.locator('#fcPos').textContent()).includes('of ' + FLASHCARDS.length));
  void before;

  await page.reload();
  await page.waitForSelector('#views');
  await view('cert');
  await cert.locator('[data-tab=flashcards]').click();
  await cert.locator('#fcCounts').waitFor();
  check('flashcard mastery persists across reload', /1 mastered, 2 to review/.test(await cert.locator('#fcCounts').textContent()), await cert.locator('#fcCounts').textContent());
  const meta = JSON.parse(fs.readFileSync(path.join(DATA, 'ws', 'v31learner', 'meta.json'), 'utf8'));
  check('flashcard mastery is stored in the workspace on disk', meta.exam.study.cards.mastered.length === 1 && meta.exam.study.cards.review.length === 2, JSON.stringify(meta.exam.study.cards));
  const exp2 = await fetch(BASE + '/api/workspace/export', { headers: { 'x-workspace': 'v31learner' } }).then((r) => r.json());
  const imp = await fetch(BASE + '/api/workspace/import', { method: 'POST', headers: { 'x-workspace': 'v31copy', 'content-type': 'application/json' }, body: JSON.stringify(exp2) });
  const copied = await fetch(BASE + '/api/exam', { headers: { 'x-workspace': 'v31copy' } }).then((r) => r.json());
  check('portable import carries flashcard mastery and missed history', imp.ok && copied.study.cards.mastered.length === 1 && copied.study.cards.review.length === 2 && copied.study.missed.length >= 1, JSON.stringify(copied.study).slice(0, 300));

  await cert.locator('[data-resetdeck]').click();
  await page.locator('dialog[open] button.primary').click();
  await page.waitForFunction(() => /0 mastered, 0 to review/.test(document.querySelector('#fcCounts')?.textContent || ''));
  check('Reset Deck clears mastery marks', /0 mastered, 0 to review/.test(await cert.locator('#fcCounts').textContent()));

  // auto-submit when time runs out, using the browser clock
  await page.clock.install();
  await cert.locator('[data-tab=practice]').click();
  await cert.locator('[data-track=aws]').click();
  await cert.locator('[data-exam=clf]').click();
  await cert.locator('[data-mock]').click();
  await cert.locator('#examClock').waitFor();
  await page.clock.fastForward('91:00'.split(':').reduce((a, b) => a * 60 + Number(b), 0) * 1000);
  await cert.locator('.scoreReport').waitFor({ timeout: 10000 });
  check('the exam auto-submits at 00:00', /time ran out/.test(await cert.locator('.scaledMeta').textContent()), await cert.locator('.scaledMeta').textContent());
  check('an all-unanswered mock scores 100 and is not passing', (await cert.locator('#scaledScore').textContent()) === '100' && /Not yet passing/.test(await cert.locator('#passBadge').textContent()));
  check('timer warning style exists for the last 5 minutes', await page.evaluate(() => [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.selectorText === '.timer.warnTime'); } catch { return false; } })));

  for (const w of [1024, 1280, 1920]) await headerFits(w);
} catch (e) { check('ui ran to the end', false, e.stack); }

check('no console or page errors', !problems.length, problems.join('\n'));
check('no requests to other sites', !outside.length, outside.join('\n'));
await browser.close();
server.kill('SIGKILL');
fs.rmSync(TMP, { recursive: true, force: true });
console.log(passed + ' passed, ' + failed + ' failed (' + problems.length + ' console errors, ' + outside.length + ' requests to other sites)');
process.exit(failed ? 1 : 0);
