// The Oracle Cloud side of the page: how resources are drawn, explained and created, and which oci commands to try.
import { esc, icon, clip as cut, SUB_W, CHIP_W, CHIP_H, GAP } from './canvas.js';
import { nextFree, overlaps, parseCidr } from './cidr.js';

const ICONS = { vcn: 'vpc', subnet: 'subnet', sl: 'sg', nsg: 'sg', instance: 'ec2', lb: 'alb', bucket: 's3', vault: 'vault', secret: 'vault', compartment: 'iam', user: 'iam', group: 'iam', policy: 'iam', igw: 'igw', nat: 'nat', sgw: 'nat', rt: 'rt' };
export const ociIcon = (k) => ICONS[k] || k;
const all = (t) => Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind);
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const nm = (t, id) => all(t).find((q) => q.id === id)?.name || '';
const what = (r) => (r.ports?.length ? `${r.proto}:${r.ports.join(',')}` : r.proto || 'all');
const listsOf = (t, s) => t.securityLists.filter((l) => (s.securityLists?.length ? s.securityLists.includes(l.id) : l.id === t.vcns.find((v) => v.id === s.vcn)?.defaultSecurityList));
const isPublic = (b) => b.access && b.access !== 'NoPublicAccess';

export function layoutOci(t) {
  const pos = {}, out = [], edges = [], W = 2 * SUB_W + 3 * GAP, COL = 200;
  const at = (id, x, y, w, h) => { pos[id] = { x: x + w / 2, y: y + h / 2, w, h, box: [x, y, x + w, y + h] }; };
  const node = (id, cls, x, y, w, h, inner, label) => { at(id, x, y, w, h); out.push(`<g class="node ${cls}" data-id="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>${inner}</g>`); };
  const chip = (id, k, x, y, title, sub, dot, w = CHIP_W) => { const n = Math.floor((w - 42) / 6.9); node(id, 'chip', x, y, w, CHIP_H, `${icon(ociIcon(k), x + 7, y + 9, 26)}${'<text x="' + (x + 40) + '" y="' + (y + 19) + '" font-size="12" font-weight="600">'}${esc(cut(title, n))}</text><text class="m" x="${x + 40}" y="${y + 34}">${esc(cut(sub, n + 1))}</text>${dot ? `<circle cx="${x + w - 9}" cy="${y + 9}" r="4" fill="var(--${dot})"/>` : ''}`, `${title} ${sub}`); };
  const front = t.lbs.map((l) => [l.id, 'lb', l.name, l.address || 'no address']);
  const rest = [
    ...t.compartments.map((c) => [c.id, 'compartment', c.name, 'compartment']),
    ...t.buckets.map((b) => [b.id, 'bucket', b.name, `${count(b.objects.length, 'file')}, ${isPublic(b) ? 'public' : 'private'}`, isPublic(b) ? 'warn' : null]),
    ...t.vaults.map((v) => [v.id, 'vault', v.name, 'vault']), ...t.secrets.map((s) => [s.id, 'secret', s.name, nm(t, s.vault) || 'secret']),
    ...t.users.map((u) => [u.id, 'user', u.name, 'user']), ...t.groups.map((g) => [g.id, 'group', g.name, 'group']), ...t.policies.map((p) => [p.id, 'policy', p.name, count(p.statements.length, 'statement')]),
    ...t.instances.filter((v) => !t.subnets.some((s) => s.id === v.subnet)).map((v) => [v.id, 'instance', v.name, v.state]),
  ];
  const total = Math.max(W, t.vcns.length * (W + 36) - 36), per = Math.max(1, Math.floor(total / COL));
  let y = 108;
  const rows = (list) => { list.forEach(([id, k, a, b, dot], i) => chip(id, k, 20 + (i % per) * COL, y + Math.floor(i / per) * (CHIP_H + 10), a, b, dot, COL - 14)); if (list.length) y += Math.ceil(list.length / per) * (CHIP_H + 10) + 16; };
  rows(front);
  let low = y;
  t.vcns.forEach((v, n) => {
    const X = 20 + n * (W + 36), slot = out.length; out.push(''); const subs = t.subnets.filter((s) => s.vcn === v.id), colY = [y + 42, y + 42];
    subs.forEach((s) => {
      const c = Number(colY[1] < colY[0]), sx = X + GAP + c * (SUB_W + GAP), sy = colY[c], vms = t.instances.filter((m) => m.subnet === s.id), h = 54 + Math.ceil(vms.length / 2) * (CHIP_H + 8);
      node(s.id, s.public ? 'subPub' : 'subPri', sx, sy, SUB_W, h, `<text x="${sx + 10}" y="${sy + 21}" font-size="12" font-weight="600">${esc(cut(s.name, 21))}</text><text class="m" text-anchor="end" x="${sx + SUB_W - 10}" y="${sy + 21}">${esc(s.cidr)}</text><text class="s" x="${sx + 10}" y="${sy + 38}">${s.public ? 'public subnet' : 'private subnet'}</text>`, `Subnet ${s.name} ${s.cidr}`);
      vms.forEach((m, i) => chip(m.id, 'instance', sx + 9 + (i % 2) * (CHIP_W + 10), sy + 48 + Math.floor(i / 2) * (CHIP_H + 8), m.name, m.publicIp || m.privateIp, m.state === 'running' ? 'good' : 'warn'));
      colY[c] += h + 12;
    });
    if (!subs.length) out.push(`<text class="s" x="${X + GAP}" y="${y + 54}">No subnets yet. Drop one here.</text>`);
    let cy = Math.max(...colY) + (subs.length ? 2 : 28), px = X + GAP;
    const pills = [...t.routeTables.filter((r) => r.vcn === v.id).map((r) => [r.id, 'rt', r.name]), ...t.gateways.filter((g) => g.vcn === v.id).map((g) => [g.id, g.kind, g.name]), ...t.securityLists.filter((l) => l.vcn === v.id).map((l) => [l.id, 'sl', l.name]), ...t.nsgs.filter((g) => g.vcn === v.id).map((g) => [g.id, 'nsg', g.name])];
    for (const [id, k, name] of pills) { const text = cut(name, 22), pw = 34 + text.length * 6.4; if (px > X + GAP && px + pw > X + W - GAP) { px = X + GAP; cy += 32; } node(id, 'pill', px, cy, pw, 26, `${icon(ociIcon(k), px + 4, cy + 4, 18)}<text x="${px + 27}" y="${cy + 17}" font-size="11.5">${esc(text)}</text>`, name); px += pw + 7; }
    cy += 26 + 12; const H = cy - y; at(v.id, X, y, W, H); pos[v.id].y = y + 20;
    out[slot] = `<g class="node vpcBox" data-id="${esc(v.id)}" tabindex="0" role="button" aria-label="${esc('VCN ' + v.name)}"><rect x="${X}" y="${y}" width="${W}" height="${H}" rx="10"/>${icon('vpc', X + 10, y + 9, 22)}<text x="${X + 38}" y="${y + 25}" font-size="13" font-weight="700">${esc(cut(v.name, 40))}</text><text class="m" text-anchor="end" x="${X + W - 14}" y="${y + 25}">${esc(v.cidr || '')}</text></g>`;
    low = Math.max(low, cy);
  });
  y = low + (t.vcns.length ? 24 : 0); rows(rest);
  const any = t.vcns.length || rest.length || front.length, width = (any ? total : 420) + 40, mid = width / 2;
  at('internet', mid - 62, 16, 124, 40);
  out.push(`<g class="node" data-id="internet" tabindex="0" role="button" aria-label="The internet"><rect x="${mid - 62}" y="16" width="124" height="40" rx="20"/><text text-anchor="middle" x="${mid}" y="41" font-size="13" font-weight="600">Internet</text></g>`);
  const line = (a, b, cls = '') => { const p = pos[a], q = pos[b]; if (!p || !q) return; const y1 = p.y + p.h / 2, y2 = q.y - q.h / 2, m = (y1 + y2) / 2; edges.push(p.y === q.y ? `<path class="edge ${cls}" d="M${p.x + p.w / 2} ${p.y}H${q.x - q.w / 2}"/>` : `<path class="edge ${cls}" d="M${p.x} ${y1}C${p.x} ${m} ${q.x} ${m} ${q.x} ${y2}"/>`); };
  for (const v of t.instances) if (v.publicIp) line('internet', v.id);
  for (const l of t.lbs) {
    if (!l.private) line('internet', l.id);
    for (const set of l.sets) for (const b of set.backends) { const vm = t.instances.find((v) => v.privateIp === b.ip); if (vm) line(l.id, vm.id, vm.state === 'running' ? 'good' : 'bad'); }
  }
  return { svg: out.join('') + `<g pointer-events="none">${edges.join('')}</g>`, pos, width, height: (any ? y : 200) + 24, empty: !any };
}

export const OCI_KINDS = {
  vcn: ['Virtual cloud network', 'Your private network in one region. It gets a default route table, a default security list and a default DHCP set.'],
  subnet: ['Subnet', 'A range of addresses inside a VCN. Oracle Cloud keeps three addresses in every subnet: the network address, the default gateway and the broadcast address.'],
  igw: ['Internet gateway', 'Lets a public subnet reach the internet, when a route sends 0.0.0.0/0 to it.'],
  nat: ['NAT gateway', 'Lets a private subnet start connections to the internet, without letting the internet start them.'],
  sgw: ['Service gateway', 'Reaches Oracle services such as Object Storage without going over the internet.'],
  rt: ['Route table', 'Says where traffic for a range goes next.'],
  sl: ['Security list', 'A firewall on the subnet. It only allows. Anything not allowed is dropped.'],
  nsg: ['Network security group', 'A firewall on the network card of a server or load balancer. It only allows, and it is checked together with the security lists.'],
  instance: ['Compute instance', 'A virtual server in one availability domain. The simulator does not boot it: it reads the startup script to work out what the server would be running.'],
  lb: ['Load balancer', 'Takes requests at one address and spreads them over the backends that pass the health check.'],
  bucket: ['Object Storage bucket', 'Stores files. Private unless you change its access type. The name is unique inside the namespace.'],
  vault: ['Vault', 'Holds encryption keys.'],
  secret: ['Secret', 'A password or key, encrypted with a vault key. The value is not shown here.'],
  compartment: ['Compartment', 'A folder for resources. Policies can be limited to one compartment.'],
  user: ['User', 'A person who signs in. A user may do nothing until a group and a policy allow it.'],
  group: ['Group', 'Users who share the same permissions.'],
  policy: ['Policy', 'Statements such as "Allow group developers to manage all-resources in compartment dev".'],
};
const table = (heads, rows, none = 'None') => `<table class="rules">${heads.length && rows.length ? `<tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>` : ''}${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td class="dim">${none}</td></tr>`}</table>`;
const ruleRows = (rules) => rules.map((r) => [what(r), r.dir === 'egress' ? (r.destination || 'anywhere') : (r.source || 'anywhere'), r.stateless ? 'stateless' : 'stateful']);

export function ociDetails(t, x, facts) {
  switch (x.kind) {
    case 'vcn': return { body: facts({ Range: (x.cidrs || [x.cidr]).join(', '), Compartment: nm(t, x.compartment) || 'root' }) + '<h3>Subnets</h3>' + table(['Name', 'Range'], t.subnets.filter((s) => s.vcn === x.id).map((s) => [s.name, s.cidr])) + '<h3>Gateways</h3>' + table(['Name', 'Type'], t.gateways.filter((g) => g.vcn === x.id).map((g) => [g.name, g.type]), 'None, so nothing reaches the internet.'), buttons: [['new', 'Add a subnet', ['subnet', { vcn: x.id }]], ['new', 'Add an internet gateway', ['igw', { vcn: x.id }]]] };
    case 'subnet': return { body: facts({ VCN: nm(t, x.vcn), Range: x.cidr, 'Public IP addresses': x.public ? 'Allowed' : 'Not allowed', 'Security lists': listsOf(t, x).map((l) => l.name).join(', ') || 'none' }) + '<h3>Instances</h3>' + table(['Name', 'Private IP', 'Public IP'], t.instances.filter((v) => v.subnet === x.id).map((v) => [v.name, v.privateIp, v.publicIp || 'none'])), buttons: [['new', 'Add an instance', ['instance', { subnet: x.id }]]] };
    case 'sl': return { body: facts({ VCN: nm(t, x.vcn) }) + '<h3>Ingress</h3>' + table(['What', 'From', 'Type'], ruleRows(x.ingress), 'Nothing is allowed in.') + '<h3>Egress</h3>' + table(['What', 'To', 'Type'], ruleRows(x.egress), 'Nothing is allowed out.'), buttons: [] };
    case 'nsg': return { body: facts({ VCN: nm(t, x.vcn) }) + '<h3>Rules</h3>' + table(['What', 'Where', 'Direction'], x.rules.map((r) => [what(r), r.dir === 'egress' ? (r.destination || '') : (r.source || ''), r.dir]), 'No rules, so this group allows nothing.'), buttons: [] };
    case 'igw': case 'nat': case 'sgw': return { body: facts({ VCN: nm(t, x.vcn), Type: x.type, State: x.enabled ? 'Enabled' : 'Disabled' }), buttons: [] };
    case 'rt': return { body: facts({ VCN: nm(t, x.vcn) }) + '<h3>Routes</h3>' + table(['Destination', 'Target'], x.rules.map((r) => [r.dest, nm(t, r.target) || r.target]), 'No routes.'), buttons: [] };
    case 'instance': return { body: facts({ State: x.state, Shape: x.shape, 'Availability domain': x.ad, 'Private IP': x.privateIp, 'Public IP': x.publicIp || 'none', Subnet: nm(t, x.subnet), 'Network security groups': x.nsgs.map((id) => nm(t, id)).join(', ') || 'none' }), buttons: [x.state === 'running' ? ['stop', 'Stop'] : ['start', 'Start'], ...(x.publicIp ? [['open', 'Open in browser', `http://${x.publicIp}/`]] : []), ['from', 'Send from here']] };
    case 'lb': return { body: facts({ Address: x.address || 'none', Private: x.private ? 'Yes' : 'No', Listeners: x.listeners.map((l) => `${l.protocol} :${l.port}`).join(', ') || 'none' }) + '<h3>Backends</h3>' + table(['Set', 'Address', 'Port'], x.sets.flatMap((s) => s.backends.map((b) => [s.name, b.ip, String(b.port)])), 'None, so there is nothing to send requests to.'), buttons: x.address && !x.private ? [['open', 'Open in browser', `http://${x.address}/`]] : [] };
    case 'bucket': return { body: facts({ Access: isPublic(x) ? x.access : 'Private', 'Storage tier': x.tier, Versioning: x.versioning ? 'On' : 'Off', Namespace: t.namespace }) + '<h3>Files</h3>' + table(['Name', 'Size'], x.objects.slice(0, 30).map((o) => [o.name, o.size + ' B']), 'Empty'), buttons: [['cmd', 'Upload a file', `oci os object put --bucket-name ${x.name} --file main.tf --force`]] };
    case 'vault': return { body: facts({ Type: x.type }) + '<h3>Secrets</h3>' + table(['Name'], t.secrets.filter((s) => s.vault === x.id).map((s) => [s.name])), buttons: [['new', 'Add a secret', ['secret', { vault: x.id }]]] };
    case 'secret': return { body: facts({ Vault: nm(t, x.vault), State: x.state }), buttons: [['cmd', 'Read the value', `oci secrets secret-bundle get --secret-id ${x.id} --query 'data."secret-bundle-content".content' --raw-output`]] };
    case 'compartment': return { body: facts({ Description: x.description, Parent: nm(t, x.parent) || 'root' }), buttons: [] };
    case 'user': return { body: facts({ Email: x.email || 'none' }), buttons: [] };
    case 'group': return { body: facts({}), buttons: [] };
    case 'policy': return { body: '<h3>Statements</h3>' + table(['Statement'], x.statements.map((s) => [s])), buttons: [] };
    default: return { body: facts({}), buttons: [] };
  }
}

export function ociForms(topo) {
  const pick = (k, sub = () => '') => () => topo()[k].map((r) => [r.id, r.name + sub(r)]), vcn = ['vcn', 'VCN', 'select', pick('vcns')];
  return {
    compartment: { title: 'Compartment', g: 'Identity', f: [['name', 'Name', 'text', 'dev'], ['description', 'Description', 'text', 'Development']] },
    vcn: { title: 'VCN', g: 'Network', f: [['name', 'Name', 'text', 'vcn-demo'], ['cidr', 'Range', 'text', '10.0.0.0/16']] },
    subnet: { title: 'Subnet', g: 'Network', f: [vcn, ['name', 'Name', 'text', 'web'], ['cidr', 'Range', 'text', '10.0.1.0/24'], ['private', 'Private: no public IP addresses', 'check', false]] },
    igw: { title: 'Internet gateway', g: 'Network', f: [vcn, ['name', 'Name', 'text', 'internet-gateway']] },
    sl: { title: 'Security list rule', g: 'Security', f: [vcn, ['port', 'TCP port to allow in', 'text', '80'], ['from', 'From this range', 'text', '0.0.0.0/0']] },
    nsg: { title: 'Network security group', g: 'Security', f: [vcn, ['name', 'Name', 'text', 'nsg-web']] },
    instance: { title: 'Compute instance', g: 'Compute', f: [['name', 'Name', 'text', 'web-1'], ['subnet', 'Subnet', 'select', pick('subnets', (s) => ` (${s.cidr})`)], ['shape', 'Shape', 'select', () => ['VM.Standard.E2.1.Micro', 'VM.Standard.E4.Flex', 'VM.Standard.E5.Flex'].map((s) => [s, s])], ['public', 'Give it a public IP address', 'check', true], ['web', 'Install a web server at startup', 'check', true]] },
    bucket: { title: 'Bucket', g: 'Storage', f: [['name', 'Name', 'text', 'notes']] },
    vault: { title: 'Vault', g: 'Security', f: [['name', 'Name', 'text', 'vault-demo']] },
    secret: { title: 'Secret', g: 'Security', f: [['vault', 'Vault', 'select', pick('vaults')], ['name', 'Name', 'text', 'db-password'], ['value', 'Value. Use a made-up one', 'text', 'Training-Only-1']] },
    user: { title: 'User', g: 'Identity', f: [['name', 'Name', 'text', 'alex']] },
    group: { title: 'Group', g: 'Identity', f: [['name', 'Name', 'text', 'developers']] },
    policy: { title: 'Policy', g: 'Identity', f: [['name', 'Name', 'text', 'dev-policy'], ['group', 'Group', 'select', pick('groups')], ['compartment', 'Compartment', 'select', () => [['tenancy', 'The whole tenancy'], ...pick('compartments')()]]] },
  };
}

export function ociNote(type, v, note, form, topo) {
  if (type === 'sl' && /(^|[\s,])0\.0\.0\.0\/0/.test(v.from || '') && /^(22|3389)$/.test(String(v.port))) note.textContent = 'This opens the port to the whole internet. Use a range you trust instead.';
  if (type === 'policy' && v.compartment === 'tenancy') note.textContent = 'This policy counts for the whole tenancy. A single compartment is safer.';
  if (type !== 'subnet') return;
  const net = topo.vcns.find((x) => x.id === v.vcn), taken = topo.subnets.filter((s) => s.vcn === v.vcn).map((s) => s.cidr); if (!net) return;
  if (form.dataset.vcn !== net.id) { form.dataset.vcn = net.id; v.cidr = form.elements.cidr.value = nextFree(net.cidr, taken, 24) || ''; }
  const hit = parseCidr(v.cidr) && topo.subnets.find((s) => s.vcn === v.vcn && overlaps(s.cidr, v.cidr));
  note.textContent = hit ? `This range overlaps with subnet ${hit.name} (${hit.cidr}).` : '';
}

export function ociDrop(t, ids) {
  const at = (list) => t[list].find((x) => ids.includes(x.id))?.id, subnet = at('subnets');
  return { vcn: at('vcns') || t.subnets.find((s) => s.id === subnet)?.vcn, subnet, vault: at('vaults'), compartment: at('compartments'), group: at('groups') };
}

export const OCI_PRESETS = [
  ['Where am I', [['oci iam region list --output table', 'The regions. You are signed in to your own simulated tenancy.'], ['oci iam compartment list --compartment-id-in-subtree true --all', 'The compartments in the tenancy.']]],
  ['Network', [['oci network vcn list --compartment-id {{account}}', 'List the VCNs.'], ['oci network subnet list --compartment-id {{account}}', 'The subnets and their ranges.'], ['oci network security-list list --compartment-id {{account}}', 'The security lists.'], ['oci network nsg list --compartment-id {{account}}', 'The network security groups.']]],
  ['Compute', [['oci compute instance list --compartment-id {{account}}', 'What is running.']]],
  ['Load balancing', [['oci lb load-balancer list --compartment-id {{account}}', 'The load balancers, their listeners and backends.']]],
  ['Storage', [['oci os ns get', 'Your Object Storage namespace.'], ['oci os bucket list --compartment-id {{account}}', 'List buckets.'], ['oci os object put --bucket-name notes --file main.tf --force', 'Upload a file from your project folder.']]],
  ['Vault', [['oci kms management vault list --compartment-id {{account}}', 'The vaults.'], ['oci vault secret list --compartment-id {{account}}', 'Names of the secrets, without their values.']]],
  ['Identity', [['oci iam user list', 'The users.'], ['oci iam group list', 'The groups.'], ['oci iam policy list --compartment-id {{account}}', 'The policies.']]],
];
