// The Google Cloud side of the page: how resources are drawn, explained and created, and which gcloud commands to try.
import { esc, icon, clip as cut, SUB_W, CHIP_W, CHIP_H, GAP } from './canvas.js';
import { nextFree, overlaps, parseCidr } from './cidr.js';

const ICONS = { fw: 'sg', vm: 'ec2', ip: 'dns', lb: 'alb', neg: 'alb', service: 'alb', check: 'logs', bucket: 's3', account: 'iam', grant: 'iam', secret: 'vault', zone: 'dns', record: 'dns' };
export const gcpIcon = (k) => ICONS[k] || k;
const all = (t) => Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind);
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const REGION = { 'us-central1': 'Iowa', 'us-east1': 'South Carolina', 'us-west1': 'Oregon', 'europe-west1': 'Belgium', 'europe-west4': 'Netherlands', 'asia-southeast1': 'Singapore' };
const place = (r) => (REGION[r] ? `${r} (${REGION[r]})` : r);
const what = (f) => f.what.map((w) => (w.ports.length ? `${w.proto}:${w.ports.join(',')}` : w.proto)).join(' ');
const source = (f) => [...f.from, ...f.fromTags.map((x) => 'tag ' + x), ...f.fromAccounts].join(', ') || 'anywhere';
const target = (f) => [...f.tags.map((x) => 'tag ' + x), ...f.accounts].join(', ') || 'every VM';
const applies = (f, v) => !f.disabled && f.vpc === v.vpc && (!(f.tags.length || f.accounts.length) || f.tags.some((x) => v.tags.includes(x)) || f.accounts.includes(v.account));
const rolesOf = (t, a) => t.roles.filter((r) => r.who === 'serviceAccount:' + a.email);
const isPublic = (t, b) => !b.prevention && t.roles.some((r) => r.scope === b.id && /^all(Authenticated)?Users$/.test(r.who));
const behind = (t, lb) => { const ids = new Set([lb.service, ...lb.matchers.flatMap((m) => [m.service, ...m.rules.map((r) => r.service)])]), services = t.services.filter((s) => ids.has(s.id)), negs = t.negs.filter((n) => services.some((s) => s.negs.includes(n.id))); return { services, negs, checks: t.checks.filter((c) => services.some((s) => s.check === c.id)), ends: negs.flatMap((n) => n.endpoints) }; };

/** The project: addresses and load balancers on top, VPCs with their subnets below, everything outside the network at the bottom. */
export function layoutGcp(t) {
  const pos = {}, out = [], edges = [], W = 2 * SUB_W + 3 * GAP, COL = 200;
  const at = (id, x, y, w, h) => { pos[id] = { x: x + w / 2, y: y + h / 2, w, h, box: [x, y, x + w, y + h] }; };
  const node = (id, cls, x, y, w, h, inner, label) => { at(id, x, y, w, h); out.push(`<g class="node ${cls}" data-id="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>${inner}</g>`); };
  const chip = (id, k, x, y, title, sub, dot, w = CHIP_W) => { const n = Math.floor((w - 42) / 6.9); node(id, 'chip', x, y, w, CHIP_H, `${icon(gcpIcon(k), x + 7, y + 9, 26)}<text x="${x + 40}" y="${y + 19}" font-size="12" font-weight="600">${esc(cut(title, n))}</text><text class="m" x="${x + 40}" y="${y + 34}">${esc(cut(sub, n + 1))}</text>${dot ? `<circle cx="${x + w - 9}" cy="${y + 9}" r="4" fill="var(--${dot})"/>` : ''}`, `${title} ${sub}`); };
  const used = t.lbs.map((l) => behind(t, l)), known = (list, k) => new Set(used.flatMap((u) => u[k]).map((x) => x.id)), loose = (list, k) => { const ids = known(list, k); return list.filter((x) => !ids.has(x.id)); };
  const rest = [
    ...t.vms.filter((v) => !t.subnets.some((s) => s.id === v.subnet)).map((v) => [v.id, 'vm', v.name, v.state]),
    ...loose(t.negs, 'negs').map((n) => [n.id, 'neg', n.name, count(n.endpoints.length, 'server')]), ...loose(t.services, 'services').map((s) => [s.id, 'service', s.name, 'backend service']), ...loose(t.checks, 'checks').map((c) => [c.id, 'check', c.name, `health check :${c.port}`]),
    ...t.buckets.map((b) => [b.id, 'bucket', b.name, `${count(b.objects.filter((o) => o.live).length, 'file')}, ${b.storageClass.toLowerCase()}`, isPublic(t, b) ? 'warn' : null]), ...t.secrets.map((s) => [s.id, 'secret', s.name, count(s.versions.length, 'version')]),
    ...t.accounts.map((a) => { const r = rolesOf(t, a), wide = r.some((q) => q.scope === 'project' && /^roles\/(owner|editor)$/.test(q.role)); return [a.id, 'account', a.name, r.length ? r.map((q) => q.role.replace('roles/', '')).join(', ') : 'no roles', wide ? 'warn' : null]; }), ...t.zones.map((z) => [z.id, 'zone', z.name, z.domain]),
  ];
  const front = [...t.ips.map((p) => [p.id, 'ip', p.name, p.address]), ...t.lbs.map((l, i) => [l.id, 'lb', l.name, `${count(used[i].ends.length, 'server')} behind it`])], total = Math.max(W, t.vpcs.length * (W + 36) - 36), per = Math.max(1, Math.floor(total / COL));
  let y = 108;
  const rows = (list) => { list.forEach(([id, k, a, b, dot], i) => chip(id, k, 20 + (i % per) * COL, y + Math.floor(i / per) * (CHIP_H + 10), a, b, dot, COL - 14)); if (list.length) y += Math.ceil(list.length / per) * (CHIP_H + 10) + 16; };
  rows(front);
  let low = y;
  t.vpcs.forEach((v, n) => {
    const X = 20 + n * (W + 36), slot = out.length; out.push(''); const subs = t.subnets.filter((s) => s.vpc === v.id), colY = [y + 42, y + 42];
    subs.forEach((s) => {
      const c = Number(colY[1] < colY[0]), sx = X + GAP + c * (SUB_W + GAP), sy = colY[c], vms = t.vms.filter((m) => m.subnet === s.id), h = 54 + Math.ceil(vms.length / 2) * (CHIP_H + 8);
      node(s.id, 'subPri', sx, sy, SUB_W, h, `<text x="${sx + 10}" y="${sy + 21}" font-size="12" font-weight="600">${esc(cut(s.name, 21))}</text><text class="m" text-anchor="end" x="${sx + SUB_W - 10}" y="${sy + 21}">${esc(s.cidr)}</text><text class="s" x="${sx + 10}" y="${sy + 38}">${esc(place(s.region))}</text>`, `Subnet ${s.name} ${s.cidr} in ${s.region}`);
      vms.forEach((m, i) => chip(m.id, 'vm', sx + 9 + (i % 2) * (CHIP_W + 10), sy + 48 + Math.floor(i / 2) * (CHIP_H + 8), m.name, m.publicIp || m.privateIp, m.state === 'running' ? 'good' : 'warn'));
      colY[c] += h + 12;
    });
    if (!subs.length) out.push(`<text class="s" x="${X + GAP}" y="${y + 54}">No subnets yet. Drop one here.</text>`);
    let cy = Math.max(...colY) + (subs.length ? 2 : 28), px = X + GAP;
    const rules = t.firewalls.filter((f) => f.vpc === v.id);
    for (const f of rules) { const text = `${cut(f.name, 22)} ${f.allow ? '' : 'deny '}${cut(what(f), 18)}`, pw = 34 + text.length * 6.4; if (px > X + GAP && px + pw > X + W - GAP) { px = X + GAP; cy += 32; } node(f.id, 'pill', px, cy, pw, 26, `${icon('sg', px + 4, cy + 4, 18)}<text x="${px + 27}" y="${cy + 17}" font-size="11.5">${esc(text)}</text>`, 'Firewall rule ' + text); px += pw + 7; }
    if (!rules.length) { out.push(`<text class="s" x="${X + GAP}" y="${cy + 12}">No firewall rules, so nothing can get in.</text>`); }
    cy += 26 + 12; const H = cy - y; at(v.id, X, y, W, H); pos[v.id].y = y + 20;
    out[slot] = `<g class="node vpcBox" data-id="${esc(v.id)}" tabindex="0" role="button" aria-label="${esc('VPC ' + v.name)}"><rect x="${X}" y="${y}" width="${W}" height="${H}" rx="10"/>${icon('vpc', X + 10, y + 9, 22)}<text x="${X + 38}" y="${y + 25}" font-size="13" font-weight="700">${esc(cut(v.name, 40))}</text><text class="m" text-anchor="end" x="${X + W - 14}" y="${y + 25}">${subs.length ? count(new Set(subs.map((s) => s.region)).size, 'region') : 'global'}</text></g>`;
    low = Math.max(low, cy);
  });
  y = low + (t.vpcs.length ? 24 : 0); rows(rest);
  // The parts of a load balancer have no picture of their own, so a trace that stops there points at the load balancer.
  t.lbs.forEach((l, i) => { for (const x of [...used[i].services, ...used[i].negs, ...used[i].checks]) pos[x.id] ||= pos[l.id]; });
  const any = t.vpcs.length || rest.length || front.length, width = (any ? total : 420) + 40, mid = width / 2;
  at('internet', mid - 62, 16, 124, 40);
  out.push(`<g class="node" data-id="internet" tabindex="0" role="button" aria-label="The internet"><rect x="${mid - 62}" y="16" width="124" height="40" rx="20"/><text text-anchor="middle" x="${mid}" y="41" font-size="13" font-weight="600">Internet</text></g>`);
  const line = (a, b, cls = '') => { const p = pos[a], q = pos[b]; if (!p || !q) return; const y1 = p.y + p.h / 2, y2 = q.y - q.h / 2, m = (y1 + y2) / 2; edges.push(p.y === q.y ? `<path class="edge ${cls}" d="M${p.x + p.w / 2} ${p.y}H${q.x - q.w / 2}"/>` : `<path class="edge ${cls}" d="M${p.x} ${y1}C${p.x} ${m} ${q.x} ${m} ${q.x} ${y2}"/>`); };
  for (const p of t.ips) { const lb = t.lbs.find((l) => l.fronts.some((f) => f.ip === p.id)), vm = t.vms.find((v) => v.ip === p.id); if (lb || vm) { line('internet', p.id); line(p.id, lb?.id || vm.id); } }
  for (const v of t.vms) if (v.publicIp && !v.ip) line('internet', v.id);
  t.lbs.forEach((l, i) => { if (l.fronts.some((f) => !f.ip)) line('internet', l.id); for (const id of new Set(used[i].ends.map((e) => e.vm).filter(Boolean))) line(l.id, id, t.vms.find((v) => v.id === id)?.state === 'running' ? 'good' : 'bad'); });
  return { svg: out.join('') + `<g pointer-events="none">${edges.join('')}</g>`, pos, width, height: (any ? y : 200) + 24, empty: !any };
}

export const GCP_KINDS = {
  vpc: ['VPC network', 'Your private network. In Google Cloud it is global: one VPC covers every region, and its subnets reach each other without peering.'],
  subnet: ['Subnet', 'A range of addresses in one region. It spans every zone there. Google Cloud keeps four addresses in every subnet.'],
  fw: ['Firewall rule', 'Belongs to the VPC. The lowest priority number wins, and Deny beats Allow at the same number. It applies to the servers with its target tag, or to all of them.'],
  vm: ['Compute Engine VM', 'A virtual server in one zone. The simulator does not boot it: it reads the startup script to work out what the server would be running.'],
  ip: ['External IP address', 'An address that the internet can reach and that stays yours. You pay for it while nothing uses it.'],
  lb: ['Application Load Balancer', 'Takes web requests at one address for the whole world and spreads them over healthy servers. On the command line this is a URL map.'],
  neg: ['Network endpoint group', 'The list of servers that a load balancer can use.'], service: ['Backend service', 'Tells the load balancer which servers to use, and how to check them.'], check: ['Health check', 'Asks each server regularly whether it still answers. The questions come from 35.191.0.0/16 and 130.211.0.0/22.'],
  bucket: ['Cloud Storage bucket', 'Stores files. Private by default. Its name must be unique in the world.'],
  account: ['Service account', 'The login of an app or a server. Attach it to the server instead of downloading a key file.'],
  secret: ['Secret', 'Keeps passwords and keys out of your code. Each value is a version. The values are not shown here.'], zone: ['Cloud DNS zone', 'Holds the DNS records of one domain.'],
};
const table = (heads, rows, none = 'None') => `<table class="rules">${heads.length && rows.length ? `<tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>` : ''}${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td class="dim">${none}</td></tr>`}</table>`;
const ruleTable = (list, none) => table(['Priority', 'Name', 'Action', 'What', 'From', 'To'], list.map((f) => [f.priority, f.name, f.allow ? 'Allow' : 'Deny', what(f), f.dir === 'ingress' ? source(f) : target(f), f.dir === 'ingress' ? target(f) : f.to.join(', ') || 'anywhere']), none);

/** What the inspector shows for one resource: facts, extra tables, and buttons as [verb, label, value]. */
export function gcpDetails(t, x, facts) {
  const nm = (id) => all(t).find((q) => q.id === id)?.name || '', access = t.roles.filter((r) => r.scope === x.id), roles = '<h3>Who has a role here</h3>' + table(['Who', 'Role'], access.map((r) => [r.who.replace(/^serviceAccount:/, ''), r.role]), 'Nobody by name. Roles on the project still count.');
  switch (x.kind) {
    case 'vpc': { const subs = t.subnets.filter((s) => s.vpc === x.id); return { body: facts({ Reach: 'global', Mode: x.auto ? 'Auto: one subnet in every region' : 'Custom: you choose the subnets' }) + '<h3>Subnets</h3>' + table(['Name', 'Region', 'Range'], subs.map((s) => [s.name, s.region, s.cidr])) + '<h3>Firewall rules</h3>' + ruleTable(t.firewalls.filter((f) => f.vpc === x.id), 'None, so nothing can get in.') + '<p class="dim">After these come two hidden rules: deny all ingress, and allow all egress.</p>', buttons: [['new', 'Add a subnet', ['subnet', { vpc: x.id }]], ['new', 'Add a firewall rule', ['fw', { vpc: x.id }]]] }; }
    case 'subnet': return { body: facts({ VPC: nm(x.vpc), Region: place(x.region), Range: x.cidr, 'Private Google Access': x.privateGoogle ? 'On' : 'Off', VMs: t.vms.filter((v) => v.subnet === x.id).map((v) => v.name).join(', ') || 'none' }), buttons: [['new', 'Add a VM', ['vm', { subnet: x.id }]]] };
    case 'fw': return { body: facts({ VPC: nm(x.vpc), Action: x.allow ? 'Allow' : 'Deny', Direction: x.dir === 'ingress' ? 'In' : 'Out', What: what(x), From: x.dir === 'ingress' ? source(x) : target(x), To: x.dir === 'ingress' ? target(x) : x.to.join(', ') || 'anywhere', Priority: x.priority, State: x.disabled ? 'Turned off' : 'On' }) + '<h3>VMs it applies to</h3>' + table([], t.vms.filter((v) => applies(x, v)).map((v) => [v.name, v.privateIp]), 'None. Check the network tags of your VMs.'), buttons: [] };
    case 'vm': return { body: facts({ State: x.state, 'Machine type': x.size, Zone: x.zone, 'Private IP': x.privateIp, 'External IP': x.publicIp || 'none', Subnet: nm(x.subnet), 'Network tags': x.tags.join(', ') || 'none', 'Service account': x.account || 'none' }) + '<h3>Firewall rules that apply</h3>' + ruleTable(t.firewalls.filter((f) => applies(f, x)), 'None, so nothing can get in.'), buttons: [x.state === 'running' ? ['stop', 'Stop'] : ['start', 'Start'], ...(x.publicIp ? [['open', 'Open in browser', `http://${x.publicIp}/`]] : []), ['from', 'Send from here']] };
    case 'ip': return { body: facts({ Address: x.address, Reach: x.region ? place(x.region) : 'global', 'Used by': t.vms.find((v) => v.ip === x.id)?.name || t.lbs.find((l) => l.fronts.some((f) => f.ip === x.id))?.name || 'nothing' }), buttons: x.address ? [['open', 'Open in browser', `http://${x.address}/`]] : [] };
    case 'lb': { const b = behind(t, x); return { body: facts({ Reach: 'global', Address: x.fronts.map((f) => `${f.address}:${f.port}`).join(', ') || 'none yet', 'Backend services': b.services.map((s) => s.name).join(', '), 'Health check': b.checks.map((c) => `HTTP :${c.port}${c.path}`).join(', ') }) + (x.matchers.length ? '<h3>Paths</h3>' + table(['Path', 'Goes to'], x.matchers.flatMap((m) => [...m.rules.map((r) => [r.paths.join(', '), nm(r.service)]), ['everything else', nm(m.service)]])) : '') + '<h3>Servers</h3>' + table(['Name', 'Address', 'State'], b.ends.map((e) => [e.name || '?', `${e.ip}:${e.port}`, t.vms.find((v) => v.id === e.vm)?.state || 'gone']), 'None, so there is nothing to send requests to.'), buttons: x.fronts.slice(0, 1).map((f) => ['open', 'Open in browser', `http://${f.address}${f.port === 80 ? '' : ':' + f.port}/`]) }; }
    case 'neg': return { body: facts({ VPC: nm(x.vpc), Zone: x.zone }) + '<h3>Servers</h3>' + table(['Name', 'Address'], x.endpoints.map((e) => [e.name, `${e.ip}:${e.port}`])), buttons: [] };
    case 'service': return { body: facts({ 'Health check': nm(x.check), 'Endpoint groups': x.negs.map(nm).join(', ') || 'none' }), buttons: [], keep: true };
    case 'check': return { body: facts({ Port: x.port, Path: x.path }), buttons: [], keep: true };
    case 'bucket': { const live = x.objects.filter((o) => o.live), old = x.objects.length - live.length; return { body: facts({ Location: x.location, 'Storage class': x.storageClass, 'Keep old versions': x.versioning ? `Yes, ${count(old, 'old copy').replace('copys', 'copies')}` : 'No', 'Public access': isPublic(t, x) ? 'Open to the world' : x.prevention ? 'Prevented' : 'None', Permissions: x.uniform ? 'IAM on the bucket' : 'IAM, and lists on single files' }) + (x.lifecycle.length ? '<h3>Lifecycle rules</h3>' + table(['What happens', 'When'], x.lifecycle.map((r) => [r.to ? `Move to ${r.to}` : r.action, [r.age !== undefined ? `after ${r.age} days` : '', r.newer ? `${count(r.newer, 'newer version')}` : ''].filter(Boolean).join(', ') || 'see JSON'])) : '') + '<h3>Files</h3>' + table(['Name', 'Size'], live.slice(0, 30).map((o) => [o.name, o.size + ' B']), 'Empty') + roles, buttons: [['cmd', 'Upload a file', `gcloud storage cp main.tf gs://${x.name}/`], ...(live.length ? [['open', 'Open a file as a stranger', `https://storage.googleapis.com/${x.name}/${live[0].name}`]] : [])] }; }
    case 'secret': return { body: '<h3>Versions</h3>' + table(['Version', 'State'], x.versions.map((v) => [v.id, v.state]), 'None, so there is no value to read.') + roles, buttons: [['cmd', 'Read the newest version', `gcloud secrets versions access latest --secret ${x.name}`]] };
    case 'account': return { body: facts({ Email: x.email, 'Shown as': x.title, State: x.disabled ? 'Turned off' : 'On' }) + '<h3>Roles</h3>' + table(['Role', 'Where'], rolesOf(t, x).map((r) => [r.role, r.scope === 'project' ? 'whole project' : r.scopeName]), 'None, so it may do nothing.'), buttons: [['new', 'Give it a role', ['grant', { account: x.id }]]] };
    case 'zone': return { body: facts({ Domain: x.domain, Type: x.private ? 'Private' : 'Public' }) + '<h3>Records</h3>' + table(['Name', 'Record'], x.records.map((r) => [r.name, `${r.type} ${r.values.join(', ')}`])), buttons: [['new', 'Add a record', ['record', { zone: x.id }]]] };
    default: return { body: facts({}), buttons: [] };
  }
}

/** Palette forms. The values match the makers in server/gcp-create.js. */
export function gcpForms(topo) {
  const pick = (k, sub = () => '') => () => topo()[k].map((r) => [r.id, r.name + sub(r)]), regions = () => Object.keys(REGION).map((r) => [r, place(r)]), vpc = ['vpc', 'VPC', 'select', pick('vpcs')];
  return {
    vpc: { title: 'VPC network', g: 'Network', f: [['name', 'Name', 'text', 'vpc-demo']] },
    subnet: { title: 'Subnet', g: 'Network', f: [vpc, ['name', 'Name', 'text', 'web'], ['region', 'Region', 'select', regions], ['cidr', 'Range', 'text', '10.0.1.0/24']] },
    ip: { title: 'External IP address', g: 'Network', f: [['name', 'Name', 'text', 'ip-demo'], ['region', 'Region', 'select', regions]] },
    zone: { title: 'DNS zone', g: 'Network', f: [['name', 'Name', 'text', 'shop-zone'], ['domain', 'Domain', 'text', 'shop.example']] },
    record: { title: 'DNS record', g: 'Network', f: [['zone', 'DNS zone', 'select', pick('zones', (z) => ` (${z.domain})`)], ['host', 'Name, without the domain', 'text', 'www'], ['value', 'IP address', 'text', () => topo().ips[0]?.address || '']] },
    vm: { title: 'Compute Engine VM', g: 'Compute', f: [['name', 'Name', 'text', 'web-1'], ['subnet', 'Subnet', 'select', pick('subnets', (s) => ` (${s.region}, ${s.cidr})`)], ['size', 'Machine type', 'select', () => ['e2-micro', 'e2-small', 'e2-medium', 'e2-standard-2'].map((s) => [s, s])], ['tags', 'Network tags. Firewall rules use them to find the VM', 'text', 'web'], ['external', 'Give it an external IP address', 'check', true], ['web', 'Install a web server at startup (startup script)', 'check', true]] },
    fw: { title: 'Firewall rule', g: 'Security', f: [vpc, ['name', 'Name', 'text', 'allow-http'], ['access', 'Action', 'select', () => [['Allow', 'Allow'], ['Deny', 'Deny']]], ['port', 'What, for example tcp:80, udp:53 or icmp', 'text', 'tcp:80'], ['from', 'From these ranges', 'text', '0.0.0.0/0'], ['tags', 'Only for VMs with this network tag. Empty means every VM', 'text', 'web'], ['priority', 'Priority, 0 to 65534. The lowest wins', 'text', '1000']] },
    account: { title: 'Service account', g: 'Security', f: [['name', 'Name, 6 to 30 characters', 'text', 'app-reader']] },
    grant: { title: 'IAM role', g: 'Security', f: [['account', 'Service account', 'select', pick('accounts')], ['role', 'Role', 'text', 'roles/storage.objectViewer'], ['where', 'Where. Pick the smallest place that works', 'select', () => [...pick('buckets', () => ' (bucket)')(), ...pick('secrets', () => ' (secret)')(), ['project', 'The whole project']]]] },
    secret: { title: 'Secret', g: 'Security', f: [['name', 'Name', 'text', 'db-password'], ['value', 'Value. Use a made-up one', 'text', 'Training-Only-1']] },
    bucket: { title: 'Storage bucket', g: 'Storage', f: [['name', 'Name (must be unique)', 'text', () => topo().account + '-files'], ['storageClass', 'Storage class', 'select', () => [['STANDARD', 'Standard: used often'], ['NEARLINE', 'Nearline: about once a month'], ['COLDLINE', 'Coldline: about once a quarter'], ['ARCHIVE', 'Archive: less than once a year']]], ['versioning', 'Keep old versions of files', 'check', true]] },
  };
}
/** Fills in the next free range for a subnet, and warns about the mistakes people make most. */
export function gcpNote(type, v, note, form, topo) {
  if (type === 'fw' && v.access === 'Allow' && /(^|[\s,])0\.0\.0\.0\/0/.test(v.from) && /^(all|tcp:(22|3389))$/.test(v.port)) note.textContent = 'This opens the port to the whole internet. For SSH and RDP, use 35.235.240.0/20, the range of Identity-Aware Proxy.';
  if (type === 'grant' && v.where === 'project') note.textContent = 'This role counts for everything in the project. A single bucket or secret is safer.';
  if (type !== 'subnet') return;
  const vpc = topo.vpcs.find((x) => x.id === v.vpc), taken = topo.subnets.filter((s) => s.vpc === v.vpc).map((s) => s.cidr); if (!vpc) return;
  if (form.dataset.vpc !== vpc.id) { form.dataset.vpc = vpc.id; v.cidr = form.elements.cidr.value = nextFree('10.0.0.0/8', [...taken, '10.0.0.0/24'], 24) || ''; }
  const hit = parseCidr(v.cidr) && topo.subnets.find((s) => s.vpc === v.vpc && overlaps(s.cidr, v.cidr)); note.textContent = hit ? `This range overlaps with subnet ${hit.name} (${hit.cidr}) in ${hit.region}. In one VPC, all ranges must differ, also across regions.` : '';
}
/** What a palette item dropped on the canvas already knows. */
export function gcpDrop(t, ids) {
  const at = (list) => t[list].find((x) => ids.includes(x.id))?.id, subnet = at('subnets');
  return { vpc: at('vpcs') || t.subnets.find((s) => s.id === subnet)?.vpc, subnet, account: at('accounts'), zone: at('zones'), where: at('buckets') || at('secrets') };
}

export const GCP_PRESETS = [
  ['Where am I', [['gcloud config list', 'The first command to run: it shows which project you are using.'], ['gcloud projects describe {{account}}', 'Name, number and state of the project.'], ['gcloud projects get-iam-policy {{account}} --flatten="bindings[].members" --format="table(bindings.role, bindings.members)"', 'Who may do what in this project.']]],
  ['Network', [['gcloud compute networks list', 'List the VPC networks.'], ['gcloud compute networks subnets list', 'Which subnet is in which region.'], ['gcloud compute firewall-rules list --format="table(name, network.basename(), direction, priority, sourceRanges.list(), targetTags.list())"', 'What is open, for whom, and in which order.'], ['gcloud compute addresses list', 'Addresses that you reserved. You pay for the ones that nothing uses.']]],
  ['Virtual machines', [['gcloud compute instances list', 'What is running, and at which address.'], ['gcloud compute instances list --filter="status=TERMINATED" --format="value(name)"', 'VMs that are stopped. Their disks still cost money.']]],
  ['Load balancing', [['gcloud compute forwarding-rules list', 'The front door: address and port.'], ['gcloud compute backend-services list', 'Which servers a load balancer uses.'], ['gcloud compute health-checks list', 'How it finds out which servers work.']]],
  ['Storage', [['gcloud storage ls', 'List buckets.'], ['gcloud storage buckets create gs://{{account}}-notes --location us-central1 --uniform-bucket-level-access', 'Make a bucket.'], ['gcloud storage cp main.tf gs://{{account}}-notes/', 'Upload a file from your project folder.'], ['gcloud storage ls -l gs://{{account}}-notes', 'See what is inside.']]],
  ['Identity', [['gcloud iam service-accounts list', 'The logins of your apps.'], ['gcloud iam service-accounts create app-reader --display-name "App reader"', 'Make a login for an app. It may do nothing until you give it a role.']]],
  ['Secrets', [['gcloud secrets list', 'Names of the secrets, without their values.'], ['gcloud secrets versions list NAME', 'Every version, and which ones can be read. Replace NAME.']]],
  ['DNS', [['gcloud dns managed-zones list', 'List your DNS zones.'], ['gcloud dns record-sets list --zone NAME', 'The records in one zone. Replace NAME.']]],
];
