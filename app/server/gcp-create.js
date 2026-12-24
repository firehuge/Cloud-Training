import { UserError } from './workspaces.js';
import { gcpAll } from './gcp-topology.js';
import { parseCidr } from '../public/cidr.js';

// What the palette builds in Google Cloud mode. Every step is an ordinary gcloud command that the learner sees in the console.
const name = (s, what = 'name', re = /^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/) => { const v = String(s || '').trim(); if (!re.test(v)) throw new UserError(`That ${what} is not valid. Use lowercase letters, numbers and dashes, and start with a letter.`); return v; };
const cidr = (s) => { const v = String(s || '').trim(), c = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(v) && parseCidr(v); if (!c) throw new UserError('Write the range like 10.20.1.0/24.'); if (!c.aligned) throw new UserError(`${v} is an address inside ${c.cidr}. Use the network address.`); return v; };
const one = (list, id, what) => { const x = list.find((i) => i.id === id); if (!x) throw new UserError(`Pick ${what} first.`); return x; };
const pick = (v, list, what) => { if (!list.includes(v)) throw new UserError(`Pick ${what} from the list.`); return v; };
export const REGIONS = ['us-central1', 'us-east1', 'us-west1', 'europe-west1', 'europe-west4', 'asia-southeast1'];
export const SIZES = ['e2-micro', 'e2-small', 'e2-medium', 'e2-standard-2'];
const tags = (s) => { const v = String(s || '').split(/[,\s]+/).filter(Boolean); v.forEach((x) => name(x, 'network tag')); return v; };
const PAGE = (n) => `#!/bin/bash\napt-get update && apt-get install -y nginx\necho "<h1>Hello from ${n}</h1>" > /var/www/html/index.html`;
const JSON_OUT = '--format=json';

export const GCP_CREATORS = {
  async vpc({ gcloud, p }) { const n = name(p.name); await gcloud(['compute', 'networks', 'create', n, '--subnet-mode', 'custom', JSON_OUT]); return `global/networks/${n}`; },
  async subnet({ gcloud, p, t }) {
    const v = one(t.vpcs, p.vpc, 'a VPC'), n = name(p.name), region = pick(p.region, REGIONS, 'a region');
    await gcloud(['compute', 'networks', 'subnets', 'create', n, '--network', v.name, '--region', region, '--range', cidr(p.cidr), JSON_OUT]);
    return `regions/${region}/subnetworks/${n}`;
  },
  async fw({ gcloud, p, t }) {
    const v = one(t.vpcs, p.vpc, 'a VPC'), n = name(p.name), deny = p.access === 'Deny', port = String(p.port || '').trim(), from = String(p.from || '').split(/[,\s]+/).filter(Boolean).map(cidr), to = tags(p.tags), priority = Number(p.priority);
    if (!/^(icmp|all|(tcp|udp):\d{1,5}(-\d{1,5})?)$/.test(port)) throw new UserError('Write what to match like tcp:80, tcp:8000-8080, udp:53, icmp or all.');
    if (!Number.isInteger(priority) || priority < 0 || priority > 65534) throw new UserError('Priority is a whole number from 0 to 65534.');
    if (!from.length) throw new UserError('Write where the traffic comes from, for example 0.0.0.0/0.');
    await gcloud(['compute', 'firewall-rules', 'create', n, '--network', v.name, '--action', deny ? 'DENY' : 'ALLOW', '--rules', port, '--source-ranges', from.join(','), '--priority', String(priority), ...(to.length ? ['--target-tags', to.join(',')] : []), JSON_OUT]);
    return `global/firewalls/${n}`;
  },
  async vm({ gcloud, p, t }) {
    const s = one(t.subnets, p.subnet, 'a subnet'), n = name(p.name), zone = t.vms.find((v) => v.subnet === s.id)?.zone || `${s.region}-${s.region === 'us-east1' || s.region === 'europe-west1' ? 'b' : 'a'}`, to = tags(p.tags);
    await gcloud(['compute', 'instances', 'create', n, '--zone', zone, '--machine-type', pick(p.size, SIZES, 'a machine type'), '--subnet', s.name, '--image-family', 'debian-12', '--image-project', 'debian-cloud', ...(to.length ? ['--tags', to.join(',')] : []), ...(p.external ? [] : ['--no-address']), ...(p.web ? [`--metadata=startup-script=${PAGE(n)}`] : []), JSON_OUT]);
    return `zones/${zone}/instances/${n}`;
  },
  async ip({ gcloud, p }) { const n = name(p.name), region = pick(p.region, REGIONS, 'a region'); await gcloud(['compute', 'addresses', 'create', n, '--region', region, JSON_OUT]); return `regions/${region}/addresses/${n}`; },
  async bucket({ gcloud, p }) {
    const n = name(p.name, 'bucket name (3 to 63 characters)', /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/), kind = pick(p.storageClass, ['STANDARD', 'NEARLINE', 'COLDLINE', 'ARCHIVE'], 'a storage class');
    await gcloud(['storage', 'buckets', 'create', `gs://${n}`, '--location', 'us-central1', '--default-storage-class', kind, '--uniform-bucket-level-access', '--public-access-prevention']);
    if (p.versioning) await gcloud(['storage', 'buckets', 'update', `gs://${n}`, '--versioning']);
    return `buckets/${n}`;
  },
  async account({ gcloud, p, t }) { const n = name(p.name, 'name (6 to 30 characters)', /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/); await gcloud(['iam', 'service-accounts', 'create', n, '--display-name', n]); return `serviceAccounts/${n}@${t.account}.iam.gserviceaccount.com`; },
  async grant({ gcloud, p, t }) {
    const a = one(t.accounts, p.account, 'a service account'), role = String(p.role || '').trim(); if (!/^roles\/[A-Za-z0-9.]+$/.test(role)) throw new UserError('Write the role like roles/storage.objectViewer.');
    const member = ['--member', `serviceAccount:${a.email}`, '--role', role, JSON_OUT], b = p.where === 'project' ? null : gcpAll(t).find((x) => x.id === p.where && ['bucket', 'secret'].includes(x.kind));
    if (p.where !== 'project' && !b) throw new UserError('Pick where the role applies.');
    await gcloud(!b ? ['projects', 'add-iam-policy-binding', t.account, ...member, '--condition=None'] : b.kind === 'bucket' ? ['storage', 'buckets', 'add-iam-policy-binding', `gs://${b.name}`, ...member] : ['secrets', 'add-iam-policy-binding', b.name, ...member]);
    return a.id;
  },
  async secret({ gcloud, p, dir }) {
    const n = name(p.name, 'name', /^[A-Za-z0-9_-]{1,255}$/), value = String(p.value || ''); if (!value) throw new UserError('Type a value for the secret.');
    await gcloud(['secrets', 'create', n, '--replication-policy', 'automatic']);
    dir.write('new-secret.txt', value); try { await gcloud(['secrets', 'versions', 'add', n, '--data-file', 'new-secret.txt']); } finally { dir.remove('new-secret.txt'); }
    return `secrets/${n}`;
  },
  async zone({ gcloud, p }) {
    const n = name(p.name), domain = String(p.domain || '').trim().toLowerCase().replace(/\.?$/, '.'); if (!/^([a-z0-9-]+\.){2,}$/.test(domain)) throw new UserError('Write a domain such as shop.example.');
    await gcloud(['dns', 'managed-zones', 'create', n, '--dns-name', domain, '--description', 'Made in Cloud Simulator', '--visibility', 'public']); return `managedZones/${n}`;
  },
  async record({ gcloud, p, t }) {
    const z = one(t.zones, p.zone, 'a DNS zone'), host = String(p.host || '').trim().toLowerCase(), value = String(p.value || '').trim();
    if (!/^(@|\*|[a-z0-9-]+(\.[a-z0-9-]+)*)?$/.test(host)) throw new UserError('Write the name without the domain, for example www.');
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) throw new UserError('Write an IPv4 address.');
    await gcloud(['dns', 'record-sets', 'create', (host && host !== '@' ? host + '.' : '') + z.domain, '--zone', z.name, '--type', 'A', '--ttl', '300', '--rrdatas', value]); return z.id;
  },
};

export async function gcpAct({ gcloud, t }, { id, verb }) {
  const x = gcpAll(t).find((i) => i.id === id); if (!x) throw new UserError('That resource no longer exists.');
  const where = x.zone ? ['--zone', x.zone] : x.region ? ['--region', x.region] : [], del = (...a) => gcloud([...a, '--quiet']);
  if (x.kind === 'vm' && ['start', 'stop'].includes(verb)) return gcloud(['compute', 'instances', verb, x.name, ...where]);
  if (verb !== 'delete') throw new UserError('That action is not available for this resource.');
  switch (x.kind) {
    case 'vm': return del('compute', 'instances', 'delete', x.name, ...where);
    case 'subnet': return del('compute', 'networks', 'subnets', 'delete', x.name, ...where);
    case 'fw': return del('compute', 'firewall-rules', 'delete', x.name);
    case 'ip': return del('compute', 'addresses', 'delete', x.name, ...(x.region ? where : ['--global']));
    case 'neg': return del('compute', 'network-endpoint-groups', 'delete', x.name, ...where);
    case 'vpc': {
      // Google Cloud deletes a VPC only when it is empty, so the parts go first.
      const busy = t.vms.filter((v) => v.vpc === x.id); if (busy.length) throw new UserError(`Delete the VMs in ${x.name} first: ${busy.map((v) => v.name).join(', ')}.`);
      for (const f of t.firewalls.filter((f) => f.vpc === x.id)) await del('compute', 'firewall-rules', 'delete', f.name);
      for (const s of t.subnets.filter((s) => s.vpc === x.id)) await del('compute', 'networks', 'subnets', 'delete', s.name, '--region', s.region);
      return del('compute', 'networks', 'delete', x.name);
    }
    case 'lb': {
      for (const f of x.fronts) await del('compute', 'forwarding-rules', 'delete', f.name, '--global');
      for (const p of x.proxies) await del('compute', 'target-http-proxies', 'delete', p.name, '--global');
      await del('compute', 'url-maps', 'delete', x.name, '--global');
      const s = t.services.find((q) => q.id === x.service); if (!s || t.lbs.some((l) => l !== x && l.service === s.id)) return undefined;
      return del('compute', 'backend-services', 'delete', s.name, '--global');
    }
    case 'bucket': return gcloud(['storage', 'rm', '--recursive', `gs://${x.name}`]);
    case 'secret': return del('secrets', 'delete', x.name);
    case 'account': return del('iam', 'service-accounts', 'delete', x.email);
    case 'zone': {
      for (const r of x.records.filter((r) => !['NS', 'SOA'].includes(r.type))) await del('dns', 'record-sets', 'delete', r.name, '--zone', x.name, '--type', r.type);
      return del('dns', 'managed-zones', 'delete', x.name);
    }
    default: throw new UserError('This part is deleted together with its load balancer.');
  }
}
