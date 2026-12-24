import { AZURE } from './config.js';
import { inCidr, parseCidr } from '../public/cidr.js';
import { listeningPorts, pageOf } from './trace.js';

// Azure's packet path, worked out from the topology object. No Azure calls here, so every rule can be unit tested.
const VISITOR = '198.51.100.24', PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
const isPrivate = (ip) => PRIVATE.some((r) => inCidr(ip, r));

/** The address ranges a VNet's "VirtualNetwork" tag covers: its own and those of connected peers. */
function reachable(t, vnetId) {
  const v = t.vnets.find((x) => x.id === vnetId); if (!v) return [];
  return [v, ...v.peerings.filter((p) => connected(t, vnetId, p.to)).map((p) => t.vnets.find((x) => x.id === p.to))].flatMap((x) => x.cidrs);
}
const half = (t, a, b) => t.vnets.find((x) => x.id === a)?.peerings.some((p) => p.to === b);
/** Peering only works when both sides have it. */
export const connected = (t, a, b) => half(t, a, b) && half(t, b, a);

function matches(list, ip, nets) {
  return list.some((p) => p === '*' || /^any$/i.test(p) || (/^internet$/i.test(p) ? !isPrivate(ip) && !nets.some((n) => inCidr(ip, n)) : /^virtualnetwork$/i.test(p) ? nets.some((n) => inCidr(ip, n)) : /^azureloadbalancer$/i.test(p) ? ip === '168.63.129.16' : inCidr(ip, p.includes('/') ? p : p + '/32')));
}
const portIn = (list, port) => list.some((p) => { if (p === '*') return true; const [a, b = a] = String(p).split('-').map(Number); return port >= a && port <= b; });
/** Azure reads NSG rules by priority, lowest number first, and stops at the first match. */
export function nsgDecision(t, nsgId, dir, { src, dst, port, proto, vnet }) {
  const g = t.nsgs.find((x) => x.id === nsgId); if (!g) return null;
  const nets = reachable(t, vnet);
  const hit = [...g.rules, ...g.defaults].filter((r) => r.dir === dir).sort((a, b) => a.priority - b.priority).find((r) => ['*', 'any', proto].includes(r.proto) && matches(r.from, src, nets) && matches(r.to, dst, nets) && (proto === 'icmp' || portIn(r.ports, port)));
  return { nsg: g, rule: hit || { name: 'DenyAll' + (dir === 'inbound' ? 'InBound' : 'OutBound'), priority: 65500 }, allow: !!hit?.allow };
}

const FAIL = { ERR_NAME_NOT_RESOLVED: 'The server\'s address could not be found.', ERR_CONNECTION_TIMED_OUT: 'It took too long to respond.', ERR_CONNECTION_REFUSED: 'The server refused to connect.' };

export function azureTrace(t, { from = 'internet', to = '', protocol = 'tcp', port }) {
  const hops = [], hop = (id, title, detail, ok = true, more = {}) => { hops.push({ id, title, detail, ok, ...more }); return ok; };
  const fail = (code) => ({ ok: false, code, message: FAIL[code] || '', hops, flows: [] });
  let url = null; if (/^https?:\/\//i.test(to)) { try { url = new URL(to); } catch { /* handled below */ } }
  const web = !!url, host = (url?.hostname || String(to).trim()).toLowerCase().replace(/:(\d+)$/, (_m, p) => { port ||= Number(p); return ''; });
  port = Number(web ? url.port || (url.protocol === 'https:' ? 443 : 80) : port) || 80;
  const sourceVm = from === 'internet' ? null : t.vms.find((v) => v.id === from), what = protocol === 'icmp' ? 'ping' : `${protocol.toUpperCase()} ${port}`;
  hop(sourceVm?.id || 'internet', sourceVm ? sourceVm.name : 'Internet', sourceVm ? `${sourceVm.privateIp} sends ${what} to ${host}` : `A visitor at ${VISITOR} sends ${what} to ${host}`);
  if (sourceVm && sourceVm.state !== 'running') { hop(sourceVm.id, sourceVm.name, `The VM is ${sourceVm.state}, so it cannot send anything.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }

  const store = /^([a-z0-9]{3,24})\.blob\.core\.windows\.net$/.exec(host);
  if (store) return blobRequest(t, { account: store[1], url, hop, fail, hops });

  // Where does the name or address lead?
  let ip = /^\d+(\.\d+){3}$/.test(host) ? host : '';
  if (!ip) { const p = t.ips.find((x) => x.fqdn && x.fqdn.toLowerCase() === host); if (!p) { hop('internet', 'DNS', `No record for ${host}.`, false); return fail('ERR_NAME_NOT_RESOLVED'); } ip = p.address; hop(p.id, 'DNS', `${host} is ${ip}`); }
  const pip = t.ips.find((x) => x.address === ip), subnetOf = (id) => t.subnets.find((s) => s.id === id);
  const src = sourceVm ? sourceVm.privateIp : VISITOR;

  const guard = (nic, dir, view) => {
    // Inbound traffic meets the subnet's group first, then the network card's. Outbound is the other way round.
    const s = subnetOf(nic.subnet), order = dir === 'inbound' ? [[s?.nsg, s], [nic.nsg, nic]] : [[nic.nsg, nic], [s?.nsg, s]];
    for (const [id, where] of order) {
      const d = id && nsgDecision(t, id, dir, { ...view, proto: protocol, port, vnet: s?.vnet }); if (!d) continue;
      const said = `Rule ${d.rule.name} (priority ${d.rule.priority}) ${d.allow ? 'allows' : 'denies'} ${what} ${dir === 'inbound' ? 'from ' + view.src : 'to ' + view.dst}`;
      if (!hop(id, `NSG ${d.nsg.name} on ${where.name}, ${dir}`, said, d.allow, d.allow ? {} : { note: 'Azure drops the packet without an answer, so the sender sees a timeout.', fix: `az network nsg rule create -g ${d.nsg.group} --nsg-name ${d.nsg.name} -n allow-${port} --priority ${Math.max(100, Math.min(4096, (d.rule.priority > 4096 ? 1000 : d.rule.priority) - 10))} --direction ${dir === 'inbound' ? 'Inbound' : 'Outbound'} --access Allow --protocol ${protocol === 'icmp' ? 'Icmp' : protocol === 'udp' ? 'Udp' : 'Tcp'} --destination-port-ranges ${protocol === 'icmp' ? "'*'" : port}` })) return false;
    }
    return true;
  };
  const sourceNic = sourceVm && t.nics.find((n) => n.id === sourceVm.nic);
  const inside = !pip && isPrivate(ip);
  if (sourceNic) {
    if (!guard(sourceNic, 'outbound', { src, dst: ip })) return fail('ERR_CONNECTION_TIMED_OUT');
    const table = t.routes.find((r) => r.id === subnetOf(sourceNic.subnet)?.routes), route = table?.routes.filter((r) => parseCidr(r.dest) && inCidr(ip, r.dest)).sort((a, b) => parseCidr(b.dest).prefix - parseCidr(a.dest).prefix)[0];
    if (route) { const ok = !/^none$/i.test(route.hop); if (!hop(table.id, `Route table ${table.name}`, `${route.dest} goes to ${route.hop}${route.ip ? ' ' + route.ip : ''}${ok ? '' : ', which drops the packet'}`, ok)) return fail('ERR_CONNECTION_TIMED_OUT'); }
    if (!pip && !inside) { hop('internet', 'Internet', 'The packet leaves Azure through its outbound address.'); return { ok: true, code: 'Reached the internet', message: '', hops, flows: [] }; }
  }

  // Pick the network cards that should answer: one card, or everything behind a load balancer.
  let nics = [], backPort = port, balancer = null;
  if (inside) {
    if (!sourceVm) { hop('internet', 'Private address', `${ip} is a private address. It cannot be reached from the internet.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
    const home = subnetOf(sourceNic?.subnet)?.vnet, same = (n) => { const v = subnetOf(n.subnet)?.vnet; return v === home || connected(t, home, v); };
    const found = t.nics.filter((n) => n.privateIp === ip); nics = found.filter(same);
    if (found.length && !nics.length) { hop(subnetOf(found[0].subnet)?.vnet, 'No path between the networks', 'These two VNets are not peered in both directions.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  } else if (pip) {
    nics = t.nics.filter((n) => n.ip === pip.id);
    balancer = t.lbs.find((l) => l.fronts.some((f) => f.ip === pip.id));
    hop(pip.id, `Public IP ${pip.name}`, `${ip} belongs to ${balancer ? 'load balancer ' + balancer.name : nics[0]?.name || 'nothing'}`, !!(balancer || nics.length));
    if (balancer) {
      const front = balancer.fronts.find((f) => f.ip === pip.id), rule = balancer.rules.find((r) => r.front === front.id && r.port === port);
      if (!hop(balancer.id, `Load balancer ${balancer.name}`, rule ? `Rule ${rule.name} sends port ${port} to port ${rule.backPort}` : `No rule listens on port ${port}`, !!rule)) return fail('ERR_CONNECTION_TIMED_OUT');
      nics = t.nics.filter((n) => n.pools.some((p) => rule.pools.includes(p))); backPort = rule.backPort;
      if (!nics.length) { hop(balancer.id, 'Backend pool', 'The pool is empty, so there is nothing to send the request to.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
      const up = nics.filter((n) => backendHealth(t, balancer, rule, n).ok);
      if (!up.length) { const h = backendHealth(t, balancer, rule, nics[0]); hop(h.at || balancer.id, 'Health probe', `Every backend fails its probe. ${h.reason}`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
      nics = up;
    }
  }
  const nic = nics[0]; if (!nic) { hop(sourceVm?.id || 'internet', 'Nobody home', `Nothing uses ${ip}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  port = backPort;
  const s = subnetOf(nic.subnet);
  if (!sourceVm && !s?.nsg && !nic.nsg && pip?.sku === 'Standard') { hop(nic.id, nic.name, 'A Standard public IP is closed until a network security group allows the traffic. This card and its subnet have none.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  if (!guard(nic, 'inbound', { src: sourceVm && pip ? sourceVm.publicIp || VISITOR : src, dst: nic.privateIp })) return fail('ERR_CONNECTION_TIMED_OUT');
  const vm = t.vms.find((v) => v.nic === nic.id);
  if (!vm) { hop(nic.id, nic.name, 'No virtual machine uses this network card.', false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  if (vm.state !== 'running') { hop(vm.id, vm.name, `The VM is ${vm.state}.`, false); return fail('ERR_CONNECTION_TIMED_OUT'); }
  if (protocol === 'icmp') { hop(vm.id, vm.name, 'Answers the ping.'); return { ok: true, code: 'Reply received', message: '', hops, flows: [] }; }
  if (!listeningPorts(vm).includes(port)) { hop(vm.id, vm.name, `Nothing listens on port ${port}.`, false, { note: 'The packet arrived, so the network is fine. The program on the server is not.' }); return fail('ERR_CONNECTION_REFUSED'); }
  hop(vm.id, vm.name, `Port ${port} answers`);
  if (!web) return { ok: true, code: 'Connected', message: '', hops, flows: [] };
  const html = pageOf(vm).replaceAll(`ip-${(vm.privateIp || '').replaceAll('.', '-')}.ec2.internal`, vm.name);
  return { ok: true, code: '200 OK', status: 200, message: '', hops, flows: [], page: { html, servedBy: vm.name } };
}

/** A stranger opening a blob address. Azure answers 409 when the account forbids public access and 404 when only the container does. */
function blobRequest(t, { account, url, hop, fail, hops }) {
  const s = t.storage.find((x) => x.name === account);
  if (!s) { hop('internet', 'DNS', `No storage account is called ${account}.`, false); return fail('ERR_NAME_NOT_RESOLVED'); }
  const [, box = '', ...rest] = decodeURIComponent(url?.pathname || '/').split('/'), name = rest.join('/'), c = s.containers.find((x) => x.name === box);
  const answer = (status, code, detail, note) => { hop(s.id, `Storage account ${s.name}`, detail, status < 300, note ? { note } : {}); return { ok: status < 300, code: `${status} ${code}`, status, message: detail, hops, flows: [], page: status < 300 ? { blob: { account, container: box, name }, servedBy: s.name } : { html: `<h1>${status} ${code}</h1><p>${detail}</p>`, servedBy: s.name } }; };
  if (url?.protocol === 'http:' && s.httpsOnly) return answer(400, 'AccountRequiresHttps', 'The account accepts HTTPS only.');
  if (!s.publicBlobs) return answer(409, 'PublicAccessNotPermitted', 'Public access is not permitted on this storage account.', 'This is the safe setting. People and apps sign in instead, or get a link that expires (a SAS).');
  if (!c || c.access === 'None') return answer(404, 'ResourceNotFound', 'The specified resource does not exist.', 'The container is private. Azure says "not found" so that strangers learn nothing.');
  const b = c.blobs.find((x) => x.name === name);
  return b ? answer(200, 'OK', `${box}/${name} is public, so anyone can read it.`) : answer(404, 'BlobNotFound', 'The specified blob does not exist.');
}
export async function blobText({ account, container, name }) {
  const r = await fetch(`${AZURE.url}/${account}/${container}/${name.split('/').map(encodeURIComponent).join('/')}`, { headers: { authorization: 'Bearer simulator' }, signal: AbortSignal.timeout(10_000) });
  return { type: r.headers.get('content-type') || '', text: (await r.text()).slice(0, 200_000) };
}

/** Whether a load balancer would send traffic to this card, and why not. */
export function backendHealth(t, lb, rule, nic) {
  const vm = t.vms.find((v) => v.nic === nic.id), probe = lb.probes.find((p) => p.id === rule.probe), port = probe?.port || rule.backPort, s = t.subnets.find((x) => x.id === nic.subnet);
  if (!vm || vm.state !== 'running') return { ok: false, at: vm?.id || nic.id, reason: `${vm?.name || nic.name} is not running.` };
  for (const id of [s?.nsg, nic.nsg]) {
    const d = id && nsgDecision(t, id, 'inbound', { src: '168.63.129.16', dst: nic.privateIp, port, proto: 'tcp', vnet: s?.vnet });
    if (d && !d.allow) return { ok: false, at: id, reason: `${d.nsg.name} rule ${d.rule.name} blocks the probe to port ${port}.` };
  }
  return listeningPorts(vm).includes(port) ? { ok: true, reason: '' } : { ok: false, at: vm.id, reason: `Nothing listens on port ${port} on ${vm.name}.` };
}
