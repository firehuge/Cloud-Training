// Polish checks for the offline HTML simulators: reset/clear confirmations, CIDR calculator limits,
// console errors and external requests. Usage: node polish.e2e.mjs <aws|azure|gcp|oci>
// Needs playwright-core (NODE_PATH or a local install) and Google Chrome at /usr/bin/google-chrome.
import { createRequire } from 'module';
import path from 'path';
import { pathToFileURL } from 'url';
const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const cloud = process.argv[2];
const files = { aws: '../aws-simulator.html', azure: '../../azure-simulator.html', gcp: '../gcp-simulator.html', oci: '../oci-simulator.html' };
if (!files[cloud]) { console.error('usage: node polish.e2e.mjs <aws|azure|gcp|oci>'); process.exit(2); }
const FILE = pathToFileURL(path.resolve(path.dirname(new URL(import.meta.url).pathname), files[cloud])).href;
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (info !== undefined ? ' :: ' + JSON.stringify(info).slice(0, 300) : '')); } };

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 1366, height: 900 } });
const errs = [], ext = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) ext.push(u); });
let native = 0; p.on('dialog', d => { native++; d.dismiss(); });
await p.goto(FILE);
await p.evaluate(() => localStorage.clear());
await p.reload(); await p.waitForTimeout(300);

const dlgText = () => p.evaluate(() => { const d = document.querySelector('dialog[open]'); const o = document.querySelector('#ov.on'); return d ? d.innerText : o ? o.innerText : ''; });
const dlgOpen = async () => (await dlgText()) !== '';
const dlgBtn = name => p.locator('dialog[open] button, #ov.on button').filter({ hasText: new RegExp('^' + name + '$') }).first();
const snap = () => p.evaluate(() => { const s = JSON.parse(JSON.stringify(S)); delete s.logs; return JSON.stringify(s); });
const resetBtn = () => p.locator('header button').filter({ hasText: /^Reset$/ }).first();

// ---- Reset asks first ----
const marker = await p.evaluate(c => {
  try {
    if (c === 'aws') MK.vpc({ name: 'polish-marker', cidr: '10.77.0.0/16' });
    else if (c === 'azure') S.vnets.push({ id: 'v_polish', name: 'polish-marker', cidr: '10.77.0.0/16', rgId: S.rgs[0].id, region: 'East US' });
    else if (c === 'gcp') S.vpcs.push({ ...S.vpcs[0], id: 'polish', name: 'polish-marker' });
    else S.vcns.push({ ...S.vcns[0], id: 'polish', name: 'polish-marker' });
    return true;
  } catch (e) { return e.message; }
}, cloud);
ok('test marker added', marker === true, marker);
const before = await snap();
await resetBtn().click(); await p.waitForTimeout(200);
const t = await dlgText();
ok('Reset opens a confirmation dialog', /reset/i.test(t) && /cancel/i.test(t), t);
ok('Reset alone does not change the environment', (await snap()) === before);
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
ok('Escape closes the Reset confirmation', !(await dlgOpen()));
ok('Escape leaves the environment unchanged', (await snap()) === before);
await resetBtn().click(); await p.waitForTimeout(150);
await dlgBtn('Cancel').click(); await p.waitForTimeout(200);
ok('Cancel closes the Reset confirmation', !(await dlgOpen()));
ok('Cancel leaves the environment unchanged', (await snap()) === before);
await resetBtn().click(); await p.waitForTimeout(150);
await dlgBtn('Reset').click(); await p.waitForTimeout(300);
ok('Confirming Reset reloads the environment', (await snap()) !== before && !(await p.evaluate(() => JSON.stringify(S).includes('polish-marker'))));
ok('confirmation closes after Reset', !(await dlgOpen()));

if (cloud === 'aws') {
  await p.evaluate(() => ACT.labstart('3'));
  await p.evaluate(() => { MK.vpc({ name: 'polish-lab-marker', cidr: '10.78.0.0/16' }); });
  await resetBtn().click(); await p.waitForTimeout(150);
  ok('lab Reset confirmation names the lab', /restarts Lab 4/.test(await dlgText()), await dlgText());
  await dlgBtn('Reset').click(); await p.waitForTimeout(300);
  ok('lab Reset restarts the lab', await p.evaluate(() => S.lab === 3 && !JSON.stringify(S).includes('polish-lab-marker')));
  await p.goto(FILE + '#logs'); await p.reload(); await p.waitForTimeout(200); await p.evaluate(() => { loadPreset('full'); ACT.nav('logs'); }); await p.waitForTimeout(150);
  const n0 = await p.evaluate(() => S.logs.length);
  await p.getByRole('button', { name: 'Clear logs' }).click(); await p.waitForTimeout(150);
  ok('Clear logs opens a confirmation', /Clear all logs/.test(await dlgText()), await dlgText());
  ok('Clear logs alone keeps the logs', (await p.evaluate(() => S.logs.length)) === n0 && n0 > 0);
  await dlgBtn('Cancel').click(); await p.waitForTimeout(150);
  ok('Cancel keeps the logs', (await p.evaluate(() => S.logs.length)) === n0);
  await p.getByRole('button', { name: 'Clear logs' }).click(); await p.waitForTimeout(150);
  await dlgBtn('Clear logs').click(); await p.waitForTimeout(200);
  ok('Confirming Clear logs clears them', (await p.evaluate(() => S.logs.length)) === 0);
}

// ---- CIDR calculator ----
const goCalc = async () => {
  if (cloud === 'azure') await p.locator('nav').getByText('Subnet Calculator').click();
  else { await p.goto(FILE + '#' + (cloud === 'aws' ? 'calc' : 'cidr')); await p.reload(); }
  await p.waitForTimeout(250);
};
const calcText = async v => {
  const inp = cloud === 'aws' || cloud === 'azure' ? p.locator('main input[name=cidr]').first() : p.locator('[data-win="cidr"]').first();
  await inp.fill(v);
  if (cloud === 'aws' || cloud === 'azure') await inp.press('Enter'); else await inp.dispatchEvent('input');
  await p.waitForTimeout(150);
  const sel = cloud === 'aws' || cloud === 'azure' ? '#calcres' : '#x-calc'; const extra = cloud === 'aws' || cloud === 'azure' ? await p.locator('main .fix, main .why').allInnerTexts() : []; return ((await p.locator(sel).innerText()) + ' ' + extra.join(' ')).replace(/\s+/g, ' ');
};
await goCalc();
const lim = { aws: [16, 28, 5], azure: [2, 29, 5], gcp: [8, 29, 4], oci: [16, 30, 3] }[cloud];
const [big, small, resv] = lim;
const bad = /only|from \/\d+ to \/\d+|Too small|Too large|Use \//;
let x = await calcText('10.0.0.0/' + small);
ok('/' + small + ' is a valid ' + cloud + ' subnet', !bad.test(x) && new RegExp('Reserved by \\w+ ' + resv).test(x), x.slice(0, 400));
x = await calcText('10.0.0.0/' + (small + 1));
ok('/' + (small + 1) + ' is rejected as too small', bad.test(x) && /does not apply/.test(x), x.slice(0, 400));
x = await calcText('0.0.0.0/' + big);
ok('/' + big + ' is a valid ' + cloud + ' range', !bad.test(x) && new RegExp('Reserved by \\w+ ' + resv).test(x), x.slice(0, 400));
x = await calcText('0.0.0.0/' + (big - 1));
ok('/' + (big - 1) + ' is rejected as too large', bad.test(x), x.slice(0, 400));
x = await calcText('10.0.1.5/24');
ok('host bits set is flagged with the network address', /10\.0\.1\.0\/24/.test(x) && /host bits|not the start of a block/.test(x), x.slice(0, 400));
x = await calcText('8.8.8.0/24');
ok('public range is flagged', /not a private range|public range|Public address space/i.test(x), x.slice(0, 500));
x = await calcText('10.0.0.0/31');
ok('1 host bit uses the singular', !/1 host bits/.test(x));

ok('no native browser dialogs were used', native === 0, native);
await p.setViewportSize({ width: 390, height: 844 });
await goCalc();
const sw = await p.evaluate(() => document.documentElement.scrollWidth);
ok('no horizontal overflow on the calculator at 390px', sw <= 391, sw);
ok('console errors = 0', errs.length === 0, errs);
ok('external requests = 0', ext.length === 0, ext);
console.log(cloud + ' polish: ' + pass + ' passed, ' + fail + ' failed');
await b.close();
process.exit(fail ? 1 : 0);
