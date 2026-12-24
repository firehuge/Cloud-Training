import { inCidr, parseCidr } from '../public/cidr.js';
import { decide, denialMessage } from './iam-eval.js';

// Pure functions over the topology object: no AWS calls here, so every rule can be unit tested.
const CLIENT_IP = '198.51.100.24';           // the simulated visitor (TEST-NET-2 documentation range)
const ALLOW_ALL = '0.0.0.0/0';

export function routeTableFor(t, subnetId) {
  const s = t.subnets.find((x) => x.id === subnetId);
  return t.rts.find((r) => r.subnets.includes(subnetId)) || t.rts.find((r) => r.vpc === s?.vpc && r.main) || null;
}
export function lookupRoute(rt, ip) {
  return (rt?.routes || []).filter((r) => r.dest && parseCidr(r.dest) && inCidr(ip, r.dest))
    .sort((a, b) => parseCidr(b.dest).prefix - parseCidr(a.dest).prefix)[0] || null;
}
export function isPublicSubnet(t, subnetId) {
  return !!routeTableFor(t, subnetId)?.routes.some((r) => r.dest === ALLOW_ALL && r.target.startsWith('igw-') && r.state !== 'blackhole');
}
const portMatch = (r, proto, port) => (r.proto === '-1' || r.proto === proto) && (r.proto === '-1' || proto === 'icmp' || r.from == null || r.from === -1 || (port >= r.from && port <= r.to));

/** Security groups are allow lists: one matching rule in any attached group is enough. */
export function sgAllows(t, sgIds, dir, { proto, port, ip, peerSgs = [], prefixLists = [] }) {
  for (const id of sgIds) {
    const g = t.sgs.find((x) => x.id === id);
    for (const r of g?.[dir] || []) {
      if (portMatch(r, proto, port) && (r.cidrs.some((c) => inCidr(ip, c)) || r.sgs.some((s) => peerSgs.includes(s)) || (r.prefixLists || []).some((p) => prefixLists.includes(p)))) return { allow: true, sg: id };
    }
  }
  return { allow: false };
}
const PROTO_NUM = { tcp: '6', udp: '17', icmp: '1' };
/** Network ACLs are read in rule-number order and the first match decides. */
export function naclDecision(t, subnetId, egress, { proto, port, ip }) {
  const n = t.nacls.find((x) => x.subnets.includes(subnetId));
  if (!n) return { allow: true, id: null, rule: 'default' };
  for (const e of n.entries.filter((x) => x.egress === egress).sort((a, b) => a.num - b.num)) {
    if (!(e.proto === '-1' || e.proto === PROTO_NUM[proto]) || !inCidr(ip, e.cidr)) continue;
    if (e.proto !== '-1' && proto !== 'icmp' && e.from != null && (port < e.from || port > e.to)) continue;
    return { allow: e.allow, id: n.id, rule: e.num >= 32767 ? '*' : e.num };
  }
  return { allow: false, id: n.id, rule: '*' };
}
function naclReturn(t, subnetId, egress, proto, ip) {
  // Replies go to the caller's ephemeral port. Checking both ends catches rules that open only part of the range.
  for (const port of [1024, 49152, 65535]) { const d = naclDecision(t, subnetId, egress, { proto, port, ip }); if (!d.allow) return d; }
  return { allow: true };
}

/** Which ports have something listening. Worked out from user_data, because the simulator does not boot real machines. */
export function listeningPorts(i) {
  if (i.listen) return i.listen;
  const tag = i.tags?.['sim:listen'];
  if (tag) return tag.split(/[ ,]+/).map(Number).filter(Boolean);
  const u = i.userData || '', ports = [22];
  if (/\b(nginx|httpd|apache2|caddy)\b/i.test(u)) { ports.push(80); if (/listen\s+443|mod_ssl|ssl_certificate/i.test(u)) ports.push(443); }
  for (const m of u.matchAll(/http\.server\s+(\d+)|--port[= ](\d+)|\blisten\s+(\d+)|PORT=(\d+)/gi)) ports.push(Number(m.slice(1).find(Boolean)));
  return [...new Set(ports)];
}
export function pageOf(i) {
  const u = i.userData || '';
  const here = /<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\1\s*$/m.exec(u.replace(/^(.*cat\s*)(>+\s*\S*\.html)\s*(<<-?\s*\S+)/m, '$1$3'));
  const echo = /echo\s+(['"])([\s\S]*?)\1\s*(?:\|\s*(?:sudo\s+)?tee\s+|>+\s*)\S*\.html/.exec(u);
  const html = here && /html/i.test(u) ? here[2] : echo?.[2];
  return (html || `<h1>It works!</h1><p>Served by <b>$(hostname)</b></p>`)
    .replaceAll(/\$\(hostname(?: -f)?\)|\$HOSTNAME|\$\{HOSTNAME\}/g, `ip-${(i.privateIp || '').replaceAll('.', '-')}.ec2.internal`);
}
const serves = (i, urlPath) => ['/', '/index.html'].includes(urlPath) || (i.userData || '').includes(urlPath.split('/').filter(Boolean).pop() || '\0');

function subnetIp(t, subnetId) { const c = parseCidr(t.subnets.find((s) => s.id === subnetId)?.cidr || '10.0.0.0/24'); return [24, 16, 8, 0].map((s) => Math.floor((c.base + 5) / 2 ** s) % 256).join('.'); }

/** The health an AWS load balancer would report for one target, with the same reason wording. */
export function targetHealth(t, alb, tg, target) {
  if (!alb) return { health: 'unused', reason: 'Target group is not configured to receive traffic from the load balancer' };
  if (tg.type === 'lambda') return { health: 'healthy', reason: '' };
  const i = t.instances.find((x) => x.id === target.id || x.privateIp === target.id);
  if (!i) return { health: 'unhealthy', reason: 'Request timed out', kind: 'timeout' };
  if (i.state !== 'running') return { health: 'unused', reason: 'Target is in the stopped state' };
  const port = tg.hc.port === 'traffic-port' ? target.port : Number(tg.hc.port);
  const from = alb.subnets[0], src = subnetIp(t, from);
  const path = reach(t, { srcIp: src, srcSubnet: from, srcSgs: alb.sgs, inst: i, proto: 'tcp', port });
  if (path.code) return { health: 'unhealthy', reason: path.code === 'refused' ? 'Health checks failed' : 'Request timed out', kind: path.code };
  const matcher = tg.hc.matcher;
  if (tg.hc.protocol.startsWith('HTTP') && !serves(i, tg.hc.path) && !matches(404, matcher)) return { health: 'unhealthy', reason: 'Health checks failed with these codes: [404]', kind: 'http' };
  if (tg.hc.protocol.startsWith('HTTP') && serves(i, tg.hc.path) && !matches(200, matcher)) return { health: 'unhealthy', reason: 'Health checks failed with these codes: [200]', kind: 'http' };
  return { health: 'healthy', reason: '' };
}
const matches = (code, m) => m.split(',').some((p) => { const [a, b] = p.split('-').map(Number); return b ? code >= a && code <= b : code === a; });

/** Sender-to-instance checks inside AWS. Returns the hops plus a failure code: timeout, refused or null. */
function reach(t, { srcIp, srcSubnet = null, srcSgs = [], srcEgress = !!srcSgs.length, inst, proto, port, dstIp }) {
  const hops = [], flows = [], what = proto === 'icmp' ? 'ICMP' : `${proto.toUpperCase()} ${port}`;
  const flow = (action) => flows.push({ eni: inst.eni, src: srcIp, dst: inst.privateIp, sport: proto === 'icmp' ? 0 : 49152 + (port % 1000), dport: proto === 'icmp' ? 0 : port, proto, action });
  const fail = (hop, code = 'timeout') => { hops.push({ ...hop, ok: false }); if (code === 'timeout' && hop.where === 'dest') flow('REJECT'); return { hops, flows, code }; };
  const crosses = srcSubnet !== inst.subnet;
  if (srcEgress) {
    const g = sgAllows(t, srcSgs, 'egress', { proto, port, ip: inst.privateIp, peerSgs: inst.sgs });
    if (!g.allow) return fail({ id: srcSgs[0], title: 'Security group, outbound', detail: `No outbound rule on the sender's security group allows ${what} to ${inst.privateIp}.`, fix: `aws ec2 authorize-security-group-egress --group-id ${srcSgs[0]} --protocol ${proto} --port ${port} --cidr ${inst.privateIp}/32` });
  }
  if (crosses) {
    if (srcSubnet) {
      const o = naclDecision(t, srcSubnet, true, { proto, port, ip: inst.privateIp });
      if (!o.allow) return fail({ id: srcSubnet, title: 'Network ACL, leaving the sender subnet', detail: `${o.id} rule ${o.rule} denies ${what} outbound.` });
      const back = naclReturn(t, srcSubnet, false, proto, inst.privateIp);
      if (!back.allow) return fail({ id: srcSubnet, title: 'Network ACL, reply coming back', detail: `${back.id} rule ${back.rule} blocks the reply on ports 1024-65535. Network ACLs keep no memory of connections, so replies need their own rule.` });
    }
    const d = naclDecision(t, inst.subnet, false, { proto, port, ip: srcIp });
    if (!d.allow) return fail({ id: inst.subnet, where: 'dest', title: 'Network ACL, inbound', detail: `${d.id} rule ${d.rule} denies ${what} from ${srcIp}.`, fix: `aws ec2 create-network-acl-entry --network-acl-id ${d.id} --ingress --rule-number 90 --protocol ${proto} --port-range From=${port},To=${port} --cidr-block 0.0.0.0/0 --rule-action allow` });
    hops.push({ id: inst.subnet, ok: true, title: 'Network ACL, inbound', detail: `${d.id || 'The default network ACL'} allows ${what} (rule ${d.rule}).` });
  }
  const s = sgAllows(t, inst.sgs, 'ingress', { proto, port, ip: srcIp, peerSgs: srcSgs });
  if (!s.allow) return fail({ id: inst.id, where: 'dest', title: 'Security group, inbound', detail: `No rule on ${sgNames(t, inst.sgs)} allows ${what} from ${srcSgs.length ? sgNames(t, srcSgs) + ' or ' : ''}${srcIp}. Traffic that is not allowed is dropped without a reply, so the sender just waits.`, fix: `aws ec2 authorize-security-group-ingress --group-id ${inst.sgs[0]} --protocol ${proto} --port ${proto === 'icmp' ? -1 : port} ${srcSgs.length ? `--source-group ${srcSgs[0]}` : '--cidr 0.0.0.0/0'}` });
  hops.push({ id: inst.id, ok: true, title: 'Security group, inbound', detail: `${sgNames(t, [s.sg])} allows ${what}. Security groups remember connections, so the reply is allowed automatically.` });
  if (crosses) {
    const back = naclReturn(t, inst.subnet, true, proto, srcIp);
    if (!back.allow) return fail({ id: inst.subnet, title: 'Network ACL, reply going out', detail: `${back.id} rule ${back.rule} blocks the reply on ports 1024-65535. Network ACLs keep no memory of connections, so the outbound side needs an ephemeral port rule.`, fix: `aws ec2 create-network-acl-entry --network-acl-id ${back.id} --egress --rule-number 90 --protocol tcp --port-range From=1024,To=65535 --cidr-block 0.0.0.0/0 --rule-action allow` });
  }
  if (inst.state !== 'running') return fail({ id: inst.id, title: inst.name, detail: `The instance is ${inst.state}, so nothing answers.`, fix: `aws ec2 start-instances --instance-ids ${inst.id}` });
  flow('ACCEPT');
  if (proto === 'tcp' && !listeningPorts(inst).includes(port)) return fail({ id: inst.id, title: `${inst.name}, port ${port}`, detail: `The network path is open, but nothing on the instance listens on port ${port} (listening: ${listeningPorts(inst).join(', ')}). The operating system answers with a reset.`, note: inst.listen ? undefined : 'The simulator reads listening ports from user_data. Install a web server there, or tag the instance sim:listen=8080.' }, 'refused');
  hops.push({ id: inst.id, ok: true, title: inst.name, detail: proto === 'icmp' ? 'Replies to the ping.' : `Something is listening on port ${port}.` });
  return { hops, flows, code: null };
}
const sgNames = (t, ids) => ids.map((id) => t.sgs.find((g) => g.id === id)?.name || id).join(', ');

const ERR = {
  timeout: ['ERR_CONNECTION_TIMED_OUT', 'took too long to respond.'],
  refused: ['ERR_CONNECTION_REFUSED', 'refused to connect.'],
  dns: ['ERR_NAME_NOT_RESOLVED', 'server IP address could not be found.'],
};

/** Resolve a name the way the client would. Returns {ip|alb|bucket|external} or null. */
export function resolveName(t, host, fromVpc) {
  const seen = [];
  let name = host.toLowerCase().replace(/\.$/, '');
  for (let depth = 0; depth < 6; depth++) {
    const alb = t.albs.find((a) => a.dns?.toLowerCase() === name);
    if (alb) return { alb, via: seen };
    const db = (t.dbs || []).find((d) => d.host && d.host === name); if (db) return { db, via: seen };
    let m = /^(s3|dynamodb|sqs|sns|secretsmanager|kms|sts|lambda|logs|ssm|events|monitoring)(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.exec(name);
    if (m) return { api: m[1], via: seen };
    m = /^(.+)\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.exec(name);
    if (m) return { bucket: m[1], via: seen };
    m = /^(.+)\.s3-website[.-][a-z0-9-]+\.amazonaws\.com$/.exec(name);
    if (m) return { bucket: m[1], website: true, via: seen };
    const zones = t.zones.filter((z) => (name === z.name || name.endsWith('.' + z.name)) && (z.private ? fromVpc && z.vpcs.includes(fromVpc) : true))
      .sort((a, b) => b.name.length - a.name.length || b.private - a.private);
    const z = zones[0];
    if (!z) return { missing: 'zone', name, via: seen };
    const of = (n) => z.records.filter((r) => r.name.toLowerCase() === n && ['A', 'CNAME'].includes(r.type));
    const rec = of(name)[0] || of('*.' + name.split('.').slice(1).join('.'))[0];
    if (!rec) return { missing: 'record', name, zone: z, via: seen };
    seen.push({ zone: z, rec });
    if (rec.alias) { name = rec.alias.toLowerCase().replace(/^dualstack\./, ''); continue; }
    if (rec.type === 'CNAME') { name = rec.values[0].replace(/\.$/, '').toLowerCase(); continue; }
    return { ip: rec.values[0], via: seen };
  }
  return { missing: 'loop', name, via: seen };
}

export function parseTarget(text, protocol = 'tcp', port) {
  const s = String(text || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s) || !/^\d+\.\d+\.\d+\.\d+$/.test(s)) {
    let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : `http${Number(port) === 443 ? 's' : ''}://${s}`); } catch { return null; }
    const https = u.protocol === 'https:';
    return { host: u.hostname, path: u.pathname, query: u.search.slice(1), https, port: Number(u.port) || (/^https?:/i.test(s) ? (https ? 443 : 80) : Number(port) || 80), proto: /^https?:/i.test(s) ? 'tcp' : protocol, web: protocol === 'tcp' };
  }
  return { host: s, path: '/', https: Number(port) === 443, port: Number(port) || 80, proto: protocol, web: protocol === 'tcp' && [80, 443, 8080].includes(Number(port) || 80) };
}

let robin = 0;
/** Follows one request through the account. Every hop says what was checked, and the first failure stops the packet. */
export function trace(t, { from = 'internet', to, protocol = 'tcp', port, at }, depth = 0) {
  const target = parseTarget(to, protocol, port), hops = [], flows = [];
  if (!target) return { ok: false, code: 'Not a valid address', hops, flows, page: null };
  const src = from === 'internet' ? null : t.instances.find((i) => i.id === from);
  if (from !== 'internet' && !src) return { ok: false, code: 'Unknown sender', hops, flows, page: null };
  const add = (h) => hops.push({ ok: true, ...h });
  const end = (kind, extra = {}) => ({ ok: false, code: ERR[kind][0], message: `${target.host} ${ERR[kind][1]}`, status: 0, hops, flows, page: null, target, tls: target.tls || null, ...extra });
  const http = (status, reason, page) => ({ ok: status < 400, code: `${status} ${reason}`, status, hops, flows, page, target, tls: target.tls || null });
  const stop = (h, kind, extra) => { hops.push({ ...h, ok: false }); return end(kind, extra); };

  add({ id: src ? src.id : 'internet', title: src ? src.name : 'Visitor on the internet', detail: src ? `Sends from ${src.privateIp}.` : `A browser at ${CLIENT_IP} opens ${target.host}${target.path}.` });
  if (src && src.state !== 'running') return stop({ id: src.id, title: src.name, detail: `The sender is ${src.state}.` }, 'timeout');

  // ----- 1. name resolution -----
  let dst = /^\d+\.\d+\.\d+\.\d+$/.test(target.host) ? { ip: target.host, via: [] } : resolveName(t, target.host, src?.vpc);
  for (const v of dst.via) add({ id: v.zone.id, title: `Route 53, zone ${v.zone.name}`, detail: `${v.rec.name} ${v.rec.alias ? 'A (alias)' : v.rec.type} answers ${v.rec.alias || v.rec.values.join(', ')}.` });
  if (dst.missing) {
    if (src && dst.missing === 'zone' && !t.zones.some((z) => target.host.endsWith(z.name))) dst = { external: true, ip: '203.0.113.80' };
    else {
      const what = dst.missing === 'record' ? `Zone ${dst.zone.name} exists, but has no A or CNAME record for ${dst.name}.` : dst.missing === 'loop' ? 'The records point at each other in a loop.' : `No ${src ? '' : 'public '}hosted zone in this account covers ${dst.name}.`;
      return stop({ id: dst.zone?.id || 'internet', title: 'DNS lookup', detail: what, note: 'Create a hosted zone for the domain, then an A record (alias for a load balancer) for the name.' }, 'dns');
    }
  }

  // ----- 2. AWS services -----
  if (dst.api === 's3' && target.path.length > 1) { const [, b, ...k] = target.path.split('/'); dst = { ...dst, api: undefined, bucket: b }; target.path = '/' + k.join('/'); }
  if (dst.bucket || dst.api) {
    if (target.https) target.tls = { ok: true, name: target.host, issuer: 'Amazon' };
    if (src) return awsCall(t, { src, dst, target, hops, flows, add, end, http });
    if (dst.api) return failHttp(hops, http, { id: 'internet', title: `AWS ${dst.api} endpoint`, detail: 'The endpoint answers, but every call has to be signed with AWS credentials and a browser has none.', note: 'Send the request from an instance that has an IAM role, or use the AWS CLI.' }, 403, 'MissingAuthenticationToken');
    return s3(t, dst, target, add, http, hops, stop);
  }

  // ----- 3. load balancer -----
  if (dst.alb || t.albs.some((a) => a.dns === target.host)) {
    const alb = dst.alb || t.albs.find((a) => a.dns === target.host);
    return throughAlb(t, { alb, src, target, hops, flows, add, stop, end, http, depth, from, at });
  }

  // ----- 4. database -----
  if (dst.db) {
    const d = dst.db, connected = () => ({ ...http(200, 'Connected', null), ok: true });
    if (!d.subnet) return stop({ id: d.id, title: d.name, detail: 'The database has no subnet group in this account.' }, 'timeout');
    if (target.port !== d.port) add({ id: d.id, title: 'DNS lookup', detail: `${target.host} answers, but this ${d.engine} database listens on port ${d.port}, not ${target.port}.` });
    if (src) {
      add({ id: d.id, title: 'DNS lookup', detail: `Inside the VPC the endpoint name answers with the private address ${d.privateIp}.` });
      const p = privatePath(t, src, d, hops); if (p) return end(p);
      const r = reach(t, { srcIp: src.privateIp, srcSubnet: src.subnet, srcSgs: src.sgs, inst: d, proto: target.proto, port: target.port });
      hops.push(...r.hops); flows.push(...r.flows); return r.code ? end(r.code) : connected();
    }
    if (!d.publicAccess) return stop({ id: d.id, title: 'DNS lookup', detail: `Publicly accessible is off, so the name only answers with the private address ${d.privateIp}. The internet cannot reach that, which is what you want for a database.` }, 'timeout');
    add({ id: d.id, title: 'DNS lookup', detail: `Publicly accessible is on, so the name answers with the public address ${d.publicIp}.` });
    const gate = publicEntry(t, d.vpc, [d.subnet], hops); if (gate) return end(gate);
    const r = reach(t, { srcIp: CLIENT_IP, inst: d, proto: target.proto, port: target.port }); hops.push(...r.hops); flows.push(...r.flows);
    return r.code ? end(r.code) : connected();
  }

  // ----- 5. straight to an address -----
  const pub = t.instances.find((i) => i.publicIp === dst.ip), priv = t.instances.find((i) => i.privateIp === dst.ip && src && linked(t, src.vpc, i.vpc)) || t.instances.find((i) => i.privateIp === dst.ip);
  if (src && priv) {
    const p = privatePath(t, src, priv, hops);
    if (p) return end(p);
    const r = reach(t, { srcIp: src.privateIp, srcSubnet: src.subnet, srcSgs: src.sgs, inst: priv, proto: target.proto, port: target.port });
    hops.push(...r.hops); flows.push(...r.flows);
    return r.code ? end(r.code) : finish(priv, target, http);
  }
  if (src) {
    const e = egress(t, src, { ip: dst.ip, port: target.port, proto: target.proto }, hops, flows);
    if (e) return end(e);
    if (!pub) { add({ id: 'internet', title: 'The internet', detail: `${target.host} answers. The path out of the VPC works.` }); return http(200, 'OK', { title: target.host, html: `<h1>${target.host.replace(/[<>&]/g, '')}</h1><p>The internet is reachable from ${src.id}.</p>` }); }
  }
  if (!pub) {
    const detail = priv ? `${dst.ip} is a private address (${priv.name}). Private addresses cannot be reached from the internet. The instance needs a public IP, or a load balancer in front.` : `No running instance in this account has the address ${dst.ip}.`;
    return stop({ id: priv?.id || 'internet', title: 'Find the destination', detail }, 'timeout');
  }
  const gate = publicEntry(t, pub.vpc, [pub.subnet], hops);
  if (gate) return end(gate);
  const r = reach(t, { srcIp: src ? src.publicIp || natIp(t, src) || CLIENT_IP : CLIENT_IP, inst: pub, proto: target.proto, port: target.port });
  hops.push(...r.hops); flows.push(...r.flows);
  return r.code ? end(r.code) : finish(pub, target, http);
}
const natIp = (t, src) => { const r = lookupRoute(routeTableFor(t, src.subnet), '203.0.113.80'); return t.nats.find((n) => n.id === r?.target)?.ip; };

function finish(i, target, http) {
  if (target.proto !== 'tcp') return http(200, target.proto === 'icmp' ? 'Reply received' : 'Delivered', null);
  if (!target.web || target.port === 22) return http(200, 'Connected', null);
  if (!serves(i, target.path)) return http(404, 'Not Found', { title: '404 Not Found', html: '<h1>404 Not Found</h1>', servedBy: i.name });
  return http(200, 'OK', { title: target.host, html: pageOf(i), servedBy: i.name });
}

/** Internet gateway attached, and the subnet's route table sends 0.0.0.0/0 to it. */
function publicEntry(t, vpcId, subnetIds, hops) {
  const igw = t.igws.find((g) => g.vpc === vpcId);
  if (!igw) { hops.push({ ok: false, id: vpcId, title: 'Internet gateway', detail: 'This VPC has no internet gateway attached, so nothing outside can reach it.', fix: `aws ec2 attach-internet-gateway --vpc-id ${vpcId} --internet-gateway-id igw-...` }); return 'timeout'; }
  hops.push({ ok: true, id: igw.id, title: 'Internet gateway', detail: `${igw.id} is attached and maps the public address to the private one.` });
  const bad = subnetIds.find((s) => !lookupRoute(routeTableFor(t, s), CLIENT_IP)?.target.startsWith('igw-'));
  if (bad) {
    const rt = routeTableFor(t, bad);
    hops.push({ ok: false, id: bad, title: 'Route table', detail: `${rt?.id || 'The route table'} for this subnet has no 0.0.0.0/0 route to the internet gateway, so replies cannot leave. That makes it a private subnet.`, fix: `aws ec2 create-route --route-table-id ${rt?.id} --destination-cidr-block 0.0.0.0/0 --gateway-id ${igw.id}` });
    return 'timeout';
  }
  hops.push({ ok: true, id: subnetIds[0], title: 'Route table', detail: `${routeTableFor(t, subnetIds[0])?.id} has 0.0.0.0/0 pointing at ${igw.id}, so this is a public subnet.` });
  return null;
}

const gatewayFor = (t, src, svc) => (svc && t.endpoints.find((e) => e.type !== 'Interface' && e.svc === svc && e.vpc === src.vpc && e.rts.includes(routeTableFor(t, src.subnet)?.id))) || null;
/** From an instance out to the internet, or to an AWS service (svc). */
function egress(t, src, { ip, port, proto, svc }, hops, flows) {
  const bad = (h) => { hops.push({ ...h, ok: false }); return 'timeout'; };
  const flow = (action) => flows.push({ eni: src.eni, src: src.privateIp, dst: ip, sport: 50112, dport: proto === 'icmp' ? 0 : port, proto, action });
  const lists = (t.prefixLists || []).filter((p) => svc && p.name.endsWith('.' + svc)).map((p) => p.id);
  if (!sgAllows(t, src.sgs, 'egress', { proto, port, ip, prefixLists: lists }).allow) { flow('REJECT'); return bad({ id: src.id, title: 'Security group, outbound', detail: `No outbound rule allows ${proto} ${port} to ${ip}.` }); }
  hops.push({ ok: true, id: src.id, title: 'Security group, outbound', detail: `Allows ${proto} ${port} out.` });
  const rt = routeTableFor(t, src.subnet);
  const gw = gatewayFor(t, src, svc);
  const o = naclDecision(t, src.subnet, true, { proto, port, ip });
  if (!o.allow) { flow('REJECT'); return bad({ id: src.subnet, title: 'Network ACL, outbound', detail: `${o.id} rule ${o.rule} denies it.` }); }
  const back = naclReturn(t, src.subnet, false, proto, ip);
  if (!back.allow) return bad({ id: src.subnet, title: 'Network ACL, reply coming back', detail: `${back.id} rule ${back.rule} blocks the reply on ports 1024-65535. Network ACLs keep no memory of connections.` });
  flow('ACCEPT');
  if (gw) {
    hops.push({ ok: true, id: src.subnet, title: 'Route table', detail: `${rt.id} sends the ${SVC[svc] || svc} prefix list to ${gw.id}.` });
    hops.push({ ok: true, id: gw.id, title: 'Gateway endpoint', detail: `Carries ${SVC[svc] || svc} traffic inside the AWS network. No internet gateway, no NAT gateway and no charge.` }); return null;
  }
  const r = lookupRoute(rt, ip);
  if (!r) return bad({ id: src.subnet, title: 'Route table', detail: `${rt?.id} has no route to ${ip}. This subnet has no way out.`, note: ['s3', 'dynamodb'].includes(svc) ? `For ${SVC[svc]} you do not need internet access. Add a gateway endpoint to this route table: it is free and private.` : svc ? 'Add an interface endpoint for this service, or a route to a NAT gateway.' : 'A public subnet needs 0.0.0.0/0 to an internet gateway. A private subnet needs it to a NAT gateway.', fix: ['s3', 'dynamodb'].includes(svc) ? `aws ec2 create-vpc-endpoint --vpc-id ${src.vpc} --service-name com.amazonaws.us-east-1.${svc} --route-table-ids ${rt?.id}` : undefined });
  if (r.state === 'blackhole') return bad({ id: src.subnet, title: 'Route table', detail: `The ${r.dest} route points at ${r.target}, which no longer exists (blackhole).` });
  if (r.target.startsWith('igw-')) {
    if (!src.publicIp) return bad({ id: src.id, title: 'Public address', detail: 'The route goes to the internet gateway, but this instance has no public IP, so the gateway cannot translate it.', note: 'Give it a public or Elastic IP, or move it behind a NAT gateway.' });
    hops.push({ ok: true, id: r.target, title: 'Internet gateway', detail: `Leaves as ${src.publicIp}.` });
    return null;
  }
  if (r.target.startsWith('nat-')) {
    const n = t.nats.find((x) => x.id === r.target);
    if (!n || !isPublicSubnet(t, n.subnet)) return bad({ id: r.target, title: 'NAT gateway', detail: 'The NAT gateway is missing, or is in a subnet with no route to an internet gateway. A NAT gateway has to live in a public subnet.' });
    hops.push({ ok: true, id: n.id, title: 'NAT gateway', detail: `Leaves as ${n.ip}. Replies come back, but nobody outside can start a connection.` });
    const igw = t.igws.find((g) => g.vpc === src.vpc);
    if (igw) hops.push({ ok: true, id: igw.id, title: 'Internet gateway', detail: 'Carries the translated traffic out.' });
    return null;
  }
  return bad({ id: src.subnet, title: 'Route table', detail: `The best route (${r.dest}) goes to ${r.target}, which does not lead to the internet here.` });
}

const linked = (t, a, b) => a === b || t.peerings.some((p) => p.state === 'active' && [p.a, p.b].includes(a) && [p.a, p.b].includes(b)) || t.tgws.some((g) => [a, b].every((v) => g.attachments.some((x) => x.vpc === v)));
/** Private routing between two instances: local, peering or transit gateway, checked in both directions. */
function privatePath(t, src, dst, hops) {
  const bad = (h) => { hops.push({ ...h, ok: false }); return 'timeout'; };
  const out = routeTableFor(t, src.subnet), r = lookupRoute(out, dst.privateIp);
  if (!r) return bad({ id: src.subnet, title: 'Route table, sender side', detail: `${out?.id} has no route to ${dst.privateIp}.`, note: 'VPCs are isolated by default. Join them with VPC peering or a transit gateway, then add routes on both sides.' });
  if (r.target === 'local') {
    if (src.vpc !== dst.vpc) return bad({ id: src.vpc, title: 'Route table', detail: 'The address belongs to another VPC, but this VPC uses the same range, so the packet stays local. Overlapping ranges cannot be connected.' });
    hops.push({ ok: true, id: src.subnet, title: 'Route table', detail: `${r.dest} is local, so every subnet in the VPC can reach it.` });
    return null;
  }
  const isTgw = r.target.startsWith('tgw-'), isPcx = r.target.startsWith('pcx-');
  if (!isTgw && !isPcx) return bad({ id: src.subnet, title: 'Route table, sender side', detail: `The best route (${r.dest}) goes to ${r.target}, which does not lead to ${dst.privateIp}.`, note: 'Add a more specific route to the peering connection or transit gateway.' });
  if (isPcx) {
    const p = t.peerings.find((x) => x.id === r.target);
    if (p?.state !== 'active' || ![p.a, p.b].includes(dst.vpc)) return bad({ id: src.subnet, title: 'VPC peering', detail: p?.overlap ? `${p.id} failed: ${p.overlap} overlap. AWS does not peer networks that share addresses.` : p ? `${p.id} is ${p.state}${p.state === 'pending-acceptance' ? '. The other side has to accept it' : ''}.` : `${r.target} does not exist.` });
  } else {
    const g = t.tgws.find((x) => x.id === r.target);
    if (!g) return bad({ id: src.subnet, title: 'Transit gateway', detail: `${r.target} does not exist.` });
    for (const [v, side] of [[src.vpc, 'sender'], [dst.vpc, 'destination']]) if (!g.attachments.some((a) => a.vpc === v)) return bad({ id: g.id, title: 'Transit gateway', detail: `The ${side} VPC (${v}) is not attached to ${g.id}.`, fix: `aws ec2 create-transit-gateway-vpc-attachment --transit-gateway-id ${g.id} --vpc-id ${v} --subnet-ids subnet-...` });
  }
  hops.push({ ok: true, id: src.subnet, title: 'Route table, sender side', detail: `${r.dest} goes to ${r.target}.` });
  hops.push({ ok: true, id: isTgw ? r.target : dst.vpc, title: isTgw ? 'Transit gateway' : 'VPC peering', detail: isTgw ? 'Both VPCs are attached, so it forwards the packet (default route table).' : `${r.target} is active.` });
  const back = lookupRoute(routeTableFor(t, dst.subnet), src.privateIp);
  if (back?.target !== r.target) return bad({ id: dst.subnet, title: 'Route table, return path', detail: `The packet arrives, but ${routeTableFor(t, dst.subnet)?.id} has no route back to ${src.privateIp} through ${r.target}. Routes are needed on both sides.`, fix: `aws ec2 create-route --route-table-id ${routeTableFor(t, dst.subnet)?.id} --destination-cidr-block ${t.vpcs.find((v) => v.id === src.vpc)?.cidr} ${isTgw ? '--transit-gateway-id' : '--vpc-peering-connection-id'} ${r.target}` });
  hops.push({ ok: true, id: dst.subnet, title: 'Route table, return path', detail: `${back.dest} goes back through ${back.target}.` });
  return null;
}

const glob = (p, s) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i').test(s);
function throughAlb(t, { alb, src, target, hops, flows, add, stop, end, http, depth, from, at }) {
  const srcIp = src ? (alb.scheme === 'internal' ? src.privateIp : src.publicIp || natIp(t, src) || CLIENT_IP) : CLIENT_IP;
  if (alb.scheme === 'internal' && !src) return stop({ id: alb.id, title: alb.name, detail: 'This load balancer is internal. Its name resolves to private addresses, which the internet cannot reach.', note: 'The scheme cannot be changed later. Create an internet-facing load balancer in public subnets.' }, 'timeout');
  if (alb.scheme !== 'internal') {
    if (src) { const e = egress(t, src, { ip: '203.0.113.80', port: target.port, proto: 'tcp' }, hops, flows); if (e) return end(e); }
    const g = publicEntry(t, alb.vpc, alb.subnets, hops); if (g) return end(g);
  }
  const n = naclDecision(t, alb.subnets[0], false, { proto: 'tcp', port: target.port, ip: srcIp });
  if (!n.allow) return stop({ id: alb.subnets[0], title: 'Network ACL, load balancer subnet', detail: `${n.id} rule ${n.rule} denies TCP ${target.port}.` }, 'timeout');
  const nb = naclReturn(t, alb.subnets[0], true, 'tcp', srcIp);
  if (!nb.allow) return stop({ id: alb.subnets[0], title: 'Network ACL, reply going out', detail: `${nb.id} rule ${nb.rule} blocks the reply on ports 1024-65535.` }, 'timeout');
  if (!sgAllows(t, alb.sgs, 'ingress', { proto: 'tcp', port: target.port, ip: srcIp, peerSgs: src && alb.scheme === 'internal' ? src.sgs : [] }).allow)
    return stop({ id: alb.id, title: 'Load balancer security group', detail: `${sgNames(t, alb.sgs)} has no inbound rule for TCP ${target.port} from ${srcIp}.`, fix: `aws ec2 authorize-security-group-ingress --group-id ${alb.sgs[0]} --protocol tcp --port ${target.port} --cidr 0.0.0.0/0` }, 'timeout');
  add({ id: alb.id, title: 'Load balancer security group', detail: `Allows TCP ${target.port} from ${srcIp}.` });
  const l = alb.listeners.find((x) => x.port === target.port);
  if (!l) return stop({ id: alb.id, title: 'Listener', detail: `The security group is open, but the load balancer has no listener on port ${target.port} (it has: ${alb.listeners.map((x) => x.port).join(', ') || 'none'}).`, fix: `aws elbv2 create-listener --load-balancer-arn ${alb.arn} --protocol ${target.port === 443 ? 'HTTPS' : 'HTTP'} --port ${target.port} --default-actions Type=forward,TargetGroupArn=...` }, 'timeout');
  if (target.https !== (l.protocol === 'HTTPS')) return stop({ id: alb.id, title: 'Listener', detail: `Port ${l.port} speaks ${l.protocol}, but the browser used ${target.https ? 'HTTPS' : 'HTTP'}.` }, 'refused', { code: target.https ? 'ERR_SSL_PROTOCOL_ERROR' : '400 Bad Request' });
  if (target.https) {
    const c = tlsCheck(t, l, target.host, at); target.tls = c;
    if (!c.ok) return stop({ id: alb.id, title: 'TLS certificate', detail: c.detail, note: c.note }, 'refused', { code: c.code, message: c.code === 'ERR_SSL_PROTOCOL_ERROR' ? `${target.host} sent an invalid response.` : `Attackers might be trying to steal your information from ${target.host}.`, tls: c });
    add({ id: alb.id, title: 'TLS certificate', detail: c.detail });
  }
  const acl = (t.wafs || []).find((w) => w.albs.includes(alb.id));
  if (acl) {
    const w = wafDecision(acl, { path: target.path, query: target.query || '', host: target.host, method: 'GET', ip: srcIp, country: 'US' });
    if (w.block) return blockedByWaf(hops, http, { id: acl.id, title: `AWS WAF, ${acl.name}`, detail: w.detail, note: 'The request reached the load balancer. The web ACL rejected it before any server saw it.' });
    add({ id: acl.id, title: `AWS WAF, ${acl.name}`, detail: w.detail });
  }
  const rule = l.rules.find((r) => r.conditions.every((c) => (c.field === 'path-pattern' ? c.values.some((v) => glob(v, target.path)) : c.field === 'host-header' ? c.values.some((v) => glob(v, target.host)) : false)));
  const act = (rule?.actions || l.actions).at(-1);
  add({ id: alb.id, title: `Listener ${l.protocol}:${l.port}`, detail: `${rule ? `Rule ${rule.priority}` : 'The default rule'} says: ${act?.type || 'nothing'}.` });
  if (act?.type === 'redirect') {
    const r = act.redirect, https = (r.Protocol || '').toUpperCase() === 'HTTPS' || (r.Protocol === '#{protocol}' && target.https);
    const p = r.Port && r.Port !== '#{port}' ? r.Port : target.port, host = r.Host && r.Host !== '#{host}' ? r.Host : target.host;
    if (depth > 3) return stop({ id: alb.id, title: 'Redirect', detail: 'The listener keeps redirecting to itself.' }, 'refused', { code: 'ERR_TOO_MANY_REDIRECTS' });
    const next = trace(t, { from, at, to: `${https ? 'https' : 'http'}://${host}${Number(p) === (https ? 443 : 80) ? '' : ':' + p}${target.path}${target.query ? '?' + target.query : ''}` }, depth + 1);
    return { ...next, hops: [...hops, ...next.hops], flows: [...flows, ...next.flows] };
  }
  if (act?.type === 'fixed-response') return http(Number(act.fixed?.StatusCode || 200), 'Fixed response', { title: target.host, html: String(act.fixed?.MessageBody || '') });
  const tg = t.tgs.find((g) => g.arn === act?.tg);
  const usable = (tg?.targets || []).filter((x) => x.health !== 'unused');
  if (!tg || !usable.length) return failHttp(hops, http, { id: tg?.id || alb.id, title: `Target group ${tg?.name || ''}`, detail: tg?.targets.length ? 'Every registered target is stopped.' : 'No targets are registered.', note: 'Register running instances with the target group.' }, 503, 'Service Temporarily Unavailable');
  const healthy = usable.filter((x) => x.health === 'healthy');
  // With no healthy target an ALB "fails open": it tries the unhealthy ones anyway.
  const pool = healthy.length ? healthy : usable, pick = pool[robin++ % pool.length];
  add({ id: tg.id, title: `Target group ${tg.name}`, detail: healthy.length ? `${healthy.length} of ${tg.targets.length} targets are healthy. Picks ${label(t, pick)}.` : `No target is healthy, so the load balancer tries ${label(t, pick)} anyway (AWS calls this fail-open).` });
  if (tg.type === 'lambda') return http(200, 'OK', { title: target.host, html: '<h1>Lambda</h1><p>The function answered.</p>', servedBy: pick.id.split(':').pop() });
  const i = t.instances.find((x) => x.id === pick.id || x.privateIp === pick.id);
  if (!i) return failHttp(hops, http, { id: tg.id, title: 'Target', detail: `${pick.id} does not exist any more.` }, 504, 'Gateway Time-out');
  const r = reach(t, { srcIp: subnetIp(t, alb.subnets[0]), srcSubnet: alb.subnets[0], srcSgs: alb.sgs, inst: i, proto: 'tcp', port: pick.port });
  hops.push(...r.hops); flows.push(...r.flows);
  if (r.code) return r.code === 'refused' ? http(502, 'Bad Gateway', gatewayPage(502, 'Bad Gateway')) : http(504, 'Gateway Time-out', gatewayPage(504, 'Gateway Time-out'));
  return finish(i, { ...target, web: true, port: pick.port }, http);
}
const label = (t, x) => t.instances.find((i) => i.id === x.id)?.name || x.id;
const gatewayPage = (c, m) => ({ title: `${c} ${m}`, html: `<center><h1>${c} ${m}</h1></center>` });
const blockedByWaf = (hops, http, hop) => { hops.push({ ...hop, ok: false }); return http(403, 'WAF Blocked', gatewayPage(403, 'Forbidden')); };
const failHttp = (hops, http, hop, code, msg) => { hops.push({ ...hop, ok: false }); return http(code, msg, gatewayPage(code, msg)); };

// ----- TLS -----
const PUBLIC_CA = /amazon|let's encrypt|digicert|sectigo|globalsign|godaddy|google trust|entrust|isrg|^(R|E)\d+$/i;
const covers = (names, host) => names.some((n) => { const a = n.toLowerCase(), h = host.toLowerCase(); return a === h || (a.startsWith('*.') && h.split('.').length === a.split('.').length && h.endsWith(a.slice(1))); });
/** What a browser decides about the certificate a listener presents. Errors in the order Chrome reports them. */
export function tlsCheck(t, listener, host, at) {
  const now = at ? new Date(at).getTime() || Date.now() : Date.now(), day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const certs = (Array.isArray(listener.certs) ? listener.certs : []).map((a) => (t.certs || []).find((c) => c.arn === a)).filter(Boolean), c = certs.find((x) => covers(x.names, host)) || certs[0];
  const no = (code, detail, note) => ({ ok: false, code, detail, note, name: c?.name, issuer: c?.issuer, to: c?.to, cert: c?.id });
  if (!c) return no('ERR_SSL_PROTOCOL_ERROR', 'The HTTPS listener has no certificate it can present.', 'Attach an ACM certificate to the listener.');
  if (c.type !== 'IMPORTED' && c.status !== 'ISSUED') return no('ERR_SSL_PROTOCOL_ERROR', `The certificate for ${c.name} is ${String(c.status).toLowerCase().replaceAll('_', ' ')}, so the load balancer cannot use it.`, 'Create the DNS validation record that ACM asks for.');
  if (c.type === 'IMPORTED' && (c.selfSigned || !PUBLIC_CA.test(c.issuer || ''))) return no('ERR_CERT_AUTHORITY_INVALID', `The certificate was imported and signed by "${c.issuer}", which browsers do not trust.`, 'Request a public certificate from ACM. It is free, trusted and renews itself.');
  if (!covers(c.names, host)) return no('ERR_CERT_COMMON_NAME_INVALID', `The certificate is for ${c.names.join(', ')}, but the browser asked for ${host}.`, 'Request a certificate that lists this name, then attach it to the listener. *.shop.example covers www.shop.example, but not shop.example itself.');
  if (c.to && now > c.to) return no('ERR_CERT_DATE_INVALID', `The certificate expired on ${day(c.to)}.`, c.type === 'IMPORTED' ? 'ACM does not renew imported certificates. Import a new one, or switch to one that ACM issues.' : 'ACM renews its own certificates only while the DNS validation record is still in place.');
  if (c.from && now < c.from - 864e5) return no('ERR_CERT_DATE_INVALID', `The certificate is not valid before ${day(c.from)}.`);
  return { ok: true, name: c.names.join(', '), issuer: c.issuer, to: c.to, cert: c.id, detail: `Valid for ${c.names.join(', ')}, issued by ${c.issuer}, until ${c.to ? day(c.to) : 'unknown'}. The connection is encrypted.` };
}

// ----- WAF -----
const SQLI = /('|%27)\s*(or|and)\s+['\d]|union\s+(all\s+)?select|;\s*(drop|delete|insert)\s|--\s*$/i, XSS = /<script|javascript:|onerror\s*=|onload\s*=/i;
const safeDecode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
/** true, false, or null when this simulator does not evaluate that kind of rule. */
function wafMatches(s, r, sets) {
  const [kind, x] = Object.entries(s || {}).find(([, v]) => v) || [], all = (l) => l.map((q) => wafMatches(q, r, sets));
  if (kind === 'AndStatement') { const a = all(x.Statements || []); return a.includes(false) ? false : a.includes(null) ? null : true; }
  if (kind === 'OrStatement') { const a = all(x.Statements || []); return a.includes(true) ? true : a.includes(null) ? null : false; }
  if (kind === 'NotStatement') { const a = wafMatches(x.Statement, r, sets); return a === null ? null : !a; }
  if (kind === 'GeoMatchStatement') return (x.CountryCodes || []).includes(r.country);
  if (kind === 'IPSetReferenceStatement') return sets[x.ARN] ? sets[x.ARN].some((c) => inCidr(r.ip, c)) : null;
  const f = x?.FieldToMatch || {}, header = f.SingleHeader?.Name?.toLowerCase(), part = f.UriPath ? r.path : f.QueryString ? r.query : f.AllQueryArguments ? r.query : f.Method ? r.method : header === 'host' ? r.host : header === 'user-agent' ? 'Mozilla/5.0' : f.SingleQueryArgument ? new URLSearchParams(r.query).get(f.SingleQueryArgument.Name) || '' : null;
  if (kind === 'ByteMatchStatement') {
    if (part === null) return null; let v = part; for (const q of x.TextTransformations || []) { if (q.Type === 'LOWERCASE') v = v.toLowerCase(); if (q.Type === 'URL_DECODE') v = safeDecode(v); }
    const w = String(x.SearchString || ''); return { EXACTLY: v === w, STARTS_WITH: v.startsWith(w), ENDS_WITH: v.endsWith(w), CONTAINS: v.includes(w), CONTAINS_WORD: v.split(/\W+/).includes(w) }[x.PositionalConstraint] ?? null;
  }
  if (kind === 'SqliMatchStatement') return part === null ? null : SQLI.test(safeDecode(part));
  if (kind === 'XssMatchStatement') return part === null ? null : XSS.test(safeDecode(part));
  if (kind === 'ManagedRuleGroupStatement') { const q = safeDecode(r.query); return x.Name === 'AWSManagedRulesSQLiRuleSet' ? SQLI.test(q) : x.Name === 'AWSManagedRulesCommonRuleSet' ? XSS.test(q) || /\.\.\//.test(q) : null; }
  if (kind === 'RateBasedStatement') return false;
  return null;
}
export function wafDecision(acl, r) {
  const skipped = [];
  for (const rule of acl.rules) {
    const hit = wafMatches(rule.statement, r, acl.ipSets || {}); if (hit === null) { skipped.push(rule.name); continue; }
    if (!hit || rule.action === 'count') continue;
    const managed = !!rule.statement?.ManagedRuleGroupStatement;
    if (rule.action === 'allow') return { block: false, rule: rule.name, detail: `Rule "${rule.name}" allows the request, so later rules are not checked.` };
    if (rule.action === 'block' || (managed && rule.action === 'none') || ['captcha', 'challenge'].includes(rule.action)) return { block: true, rule: rule.name, detail: `Rule "${rule.name}" (priority ${rule.priority}) matches ${r.path}${r.query ? '?' + r.query : ''} from ${r.ip} and blocks it.` };
  }
  return { block: acl.defaultAction === 'block', rule: null, detail: `No rule matched, so the default action applies: ${acl.defaultAction}.${skipped.length ? ` Not simulated, so skipped: ${skipped.join(', ')}.` : ''}` };
}

// ----- AWS services, called from an instance with its IAM role -----
const SVC = { s3: 'S3', dynamodb: 'DynamoDB', sqs: 'SQS', sns: 'SNS', secretsmanager: 'Secrets Manager', kms: 'KMS', logs: 'CloudWatch Logs', lambda: 'Lambda', sts: 'STS' };
function awsCall(t, { src, dst, target, hops, flows, add, end, http }) {
  const svc = dst.bucket ? 's3' : dst.api, label = SVC[svc] || svc, gw = gatewayFor(t, src, svc);
  const iface = gw ? null : t.endpoints.find((e) => e.type === 'Interface' && e.vpc === src.vpc && e.svc === svc && e.privateDns && e.ips?.length);
  if (iface) {
    const i = iface.ips.find((x) => x.subnet === src.subnet) || iface.ips[0];
    add({ id: iface.id, title: 'Private DNS', detail: `${target.host} answers with ${i.ip}, the interface endpoint inside this VPC.` });
    const r = reach(t, { srcIp: src.privateIp, srcSubnet: src.subnet, srcSgs: src.sgs, inst: { id: iface.id, name: 'Interface endpoint', vpc: iface.vpc, subnet: i.subnet, privateIp: i.ip, sgs: iface.sgs, eni: i.eni, state: 'running', listen: [443] }, proto: 'tcp', port: target.port });
    hops.push(...r.hops); flows.push(...r.flows); if (r.code) return end(r.code);
  } else { const e = egress(t, src, { ip: svc === 's3' ? '52.216.0.10' : svc === 'dynamodb' ? '52.94.0.10' : '3.218.180.10', port: target.port, proto: 'tcp', svc }, hops, flows); if (e) return end(e); }
  const via = gw || iface, role = (t.principals || []).find((p) => p.id === src.role), parts = target.path.split('/').filter(Boolean).map(safeDecode), page = (title, text) => ({ title, html: `<h1>${title}</h1><p>${text}</p>`, servedBy: 'Amazon ' + label });
  if (!role) {
    if (dst.bucket) { add({ id: src.id, title: 'Credentials', detail: `${src.name} has no IAM role, so the request is anonymous.` }); return s3(t, dst, target, add, http, hops); }
    return failHttp(hops, http, { id: src.id, title: 'Credentials', detail: `${src.name} has no IAM role, so it cannot sign the request.`, note: 'Attach an instance profile with a role. Never store access keys on a server.' }, 403, 'MissingAuthenticationToken');
  }
  const context = { 'aws:SecureTransport': String(target.https), ...(via ? { 'aws:SourceVpce': via.id, 'aws:SourceVpc': src.vpc, 'aws:VpcSourceIp': src.privateIp } : { 'aws:SourceIp': src.publicIp || natIp(t, src) || CLIENT_IP }) };
  const allowed = (action, resource) => decide(t, { principal: role, action, resource, context, endpointPolicy: via?.policy ? { name: via.id + ' endpoint policy', type: 'VPC endpoint policy', doc: via.policy } : null });
  const permit = (action, resource) => {
    const d = allowed(action, resource);
    if (d.allowed) { add({ id: role.id, title: `IAM, ${role.name}`, detail: `${action} is allowed. ${d.reason}` }); return null; }
    return failHttp(hops, http, { id: role.id, title: `IAM, ${role.name}`, detail: `${d.decision}. ${d.reason}`, note: denialMessage(d, action, resource), iam: { principal: role.id, action, resource, context } }, 403, 'AccessDenied');
  };
  if (dst.bucket) {
    const b = t.buckets.find((x) => x.name === dst.bucket), key = parts.join('/'), arn = `arn:aws:s3:::${dst.bucket}`;
    if (!b) return failHttp(hops, http, { id: src.id, title: 'Amazon S3', detail: `No bucket named ${dst.bucket} in this account.` }, 404, 'NoSuchBucket');
    const no = permit(key ? 's3:GetObject' : 's3:ListBucket', key ? arn + '/' + key : arn); if (no) return no;
    if (!key) { add({ id: b.id, title: `S3 bucket ${b.name}`, detail: `Lists ${b.objects.length} objects.` }); return http(200, 'OK', page(b.name, b.objects.map((o) => o.key.replace(/[<>&]/g, '')).join('<br>') || 'Empty bucket')); }
    if (!b.objects.some((o) => o.key === key)) { const seen = allowed('s3:ListBucket', arn).allowed; return failHttp(hops, http, { id: b.id, title: `S3 bucket ${b.name}`, detail: seen ? `There is no object called "${key}".` : `There is no object called "${key}". Without s3:ListBucket, S3 answers 403 instead of 404 so that it does not reveal which keys exist.` }, seen ? 404 : 403, seen ? 'NoSuchKey' : 'AccessDenied'); }
    add({ id: b.id, title: `S3 bucket ${b.name}`, detail: `Returns ${key}.` });
    return http(200, 'OK', { title: key, s3: { bucket: b.name, key }, servedBy: 'Amazon S3' });
  }
  const last = parts.at(-1), missing = (id, what) => failHttp(hops, http, { id, title: 'Amazon ' + label, detail: `There is no ${what} called "${last}" in this account.` }, 400, 'ResourceNotFoundException');
  if (!last) { add({ id: via?.id || 'internet', title: 'Amazon ' + label, detail: 'The endpoint answers, so the network path works. Whether a call is allowed depends on IAM.' }); return http(200, 'OK', page(label, 'The network path to this service works.')); }
  if (svc === 'dynamodb') {
    const x = t.tables.find((q) => q.name === last), no = permit('dynamodb:GetItem', x?.arn || `arn:aws:dynamodb:${t.region}:${t.account}:table/${last}`); if (no) return no; if (!x) return missing(src.id, 'table');
    add({ id: x.id, title: `DynamoDB table ${x.name}`, detail: 'Answers the read. DynamoDB is reached through an HTTPS API, so there is no security group on the table.' }); return http(200, 'OK', page(x.name, 'GetItem succeeded.'));
  }
  if (svc === 'sqs') {
    const q = t.queues.find((z) => z.name === last), no = permit('sqs:SendMessage', q?.arn || `arn:aws:sqs:${t.region}:${t.account}:${last}`); if (no) return no; if (!q) return missing(src.id, 'queue');
    add({ id: q.id, title: `SQS queue ${q.name}`, detail: 'Stores the message until a consumer deletes it. The sender does not wait for the work to finish.' });
    const bad = consumer(t, q, add, hops); return bad ? { ...http(200, 'OK', page(q.name, 'The message is stored, but nobody can process it.')), ok: false, code: 'Not processed' } : http(200, 'OK', page(q.name, 'SendMessage succeeded.'));
  }
  if (svc === 'sns') {
    const n = t.topics.find((z) => z.name === last), no = permit('sns:Publish', n?.arn || `arn:aws:sns:${t.region}:${t.account}:${last}`); if (no) return no; if (!n) return missing(src.id, 'topic');
    add({ id: n.id, title: `SNS topic ${n.name}`, detail: n.subs.length ? `Copies the message to ${n.subs.length} subscriber${n.subs.length > 1 ? 's' : ''}.` : 'Has no subscribers, so the message goes nowhere.' });
    let bad = false; for (const s of n.subs) {
      const q = t.queues.find((z) => z.arn === s.endpoint), f = t.lambdas.find((z) => z.arn === s.endpoint);
      if (q) { const d = decide(t, { principal: { type: 'service', name: 'sns.amazonaws.com', arn: 'sns.amazonaws.com', account: t.account }, action: 'sqs:SendMessage', resource: q.arn, context: { 'aws:SourceArn': n.arn, 'aws:SourceAccount': t.account } }); if (!d.allowed) { bad = true; hops.push({ ok: false, id: q.id, title: `SQS queue ${q.name}`, detail: 'The queue policy does not let this topic send messages, so SNS drops the copy.', note: 'Add a queue policy: Allow sqs:SendMessage for Service sns.amazonaws.com, with aws:SourceArn set to the topic.' }); } else { add({ id: q.id, title: `SQS queue ${q.name}`, detail: 'The queue policy accepts the copy.' }); bad = consumer(t, q, add, hops) || bad; } }
      if (f) add({ id: f.id, title: `Lambda ${f.name}`, detail: 'SNS invokes the function with the message.' });
    }
    return bad ? { ...http(200, 'OK', page(n.name, 'Published, but not every subscriber got it.')), ok: false, code: 'Not delivered' } : http(200, 'OK', page(n.name, 'Publish succeeded.'));
  }
  add({ id: via?.id || 'internet', title: 'Amazon ' + label, detail: 'The endpoint answers, so the network path works. Use the IAM tab to check whether a call is allowed.' }); return http(200, 'OK', page(label, 'The network path to this service works.'));
}
/** The Lambda function that polls a queue, and whether its role may read it. Returns true when it cannot. */
function consumer(t, q, add, hops) {
  const m = (t.mappings || []).find((x) => x.source === q.arn); if (!m) { add({ id: q.id, title: 'Consumer', detail: 'Nothing is reading from this queue yet.' }); return false; }
  const f = t.lambdas.find((x) => m.fn.startsWith(x.arn)), role = (t.principals || []).find((p) => p.arn === f?.role);
  if (!f || !m.on) { hops.push({ ok: false, id: f?.id || q.id, title: 'Event source mapping', detail: f ? 'The mapping is turned off.' : 'The mapping points at a function that no longer exists.' }); return true; }
  const lack = role ? ['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes'].find((a) => !decide(t, { principal: role, action: a, resource: q.arn }).allowed) : null;
  if (lack) { hops.push({ ok: false, id: f.id, title: `Lambda ${f.name}`, detail: `Its role ${role.name} is not allowed to call ${lack} on the queue.`, note: 'Attach AWSLambdaSQSQueueExecutionRole, or a tighter policy for this one queue.' }); return true; }
  add({ id: f.id, title: `Lambda ${f.name}`, detail: `Lambda polls the queue and hands the function up to ${m.batch} messages at a time.` }); return false;
}

// ----- S3 -----
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
export function publicRead(b, key) {
  const arn = `arn:aws:s3:::${b.name}/${key}`;
  const hit = (effect) => list(b.policy?.Statement).some((s) => s.Effect === effect && (s.Principal === '*' || list(s.Principal?.AWS).includes('*')) && list(s.Action).some((a) => glob(a, 's3:GetObject')) && list(s.Resource).some((r) => glob(r, arn)) && (effect === 'Deny' || !s.Condition));
  if (b.blockPublic?.RestrictPublicBuckets) return { ok: false, why: 'Block Public Access is on (RestrictPublicBuckets), which overrides any public bucket policy.' };
  if (hit('Deny')) return { ok: false, why: 'The bucket policy denies s3:GetObject.' };
  if (!hit('Allow')) return { ok: false, why: 'No bucket policy allows everyone (Principal "*") to call s3:GetObject. Buckets are private by default.' };
  return { ok: true };
}
function s3(t, dst, target, add, http, hops) {
  const b = t.buckets.find((x) => x.name === dst.bucket);
  if (!b) return failHttp(hops, (c, m, p) => http(c, m, p), { id: 'internet', title: 'Amazon S3', detail: `No bucket named ${dst.bucket} in this account.` }, 404, 'NoSuchBucket');
  let key = decodeURIComponent(target.path.slice(1));
  if (dst.website) {
    if (target.https) { hops.push({ ok: false, id: b.id, title: 'S3 website endpoint', detail: 'S3 website endpoints only speak HTTP. Put CloudFront in front for HTTPS.' }); return { ...http(0, '', null), ok: false, code: 'ERR_CONNECTION_REFUSED', message: `${target.host} refused to connect.` }; }
    if (!b.website) return failHttp(hops, http, { id: b.id, title: 'S3 website endpoint', detail: 'Static website hosting is not turned on for this bucket.' }, 404, 'NoSuchWebsiteConfiguration');
    if (!key || key.endsWith('/')) key += b.website;
  }
  const p = publicRead(b, key);
  if (!p.ok) return failHttp(hops, http, { id: b.id, title: `S3 bucket ${b.name}`, detail: p.why, note: 'From the CLI you are signed in, so aws s3 cp works. A browser on the internet is anonymous.' }, 403, 'AccessDenied');
  if (!key || !b.objects.some((o) => o.key === key)) return failHttp(hops, http, { id: b.id, title: `S3 bucket ${b.name}`, detail: `Reading is allowed, but there is no object called "${key}". S3 answers 403 instead of 404 because anonymous visitors may not list the bucket.` }, 403, 'AccessDenied');
  add({ id: b.id, title: `S3 bucket ${b.name}`, detail: `The bucket policy allows public reads. Returns ${key}.` });
  return http(200, 'OK', { title: key, s3: { bucket: b.name, key }, servedBy: 'Amazon S3' });
}
