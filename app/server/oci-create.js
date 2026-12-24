import { UserError, tenancyId } from './workspaces.js';
import { parseCidr, contains } from '../public/cidr.js';

// What the palette builds in Oracle Cloud mode. Every step is an ordinary oci command that the learner sees in the console.
const name = (s, what = 'name', re = /^[A-Za-z][A-Za-z0-9_.-]{0,99}$/) => { const v = String(s || '').trim(); if (!re.test(v)) throw new UserError(`That ${what} is not valid. Use letters, numbers, dots, dashes and underscores, and start with a letter.`); return v; };
const cidr = (s) => { const v = String(s || '').trim(), c = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(v) && parseCidr(v); if (!c) throw new UserError('Write the range like 10.0.1.0/24.'); if (!c.aligned) throw new UserError(`${v} is an address inside ${c.cidr}. Use the network address.`); return v; };
const one = (list, id, what) => { const x = (list || []).find((i) => i.id === id); if (!x) throw new UserError(`Pick ${what} first.`); return x; };
const pick = (v, list, what) => { if (!list.includes(v)) throw new UserError(`Pick ${what} from the list.`); return v; };
export const SHAPES = ['VM.Standard.E2.1.Micro', 'VM.Standard.E4.Flex', 'VM.Standard.E5.Flex'];
const PAGE = (n) => Buffer.from(`#!/bin/bash\nyum install -y nginx\nsystemctl enable --now nginx\necho "<h1>Hello from ${n}</h1>" > /usr/share/nginx/html/index.html\n`).toString('base64');
const idOf = (r) => r?.data?.id || r?.id || '';
const root = (t) => t.account;

export const OCI_CREATORS = {
  async compartment({ oci, p, t }) { const n = name(p.name, 'name', /^[A-Za-z][A-Za-z0-9_-]{0,99}$/); const r = await oci(['iam', 'compartment', 'create', '--compartment-id', root(t), '--name', n, '--description', String(p.description || n).slice(0, 100), '--wait-for-state', 'ACTIVE']); return idOf(r); },
  async vcn({ oci, p, t }) {
    const n = name(p.name), range = cidr(p.cidr || '10.0.0.0/16'), c = parseCidr(range);
    if (c.prefix < 16 || c.prefix > 30) throw new UserError('A VCN range goes from /16 to /30.');
    const r = await oci(['network', 'vcn', 'create', '--compartment-id', root(t), '--cidr-blocks', JSON.stringify([range]), '--display-name', n]);
    return idOf(r);
  },
  async subnet({ oci, p, t }) {
    const v = one(t.vcns, p.vcn, 'a VCN'), n = name(p.name), range = cidr(p.cidr);
    if (!v.cidrs.some((c) => contains(c, range))) throw new UserError(`${range} is not inside the VCN ${v.name} (${v.cidrs.join(', ')}).`);
    const r = await oci(['network', 'subnet', 'create', '--compartment-id', v.compartment, '--vcn-id', v.id, '--cidr-block', range, '--display-name', n, ...(p.private ? ['--prohibit-public-ip-on-vnic', 'true'] : [])]);
    return idOf(r);
  },
  async igw({ oci, p, t }) {
    const v = one(t.vcns, p.vcn, 'a VCN'), n = name(p.name || 'internet-gateway');
    const r = await oci(['network', 'internet-gateway', 'create', '--compartment-id', v.compartment, '--vcn-id', v.id, '--is-enabled', 'true', '--display-name', n]);
    const rt = v.defaultRouteTable;
    if (rt) {
      const old = t.routeTables.find((x) => x.id === rt)?.rules || [];
      const rules = [...old.filter((x) => x.dest !== '0.0.0.0/0').map((x) => ({ destination: x.dest, destinationType: x.type, networkEntityId: x.target })), { destination: '0.0.0.0/0', destinationType: 'CIDR_BLOCK', networkEntityId: idOf(r) }];
      await oci(['network', 'route-table', 'update', '--rt-id', rt, '--route-rules', JSON.stringify(rules), '--force']);
    }
    return idOf(r);
  },
  async sl({ oci, p, t }) {
    const v = one(t.vcns, p.vcn, 'a VCN'), port = Number(p.port), from = cidr(String(p.from || '0.0.0.0/0').includes('/') ? p.from : `${p.from}/32`);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UserError('Write a port from 1 to 65535.');
    const list = t.securityLists.find((s) => s.id === v.defaultSecurityList); if (!list) throw new UserError('This VCN has no default security list.');
    const keep = (r, dir) => ({ ...(dir === 'ingress' ? { source: r.source, sourceType: r.sourceType } : { destination: r.destination, destinationType: r.destinationType }), protocol: { all: 'all', icmp: '1', tcp: '6', udp: '17' }[r.proto] || r.proto, isStateless: r.stateless, ...(r.ports.length && r.proto === 'tcp' ? { tcpOptions: { destinationPortRange: rangeOf(r.ports[0]) } } : {}) });
    const ingress = [...list.ingress.map((r) => keep(r, 'ingress')), { source: from, sourceType: 'CIDR_BLOCK', protocol: '6', isStateless: false, tcpOptions: { destinationPortRange: { min: port, max: port } } }];
    await oci(['network', 'security-list', 'update', '--security-list-id', list.id, '--ingress-security-rules', JSON.stringify(ingress), '--force']);
    return list.id;
  },
  async nsg({ oci, p, t }) {
    const v = one(t.vcns, p.vcn, 'a VCN'), n = name(p.name), port = Number(p.port || 80), from = String(p.from || '0.0.0.0/0');
    const r = await oci(['network', 'nsg', 'create', '--compartment-id', v.compartment, '--vcn-id', v.id, '--display-name', n]);
    await oci(['network', 'nsg', 'rules', 'add', '--nsg-id', idOf(r), '--security-rules', JSON.stringify([{ direction: 'INGRESS', protocol: '6', source: from, sourceType: 'CIDR_BLOCK', tcpOptions: { destinationPortRange: { min: port, max: port } } }])]);
    return idOf(r);
  },
  async instance({ oci, p, t, dir }) {
    const s = one(t.subnets, p.subnet, 'a subnet'), n = name(p.name), shape = pick(p.shape || SHAPES[0], SHAPES, 'a shape');
    const images = await oci(['compute', 'image', 'list', '--compartment-id', root(t), '--operating-system', 'Oracle Linux']);
    const image = (images.data || []).find((i) => String(i['operating-system-version']) === '9') || (images.data || [])[0];
    if (!image) throw new UserError('No Oracle Linux image is available.');
    const ads = await oci(['iam', 'availability-domain', 'list', '--compartment-id', root(t)]);
    const ad = (ads.data || [])[0]?.name; if (!ad) throw new UserError('No availability domain was found.');
    const args = ['compute', 'instance', 'launch', '--compartment-id', s.compartment, '--availability-domain', ad, '--shape', shape, '--image-id', image.id, '--subnet-id', s.id, '--display-name', n, '--assign-public-ip', p.external && s.public ? 'true' : 'false'];
    if (shape.endsWith('Flex')) args.push('--shape-config', JSON.stringify({ ocpus: 1, memoryInGBs: 4 }));
    if (p.web) { dir.write('user-data.json', JSON.stringify({ user_data: PAGE(n) })); args.push('--metadata', 'file://user-data.json'); }
    try { const r = await oci(args); return idOf(r); } finally { if (p.web) dir.remove('user-data.json'); }
  },
  async bucket({ oci, p, t }) {
    const n = name(p.name, 'bucket name', /^[A-Za-z0-9._-]{1,256}$/), access = pick(p.access || 'NoPublicAccess', ['NoPublicAccess', 'ObjectRead', 'ObjectReadWithoutList'], 'a public access type');
    await oci(['os', 'bucket', 'create', '--compartment-id', root(t), '--name', n, '--public-access-type', access, ...(p.versioning ? ['--versioning', 'Enabled'] : [])]);
    return t.buckets.find((b) => b.name === n)?.id || `bucket/${n}`;
  },
  async vault({ oci, p, t }) {
    const n = name(p.name);
    const r = await oci(['kms', 'management', 'vault', 'create', '--compartment-id', root(t), '--display-name', n, '--vault-type', 'DEFAULT']);
    return idOf(r);
  },
  async secret({ oci, p, t, dir }) {
    const vault = one(t.vaults, p.vault, 'a vault'), n = name(p.name), value = String(p.value || ''); if (!value) throw new UserError('Type a value for the secret.');
    const keys = await oci(['kms', 'management', 'key', 'list', '--compartment-id', vault.compartment, '--endpoint', t.raw[vault.id]?.managementEndpoint || undefined].filter((x) => x !== undefined));
    let key = (keys.data || []).find((k) => k['vault-id'] === vault.id || k.vaultId === vault.id);
    if (!key) {
      const made = await oci(['kms', 'management', 'key', 'create', '--compartment-id', vault.compartment, '--display-name', `${n}-key`, '--key-shape', JSON.stringify({ algorithm: 'AES', length: 32 }), '--endpoint', t.raw[vault.id]?.managementEndpoint].filter((x) => x !== undefined));
      key = { id: idOf(made) };
    }
    dir.write('secret-value.txt', value);
    try {
      const r = await oci(['vault', 'secret', 'create-base64', '--compartment-id', vault.compartment, '--vault-id', vault.id, '--key-id', key.id, '--secret-name', n, '--secret-content-content', Buffer.from(value).toString('base64')]);
      return idOf(r);
    } finally { dir.remove('secret-value.txt'); }
  },
  async user({ oci, p, t }) { const n = name(p.name); const r = await oci(['iam', 'user', 'create', '--compartment-id', root(t), '--name', n, '--description', n]); return idOf(r); },
  async group({ oci, p, t }) { const n = name(p.name); const r = await oci(['iam', 'group', 'create', '--compartment-id', root(t), '--name', n, '--description', n]); return idOf(r); },
  async policy({ oci, p, t }) {
    const n = name(p.name), statement = String(p.statement || '').trim();
    if (!/^allow\s+/i.test(statement) || statement.length > 500) throw new UserError('Write a policy statement that starts with Allow, for example: Allow group readers to read buckets in tenancy');
    const where = p.compartment && p.compartment !== t.account ? one(t.compartments, p.compartment, 'a compartment').id : root(t);
    const r = await oci(['iam', 'policy', 'create', '--compartment-id', where, '--name', n, '--description', n, '--statements', JSON.stringify([statement])]);
    return idOf(r);
  },
};
const rangeOf = (p) => { const [a, b = a] = p.split('-').map(Number); return { min: a, max: b }; };

export async function ociAct({ oci, t }, { id, verb }) {
  const all = Object.values(t).filter(Array.isArray).flat().filter((x) => x?.kind), x = all.find((i) => i.id === id);
  if (!x) throw new UserError('That resource no longer exists.');
  if (x.kind === 'instance' && ['start', 'stop'].includes(verb)) return oci(['compute', 'instance', 'action', '--instance-id', x.id, '--action', verb === 'start' ? 'START' : 'STOP']);
  if (verb !== 'delete') throw new UserError('That action is not available for this resource.');
  const force = ['--force'];
  switch (x.kind) {
    case 'instance': return oci(['compute', 'instance', 'terminate', '--instance-id', x.id, ...force]);
    case 'subnet': return oci(['network', 'subnet', 'delete', '--subnet-id', x.id, ...force]);
    case 'sl': return oci(['network', 'security-list', 'delete', '--security-list-id', x.id, ...force]);
    case 'nsg': return oci(['network', 'nsg', 'delete', '--nsg-id', x.id, ...force]);
    case 'igw': case 'nat': case 'sgw': return oci(['network', x.kind === 'igw' ? 'internet-gateway' : x.kind === 'nat' ? 'nat-gateway' : 'service-gateway', 'delete', x.kind === 'igw' ? '--ig-id' : x.kind === 'nat' ? '--nat-gateway-id' : '--service-gateway-id', x.id, ...force]);
    case 'lb': return oci(['lb', 'load-balancer', 'delete', '--load-balancer-id', x.id, ...force]);
    case 'bucket': {
      for (const o of x.objects) await oci(['os', 'object', 'delete', '--bucket-name', x.name, '--object-name', o.name, ...force]);
      return oci(['os', 'bucket', 'delete', '--bucket-name', x.name, ...force]);
    }
    case 'vcn': {
      const busy = t.instances.filter((v) => v.vcn === x.id); if (busy.length) throw new UserError(`Terminate the instances in ${x.name} first: ${busy.map((v) => v.name).join(', ')}.`);
      for (const l of t.lbs.filter((l) => l.vcn === x.id)) await oci(['lb', 'load-balancer', 'delete', '--load-balancer-id', l.id, ...force]);
      for (const s of t.subnets.filter((s) => s.vcn === x.id)) await oci(['network', 'subnet', 'delete', '--subnet-id', s.id, ...force]);
      for (const g of t.gateways.filter((g) => g.vcn === x.id)) await ociAct({ oci, t }, { id: g.id, verb: 'delete' });
      for (const n of t.nsgs.filter((n) => n.vcn === x.id)) await oci(['network', 'nsg', 'delete', '--nsg-id', n.id, ...force]);
      for (const r of t.routeTables.filter((r) => r.vcn === x.id && r.id !== x.defaultRouteTable)) await oci(['network', 'route-table', 'delete', '--rt-id', r.id, ...force]);
      for (const s of t.securityLists.filter((s) => s.vcn === x.id && s.id !== x.defaultSecurityList)) await oci(['network', 'security-list', 'delete', '--security-list-id', s.id, ...force]);
      return oci(['network', 'vcn', 'delete', '--vcn-id', x.id, ...force]);
    }
    case 'compartment': return oci(['iam', 'compartment', 'delete', '--compartment-id', x.id, ...force]);
    case 'user': return oci(['iam', 'user', 'delete', '--user-id', x.id, ...force]);
    case 'group': return oci(['iam', 'group', 'delete', '--group-id', x.id, ...force]);
    case 'policy': return oci(['iam', 'policy', 'delete', '--policy-id', x.id, ...force]);
    case 'secret': return oci(['vault', 'secret', 'schedule-secret-deletion', '--secret-id', x.id, ...force]);
    default: throw new UserError('This resource cannot be deleted from here.');
  }
}
export { tenancyId };
