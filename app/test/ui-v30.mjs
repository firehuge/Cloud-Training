// v3.0.0: progressive hints, Diff vs. Solution, topology Resource Inspector and SVG export, break-fix Incident Drills.
//   CHROME=/usr/bin/google-chrome node test/ui-v30.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-v30-'));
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
const headerFits = async (w) => {
  await page.setViewportSize({ width: w, height: 800 });
  await page.waitForTimeout(150);
  const fit = await page.evaluate(() => {
    const top = document.querySelector('.top').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.top button, .top select')].filter((b) => b.offsetParent);
    const rows = new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
    return { overflow: document.documentElement.scrollWidth > innerWidth, height: top.height, rows: rows.size };
  });
  check('the header fits on one row at ' + w, !fit.overflow && fit.height < 70, JSON.stringify(fit));
};

try {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE);
  await page.fill('dialog input', 'learner');
  await page.click('dialog button.primary');
  await page.waitForSelector('.lab');
  await page.waitForTimeout(600);

  check('Incident Drills entry is in the Labs panel', (await page.locator('[data-drills-open]').count()) === 1);
  check('the lab list still has 12 labs and the sandbox', (await page.locator('.lab').count()) === 13, await page.locator('.lab').count());
  check('hints and diff buttons are hidden in the sandbox', await page.locator('#hintsBtn').isHidden());

  // ---------- progressive hints ----------
  await page.click('.lab[data-lab=lab1]');
  await page.waitForTimeout(700);
  check('Hints and Diff vs. Solution are in the editor action bar', (await page.locator('#tfbar #hintsBtn').isVisible()) && (await page.locator('#tfbar #diffBtn').isVisible()));
  check('the hints button starts at Hint (1/3)', (await page.locator('#hintsBtn').textContent()) === 'Hint (1/3)', await page.locator('#hintsBtn').textContent());
  const seen = [];
  for (let i = 1; i <= 3; i++) {
    await page.click('#hintsBtn');
    await page.waitForFunction((n) => document.querySelectorAll('#hintsPanel .hintItem').length === n, i);
    seen.push(await page.locator(`#hintsPanel [data-hint="${i}"] pre`).textContent());
  }
  check('hints 1, 2 and 3 appear one after another', seen.length === 3 && new Set(seen).size === 3 && seen.every((s) => s.trim().length > 20), JSON.stringify(seen));
  check('hint 2 names the security group resource', /aws_security_group/.test(seen[1]), seen[1]);
  check('hint 3 gives the exact port change', /80/.test(seen[2]), seen[2]);
  check('the hints button ends at Hints (3/3)', (await page.locator('#hintsBtn').textContent()) === 'Hints (3/3)');

  // hints on another cloud
  await page.click('#labs [data-back]');
  await page.click('#clouds [data-cloud=oci]');
  await page.waitForFunction(() => document.body.dataset.cloud === 'oci');
  await page.waitForTimeout(800);
  await page.click('.lab[data-lab=oci-lab10]');
  await page.waitForTimeout(700);
  await page.click('#hintsBtn');
  await page.waitForSelector('#hintsPanel [data-hint="1"]');
  check('OCI lab hints are lab-specific', /route|security list/i.test(await page.locator('#hintsPanel').textContent()), await page.locator('#hintsPanel').textContent());

  // ---------- diff viewer ----------
  await page.click('#clouds [data-cloud=aws]');
  await page.waitForFunction(() => document.body.dataset.cloud === 'aws');
  await page.waitForTimeout(800);
  await page.click('.lab[data-lab=lab1]');
  await page.waitForTimeout(700);
  const before = await page.inputValue('#code');
  await page.click('#diffBtn');
  await page.locator('#assistDialog[open]').waitFor();
  const summary = await page.locator('#diffSummary').textContent();
  check('diff summary shows added and removed counts', /\+\d+ lines? to add/.test(summary) && /-\d+ lines?/.test(summary), summary);
  check('diff shows + lines for the missing HTTP rule', (await page.locator('#assistDialog .diffRow.add').count()) >= 5 && /from_port\s+= 80/.test(await page.locator('#assistDialog .diffTable').textContent()));
  check('diff shows line numbers', (await page.locator('#assistDialog .diffRow .ln').count()) > 4);
  await page.click('#assistDialog [data-copy]');
  await page.waitForTimeout(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('Copy Solution copies the solution', /from_port\s+= 80/.test(clip) || (await page.locator('#assistDialog [data-copy]').textContent()) === 'Copied', clip.slice(0, 80));
  await page.click('#assistDialog [data-close].ghost');
  await page.waitForTimeout(200);
  check('closing the diff leaves the editor unchanged', (await page.locator('#assistDialog[open]').count()) === 0 && (await page.inputValue('#code')) === before);

  // a changed line shows as removed
  await page.click('#code');
  await page.fill('#code', before.replace('10.10.0.0/16', '10.99.0.0/16'));
  await page.click('#diffBtn');
  await page.locator('#assistDialog[open]').waitFor();
  check('an edited line shows as a - line', (await page.locator('#assistDialog .diffRow.del').count()) >= 1 && /10\.99\.0\.0\/16/.test(await page.locator('#assistDialog .diffRow.del').allTextContents().then((a) => a.join('\n'))));
  await page.click('#assistDialog [data-apply]');
  await page.waitForTimeout(600);
  const applied = await page.inputValue('#code');
  check('Apply Solution puts the solution in the editor', /from_port\s+= 80/.test(applied) && /10\.10\.0\.0\/16/.test(applied) && !/10\.99/.test(applied));
  await page.click('#diffBtn');
  await page.locator('#assistDialog[open]').waitFor();
  check('after applying, the diff says the file matches', /already matches/.test(await page.locator('#diffSummary').textContent()));
  await page.keyboard.press('Escape');

  // ---------- topology inspector and SVG export ----------
  await view('build');
  await page.waitForTimeout(800);
  const node = page.locator('#canvas .node[data-id^="vpc-"]').first();
  await node.click();
  await page.waitForSelector('#resourceInspector');
  const insp = await page.locator('#resourceInspector').textContent();
  check('clicking a node opens the Resource Inspector', /Resource inspector/.test(insp) && /Provider/.test(insp) && /AWS/.test(insp) && /Status/.test(insp), insp.slice(0, 300));
  check('the inspector shows attributes such as the CIDR range', /\d+\.\d+\.\d+\.\d+\/\d+/.test(insp), insp.slice(0, 300));
  const cmd = await page.locator('#inspectCmd').textContent();
  check('the inspector shows a live CLI inspect command', /^aws ec2 describe-vpcs --vpc-ids vpc-/.test(cmd), cmd);
  await page.click('#resourceInspector [data-copy-cmd]');
  await page.waitForTimeout(200);
  const clip2 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('Copy copies the inspect command', clip2 === cmd || (await page.locator('#resourceInspector [data-copy-cmd]').textContent()) === 'Copied', clip2);
  check('Run in Terminal is offered', (await page.locator('#resourceInspector [data-run-cmd]').count()) === 1);
  await page.locator('#canvas .node[data-id^="subnet-"]').first().click();
  await page.waitForTimeout(300);
  check('clicking another node inspects that resource', /describe-subnets/.test(await page.locator('#inspectCmd').textContent()), await page.locator('#inspectCmd').textContent());

  const [svg] = await Promise.all([page.waitForEvent('download'), page.click('#exportSvg')]);
  check('SVG export filename includes workspace and cloud', svg.suggestedFilename() === 'cloud-topology-learner-aws.svg', svg.suggestedFilename());
  const svgPath = path.join(TMP, 'topo.svg');
  await svg.saveAs(svgPath);
  const svgText = fs.readFileSync(svgPath, 'utf8');
  check('the exported SVG is standalone with embedded styles', /<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svgText) && /<\/svg>\s*$/.test(svgText) && /<style>/.test(svgText) && /style="[^"]*fill:/.test(svgText) && !/var\(--/.test(svgText) && !/https?:\/\/(?!www\.w3\.org)/.test(svgText), JSON.stringify({ xmlns: /xmlns=/.test(svgText), style: /<style>/.test(svgText), fill: /style="[^"]*fill:/.test(svgText), vars: (svgText.match(/var\(--[^)]*\)/g) || []).slice(0, 5), ext: svgText.match(/https?:\/\/[^" ]*/g) }));
  const parsed = await page.evaluate((t) => { const d = new DOMParser().parseFromString(t.replace(/^<\?xml[^>]*>/, ''), 'image/svg+xml'); return { err: d.querySelector('parsererror') ? 'parse error' : '', nodes: d.querySelectorAll('.node').length }; }, svgText);
  check('the exported SVG parses and contains the topology nodes', !parsed.err && parsed.nodes > 3, JSON.stringify(parsed));

  // ---------- incident drills ----------
  await page.click('[data-side=labs]');
  if (await page.locator('#labs [data-back]').count()) await page.click('#labs [data-back]');
  await page.waitForSelector('[data-drills-open]');
  await page.click('[data-drills-open]');
  await page.waitForSelector('#drillList');
  check('the drills list shows all 12 drills', (await page.locator('#drillList [data-drill]').count()) === 12, await page.locator('#drillList [data-drill]').count());
  const ids = await page.locator('#drillList [data-drill]').evaluateAll((ns) => ns.map((n) => n.dataset.drill));
  check('drills cover AWS, Azure, GCP and OCI', ['aws', 'azure', 'gcp', 'oci'].every((c) => ids.filter((i) => i.startsWith(c + '-drill')).length === 3), ids.join(','));
  check('drills show severity badges', (await page.locator('#drillList .sev').count()) === 12);
  for (const [c, label] of [['azure', 'Azure'], ['gcp', 'GCP'], ['oci', 'OCI'], ['aws', 'AWS']]) {
    await page.click(`.drillFilter [data-filter=${c}]`);
    const got = await page.locator('#drillList [data-drill]').evaluateAll((ns) => ns.map((n) => n.dataset.drill));
    check(`filter ${label} shows its 3 drills`, got.length === 3 && got.every((i) => i.startsWith(c + '-drill')), got.join(','));
  }
  await page.click('.drillFilter [data-filter=all]');

  await page.click('[data-drill=gcp-drill3]');
  await page.waitForSelector('#incidentTicket');
  await page.waitForTimeout(800);
  check('loading a drill switches to its cloud', (await page.evaluate(() => document.body.dataset.cloud)) === 'gcp');
  check('the incident ticket shows severity, symptoms and clues', /SEV-1/.test(await page.locator('#incidentTicket .ticketHead').textContent()) && (await page.locator('#incidentTicket li').count()) >= 2 && (await page.locator('#incidentTicket [data-clue]').count()) >= 2);
  await page.waitForFunction(() => /allUsers/.test(document.querySelector('#code').value), null, { timeout: 8000 }).catch(() => {});
  check('the broken Terraform is loaded into the editor', /allUsers/.test(await page.inputValue('#code')) && /GCP drill3/i.test(await page.locator('#conProject').textContent()), await page.locator('#conProject').textContent());
  for (let i = 1; i <= 3; i++) { await page.click('#incidentTicket [data-hint-next]'); await page.waitForTimeout(150); }
  check('drill hints 1 to 3 are shown', (await page.locator('#incidentTicket .hintItem').count()) === 3);
  await page.click('#incidentTicket [data-diff]');
  await page.locator('#assistDialog[open]').waitFor();
  check('Diff vs. Fix shows the differences to the fix', (await page.locator('#assistDialog .diffRow.del').count()) >= 1 && (await page.locator('#assistDialog .diffRow.add').count()) >= 1 && /Diff vs\. Solution/.test(await page.locator('#assistDialog h2').textContent()));
  await page.keyboard.press('Escape');
  await page.click('#incidentTicket [data-verify]');
  await page.waitForSelector('#drillResults');
  check('Verify Fix reports the broken drill as not fixed', /Not fixed yet/.test(await page.locator('#drillResults').textContent()), await page.locator('#drillResults').textContent());

  // fix it by applying the solution, then verify
  await page.click('#diffBtn');
  await page.locator('#assistDialog[open]').waitFor();
  await page.click('#assistDialog [data-apply]');
  await page.waitForTimeout(600);
  await page.click('#incidentTicket [data-verify]');
  await page.waitForFunction(() => /Incident resolved/.test(document.querySelector('#drillResults')?.textContent || ''));
  check('Verify Fix passes once the fix is in place', /Incident resolved/.test(await page.locator('#drillResults').textContent()));
  check('the ticket marks the drill as fixed', /Fixed/.test(await page.locator('#incidentTicket .ticketHead').textContent()));
  await page.reload();
  await page.waitForSelector('[data-drills-open]');
  check('drill completion is kept after a reload', /1\/12 fixed/.test(await page.locator('[data-drills-open]').textContent()), await page.locator('[data-drills-open]').textContent());
  const prog = await fetch(BASE + '/api/workspace', { headers: { 'x-workspace': 'learner' } }).then((r) => r.json());
  check('drill completion is stored in workspace progress', prog.progress['gcp-drill3.done'] === true, JSON.stringify(prog.progress));

  // editor hints button works for a drill too
  await view('terraform');
  check('the editor Hints button is available in a drill', await page.locator('#hintsBtn').isVisible());

  await page.click('[data-drills-open]').catch(() => {});
  for (const w of [1024, 1280, 1920]) await headerFits(w);
} catch (e) { check('ui ran to the end', false, e.stack); }

check('no console or page errors', !problems.length, problems.join('\n'));
check('no requests to other sites', !outside.length, outside.join('\n'));
await browser.close();
server.kill('SIGKILL');
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed (${problems.length} console errors, ${outside.length} requests to other sites)`);
process.exit(failed ? 1 : 0);
