// The Azure side of the page: how resources are drawn, explained and created, and which az commands to try.
import { esc, icon, clip as cut, SUB_W, CHIP_W, CHIP_H, GAP } from './canvas.js';
import { contains, nextFree, overlaps, parseCidr } from './cidr.js';

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const both = (t, a, b) => [[a, b], [b, a]].every(([x, y]) => t.vnets.find((v) => v.id === x)?.peerings.some((p) => p.to === y));
const ports = (g) => { const p = [...new Set(g.rules.filter((r) => r.allow && r.dir === 'inbound').flatMap((r) => r.ports))]; return p.length ? ' :' + cut(p.slice(0, 4).join(','), 16) : ' (closed)'; };
export const grants = (t, principal) => t.roles.filter((r) => r.principal === principal);
const ICONS = { group: 'rg', nsg: 'sg', rule: 'sg', vm: 'ec2', ip: 'dns', lb: 'alb', routes: 'route', storage: 's3', container: 's3', identity: 'iam', law: 'logs', zone: 'dns' };
export const azureIcon = (k) => ICONS[k] || k;

/** Resource groups as boxes, with their VNets, subnets and other resources inside. */
export function layoutAzure(t) {
  const pos = {}, out = [], edges = [], top = 108, COL = 200;
  const at = (id, x, y, w, h) => { pos[id] = { x: x + w / 2, y: y + h / 2, w, h, box: [x, y, x + w, y + h] }; };
  const node = (id, cls, x, y, w, h, inner, label) => { at(id, x, y, w, h); out.push(`<g class="node ${cls}" data-id="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>${inner}</g>`); };
  const chip = (id, k, x, y, title, sub, dot, w = CHIP_W) => { const n = Math.floor((w - 42) / 6.9); node(id, 'chip', x, y, w, CHIP_H, `${icon(azureIcon(k), x + 7, y + 9, 26)}<text x="${x + 40}" y="${y + 19}" font-size="12" font-weight="600">${esc(cut(title, n))}</text><text class="m" x="${x + 40}" y="${y + 34}">${esc(cut(sub, n + 1))}</text>${dot ? `<circle cx="${x + w - 9}" cy="${y + 9}" r="4" fill="var(--${dot})"/>` : ''}`, `${title} ${sub}`); };
  const box = (slot, id, cls, k, x, y, w, h, title, sub, label) => { at(id, x, y, w, h); out[slot] = `<g class="node ${cls}" data-id="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>${icon(azureIcon(k), x + 10, y + 9, 22)}<text x="${x + 38}" y="${y + 25}" font-size="13" font-weight="700">${esc(cut(title, 30))}</text><text class="m" text-anchor="end" x="${x + w - 14}" y="${y + 25}">${esc(sub)}</text></g>`; pos[id].y = y + 20; };
  let x = 20, y = top, rowH = 0, maxX = 0;
  for (const g of t.groups) {
    const mine = (l) => l.filter((r) => same(r.group, g.name)), vnets = mine(t.vnets);
    const front = [...mine(t.ips).map((p) => [p.id, 'ip', p.name, p.address || 'no address yet'])], lbs = mine(t.lbs).map((l) => [l.id, 'lb', l.name, `${l.pools.reduce((n, p) => n + t.nics.filter((c) => c.pools.includes(p.id)).length, 0)} in the pool`]);
    const homeless = t.nics.filter((n) => same(n.group, g.name) && !t.subnets.some((s) => s.id === n.subnet)).map((n) => [n.id, 'nic', n.name, 'no subnet']);
    const lost = mine(t.vms).filter((v) => !t.subnets.some((s) => s.id === v.subnet)).map((v) => [v.id, 'vm', v.name, v.state]);
    const rest = [...lost, ...homeless, ...mine(t.storage).map((s) => [s.id, 'storage', s.name, `${s.containers.length} container${s.containers.length === 1 ? '' : 's'}, ${(s.sku || '').split('_').pop()}`, s.publicBlobs ? 'warn' : null]), ...mine(t.vaults).map((v) => [v.id, 'vault', v.name, `${v.secrets.length} secret${v.secrets.length === 1 ? '' : 's'}`]),
      ...mine(t.identities).map((i) => { const r = grants(t, i.principal); return [i.id, 'identity', i.name, r.length ? r.map((q) => q.role).join(', ') : 'no roles']; }), ...mine(t.workspaces).map((w) => [w.id, 'law', w.name, `logs, ${w.retention} days`]), ...mine(t.nats).map((n) => [n.id, 'nat', n.name, 'NAT gateway']), ...mine(t.zones).map((z) => [z.id, 'zone', z.name, z.private ? 'private DNS zone' : 'DNS zone'])];
    const wide = vnets.some((v) => t.subnets.filter((s) => s.vnet === v.id).length > 1), vw = (wide ? 2 : 1) * SUB_W + (wide ? 3 : 2) * GAP, w = Math.max(vnets.length ? vw + 2 * GAP : 0, GAP + (rest.length > 1 || front.length > 1 ? 2 : 1) * (COL + GAP), 330), per = Math.floor((w - GAP) / (COL + GAP));
    if (x > 20 && x + w > 1500) { x = 20; y += rowH + 40; rowH = 0; }
    const X = x, Y = y, slot = out.length; out.push(''); let cy = Y + 46;
    const rows = (list, gap) => { for (let i = 0; i < list.length; i += per) { list.slice(i, i + per).forEach(([id, k, a, b, dot], j) => chip(id, k, X + GAP + j * (COL + GAP), cy, a, b, dot, COL)); cy += CHIP_H + (i + per < list.length ? 8 : gap); } };
    rows(front, 22); rows(lbs, 22);
    for (const v of vnets) {
      const VX = X + GAP, VY = cy, vs = out.length; out.push(''); const subs = t.subnets.filter((s) => s.vnet === v.id), colY = [cy + 42, cy + 42];
      subs.forEach((s) => {
        const c = wide ? Number(colY[1] < colY[0]) : 0, sx = VX + GAP + c * (SUB_W + GAP), sy = colY[c], g2 = t.nsgs.find((n) => n.id === s.nsg);
        const items = [...t.vms.filter((m) => m.subnet === s.id).map((m) => [m.id, 'vm', m.name, m.publicIp || m.privateIp || '', m.state === 'running' ? 'good' : 'warn']), ...t.nics.filter((n) => n.subnet === s.id && !t.vms.some((m) => m.nic === n.id)).map((n) => [n.id, 'nic', n.name, n.privateIp || ''])];
        const h = 54 + Math.ceil(items.length / 2) * (CHIP_H + 8);
        node(s.id, g2 ? 'subPri' : 'subPri subOpen', sx, sy, SUB_W, h, `<text x="${sx + 10}" y="${sy + 21}" font-size="12" font-weight="600">${esc(cut(s.name, 21))}</text><text class="m" text-anchor="end" x="${sx + SUB_W - 10}" y="${sy + 21}">${esc(s.cidr)}</text><text class="s" x="${sx + 10}" y="${sy + 38}">${esc(g2 ? 'NSG ' + cut(g2.name, 34) : 'No network security group')}</text>`, `Subnet ${s.name} ${s.cidr}`);
        items.forEach(([id, k, a, b, dot], i) => chip(id, k, sx + 9 + (i % 2) * (CHIP_W + 10), sy + 48 + Math.floor(i / 2) * (CHIP_H + 8), a, b, dot));
        colY[c] += h + 12;
      });
      if (!subs.length) out.push(`<text class="s" x="${VX + GAP}" y="${VY + 54}">No subnets yet. Drop one here.</text>`);
      const H = Math.max(...colY) + (subs.length ? 2 : 28) - VY; box(vs, v.id, 'vpcBox', 'vnet', VX, VY, w - 2 * GAP, H, v.name, v.cidrs.join(', '), `Virtual network ${v.name} ${v.cidrs.join(' ')}`); cy += H + 14;
    }
    let px = X + GAP; const pills = [...mine(t.nsgs).map((n) => [n.id, 'nsg', cut(n.name, 20) + ports(n)]), ...mine(t.routes).map((r) => [r.id, 'routes', cut(r.name, 24)])];
    for (const [id, k, text] of pills) { const pw = 34 + text.length * 6.4; if (px > X + GAP && px + pw > X + w - GAP) { px = X + GAP; cy += 32; } node(id, 'pill', px, cy, pw, 26, `${icon(azureIcon(k), px + 4, cy + 4, 18)}<text x="${px + 27}" y="${cy + 17}" font-size="11.5">${esc(text)}</text>`, text); px += pw + 7; }
    if (pills.length) cy += 26 + 14;
    rows(rest, 14);
    if (!vnets.length && !rest.length && !front.length && !lbs.length && !pills.length) { out.push(`<text class="s" x="${X + GAP}" y="${cy + 12}">Empty resource group</text>`); cy += 30; }
    const H = cy - Y; box(slot, g.id, 'groupBox', 'group', X, Y, w, H, g.name, g.location, `Resource group ${g.name}`);
    x += w + 36; rowH = Math.max(rowH, H); maxX = Math.max(maxX, x - 36);
  }
  // A network card of a VM has no picture of its own, so a trace that stops there points at the VM.
  for (const v of t.vms) if (v.nic && pos[v.id] && !pos[v.nic]) pos[v.nic] = pos[v.id];
  const width = Math.max(maxX, 420) + 20, mid = (maxX || width) / 2;
  at('internet', mid - 62, 16, 124, 40);
  out.push(`<g class="node" data-id="internet" tabindex="0" role="button" aria-label="The internet"><rect x="${mid - 62}" y="16" width="124" height="40" rx="20"/><text text-anchor="middle" x="${mid}" y="41" font-size="13" font-weight="600">Internet</text></g>`);
  const line = (a, b, cls = '') => { const p = pos[a], q = pos[b]; if (!p || !q) return; const y1 = p.y + p.h / 2, y2 = q.y - q.h / 2, m = (y1 + y2) / 2; edges.push(`<path class="edge ${cls}" d="M${p.x} ${y1}C${p.x} ${m} ${q.x} ${m} ${q.x} ${y2}"/>`); };
  for (const p of t.ips) {
    const lb = t.lbs.find((l) => l.fronts.some((f) => f.ip === p.id)), vm = t.vms.find((v) => v.ip === p.id);
    if (lb || vm) { line('internet', p.id); line(p.id, lb?.id || vm.id); }
  }
  for (const l of t.lbs) for (const n of t.nics.filter((c) => c.pools.some((p) => l.pools.some((q) => q.id === p)))) { const vm = t.vms.find((v) => v.nic === n.id); line(l.id, vm?.id || n.id, vm?.state === 'running' ? 'good' : 'bad'); }
  const drawn = new Set();
  for (const v of t.vnets) for (const p of v.peerings) { const key = [v.id, p.to].sort().join(), a = pos[v.id], b = pos[p.to]; if (!a || !b || drawn.has(key)) continue; drawn.add(key); edges.push(`<path class="edge ${both(t, v.id, p.to) ? 'good' : 'bad'}" d="M${a.x} ${a.y - 20}Q${(a.x + b.x) / 2 + (a.x === b.x ? 120 : 0)} ${Math.min(a.y, b.y) - (a.x === b.x ? 0 : 60)} ${b.x} ${b.y - 20}"/>`); }
  return { svg: out.join('') + `<g pointer-events="none">${edges.join('')}</g>`, pos, width, height: (t.groups.length ? y + rowH : 200) + 24, empty: !t.groups.length };
}

export const AZURE_KINDS = {
  group: ['Resource group', 'A folder for resources that live and die together. Deleting it deletes everything inside.'],
  vnet: ['Virtual network', 'Your private network in one region. Its subnets can span every zone there. Pick a range that does not overlap with networks you want to connect later.'],
  subnet: ['Subnet', 'A slice of the virtual network. Azure keeps five addresses in every subnet.'],
  nsg: ['Network security group', 'Firewall rules for a subnet or a network card. The lowest priority number is read first, and the first match decides.'],
  nic: ['Network card', 'Connects a virtual machine to a subnet.'], ip: ['Public IP address', 'An address that the internet can reach. A Standard address stays closed until an NSG allows the traffic.'],
  vm: ['Virtual machine', 'The simulator does not boot it: it reads custom_data to work out what the server would be running.'],
  lb: ['Load balancer', 'Spreads connections over the servers in its backend pool, and skips the ones that fail the health probe.'],
  routes: ['Route table', 'Your own routes for a subnet. They win over the routes Azure adds by itself.'], nat: ['NAT gateway', 'Lets private servers start connections to the internet, while nobody outside can start one to them.'],
  storage: ['Storage account', 'Holds blobs, files, queues and tables. Its name is part of a web address, so it must be unique in the world.'],
  vault: ['Key Vault', 'Keeps secrets, keys and certificates out of your code. The values are not shown here.'],
  identity: ['Managed identity', 'An account for an app, with no password for you to look after.'], law: ['Log Analytics workspace', 'Collects logs from many resources, so you can query them in one place.'], zone: ['DNS zone', 'Holds the DNS records of one domain.'],
};
const table = (head, rows, none) => `<table class="rules">${head.length ? `<tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>` : ''}${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length || 1}" class="dim">${none}</td></tr>`}</table>`;
const ruleRows = (l) => l.map((r) => [r.priority, r.name, r.allow ? 'Allow' : 'Deny', r.proto === '*' ? 'Any' : r.proto.toUpperCase(), r.ports.join(', '), r.dir === 'inbound' ? r.from.join(', ') : r.to.join(', ')]);

/** What the inspector shows for one resource: facts, extra tables, and buttons as [verb, label, value]. */
export function azureDetails(t, x, facts) {
  const nm = (id) => Object.values(t).filter(Array.isArray).flat().find((q) => q?.id === id)?.name || '', where = { Group: x.group, Region: x.location }, access = t.roles.filter((r) => r.scope === x.id);
  const roles = access.length ? '<h3>Who has a role here</h3>' + table(['Who', 'Role'], access.map((r) => [r.who, r.role])) : '';
  switch (x.kind) {
    case 'group': { const inside = Object.values(t).filter(Array.isArray).flat().filter((r) => r?.kind && !['group', 'subnet'].includes(r.kind) && same(r.group, x.name)); return { body: facts({ Region: x.location, Resources: inside.length }) + table(['Name', 'Type'], inside.map((r) => [r.name, AZURE_KINDS[r.kind]?.[0] || r.kind]), 'Nothing in this group yet.') + roles, buttons: [['new', 'Add a virtual network', ['vnet', { group: x.id }]]] }; }
    case 'vnet': return { body: facts({ ...where, Range: x.cidrs.join(', '), Subnets: t.subnets.filter((s) => s.vnet === x.id).length }) + (x.peerings.length ? '<h3>Peerings</h3>' + table(['With', 'State'], x.peerings.map((p) => [nm(p.to) || p.to, both(t, x.id, p.to) ? 'Connected' : 'Only this side'])) : ''), buttons: [['new', 'Add a subnet', ['subnet', { vnet: x.id }]]] };
    case 'subnet': return { body: facts({ Network: nm(x.vnet), Range: x.cidr, NSG: nm(x.nsg) || 'none', 'Route table': nm(x.routes) || 'default', 'NAT gateway': nm(x.nat) }), buttons: [] };
    case 'nsg': return { body: facts({ ...where, 'Used by': [...t.subnets, ...t.nics].filter((s) => s.nsg === x.id).map((s) => s.name).join(', ') || 'nothing' }) + ['inbound', 'outbound'].map((d) => `<h3>${d === 'inbound' ? 'Inbound' : 'Outbound'} rules</h3>` + table(['No.', 'Name', '', 'Protocol', 'Port', d === 'inbound' ? 'From' : 'To'], ruleRows(x.rules.filter((r) => r.dir === d)), 'None of your own. The default rules decide.')).join('') + '<details><summary>Default rules</summary>' + table(['No.', 'Name', '', 'Protocol', 'Port', 'From / to'], ruleRows(x.defaults)) + '</details>', buttons: [['new', 'Add rule', ['rule', { nsg: x.id }]]] };
    case 'nic': return { body: facts({ ...where, Subnet: nm(x.subnet), 'Private IP': x.privateIp, 'Public IP': nm(x.ip), NSG: nm(x.nsg) || 'none' }), buttons: [] };
    case 'ip': return { body: facts({ ...where, Address: x.address, Name: x.fqdn, SKU: x.sku, 'Used by': t.nics.find((n) => n.ip === x.id)?.name || t.lbs.find((l) => l.fronts.some((f) => f.ip === x.id))?.name || 'nothing' }), buttons: x.address ? [['open', 'Open in browser', `http://${x.address}/`]] : [] };
    case 'vm': { const nic = t.nics.find((n) => n.id === x.nic); return { body: facts({ ...where, State: x.state, Size: x.size, System: x.os, 'Private IP': x.privateIp, 'Public IP': x.publicIp || 'none', 'Network card': nic?.name, 'NSG on the card': nm(nic?.nsg) || 'none', 'NSG on the subnet': nm(t.subnets.find((s) => s.id === x.subnet)?.nsg) || 'none', Identities: x.identities.map(nm).join(', ') }), buttons: [x.state === 'running' ? ['stop', 'Stop (deallocate)'] : ['start', 'Start'], ...(x.publicIp ? [['open', 'Open in browser', `http://${x.publicIp}/`]] : []), ['from', 'Send from here']] }; }
    case 'lb': return { body: facts({ ...where, SKU: x.sku, 'Public IP': x.fronts.map((f) => nm(f.ip)).filter(Boolean).join(', '), Probe: x.probes.map((p) => `${p.protocol} ${p.port}${p.path || ''}`).join(', ') }) + '<h3>Rules</h3>' + table(['Name', 'Port', 'To port'], x.rules.map((r) => [r.name, r.port, r.backPort]), 'None, so it listens on nothing.') + '<h3>Backend pool</h3>' + table([], t.nics.filter((n) => n.pools.some((p) => x.pools.some((q) => q.id === p))).map((n) => { const v = t.vms.find((m) => m.nic === n.id); return [v?.name || n.name, v?.state || 'no VM']; }), 'Empty, so there is nothing to send requests to.'), buttons: x.fronts.map((f) => t.ips.find((p) => p.id === f.ip)?.address).filter(Boolean).slice(0, 1).map((a) => ['open', 'Open in browser', `http://${a}/`]) };
    case 'routes': return { body: facts(where) + '<h3>Routes</h3>' + table(['Destination', 'Next hop'], x.routes.map((r) => [r.dest, r.hop + (r.ip ? ' ' + r.ip : '')]), 'None'), buttons: [] };
    case 'storage': { const files = x.containers.flatMap((c) => c.blobs.map((b) => [c.name, b])); return { body: facts({ ...where, Redundancy: x.sku, 'Access tier': x.accessTier, 'HTTPS only': x.httpsOnly ? 'Yes' : 'No', 'Public blobs': x.publicBlobs ? 'Allowed' : 'Not allowed', Versioning: x.versioning ? 'On' : 'Off' }) + '<h3>Containers</h3>' + table(['Name', 'Public access', 'Blobs'], x.containers.map((c) => [c.name, c.access, c.blobs.length]), 'None yet.') + (files.length ? '<h3>Blobs</h3>' + table(['Blob', 'Size'], files.slice(0, 30).map(([c, b]) => [`${c}/${b.name}`, b.size + ' B'])) : '') + roles, buttons: [['new', 'Add a container', ['container', { storage: x.id }]], ...(files.length ? [['open', 'Open a blob as a stranger', `https://${x.name}.blob.core.windows.net/${files[0][0]}/${files[0][1].name}`]] : [])] }; }
    case 'vault': return { body: facts({ ...where, Permissions: x.rbac ? 'Azure roles' : 'Access policies', 'Purge protection': x.purge ? 'On' : 'Off' }) + '<h3>Secrets</h3>' + table(['Name', 'Versions'], x.secrets.map((s) => [s.name, s.versions]), 'None yet.') + roles, buttons: [['cmd', 'Add a secret', `az keyvault secret set --vault-name ${x.name} -n my-secret --value change-me --query id -o tsv`]] };
    case 'identity': { const r = grants(t, x.principal); return { body: facts({ ...where, 'Principal ID': x.principal, 'Client ID': x.client }) + '<h3>Roles</h3>' + table(['Role', 'Where'], r.map((q) => [q.role, q.scopeName]), 'None, so it may do nothing.'), buttons: [] }; }
    case 'law': return { body: facts({ ...where, 'Keeps logs for': x.retention + ' days', SKU: x.sku }), buttons: [] };
    default: return { body: facts(where), buttons: [] };
  }
}

/** Palette forms. The values match the makers in server/azure-create.js. */
export function azureForms(topo) {
  const pick = (k, sub = () => '') => () => topo()[k].map((r) => [r.id, r.name + sub(r)]), group = ['group', 'Resource group', 'select', pick('groups')];
  return {
    group: { title: 'Resource group', g: 'Start here', f: [['name', 'Name', 'text', 'rg-demo']] },
    vnet: { title: 'Virtual network', g: 'Network', f: [group, ['name', 'Name', 'text', 'vnet-demo'], ['cidr', 'Range', 'text', '10.0.0.0/16']] },
    subnet: { title: 'Subnet', g: 'Network', f: [['vnet', 'Virtual network', 'select', pick('vnets', (v) => ` (${v.cidrs[0]})`)], ['name', 'Name', 'text', 'web'], ['cidr', 'Range', 'text', '10.0.1.0/24'], ['nsg', 'Network security group', 'select', () => [['', 'None yet'], ...pick('nsgs')()]]] },
    nsg: { title: 'Network security group', g: 'Security', f: [group, ['name', 'Name', 'text', 'nsg-web']] },
    rule: { title: 'NSG rule', g: 'Security', f: [['nsg', 'Network security group', 'select', pick('nsgs')], ['name', 'Name', 'text', 'allow-http'], ['priority', 'Priority, 100 to 4096. The lowest is read first', 'text', '200'], ['access', 'Action', 'select', () => [['Allow', 'Allow'], ['Deny', 'Deny']]], ['port', 'Port', 'text', '80'], ['from', 'From (a range, or a tag such as Internet)', 'text', 'Internet']] },
    vault: { title: 'Key Vault', g: 'Security', f: [group, ['name', 'Name (must be unique)', 'text', () => 'kv-' + topo().account.slice(0, 8)]] },
    identity: { title: 'Managed identity', g: 'Security', f: [group, ['name', 'Name', 'text', 'id-app']] },
    storage: { title: 'Storage account', g: 'Storage', f: [group, ['name', 'Name (must be unique, letters and numbers)', 'text', () => 'st' + topo().account.slice(0, 8)]] },
    container: { title: 'Blob container', g: 'Storage', f: [['storage', 'Storage account', 'select', pick('storage')], ['name', 'Name', 'text', 'files']] },
  };
}

/** Fills in the next free range for a subnet, and warns about networks that could never be joined. */
export function azureNote(type, v, n, form, topo) {
  if (type === 'vnet') { const hit = topo.vnets.find((q) => q.cidrs.some((c) => overlaps(c, v.cidr))); if (hit) n.textContent = `This overlaps with ${hit.name} (${hit.cidrs.join(', ')}). Azure allows it, but you could never peer the two.`; }
  if (type === 'subnet') {
    const net = topo.vnets.find((q) => q.id === v.vnet), taken = topo.subnets.filter((s) => s.vnet === v.vnet).map((s) => s.cidr); if (!net) return;
    if (form.dataset.vnet !== net.id) { form.dataset.vnet = net.id; v.cidr = form.elements.cidr.value = nextFree(net.cidrs[0], taken, Math.max(24, parseCidr(net.cidrs[0]).prefix)) || ''; }
    n.textContent = taken.some((c) => overlaps(c, v.cidr)) ? 'This range overlaps with another subnet in the network.' : parseCidr(v.cidr) && !net.cidrs.some((c) => contains(c, v.cidr)) ? `This range is outside ${net.name} (${net.cidrs.join(', ')}).` : '';
  }
}
/** What a palette item dropped on the canvas already knows. */
export function azureDrop(t, ids, type) {
  const at = (list) => t[list].find((x) => ids.includes(x.id))?.id, subnet = t.subnets.find((s) => ids.includes(s.id));
  return { group: at('groups'), vnet: at('vnets') || subnet?.vnet, nsg: at('nsgs') || (type === 'rule' ? subnet?.nsg : undefined), storage: at('storage') };
}

export const AZURE_PRESETS = [
  ['Where am I', [['az account show -o table', 'The first command to run: it shows which subscription you are using.'], ['az group list -o table', 'List your resource groups.'], ['az resource list -o table', 'Everything in the subscription, in one list.']]],
  ['Network', [['az network vnet list --query "[].{name:name, group:resourceGroup, range:addressSpace.addressPrefixes[0]}" -o table', 'List the virtual networks.'], ['az network nsg list --query "[].{name:name, group:resourceGroup}" -o table', 'List the network security groups.'], ['az network public-ip list --query "[].{name:name, address:ipAddress, sku:sku.name}" -o table', 'Which addresses can the internet see?']]],
  ['Virtual machines', [['az vm list -d --query "[].{name:name, state:powerState, private:privateIps, public:publicIps}" -o table', 'What is running, and at which address.'], ['az vm list -d --query "[?powerState!=\'VM running\'].name" -o tsv', 'VMs that are not running. Their disks still cost money.']]],
  ['Storage', [['az storage account list --query "[].{name:name, sku:sku.name, public:allowBlobPublicAccess}" -o table', 'List storage accounts, and see which ones allow public files.'], ['az storage container list --account-name NAME --auth-mode login -o table', 'List the containers. Replace NAME.']]],
  ['Identity', [['az identity list --query "[].{name:name, principal:principalId}" -o table', 'List managed identities.'], ['az role assignment list --all --query "[].{role:roleDefinitionName, principal:principalId, scope:scope}" -o table', 'Who may do what, and where.']]],
  ['Key Vault', [['az keyvault list --query "[].{name:name, group:resourceGroup}" -o table', 'List vaults.'], ['az keyvault secret list --vault-name NAME --query "[].name" -o tsv', 'Names of the secrets, without their values. Replace NAME.']]],
  ['Logs', [['az monitor log-analytics workspace list --query "[].{name:name, days:retentionInDays}" -o table', 'Log workspaces, and how long they keep logs.']]],
];
