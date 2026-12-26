import { AZURE } from './config.js';
import { subscriptionId } from './workspaces.js';

/** Azure IDs differ in upper and lower case between calls, so everything here is keyed by the lowercase ID. */
const low = (s) => String(s || '').toLowerCase(), last = (id) => String(id || '').split('/').pop();
const rgOf = (id) => /\/resourcegroups\/([^/]+)/i.exec(id || '')?.[1] || '';

async function get(path, headers = {}) {
  const r = await fetch(AZURE.url + path, { headers, signal: AbortSignal.timeout(10_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw Object.assign(new Error(`${path.split('?')[0]} answered ${r.status}`), { name: 'AzureEngineError' });
  return r;
}
const list = async (path) => (await (await get(path))?.json())?.value || [];
const TYPES = {
  vnets: ['Microsoft.Network/virtualNetworks', '2024-05-01'], nsgs: ['Microsoft.Network/networkSecurityGroups', '2024-05-01'], nics: ['Microsoft.Network/networkInterfaces', '2024-05-01'],
  ips: ['Microsoft.Network/publicIPAddresses', '2024-05-01'], routes: ['Microsoft.Network/routeTables', '2024-05-01'], lbs: ['Microsoft.Network/loadBalancers', '2024-05-01'], nats: ['Microsoft.Network/natGateways', '2024-05-01'],
  privateZones: ['Microsoft.Network/privateDnsZones', '2024-06-01'], zones: ['Microsoft.Network/dnsZones', '2018-05-01'], vms: ['Microsoft.Compute/virtualMachines', '2024-07-01'],
  storage: ['Microsoft.Storage/storageAccounts', '2023-05-01'], vaults: ['Microsoft.KeyVault/vaults', '2023-07-01'], identities: ['Microsoft.ManagedIdentity/userAssignedIdentities', '2023-01-31'],
  workspaces: ['Microsoft.OperationalInsights/workspaces', '2022-10-01'], roles: ['Microsoft.Authorization/roleAssignments', '2022-04-01'],
};
const roleNames = new Map();
async function roleName(id) {
  const key = last(id); if (roleNames.has(key)) return roleNames.get(key);
  const name = (await (await get(`${id}?api-version=2022-04-01`))?.json())?.properties?.roleName || key;
  roleNames.set(key, name); return name;
}
/** The data plane, addressed by path. The token is not checked, it only has to be there. */
const DATA = { authorization: 'Bearer simulator' };
async function blobs(account, container) {
  const xml = await (await get(`/${account}/${container}?restype=container&comp=list`, DATA))?.text() || '';
  const text = (s, tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(s)?.[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&') || '', out = [];
  for (const [, b] of xml.matchAll(/<Blob>([\s\S]*?)<\/Blob>/g)) {
    const name = text(b, 'Name');
    out.push({ name, size: Number(text(b, 'Content-Length')), tier: text(b, 'AccessTier') });
  }
  return out;
}
const many = (one, all) => (all?.length ? all : one === undefined || one === null || one === '' ? [] : [one]);
const rule = (r) => { const p = r.properties || {}; return { name: r.name, priority: p.priority, dir: low(p.direction), allow: low(p.access) === 'allow', proto: low(p.protocol) || '*', from: many(p.sourceAddressPrefix, p.sourceAddressPrefixes), to: many(p.destinationAddressPrefix, p.destinationAddressPrefixes), ports: many(p.destinationPortRange, p.destinationPortRanges) }; };
const refs = (l) => (l || []).map((x) => low(x.id));

/**
 * Turn the virtualNetworks listing into VNets with their peerings.
 * floci-az lists each peering as its own item (.../virtualNetworks/<vnet>/virtualNetworkPeerings/<name>) instead of
 * nesting it under the VNet, and it does not report peeringState. Attach those items to their parent VNet, and call a
 * peering Connected when the other side has the matching peering back, otherwise Initiated.
 */
export function azureVnets(items, basic = (kind, r) => ({ id: low(r.id), arm: r.id, kind, name: r.name, group: rgOf(r.id), location: r.location, tags: r.tags || {} })) {
  const isPeering = (v) => /\/virtualnetworkpeerings\//i.test(v.id || '');
  const peerItems = items.filter(isPeering);
  const vnets = items.filter((v) => !isPeering(v)).map((v) => ({ ...basic('vnet', v), cidrs: v.properties?.addressSpace?.addressPrefixes || [], peerings: (v.properties?.virtualNetworkPeerings || []).map((p) => ({ name: p.name, to: low(p.properties?.remoteVirtualNetwork?.id), state: p.properties?.peeringState })) }));
  for (const p of peerItems) {
    const parent = vnets.find((v) => v.id === low(p.id).replace(/\/virtualnetworkpeerings\/[^/]+$/, ''));
    if (parent && !parent.peerings.some((x) => x.name === p.name)) parent.peerings.push({ name: p.name, to: low(p.properties?.remoteVirtualNetwork?.id), state: p.properties?.peeringState });
  }
  for (const v of vnets) for (const p of v.peerings) if (!p.state) p.state = vnets.find((x) => x.id === p.to)?.peerings.some((q) => q.to === v.id) ? 'Connected' : 'Initiated';
  return vnets;
}
export async function readAzure(ws) {
  const sub = subscriptionId(ws), base = `/subscriptions/${sub}`;
  const [groups, ...lists] = await Promise.all([list(`${base}/resourceGroups?api-version=2021-04-01`), ...Object.values(TYPES).map(([type, v]) => list(`${base}/providers/${type}?api-version=${v}`))]);
  const got = Object.fromEntries(Object.keys(TYPES).map((k, i) => [k, lists[i]]));
  // The simulator hands back what Azure never would: the password a VM was created with.
  for (const v of got.vms) delete v.properties?.osProfile?.adminPassword;
  const basic = (kind, r) => ({ id: low(r.id), arm: r.id, kind, name: r.name, group: rgOf(r.id), location: r.location, tags: r.tags || {} });
  const t = { cloud: 'azure', engine: 'azure', account: sub, principals: [], raw: {} };
  t.groups = groups.map((g) => ({ ...basic('group', g), group: g.name }));
  t.vnets = azureVnets(got.vnets, basic);
  t.subnets = got.vnets.flatMap((v) => (v.properties.subnets || []).map((s) => ({ ...basic('subnet', s), location: v.location, vnet: low(v.id), cidr: s.properties.addressPrefix || s.properties.addressPrefixes?.[0] || '', nsg: low(s.properties.networkSecurityGroup?.id), routes: low(s.properties.routeTable?.id), nat: low(s.properties.natGateway?.id) })));
  t.nsgs = got.nsgs.map((g) => ({ ...basic('nsg', g), rules: (g.properties.securityRules || []).map(rule).sort((a, b) => a.priority - b.priority), defaults: (g.properties.defaultSecurityRules || []).map(rule) }));
  t.ips = got.ips.map((p) => ({ ...basic('ip', p), address: p.properties.ipAddress, fqdn: p.properties.dnsSettings?.fqdn || '', sku: p.sku?.name || 'Basic' }));
  t.nics = got.nics.map((n) => { const c = n.properties.ipConfigurations?.[0]?.properties || {}; return { ...basic('nic', n), subnet: low(c.subnet?.id), privateIp: c.privateIPAddress, ip: low(c.publicIPAddress?.id), nsg: low(n.properties.networkSecurityGroup?.id), pools: refs(c.loadBalancerBackendAddressPools) }; });
  t.routes = got.routes.map((r) => ({ ...basic('routes', r), routes: (r.properties.routes || []).map((x) => ({ name: x.name, dest: x.properties.addressPrefix, hop: x.properties.nextHopType, ip: x.properties.nextHopIpAddress })) }));
  t.nats = got.nats.map((n) => basic('nat', n));
  t.lbs = got.lbs.map((l) => { const p = l.properties; return { ...basic('lb', l), sku: l.sku?.name || 'Basic', fronts: (p.frontendIPConfigurations || []).map((f) => ({ id: low(f.id), name: f.name, ip: low(f.properties?.publicIPAddress?.id), privateIp: f.properties?.privateIPAddress })), pools: (p.backendAddressPools || []).map((x) => ({ id: low(x.id), name: x.name })), probes: (p.probes || []).map((x) => ({ id: low(x.id), name: x.name, port: x.properties?.port, protocol: x.properties?.protocol, path: x.properties?.requestPath })), rules: (p.loadBalancingRules || []).map((x) => ({ name: x.name, front: low(x.properties?.frontendIPConfiguration?.id), port: x.properties?.frontendPort, backPort: x.properties?.backendPort, protocol: low(x.properties?.protocol), pools: [...refs(x.properties?.backendAddressPools), low(x.properties?.backendAddressPool?.id)].filter(Boolean), probe: low(x.properties?.probe?.id) })) }; });
  t.zones = [...got.zones.map((z) => ({ ...basic('zone', z), private: false })), ...got.privateZones.map((z) => ({ ...basic('zone', z), private: true }))];
  t.identities = got.identities.map((i) => ({ ...basic('identity', i), principal: i.properties.principalId, client: i.properties.clientId }));
  t.workspaces = got.workspaces.map((w) => ({ ...basic('law', w), retention: w.properties.retentionInDays, sku: w.properties.sku?.name }));
  const all = [t.identities, t.vms || [], t.groups].flat();
  t.roles = await Promise.all(got.roles.map(async (r) => { const p = r.properties; return { id: low(r.id), arm: r.id, scope: low(p.scope), scopeName: last(p.scope), principal: p.principalId, who: all.find((x) => x.principal === p.principalId)?.name || p.principalId, role: await roleName(p.roleDefinitionId) }; }));
  t.vms = await Promise.all(got.vms.map(async (v) => {
    const view = await (await get(`${v.id}/instanceView?api-version=2024-07-01`))?.json(), p = v.properties, nic = t.nics.find((n) => n.id === low(p.networkProfile?.networkInterfaces?.[0]?.id));
    const data = p.osProfile?.customData || p.userData;
    return { ...basic('vm', v), size: p.hardwareProfile?.vmSize, state: (view?.statuses || []).map((s) => s.code).find((c) => /^PowerState/.test(c))?.split('/')[1] || 'unknown', os: p.storageProfile?.osDisk?.osType, nic: nic?.id, subnet: nic?.subnet, privateIp: nic?.privateIp, ip: nic?.ip, publicIp: t.ips.find((i) => i.id === nic?.ip)?.address || '', userData: data ? Buffer.from(data, 'base64').toString() : '', identities: Object.keys(v.identity?.userAssignedIdentities || {}).map(low) };
  }));
  t.storage = await Promise.all(got.storage.map(async (s) => {
    const p = s.properties, [boxes, service] = await Promise.all([list(`${s.id}/blobServices/default/containers?api-version=2023-05-01`), get(`${s.id}/blobServices/default?api-version=2023-05-01`).then((r) => r?.json())]);
    return { ...basic('storage', s), sku: s.sku?.name, accessTier: p.accessTier, httpsOnly: p.supportsHttpsTrafficOnly !== false, publicBlobs: p.allowBlobPublicAccess === true, versioning: service?.properties?.isVersioningEnabled === true, containers: await Promise.all(boxes.map(async (b) => ({ name: b.name, access: b.properties?.publicAccess || 'None', blobs: await blobs(s.name, b.name) }))) };
  }));
  t.vaults = await Promise.all(got.vaults.map(async (v) => {
    const secrets = (await (await get(`/${v.name}-keyvault/secrets?api-version=7.4`, DATA))?.json())?.value || [];
    return { ...basic('vault', v), rbac: v.properties.enableRbacAuthorization === true, purge: v.properties.enablePurgeProtection === true, secrets: await Promise.all(secrets.map(async (s) => { const name = last(s.id); return { name, versions: ((await (await get(`/${v.name}-keyvault/secrets/${name}/versions?api-version=7.4`, DATA))?.json())?.value || []).length }; })) };
  }));
  for (const r of [...groups, ...Object.values(got).flat(), ...got.vnets.flatMap((v) => v.properties.subnets || [])]) t.raw[low(r.id)] = r;
  return t;
}
/** What the page shows while the engine is still starting. */
export const emptyAzure = (ws) => ({ cloud: 'azure', engine: 'azure', demo: true, account: subscriptionId(ws), principals: [], raw: {}, ...Object.fromEntries(['groups', 'subnets', ...Object.keys(TYPES)].map((k) => [k, []])) });
/** Every object the canvas can show, in one list. */
export const allOf = (t) => Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind);
