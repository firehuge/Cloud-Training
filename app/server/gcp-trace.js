import { GCP } from './config.js';
import { inCidr } from '../public/cidr.js';
import { listeningPorts, pageOf } from './trace.js';

// Google Cloud's packet path, worked out from the topology object. No API calls here, so every rule can be unit tested.
const VISITOR = '198.51.100.24', PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
const isPrivate = (ip) => PRIVATE.some((r) => inCidr(ip, r));
/** Google's load balancers and health checks reach the servers from these ranges. */
export const PROBES = ['35.191.0.0/16', '130.211.0.0/22'];
const PROBE = '35.191.0.10';

const portIn = (list, port) => !list.length || list.some((p) => { const [a, b = a] = p.split('-').map(Number); return port >= a && port <= b; });
const covers = (rule, proto, port) => rule.what.some((w) => w.proto === 'all' || (w.proto === proto && (proto === 'icmp' || portIn(w.ports, port))) || { 6: 'tcp', 17: 'udp', 1: 'icmp' }[w.proto] === proto && portIn(w.ports, port));
const inAny = (ip, ranges) => ranges.some((r) => inCidr(ip, r.includes('/') ? r : r + '/32'));
/**
 * Which firewall rule decides about one server. The lowest priority number wins, and Deny beats Allow at the same
 * number. Every VPC also ends with two rules that nobody can delete: deny all ingress and allow all egress.
 */
export function fwDecision(t, vm, dir, { ip, from, proto, port }) {
  const mine = t.firewalls.filter((f) => !f.disabled && f.vpc === vm.vpc && f.dir === dir && (f.tags.length || f.accounts.length ? f.tags.some((x) => vm.tags.includes(x)) || f.accounts.includes(vm.account) : true)).sort((a, b) => a.priority - b.priority || a.allow - b.allow);
  const inside = from && from.vpc === vm.vpc;
  const hit = mine.find((f) => covers(f, proto, port) && (dir === 'egress' ? !f.to.length || inAny(ip, f.to) : inAny(ip, f.from) || (inside && (f.fromTags.some((x) => from.tags.includes(x)) || f.fromAccounts.includes(from.account))) || !(f.from.length || f.fromTags.length || f.fromAccounts.length)));
  return hit ? { rule: hit, allow: hit.allow } : { rule: { id: '', name: `The built-in "${dir === 'ingress' ? 'deny all ingress' : 'allow all egress'}" rule`, priority: 65535 }, allow: dir === 'egress' };
}

/** Whether the load balancer would send traffic to one endpoint, and why not. */
export function endpointHealth(t, service, endpoint) {
  const vm = t.vms.find((v) => v.id === endpoint.vm), check = t.checks.find((c) => c.id === service.check), port = check?.port || endpoint.port;
  if (!vm) return { ok: false, at: service.id, reason: `${endpoint.name || endpoint.ip} no longer exists.` };
  if (vm.state !== 'running') return { ok: false, at: vm.id, reason: `${vm.name} is not running.` };
  const d = fwDecision(t, vm, 'ingress', { ip: PROBE, proto: 'tcp', port });
  if (!d.allow) return { ok: false, at: vm.id, blocked: port, vm, reason: `${d.rule.id ? 'Firewall rule ' : ''}${d.rule.name} blocks the health check. It comes from ${PROBES.join(' and ')}, to port ${port}.` };
  return listeningPorts(vm).includes(port) ? { ok: true, reason: '' } : { ok: false, at: vm.id, reason: `Nothing listens on port ${port} on ${vm.name}.` };
}
export const endpointsOf = (t, service) => (service?.negs || []).flatMap((id) => t.negs.find((n) => n.id === id)?.endpoints || []);

const pathHit = (pattern, path) => (pattern.endsWith('/*') ? path === pattern.slice(0, -2) || path.startsWith(pattern.slice(0, -1)) : path === pattern);
const hostHit = (pattern, host) => pattern === '*' || (pattern.startsWith('*') ? host.endsWith(pattern.slice(1)) : pattern === host);
/** The backend service a URL map picks for one address. */
export function serviceFor(t, lb, host, path) {
  const matcher = lb.matchers.find((m) => m.name === lb.hosts.find((h) => h.hosts.some((p) => hostHit(p, host)))?.matcher);
  const hits = (matcher?.rules || []).flatMap((r) => r.paths.filter((p) => pathHit(p, path)).map((p) => [p.length, r.service])).sort((a, b) => b[0] - a[0]);
  return t.services.find((s) => s.id === (hits[0]?.[1] || matcher?.service || lb.service));
}

const FAIL = { ERR_NAME_NOT_RESOLVED: 'The server\'s address could not be found.', ERR_CONNECTION_TIMED_OUT: 'It took too long to respond.', ERR_CONNECTION_REFUSED: 'The server refused to connect.' };
const firewallFix = (vm, port, protocol, ranges) => `gcloud compute firewall-rules create allow-${protocol === 'icmp' ? 'icmp' : port} --network ${vm.vpc.split('/').pop()} --allow ${protocol === 'icmp' ? 'icmp' : `${protocol}:${port}`} --source-ranges ${ranges}${vm.tags.length ? ` --target-tags ${vm.tags[0]}` : ''}`;

export function gcpTrace(t, { from = 'internet', to = '', protocol = 'tcp', port }) {
  const hops = [], hop = (id, title, detail, ok = true, more = {}) => { hops.push({ id, title, detail, ok, ...more }); return ok; };
  const fail = (code) => ({ ok: false, code, message: FAIL[code] || '', hops, flows: [] });
  let url = null; if (/^https?:\/\//i.test(to)) { try { url = new URL(to); } catch { /* handled below */ } }
  const web = !!url, host = (url?.hostname || String(to).trim()).toLowerCase().replace(/:(\d+)$/, (_m, p) => { port ||= Number(p); return ''; });
  port = Number(web ? url.port || (url.protocol === 'https:' ? 443 : 80) : port) || 80;
  const source = from === 'internet' ? null : t.vms.find((v) => v.id === from), what = protocol === 'icmp' ? 'ping' : `${protocol.toUpperCase()} ${port}`;
  hop(source?.id || 'internet', source ? source.name : 'Internet', source ? `${source.privateIp} sends ${what} to ${host}` : `A visitor at ${VISITOR} sends ${what} to ${host}`);
  if (source && source.state !== 'running') { hop(source.id, source.name, `The VM is ${source.state}, so it cannot send anything.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }

  // Cloud Storage has two public forms: storage.googleapis.com/BUCKET/FILE and BUCKET.storage.googleapis.com/FILE.
  const store = /^(?:(.+)\.)?storage\.googleapis\.com$/.exec(host);
  if (store) { const path = decodeURIComponent(url?.pathname || '/').split('/').slice(1); return bucketRequest(t, { bucket: store[1] || path.shift() || '', name: path.join('/'), hop, fail, hops }); }

  let ip = /^\d+(\.\d+){3}$/.test(host) ? host : '';
  if (!ip) {
    let name = host.replace(/\.$/, '') + '.', zone = null;
    for (let i = 0; i < 8 && !ip; i++) {
      zone = t.zones.filter((z) => (!z.private || source) && ('.' + name).endsWith('.' + z.domain)).sort((a, b) => b.domain.length - a.domain.length)[0];
      const here = zone?.records.filter((r) => r.name.toLowerCase() === name) || [], a = here.find((r) => r.type === 'A'), c = here.find((r) => r.type === 'CNAME');
      if (a) ip = a.values[0]; else if (c) name = c.values[0].toLowerCase(); else break;
    }
    if (!ip) { hop(zone?.id || 'internet', 'DNS', zone ? `Zone ${zone.name} has no A record for ${name}` : `No record for ${host}.`, false); return fail('ERR_NAME_NOT_RESOLVED'); }
    hop(zone.id, `Cloud DNS zone ${zone.name}`, `${host} is ${ip}`);
  }
  const src = source ? source.privateIp : VISITOR;
  /** One firewall check. GCP has no firewall on subnets: the rules of the VPC apply at each server. */
  const guard = (vm, dir, view, ranges) => {
    const d = fwDecision(t, vm, dir, { ...view, proto: protocol, port });
    return hop(d.rule.id || vm.id, `VPC firewall for ${vm.name}, ${dir}`, `${d.rule.id ? 'Rule ' : ''}${d.rule.name} (priority ${d.rule.priority}) ${d.allow ? 'allows' : 'denies'} ${what} ${dir === 'ingress' ? 'from ' + view.ip : 'to ' + view.ip}`, d.allow, d.allow ? {} : { note: d.rule.id ? 'Google Cloud drops the packet without an answer, so the sender sees a timeout.' : 'No rule of yours matches this server and this traffic, so it is dropped without an answer. Check the network tags too: a rule for a tag does nothing for servers without it.', ...(dir === 'ingress' && !d.rule.id ? { fix: firewallFix(vm, port, protocol, ranges || (view.from ? `${view.ip}/32` : '0.0.0.0/0')) } : {}) });
  };
  if (source && !guard(source, 'egress', { ip })) return fail('ERR_CONNECTION_TIMED_OUT');

  let target = null, back = port, inPath = null;
  if (isPrivate(ip)) {
    if (!source) { hop('internet', 'Private address', `${ip} is a private address. It cannot be reached from the internet.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
    const found = t.vms.filter((v) => v.privateIp === ip); target = found.find((v) => v.vpc === source.vpc);
    if (found.length && !target) { hop(found[0].vpc, 'No path between the networks', 'These two servers are in different VPCs. They would need VPC Network Peering or a VPN.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
    if (target && target.subnet !== source.subnet) hop(target.vpc, `VPC ${target.vpc.split('/').pop()}`, target.region === source.region ? 'Subnets in one VPC reach each other without extra routes.' : `One VPC covers every region, so ${source.region} reaches ${target.region} directly.`);
    inPath = { ip: src, from: source };
  } else {
    if (source && !source.external) { hop(source.id, source.name, 'This VM has no external IP address, so it cannot reach the internet.', false, { note: 'On Google Cloud, Cloud NAT gives such servers a way out. Private Google Access lets them reach Google\'s own APIs.' }); return fail('ERR_CONNECTION_TIMED_OUT'); }
    const caller = source ? source.publicIp : VISITOR, lb = t.lbs.find((l) => l.fronts.some((f) => f.address === ip)), reserved = t.ips.find((a) => a.address === ip);
    if (lb) {
      const front = lb.fronts.find((f) => f.address === ip && f.port === port);
      hop(reserved?.id || lb.id, `External IP ${reserved?.name || ip}`, `${ip} belongs to load balancer ${lb.name}`);
      if (!hop(lb.id, `Load balancer ${lb.name}`, front ? `Forwarding rule ${front.name} accepts port ${port}` : `No forwarding rule listens on port ${port}`, !!front && protocol === 'tcp')) return fail('ERR_CONNECTION_TIMED_OUT');
      const service = serviceFor(t, lb, host, url?.pathname || '/'), ends = endpointsOf(t, service), states = ends.map((e) => [e, endpointHealth(t, service, e)]), up = states.filter(([, h]) => h.ok);
      const refused = (detail, more, at) => { hop(at || lb.id, 'Health check', detail, false, more); return { ok: false, code: '502 Bad Gateway', status: 502, message: 'The load balancer has no healthy server to send the request to.', hops, flows: [], page: { html: '<h1>Error: Server Error</h1><p>The server encountered a temporary error and could not complete your request. Please try again in 30 seconds.</p>', servedBy: lb.name } }; };
      if (!ends.length) return refused(`Backend service ${service?.name || ''} has no servers in its endpoint group.`);
      if (!up.length) { const h = states[0][1]; return refused(`Every server fails its health check. ${h.reason}`, h.blocked ? { note: 'A load balancer hands out 502 when no server is healthy.', fix: firewallFix(h.vm, h.blocked, 'tcp', PROBES.join(',')) } : undefined, h.at); }
      target = t.vms.find((v) => v.id === up[0][0].vm); back = up[0][0].port;
      hop(lb.id, `Backend service ${service.name}`, `${up.length} of ${ends.length} server${ends.length === 1 ? '' : 's'} healthy. This request goes to ${target.name}, port ${back}`);
      inPath = { ip: PROBE };
    } else {
      target = t.vms.find((v) => v.publicIp === ip);
      if (!target && source && !reserved) { hop('internet', 'Internet', 'The packet leaves Google Cloud through its external address.'); return { ok: true, code: 'Reached the internet', message: '', hops, flows: [] }; }
      if (reserved || target) hop(reserved?.id || target.id, `External IP ${reserved?.name || ip}`, `${ip} belongs to ${target?.name || 'nothing'}`, !!target);
      inPath = { ip: caller };
    }
  }
  if (!target) { if (hops.at(-1).ok) hop(source?.id || 'internet', 'Nobody home', `Nothing uses ${ip}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  if (target.state !== 'running') { hop(target.id, target.name, `The VM is ${target.state}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  port = back;
  if (!guard(target, 'ingress', inPath)) return fail('ERR_CONNECTION_TIMED_OUT');
  if (protocol === 'icmp') { hop(target.id, target.name, 'Answers the ping.'); return { ok: true, code: 'Reply received', message: '', hops, flows: [] }; }
  if (!listeningPorts(target).includes(port)) { hop(target.id, target.name, `Nothing listens on port ${port}.`, false, { note: 'The packet arrived, so the network is fine. The program on the server is not.' }); return fail('ERR_CONNECTION_REFUSED'); }
  hop(target.id, target.name, `Port ${port} answers`);
  if (!web) return { ok: true, code: 'Connected', message: '', hops, flows: [] };
  const html = pageOf(target).replaceAll(`ip-${(target.privateIp || '').replaceAll('.', '-')}.ec2.internal`, target.name);
  return { ok: true, code: '200 OK', status: 200, message: '', hops, flows: [], page: { html, servedBy: target.name } };
}

/** A stranger opening a file address. Google answers 403 unless allUsers may read the bucket, also when the file does not exist. */
function bucketRequest(t, { bucket, name, hop, hops }) {
  const b = t.buckets.find((x) => x.name === bucket);
  const answer = (status, code, detail, note) => { hop(b?.id || 'internet', b ? `Bucket ${b.name}` : 'Cloud Storage', detail, status < 300, note ? { note } : {}); return { ok: status < 300, code: `${status} ${code}`, status, message: detail, hops, flows: [], page: status < 300 ? { object: { bucket, name }, servedBy: b.name } : { html: `<h1>${code}</h1><p>${detail}</p>`, servedBy: 'Cloud Storage' } }; };
  if (!b) return answer(404, 'NoSuchBucket', 'The specified bucket does not exist.');
  const open = !b.prevention && t.roles.some((r) => r.scope === b.id && r.who === 'allUsers' && /^roles\/storage\.(objectViewer|legacyObjectReader|objectAdmin|objectUser|admin)$/.test(r.role));
  if (!open) return answer(403, 'AccessDenied', 'Anonymous caller does not have storage.objects.get access to the Google Cloud Storage object.', b.prevention ? 'Public access prevention is on, so nobody can open this bucket to the world by mistake.' : 'This is the safe setting. People and apps sign in instead, or get a signed URL that expires.');
  return b.objects.some((o) => o.live && o.name === name) ? answer(200, 'OK', `${name} is public, so anyone can read it.`) : answer(404, 'NoSuchKey', 'The specified key does not exist.');
}
export async function objectText({ bucket, name }) {
  const r = await fetch(`${GCP.url}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}?alt=media`, { signal: AbortSignal.timeout(10_000) });
  return { type: r.headers.get('content-type') || '', text: (await r.text()).slice(0, 200_000) };
}
