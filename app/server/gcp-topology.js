import { GCP } from './config.js';
import { projectId } from './workspaces.js';

/**
 * Reads one Google Cloud project into the shape the canvas, the packet trace and the lab checks use. Every ID is
 * the path below the project, such as zones/us-central1-a/instances/vm-web, so links between resources just match.
 */
const last = (s) => String(s || '').split('/').pop();
export const pathOf = (link) => /(?:^|\/)projects\/[^/]+\/(.+)$/.exec(link || '')?.[1] || String(link || '');

async function get(path, method = 'GET') {
  const r = await fetch(GCP.url + path, { method, signal: AbortSignal.timeout(10_000), ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) });
  if (r.status === 404) return null;
  if (!r.ok) throw Object.assign(new Error(`${path.split('?')[0]} answered ${r.status}`), { name: 'GcpEngineError' });
  return r.json();
}
/** Reads every page of a list. */
async function list(path, key, method = 'GET') {
  const out = []; let page = '';
  for (let i = 0; i < 20; i++) {
    const r = await get(`${path}${path.includes('?') ? '&' : '?'}${page && `pageToken=${encodeURIComponent(page)}`}`, method);
    out.push(...(r?.[key] || [])); page = r?.nextPageToken; if (!page) break;
  }
  return out;
}
async function everywhere(base, kind) {
  const r = await get(`${base}/aggregated/${kind}?maxResults=500`);
  return Object.entries(r?.items || {}).filter(([scope]) => scope !== 'global').flatMap(([, v]) => v[kind] || []);
}
const bindings = (policy, scope, scopeName) => (policy?.bindings || []).flatMap((b) => (b.members || []).map((m) => ({ who: m, role: b.role, scope, scopeName })));

/**
 * floci-gcp fills in the default sourceRanges ["0.0.0.0/0"] on an ingress rule that uses sourceTags or
 * sourceServiceAccounts and has no source ranges of its own. Real Google Cloud leaves sourceRanges empty there,
 * so drop that default; otherwise a rule meant only for tagged servers looks open to the whole internet.
 */
export function sourceRangesOf(f) {
  const ranges = f.sourceRanges || [];
  const byIdentity = (f.sourceTags || []).length > 0 || (f.sourceServiceAccounts || []).length > 0;
  if (byIdentity && f.direction !== 'EGRESS' && ranges.length === 1 && ranges[0] === '0.0.0.0/0') return [];
  return ranges;
}
export async function readGcp(ws) {
  const project = projectId(ws), base = `/compute/v1/projects/${project}`, all = (kind) => list(`${base}/global/${kind}?maxResults=500`, 'items');
  const [networks, subnets, firewalls, instances, regional, global, rules, proxies, maps, services, checks, negs, buckets, accounts, policy, secrets, zones] = await Promise.all([
    all('networks'), everywhere(base, 'subnetworks'), all('firewalls'), everywhere(base, 'instances'), everywhere(base, 'addresses'), all('addresses'), all('forwardingRules'), all('targetHttpProxies'), all('urlMaps'), all('backendServices'), all('healthChecks'), everywhere(base, 'networkEndpointGroups'),
    list(`/storage/v1/b?project=${project}`, 'items'), list(`/v1/projects/${project}/serviceAccounts?pageSize=100`, 'accounts'), get(`/v1/projects/${project}:getIamPolicy`, 'POST'), list(`/v1/projects/${project}/secrets?pageSize=100`, 'secrets'), list(`/dns/v1/projects/${project}/managedZones`, 'managedZones'),
  ]);
  const t = { cloud: 'gcp', engine: 'gcp', account: project, principals: [], raw: {} };
  const basic = (kind, r) => { const id = pathOf(r.selfLink); t.raw[id] = r; return { id, kind, name: r.name, region: last(r.region), zone: last(r.zone) }; };
  t.vpcs = networks.map((n) => ({ ...basic('vpc', n), auto: n.autoCreateSubnetworks === true }));
  t.subnets = subnets.map((s) => ({ ...basic('subnet', s), vpc: pathOf(s.network), cidr: s.ipCidrRange, privateGoogle: s.privateIpGoogleAccess === true }));
  t.firewalls = firewalls.map((f) => ({
    ...basic('fw', f), vpc: pathOf(f.network), priority: f.priority ?? 1000, dir: f.direction === 'EGRESS' ? 'egress' : 'ingress', allow: !f.denied?.length, disabled: f.disabled === true,
    what: (f.denied?.length ? f.denied : f.allowed || []).map((a) => ({ proto: String(a.IPProtocol).toLowerCase(), ports: (a.ports || []).map(String) })),
    from: sourceRangesOf(f), to: f.destinationRanges || [], fromTags: f.sourceTags || [], tags: f.targetTags || [], fromAccounts: f.sourceServiceAccounts || [], accounts: f.targetServiceAccounts || [],
  })).sort((a, b) => a.priority - b.priority || a.allow - b.allow);
  t.ips = [...regional, ...global].map((a) => ({ ...basic('ip', a), address: a.address, status: a.status, internal: a.addressType === 'INTERNAL' })).filter((a) => !a.internal);
  t.vms = instances.map((v) => {
    const n = v.networkInterfaces?.[0] || {}, meta = Object.fromEntries((v.metadata?.items || []).map((i) => [i.key, i.value])), publicIp = n.accessConfigs?.[0]?.natIP || '', b = basic('vm', v);
    return { ...b, region: b.zone.replace(/-[a-z]$/, ''), size: last(v.machineType), state: String(v.status).toLowerCase(), tags: v.tags?.items || [], vpc: pathOf(n.network), subnet: pathOf(n.subnetwork), privateIp: n.networkIP || '', publicIp, ip: t.ips.find((a) => a.address === publicIp)?.id || '', external: !!n.accessConfigs?.length, account: v.serviceAccounts?.[0]?.email || '', userData: meta['startup-script'] || '' };
  });
  t.checks = checks.map((h) => ({ ...basic('check', h), port: h.httpHealthCheck?.port || 80, path: h.httpHealthCheck?.requestPath || '/' }));
  t.negs = await Promise.all(negs.map(async (g) => {
    const b = basic('neg', g), items = await list(`${base}/${b.id}/listNetworkEndpoints?maxResults=500`, 'items', 'POST');
    return { ...b, vpc: pathOf(g.network), subnet: pathOf(g.subnetwork), endpoints: items.map(({ networkEndpoint: e }) => ({ vm: t.vms.find((v) => v.zone === b.zone && v.name === last(e.instance))?.id || '', name: last(e.instance), ip: e.ipAddress, port: Number(e.port || g.defaultPort || 80) })) };
  }));
  t.services = services.map((s) => ({ ...basic('service', s), check: pathOf(s.healthChecks?.[0]), negs: (s.backends || []).map((b) => pathOf(b.group)) }));
  // One load balancer on the canvas is one URL map, together with everything in front of it and behind it.
  t.lbs = maps.map((m) => {
    const b = basic('lb', m), mine = proxies.filter((p) => pathOf(p.urlMap) === b.id), hosts = (m.hostRules || []).map((h) => ({ hosts: h.hosts || [], matcher: h.pathMatcher }));
    for (const p of mine) t.raw[pathOf(p.selfLink)] = p;
    return {
      ...b, service: pathOf(m.defaultService), proxies: mine.map((p) => ({ id: pathOf(p.selfLink), name: p.name })),
      fronts: rules.filter((r) => mine.some((p) => pathOf(p.selfLink) === pathOf(r.target))).map((r) => ({ id: pathOf(r.selfLink), name: r.name, address: r.IPAddress, ip: t.ips.find((a) => a.address === r.IPAddress)?.id || '', port: Number(String(r.portRange || r.ports?.[0] || 80).split('-')[0]) })),
      hosts, matchers: (m.pathMatchers || []).map((x) => ({ name: x.name, service: pathOf(x.defaultService), rules: (x.pathRules || []).map((q) => ({ paths: q.paths || [], service: pathOf(q.service) })) })),
    };
  });
  for (const r of rules) t.raw[pathOf(r.selfLink)] = r;
  t.roles = bindings(policy, 'project', project);
  t.accounts = accounts.map((a) => { const id = `serviceAccounts/${a.email}`; t.raw[id] = a; return { id, kind: 'account', name: a.email.split('@')[0], email: a.email, title: a.displayName || '', disabled: a.disabled === true }; });
  t.buckets = await Promise.all(buckets.map(async (b) => {
    const id = `buckets/${b.name}`, path = `/storage/v1/b/${encodeURIComponent(b.name)}`, [objects, access] = await Promise.all([list(`${path}/o?versions=true&maxResults=1000`, 'items'), get(`${path}/iam`)]);
    t.raw[id] = b; t.roles.push(...bindings(access, id, b.name));
    return { id, kind: 'bucket', name: b.name, location: b.location, storageClass: b.storageClass, versioning: b.versioning?.enabled === true, uniform: b.iamConfiguration?.uniformBucketLevelAccess?.enabled === true, prevention: b.iamConfiguration?.publicAccessPrevention === 'enforced', lifecycle: (b.lifecycle?.rule || []).map((r) => ({ action: r.action?.type, to: r.action?.storageClass || '', age: r.condition?.age, newer: r.condition?.numNewerVersions, live: r.condition?.isLive })), objects: objects.map((o) => ({ name: o.name, size: Number(o.size), generation: String(o.generation), live: !o.timeDeleted, storageClass: o.storageClass })) };
  }));
  t.secrets = await Promise.all(secrets.map(async (s) => {
    const name = last(s.name), id = `secrets/${name}`, path = `/v1/projects/${project}/secrets/${name}`, [versions, access] = await Promise.all([list(`${path}/versions?pageSize=100`, 'versions'), get(`${path}:getIamPolicy`)]);
    t.raw[id] = s; t.roles.push(...bindings(access, id, name));
    return { id, kind: 'secret', name, versions: versions.map((v) => ({ id: last(v.name), state: String(v.state).toLowerCase() })) };
  }));
  t.zones = await Promise.all(zones.map(async (z) => {
    const id = `managedZones/${z.name}`; t.raw[id] = z;
    return { id, kind: 'zone', name: z.name, domain: z.dnsName, private: z.visibility === 'private', records: (await list(`/dns/v1/projects/${project}/managedZones/${z.name}/rrsets`, 'rrsets')).map((r) => ({ name: r.name, type: r.type, ttl: r.ttl, values: r.rrdatas || [] })) };
  }));
  return t;
}
/** What the page shows while the engine is still starting. */
export const emptyGcp = (ws) => ({ cloud: 'gcp', engine: 'gcp', demo: true, account: projectId(ws), principals: [], raw: {}, ...Object.fromEntries(['vpcs', 'subnets', 'firewalls', 'ips', 'vms', 'checks', 'negs', 'services', 'lbs', 'roles', 'accounts', 'buckets', 'secrets', 'zones'].map((k) => [k, []])) });
/** Every object the canvas can show, in one list. */
export const gcpAll = (t) => Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind);
