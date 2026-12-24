// Shared by ui-azure.mjs and ui-gcp.mjs: headless Chrome, and what a trainee does with the page. It notes every console
// error and every request to another site, and finish() fails on them.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { QUESTIONS } from '../public/questions.js';

export const BASE = process.env.BASE || 'http://127.0.0.1:8088', SHOTS = process.env.SHOTS, name = 'ui-' + Date.now().toString(36);
export const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
export const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), problems = [], outside = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page: ' + e.message));
page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|about|blob):/.test(r.url())) outside.push(r.url()); });
export const count = { passed: 0, failed: 0 };
export const check = (n, ok, info = '') => { if (ok) count.passed++; else { count.failed++; console.log('  FAIL', n, String(info).slice(0, 600)); } };
export const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: SHOTS + '/' + n + '.png' }); } };
export const idle = async (ms = 400_000) => { await page.waitForTimeout(200); await page.waitForFunction(() => document.getElementById('stopBtn').hidden, null, { timeout: ms }); await page.waitForTimeout(900); };
export const view = (v) => page.click('#views [data-view=' + v + ']');
export const fits = async (n) => check(n + ': nothing spills off the page', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1));
export const node = (text) => page.locator('#canvas .node', { hasText: text }).last();
export const out = async () => (await page.locator('#out').textContent()).trim();
export const run = async (line) => { await page.fill('#cmd', line); await page.press('#cmd', 'Enter'); await idle(); };
export const tf = async (c) => { await page.click('#tfbar [data-tf="' + c + '"]'); await idle(); check('terraform ' + c, /Done$/.test(await out()), (await out()).slice(-500)); };
export const add = async (type, o) => { await page.click('#palette [data-new=' + type + ']'); for (const [k, v] of Object.entries(o)) { const el = page.locator('dialog [name=' + k + ']'); if ((await el.evaluate((n) => n.tagName)) === 'SELECT') await el.selectOption(v); else await el.fill(v); } await page.click('dialog button.primary'); await idle(); check('palette: ' + type, /Created$/.test(await out()), (await out()).slice(-500)); };
export const cloud = async (c) => { await page.click('#clouds [data-cloud=' + c + ']'); await page.waitForFunction((x) => document.body.dataset.cloud === x && document.querySelectorAll('.lab').length > 6, c); await page.waitForTimeout(900); };
export const cert = page.locator('#certView'), choose = async (list) => { for (const i of list) await cert.locator('.question input[value="' + i + '"]').check(); };
export const answer = async (right) => { const id = await cert.locator('.question').getAttribute('data-q'), q = QUESTIONS.find((x) => x.id === id); await choose(right ? q.correct : q.options.map((_, i) => i).filter((i) => !q.correct.includes(i)).slice(0, q.correct.length)); return q; };

export async function finish() {
  check('no console or page errors', !problems.length, problems.join('\n')); check('no requests to other sites', !outside.length, outside.join('\n'));
  await browser.close(); console.log(`${count.passed} passed, ${count.failed} failed (${problems.length} console errors, ${outside.length} requests to other sites)`); process.exit(count.failed ? 1 : 0);
}
