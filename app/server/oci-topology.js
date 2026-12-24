import { OCI } from './config.js';
import { tenancyId } from './workspaces.js';

/**
 * Reads one Oracle Cloud tenancy into the shape the canvas, the packet trace and the lab checks use. IDs are OCIDs.
 * The simulator tells tenancies apart by the tenancy OCID in the request signature, which it does not verify,
 * so the app signs its own reads with the workspace's tenancy.
 */
export const authFor = (tenancy) => ({ authorization: `Signature version="1",keyId="${tenancy}/ocid1.user.oc1..cloudsimulator/aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99",algorithm="rsa-sha256",headers="date (request-target) host",signature="Y2xvdWQtc2ltdWxhdG9y"` });

async function get(tenancy, path) {
  const r = await fetch(OCI.url + path, { headers: authFor(tenancy), signal: AbortSignal.timeout(10_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw Object.assign(new Error(`${path.split('?')[0]} answered ${r.status}`), { name: 'OciEngineError' });
  return r.json();
}
/** Reads every page of a list. OCI lists are bare arrays, paged with the opc-next-page header. */
async function list(tenancy, path) {
  const out = []; let page = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(OCI.url + path + (page ? `${path.includes('?') ? '&' : '?'}page=${encodeURIComponent(page)}` : ''), { headers: authFor(tenancy), signal: AbortSignal.timeout(10_000) });
    if (r.status === 404) break;
    if (!r.ok) throw Object.assign(new Error(`${path.split('?')[0]} answered ${r.status}`), { name: 'OciEngineError' });
    const body = await r.json(); out.push(...(Array.isArray(body) ? body : body?.objects || []));
    page = r.headers.get('opc-next-page'); if (!page) break;
  }
  return out;
}
const live = (r) => !['TERMINATED', 'DELETED', 'TERMINATING'].includes(r.lifecycleState);
const q = encodeURIComponent;
const ports = (o) => (o ? [`${o.destinationPortRange?.min ?? o.sourcePortRange?.min ?? 0}-${o.destinationPortRange?.max ?? o.sourcePortRange?.max ?? 65535}`.replace(/^(\d+)-\1$/, '$1')] : []);
const PROTO = { all: 'all', 1: 'icmp', 6: 'tcp', 17: 'udp' };
/** A security rule, in one shape for security lists and network security groups. */
const rule = (r, dir) => ({ dir, proto: PROTO[String(r.protocol).toLowerCase()] || String(r.protocol), stateless: r.isStateless === true, source: r.source || '', sourceType: r.sourceType || 'CIDR_BLOCK', destination: r.destination || '', destinationType: r.destinationType || 'CIDR_BLOCK', ports: ports(r.protocol === '17' || r.protocol === 17 ? r.udpOptions : r.tcpOptions) });

export async function readOci(ws) {
  const tenancy = tenancyId(ws), g = (p) => get(tenancy, p), l = (p) => list(tenancy, p);
  const compartments = (await l(`/20160918/compartments?compartmentId=${q(tenancy)}&compartmentIdInSubtree=true`)).filter((c) => c.lifecycleState === 'ACTIVE');
  const places = [tenancy, ...compartments.map((c) => c.id)];
  const each = async (fn) => (await Promise.all(places.map(fn))).flat();
  const [vcns, subnets, igws, natgws, sgws, routeTables, securityLists, nsgs, instances, lbs, users, groups, policies, vaults, secrets] = await Promise.all([
    each((c) => l(`/20160918/vcns?compartmentId=${q(c)}`)), each((c) => l(`/20160918/subnets?compartmentId=${q(c)}`)), each((c) => l(`/20160918/internetGateways?compartmentId=${q(c)}`)), each((c) => l(`/20160918/natGateways?compartmentId=${q(c)}`)),
    each((c) => l(`/20160918/serviceGateways?compartmentId=${q(c)}`)), each((c) => l(`/20160918/routeTables?compartmentId=${q(c)}`)), each((c) => l(`/20160918/securityLists?compartmentId=${q(c)}`)), each((c) => l(`/20160918/networkSecurityGroups?compartmentId=${q(c)}`)),
    each((c) => l(`/20160918/instances?compartmentId=${q(c)}`)), each((c) => l(`/20170115/loadBalancers?compartmentId=${q(c)}`)),
    l(`/20160918/users?compartmentId=${q(tenancy)}`), l(`/20160918/groups?compartmentId=${q(tenancy)}`), each((c) => l(`/20160918/policies?compartmentId=${q(c)}`)),
    each((c) => l(`/20180608/vaults?compartmentId=${q(c)}`)), each((c) => l(`/20180608/secrets?compartmentId=${q(c)}`)),
  ]);
  const namespace = String(await g('/n') || '');
  const buckets = namespace ? await each((c) => l(`/n/${q(namespace)}/b/?compartmentId=${q(c)}`)) : [];
  const t = { cloud: 'oci', engine: 'oci', account: tenancy, namespace, principals: [], raw: {} };
  const basic = (kind, r) => { t.raw[r.id] = r; return { id: r.id, kind, name: r.displayName || r.name, compartment: r.compartmentId }; };
  t.compartments = compartments.map((c) => ({ ...basic('compartment', c), name: c.name, parent: c.compartmentId, description: c.description || '' }));
  t.vcns = vcns.filter(live).map((v) => ({ ...basic('vcn', v), cidr: v.cidrBlocks?.[0] || v.cidrBlock, cidrs: v.cidrBlocks || [v.cidrBlock], defaultRouteTable: v.defaultRouteTableId, defaultSecurityList: v.defaultSecurityListId }));
  t.subnets = subnets.filter(live).map((s) => ({ ...basic('subnet', s), vcn: s.vcnId, cidr: s.cidrBlock, public: s.prohibitPublicIpOnVnic !== true, routeTable: s.routeTableId, securityLists: s.securityListIds || [], ad: s.availabilityDomain || '' }));
  t.gateways = [...igws.map((x) => ({ ...basic('igw', x), type: 'internet' })), ...natgws.map((x) => ({ ...basic('nat', x), type: 'nat' })), ...sgws.map((x) => ({ ...basic('sgw', x), type: 'service' }))].filter((x) => live(t.raw[x.id])).map((x) => ({ ...x, vcn: t.raw[x.id].vcnId, enabled: t.raw[x.id].isEnabled !== false }));
  t.routeTables = routeTables.filter(live).map((r) => ({ ...basic('rt', r), vcn: r.vcnId, rules: (r.routeRules || []).map((x) => ({ dest: x.destination || x.cidrBlock || '', type: x.destinationType || 'CIDR_BLOCK', target: x.networkEntityId })) }));
  t.securityLists = securityLists.filter(live).map((s) => ({ ...basic('sl', s), vcn: s.vcnId, ingress: (s.ingressSecurityRules || []).map((r) => rule(r, 'ingress')), egress: (s.egressSecurityRules || []).map((r) => rule(r, 'egress')) }));
  t.nsgs = await Promise.all(nsgs.filter(live).map(async (n) => ({ ...basic('nsg', n), vcn: n.vcnId, rules: (await l(`/20160918/networkSecurityGroups/${q(n.id)}/securityRules`)).map((r) => rule({ ...r, source: r.source, destination: r.destination }, r.direction === 'EGRESS' ? 'egress' : 'ingress')) })));
  t.instances = await Promise.all(instances.filter(live).map(async (i) => {
    const v = (await l(`/20160918/vnicAttachments?compartmentId=${q(i.compartmentId)}&instanceId=${q(i.id)}`)).find((a) => a.lifecycleState === 'ATTACHED');
    const vnic = v ? await g(`/20160918/vnics/${q(v.vnicId)}`) : null, subnet = t.subnets.find((s) => s.id === (vnic?.subnetId || v?.subnetId));
    let userData = ''; try { userData = Buffer.from(i.metadata?.user_data || '', 'base64').toString('utf8'); } catch { /* not text */ }
    return { ...basic('instance', i), state: String(i.lifecycleState).toLowerCase(), shape: i.shape, ad: i.availabilityDomain, subnet: subnet?.id || '', vcn: subnet?.vcn || '', privateIp: vnic?.privateIp || '', publicIp: vnic?.publicIp || '', nsgs: vnic?.nsgIds || [], userData };
  }));
  t.lbs = lbs.filter((x) => x.lifecycleState !== 'DELETED').map((x) => {
    const b = basic('lb', x), subnet = t.subnets.find((s) => x.subnetIds?.includes(s.id));
    return {
      ...b, subnets: x.subnetIds || [], vcn: subnet?.vcn || '', private: x.isPrivate === true, nsgs: x.networkSecurityGroupIds || [], shape: x.shapeName,
      addresses: (x.ipAddresses || []).map((a) => a.ipAddress), state: String(x.lifecycleState).toLowerCase(),
      listeners: Object.values(x.listeners || {}).map((y) => ({ name: y.name, port: y.port, protocol: y.protocol, set: y.defaultBackendSetName })),
      sets: Object.entries(x.backendSets || {}).map(([name, s]) => ({ name, policy: s.policy, check: { protocol: s.healthChecker?.protocol || 'TCP', port: s.healthChecker?.port || 0, path: s.healthChecker?.urlPath || '/' }, backends: (s.backends || []).map((k) => ({ ip: k.ipAddress, port: k.port, drain: k.drain === true, offline: k.offline === true, backup: k.backup === true, weight: k.weight ?? 1 })) })),
    };
  });
  // floci-oci gives every load balancer 127.0.0.1. Give each one a stable address from the documentation range instead.
  const used = new Set();
  for (const lb of t.lbs) {
    let real = lb.addresses.find((a) => a && a !== '127.0.0.1');
    if (!real) { let h = 0; for (const ch of lb.id) h = (h * 31 + ch.charCodeAt(0)) % 200; while (used.has(h)) h = (h + 1) % 200; used.add(h); real = `${lb.private ? '10.255.255' : '203.0.113'}.${h + 20}`; }
    lb.address = real;
  }
  t.buckets = await Promise.all(buckets.map(async (b) => {
    const full = await g(`/n/${q(namespace)}/b/${q(b.name)}`) || b, objects = await list(tenancy, `/n/${q(namespace)}/b/${q(b.name)}/o/?fields=size`);
    t.raw[full.id || b.name] = full;
    return { id: full.id || `bucket/${b.name}`, kind: 'bucket', name: b.name, compartment: full.compartmentId, access: full.publicAccessType || 'NoPublicAccess', tier: full.storageTier || 'Standard', versioning: full.versioning === 'Enabled', objects: objects.map((o) => ({ name: o.name, size: Number(o.size || 0) })) };
  }));
  t.vaults = vaults.filter((v) => !['DELETED', 'PENDING_DELETION', 'SCHEDULING_DELETION'].includes(v.lifecycleState)).map((v) => ({ ...basic('vault', v), type: v.vaultType || 'DEFAULT' }));
  t.secrets = secrets.filter((s) => !['DELETED', 'PENDING_DELETION', 'SCHEDULING_DELETION'].includes(s.lifecycleState)).map((s) => ({ ...basic('secret', s), name: s.secretName || s.displayName || s.name, vault: s.vaultId, state: s.lifecycleState }));
  t.users = users.filter((u) => u.lifecycleState !== 'DELETED').map((u) => ({ ...basic('user', u), name: u.name, email: u.email || '' }));
  t.groups = groups.filter((x) => x.lifecycleState !== 'DELETED').map((x) => ({ ...basic('group', x), name: x.name }));
  t.policies = policies.filter((p) => p.lifecycleState !== 'DELETED').map((p) => ({ ...basic('policy', p), name: p.name, statements: p.statements || [], description: p.description || '' }));
  return t;
}
const KEYS = ['compartments', 'vcns', 'subnets', 'gateways', 'routeTables', 'securityLists', 'nsgs', 'instances', 'lbs', 'buckets', 'vaults', 'secrets', 'users', 'groups', 'policies'];
/** What the page shows while the engine is still starting. */
export const emptyOci = (ws) => ({ cloud: 'oci', engine: 'oci', demo: true, account: tenancyId(ws), namespace: '', principals: [], raw: {}, ...Object.fromEntries(KEYS.map((k) => [k, []])) });
/** Every object the canvas can show, in one list. */
export const ociAll = (t) => Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind);
