import { Canvas, esc, icon } from './canvas.js';
import { CLOUDS, cloudOf, labName } from './clouds.js';
import { certPage } from './cert.js';
import { iamPage } from './iam.js';
import { progressPage } from './progress.js';
import { coursesPage } from './courses.js';
import { updatesWindow } from './updates.js';
import { adminWindow } from './admin.js';
import { rosettaWindow } from './rosetta.js';
import { assistTools } from './assist.js';
import { drillsUi } from './drills.js';
import { customLabsUi } from './custom-labs.js';
import { parseCidr, overlaps, contains, splitCidr, intToIp, nextFree } from './cidr.js';

const $ = (id) => document.getElementById(id), store = localStorage;
const S = { ws: store.cptWorkspace || '', project: store.cptProject || 'sandbox', view: 'build', topo: null, health: null, info: null, labs: [], lab: null, files: [], file: 'main.tf', override: '', drawer: null, results: {}, busy: 0 };
const app = $('app');
/** The page shows one cloud at a time. cloud() holds its words and functions. own is missing for AWS, which is built in here. */
const cloud = () => CLOUDS[S.info?.cloud || 'aws'], own = () => cloud().own;
const sandbox = () => cloud().prefix + 'sandbox', servers = () => cloud().servers(S.topo);

// ---------- server ----------
async function api(path, { method = 'GET', body, ws = S.ws || 'main' } = {}) {
  const r = await fetch('/api' + path, { method, headers: { 'x-workspace': ws, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  // Someone set a PIN in another browser, or the server restarted.
  if (r.status === 423 && ws === S.ws) unlockDialog(ws, boot);
  if (!r.ok) throw new Error(data.error || `The server answered ${r.status}.`);
  return data;
}
let toastTimer;
function toast(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000); }
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message); } };

// ---------- console ----------
const out = $('out');
function ansi(text) {
  const frag = document.createDocumentFragment(); let cls = ansi.cls || [];
  for (const [i, part] of text.split(/\x1b\[([\d;]*)m/).entries()) {
    if (i % 2) { for (const c of (part || '0').split(';')) { if (c === '0' || c === '') cls = []; else if (/^(1|4|3[1-6]|90)$/.test(c)) cls = [...cls, 'a' + c]; else if (c === '39') cls = cls.filter((x) => !/^a[39]\d$/.test(x)); } continue; }
    if (!part) continue;
    const s = document.createElement('span'); if (cls.length) s.className = cls.join(' '); s.textContent = part; frag.append(s);
  }
  ansi.cls = cls; return frag;
}
function write(text, cls) {
  const stick = out.scrollHeight - out.scrollTop - out.clientHeight < 60;
  if (cls) { const d = document.createElement('div'); d.className = cls; d.textContent = text; out.append(d); } else out.append(ansi(text));
  while (out.childNodes.length > 4000) out.firstChild.remove();
  if (stick) out.scrollTop = out.scrollHeight;
}
/** Sends a request whose answer is streamed text, ending in \x1e and a JSON result. */
async function streamCall(path, body, echo) {
  S.busy++; busyUi(); ansi.cls = [];
  if (echo) write('$ ' + echo, 'cmdline');
  out.scrollTop = out.scrollHeight;
  let result = { code: 1 };
  try {
    const r = await fetch('/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace': S.ws || 'main' }, body: JSON.stringify({ project: S.project, ...body }) });
    if (!r.body || !r.headers.get('content-type')?.startsWith('text/plain')) throw new Error((await r.json().catch(() => ({}))).error || 'The server did not answer.');
    const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let tail = null, held = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      if (tail !== null) { tail += value; continue; }
      const at = value.indexOf('\x1e'); let text = held + (at < 0 ? value : value.slice(0, at)); held = '';
      if (at >= 0) tail = value.slice(at + 1); else { const cutAt = /\x1b(\[[\d;]*)?$/.exec(text); if (cutAt) { held = cutAt[0]; text = text.slice(0, cutAt.index); } }
      if (text) write(text);
    }
    if (tail) result = JSON.parse(tail); else throw new Error('The connection closed before the command finished.');
  } catch (e) { write(e.message, 'err'); }
  S.busy--; busyUi();
  return result;
}
function busyUi() { $('stopBtn').hidden = !S.busy; for (const b of document.querySelectorAll('[data-tf]')) b.disabled = S.busy > 0; }
const history = []; let hi = 0;
async function run(line) {
  line = line.trim(); if (!line) return;
  if (line === 'clear') { out.replaceChildren(); return; }
  if (S.busy) return toast('Wait for the current command to finish, or press Stop.');
  history.push(line); hi = history.length;
  await saveFile();
  const as = $('runAs').value, r = await streamCall('/run', { line, as: as || undefined }, line + (as ? `   (as ${as.split(':')[1]})` : ''));
  write(r.code ? `Exit code ${r.code}` : 'Done', r.code ? 'err' : 'ok');
  if (/^(terraform|tflocal)\s+fmt/.test(line)) await loadFiles();
  await refresh();
  if (S.lab) await loadLabs();
  return r;
}
$('prompt').onsubmit = (e) => { e.preventDefault(); const c = $('cmd'); const v = c.value; c.value = ''; run(v); };
$('cmd').onkeydown = (e) => { if (e.key === 'ArrowUp' && hi > 0) { e.preventDefault(); $('cmd').value = history[--hi]; } if (e.key === 'ArrowDown') { hi = Math.min(history.length, hi + 1); $('cmd').value = history[hi] || ''; } };
$('clearBtn').onclick = () => out.replaceChildren();
$('stopBtn').onclick = guard(() => api('/stop', { method: 'POST', body: { project: S.project } }));
$('tallBtn').onclick = () => { const t = $('console').classList.toggle('tall'); $('tallBtn').textContent = t ? 'Shorter' : 'Taller'; };

// ---------- canvas ----------
const canvas = new Canvas($('canvas'), (id) => (id === 'internet' ? showNote('internet') : inspect(id)), (t, opts) => CLOUDS[t.cloud || 'aws'].layout(t, opts));
let lastDrawn = '';
function draw() {
  const { raw, ...t } = S.topo, key = JSON.stringify(t) + $('showDefault').checked;
  if (key !== lastDrawn) {
    lastDrawn = key;
    const before = canvas.known, m = canvas.render(S.topo, { showDefault: $('showDefault').checked });
    const born = before ? cloud().tops(S.topo).filter((v) => m.pos[v.id] && !before.has(v.id)).map((v) => v.id) : [];
    if (born.length && S.drawer?.kind !== 'trace') canvas.focus(['internet'], born);
    $('empty').hidden = !m.empty;
    $('empty').innerHTML = S.topo.demo && own() ? `<b>${cloud().name} is starting</b><p>Your ${cloud().account} appears here as soon as the simulator answers, usually within a minute.</p>` : `<b>Your ${cloud().yours} is empty</b><p>Start Lab 1 on the left, add a ${cloud().first} from "Add resources", or run terraform apply. Whatever you build appears here.</p>`;
  }
  const from = $('traceFrom').value || 'internet';
  $('traceFrom').innerHTML = '<option value="internet">Internet</option>' + servers().map((i) => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('');
  $('traceFrom').value = [...$('traceFrom').options].some((o) => o.value === from) ? from : 'internet';
  const as = $('runAs').value; $('runAs').innerHTML = '<option value="">Admin</option>' + S.topo.principals.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  setRunAs(S.topo.principals.some((p) => p.id === as) ? as : '');
  if (S.drawer?.kind === 'inspect') { if (S.topo.raw[S.drawer.id]) { if (!$('drawer').contains(document.activeElement)) inspect(S.drawer.id, false); } else closeDrawer(); }
}
const setRunAs = (id) => { $('runAs').value = id; $('runAsBox').classList.toggle('on', !!id); };
$('runAs').onchange = () => setRunAs($('runAs').value);
let refreshing = null;
async function refresh(quiet) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const [t, h] = await Promise.all([api('/topology'), api('/health')]);
      // The same sandbox can be open in two browser tabs, and the other one may have changed the cloud.
      if ((t.cloud || 'aws') !== S.info.cloud) { setTimeout(boot); return; }
      S.topo = t; S.health = h; draw(); envUi();
      if (S.view === 'logs' && !quiet) fillGroups(); if (S.view === 'terraform') loadState();
    } catch (e) { if (!quiet) toast(e.message); } finally { refreshing = null; }
  })();
  return refreshing;
}
setInterval(() => { if (!document.hidden && !S.busy && S.info) refresh(true); }, 8000);
$('refresh').onclick = () => refresh(); $('fit').onclick = () => canvas.fit(); $('showDefault').onchange = draw;

function envUi() {
  const e = S.health.engines, c = cloud(), cur = own() ? S.health.clouds[S.info.cloud] : e[S.info.engine];
  for (const b of $('clouds').children) b.setAttribute('aria-pressed', b.dataset.cloud === S.info.cloud);
  $('engine').hidden = !!own(); $('engineName').hidden = !own(); $('engineName').textContent = own() ? `${cur.label}${cur.version ? ' ' + cur.version : ''}` : '';
  $('engineBox').title = c.engine;
  $('engine').innerHTML = Object.entries(e).map(([k, v]) => `<option value="${k}">${esc(v.label)}${v.up ? '' : ' (offline)'}</option>`).join(''); $('engine').value = S.info.engine;
  $('engineDot').className = 'dot ' + (cur.up ? 'up' : 'down'); $('engineDot').title = cur.up ? `Running ${cur.version || ''}` : 'Not answering';
  $('wsButton').textContent = `${S.info.name} · ${c.short(S.info.account)}`; $('wsButton').title = own() ? `Your sandbox. ${c.account[0].toUpperCase()}${c.account.slice(1)} ${S.info.account}` : 'Your sandbox';
  const missing = Object.entries(S.health.tools).filter(([, v]) => !v).map(([k]) => ({ aws: 'the AWS CLI', az: 'the Azure CLI', gcloud: 'the gcloud CLI' })[k] || 'Terraform');
  $('version').textContent = `v${S.health.version}`;
  $('banner').hidden = cur.up && !missing.length;
  $('banner').textContent = !cur.up && own() ? `The ${c.name} simulator is not answering yet. Commands and labs work once it is up, usually within a minute.` : !cur.up ? `${cur.label} is not answering yet, so you are looking at a built-in demo network. You can still trace packets. Commands work once the simulator is up, usually within a minute.` : `The server cannot find ${missing.join(' or ')}.`;
}
$('engine').onchange = guard(async () => { await switchEngine($('engine').value); });
async function switchEngine(engine) { await saveFile(); S.info = await api('/workspace/engine', { method: 'POST', body: { engine } }); canvas.known = null; canvas.auto = true; closeDrawer(); S.results = {}; await Promise.all([refresh(), loadFiles(), loadLabs()]); }

// ---------- which cloud ----------
/** Everything outside the canvas that has to follow the cloud. */
function applyCloud() {
  document.body.dataset.cloud = S.info.cloud;
  for (const b of $('clouds').children) b.hidden = !S.info.clouds.includes(b.dataset.cloud);
  $('clouds').hidden = S.info.clouds.length < 2;
  for (const b of $('views').children) b.hidden = !!own() && ['iam', 'logs'].includes(b.dataset.view);
  if (own() && ['iam', 'logs'].includes(S.view)) setView('build');
  $('cliTab').textContent = cloud().cli; $('cmd').placeholder = cloud().tryCmd;
  $('runAsBox').hidden = $('defaultBox').hidden = !!own(); setRunAs('');
  $('traceTo').placeholder = cloud().tryUrl;
  drawPalette(); if (S.view === 'cli') drawCli(); if (S.view === 'cidr') calc(); cert.setCloud(S.info.cloud);
}
/** Returns false, and explains how to turn it on, when this server does not simulate that cloud. */
async function switchCloud(to) {
  if (to === S.info.cloud) { $('cloudOff').hidden = true; return true; }
  if (!S.info.clouds.includes(to)) { cloudOff(to); return false; }
  if (S.busy) throw new Error('Wait for the current command to finish, or press Stop.');
  await saveFile(); await refreshing;
  await api('/workspace/cloud', { method: 'POST', body: { cloud: to } });
  S.files = []; S.lab = null; S.results = {}; $('traceTo').value = ''; $('cmd').value = ''; await boot(); return true;
}
/** Cert Prep has exercises for every cloud, also for the ones this server does not simulate. */
function cloudOff(to) {
  const c = CLOUDS[to];
  $('cloudOff').innerHTML = `<b>${c.name} is not installed on this server.</b> Open Updates at the top of the page to add it. Your other work stays as it is. <span class="row"><button data-add>Open Updates</button><button data-cert>Practice for ${c.exams} now</button><button class="ghost" data-x>Close</button></span>`;
  $('cloudOff').hidden = false; $('cloudOff').querySelector('[data-add]').onclick = () => $('updatesButton').click();
  $('cloudOff').querySelector('[data-x]').onclick = () => { $('cloudOff').hidden = true; };
  $('cloudOff').querySelector('[data-cert]').onclick = () => { $('cloudOff').hidden = true; cert.setCloud(to); setView('cert'); };
}
for (const b of $('clouds').children) b.onclick = guard(() => S.info && switchCloud(b.dataset.cloud));

// ---------- drawer: inspector ----------
const drawer = $('drawer');
const NOTES = {
  internet: ['The internet', 'Everyone outside your account. Traffic from here only gets in through an internet gateway, and only if a route, the network ACL and a security group all allow it.'],
  vpc: ['VPC', 'Your private network in one region. Pick a range that does not overlap with other networks you may want to connect later.'],
  subnet: ['Subnet', 'A slice of the VPC in one Availability Zone. It is public only if its route table sends 0.0.0.0/0 to an internet gateway.'],
  igw: ['Internet gateway', 'The door between a VPC and the internet. One per VPC, and it costs nothing.'],
  nat: ['NAT gateway', 'Lets private servers start connections to the internet, while nobody outside can start one to them. Billed by the hour and by the gigabyte.'],
  rtb: ['Route table', 'Decides where packets go next. The most specific matching route wins.'],
  sg: ['Security group', 'A firewall around each network interface. It only has allow rules, and replies are allowed automatically.'],
  i: ['EC2 instance', 'A virtual server. The simulator does not boot it: it reads user_data to work out what the server would be running.'],
  tgw: ['Transit gateway', 'A central router that connects many VPCs. Each side still needs routes, and the ranges must not overlap.'],
  s3: ['S3 bucket', 'Stores files. Private by default.'], lambda: ['Lambda function', 'Runs your code when something calls it, with no server to manage. You pay per call.'],
  role: ['IAM role', 'Permissions that a person, server or service can borrow for a while. No password is stored.'], user: ['IAM user', 'A long-lived identity for one person or program. Prefer roles where you can.'], policy: ['IAM policy', 'A list of allowed or denied actions.'],
  vpce: ['VPC endpoint', 'A private way to an AWS service. Gateway endpoints (S3 and DynamoDB) are free and work through the route table. Interface endpoints put a private address in your subnet.'], pcx: ['VPC peering', 'A direct link between two VPCs. Both sides need routes, and the ranges must not overlap.'],
  db: ['RDS database', 'A managed relational database. AWS patches it and backs it up. You decide who can connect.'], ddb: ['DynamoDB table', 'A serverless key-value store. You reach it through an API on port 443, not through an address in your subnet.'],
  sqs: ['SQS queue', 'Holds messages until a worker has processed and deleted them.'], sns: ['SNS topic', 'Copies each message to every subscriber.'], acm: ['TLS certificate', 'Proves to browsers that a site is who it says it is. It must cover the exact name in the address bar.'], waf: ['Web ACL', 'Checks every web request before it reaches the load balancer. The first rule that matches decides.'],
  logs: ['Log group', 'Holds the logs of one application.'], alb: ['Application Load Balancer', 'Takes web requests and spreads them over healthy servers. Needs subnets in two Availability Zones.'], zone: ['Route 53 hosted zone', 'Holds the DNS records of one domain.'],
};
const kindOf = (id) => (id.includes(':') ? id.split(':')[0] : id.split('-')[0]);
function openDrawer(html, d) { S.drawer = d; drawer.innerHTML = html; drawer.hidden = false; drawer.querySelector('.close').onclick = closeDrawer; }
function closeDrawer() { if (S.drawer?.kind === 'trace') { canvas.clearTrace(); canvas.fit(); } S.drawer = null; drawer.hidden = true; canvas.select(null); }
const head = (title, sub) => `<div class="head"><div><h2>${esc(title)}</h2><span class="dim">${esc(sub)}</span></div><button class="close" aria-label="Close">×</button></div>`;
const facts = (o) => `<dl class="facts">${Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const showNote = (k) => openDrawer(head(...[NOTES[k][0], '']) + `<p>${esc(own()?.internet || NOTES[k][1])}</p>`, { kind: 'note' });
const ruleRow = (r) => [r.proto === '-1' ? 'All' : r.proto.toUpperCase(), r.proto === '-1' || r.from == null || r.from === -1 ? 'All' : r.from === r.to ? r.from : `${r.from}-${r.to}`];

function inspect(id, scroll = true) {
  const t = S.topo, raw = t.raw[id]; if (!raw) return;
  if (own()) return inspectOwn(id, raw, scroll);
  const k = kindOf(id), all = [...t.vpcs, ...t.subnets, ...t.igws, ...t.nats, ...t.rts, ...t.sgs, ...t.instances, ...t.tgws, ...t.buckets, ...t.roles, ...t.users, ...t.policies, ...t.lambdas, ...t.logGroups, ...t.albs, ...t.zones, ...t.endpoints, ...t.peerings, ...t.dbs, ...t.tables, ...t.queues, ...t.topics, ...t.certs, ...t.wafs], x = all.find((q) => q.id === id) || {};
  const nm = (i) => { const q = all.find((z) => z.id === i); return q?.name || i; };
  let body = '', buttons = [];
  if (k === 'vpc') body = facts({ ID: id, Range: x.cidr, Subnets: t.subnets.filter((s) => s.vpc === id).length });
  if (k === 'subnet') { const rt = t.rts.find((r) => r.subnets.includes(id)) || t.rts.find((r) => r.vpc === x.vpc && r.main); body = facts({ ID: id, Range: x.cidr, Zone: x.az, Type: x.public ? 'Public' : 'Private', 'Free IPs': raw.AvailableIpAddressCount, 'Route table': rt?.name || rt?.id }); }
  if (k === 'i') { body = facts({ ID: id, State: x.state, Type: x.type, 'Private IP': x.privateIp, 'Public IP': x.publicIp || 'none', 'Network card': x.eni, 'Security groups': x.sgs.map(nm).join(', ') }); buttons = [x.state === 'running' ? ['stop', 'Stop'] : ['start', 'Start'], x.publicIp ? ['open', 'Open in browser'] : null, ['from', 'Send from here']].filter(Boolean); }
  if (k === 'sg') body = facts({ ID: id, VPC: nm(x.vpc) }) + `<h3>Inbound rules</h3><table class="rules"><tr><th>Protocol</th><th>Port</th><th>Source</th><th></th></tr>${x.ingress.flatMap((r) => [...r.cidrs, ...r.sgs].map((src) => { const [p, n] = ruleRow(r); return `<tr><td>${p}</td><td>${n}</td><td>${esc(src.startsWith('sg-') ? nm(src) : src)}</td><td>${r.from === r.to || r.proto === 'icmp' ? `<button class="ghost danger" data-revoke='${esc(JSON.stringify({ sg: id, proto: r.proto, port: r.from, source: src }))}'>Remove</button>` : ''}</td></tr>`; })).join('') || '<tr><td colspan="4" class="dim">None, so nothing can get in.</td></tr>'}</table><div class="row"><button data-new="sgrule" data-p='{"sg":"${esc(id)}"}'>Add rule</button></div><h3>Outbound rules</h3><table class="rules">${x.egress.flatMap((r) => [...r.cidrs, ...r.sgs].map((c) => `<tr><td>${ruleRow(r)[0]}</td><td>${ruleRow(r)[1]}</td><td>${esc(c)}</td></tr>`)).join('') || '<tr><td class="dim">None, so it cannot start any connection.</td></tr>'}</table>`;
  if (k === 'rtb') body = facts({ ID: id, VPC: nm(x.vpc), Main: x.main ? 'Yes' : 'No', Subnets: x.subnets.map(nm).join(', ') || 'none' }) + `<h3>Routes</h3><table class="rules"><tr><th>Destination</th><th>Target</th></tr>${x.routes.map((r) => `<tr><td>${esc(r.dest)}</td><td class="${r.state === 'blackhole' ? 'bad' : ''}">${esc(r.target)}${r.state === 'blackhole' ? ' (blackhole)' : ''}</td></tr>`).join('')}</table><div class="row"><button data-new="route" data-p='{"rt":"${esc(id)}"}'>Add route</button></div>`;
  if (k === 's3') body = facts({ Versioning: x.versioning, 'Public access': x.blockPublic?.RestrictPublicBuckets ? 'Blocked' : x.policy ? 'Set by policy' : 'None (private)', Objects: x.objects.length }) + `<h3>Files</h3><table class="rules">${x.objects.slice(0, 30).map((o) => `<tr><td>${esc(o.key)}</td><td>${o.size} B</td></tr>`).join('') || '<tr><td class="dim">Empty</td></tr>'}</table><div class="row"><button data-new="upload" data-p='{"bucket":"${esc(id)}"}'>Upload a file</button></div>`;
  if (k === 'lambda') { body = facts({ Runtime: x.runtime, Handler: raw.Handler, Role: x.role?.split('/').pop(), Memory: raw.MemorySize + ' MB', Timeout: raw.Timeout + ' s' }); buttons = [['invoke', 'Invoke']]; }
  if (k === 'role') body = facts({ ARN: x.arn, Attached: x.attached.join(', ') || 'none', Inline: x.inline.join(', ') || 'none' });
  if (k === 'role' || k === 'user') { if (k === 'user') body = facts({ ARN: x.arn }); buttons = [['iam', 'Test permissions'], ['as', 'Run commands as this']]; }
  if (k === 'vpce') body = facts({ ID: id, Service: x.service, Type: x.type, 'Route tables': x.rts.map(nm).join(', '), Addresses: x.ips.map((i) => i.ip).join(', '), 'Security groups': x.sgs.map(nm).join(', '), 'Private DNS': x.type === 'Interface' ? (x.privateDns ? 'On' : 'Off') : '' });
  if (k === 'pcx') body = facts({ ID: id, State: x.state, Between: `${nm(x.a)} and ${nm(x.b)}`, Overlap: x.overlap });
  if (k === 'db') { body = facts({ Endpoint: x.host, Port: x.port, Engine: `${x.engine} ${x.version || ''}`, 'Multi-AZ': x.multiAz ? 'Yes' : 'No', 'Public access': x.publicAccess ? 'Yes' : 'No', Encrypted: x.encrypted ? 'Yes' : 'No', 'Replica of': x.replicaOf, Subnets: x.subnets.map(nm).join(', '), 'Security groups': x.sgs.map(nm).join(', ') }); buttons = [['opendb', 'Connect from the internet']]; }
  if (k === 'ddb') body = facts({ Status: x.status, Items: x.items, Keys: x.keys.join(', '), Billing: x.billing === 'PAY_PER_REQUEST' ? 'On demand' : 'Provisioned' });
  if (k === 'sqs') { body = facts({ Waiting: x.waiting, 'In flight': x.inFlight, 'Visibility timeout': x.visibility + ' s', 'Dead-letter queue': x.dlq?.split(':').pop(), 'After this many tries': x.maxReceive, 'Read by': t.mappings.filter((m) => m.source === x.arn).map((m) => m.fn.split(':').pop()).join(', ') }); buttons = [['message', 'Send a message'], ['peek', 'Look at messages']]; }
  if (k === 'sns') { body = facts({ ARN: x.arn }) + `<h3>Subscribers</h3><table class="rules">${x.subs.map((s) => `<tr><td>${esc(s.protocol)}</td><td>${esc(s.endpoint.split(':').pop())}</td></tr>`).join('') || '<tr><td class="dim">None, so messages go nowhere.</td></tr>'}</table>`; buttons = [['publish', 'Publish a message']]; }
  if (k === 'acm') body = facts({ Names: x.names.join(', '), Status: x.status, Issuer: x.issuer, 'Valid until': x.to ? new Date(x.to).toLocaleDateString() : '', 'Used by': t.albs.filter((a) => a.listeners.some((l) => l.certs.includes(x.arn))).map((a) => a.name).join(', ') || 'nothing' });
  if (k === 'waf') body = facts({ 'If no rule matches': x.defaultAction, Protects: x.albs.map(nm).join(', ') || 'nothing' }) + `<h3>Rules</h3><table class="rules">${x.rules.map((r) => `<tr><td>${esc(r.name)}</td><td class="${r.action === 'block' ? 'bad' : ''}">${esc(r.action)}</td></tr>`).join('') || '<tr><td class="dim">None</td></tr>'}</table>`;
  if (k === 'igw') body = facts({ ID: id, VPC: nm(x.vpc) || 'not attached' });
  if (k === 'nat') body = facts({ ID: id, Subnet: nm(x.subnet), 'Public IP': x.ip });
  if (k === 'tgw') body = facts({ ID: id, VPCs: x.attachments.map((a) => nm(a.vpc)).join(', ') });
  if (k === 'logs') { body = facts({ Retention: x.retention ? x.retention + ' days' : 'Never expires', Size: x.bytes + ' B' }); buttons = [['logs', 'View logs']]; }
  if (k === 'alb') { buttons = [['openalb', 'Open in browser'], ...(x.listeners.some((l) => l.port === 443) ? [] : [['addhttps', 'Add HTTPS']])]; body = facts({ DNS: x.dns, Scheme: x.scheme, 'Security groups': x.sgs.map(nm).join(', '), Listeners: x.listeners.map((l) => `${l.protocol}:${l.port}`).join(', ') || 'none' }) + t.tgs.filter((g) => g.alb === id).map((g) => `<h3>Target group ${esc(g.name)}, check ${esc(g.hc.protocol)} ${esc(g.hc.path)}</h3><table class="rules">${g.targets.map((q) => `<tr><td>${esc(nm(q.id))}:${q.port}</td><td class="${{ healthy: 'good', unhealthy: 'bad' }[q.health] || 'warn'}">${esc(q.health)}<br><span class="dim">${esc(q.reason)}</span></td></tr>`).join('') || '<tr><td class="dim">No targets</td></tr>'}</table>`).join(''); }
  if (k === 'zone') body = facts({ Domain: x.name, Type: x.private ? 'Private' : 'Public' }) + `<h3>Records</h3><table class="rules">${x.records.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.type)}</td><td>${esc(r.alias || r.values.join(', '))}</td></tr>`).join('')}</table>`;
  const canDelete = !['role', 'user', 'policy', 'zone'].includes(k) && !t.demo;
  openDrawer(head(x.name || id, NOTES[k]?.[0] || '') + `<p class="dim">${esc(NOTES[k]?.[1] || '')}</p>${body}<div class="row">${buttons.map(([v, l]) => `<button data-verb="${v}">${l}</button>`).join('')}${canDelete ? `<button class="danger ghost" data-verb="delete">${k === 'i' ? 'Terminate' : 'Delete'}</button>` : ''}</div><details><summary>JSON from the AWS API</summary><pre class="json">${esc(JSON.stringify(raw, null, 2))}</pre></details>`, { kind: 'inspect', id });
  canvas.select(id); if (scroll) drawer.scrollTop = 0;
  for (const b of drawer.querySelectorAll('[data-new]')) b.onclick = () => createForm(b.dataset.new, JSON.parse(b.dataset.p));
  for (const b of drawer.querySelectorAll('[data-revoke]')) b.onclick = () => create('sgrule', { ...JSON.parse(b.dataset.revoke), remove: true });
  for (const b of drawer.querySelectorAll('[data-verb]')) b.onclick = guard(async () => {
    const v = b.dataset.verb;
    if (v === 'open' || v === 'openalb') return send({ to: `http://${v === 'open' ? x.publicIp : x.dns}/` });
    if (v === 'opendb') return send({ to: `${x.host}:${x.port}`, from: 'internet' });
    if (v === 'addhttps') return createForm('https', { alb: id });
    if (v === 'iam') return openIam({ principal: id });
    if (v === 'as') { setRunAs(id); $('cmd').focus(); return; }
    if (v === 'message' || v === 'peek' || v === 'publish') { $('cmd').value = v === 'message' ? `aws sqs send-message --queue-url ${x.url} --message-body 'hello'` : v === 'peek' ? `aws sqs receive-message --queue-url ${x.url} --max-number-of-messages 10 --visibility-timeout 0` : `aws sns publish --topic-arn ${x.arn} --message 'hello'`; $('cmd').focus(); return; }
    if (v === 'from') { $('traceFrom').value = id; $('traceTo').focus(); return; }
    if (v === 'logs') { S.group = x.name; return setView('logs'); }
    if (v === 'invoke') return run(`aws lambda invoke --function-name ${x.name} out.json`);
    if (v === 'delete' && !(await confirmBox(`Delete ${x.name || id}?`, 'If Terraform created it, use terraform destroy instead so your state stays correct.', 'Delete'))) return;
    if (S.busy) return toast('Wait for the current command to finish.');
    await streamCall('/act', { id, verb: v }); await refresh();
  });
}

function inspectOwn(id, raw, scroll) {
  const t = S.topo, x = Object.values(t).filter(Array.isArray).flat().find((q) => q?.id === id); if (!x) return;
  const [kind, note] = own().kinds[x.kind] || [x.kind, ''], { body, buttons, keep } = own().details(t, x, facts);
  openDrawer(head(x.name, kind) + `<p class="dim">${esc(note)}</p>${body}<div class="row">${buttons.map(([, l], i) => `<button data-b="${i}">${esc(l)}</button>`).join('')}${keep ? '' : '<button class="danger ghost" data-del>Delete</button>'}</div><details><summary>JSON from the ${own().api} API</summary><pre class="json">${esc(JSON.stringify(raw, null, 2))}</pre></details>`, { kind: 'inspect', id });
  canvas.select(id); if (scroll) drawer.scrollTop = 0;
  const act = async (verb) => { if (S.busy) return toast('Wait for the current command to finish.'); await streamCall('/act', { id, verb }); await refresh(); };
  for (const b of drawer.querySelectorAll('[data-b]')) b.onclick = guard(async () => {
    const [verb, , value] = buttons[b.dataset.b];
    if (verb === 'open') return send({ to: value, from: 'internet' });
    if (verb === 'from') { $('traceFrom').value = id; $('traceTo').focus(); return; }
    if (verb === 'new') return createForm(...value);
    if (verb === 'cmd') { $('cmd').value = value; $('cmd').focus(); return; }
    return act(verb);
  });
  const del = drawer.querySelector('[data-del]'); if (del) del.onclick = guard(async () => { if (await confirmBox(`Delete ${x.name}?`, (own().warn[x.kind] ? own().warn[x.kind] + ' ' : '') + 'If Terraform created it, use terraform destroy instead so your state stays correct.', 'Delete')) await act('delete'); });
}

// ---------- packet trace ----------
const PROTO = $('traceProto'), PORT = $('tracePort');
PROTO.onchange = () => { PORT.hidden = !['tcp', 'udp'].includes(PROTO.value); };
$('traceBar').onsubmit = (e) => { e.preventDefault(); send({}); };
const send = guard(async ({ to, from, at }) => {
  if (from && from !== 'internet' && ![...$('traceFrom').options].some((o) => o.value === from)) throw new Error('That server does not exist yet. Apply the project first.');
  if (to) { $('traceTo').value = to; PROTO.value = 'web'; PROTO.onchange(); if (from) $('traceFrom').value = from; }
  const target = $('traceTo').value.trim(); if (!target) { $('traceTo').focus(); return toast('Enter a web address or an IP address first.'); }
  if (!['build', 'terraform'].includes(S.view)) setView('build');
  const web = PROTO.value === 'web';
  const r = await api('/trace', { method: 'POST', body: { from: $('traceFrom').value, to: target, protocol: web ? 'tcp' : PROTO.value, port: web ? undefined : Number(PORT.value), project: S.project, at } });
  await refresh(true);
  const tls = r.tls, https = /^https:/i.test(target), certErr = /^ERR_CERT/.test(r.code), landed = r.target ? `${r.target.https ? 'https' : 'http'}://${r.target.host}${r.target.path}` : target;
  const lock = certErr ? '<span class="lock bad" title="The certificate is not valid for this visit">Not secure</span>' : tls?.ok ? `<span class="lock good" title="${esc(`Valid certificate for ${tls.name}, issued by ${tls.issuer}`)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7h8v7H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span class="sr">Secure</span></span>` : r.page && !https ? '<span class="lock">Not secure</span>' : '';
  const err = certErr ? `<div class="fail cert"><b>Your connection is not private</b>Attackers might be trying to steal your information from ${esc(r.target?.host || target)}.<br><br><code>NET::${esc(r.code)}</code></div>` : r.message ? `<div class="fail"><b>This site can't be reached</b>${esc(r.message)}<br><br><code>${esc(r.code)}</code></div>` : null;
  const browser = web ? `<div class="browser"><div class="url">${lock}<span>${esc(/^https?:/i.test(target) ? landed : target)}</span></div>${err || (r.page ? '<iframe sandbox="" title="Page"></iframe>' : `<div class="fail"><b>${esc(r.code)}</b></div>`)}</div>` : '';
  openDrawer(head('Packet trace', r.page?.servedBy ? `Answered by ${r.page.servedBy}` : '') + `<div class="verdict ${r.ok ? 'ok' : 'no'}"><span>${esc(r.code)}</span><span>${r.ok ? 'Delivered' : 'Failed'}</span></div>${browser}<ol class="hops">${r.hops.map((h) => `<li class="${h.ok ? '' : 'no'}" hidden><b>${esc(h.title)}</b><span>${esc(h.detail)}</span>${h.note ? `<br><span>${esc(h.note)}</span>` : ''}${h.iam ? '<br><button data-iam>See the policy statement</button>' : ''}${h.fix ? `<details class="fix"><summary>Show a fix</summary><code>${esc(h.fix)}</code><button data-fix>Put it in the console</button></details>` : ''}</li>`).join('')}</ol><div class="row"><button data-again>Send again</button>${tls?.ok && tls.to && !at ? '<button data-later class="ghost" title="Pretend it is the day after the certificate expires">Visit after it expires</button>' : ''}${r.flows.length ? '<button data-flow class="ghost">Flow logs</button>' : ''}</div>`, { kind: 'trace' });
  canvas.select(null);
  const page = drawer.querySelector('iframe'); if (page) page.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{font:15px system-ui,sans-serif;margin:14px}h1{font-size:21px}</style>${r.page.html}`;
  drawer.querySelector('[data-again]').onclick = () => send({});
  const lt = drawer.querySelector('[data-later]'); if (lt) lt.onclick = () => send({ at: new Date(new Date(tls.to).getTime() + 864e5).toISOString() });
  const im = drawer.querySelector('[data-iam]'); if (im) im.onclick = () => openIam(r.hops.find((h) => h.iam).iam);
  const fl = drawer.querySelector('[data-flow]'); if (fl) fl.onclick = () => { S.group = '/packet-tracer/vpc-flow-logs'; setView('logs'); };
  const fx = drawer.querySelector('[data-fix]'); if (fx) fx.onclick = () => { $('cmd').value = r.hops.at(-1).fix; $('cmd').focus(); };
  const ids = r.hops.map((h) => h.id), all = own() ? [] : [...S.topo.subnets, ...S.topo.instances, ...S.topo.albs, ...S.topo.igws, ...S.topo.dbs, ...S.topo.endpoints];
  if (own()) canvas.focus(ids, own().around(S.topo, ids));
  else canvas.focus(ids, [...new Set(all.filter((x) => ids.includes(x.id)).map((x) => x.vpc))]);
  const li = drawer.querySelectorAll('.hops li');
  await canvas.animate(r.hops, (i) => { if (li[i]) li[i].hidden = false; });
  for (const x of li) x.hidden = false;
});

// ---------- palette ----------
const AZ = ['us-east-1a', 'us-east-1b', 'us-east-1c'];
const opt = { vpc: () => S.topo.vpcs.map((v) => [v.id, `${v.name || v.id} (${v.cidr})`]), subnet: (f) => S.topo.subnets.filter(f || (() => true)).map((s) => [s.id, `${s.name || s.id} (${s.cidr}, ${s.public ? 'public' : 'private'}, ${s.az})`]), sg: () => S.topo.sgs.map((g) => [g.id, `${g.name} (${vpcName(g.vpc)})`]), inst: () => S.topo.instances.map((i) => [i.id, i.name]) };
const vpcName = (id) => S.topo.vpcs.find((v) => v.id === id)?.name || id;
const FORMS = {
  vpc: { title: 'VPC', g: 'Network', f: [['name', 'Name', 'text', 'my-vpc'], ['cidr', 'Range', 'text', '10.0.0.0/16'], ['internet', 'Add an internet gateway', 'check', true]] },
  subnet: { title: 'Subnet', g: 'Network', f: [['vpc', 'VPC', 'select', opt.vpc], ['name', 'Name', 'text', 'public-a'], ['cidr', 'Range (empty picks the next free /24)', 'text', ''], ['az', 'Availability Zone', 'select', () => AZ.map((a) => [a, a])], ['public', 'Make it public: add a route to the internet gateway', 'check', true]] },
  igw: { title: 'Internet gateway', g: 'Network', f: [['vpc', 'VPC', 'select', opt.vpc], ['name', 'Name', 'text', 'my-igw']] },
  nat: { title: 'NAT gateway', g: 'Network', f: [['name', 'Name', 'text', 'my-nat'], ['subnet', 'Public subnet it lives in', 'select', () => opt.subnet((s) => s.public)], ['private', 'Private subnet that should use it', 'select', () => [['', 'None yet'], ...opt.subnet((s) => !s.public)]]] },
  route: { title: 'Route', g: 'Network', f: [['rt', 'Route table', 'select', () => S.topo.rts.map((r) => [r.id, `${r.name || (r.main ? 'main' : r.id)} (${vpcName(r.vpc)})`])], ['cidr', 'Destination', 'text', '0.0.0.0/0'], ['target', 'Target', 'select', () => [...S.topo.igws, ...S.topo.nats, ...S.topo.tgws, ...S.topo.peerings].map((x) => [x.id, x.name ? `${x.name} (${x.id})` : x.id])]] },
  tgw: { title: 'Transit gateway', g: 'Network', f: [['name', 'Name', 'text', 'my-tgw'], ['vpcs', 'VPCs to connect (pick two or more)', 'multi', opt.vpc], ['routes', 'Add routes in both directions', 'check', true]] },
  peering: { title: 'VPC peering', g: 'Network', f: [['name', 'Name', 'text', 'a-to-b'], ['vpcs', 'The two VPCs', 'multi', opt.vpc], ['routes', 'Add routes in both directions', 'check', true]] },
  endpoint: { title: 'VPC endpoint', g: 'Network', f: [['vpc', 'VPC', 'select', opt.vpc], ['svc', 'Service', 'select', () => [['s3', 'S3 (gateway, free)'], ['dynamodb', 'DynamoDB (gateway, free)'], ['sqs', 'SQS (interface)'], ['sns', 'SNS (interface)'], ['secretsmanager', 'Secrets Manager (interface)'], ['kms', 'KMS (interface)'], ['logs', 'CloudWatch Logs (interface)']]], ['subnet', 'Subnet (interface endpoints only)', 'select', () => opt.subnet()], ['sg', 'Security group that allows 443 (interface endpoints only)', 'select', opt.sg]] },
  sg: { title: 'Security group', g: 'Security', f: [['vpc', 'VPC', 'select', opt.vpc], ['name', 'Name', 'text', 'web-sg'], ['port', 'Open this TCP port (empty for none)', 'text', '80'], ['cidr', 'From', 'text', '0.0.0.0/0']] },
  sgrule: { title: 'Security group rule', g: 'Security', f: [['sg', 'Security group', 'select', opt.sg], ['proto', 'Protocol', 'select', () => [['tcp', 'TCP'], ['udp', 'UDP'], ['icmp', 'Ping (ICMP)']]], ['port', 'Port', 'text', '443'], ['source', 'From (a range, or a security group ID)', 'text', '0.0.0.0/0']] },
  https: { title: 'HTTPS certificate', g: 'Security', needs: 'alb', f: [['alb', 'Load balancer', 'select', () => S.topo.albs.map((a) => [a.id, a.name])], ['host', 'Name visitors use', 'text', 'www.shop.example']] },
  waf: { title: 'Web firewall (WAF)', g: 'Security', needs: 'waf', f: [['name', 'Name', 'text', 'web-acl'], ['alb', 'Load balancer to protect', 'select', () => S.topo.albs.map((a) => [a.id, a.name])], ['rule', 'First rule', 'select', () => [['sqli', 'Block SQL injection in the query string'], ['path', 'Block paths that start with /admin']]]] },
  ec2: { title: 'EC2 instance', g: 'Compute', f: [['name', 'Name', 'text', 'web-1'], ['subnet', 'Subnet', 'select', () => opt.subnet()], ['sg', 'Security group for its network card', 'select', opt.sg], ['publicIp', 'Give it a public IP', 'check', true], ['web', 'Install a web server at startup (user_data)', 'check', true]] },
  lambda: { title: 'Lambda function', g: 'Compute', f: [['name', 'Name', 'text', 'hello']] },
  alb: { title: 'Load balancer', g: 'Compute', needs: 'alb', f: [['name', 'Name', 'text', 'web-alb'], ['subnets', 'Subnets in two zones', 'multi', () => opt.subnet()], ['sg', 'Security group', 'select', opt.sg], ['targets', 'Servers behind it', 'multi', opt.inst]] },
  sqs: { title: 'SQS queue', g: 'Messaging', f: [['name', 'Name', 'text', 'orders'], ['dlq', 'Add a dead-letter queue', 'check', true], ['fn', 'Lambda function that reads it', 'select', () => [['', 'None yet'], ...S.topo.lambdas.map((f) => [f.id, f.name])]]] },
  sns: { title: 'SNS topic', g: 'Messaging', f: [['name', 'Name', 'text', 'order-events'], ['queues', 'Queues that get a copy', 'multi', () => S.topo.queues.map((q) => [q.id, q.name])]] },
  rds: { title: 'RDS database', g: 'Databases', needs: 'rds', f: [['name', 'Name', 'text', 'shop-db'], ['engine', 'Engine', 'select', () => [['postgres', 'PostgreSQL (port 5432)'], ['mysql', 'MySQL (port 3306)']]], ['subnets', 'Subnets in two zones', 'multi', () => opt.subnet()], ['sg', 'Security group', 'select', opt.sg], ['multiAz', 'Multi-AZ: keep a standby in another zone', 'check', false]] },
  ddb: { title: 'DynamoDB table', g: 'Databases', f: [['name', 'Name', 'text', 'sessions'], ['key', 'Partition key (text)', 'text', 'id']] },
  s3: { title: 'S3 bucket', g: 'Storage and DNS', f: [['name', 'Name (must be unique)', 'text', () => `my-bucket-${S.info.account}`], ['versioning', 'Keep old versions of files', 'check', true]] },
  upload: { title: 'Upload to S3', g: 'Storage and DNS', f: [['bucket', 'Bucket', 'select', () => S.topo.buckets.map((b) => [b.id, b.name])], ['file', 'File name', 'text', 'notes.txt'], ['text', 'Contents', 'area', 'My first file in S3.']] },
  dns: { title: 'DNS record', g: 'Storage and DNS', f: [['host', 'Name', 'text', 'www.shop.example'], ['target', 'Points to', 'select', () => [...S.topo.albs.map((a) => [a.id, a.name]), ...S.topo.instances.filter((i) => i.publicIp).map((i) => [i.id, `${i.name} (${i.publicIp})`])]]] },
};
const FORMS_OF = Object.fromEntries(Object.entries(CLOUDS).map(([k, c]) => [k, c.own ? c.own.forms(() => S.topo) : FORMS])), forms = () => FORMS_OF[S.info?.cloud || 'aws'];
const ICON = { sgrule: 'sg', peering: 'pcx', endpoint: 'vpce', https: 'acm' };
function drawPalette() {
  const groups = Map.groupBy(Object.entries(forms()), ([, f]) => f.g);
  $('palette').innerHTML = '<p class="dim" style="margin-top:0">Click one, or drag it onto ' + cloud().drop + '. The console shows the ' + cloud().cli + ' commands it runs.</p>' + [...groups].map(([g, list]) => `<h3>${g}</h3><div class="pal">${list.map(([k, f]) => `<button draggable="true" data-new="${k}"><svg viewBox="0 0 24 24">${icon(own() ? own().icon(k) : ICON[k] || k, 0, 0, 24)}</svg>${f.title}</button>`).join('')}</div>`).join('');
  for (const b of $('palette').querySelectorAll('[data-new]')) { b.onclick = () => createForm(b.dataset.new, {}); b.ondragstart = (e) => { e.dataTransfer.setData('text/x-cpt', b.dataset.new); e.dataTransfer.effectAllowed = 'copy'; }; }
}
const pane = $('canvasPane');
pane.ondragover = (e) => { if (e.dataTransfer.types.includes('text/x-cpt')) e.preventDefault(); };
pane.ondrop = (e) => {
  const type = e.dataTransfer.getData('text/x-cpt'); if (!forms()[type]) return; e.preventDefault();
  const ids = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.('.node')?.dataset.id).filter(Boolean), subnet = ids.find((i) => i.startsWith('subnet-')), p = {};
  if (own()) return createForm(type, own().drop(S.topo, ids, type));
  if (subnet) p.subnet = subnet;
  p.vpc = ids.find((i) => i.startsWith('vpc-')) || S.topo.subnets.find((s) => s.id === subnet)?.vpc; p.sg = ids.find((i) => i.startsWith('sg-')); p.rt = ids.find((i) => i.startsWith('rtb-'));
  createForm(type, p);
};
const dlg = $('dialog');
function createForm(type, preset) {
  const f = forms()[type]; if (!S.topo) return;
  if (f.needs && !S.health.engines[S.info.engine][f.needs]) return offerMoto(`${{ alb: 'Load balancers', rds: 'RDS databases', waf: 'Web firewalls' }[f.needs]} are not part of the free LocalStack.`);
  if (!own()) {
    preset.vpc ||= S.topo.vpcs.find((v) => !v.isDefault)?.id;
    preset.sg ||= S.topo.sgs.find((g) => g.name !== 'default' && (!preset.subnet || g.vpc === S.topo.subnets.find((s) => s.id === preset.subnet)?.vpc))?.id;
    preset.subnet ||= S.topo.subnets.find((s) => s.vpc === preset.vpc)?.id;
  }
  const fields = f.f.map(([k, label, kind, def]) => {
    const v = preset[k] ?? (typeof def === 'function' && kind === 'text' ? def() : def);
    if (kind === 'check') return `<label class="field check"><input type="checkbox" name="${k}" ${v ? 'checked' : ''}><span>${label}</span></label>`;
    if (kind === 'area') return `<label class="field"><span>${label}</span><textarea name="${k}">${esc(v)}</textarea></label>`;
    if (kind === 'select' || kind === 'multi') { const list = def(); return `<label class="field"><span>${label}</span><select name="${k}" ${kind === 'multi' ? 'multiple' : ''}>${list.map(([a, b]) => `<option value="${esc(a)}" ${preset[k] === a ? 'selected' : ''}>${esc(b)}</option>`).join('') || '<option value="">Nothing to choose yet</option>'}</select></label>`; }
    return `<label class="field"><span>${label}</span><input type="text" name="${k}" value="${esc(v)}" autocomplete="off" spellcheck="false"></label>`;
  }).join('');
  dlg.innerHTML = `<form method="dialog"><h2>Add ${f.title}</h2>${fields}<p id="formNote" class="warn"></p><div class="actions"><button type="button" class="ghost" data-x>Cancel</button><button class="primary">Create</button></div></form>`;
  const form = dlg.querySelector('form');
  const values = () => Object.fromEntries(f.f.map(([k, , kind]) => { const el = form.elements[k]; return [k, kind === 'check' ? el.checked : kind === 'multi' ? [...el.selectedOptions].map((o) => o.value) : el.value.trim?.() ?? el.value]; }));
  const note = () => { const v = values(), n = dlg.querySelector('#formNote'); n.textContent = ''; if (own()) return own().note(type, v, n, form, S.topo); if (type === 'vpc') { const hit = S.topo.vpcs.find((q) => overlaps(q.cidr, v.cidr)); if (hit) n.textContent = `This overlaps with ${hit.name || hit.id} (${hit.cidr}). AWS allows it, but you could never connect the two with peering or a transit gateway.`; } if (type === 'subnet' && !v.cidr) { const q = S.topo.vpcs.find((z) => z.id === v.vpc); if (q) { const free = nextFree(q.cidr, S.topo.subnets.filter((s) => s.vpc === q.id).map((s) => s.cidr), Math.max(24, parseCidr(q.cidr).prefix)); n.textContent = free ? `Next free range: ${free}` : 'This VPC has no free /24 left.'; } } };
  form.oninput = note; note();
  dlg.querySelector('[data-x]').onclick = () => dlg.close();
  form.onsubmit = () => create(type, values());
  dlg.showModal();
}
async function create(type, params) {
  if (S.busy) return toast('Wait for the current command to finish.');
  const r = await streamCall('/create', { type, params });
  write(r.code ? 'Not finished' : 'Created', r.code ? 'err' : 'ok');
  await refresh();
  if (!r.code && r.id) inspect(r.id);
}
function confirmBox(title, text, yes) {
  return new Promise((done) => { dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="actions"><button value="no">Cancel</button><button value="yes" class="primary">${esc(yes)}</button></div></form>`; dlg.onclose = () => { if (dlg.open) return; /* the close event of the dialog before this one */ dlg.onclose = null; done(dlg.returnValue === 'yes'); }; dlg.returnValue = 'no'; dlg.showModal(); });
}
const offerMoto = async (why) => { if (await confirmBox('Switch to Moto?', `${why} Moto is the second free simulator on this server and has them. It uses a separate account, so what you built in LocalStack stays there.`, 'Switch to Moto')) await switchEngine('moto'); };

// ---------- editor ----------
const code = $('code');
const HCL = /(#[^\n]*|\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|<<-?(\w+)\n[\s\S]*?\n\s*\3)|\b(resource|data|provider|variable|output|locals|terraform|for_each|for|in|if|true|false|null|count|dynamic|content|lifecycle|depends_on)\b|\b(\d+(?:\.\d+)?)\b|^(\s*[\w-]+)(?=\s*=[^=])/gm;
const highlight = (s, name) => { if (!/\.(tf|tfvars)$/.test(name)) return esc(s); let r = '', at = 0; for (const m of s.matchAll(HCL)) { r += esc(s.slice(at, m.index)) + `<span class="t-${m[1] ? 'c' : m[2] ? 's' : m[4] ? 'k' : m[5] ? 'n' : 'a'}">${esc(m[0])}</span>`; at = m.index + m[0].length; } return r + esc(s.slice(at)); };
const cur = () => S.files.find((f) => f.name === S.file);
function paint() { $('hl').innerHTML = highlight(code.value, S.file) + '\n'; $('gutter').textContent = code.value.split('\n').map((_, i) => i + 1).join('\n') + '\n'; sync(); }
function sync() { $('hl').scrollTop = code.scrollTop; $('hl').scrollLeft = code.scrollLeft; $('gutter').scrollTop = code.scrollTop; }
code.onscroll = sync;
code.oninput = () => { const f = cur(); if (f) { f.content = code.value; f.dirty = true; fileTabs(); } paint(); };
code.onkeydown = (e) => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); } if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveFile(true); } };
code.onblur = () => saveFile();
async function saveFile(loud) {
  for (const f of S.files.filter((q) => q.dirty)) { try { await api(`/projects/${S.project}/files/${encodeURIComponent(f.name)}`, { method: 'PUT', body: { content: f.content } }); f.dirty = false; } catch (e) { toast(e.message); } }
  fileTabs(); if (loud) write('Saved', 'ok');
}
function fileTabs() {
  $('files').innerHTML = S.files.map((f) => `<button data-f="${esc(f.name)}" class="${f.dirty ? 'dirty' : ''}" ${f.name === S.file ? 'aria-current="true"' : ''}>${esc(f.name)}</button>`).join('') + `<button data-f="*" ${S.file === '*' ? 'aria-current="true"' : ''} title="Generated: points Terraform at the simulator">simulator settings</button><button data-add title="New file">+ File</button>`;
  for (const b of $('files').querySelectorAll('[data-f]')) b.onclick = () => { S.file = b.dataset.f; showFile(); };
  $('files').querySelector('[data-add]').onclick = guard(async () => { dlg.innerHTML = '<form method="dialog"><h2>New file</h2><label class="field"><span>Name, for example outputs.tf</span><input type="text" name="n" value="outputs.tf"></label><div class="actions"><button value="no">Cancel</button><button value="yes" class="primary">Create</button></div></form>'; dlg.returnValue = 'no'; dlg.onclose = guard(async () => { dlg.onclose = null; const n = dlg.querySelector('input').value.trim(); if (dlg.returnValue !== 'yes') return; if (S.files.some((f) => f.name === n)) { S.file = n; return showFile(); } await api(`/projects/${S.project}/files/${encodeURIComponent(n)}`, { method: 'PUT', body: { content: '' } }); await loadFiles(); S.file = n; showFile(); }); dlg.showModal(); });
}
function showFile() { if (S.file !== '*' && !cur()) S.file = S.files[0]?.name || '*'; code.readOnly = S.file === '*'; code.value = S.file === '*' ? S.override : cur().content; const real = S.file; if (real === '*') { $('hl').innerHTML = highlight(code.value, 'x.tf'); $('gutter').textContent = code.value.split('\n').map((_, i) => i + 1).join('\n'); } else paint(); fileTabs(); code.scrollTop = 0; sync(); }
async function loadFiles() { const r = await api(`/projects/${S.project}/files`); S.files = r.files; S.override = r.override; showFile(); $('conProject').textContent = S.project === sandbox() ? 'in sandbox' : `in ${labName(S.project)}`; loadState(); }
const TF = [['init', 'Init'], ['fmt', 'Format'], ['validate', 'Validate'], ['plan', 'Plan'], ['apply -auto-approve', 'Apply'], ['destroy -auto-approve', 'Destroy']];
$('tfbar').innerHTML = TF.map(([c, l]) => `<button data-tf="${c}" class="${l === 'Apply' ? 'primary' : l === 'Destroy' ? 'danger' : ''}">${l}</button>`).join('') + '<details class="state"><summary id="stateCount">State</summary><div id="stateList"></div></details>';
for (const b of $('tfbar').querySelectorAll('[data-tf]')) b.onclick = guard(() => tfRun(b.dataset.tf));
async function tfRun(cmd) {
  if (cmd.startsWith('destroy') && !(await confirmBox('Destroy everything in this project?', 'Terraform removes all resources in this project\'s state. Other projects are not touched.', 'Destroy'))) return;
  if (S.view !== 'terraform') setView('terraform');
  return run('terraform ' + cmd);
}
const loadState = guard(async () => { const s = await api(`/projects/${S.project}/state`); $('stateCount').textContent = `State: ${s.length} ${s.length === 1 ? 'entry' : 'entries'}`; $('stateList').innerHTML = s.map((r) => `${esc(r.address)} <span class="dim">${esc(r.id || '')}</span>`).join('<br>'); });
async function setProject(p) { if (p === S.project && S.files.length) { drills.projectOpened(p); custom.projectOpened(p); assist.buttonsUi(); return; } await saveFile(); S.project = p; store.cptProject = p; S.file = 'main.tf'; await loadFiles(); drills.projectOpened(p); custom.projectOpened(p); assist.buttonsUi(); }

// ---------- labs ----------
async function loadLabsCore() { S.labs = await api('/labs'); drawLabs(); }
let loadLabs = loadLabsCore;
const done = (l, s) => S.info.progress[`${l.id}.${s.id}`];
function drawLabs() {
  const el = $('labs'), l = S.labs.find((x) => x.id === S.lab);
  if (drills.isOpen() && !S.labs.some((x) => x.id === S.lab)) { drills.redraw(); return; }
  if (custom.isOpen() && !S.labs.some((x) => x.id === S.lab)) { custom.redraw(); return; }
  if (!l) {
    el.innerHTML = S.labs.map((x, i) => { const n = x.steps.filter((s) => done(x, s)).length; return `<button class="lab" data-lab="${x.id}"><b>${i + 1}. ${esc(x.title)}</b><small>${x.minutes} min, ${esc(x.tools)}</small><div class="bar"><i style="width:${(100 * n) / x.steps.length}%"></i></div></button>`; }).join('') + `<button class="lab" data-lab="${sandbox()}"><b>${labName(sandbox()).replace('sandbox', 'Sandbox')}</b><small>Free build with your own Terraform</small></button>`;
    for (const b of el.querySelectorAll('[data-lab]')) b.onclick = guard(async () => { const id = b.dataset.lab; await setProject(id); if (id === sandbox()) return setView('terraform'); S.lab = id; drawLabs(); el.scrollTop = 0; setView('terraform'); });
    drills.decorateList();
    custom.decorateList();
    return;
  }
  const wrong = !own() && l.engine && l.engine !== S.info.engine, res = S.results[l.id] || {}, all = l.steps.every((s) => done(l, s));
  el.innerHTML = `<button class="ghost" data-back>All labs</button><h2 style="font-size:16px;margin:10px 0 4px">${labName(l.id)}. ${esc(l.title)}</h2><p class="dim" style="margin:0 0 8px">${esc(l.why)}</p>${wrong ? `<p class="warn">${l.engine === 'moto' ? 'This lab uses load balancers or RDS, which the free LocalStack does not have.' : 'In this lab the Lambda code really runs. LocalStack does that and Moto does not.'}</p><button class="primary" data-moto>Switch to ${l.engine === 'moto' ? 'Moto' : 'LocalStack'}</button>` : ''}${l.steps.map((s, i) => `<div class="step ${done(l, s) ? 'done' : ''}" data-n="${i + 1}"><b>${esc(s.title)}</b><p>${esc(s.text)}</p>${(s.tf || []).map((c) => `<button class="cmd" data-tf="${esc(c)}">terraform ${esc(c)}</button>`).join('')}${(s.cmds || []).map((c) => `<button class="cmd" data-cmd="${esc(c)}" data-as="${esc(s.as || '')}">${esc(c)}</button>`).join('')}${s.as ? `<small class="dim">Runs as ${esc(s.as.split(':')[1])}.</small>` : ''}${s.url ? `<button class="cmd url" data-url="${esc(s.url)}" data-from="${esc(s.from || '')}">${esc(s.url)}</button>${s.from ? `<small class="dim">Sent from ${esc(s.from)}.</small>` : ''}` : ''}${s.iam ? '<button class="cmd plain" data-iam="' + i + '">Open in the IAM tab</button>' : ''}${s.hint ? `<details style="margin-top:6px"><summary>Hint</summary><pre class="hint">${esc(s.hint)}</pre></details>` : ''}${res[s.id] ? `<div class="res">${esc(res[s.id].detail)}</div>` : ''}</div>`).join('')}<div class="row"><button class="primary" data-check>Check my work</button><button class="ghost" data-restore>Restore files</button></div>${all ? `<p class="good"><b>Lab complete.</b></p><p>${esc(l.review)}</p>` : ''}`;
  el.querySelector('[data-back]').onclick = () => { S.lab = null; drills.projectOpened(S.project); custom.projectOpened(S.project); drawLabs(); };
  const m = el.querySelector('[data-moto]'); if (m) m.onclick = guard(() => switchEngine(l.engine));
  for (const b of el.querySelectorAll('[data-tf]')) b.onclick = guard(() => tfRun(b.dataset.tf));
  for (const b of el.querySelectorAll('[data-cmd]')) b.onclick = () => { setRunAs(b.dataset.as); if (b.dataset.as && !$('runAs').value) return toast('That role does not exist yet. Apply the project first.'); $('cmd').value = b.dataset.cmd; $('cmd').focus(); };
  for (const b of el.querySelectorAll('[data-url]')) b.onclick = () => send({ to: b.dataset.url, from: b.dataset.from ? servers().find((i) => i.name === b.dataset.from)?.id || 'missing' : 'internet' });
  for (const b of el.querySelectorAll('[data-iam]')) b.onclick = () => openIam(l.steps[b.dataset.iam].iam);
  el.querySelector('[data-check]').onclick = guard(async () => { const r = await api(`/labs/${l.id}/verify`, { method: 'POST' }); S.results[l.id] = Object.fromEntries(r.steps.map((s) => [s.id, s])); S.info = await api('/workspace'); await loadLabs(); });
  el.querySelector('[data-restore]').onclick = guard(async () => { if (!(await confirmBox('Restore the original files?', 'Your edits to the lab files are replaced. Resources you built stay.', 'Restore'))) return; await api(`/projects/${l.id}/restore`, { method: 'POST' }); await loadFiles(); });
  busyUi();
}
for (const b of document.querySelectorAll('[data-side]')) b.onclick = () => side(b.dataset.side);
function side(k) { for (const b of document.querySelectorAll('[data-side]')) b.setAttribute('aria-selected', b.dataset.side === k); $('labs').hidden = k !== 'labs'; $('palette').hidden = k !== 'palette'; }

// ---------- command line page ----------
const PRESETS = [
  ['Who am I', [['aws sts get-caller-identity', 'The first command to run when something is denied.']]],
  ['Network', [['aws ec2 describe-vpcs --query "Vpcs[].[VpcId,CidrBlock,IsDefault]" --output table', 'List the networks in this region.'], ['aws ec2 describe-subnets --query "Subnets[].[SubnetId,VpcId,CidrBlock,AvailabilityZone]" --output table', 'Which subnet is where.'], ['aws ec2 describe-route-tables --query "RouteTables[].Routes[]" --output table', 'Find the route to the internet, or the missing one.'], ['aws ec2 describe-security-groups --query "SecurityGroups[].[GroupId,GroupName]" --output table', 'Get the group ID you need for the next command.']]],
  ['Servers', [['aws ec2 describe-instances --query "Reservations[].Instances[].[InstanceId,State.Name,PrivateIpAddress,PublicIpAddress]" --output table', 'What is running, and at which address.'], ['aws ec2 describe-instances --filters Name=instance-state-name,Values=stopped --query "Reservations[].Instances[].InstanceId" --output text', 'Stopped servers still cost money for their disks.']]],
  ['Storage', [['aws s3 ls', 'List buckets.'], ['aws s3 mb s3://my-bucket-{{account}}', 'Make a bucket.'], ['aws s3 cp main.tf s3://my-bucket-{{account}}/', 'Upload a file from your project folder.'], ['aws s3 ls s3://my-bucket-{{account}}/ --recursive --human-readable', 'See what is inside.']]],
  ['Identity', [['aws iam list-roles --query "Roles[].[RoleName,Arn]" --output table', 'List roles.'], ['aws iam list-users', 'People with long-lived access. Should be a short list.'], ['aws iam list-policies --scope Local --query "Policies[].PolicyName"', 'Policies your team wrote.']]],
  ['Databases and messages', [['aws dynamodb list-tables', 'List DynamoDB tables.'], ['aws sqs list-queues', 'List queues. You need the URL to send a message.'], ['aws sqs get-queue-attributes --queue-url URL --attribute-names ApproximateNumberOfMessages', 'How many messages are waiting. Replace URL.'], ['aws rds describe-db-instances --query "DBInstances[].[DBInstanceIdentifier,Engine,PubliclyAccessible,MultiAZ]" --output table', 'Find databases that are open to the internet (Moto).']]],
  ['Endpoints and certificates', [['aws ec2 describe-vpc-endpoints --query "VpcEndpoints[].[VpcEndpointId,ServiceName,VpcEndpointType]" --output table', 'Private paths to AWS services.'], ['aws acm list-certificates --query "CertificateSummaryList[].[DomainName,Status,NotAfter]" --output table', 'Certificates and when they expire.']]],
  ['Functions', [['aws lambda list-functions --query "Functions[].[FunctionName,Runtime,MemorySize]" --output table', 'List functions.']]],
  ['Logs', [['aws logs describe-log-groups --query "logGroups[].[logGroupName,retentionInDays]" --output table', 'None in the second column means kept forever.'], ['aws logs filter-log-events --log-group-name /packet-tracer/vpc-flow-logs --filter-pattern REJECT --query "events[].message" --output text', 'Blocked traffic from your packet traces.']]],
  ['Load balancers (Moto)', [['aws elbv2 describe-load-balancers --query "LoadBalancers[].[LoadBalancerName,DNSName,State.Code]" --output table', 'List load balancers.'], ['aws route53 list-hosted-zones --query "HostedZones[].[Name,Id]" --output table', 'List DNS zones.']]],
];
function drawCli() {
  $('cliView').innerHTML = `<h2>${cloud().cli}</h2><p class="dim">These are real ${cloud().cli} commands, sent to your simulated ${cloud().account}${own() ? '. You are signed in already' : ''}. Click one to put it in the console, read it, then press Enter. Add <code>${cloud().help}</code> after a command to see every option it takes.</p><div class="presets">${(own()?.presets || PRESETS).map(([t, l]) => `<section><h3>${t}</h3>${l.map(([c, w]) => `<p>${esc(w)}</p><button class="cmd" data-cmd="${esc(c.replaceAll('{{account}}', S.info.account))}">${esc(c.replaceAll('{{account}}', S.info.account))}</button>`).join('')}</section>`).join('')}</div>`;
  for (const b of $('cliView').querySelectorAll('[data-cmd]')) b.onclick = () => { $('cmd').value = b.dataset.cmd; $('cmd').focus(); };
}

// ---------- CloudWatch page ----------
$('logsView').innerHTML = `<h2>CloudWatch Logs</h2><p class="dim" style="margin:4px 0 10px">Every packet trace adds a line in VPC Flow Logs format to /packet-tracer/vpc-flow-logs.</p><form class="logbar" id="logForm"><select id="logGroup" aria-label="Log group"></select><input id="logPattern" type="text" placeholder="Filter pattern" aria-label="Filter pattern" autocomplete="off" spellcheck="false"><button class="primary">Search</button></form><div class="row"><span class="dim">Try</span>${['REJECT', '?ERROR ?WARN', '"service timeout"', '{ $.status >= 500 }', '[v, acct, eni, src, dst, sport, dport=80, ...]'].map((p) => `<button class="ghost mono" data-pat="${esc(p)}">${esc(p)}</button>`).join('')}</div><div id="logCount" class="dim"></div><div class="logs"><table id="logRows"></table></div>`;
$('logForm').onsubmit = (e) => { e.preventDefault(); loadLogs(); };
$('logGroup').onchange = () => { S.group = $('logGroup').value; loadLogs(); };
for (const b of document.querySelectorAll('[data-pat]')) b.onclick = () => { $('logPattern').value = b.dataset.pat; loadLogs(); };
function fillGroups() { const g = S.topo.logGroups.map((x) => x.name); if (!g.includes(S.group)) S.group = g[0]; $('logGroup').innerHTML = g.map((x) => `<option>${esc(x)}</option>`).join('') || '<option value="">No log groups yet</option>'; if (S.group) $('logGroup').value = S.group; }
const loadLogs = guard(async () => {
  if (!S.group) { $('logCount').textContent = 'No log groups yet. Send a packet from the canvas, or do Lab 5.'; $('logRows').innerHTML = ''; return; }
  const e = await api(`/logs?group=${encodeURIComponent(S.group)}&pattern=${encodeURIComponent($('logPattern').value)}`);
  $('logCount').textContent = `${e.length} event${e.length === 1 ? '' : 's'}, newest first`;
  $('logRows').innerHTML = e.map((x) => `<tr class="${/REJECT|ERROR|"status":5/.test(x.message) ? 'bad' : ''}"><td>${new Date(x.at).toLocaleString()}</td><td>${esc(x.stream)}</td><td>${esc(x.message)}</td></tr>`).join('');
});

// ---------- subnet calculator ----------
$('cidrView').innerHTML = `<h2>Subnet calculator</h2><div class="calc"><section><label class="field"><span>Network range</span><input id="cIn" type="text" value="10.0.0.0/16" autocomplete="off"></label><div id="cOut"></div></section><section><label class="field"><span>Split into subnets of size</span><select id="cSplit">${Array.from({ length: 13 }, (_, i) => `<option value="${16 + i}" ${i === 8 ? 'selected' : ''}>/${16 + i}</option>`).join('')}</select></label><div id="cSub"></div></section><section><label class="field"><span>Networks you plan to connect, separated by commas</span><input id="cList" type="text" value="10.1.0.0/16, 10.2.0.0/16, 10.1.128.0/20" autocomplete="off"></label><div id="cHit"></div></section></div>`;
function calc() {
  const c1 = cloud(), kept = c1.reserved('10.0.0.0/24').length, usable = (size) => Math.max(0, size - kept).toLocaleString('en-US');
  for (const o of $('cSplit').options) o.textContent = `/${o.value} (${usable(2 ** (32 - o.value))} usable addresses)`;
  const v = $('cIn').value, c = parseCidr(v), pub = c && !['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'].some((p) => contains(p, v));
  $('cOut').innerHTML = !c ? '<p class="bad">Enter a range such as 10.0.0.0/16.</p>' : facts({ Network: c.cidr, First: intToIp(c.base), Last: intToIp(c.last), Mask: intToIp(2 ** 32 - c.size), Addresses: c.size.toLocaleString('en-US'), [`Usable on ${c1.name}`]: c.prefix > c1.small ? `too small for ${c1.name}` : usable(c.size) + ' as one subnet' }) + (!c.aligned ? `<p class="warn">${esc(v)} is an address inside ${c.cidr}. ${c1.name} wants the network address.</p>` : '') + (c.prefix < c1.large || c.prefix > c1.small ? `<p class="warn">${c1.sizes}</p>` : '') + (pub ? '<p class="warn">This is not a private range. Use 10.0.0.0/8, 172.16.0.0/12 or 192.168.0.0/16.</p>' : '') + (c.size >= 8 ? `<h3>${c1.name} keeps ${c1.keeps} addresses in every subnet</h3><table class="rules">${c1.reserved(v).map((r) => `<tr><td class="mono">${r.ip}</td><td>${r.why}</td></tr>`).join('')}</table>` : '');
  const n = +$('cSplit').value, list = c ? splitCidr(v, n) : [];
  $('cSub').innerHTML = list.length ? `<p>${(2 ** (n - c.prefix)).toLocaleString('en-US')} subnets fit${2 ** (n - c.prefix) > list.length ? `, showing the first ${list.length}` : ''}.</p><div class="chips">${list.map((x) => `<span>${x}</span>`).join('')}</div>` : `<p class="dim">A /${n} does not fit in this range.</p>`;
  const names = $('cList').value.split(/[,\s]+/).filter(Boolean).map((x) => [x, 'your list']), live = S.topo ? c1.nets(S.topo) : [], bad = names.filter(([x]) => !parseCidr(x)), nets = [...names, ...live].filter(([x]) => parseCidr(x)), hits = [];
  nets.forEach((a, i) => nets.slice(i + 1).forEach((b) => { if (overlaps(a[0], b[0])) hits.push([a, b]); }));
  $('cHit').innerHTML = (bad.length ? `<p class="bad">Not a range: ${esc(bad.map((x) => x[0]).join(', '))}</p>` : '') + (hits.length ? `<p class="bad">${hits.length} conflict${hits.length > 1 ? 's' : ''}. ${c1.join} cannot route between these:</p><table class="rules">${hits.map(([a, b]) => `<tr><td>${esc(a[0])}<br><span class="dim">${esc(a[1])}</span></td><td>${esc(b[0])}<br><span class="dim">${esc(b[1])}</span></td></tr>`).join('')}</table>` : '<p class="good">No overlaps. These networks can be connected.</p>') + `<p class="dim">${live.length ? `Also checked against the ${live.length} ${c1.net}${live.length > 1 ? 's' : ''} in your ${c1.account}.` : `${c1.net[0].toUpperCase()}${c1.net.slice(1)}s you build are checked here too.`}</p>`;
}
for (const i of ['cIn', 'cSplit', 'cList']) $(i).oninput = calc;

// ---------- cert prep, IAM and progress ----------
const openLab = guard(async (id) => { if (!(await switchCloud(cloudOf(id)))) return; await setProject(id); S.lab = id; side('labs'); drawLabs(); $('labs').scrollTop = 0; setView('terraform'); });

// ---------- v3.0.0: hints, solution diff, topology inspector, incident drills ----------
let drills = { isOpen: () => false, decorateList() {}, projectOpened() {}, hintFor: () => [], load: async () => {} };
const assist = assistTools({
  S, api, toast, saveFile, run, refreshFiles: () => loadFiles(), setView: (v) => setView(v),
  drillHints: (id) => drills.hintFor(id),
});
drills = drillsUi({
  S, api, toast, guard, confirmBox, switchCloud, setProject, setView: (v) => setView(v), side,
  refreshLabs: () => { S.lab = null; loadLabs(); }, saveFile, buttonsUi: () => assist.buttonsUi(), openDiff: () => assist.openDiff(),
});
// Loaded on demand (after unlock), so a locked workspace never logs a 423 for /api/drills.
loadLabs = async () => { await drills.load().catch(() => {}); await custom.load().catch(() => {}); await loadLabsCore(); assist.buttonsUi(); };

let custom = { isOpen: () => false, decorateList() {}, projectOpened() {}, load: async () => {} };
custom = customLabsUi({
  S, api, toast, guard, confirmBox, switchCloud, setProject, setView: (v) => setView(v), side,
  refreshLabs: () => { S.lab = null; loadLabs(); }, saveFile, buttonsUi: () => assist.buttonsUi(), openDiff: () => assist.openDiff(), forgetAssist: (id) => assist.forget?.(id),
});

const tools = { api, guard, confirmBox, toast, openLab };
const cert = certPage($('certView'), tools);
const iam = iamPage($('iamView'), { ...tools, project: () => S.project, runAs: (id) => { setRunAs(id); $('cmd').focus(); } });
const openIam = (preset) => { setView('iam', preset); };
const courses = coursesPage($('coursesView'), { ...tools, openNotes: (exam) => { cert.openNotes(exam); setView('cert'); }, openExam: (e) => { cert.openExam(e); setView('cert'); }, openSheet: () => { cert.openSheet(); setView('cert'); }, openRosetta: () => rosetta.open(), workspace: () => S.ws || 'main', clouds: () => S.info?.clouds || ['aws'] });
const progress = progressPage($('progressView'), { ...tools, workspace: () => S.ws || 'main', openExam: (e) => { cert.openExam(e); setView('cert'); }, imported: async () => { S.files = []; S.results = {}; cert.reset(); iam.reset(); await boot(); setView('progress'); }, openRosetta: () => rosetta.open() });

// ---------- shell ----------
function setView(v, preset) {
  if (v === 'terraform' && S.view !== v) closeDrawer();
  S.view = v; app.dataset.view = v; for (const b of $('views').children) b.toggleAttribute('aria-current', b.dataset.view === v);
  if (v === 'logs') { fillGroups(); loadLogs(); } if (v === 'cli') drawCli(); if (v === 'cidr') calc(); if (v === 'cert') cert.show(); if (v === 'courses') courses.show(); if (v === 'iam') iam.show(preset); if (v === 'progress') progress.show(); if (v === 'terraform') { sync(); loadState(); }
}
for (const b of $('views').children) b.onclick = () => setView(b.dataset.view);

const PIN_FIELD = (label, name = 'pin', more = '') => `<label class="field"><span>${label}</span><input type="password" name="${name}" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" title="4 to 8 digits" autocomplete="off" ${more}></label>`;
/** A small form that stays open and says why when the answer is not accepted. run() returns the reason, or nothing. */
function form(html, run) {
  dlg.oncancel = null; dlg.onclose = null; dlg.innerHTML = `<form method="dialog">${html}</form>`;
  const f = dlg.querySelector('form'), note = f.querySelector('[data-note]');
  const x = f.querySelector('[data-x]'); if (x) x.onclick = () => dlg.close();
  f.onsubmit = async (e) => {
    e.preventDefault(); const b = f.querySelector('button.primary'); if (b.disabled) return; b.disabled = true; note.textContent = '';
    let why; try { why = await run(Object.fromEntries(new FormData(f))); } catch (err) { why = err.message; }
    b.disabled = false; if (!why) return; note.textContent = why; const pin = f.querySelector('input[type=password]'); if (pin) { pin.value = ''; pin.focus(); }
  };
  if (!dlg.open) dlg.showModal();
  return f;
}
function enter(name) {
  dlg.oncancel = null; dlg.close();
  S.ws = store.cptWorkspace = name; S.project = store.cptProject = 'sandbox'; S.info = null; S.files = []; S.lab = null; S.results = {}; cert.reset(); iam.reset(); setView('build'); boot();
}
function unlockDialog(name, done) {
  if (dlg.open && dlg.dataset.locked === name) return;
  dlg.dataset.locked = name; dlg.addEventListener('close', () => { delete dlg.dataset.locked; }, { once: true });
  const f = form(`<h2>${esc(name)} is locked</h2>${PIN_FIELD('Enter the PIN of this sandbox.', 'pin', 'required')}<p class="warn" data-note role="alert"></p><div class="actions"><button type="button" class="ghost" data-other>Other sandbox</button><button class="primary">Unlock</button></div>`, async ({ pin }) => {
    const r = await api('/workspace/unlock', { method: 'POST', body: { pin }, ws: name }); if (!r.ok) return r.error;
    dlg.oncancel = null; dlg.close(); done();
  });
  dlg.oncancel = (e) => e.preventDefault();
  f.querySelector('[data-other]').onclick = () => { delete dlg.dataset.locked; workspaceDialog(true); };
  f.querySelector('input').focus();
}
/** Opens a sandbox by name. A PIN typed for a new name protects it; for a locked one it unlocks it. */
async function openWorkspace(name, pin) {
  const a = await api('/workspace/access', { ws: name });
  if (a.pin && !a.unlocked) {
    if (!pin) { unlockDialog(name, () => enter(name)); return; }
    const r = await api('/workspace/unlock', { method: 'POST', body: { pin }, ws: name }); if (!r.ok) return r.error;
  } else if (!a.pin && pin) {
    if (a.used) return `"${name}" already exists and has no PIN. Leave the PIN empty to open it, or pick another name. You can add a PIN once it is open.`;
    await api('/workspace/pin', { method: 'POST', body: { pin, create: true }, ws: name });
  }
  enter(name);
}
function pinDialog() {
  const has = S.info.pin, name = S.info.name;
  const f = form(`<h2>${has ? 'Change or remove the PIN' : 'Set a PIN'}</h2><p>${has ? '' : `Anyone who opens "${esc(name)}" then needs this PIN. `}Nobody can look up a forgotten PIN, so write it down.</p>${has ? PIN_FIELD('Current PIN', 'current', 'required') : ''}${PIN_FIELD(has ? 'New PIN, 4 to 8 digits. Leave empty to remove the PIN.' : 'New PIN, 4 to 8 digits', 'pin', has ? '' : 'required')}${PIN_FIELD('New PIN again', 'again')}<p class="warn" data-note role="alert"></p><div class="actions"><button type="button" class="ghost" data-x>Cancel</button><button class="primary">Save</button></div>`, async ({ pin, again, current }) => {
    if (pin !== again) return 'The two new PINs are not the same.';
    const r = await api('/workspace/pin', { method: 'POST', body: { pin, current } }); if (!r.ok) return r.error;
    S.info.pin = r.pin; dlg.close(); applyCloud(); toast(r.pin ? 'The PIN is set. This browser stays unlocked until you close it.' : 'The PIN is removed.');
  });
  f.querySelector('input').focus();
}
function idleNote() {
  const st = S.idle; if (!st) return '';
  const mins = st.idleTimeoutMinutes, span = mins >= 1 ? Math.round(mins) + ' minutes' : Math.round(mins * 60) + ' seconds';
  const state = st.suspended ? 'It is paused now: its simulated resources were saved and freed, and come back when you use it again.' : 'It is active.';
  const text = st.enabled ? 'Idle auto-pause: after ' + span + ' without activity, this sandbox is paused to free the server. Your files, lab progress and PIN are kept, and your resources are restored automatically when you come back. ' + state : 'Idle auto-pause is turned off on this server.';
  const btn = st.suspended ? '<button type="button" class="ghost" data-resume>Resume now</button>' : '<button type="button" class="ghost" data-pause>Pause now</button>';
  return '<div class="idlerow"><span class="dim">' + esc(text) + '</span>' + btn + '</div>';
}
function workspaceDialog(first) {
  const f = form(`<h2>${first ? 'Welcome to Cloud Simulator' : 'Your sandbox'}</h2><p>${first ? 'Build cloud networks with real Terraform and command line tools, then send packets through them. Nothing here touches a real cloud or costs money.' : `Simulated ${cloud().account} ${esc(S.info.account)}. Each sandbox has its own account, files and lab progress.`}</p>${first ? '' : `<div class="pinrow"><span>PIN: <b>${S.info.pin ? 'on' : 'off'}</b></span><button type="button" class="ghost" data-pin>${S.info.pin ? 'Change or remove' : 'Set a PIN'}</button>${S.info.pin ? '<button type="button" class="ghost" data-lock>Lock now</button>' : ''}</div>${idleNote()}`}<label class="field"><span>Sandbox name. Use your own name, so nobody shares your account.</span><input type="text" name="n" pattern="[a-z0-9][a-z0-9\\-]{0,23}" title="1-24 lowercase letters, numbers and dashes" required value="${esc(S.ws || '')}" placeholder="for example trainee1" autocomplete="off"></label>${PIN_FIELD('PIN (optional). 4 to 8 digits, to keep others out of a new sandbox or to open one that has a PIN.')}${first ? '' : `<label class="field"><span>Cohort / team tag (optional). Letters, numbers, spaces, _ . and -, up to 32 characters.</span><input type="text" name="cohort" id="wsCohort" maxlength="32" value="${esc(S.info?.cohort || '')}" placeholder="for example NetOps" autocomplete="off"></label>`}<p class="warn" data-note role="alert"></p><div class="actions">${first ? '' : `<button type="button" class="ghost danger" data-reset>Reset ${cloud().account}</button><span class="grow"></span><button type="button" class="ghost" data-x>Cancel</button>`}<button class="primary">${first ? 'Start' : 'Open'}</button></div>`, async ({ n, pin, cohort }) => {
    if (!first && cohort !== undefined && cohort !== (S.info?.cohort || '')) { try { await api('/workspace/cohort', { method: 'POST', body: { cohort } }); S.info = await api('/workspace'); } catch (e) { return e.message; } }
    if (!first && n === S.ws && !pin) { dlg.close(); return; }
    return openWorkspace(n, !first && n === S.ws ? '' : pin);
  });
  if (first) dlg.oncancel = (e) => e.preventDefault();
  const on = (sel, fn) => { const b = f.querySelector(sel); if (b) b.onclick = guard(fn); };
  on('[data-pin]', pinDialog);
  on('[data-lock]', async () => { await saveFile(); await api('/workspace/lock', { method: 'POST' }); location.reload(); });
  on('[data-pause]', async () => { await saveFile(); idleShow(await api('/workspace/pause', { method: 'POST', body: {} })); dlg.close(); await refresh(); idlePoll(); });
  on('[data-resume]', async () => { dlg.close(); await idleBack(true); });
  const r = dlg.querySelector('[data-reset]'); if (r) r.onclick = guard(async () => { dlg.close(); if (!(await confirmBox(`Start over with an empty ${cloud().account}?`, `Everything you built in ${own() ? cloud().name : S.health.engines[S.info.engine].label}, your files and your lab progress there are removed. Exam answers stay.`, 'Reset'))) return; S.files = []; await api('/workspace/reset', { method: 'POST' }); S.lab = null; S.results = {}; closeDrawer(); await boot(); });
}
$('wsButton').onclick = () => workspaceDialog(false);

// ---------- idle auto-suspend ----------
// A sandbox nobody uses for a while is paused: its simulated resources are saved and freed, and put back when
// somebody comes back. The status check below is quiet on the server, so it never counts as activity.
const idleUi = { paused: false, restoring: false, timer: null, sent: 0 };
function idleBanner(text, resume) {
  const b = $('idleBanner');
  b.hidden = !text;
  b.replaceChildren(document.createTextNode(text || ''));
  if (resume) { const btn = document.createElement('button'); btn.className = 'ghost'; btn.id = 'idleResume'; btn.textContent = 'Resume now'; btn.onclick = () => idleBack(true); b.append(btn); }
}
function idleShow(st) {
  if (!st) return;
  S.idle = st;
  if (st.restoring) { idleUi.restoring = true; idleBanner('Welcome back \u2014 restoring your workspace resources\u2026'); return; }
  if (st.suspended) { idleUi.paused = true; idleBanner('This sandbox was paused because nobody used it for a while. Your files and lab progress are kept. ', true); return; }
  const back = idleUi.paused || idleUi.restoring;
  idleUi.paused = false; idleUi.restoring = false;
  idleBanner('');
  // A refresh that started while the sandbox was paused read the emptied account. Let it finish, then read again,
  // so the canvas shows the restored resources instead of waiting for the next background refresh.
  if (back) { toast('Welcome back \u2014 your workspace resources are restored.'); lastDrawn = ''; Promise.resolve(refreshing).catch(() => {}).then(() => refresh()); loadLabs(); }
}
async function idlePoll() {
  clearTimeout(idleUi.timer);
  if (!S.ws || !S.info || document.hidden) return;
  try {
    const st = await api('/workspace/idle');
    idleShow(st);
    idleUi.timer = setTimeout(idlePoll, st.suspended || st.restoring || st.pausing ? 1500 : 8000);
  } catch { idleUi.timer = setTimeout(idlePoll, 8000); }
}
async function idleBack(force) {
  if (!S.ws || !S.info) return;
  const t = Date.now();
  if (!force && t - idleUi.sent < 20_000 && !idleUi.paused) return;
  idleUi.sent = t;
  if (idleUi.paused || idleUi.restoring || force) idleBanner('Welcome back \u2014 restoring your workspace resources\u2026');
  try {
    const st = await api('/workspace/activity', { method: 'POST', body: {} });
    if (st.restored) idleUi.paused = true;
    idleShow({ ...st, restoring: false });
  } catch (e) { toast(e.message); }
  idlePoll();
}
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(ev, () => idleBack(false), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { idleBack(idleUi.paused); idlePoll(); } });
const boot = guard(async () => {
  const a = await api('/workspace/access'); if (!a.unlocked) return unlockDialog(a.name, boot);
  S.info = await api('/workspace'); await refreshing;
  idlePoll(); try { idleShow(await api('/workspace/idle')); } catch { /* status is optional */ }
  // Each cloud has its own projects. Coming back to a cloud starts in its sandbox.
  if (!S.project.startsWith('custom-') && cloudOf(S.project) !== S.info.cloud) { S.project = store.cptProject = sandbox(); S.file = 'main.tf'; S.files = []; S.lab = null; }
  S.topo = null; $('cloudOff').hidden = true; applyCloud(); canvas.known = null; canvas.auto = true; lastDrawn = ''; closeDrawer();
  await Promise.all([refresh(), loadFiles(), loadLabs()]);
  if (S.project !== sandbox()) { S.lab = S.project; drawLabs(); }
});
drawPalette(); side('labs'); setView('build');
write('Real terraform and cloud CLI commands run here, against your simulated account. Type help to see what is available.', 'dim');
updatesWindow($('updatesButton'), $('updates'), { api });
adminWindow($('adminButton'), $('admin'));
const rosetta = rosettaWindow($('rosetta'));
if (S.ws) boot(); else workspaceDialog(true);
