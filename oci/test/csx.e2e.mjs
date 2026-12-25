// Checks the Cross-Cloud Rosetta Stone and the live FinOps Monthly Cost Estimator in the offline HTML simulators.
// Usage: node csx.e2e.mjs <aws|azure|gcp|oci>   (needs playwright-core and Google Chrome at /usr/bin/google-chrome)
import { createRequire } from 'module';
import path from 'path';
import os from 'os';
import { pathToFileURL } from 'url';
const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const cloud = process.argv[2];
const files = { aws: '../aws-simulator.html', azure: '../../azure-simulator.html', gcp: '../gcp-simulator.html', oci: '../oci-simulator.html' };
if (!files[cloud]) { console.error('usage: node csx.e2e.mjs <aws|azure|gcp|oci>'); process.exit(2); }
const FILE = pathToFileURL(path.resolve(path.dirname(new URL(import.meta.url).pathname), files[cloud])).href;
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (info !== undefined ? ' :: ' + JSON.stringify(info).slice(0, 300) : '')); } };
const names = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, offline: false });
const p = await ctx.newPage();
const errs = [], ext = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) ext.push(u); });
await p.goto(FILE);
await p.evaluate(() => localStorage.clear());
await p.reload(); await p.waitForTimeout(300);

// ---- single file, no external references ----
const refs = await p.evaluate(() => [...document.querySelectorAll('[src], link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => !/^(data:|blob:|#)/.test(u)));
ok('no external src/href references in the file', refs.length === 0, refs);
ok('html marks its cloud', (await p.getAttribute('html', 'data-cloud')) === cloud);

// ---- toolbar at 1280px ----
const tb = await p.evaluate(() => {
  const h = document.querySelector('body > header');
  const r = document.getElementById('csx-rosetta'), c = document.getElementById('csx-cost');
  const tops = [...h.children].filter(k => k.offsetParent).map(k => Math.round(k.getBoundingClientRect().top));
  return { r: !!r && r.offsetParent !== null, c: !!c && c.offsetParent !== null, h: h.getBoundingClientRect().height, sw: h.scrollWidth, cw: h.clientWidth, doc: document.documentElement.scrollWidth, spread: Math.max(...tops) - Math.min(...tops) };
});
ok('Rosetta and FinOps Cost buttons are in the toolbar', tb.r && tb.c, tb);
ok('toolbar stays on one row at 1280px', tb.h <= 56 && tb.spread < 20, tb);
ok('no horizontal overflow at 1280px', tb.doc <= 1280 && tb.sw <= tb.cw, tb);
await p.setViewportSize({ width: 390, height: 800 });
ok('no page-wide horizontal overflow at 390px', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
await p.setViewportSize({ width: 1280, height: 800 });

// ---- Rosetta Stone ----
await p.click('#csx-rosetta'); await p.waitForTimeout(150);
ok('Rosetta dialog opens', await p.evaluate(() => document.getElementById('csx-dlg').open));
const rows = () => p.locator('#csx-rosetta-table tbody tr[data-category]').count();
ok('Rosetta lists 27 rows', (await rows()) === 27, await rows());
const heads = await p.$$eval('#csx-rosetta-table thead th[data-cloud]', ths => ths.map(t => t.dataset.cloud));
ok('Rosetta has the 4 cloud columns (AWS, Azure, Google Cloud, OCI)', JSON.stringify(heads) === JSON.stringify(['aws', 'azure', 'gcp', 'oci']), heads);
ok('current cloud column is highlighted', (await p.getAttribute('#csx-rosetta-table thead th.csx-cur', 'data-cloud')) === cloud && (await p.locator('#csx-rosetta-table tbody td.csx-cur').count()) === 27);
ok('highlighted column is labelled as this simulator', (await p.locator('#csx-rosetta-table thead th.csx-cur').innerText()).includes('this simulator') && (await p.locator('#csx-rosetta-table thead th.csx-cur').innerText()).includes(names[cloud]));
ok('every cell has CLI and Terraform with Copy buttons', (await p.locator('#csx-rosetta-table tbody tr[data-category]').first().locator('.csx-copy').count()) === 8);
await p.fill('#csx-find', 'nat'); await p.waitForTimeout(100);
const natRows = await rows();
ok('search narrows the rows', natRows > 0 && natRows < 27, natRows);
ok('search keeps focus in the search box', await p.evaluate(() => document.activeElement && document.activeElement.id === 'csx-find'));
ok('search count is shown', (await p.locator('#csx-count').innerText()).startsWith(natRows + ' of 27'));
await p.fill('#csx-find', 'zzzz-no-match'); await p.waitForTimeout(100);
ok('search with no match shows an empty message', (await rows()) === 0 && (await p.locator('#csx-rosetta-table').innerText()).includes('Nothing matches'));
await p.fill('#csx-find', ''); await p.waitForTimeout(100);
const cats = await p.$$eval('#csx-cat option', os => os.map(o => o.value));
ok('category filter offers 6 categories', cats.length === 7 && cats[0] === 'all', cats);
let sum = 0; const perCat = {};
for (const c of cats.slice(1)) {
  await p.selectOption('#csx-cat', c); await p.waitForTimeout(60);
  const got = await p.$$eval('#csx-rosetta-table tbody tr[data-category]', trs => trs.map(t => t.dataset.category));
  perCat[c] = got.length; sum += got.length;
  if (!got.length || !got.every(g => g === c)) ok('category ' + c + ' filters rows', false, got);
}
ok('category filter shows only that category, and categories add up to 27', sum === 27, perCat);
await p.selectOption('#csx-cat', 'all'); await p.waitForTimeout(60);
ok('All categories restores 27 rows', (await rows()) === 27);
const clip = await p.evaluate(async () => { const btn = document.querySelector('#csx-rosetta-table .csx-copy'); btn.click(); await new Promise(r => setTimeout(r, 150)); return btn.textContent; });
ok('Copy button gives feedback', clip === 'Copied' || clip === 'Copy failed', clip);
await p.screenshot({ path: path.join(process.env.CSX_SHOTS || os.tmpdir(), 'csx-rosetta-' + cloud + '.png') }).catch(() => {});
await p.click('#csx-dlg .csx-close'); await p.waitForTimeout(100);
ok('Rosetta dialog closes', !(await p.evaluate(() => document.getElementById('csx-dlg').open)));

// ---- FinOps cost estimator ----
const money = s => Number(String(s).replace(/[^0-9.]/g, ''));
const monthly = async () => money(await p.locator('#csx-monthly').innerText());
await p.click('#csx-cost'); await p.waitForTimeout(200);
ok('Cost estimator dialog opens', await p.evaluate(() => document.getElementById('csx-dlg').open));
const full = await monthly();
const lines = await p.locator('#csx-cost-table tbody tr[data-kind]').count();
ok('full preset shows an itemized estimate above $0', full > 0 && lines >= 8, { full, lines });
ok('estimate is labelled as illustrative list prices, 730 hours', /Illustrative on-demand list prices/.test(await p.locator('#csx-dlg .csx-head').innerText()) && /730/.test(await p.locator('#csx-dlg .csx-head').innerText()));
const annual = money(await p.locator('#csx-annual').innerText());
ok('annual run rate is monthly x 12', Math.abs(annual - full * 12) < 0.07, { annual, full });
const y1 = money(await p.locator('#csx-1yr').innerText()), y3 = money(await p.locator('#csx-3yr').innerText());
ok('1-yr and 3-yr commitment previews are below on-demand, 3-yr lowest', y3 < y1 && y1 < full, { full, y1, y3 });
ok('total row matches the monthly card', Math.abs(money(await p.locator('#csx-total').innerText()) - full) < 0.005);
const kinds = await p.$$eval('#csx-cost-table tbody tr[data-kind]', trs => [...new Set(trs.map(t => t.dataset.kind))]);
ok('estimate covers compute, NAT, load balancer and storage', ['compute', 'nat', 'lb', 'storage'].every(k => kinds.includes(k)), kinds);
ok('optimization tips are shown for the canvas', (await p.locator('#csx-tips li').count()) >= 1);
await p.screenshot({ path: path.join(process.env.CSX_SHOTS || os.tmpdir(), 'csx-cost-' + cloud + '.png') }).catch(() => {});

// live update: change the canvas while the dialog stays open
const vmKey = { aws: 'ec2', azure: 'vms', gcp: 'vms', oci: 'insts' }[cloud];
const natKey = { aws: 'nats', azure: 'natgws', gcp: 'nats', oci: 'nats' }[cloud];
const removed = await p.evaluate(([vk]) => { const v = S[vk]; if (Array.isArray(v)) { const r = v.pop(); return r.name; } const k = Object.keys(v).pop(); const r = v[k]; delete v[k]; return r.name; }, [vmKey]);
await p.waitForTimeout(700);
const afterRemove = await monthly();
ok('estimate drops live when a compute instance (' + removed + ') is removed', afterRemove < full, { full, afterRemove });
ok('removed instance leaves the itemized table', !(await p.$$eval('#csx-cost-table tbody tr[data-kind] td:nth-child(2)', tds => tds.map(t => t.textContent))).includes(removed));
await p.evaluate(([nk]) => { const v = S[nk]; if (Array.isArray(v)) v.push({ ...v[0], id: 'csx-nat-2', name: 'csx-extra-nat' }); else { const k = Object.keys(v)[0]; v['csx-nat-2'] = { ...v[k], id: 'csx-nat-2', name: 'csx-extra-nat' }; } }, [natKey]);
await p.waitForTimeout(700);
const afterNat = await monthly();
const natDelta = { aws: 32.85 + 3.65, azure: 32.85, gcp: 32.12, oci: 0 }[cloud];
ok('estimate updates live when a NAT gateway is added', cloud === 'oci' ? afterNat === afterRemove && (await p.locator('#csx-cost-table tbody').innerText()).includes('csx-extra-nat') : Math.abs(afterNat - afterRemove - natDelta) < 0.02, { afterRemove, afterNat, natDelta });
if (cloud !== 'oci') ok('multiple NAT gateways trigger an optimization tip', /NAT gateways/.test(await p.locator('#csx-tips').innerText()) && /2 (NAT|Cloud NAT)/.test(await p.locator('#csx-tips').innerText()), await p.locator('#csx-tips').innerText());
// stopped instance: compute charge goes away, disk stays
const stoppedTip = await p.evaluate(([vk]) => { const v = S[vk]; const i = Array.isArray(v) ? v[0] : Object.values(v)[0]; if ('state' in i) i.state = vk === 'ec2' ? 'stopped' : 'STOPPED'; if ('status' in i) i.status = 'Deallocated'; return i.name; }, [vmKey]);
await p.waitForTimeout(700);
const afterStop = await monthly();
ok('stopping ' + stoppedTip + ' lowers the estimate but keeps its disk charge', afterStop < afterNat && (await p.locator('#csx-cost-table tbody').innerText()).includes('billed even when'), { afterNat, afterStop });
ok('stopped instance raises the "still paying for storage" tip', /still paying for/.test(await p.locator('#csx-tips').innerText()), await p.locator('#csx-tips').innerText());
if (cloud === 'azure') {
  await p.evaluate(() => S.pips.push({ id: 'p_csx', name: 'csx-loose-ip', rgId: S.rgs[0].id, ip: '20.9.9.9' }));
  await p.waitForTimeout(700);
  ok('unattached public IP is flagged', /unattached public IP/.test(await p.locator('#csx-tips').innerText()) && (await p.locator('#csx-cost-table tbody').innerText()).includes('csx-loose-ip'));
}
// empty canvas
await p.evaluate(() => { for (const k of Object.keys(S)) if (Array.isArray(S[k]) && k !== 'logs') S[k] = []; else if (S[k] && typeof S[k] === 'object' && !Array.isArray(S[k]) && !['flags', 'labDone', 'rr'].includes(k)) S[k] = {}; });
await p.waitForTimeout(700);
ok('empty canvas shows $0.00 and a tip', (await monthly()) === 0 && /Nothing billable/.test(await p.locator('#csx-tips').innerText()), await monthly());
await p.click('#csx-dlg .csx-close'); await p.waitForTimeout(100);
ok('Cost dialog closes', !(await p.evaluate(() => document.getElementById('csx-dlg').open)));
// reopening reads the current canvas again
await p.reload(); await p.waitForTimeout(300);
await p.click('#csx-cost'); await p.waitForTimeout(200);
ok('reopening after reload shows the full preset estimate again', Math.abs((await monthly()) - full) < 0.005);

ok('0 console errors', errs.length === 0, errs);
ok('0 external network requests', ext.length === 0, ext);
await b.close();
console.log(cloud + ' rosetta/finops: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
