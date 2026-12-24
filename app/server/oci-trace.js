import { OCI } from './config.js';
import { inCidr } from '../public/cidr.js';
import { listeningPorts } from './trace.js';
import { authFor } from './oci-topology.js';

// Oracle Cloud's packet path, worked out from the topology object. No API calls here, so every rule can be unit tested.
const VISITOR = '198.51.100.24', PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
const isPrivate = (ip) => PRIVATE.some((r) => inCidr(ip, r));
const portIn = (list, port) => !list.length || list.some((p) => { const [a, b = a] = p.split('-').map(Number); return port >= a && port <= b; });
const covers = (r, proto, port) => r.proto === 'all' || (r.proto === proto && (proto === 'icmp' || portIn(r.ports, port)));
const cidrHit = (ip, c) => !!c && inCidr(ip, c.includes('/') ? c : c + '/32');

/** The security lists of a subnet. A subnet without its own uses the VCN's default security list. */
export const listsOf = (t, subnet) => t.securityLists.filter((s) => (subnet.securityLists?.length ? subnet.securityLists.includes(s.id) : s.id === t.vcns.find((v) => v.id === subnet.vcn)?.defaultSecurityList));
const nsgHit = (t, ids, dir, ip, proto, port) => t.nsgs.filter((n) => ids.includes(n.id)).flatMap((n) => n.rules.map((r) => ({ ...r, nsg: n }))).find((r) => r.dir === dir && covers(r, proto, port) && (dir === 'ingress' ? r.sourceType !== 'CIDR_BLOCK' ? false : !r.source || cidrHit(ip, r.source) : r.destinationType !== 'CIDR_BLOCK' ? false : !r.destination || cidrHit(ip, r.destination)));
/**
 * Whether traffic reaches one instance. Security lists and network security groups only allow: there is no deny rule.
 * A packet is let in when a security list of its subnet allows it, or when one of the NSGs of its VNIC does.
 */
export function ociDecision(t, vm, dir, { ip, proto, port }) {
  const subnet = t.subnets.find((s) => s.id === vm.subnet);
  if (!subnet) return { allow: false, by: null, why: 'The instance is not in a subnet.' };
  const lists = listsOf(t, subnet);
  const hit = lists.flatMap((s) => (dir === 'ingress' ? s.ingress : s.egress).map((r) => ({ ...r, list: s }))).find((r) => covers(r, proto, port) && (dir === 'ingress' ? r.sourceType !== 'SERVICE_CIDR_BLOCK' && (!r.source || cidrHit(ip, r.source)) : r.destinationType !== 'SERVICE_CIDR_BLOCK' && (!r.destination || cidrHit(ip, r.destination))));
  if (hit) return { allow: true, by: hit.list, kind: 'security list' };
  const nsg = nsgHit(t, vm.nsgs || [], dir, ip, proto, port);
  if (nsg) return { allow: true, by: nsg.nsg, kind: 'network security group' };
  return { allow: false, by: null, lists, nsgs: t.nsgs.filter((n) => (vm.nsgs || []).includes(n.id)) };
}

/** The route table of a subnet, and the route it picks for an address: the most specific match. */
export function routeFor(t, subnet, ip) {
  const rt = t.routeTables.find((r) => r.id === subnet?.routeTable) || t.routeTables.find((r) => r.id === t.vcns.find((v) => v.id === subnet?.vcn)?.defaultRouteTable);
  const hits = (rt?.rules || []).filter((r) => r.type === 'CIDR_BLOCK' && cidrHit(ip, r.dest)).sort((a, b) => Number(b.dest.split('/')[1] || 32) - Number(a.dest.split('/')[1] || 32));
  const service = (rt?.rules || []).find((r) => r.type === 'SERVICE_CIDR_BLOCK');
  return { rt, rule: hits[0] || null, service, gateway: hits[0] && t.gateways.find((g) => g.id === hits[0].target) };
}

/** Whether the load balancer would send traffic to one backend, and why not. Health checks come from the load balancer's own address in its subnet. */
export function backendHealth(t, lb, set, backend) {
  const vm = t.instances.find((v) => v.privateIp === backend.ip && v.vcn === lb.vcn), port = set.check.port || backend.port;
  if (backend.offline || backend.drain) return { ok: false, at: lb.id, reason: `${backend.ip} is ${backend.offline ? 'offline' : 'drained'}, so the load balancer sends it nothing.` };
  if (!vm) return { ok: false, at: lb.id, reason: `No instance in this VCN has the address ${backend.ip}.` };
  if (vm.state !== 'running') return { ok: false, at: vm.id, reason: `${vm.name} is ${vm.state}.` };
  const from = t.subnets.find((s) => lb.subnets.includes(s.id));
  const probe = from ? probeAddress(from.cidr) : backend.ip;
  const d = ociDecision(t, vm, 'ingress', { ip: probe, proto: 'tcp', port });
  if (!d.allow) return { ok: false, at: vm.id, blocked: port, vm, probe, reason: `The security rules of ${vm.name} block the health check on port ${port}. It comes from the load balancer itself, in ${from?.cidr || 'its subnet'}.` };
  return listeningPorts(vm).includes(backend.port) ? { ok: true, reason: '' } : { ok: false, at: vm.id, reason: `Nothing listens on port ${backend.port} on ${vm.name}.` };
}
const probeAddress = (cidr) => { const [ip] = cidr.split('/'); const p = ip.split('.'); p[3] = String(Number(p[3]) + 2); return p.join('.'); };

const FAIL = { ERR_NAME_NOT_RESOLVED: "The server's address could not be found.", ERR_CONNECTION_TIMED_OUT: 'It took too long to respond.', ERR_CONNECTION_REFUSED: 'The server refused to connect.' };

export function ociTrace(t, { from = 'internet', to = '', protocol = 'tcp', port }) {
  const hops = [], hop = (id, title, detail, ok = true, more = {}) => { hops.push({ id, title, detail, ok, ...more }); return ok; };
  const fail = (code) => ({ ok: false, code, message: FAIL[code] || '', hops, flows: [] });
  let url = null; if (/^https?:\/\//i.test(to)) { try { url = new URL(to); } catch { /* handled below */ } }
  const web = !!url, host = (url?.hostname || String(to).trim()).toLowerCase().replace(/:(\d+)$/, (_m, p) => { port ||= Number(p); return ''; });
  port = Number(web ? url.port || (url.protocol === 'https:' ? 443 : 80) : port) || 80;
  const source = from === 'internet' ? null : t.instances.find((v) => v.id === from), what = protocol === 'icmp' ? 'ping' : `${protocol.toUpperCase()} ${port}`;
  hop(source?.id || 'internet', source ? source.name : 'Internet', source ? `${source.privateIp} sends ${what} to ${host}` : `A visitor at ${VISITOR} sends ${what} to ${host}`);
  if (source && source.state !== 'running') { hop(source.id, source.name, `The instance is ${source.state}, so it cannot send anything.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }

  // Object Storage: objectstorage.<region>.oraclecloud.com/n/NS/b/BUCKET/o/OBJECT, and NS.objectstorage.<region>.oraclecloud.com/n/NS/b/BUCKET/o/OBJECT
  const store = /^(?:[a-z0-9-]+\.)?objectstorage\.[a-z0-9-]+\.oraclecloud\.com$/.exec(host);
  if (store) {
    const parts = decodeURIComponent(url?.pathname || '/').split('/').filter(Boolean), at = (k) => (parts.indexOf(k) >= 0 ? parts[parts.indexOf(k) + 1] : '');
    return bucketRequest(t, { bucket: at('b'), name: at('o'), hop, hops });
  }
  if (!/^\d+(\.\d+){3}$/.test(host)) { hop('internet', 'DNS', `No record for ${host}. Oracle Cloud DNS is not part of this simulator, so use an IP address.`, false); return fail('ERR_NAME_NOT_RESOLVED'); }
  const ip = host, src = source ? source.privateIp : VISITOR;
  const guard = (vm, dir, addr, ranges) => {
    const d = ociDecision(t, vm, dir, { ip: addr, proto: protocol, port }), subnet = t.subnets.find((s) => s.id === vm.subnet);
    const names = d.allow ? `${d.kind} ${d.by.name} allows` : `No security list of subnet ${subnet?.name || '?'} ${d.nsgs?.length ? 'or network security group of the VNIC ' : ''}allows`;
    return hop(d.by?.id || vm.id, `Security rules for ${vm.name}, ${dir}`, `${names} ${what} ${dir === 'ingress' ? 'from ' + addr : 'to ' + addr}`, d.allow, d.allow ? {} : { note: 'Oracle Cloud drops the packet without an answer, so the sender sees a timeout. Security rules only allow: add a rule, you cannot remove a deny.', ...(dir === 'ingress' && subnet ? { fix: `oci network security-list update --security-list-id ${listsOf(t, subnet)[0]?.id || '<security list OCID>'} --ingress-security-rules '[{"source": "${ranges || '0.0.0.0/0'}", "protocol": "${protocol === 'udp' ? '17' : protocol === 'icmp' ? '1' : '6'}", "tcpOptions": {"destinationPortRange": {"min": ${port}, "max": ${port}}}}]'` } : {}) });
  };
  if (source && !guard(source, 'egress', ip)) return fail('ERR_CONNECTION_TIMED_OUT');

  let target = null, back = port, inFrom = src, viaLb = null;
  if (isPrivate(ip)) {
    if (!source) { hop('internet', 'Private address', `${ip} is a private address. It cannot be reached from the internet.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
    const found = t.instances.filter((v) => v.privateIp === ip); target = found.find((v) => v.vcn === source.vcn);
    if (found.length && !target) { hop(found[0].vcn, 'No path between the networks', 'These two instances are in different VCNs. They would need a Local Peering Gateway or a Dynamic Routing Gateway.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
    if (target) hop(target.vcn, `VCN ${t.vcns.find((v) => v.id === target.vcn)?.name || ''}`, 'Instances in one VCN reach each other by their private addresses, also across subnets.');
    inFrom = src;
  } else {
    const lb = t.lbs.find((l) => l.address === ip || l.addresses.includes(ip)) || (ip === '127.0.0.1' ? t.lbs.find((l) => !l.private) : undefined);
    if (lb) {
      viaLb = lb;
      if (lb.private && !source) { hop(lb.id, `Load balancer ${lb.name}`, 'This is a private load balancer. It has no public address.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
      hop(lb.id, `Load balancer ${lb.name}`, `${ip} belongs to load balancer ${lb.name}`);
      const listener = lb.listeners.find((l) => l.port === port);
      if (!hop(lb.id, `Listener`, listener ? `Listener ${listener.name} accepts ${listener.protocol} on port ${port}` : `No listener listens on port ${port}`, !!listener && protocol === 'tcp')) return fail('ERR_CONNECTION_TIMED_OUT');
      const set = lb.sets.find((s) => s.name === listener.set), backends = set?.backends || [], states = backends.map((b) => [b, backendHealth(t, lb, set, b)]), up = states.filter(([, h]) => h.ok);
      const refused = (detail, more, at) => { hop(at || lb.id, 'Health check', detail, false, more); return { ok: false, code: '502 Bad Gateway', status: 502, message: 'The load balancer has no healthy backend to send the request to.', hops, flows: [], page: { html: '<h1>502 Bad Gateway</h1><p>The load balancer has no healthy backend.</p>', servedBy: lb.name } }; };
      if (!backends.length) return refused(`Backend set ${set?.name || listener.set || ''} has no backends.`);
      if (!up.length) { const h = states[0][1]; return refused(`Every backend fails its health check. ${h.reason}`, h.blocked ? { note: 'A load balancer answers 502 when no backend is healthy.', fix: `Allow TCP ${h.blocked} from ${t.subnets.find((s) => lb.subnets.includes(s.id))?.cidr || 'the load balancer subnet'} in the security list of the backend subnet.` } : undefined, h.at); }
      target = t.instances.find((v) => v.privateIp === up[0][0].ip && v.vcn === lb.vcn); back = up[0][0].port;
      hop(lb.id, `Backend set ${set.name}`, `${up.length} of ${backends.length} backend${backends.length === 1 ? '' : 's'} healthy. This request goes to ${target.name}, port ${back}`);
      const lbSubnet = t.subnets.find((s) => lb.subnets.includes(s.id));
      inFrom = lbSubnet ? probeAddress(lbSubnet.cidr) : src;
      // The NSG of the load balancer itself also filters.
      if (lb.nsgs.length) { const ok = !!nsgHit(t, lb.nsgs, 'ingress', source ? src : VISITOR, protocol, port) || !t.nsgs.some((n) => lb.nsgs.includes(n.id)); if (!hop(lb.id, `Network security group of ${lb.name}`, ok ? 'The network security group of the load balancer allows this request.' : 'The network security group of the load balancer does not allow this request.', ok)) return fail('ERR_CONNECTION_TIMED_OUT'); }
    } else {
      if (source) {
        const subnet = t.subnets.find((s) => s.id === source.subnet), r = routeFor(t, subnet, ip);
        if (!source.publicIp) {
          if (r.gateway?.type === 'nat' && r.gateway.enabled) { hop(r.gateway.id, `NAT gateway ${r.gateway.name}`, 'The instance has no public IP, so it goes out through the NAT gateway. Answers come back, new connections from outside do not come in.'); return { ok: true, code: 'Reached the internet', message: '', hops, flows: [] }; }
          hop(source.id, source.name, 'This instance has no public IP address, and its route table has no NAT gateway for this address.', false, { note: 'A NAT gateway lets private instances start connections to the internet. An internet gateway only works for instances with a public IP.' }); return fail('ERR_CONNECTION_TIMED_OUT');
        }
        if (!(r.gateway?.type === 'internet' && r.gateway.enabled)) { hop(r.rt?.id || source.id, `Route table ${r.rt?.name || ''}`, 'The route table of this subnet has no route to an internet gateway, so the packet cannot leave the VCN.', false, { fix: 'Add a route rule: destination 0.0.0.0/0, target the internet gateway.' }); return fail('ERR_CONNECTION_TIMED_OUT'); }
        hop(r.gateway.id, `Internet gateway ${r.gateway.name}`, `Route ${r.rule.dest} sends the packet to the internet gateway.`);
        return { ok: true, code: 'Reached the internet', message: '', hops, flows: [] };
      }
      target = t.instances.find((v) => v.publicIp === ip);
      if (!target) { hop('internet', 'Internet', `Nothing in this tenancy has the address ${ip}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
      hop(target.id, `Public IP of ${target.name}`, `${ip} belongs to ${target.name}`);
      const subnet = t.subnets.find((s) => s.id === target.subnet);
      if (subnet && !subnet.public) { hop(subnet.id, `Subnet ${subnet.name}`, 'This is a private subnet, so its instances cannot be reached from the internet.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
      const r = routeFor(t, subnet, VISITOR);
      if (!(r.gateway?.type === 'internet' && r.gateway.enabled)) { hop(r.rt?.id || subnet?.id || target.id, `Route table ${r.rt?.name || ''}`, 'The route table of this subnet has no route to an internet gateway. Answers to the internet need one.', false, { note: 'Add a route rule with destination 0.0.0.0/0 and the internet gateway as target.' }); return fail('ERR_CONNECTION_TIMED_OUT'); }
      hop(r.gateway.id, `Internet gateway ${r.gateway.name}`, `The internet gateway is enabled, and route ${r.rule.dest} points to it.`);
      inFrom = VISITOR;
    }
  }
  if (!target) { hop('internet', 'No destination', `Nothing has the address ${ip}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  if (target.state !== 'running') { hop(target.id, target.name, `${target.name} is ${target.state}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  const saved = port; if (viaLb) port = back;
  const ok = guard(target, 'ingress', inFrom);
  port = saved;
  if (!ok) return fail('ERR_CONNECTION_TIMED_OUT');
  if (protocol !== 'icmp' && !listeningPorts(target).includes(viaLb ? back : port)) { hop(target.id, target.name, `Nothing listens on port ${viaLb ? back : port} on ${target.name}.`, false); return fail('ERR_CONNECTION_REFUSED'); }
  hop(target.id, target.name, `${target.name} answers.`);
  return { ok: true, code: protocol === 'icmp' ? 'Reply' : '200 OK', status: 200, message: '', hops, flows: [], page: web ? { html: pageFor(target), servedBy: target.name } : undefined };
}
function pageFor(vm) {
  const u = vm.userData || '', echo = /echo\s+(['"])([\s\S]*?)\1\s*(?:\|\s*(?:sudo\s+)?tee\s+|>+\s*)\S*\.html/.exec(u);
  return echo ? echo[2].replace(/\$\(hostname\)/g, vm.name) : `<h1>Hello from ${vm.name}</h1>`;
}

/** A stranger opening a file address. Only buckets with public access let anonymous readers in. */
function bucketRequest(t, { bucket, name, hop, hops }) {
  const b = t.buckets.find((x) => x.name === bucket);
  const answer = (status, code, detail, note) => { hop(b?.id || 'internet', b ? `Bucket ${b.name}` : 'Object Storage', detail, status < 300, note ? { note } : {}); return { ok: status < 300, code: `${status} ${code}`, status, message: detail, hops, flows: [], page: status < 300 ? { object: { bucket, name }, servedBy: b.name } : { html: `<h1>${code}</h1><p>${detail}</p>`, servedBy: 'Object Storage' } }; };
  if (!b) return answer(404, 'BucketNotFound', 'The bucket does not exist.');
  if (b.access === 'NoPublicAccess') return answer(404, 'BucketNotFound', 'The bucket does not exist or you are not authorized to read it.', 'Private buckets answer strangers with "not found", so they do not even tell that the bucket exists. This is the safe setting.');
  if (!name) return answer(404, 'ObjectNotFound', 'No object was named.');
  if (!b.objects.some((o) => o.name === name)) return answer(404, 'ObjectNotFound', 'The object does not exist.');
  if (b.access === 'ObjectReadWithoutList') return answer(200, 'OK', `${name} can be read by anyone who knows its name.`);
  return answer(200, 'OK', `${name} is public, so anyone can read it.`);
}
export async function ociObjectText({ bucket, name }, ws) {
  const { tenancyId } = await import('./workspaces.js'), tenancy = tenancyId(ws);
  const ns = await (await fetch(`${OCI.url}/n`, { headers: authFor(tenancy), signal: AbortSignal.timeout(10_000) })).json();
  const r = await fetch(`${OCI.url}/n/${encodeURIComponent(ns)}/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}`, { headers: authFor(tenancy), signal: AbortSignal.timeout(10_000) });
  return { type: r.headers.get('content-type') || '', text: (await r.text()).slice(0, 200_000) };
}
