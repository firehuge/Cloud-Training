// Turns the topology into SVG. Layout is automatic, so the picture always matches the account.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

const C = { net: '#8f7be8', compute: '#f08a35', storage: '#5fae4b', id: '#e0566f', ops: '#e0569f', data: '#4d7fe0', edge: '#5b9bea' };
const GLYPH = {
  vpc: [C.net, 'M5 9h14v9H5zM8 9V6h8v3'], subnet: [C.net, 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z'], igw: [C.net, 'M12 4v16M7 9l5-5 5 5M7 15l5 5 5-5'], nat: [C.net, 'M4 8h13l-3-3M20 16H7l3 3'],
  route: [C.net, 'M6 19V9a4 4 0 0 1 4-4h8M15 2l3 3-3 3'], sg: [C.id, 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z'], ec2: [C.compute, 'M7 7h10v10H7zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3'], lambda: [C.compute, 'M6 5h4l7 14h3M11 10L6 19'],
  s3: [C.storage, 'M5 6h14l-2 13H7zM5 6c0-3 14-3 14 0'], upload: [C.storage, 'M12 17V5M7 10l5-5 5 5M5 20h14'], alb: [C.net, 'M4 12h5M9 12l7-6h4M9 12h11M9 12l7 6h4'], dns: [C.edge, 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18'],
  vpce: [C.net, 'M4 12h6M14 12h6M10 8v8M14 8v8'], pcx: [C.net, 'M4 9h16M4 15h16M7 6L4 9l3 3M17 12l3 3-3 3'], rds: [C.data, 'M5 7c0-4 14-4 14 0v10c0 4-14 4-14 0zM5 7c0 4 14 4 14 0M5 12c0 4 14 4 14 0'], ddb: [C.data, 'M5 6h14v12H5zM5 10h14M5 14h14M10 6v12'],
  sqs: [C.ops, 'M4 8h4v8H4zM10 8h4v8h-4zM16 8h4v8h-4z'], sns: [C.ops, 'M5 12h5M10 12l8-6M10 12h9M10 12l8 6'], acm: [C.id, 'M7 11h10v8H7zM9 11V8a3 3 0 0 1 6 0v3'], waf: [C.id, 'M4 5h16v14H4zM4 10h16M4 15h16M12 5v5M8 10v5M16 10v5M12 15v4'],
  tgw: [C.net, 'M12 12L5 5M12 12l7-7M12 12l-7 7M12 12l7 7M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0'], iam: [C.id, 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M5 20c0-8 14-8 14 0'], rg: [C.edge, 'M4 7h6l2 2h8v10H4zM4 11h16'], vnet: [C.net, 'M8 8l-4 4 4 4M16 8l4 4-4 4M9 12h.5M12 12h.5M15 12h.5'], nic: [C.net, 'M4 8h16v8H4zM8 16v3M12 16v3M16 16v3'], vault: [C.id, 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8M12 12v8M12 16h4M12 19h3'], logs: [C.ops, 'M5 5h14M5 10h14M5 15h9M5 20h6'],
};
export const icon = (k, x, y, size = 24) => { const [c, d] = GLYPH[k] || GLYPH.vpc; return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-3 -3 30 30" aria-hidden="true"><rect x="-3" y="-3" width="30" height="30" rx="6" fill="${c}"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };

export const SUB_W = 296, CHIP_W = 134, CHIP_H = 44, GAP = 14;
export function layout(t, { showDefault = false } = {}) {
  const pos = {}, out = [], edges = [], under = [];
  const at = (id, x, y, w, h) => { pos[id] = { x: x + w / 2, y: y + h / 2, w, h, box: [x, y, x + w, y + h] }; };
  const node = (id, cls, x, y, w, h, inner, label) => { at(id, x, y, w, h); out.push(`<g class="node ${cls}" data-id="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>${inner}</g>`); };
  const chip = (id, kind, x, y, title, sub, dot, w = CHIP_W) => node(id, '', x, y, w, CHIP_H, `${icon(kind, x + 7, y + 9, 26)}<text x="${x + 40}" y="${y + 19}" font-size="12" font-weight="600">${esc(clip(title, Math.floor((w - 50) / 6.8)))}</text><text class="m" x="${x + 40}" y="${y + 34}">${esc(clip(sub, Math.floor((w - 44) / 6.7)))}</text>${dot ? `<circle cx="${x + w - 9}" cy="${y + 9}" r="4" fill="var(--${dot})"/>` : ''}`, `${kind} ${title}`);

  const used = new Set([...(t.dbs || []).map((d) => d.vpc), ...t.endpoints.map((e) => e.vpc), ...t.instances.map((i) => i.vpc), ...t.albs.map((a) => a.vpc), ...t.nats.map((n) => n.vpc), ...t.tgws.flatMap((g) => g.attachments.map((a) => a.vpc))]);
  const vpcs = t.vpcs.filter((v) => !v.isDefault || showDefault || used.has(v.id));
  const top = 108; let x = 20, y = top, rowH = 0, maxX = 0;
  for (const v of vpcs) {
    const subs = t.subnets.filter((s) => s.vpc === v.id).sort((a, b) => b.public - a.public || a.name.localeCompare(b.name) || a.cidr.localeCompare(b.cidr));
    const azs = [...new Set(subs.map((s) => s.az))].sort(), cols = Math.min(3, Math.max(1, azs.length)), w = cols * SUB_W + (cols + 1) * GAP;
    if (x > 20 && x + w > 1500) { x = 20; y += rowH + 70; rowH = 0; }
    const X = x, Y = y, igw = t.igws.find((g) => g.vpc === v.id), albs = t.albs.filter((a) => a.vpc === v.id);
    let cy = Y + 42; const slot = out.length; out.push('');
    const front = [...albs.map((a) => [a.id, 'alb', a.name, a.scheme === 'internal' ? 'internal' : a.listeners.some((l) => l.protocol === 'HTTPS') ? 'HTTPS, public' : 'internet-facing']), ...t.wafs.filter((f) => f.albs.some((a) => albs.some((q) => q.id === a))).map((f) => [f.id, 'waf', f.name, `${f.rules.length} rule${f.rules.length === 1 ? '' : 's'}`])];
    const per = Math.max(1, Math.floor((w - 10) / 200));
    for (let i = 0; i < front.length; i += per) { const row = front.slice(i, i + per); row.forEach(([id, k, a, b], j) => chip(id, k, X + w / 2 - (row.length * 200) / 2 + j * 200 + 5, cy, a, b, null, 190)); cy += CHIP_H + (i + per < front.length ? 10 : 26); }
    const colY = Array(cols).fill(cy);
    for (const s of subs) {
      const c = azs.indexOf(s.az) % cols, sx = X + GAP + c * (SUB_W + GAP), sy = colY[c];
      const items = [...t.nats.filter((n) => n.subnet === s.id).map((n) => [n.id, 'nat', n.name || 'NAT gateway', n.ip || '']), ...t.instances.filter((i) => i.subnet === s.id).map((i) => {
        const h = t.tgs.flatMap((g) => g.targets).filter((q) => q.id === i.id).map((q) => q.health);
        return [i.id, 'ec2', i.name, i.publicIp || i.privateIp, i.state !== 'running' ? 'warn' : h.includes('unhealthy') ? 'bad' : 'good'];
      }), ...t.dbs.filter((d) => d.subnet === s.id).map((d) => [d.id, 'rds', d.name, `${d.engine}:${d.port}`, d.publicAccess ? 'bad' : 'good']), ...t.endpoints.filter((e) => e.type === 'Interface' && e.subnets[0] === s.id).map((e) => [e.id, 'vpce', e.name || e.svc, `${e.svc} endpoint`])];
      const h = 36 + Math.max(items.length ? 0 : 12, Math.ceil(items.length / 2) * (CHIP_H + 8));
      node(s.id, s.public ? 'subPub' : 'subPri', sx, sy, SUB_W, h, `<text x="${sx + 10}" y="${sy + 21}" font-size="12" font-weight="600">${esc(clip(s.name || s.id, 21))}</text><text class="m" text-anchor="end" x="${sx + SUB_W - 10}" y="${sy + 21}">${esc(s.cidr)}</text>${items.length ? '' : `<text class="s" x="${sx + 10}" y="${sy + 38}">${s.public ? 'Public' : 'Private'}, ${esc(s.az)}</text>`}`, `${s.public ? 'Public' : 'Private'} subnet ${s.name || s.id} ${s.cidr}`);
      items.forEach(([id, k, title, sub, dot], i) => chip(id, k, sx + 9 + (i % 2) * (CHIP_W + 10), sy + 32 + Math.floor(i / 2) * (CHIP_H + 8), title, sub, dot));
      colY[c] += h + 12;
    }
    let py = Math.max(...colY, cy + (subs.length ? 0 : 30)) + 2, px = X + GAP;
    if (!subs.length) out.push(`<text class="s" x="${X + GAP}" y="${cy + 14}">No subnets yet. Drop one here.</text>`);
    const pill = (id, k, text) => { const pw = 34 + text.length * 6.4; if (px + pw > X + w - GAP) { px = X + GAP; py += 32; } node(id, 'pill', px, py, pw, 26, `${icon(k, px + 4, py + 4, 18)}<text x="${px + 27}" y="${py + 17}" font-size="11.5">${esc(text)}</text>`, text); px += pw + 7; };
    for (const g of t.sgs.filter((q) => q.vpc === v.id && q.name !== 'default')) pill(g.id, 'sg', clip(g.name, 20) + ports(g));
    for (const e of t.endpoints.filter((q) => q.vpc === v.id && (q.type !== 'Interface' || !q.subnets.length))) pill(e.id, 'vpce', `${{ s3: 'S3', dynamodb: 'DynamoDB' }[e.svc] || e.svc} endpoint`);
    for (const r of t.rts.filter((q) => q.vpc === v.id && (!q.main || q.routes.length > 1))) pill(r.id, 'route', clip(r.name || (r.main ? 'main routes' : r.id), 22));
    const H = py + 26 + GAP - Y; at(v.id, X, Y, w, H);
    out[slot] = `<g class="node vpcBox" data-id="${esc(v.id)}" tabindex="0" role="button" aria-label="VPC ${esc(v.name)} ${esc(v.cidr)}"><rect x="${X}" y="${Y}" width="${w}" height="${H}" rx="10"/>${icon('vpc', X + 10, Y + 9, 22)}<text x="${X + 38}" y="${Y + 25}" font-size="13" font-weight="700">${esc(clip(v.name || v.id, 24))}</text><text class="m" text-anchor="end" x="${X + w - 14}" y="${Y + 25}">${esc(v.cidr)}</text></g>`;
    pos[v.id].y = Y + 20;
    if (igw) { const gx = X + w / 2 - 15; node(igw.id, '', gx, Y - 15, 30, 30, icon('igw', gx + 2, Y - 13, 26), 'Internet gateway'); }
    x += w + 40; rowH = Math.max(rowH, H); maxX = Math.max(maxX, x - 40);
  }
  let bottom = vpcs.length ? y + rowH : top;
  if (t.tgws.length) { let gx = 40; for (const g of t.tgws) { chip(g.id, 'tgw', gx + Math.max(0, maxX / 2 - 120), bottom + 46, g.name || 'Transit gateway', `${g.attachments.length} VPCs`, null, 180); gx += 200; } bottom += 46 + CHIP_H; }

  // ----- regional services -----
  const groups = [['s3', 'S3 buckets', t.buckets.map((b) => [b.id, b.name, `${b.objects.length} object${b.objects.length === 1 ? '' : 's'}`])], ['lambda', 'Lambda functions', t.lambdas.map((f) => [f.id, f.name, f.runtime])], ['iam', 'IAM', [...t.roles.map((r) => [r.id, r.name, 'role']), ...t.users.map((u) => [u.id, u.name, 'user'])]], ['ddb', 'DynamoDB tables', t.tables.map((d) => [d.id, d.name, `${d.items} item${d.items === 1 ? '' : 's'}`])], ['rds', 'Databases outside a VPC', t.dbs.filter((d) => !pos[d.id]).map((d) => [d.id, d.name, d.engine])],
    ['sns', 'SNS topics', t.topics.map((n) => [n.id, n.name, `${n.subs.length} subscriber${n.subs.length === 1 ? '' : 's'}`])], ['sqs', 'SQS queues', t.queues.map((q) => [q.id, q.name, `${q.waiting} waiting, ${q.inFlight} in flight`, t.queues.some((o) => o.dlq === q.arn) && q.waiting + q.inFlight ? 'bad' : null])],
    ['acm', 'Certificates', t.certs.map((c) => [c.id, c.names[0], c.status === 'ISSUED' ? 'issued' : c.status.toLowerCase().replaceAll('_', ' ')])], ['waf', 'Unused web ACLs', t.wafs.filter((f) => !pos[f.id]).map((f) => [f.id, f.name, 'not attached'])], ['logs', 'CloudWatch log groups', t.logGroups.map((g) => [g.id, g.name, g.retention ? `${g.retention} days` : 'kept forever'])]].filter((g) => g[2].length);
  let rx = maxX ? maxX + 44 : 20, ry = top, low = top;
  for (const [k, title, list] of groups) {
    // A second column when the first one is longer than the networks beside it.
    if (ry > top && ry + 34 + Math.min(7, list.length) * (CHIP_H + 7) > Math.max(bottom, 640)) { rx += 290; ry = top; }
    out.push(`<text x="${rx}" y="${ry + 10}" font-size="12" font-weight="600" fill-opacity=".75">${title}</text>`); ry += 20;
    const shown = list.slice(0, 7); for (const [id, a, b, dot] of shown) { chip(id, k, rx, ry, a, b, dot, 230); ry += CHIP_H + 7; }
    if (list.length > 7) { out.push(`<text class="s" x="${rx}" y="${ry + 8}">and ${list.length - 7} more</text>`); ry += 16; } ry += 14; low = Math.max(low, ry);
  }
  const width = Math.max(groups.length ? rx + 262 : 0, maxX, 420) + 20, mid = (maxX || width) / 2;

  // ----- outside world -----
  at('internet', mid - 62, 16, 124, 40);
  out.push(`<g class="node" data-id="internet" tabindex="0" role="button" aria-label="The internet"><rect x="${mid - 62}" y="16" width="124" height="40" rx="20"/><text text-anchor="middle" x="${mid}" y="41" font-size="13" font-weight="600">Internet</text></g>`);
  t.zones.slice(0, 4).map((z) => ({ ...z, records: z.records.filter((r) => ['A', 'CNAME'].includes(r.type)) })).forEach((z, i) => chip(z.id, 'dns', mid + 92 + i * 196, 14, z.name, `${z.records.length} record${z.records.length === 1 ? '' : 's'}`, null, 186));

  // ----- lines -----
  const line = (a, b, cls = '', to = edges) => { const p = pos[a], q = pos[b]; if (!p || !q) return; const y1 = p.y + p.h / 2, y2 = q.y - q.h / 2, m = (y1 + y2) / 2; to.push(`<path class="edge ${cls}" d="M${p.x} ${y1}C${p.x} ${m} ${q.x} ${m} ${q.x} ${y2}"/>`); };
  for (const g of t.igws) if (pos[g.id]) line('internet', g.id, '', under);
  for (const a of t.albs) { const g = t.igws.find((q) => q.vpc === a.vpc); if (g && a.scheme !== 'internal') line(g.id, a.id); for (const tg of t.tgs.filter((q) => q.alb === a.id)) for (const q of tg.targets) line(a.id, q.id, q.health === 'healthy' ? 'good' : 'bad'); }
  for (const g of t.tgws) for (const a of g.attachments) { const p = pos[g.id], q = pos[a.vpc]; if (p && q) edges.push(`<path class="edge" d="M${p.x} ${p.y - p.h / 2}L${q.x} ${q.y - 20 + q.h}"/>`); }
  // Messages: topic to queue, queue to function, failed messages to the dead-letter queue.
  const flow = (a, b, cls = '') => { const p = pos[a], q = pos[b]; if (!p || !q) return; const x1 = p.box[2], x2 = q.box[2], far = Math.max(x1, x2) + 26; edges.push(x1 === x2 ? `<path class="edge flow ${cls}" d="M${x1} ${p.y}C${far} ${p.y} ${far} ${q.y} ${x2} ${q.y}"/>` : `<path class="edge flow ${cls}" d="M${p.x < q.x ? x1 : p.box[0]} ${p.y}L${p.x < q.x ? q.box[0] : x2} ${q.y}"/>`); };
  for (const n of t.topics) for (const s of n.subs) flow(n.id, (t.queues.find((q) => q.arn === s.endpoint) || t.lambdas.find((f) => f.arn === s.endpoint))?.id);
  for (const m of t.mappings) if (m.on) flow(t.queues.find((q) => q.arn === m.source)?.id, t.lambdas.find((f) => f.arn === m.fn)?.id);
  for (const q of t.queues) if (q.dlq) flow(q.id, t.queues.find((o) => o.arn === q.dlq)?.id, 'dash');
  for (const p of t.peerings) { const a = pos[p.a], b = pos[p.b]; if (a && b) edges.push(`<path class="edge ${p.state === 'active' ? '' : 'bad'}" d="M${a.x} ${a.y - 20}Q${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - 70} ${b.x} ${b.y - 20}"/>`); }
  return { svg: under.join('') + out.join('') + `<g pointer-events="none">${edges.join('')}</g>`, pos, width, height: Math.max(bottom, low, 200) + 24, empty: !vpcs.length && !groups.length };
}
function ports(g) {
  const p = [...new Set(g.ingress.map((r) => (r.proto === '-1' ? 'all' : r.proto === 'icmp' ? 'ping' : r.from === r.to ? r.from : `${r.from}-${r.to}`)))];
  return p.length ? ' :' + clip(p.slice(0, 4).join(','), 16) : ' (closed)';
}

export class Canvas {
  /** draw turns a topology into a picture. The Azure page hands in its own. */
  constructor(svg, onSelect, draw = layout) {
    this.draw = draw;
    this.svg = svg; this.onSelect = onSelect; this.known = null; this.view = null; this.auto = true; this.marks = new Map(); this.dot = null;
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const v = this.view, r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.12 : 1 / 1.12; if (v.w * k > 9000 || v.w * k < 200) return; const p = this.point(e); v.x = p.x - (p.x - v.x) * k; v.y = p.y - (p.y - v.y) * k; v.w *= k; v.h *= k; this.auto = false; this.apply(); void r; }, { passive: false });
    let drag = null;
    svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, vx: this.view?.x, vy: this.view?.y, moved: false, target: e.target.closest('.node') }; });
    addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 5) return; drag.moved = true; this.auto = false; svg.classList.add('pan'); const k = this.scale(); this.view.x = drag.vx - dx * k; this.view.y = drag.vy - dy * k; this.apply(); });
    addEventListener('pointerup', () => { if (drag && !drag.moved && drag.target) onSelect(drag.target.dataset.id); drag = null; svg.classList.remove('pan'); });
    svg.addEventListener('keydown', (e) => { const n = e.target.closest?.('.node'); if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(n.dataset.id); } });
    new ResizeObserver(() => this.auto && this.fit()).observe(svg);
  }
  scale() { const r = this.svg.getBoundingClientRect(); return Math.max(this.view.w / (r.width || 1), this.view.h / (r.height || 1)); }
  point(e) { return new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM().inverse()); }
  apply() { const v = this.view; this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); }
  fit() {
    if (!this.model) return;
    const r = this.svg.getBoundingClientRect(); if (!r.width || !r.height) return;
    // Never enlarge past 1:1, so a small network does not look like a poster.
    const w = Math.max(this.model.width, r.width / 1.15), h = Math.max(this.model.height, r.height / 1.15);
    this.auto = true; this.view = { x: (this.model.width - w) / 2, y: this.model.height < h ? 0 : 0, w, h }; this.svg.setAttribute('preserveAspectRatio', 'xMidYMin meet'); this.apply();
  }
  /** Zooms to the named nodes and the VPCs around them, so labels stay readable in a big account. */
  focus(ids, vpcs = []) {
    const b = [...ids, ...vpcs].map((i) => this.model?.pos[i]?.box).filter(Boolean), r = this.svg.getBoundingClientRect(); if (!b.length || !r.width) return;
    const x1 = Math.min(...b.map((q) => q[0])) - 24, y1 = Math.min(...b.map((q) => q[1])) - 14, x2 = Math.max(...b.map((q) => q[2])) + 24, y2 = Math.max(...b.map((q) => q[3])) + 62;
    const w = Math.max(x2 - x1, r.width / 1.15), h = Math.max(y2 - y1, r.height / 1.15);
    this.auto = false; this.view = { x: (x1 + x2 - w) / 2, y: y1, w, h }; this.apply();
  }
  clearTrace() { this.run = null; this.marks.clear(); this.dot?.remove(); this.dot = null; for (const n of this.svg.querySelectorAll('.hit-ok,.hit-no')) n.classList.remove('hit-ok', 'hit-no'); }
  render(t, opts) {
    this.model = this.draw(t, opts);
    this.svg.innerHTML = this.model.svg;
    const ids = Object.keys(this.model.pos);
    if (this.known) for (const n of this.svg.querySelectorAll('.node')) if (!this.known.has(n.dataset.id)) n.classList.add('new');
    this.known = new Set(ids); this.select(this.selected);
    // A redraw during a trace must not wipe the packet or its trail.
    for (const [id, ok] of this.marks) this.nodeOf(id)?.classList.add(ok ? 'hit-ok' : 'hit-no');
    if (this.dot) this.svg.append(this.dot);
    if (this.auto || !this.view) this.fit();
    return this.model;
  }
  nodeOf(id) { return this.svg.querySelector(`.node[data-id="${CSS.escape(id)}"]`); }
  select(id) { this.selected = id; for (const n of this.svg.querySelectorAll('.sel')) n.classList.remove('sel'); if (id) this.nodeOf(id)?.classList.add('sel'); }
  /** Moves the packet hop by hop and marks each stop green or red. */
  async animate(hops, onHop) {
    this.clearTrace();
    const run = (this.run = Symbol()), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.id = 'packet'; dot.setAttribute('r', 8); this.dot = dot;
    let prev = this.model.pos.internet;
    for (const [i, h] of hops.entries()) {
      if (this.run !== run) return;
      const p = this.model.pos[h.id] || prev;
      if (!dot.isConnected) this.svg.append(dot);
      if (!still && i && (p.x !== prev.x || p.y !== prev.y)) await new Promise((done) => {
        const t0 = performance.now(), ms = 420, from = prev;
        const tick = (now) => { const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; dot.setAttribute('cx', from.x + (p.x - from.x) * e); dot.setAttribute('cy', from.y + (p.y - from.y) * e); if (k < 1 && this.run === run) requestAnimationFrame(tick); else done(); };
        requestAnimationFrame(tick);
      });
      dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
      const n = this.nodeOf(h.id); n?.classList.remove('hit-ok'); n?.classList.add(h.ok ? 'hit-ok' : 'hit-no'); this.marks.set(h.id, h.ok);
      if (!h.ok) dot.style.fill = 'var(--bad)';
      onHop?.(i); prev = p;
      if (!still) await new Promise((r) => setTimeout(r, 130));
    }
  }
}
