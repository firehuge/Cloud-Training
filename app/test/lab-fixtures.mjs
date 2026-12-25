// Realistic solved states for labs 7-12 of Azure, Google Cloud and Oracle Cloud, one per step.
const AZ_DEFAULTS = [['AllowVnetInBound', 65000, true, 'VirtualNetwork', 'VirtualNetwork'], ['AllowAzureLoadBalancerInBound', 65001, true, 'AzureLoadBalancer', '*'], ['DenyAllInBound', 65500, false, '*', '*']].map(([name, priority, allow, from, to]) => ({ name, priority, allow, dir: 'inbound', proto: '*', from: [from], to: [to], ports: ['*'] }));
const AZ_OUT = [{ name: 'AllowVnetOutBound', priority: 65000, allow: true, dir: 'outbound', proto: '*', from: ['VirtualNetwork'], to: ['VirtualNetwork'], ports: ['*'] }, { name: 'AllowInternetOutBound', priority: 65001, allow: true, dir: 'outbound', proto: '*', from: ['*'], to: ['Internet'], ports: ['*'] }, { name: 'DenyAllOutBound', priority: 65500, allow: false, dir: 'outbound', proto: '*', from: ['*'], to: ['*'], ports: ['*'] }];
const ACCOUNT = 'aaaaaaaa-1111-2222-3333-444444444444', SHORT = ACCOUNT.slice(0, 8);
const rule = (name, priority, allow, dir, ports, from, to = ['*']) => ({ name, priority, allow, dir, proto: 'tcp', from, to, ports });
const H = (lab, engine, ...cmds) => cmds.map((command) => ({ project: lab, engine, code: 0, command }));

function az() {
  const t = { cloud: 'azure', engine: 'azure', account: ACCOUNT, principals: [], raw: {}, groups: [], vnets: [], subnets: [], nsgs: [], ips: [], nics: [], routes: [], nats: [], lbs: [], zones: [], identities: [], workspaces: [], roles: [], vms: [], storage: [], vaults: [] };
  const id = (kind, name) => `/subscriptions/${ACCOUNT}/resourcegroups/rg/providers/${kind}/${name}`.toLowerCase();
  const api = {
    t,
    group(name, tags = {}) { t.groups.push({ id: id('g', name), kind: 'group', name, group: name, tags }); },
    vnet(name, cidr) { const v = { id: id('vnet', name), kind: 'vnet', name, cidrs: [cidr], peerings: [] }; t.vnets.push(v); return v; },
    peer(a, b) { a.peerings.push({ name: 'p', to: b.id, state: 'Connected' }); },
    subnet(vnet, name, cidr, nsg) { const s = { id: `${vnet.id}/subnets/${name}`, kind: 'subnet', name, vnet: vnet.id, cidr, nsg: nsg?.id || '', routes: '', nat: '' }; t.subnets.push(s); return s; },
    nsg(name, rules) { const g = { id: id('nsg', name), kind: 'nsg', name, rules: [...rules].sort((a, b) => a.priority - b.priority), defaults: [...AZ_DEFAULTS, ...AZ_OUT] }; t.nsgs.push(g); return g; },
    pip(name, address) { const p = { id: id('pip', name), kind: 'ip', name, address, fqdn: '', sku: 'Standard' }; t.ips.push(p); return p; },
    vm(name, subnet, privateIp, { pip, state = 'running', userData = 'nginx', size = 'Standard_B1s', pools = [] } = {}) {
      const nic = { id: id('nic', 'nic-' + name), kind: 'nic', name: 'nic-' + name, subnet: subnet.id, privateIp, ip: pip?.id || '', nsg: '', pools };
      t.nics.push(nic);
      const v = { id: id('vm', name), kind: 'vm', name, size, state, nic: nic.id, subnet: subnet.id, privateIp, ip: nic.ip, publicIp: pip?.address || '', userData, identities: [] };
      t.vms.push(v); return v;
    },
    lb(name, pip, poolNics, probePort = 80) {
      const pool = { id: id('pool', name), name: 'web-servers' };
      const front = { id: id('front', name), name: 'public', ip: pip.id };
      const probe = { id: id('probe', name), name: 'http', port: probePort, protocol: 'Tcp', path: '/' };
      const lb = { id: id('lb', name), kind: 'lb', name, fronts: [front], pools: [pool], probes: [probe], rules: [{ name: 'http', front: front.id, port: 80, backPort: 80, protocol: 'tcp', pools: [pool.id], probe: probe.id }] };
      for (const n of poolNics) t.nics.find((x) => x.name === 'nic-' + n).pools.push(pool.id);
      t.lbs.push(lb); return lb;
    },
    storage(n, { publicBlobs = false, access = 'None' } = {}) { const s = { id: id('st', n), kind: 'storage', name: `stlab${n}${SHORT}`, publicBlobs, httpsOnly: true, containers: [{ name: n === 9 ? 'reports' : 'docs', access, blobs: [] }] }; t.storage.push(s); return s; },
    vault(n, secrets) { const v = { id: id('kv', n), kind: 'vault', name: `kv-lab${n}-${SHORT}`, secrets: secrets.map((name) => ({ name, versions: 1 })) }; t.vaults.push(v); return v; },
    identity(name) { const i = { id: id('id', name), kind: 'identity', name, principal: 'principal-' + name }; t.identities.push(i); return i; },
    role(identity, role, scope) { t.roles.push({ id: id('role', role + scope), scope: scope.toLowerCase(), scopeName: scope.split('/').pop(), principal: identity.principal, who: identity.name, role }); },
  };
  return api;
}

export function azureCases() {
  const cases = {};
  // lab7
  {
    const mk = (fixed, deny) => { const a = az(); a.group('rg-lab7'); const v = a.vnet('vnet-lab7', '10.70.0.0/16');
      const web = a.nsg('nsg-web', [rule('allow-http', 200, true, 'inbound', ['80'], ['Internet'])]);
      const dbRules = [fixed ? rule('allow-db-from-web', 200, true, 'inbound', ['5432'], ['10.70.1.0/24']) : rule('allow-db-from-anywhere', 200, true, 'inbound', ['5432'], ['*'])];
      if (deny) dbRules.push(rule('deny-db-others', 300, false, 'inbound', ['5432'], ['*']));
      const db = a.nsg('nsg-db', dbRules);
      const sw = a.subnet(v, 'web', '10.70.1.0/24', web), sd = a.subnet(v, 'db', '10.70.3.0/24', db);
      a.vm('vm-web', sw, '10.70.1.4', { pip: a.pip('pip-web7', '203.0.113.70') });
      a.vm('vm-db', sd, '10.70.3.4', { pip: a.pip('pip-db7', '203.0.113.71'), userData: 'postgresql listen 5432' });
      return a.t; };
    const base = { traced: true };
    cases['azure-lab7'] = {
      apply: { t: mk(false) }, web: { t: mk(false) }, exposed: { t: mk(false), ...base },
      chain: { t: mk(true) }, deny: { t: mk(true, true) },
      ssh: { t: mk(true, true), history: H('azure-lab7', 'azure', 'az network nsg rule list -g rg-lab7 --nsg-name nsg-db') },
    };
    cases['azure-lab7'].broken = { t: mk(false), ...base, history: H('azure-lab7', 'azure', 'az network nsg rule list') };
  }
  // lab8
  {
    const mk = (fixedRange, both) => { const a = az(); a.group('rg-lab8'); const h = a.vnet('vnet-hub', '10.80.0.0/16'), s = a.vnet('vnet-spoke', fixedRange ? '10.81.0.0/16' : '10.80.0.0/16');
      const sh = a.subnet(h, 'shared', '10.80.1.0/24'), ss = a.subnet(s, 'app', fixedRange ? '10.81.1.0/24' : '10.80.2.0/24');
      a.peer(h, s); if (both) a.peer(s, h);
      a.vm('vm-hub', sh, '10.80.1.4'); a.vm('vm-spoke', ss, fixedRange ? '10.81.1.4' : '10.80.2.4'); return a.t; };
    cases['azure-lab8'] = {
      apply: { t: mk(false, false) }, see: { t: mk(false, false), traced: true }, ranges: { t: mk(true, false) }, peer: { t: mk(true, true) }, reach: { t: mk(true, true) },
      list: { t: mk(true, true), history: H('azure-lab8', 'azure', 'az network vnet peering list -g rg-lab8 --vnet-name vnet-hub') },
      broken: { t: mk(false, false), traced: true },
    };
  }
  // lab9
  {
    const mk = (priv, blob, kv) => { const a = az(); a.group('rg-lab9'); const s = a.storage(9, { publicBlobs: !priv, access: priv ? 'None' : 'blob' }); const v = a.vault(9, ['db-password']); const i = a.identity('id-lab9-app');
      if (blob) a.role(i, 'Storage Blob Data Reader', s.id); else a.role(i, 'Contributor', `/subscriptions/${ACCOUNT}/resourcegroups/rg-lab9`);
      if (kv) a.role(i, 'Key Vault Secrets User', v.id); return a.t; };
    cases['azure-lab9'] = { apply: { t: mk(false) }, public: { t: mk(false), history: H('azure-lab9', 'azure', 'az storage account show -n stlab9') }, private: { t: mk(true) }, least: { t: mk(true, true) }, secret: { t: mk(true, true, true) }, broken: { t: mk(false) } };
  }
  // lab10
  {
    const mk = (denyIn, denyOut) => { const a = az(); a.group('rg-lab10'); const v = a.vnet('vnet-lab10', '10.100.0.0/16');
      const rules = [rule('allow-http', 200, true, 'inbound', ['80'], ['Internet'])];
      if (denyIn) rules.push(rule('deny-web-legacy', 150, false, 'inbound', ['80'], ['*']));
      if (denyOut) rules.push(rule('deny-outbound-internet', 400, false, 'outbound', ['*'], ['*'], ['Internet']));
      const g = a.nsg('nsg-lab10', rules); const s = a.subnet(v, 'web', '10.100.1.0/24', g);
      a.vm('vm-web10', s, '10.100.1.4', { pip: a.pip('pip-lab10', '203.0.113.100') }); return a.t; };
    cases['azure-lab10'] = { apply: { t: mk(true, true) }, see: { t: mk(true, true), traced: true, history: H('azure-lab10', 'azure', 'az network nsg rule list -g rg-lab10 --nsg-name nsg-lab10') }, shadow: { t: mk(false, true) }, egress: { t: mk(false, false) }, clean: { t: mk(false, false), history: H('azure-lab10', 'azure', 'terraform plan') }, broken: { t: mk(true, true), traced: true } };
  }
  // lab11
  {
    const mk = ({ tags = false, app = false, size = 'Standard_B1s', legacy = true, owner } = {}) => { const a = az(); a.group('rg-lab11', tags ? { environment: 'prod', owner: owner || 'platform' } : {}); const v = a.vnet('vnet-lab11', '10.110.0.0/16');
      const s = a.subnet(v, 'web', '10.110.1.0/24'); if (legacy) a.subnet(v, 'legacy', '10.110.9.0/24'); if (app) a.subnet(v, 'app', '10.110.2.0/24');
      a.vm('vm-app11', s, '10.110.1.4', { size }); return a.t; };
    cases['azure-lab11'] = { apply: { t: mk() }, tags: { t: mk({ tags: true }) }, subnet: { t: mk({ tags: true, app: true }) }, resize: { t: mk({ tags: true, app: true, size: 'Standard_B2s' }) }, remove: { t: mk({ tags: true, app: true, size: 'Standard_B2s', legacy: false }) },
      drift: { t: mk({ tags: true, app: true, size: 'Standard_B2s', legacy: false }), history: H('azure-lab11', 'azure', 'az group update -n rg-lab11 --set tags.owner=someone-else -o none') }, broken: { t: mk() } };
  }
  // lab12
  {
    const mk = ({ deny = true, probe = 8080, pool2 = false, sshWorld = true, web1 = 'running' } = {}) => { const a = az(); a.group('rg-lab12'); const v = a.vnet('vnet-lab12', '10.120.0.0/16');
      const rules = [rule('allow-http', 200, true, 'inbound', ['80'], ['Internet']), rule('allow-ssh', 300, true, 'inbound', ['22'], [sshWorld ? 'Internet' : 'VirtualNetwork'])];
      if (deny) rules.push(rule('deny-http-maintenance', 100, false, 'inbound', ['80'], ['*']));
      const g = a.nsg('nsg-lab12', rules); const s = a.subnet(v, 'web', '10.120.1.0/24', g);
      a.vm('vm-web1', s, '10.120.1.4', { state: web1 }); a.vm('vm-web2', s, '10.120.1.5');
      a.lb('lb-lab12', a.pip('pip-lab12', '203.0.113.120'), pool2 ? ['vm-web1', 'vm-web2'] : ['vm-web1'], probe); return a.t; };
    const fixed = { deny: false, probe: 80, pool2: true };
    cases['azure-lab12'] = { apply: { t: mk() }, see: { t: mk(), traced: true }, deny: { t: mk({ deny: false }) }, probe: { t: mk({ deny: false, probe: 80 }) }, pool: { t: mk(fixed) }, up: { t: mk(fixed) }, ssh: { t: mk({ ...fixed, sshWorld: false }) }, fail: { t: mk({ ...fixed, sshWorld: false, web1: 'deallocated' }) }, broken: { t: mk(), traced: true } };
  }
  return cases;
}

const PROJECT = 'cloudsim-1234';
const H2 = (lab, engine, ...cmds) => cmds.map((command) => ({ project: lab, engine, code: 0, command }));
function gcp() {
  const t = { cloud: 'gcp', engine: 'gcp', account: PROJECT, principals: [], raw: {}, vpcs: [], subnets: [], firewalls: [], ips: [], vms: [], checks: [], negs: [], services: [], lbs: [], roles: [], accounts: [], buckets: [], secrets: [], zones: [] };
  const api = { t,
    vpc(name) { const v = { id: `global/networks/${name}`, kind: 'vpc', name, auto: false }; t.vpcs.push(v); return v; },
    subnet(vpc, name, region, cidr) { const s = { id: `regions/${region}/subnetworks/${name}`, kind: 'subnet', name, region, vpc: vpc.id, cidr }; t.subnets.push(s); return s; },
    fw(vpc, name, { allow = true, priority = 1000, ports = ['80'], from = [], fromTags = [], tags = [], dir = 'ingress' } = {}) { t.firewalls.push({ id: `global/firewalls/${name}`, kind: 'fw', name, vpc: vpc.id, priority, dir, allow, disabled: false, what: [{ proto: 'tcp', ports }], from, to: [], fromTags, tags, fromAccounts: [], accounts: [] }); },
    ip(name, address) { const a = { id: `regions/us-central1/addresses/${name}`, kind: 'ip', name, address }; t.ips.push(a); return a; },
    vm(name, vpc, subnet, privateIp, { tags = [], ip, state = 'running', userData = 'nginx', size = 'e2-small' } = {}) {
      const zone = subnet.region + '-a';
      const v = { id: `zones/${zone}/instances/${name}`, kind: 'vm', name, zone, region: subnet.region, size, state, tags, vpc: vpc.id, subnet: subnet.id, privateIp, publicIp: ip?.address || '', ip: ip?.id || '', external: !!ip, account: '', userData };
      t.vms.push(v); return v;
    },
    lb(name, address, vms, checkPort) {
      const ip = { id: `global/addresses/ip-${name}`, kind: 'ip', name: 'ip-' + name.slice(3), address }; t.ips.push(ip);
      const check = { id: `global/healthChecks/hc-${name.slice(3)}`, kind: 'check', name: 'hc-' + name.slice(3), port: checkPort, path: '/' }; t.checks.push(check);
      const neg = { id: `zones/us-central1-a/networkEndpointGroups/neg-${name.slice(3)}`, kind: 'neg', name: 'neg-' + name.slice(3), endpoints: vms.map((v) => ({ vm: v.id, name: v.name, ip: v.privateIp, port: 80 })) }; t.negs.push(neg);
      const svc = { id: `global/backendServices/bs-${name.slice(3)}`, kind: 'service', name: 'bs', check: check.id, negs: [neg.id] }; t.services.push(svc);
      t.lbs.push({ id: `global/urlMaps/${name}`, kind: 'lb', name, service: svc.id, proxies: [], fronts: [{ id: 'fr', name: 'http', address, ip: ip.id, port: 80 }], hosts: [], matchers: [] });
    },
    bucket(n, { prevention = true, versioning = false } = {}) { const b = { id: `buckets/${PROJECT}-lab${n}`, kind: 'bucket', name: `${PROJECT}-lab${n}`, prevention, versioning, objects: [], lifecycle: [] }; t.buckets.push(b); return b; },
    secret(name) { const s = { id: `secrets/${name}`, kind: 'secret', name, versions: [{ id: '1', state: 'enabled' }] }; t.secrets.push(s); return s; },
    account(name) { t.accounts.push({ id: `serviceAccounts/${name}`, kind: 'account', name, email: `${name}@${PROJECT}.iam.gserviceaccount.com` }); },
    role(name, role, scope) { t.roles.push({ who: `serviceAccount:${name}@${PROJECT}.iam.gserviceaccount.com`, role, scope, scopeName: scope }); },
    pub(bucket) { t.roles.push({ who: 'allUsers', role: 'roles/storage.objectViewer', scope: bucket.id, scopeName: bucket.name }); },
  };
  return api;
}

export function gcpCases() {
  const cases = {};
  {
    const mk = (tags, deny) => { const a = gcp(); const v = a.vpc('vpc-lab7'); const sw = a.subnet(v, 'lab7-web', 'us-central1', '10.70.1.0/24'), sd = a.subnet(v, 'lab7-db', 'us-central1', '10.70.3.0/24');
      a.fw(v, 'allow-web-http', { from: ['0.0.0.0/0'], tags: ['web'] });
      if (tags) a.fw(v, 'allow-db', { ports: ['5432'], fromTags: ['web'], tags: ['db'] }); else a.fw(v, 'allow-db', { ports: ['5432'], from: ['0.0.0.0/0'], tags: ['db'] });
      if (deny) a.fw(v, 'deny-db-others', { allow: false, priority: 1100, ports: ['5432'], from: ['0.0.0.0/0'], tags: ['db'] });
      a.vm('vm-web', v, sw, '10.70.1.2', { tags: ['web'], ip: a.ip('ip-web7', '203.0.113.72') });
      a.vm('vm-db', v, sd, '10.70.3.2', { tags: ['db'], ip: a.ip('ip-db7', '203.0.113.73'), userData: 'postgresql listen 5432' });
      return a.t; };
    cases['gcp-lab7'] = { apply: { t: mk(false) }, web: { t: mk(false) }, exposed: { t: mk(false), traced: true }, tags: { t: mk(true) }, deny: { t: mk(true, true) }, broken: { t: mk(false), traced: true } };
  }
  {
    const mk = (data) => { const a = gcp(); const v = a.vpc('vpc-lab8'); const si = a.subnet(v, 'lab8-iowa', 'us-central1', '10.80.1.0/24'), sb = a.subnet(v, 'lab8-belgium', 'europe-west1', '10.81.1.0/24');
      if (data) a.subnet(v, 'lab8-data', 'us-central1', '10.80.3.0/24');
      a.fw(v, 'allow-internal-ssh', { ports: ['22'], from: ['10.80.0.0/15'] });
      a.vm('vm-iowa', v, si, '10.80.1.2', { tags: ['app'] }); a.vm('vm-belgium', v, sb, '10.81.1.2', { tags: ['app'] }); return a.t; };
    cases['gcp-lab8'] = { apply: { t: mk(false) }, plan: { t: mk(false), history: H2('gcp-lab8', 'gcp', 'gcloud compute networks subnets list --network vpc-lab8') }, data: { t: mk(true) }, reach: { t: mk(true) }, broken: { t: mk(false) } };
  }
  {
    const mk = ({ pub = true, editor = true, bucket = false, secret = false } = {}) => { const a = gcp(); const b = a.bucket(9, { prevention: !pub }); if (pub) a.pub(b); a.secret('lab9-db-password'); a.account('reports-app');
      if (editor) a.role('reports-app', 'roles/editor', 'project'); if (bucket) a.role('reports-app', 'roles/storage.objectViewer', b.id); if (secret) a.role('reports-app', 'roles/secretmanager.secretAccessor', 'secrets/lab9-db-password'); return a.t; };
    cases['gcp-lab9'] = { apply: { t: mk() }, public: { t: mk(), history: H2('gcp-lab9', 'gcp', 'gcloud storage buckets get-iam-policy gs://x-lab9') }, private: { t: mk({ pub: false }) }, least: { t: mk({ pub: false, editor: false, bucket: true }) }, secret: { t: mk({ pub: false, editor: false, bucket: true, secret: true }) }, broken: { t: mk() } };
  }
  {
    const mk = (deny, sshWorld) => { const a = gcp(); const v = a.vpc('vpc-lab10'); const s = a.subnet(v, 'lab10-web', 'us-central1', '10.100.1.0/24');
      if (deny) a.fw(v, 'deny-http-old', { allow: false, priority: 900, from: ['0.0.0.0/0'], tags: ['web'] });
      a.fw(v, 'allow-http', { priority: 1000, from: ['0.0.0.0/0'], tags: ['web'] });
      a.fw(v, 'allow-ssh', { ports: ['22'], from: [sshWorld ? '0.0.0.0/0' : '35.235.240.0/20'], tags: ['web'] });
      a.vm('vm-web10', v, s, '10.100.1.2', { tags: ['web'], ip: a.ip('ip-lab10', '203.0.113.110') }); return a.t; };
    cases['gcp-lab10'] = { apply: { t: mk(true, true) }, see: { t: mk(true, true), traced: true }, shadow: { t: mk(false, true) }, ssh: { t: mk(false, false) }, broken: { t: mk(true, true), traced: true } };
  }
  {
    const mk = ({ data = false, size = 'e2-small', versioning = false, legacy = true } = {}) => { const a = gcp(); const v = a.vpc('vpc-lab11'); const s = a.subnet(v, 'lab11-app', 'us-central1', '10.110.1.0/24');
      if (legacy) a.subnet(v, 'lab11-legacy', 'us-central1', '10.110.9.0/24'); if (data) a.subnet(v, 'lab11-data', 'us-central1', '10.110.2.0/24');
      a.vm('vm-app11', v, s, '10.110.1.2', { size }); a.bucket(11, { versioning }); return a.t; };
    cases['gcp-lab11'] = { apply: { t: mk() }, subnet: { t: mk({ data: true }) }, resize: { t: mk({ data: true, size: 'e2-medium' }) }, versioning: { t: mk({ data: true, size: 'e2-medium', versioning: true }) }, remove: { t: mk({ data: true, size: 'e2-medium', versioning: true, legacy: false }) }, broken: { t: mk() } };
  }
  {
    const mk = ({ tag = 'webserver', port = 8080, second = false, sshWorld = true, web1 = 'running' } = {}) => { const a = gcp(); const v = a.vpc('vpc-lab12'); const s = a.subnet(v, 'lab12-web', 'us-central1', '10.120.1.0/24');
      a.fw(v, 'allow-lb', { from: ['35.191.0.0/16', '130.211.0.0/22'], tags: [tag] });
      a.fw(v, 'allow-ssh', { ports: ['22'], from: [sshWorld ? '0.0.0.0/0' : '35.235.240.0/20'], tags: ['web'] });
      const w1 = a.vm('vm-web1', v, s, '10.120.1.2', { tags: ['web'], state: web1 }), w2 = a.vm('vm-web2', v, s, '10.120.1.3', { tags: ['web'] });
      a.lb('lb-lab12', '203.0.113.121', second ? [w1, w2] : [w1], port); return a.t; };
    const fixed = { tag: 'web', port: 80, second: true };
    cases['gcp-lab12'] = { apply: { t: mk() }, see: { t: mk(), traced: true }, tags: { t: mk({ tag: 'web' }) }, health: { t: mk({ tag: 'web', port: 80 }) }, second: { t: mk(fixed) }, up: { t: mk(fixed) }, ssh: { t: mk({ ...fixed, sshWorld: false }) }, fail: { t: mk({ ...fixed, sshWorld: false, web1: 'terminated' }) }, broken: { t: mk(), traced: true } };
  }
  return cases;
}

const TENANCY = 'ocid1.tenancy.oc1..cloudsim0000000000000001';
function oci() {
  let n = 0; const oid = (k) => `ocid1.${k}.oc1..x${++n}`;
  const t = { cloud: 'oci', engine: 'oci', account: TENANCY, namespace: 'ns', principals: [], raw: {}, compartments: [], vcns: [], subnets: [], gateways: [], routeTables: [], securityLists: [], nsgs: [], instances: [], lbs: [], buckets: [], vaults: [], secrets: [], users: [], groups: [], policies: [] };
  const ing = (source, port) => ({ dir: 'ingress', proto: 'tcp', stateless: false, source, sourceType: 'CIDR_BLOCK', destination: '', destinationType: 'CIDR_BLOCK', ports: [String(port)] });
  const api = { t, ing,
    vcn(name, cidr) { const rt = { id: oid('routetable'), kind: 'rt', name: 'default', vcn: '', rules: [] }, sl = { id: oid('securitylist'), kind: 'sl', name: 'default', vcn: '', ingress: [ing('0.0.0.0/0', 22)], egress: [{ dir: 'egress', proto: 'all', stateless: false, source: '', sourceType: 'CIDR_BLOCK', destination: '0.0.0.0/0', destinationType: 'CIDR_BLOCK', ports: [] }] };
      const v = { id: oid('vcn'), kind: 'vcn', name, cidr, cidrs: [cidr], defaultRouteTable: rt.id, defaultSecurityList: sl.id }; rt.vcn = sl.vcn = v.id; rt.name = 'default-' + name;
      t.vcns.push(v); t.routeTables.push(rt); t.securityLists.push(sl); return v; },
    igw(v, name) { const g = { id: oid('internetgateway'), kind: 'igw', name, type: 'internet', vcn: v.id, enabled: true }; t.gateways.push(g); return g; },
    nat(v, name) { const g = { id: oid('natgateway'), kind: 'nat', name, type: 'nat', vcn: v.id, enabled: true }; t.gateways.push(g); return g; },
    route(rt, dest, gw) { rt.rules.push({ dest, type: 'CIDR_BLOCK', target: gw.id }); },
    defaultRt(v) { return t.routeTables.find((r) => r.id === v.defaultRouteTable); },
    defaultSl(v) { return t.securityLists.find((s) => s.id === v.defaultSecurityList); },
    rt(v, name) { const r = { id: oid('routetable'), kind: 'rt', name, vcn: v.id, rules: [] }; t.routeTables.push(r); return r; },
    sl(v, name, ingress) { const s = { id: oid('securitylist'), kind: 'sl', name, vcn: v.id, ingress, egress: [] }; t.securityLists.push(s); return s; },
    subnet(v, name, cidr, { pub = true, rt, sl } = {}) { const s = { id: oid('subnet'), kind: 'subnet', name, vcn: v.id, cidr, public: pub, routeTable: rt?.id || v.defaultRouteTable, securityLists: sl ? [sl.id] : [] }; t.subnets.push(s); return s; },
    nsg(v, name, rules) { const g = { id: oid('nsg'), kind: 'nsg', name, vcn: v.id, rules }; t.nsgs.push(g); return g; },
    vm(name, subnet, privateIp, { publicIp = '', state = 'running', userData = 'nginx', nsgs = [] } = {}) { const i = { id: oid('instance'), kind: 'instance', name, state, subnet: subnet.id, vcn: subnet.vcn, privateIp, publicIp, nsgs: nsgs.map((g) => g.id), userData }; t.instances.push(i); return i; },
    lb(name, subnet, address, backends, checkPort) { const lb = { id: oid('loadbalancer'), kind: 'lb', name, subnets: [subnet.id], vcn: subnet.vcn, private: false, nsgs: [], address, addresses: [address], listeners: [{ name: 'http', port: 80, protocol: 'HTTP', set: 'web' }], sets: [{ name: 'web', policy: 'ROUND_ROBIN', check: { protocol: 'HTTP', port: checkPort, path: '/' }, backends: backends.map((ip) => ({ ip, port: 80, drain: false, offline: false })) }] }; t.lbs.push(lb); return lb; },
    compartment(name) { const c = { id: oid('compartment'), kind: 'compartment', name }; t.compartments.push(c); return c; },
    bucket(name, compartment, access, versioning = false) { const b = { id: 'bucket/' + name, kind: 'bucket', name, compartment, access, versioning, objects: [] }; t.buckets.push(b); return b; },
    vault(name, compartment) { const v = { id: oid('vault'), kind: 'vault', name, compartment }; t.vaults.push(v); return v; },
    secret(name, compartment, vault) { const s = { id: oid('secret'), kind: 'secret', name, compartment, vault: vault.id, state: 'ACTIVE' }; t.secrets.push(s); return s; },
    policy(name, statements) { t.policies.push({ id: oid('policy'), kind: 'policy', name, statements }); },
  };
  return api;
}

export function ociCases() {
  const cases = {};
  {
    const mk = (limited, nsgRule) => { const a = oci(); const v = a.vcn('vcn-lab7', '10.70.0.0/16'); const igw = a.igw(v, 'igw-lab7'); a.route(a.defaultRt(v), '0.0.0.0/0', igw);
      const sl = a.sl(v, 'sl-db', [a.ing(limited ? '10.70.1.0/24' : '0.0.0.0/0', 5432)]);
      const sw = a.subnet(v, 'web', '10.70.1.0/24'), sd = a.subnet(v, 'db', '10.70.3.0/24', { pub: false, sl });
      const g = a.nsg(v, 'nsg-db', nsgRule ? [a.ing('10.70.1.0/24', 5432)] : []);
      a.vm('vm-web', sw, '10.70.1.2', { publicIp: '203.0.113.74' });
      a.vm('vm-db', sd, '10.70.3.2', { userData: 'postgresql listen 5432', nsgs: [g] }); return a.t; };
    cases['oci-lab7'] = { apply: { t: mk(false) }, private: { t: mk(false) }, list: { t: mk(true) }, nsg: { t: mk(true, true) }, broken: { t: mk(false) } };
  }
  {
    const mk = (nat, data) => { const a = oci(); const v = a.vcn('vcn-lab8', '10.80.0.0/16'); const igw = a.igw(v, 'igw-lab8'); a.route(a.defaultRt(v), '0.0.0.0/0', igw);
      const ng = a.nat(v, 'nat-lab8'), rt = a.rt(v, 'rt-private'); if (nat) a.route(rt, '0.0.0.0/0', ng);
      const sp = a.subnet(v, 'public', '10.80.1.0/24'), sv = a.subnet(v, 'private', '10.80.2.0/24', { pub: false, rt });
      if (data) a.subnet(v, 'data', '10.80.3.0/24', { pub: false, rt });
      a.vm('vm-public', sp, '10.80.1.2', { publicIp: '203.0.113.80' }); a.vm('vm-private', sv, '10.80.2.2'); return a.t; };
    cases['oci-lab8'] = { apply: { t: mk(false) }, see: { t: mk(false), traced: true }, nat: { t: mk(true) }, data: { t: mk(true, true) }, public: { t: mk(true, true) }, broken: { t: mk(false), traced: true } };
  }
  {
    const mk = (priv, limited) => { const a = oci(); const c = a.compartment('finance'); a.bucket('lab9-finance', c.id, priv ? 'NoPublicAccess' : 'ObjectRead'); const v = a.vault('vault-lab9', c.id); a.secret('finance-db-password', c.id, v);
      a.policy('finance-policy', [limited ? 'Allow group finance-team to manage all-resources in compartment finance' : 'Allow group finance-team to manage all-resources in tenancy']); return a.t; };
    cases['oci-lab9'] = { apply: { t: mk(false) }, public: { t: mk(false), history: H2('oci-lab9', 'oci', 'oci os bucket get --bucket-name lab9-finance') }, private: { t: mk(true) }, policy: { t: mk(true, true) }, broken: { t: mk(false) } };
  }
  {
    const mk = (route, port) => { const a = oci(); const v = a.vcn('vcn-lab10', '10.100.0.0/16'); const igw = a.igw(v, 'igw-lab10'); if (route) a.route(a.defaultRt(v), '0.0.0.0/0', igw);
      if (port) a.defaultSl(v).ingress.push(a.ing('0.0.0.0/0', 80));
      const s = a.subnet(v, 'web', '10.100.1.0/24'); a.vm('vm-web10', s, '10.100.1.2', { publicIp: '203.0.113.101' }); return a.t; };
    cases['oci-lab10'] = { apply: { t: mk(false, false) }, see: { t: mk(false, false), traced: true }, route: { t: mk(true, false) }, port: { t: mk(true, true) }, broken: { t: mk(false, false), traced: true } };
  }
  {
    const mk = ({ staging = false, versioning = false, legacy = true } = {}) => { const a = oci(); const v = a.vcn('vcn-lab11', '10.110.0.0/16'); const s = a.subnet(v, 'app', '10.110.1.0/24');
      if (legacy) a.subnet(v, 'legacy', '10.110.9.0/24'); if (staging) a.subnet(v, 'staging', '10.110.2.0/24');
      a.vm('vm-app11', s, '10.110.1.2'); a.bucket('lab11-data', TENANCY, 'NoPublicAccess', versioning); return a.t; };
    cases['oci-lab11'] = { apply: { t: mk() }, subnet: { t: mk({ staging: true }) }, versioning: { t: mk({ staging: true, versioning: true }) }, remove: { t: mk({ staging: true, versioning: true, legacy: false }) }, broken: { t: mk() } };
  }
  {
    const mk = ({ port = 8080, open80 = false, second = false, sshWorld = true, web1 = 'running' } = {}) => { const a = oci(); const v = a.vcn('vcn-lab12', '10.120.0.0/16'); const igw = a.igw(v, 'igw-lab12'); a.route(a.defaultRt(v), '0.0.0.0/0', igw);
      if (!sshWorld) a.defaultSl(v).ingress = [a.ing('10.120.0.0/16', 22)];
      if (open80) a.defaultSl(v).ingress.push(a.ing('0.0.0.0/0', 80));
      const s = a.subnet(v, 'web', '10.120.1.0/24');
      a.vm('vm-web1', s, '10.120.1.2', { state: web1 }); a.vm('vm-web2', s, '10.120.1.3');
      a.lb('lb-lab12', s, '203.0.113.122', second ? ['10.120.1.2', '10.120.1.3'] : ['10.120.1.2'], port); return a.t; };
    const fixed = { port: 80, open80: true, second: true };
    cases['oci-lab12'] = { apply: { t: mk() }, see: { t: mk(), traced: true }, health: { t: mk({ port: 80 }) }, port: { t: mk({ port: 80, open80: true }) }, backend: { t: mk(fixed) }, up: { t: mk(fixed) }, ssh: { t: mk({ ...fixed, sshWorld: false }) }, fail: { t: mk({ ...fixed, sshWorld: false, web1: 'stopped' }) }, broken: { t: mk(), traced: true } };
  }
  return cases;
}

// ---------- existing labs 1-6 of Azure, Google Cloud and Oracle Cloud ----------
export function azureOldCases(empty) {
  const cases = {};
  const h = (lab, ...c) => H(lab, 'azure', ...c);
  {
    const mk = (data) => { const a = az(); const v = a.vnet('vnet-lab1', '10.20.0.0/16'); a.subnet(v, 'web', '10.20.1.0/24'); a.subnet(v, 'app', '10.20.2.0/24'); if (data) a.subnet(v, 'data', '10.20.3.0/24'); return a.t; };
    cases['azure-lab1'] = { init: { history: h('azure-lab1', 'terraform init') }, plan: { history: h('azure-lab1', 'terraform plan') }, apply: { t: mk(false) }, list: { history: h('azure-lab1', 'az network vnet subnet list -g rg-lab1 --vnet-name vnet-lab1') }, data: { t: mk(true) } };
  }
  {
    const mk = (blob, sku) => { const a = az(); const s = a.storage(2); s.sku = sku; if (blob) s.containers[0].blobs.push({ name: 'hello.txt', size: 12 }); return a.t; };
    cases['azure-lab2'] = { apply: { t: mk(false, 'Standard_LRS') }, upload: { t: mk(true, 'Standard_LRS') }, snapshot: { history: h('azure-lab2', 'az storage blob snapshot --account-name stlab2 -c docs -n hello.txt', 'az storage blob upload --account-name stlab2 -c docs -n hello.txt -f hello.txt --overwrite') }, restore: { history: h('azure-lab2', 'az storage blob download --account-name stlab2 -c docs -n hello.txt --snapshot 2026-01-31T12:00:00Z -f old.txt') }, stranger: { t: mk(true, 'Standard_LRS'), traced: true }, grs: { t: mk(true, 'Standard_GRS') } };
  }
  {
    const mk = (open, state = 'running') => { const a = az(); const v = a.vnet('vnet-lab3', '10.30.0.0/16'); const rules = [rule('allow-ssh-admin', 300, true, 'inbound', ['22'], ['203.0.113.10/32'])]; if (open) rules.push(rule('allow-http', 200, true, 'inbound', ['80'], ['Internet'])); const g = a.nsg('nsg-web', rules); const s = a.subnet(v, 'web', '10.30.1.0/24', g); a.vm('vm-web', s, '10.30.1.4', { pip: a.pip('pip-web', '203.0.113.30'), state }); return a.t; };
    cases['azure-lab3'] = { apply: { t: mk(false) }, blocked: { t: mk(false), traced: true }, open: { t: mk(true) }, code: { t: mk(true), state: [{ type: 'azurerm_network_security_group', attributes: { security_rule: [{ access: 'Allow', destination_port_range: '80' }] } }] }, stop: { t: mk(true, 'deallocated') } };
  }
  {
    const mk = (versions, api) => { const a = az(); const v = a.vault(4, []); v.secrets.push({ name: 'db-password', versions }); if (api) v.secrets.push({ name: 'api-key', versions: 1 }); return a.t; };
    cases['azure-lab4'] = { apply: { t: mk(1) }, read: { history: h('azure-lab4', 'az keyvault secret show --vault-name kv-lab4 -n db-password') }, rotate: { t: mk(2) }, code: { t: mk(2, true) } };
  }
  {
    const mk = (least) => { const a = az(); a.group('rg-lab5'); const s = a.storage(5); const i = a.identity('id-report-app'); if (least) a.role(i, 'Storage Blob Data Reader', s.id); else a.role(i, 'Contributor', `/subscriptions/${ACCOUNT}/resourcegroups/rg-lab5`); return a.t; };
    cases['azure-lab5'] = { apply: { t: mk(false) }, who: { history: h('azure-lab5', 'az role assignment list --all') }, least: { t: mk(true) }, temporary: { t: mk(true), history: h('azure-lab5', 'az role assignment create --role Reader', 'az role assignment delete --role Reader') } };
  }
  {
    const mk = ({ deny = true, pool2 = false, sshWorld = true, web1 = 'running' } = {}) => { const a = az(); const v = a.vnet('vnet-lab6', '10.60.0.0/16');
      const rules = [rule('allow-http', 200, true, 'inbound', ['80'], ['Internet']), rule('allow-ssh', 300, true, 'inbound', ['22'], [sshWorld ? 'Internet' : 'VirtualNetwork'])];
      if (deny) rules.push(rule('block-old-campaign', 100, false, 'inbound', ['80'], ['*']));
      const g = a.nsg('nsg-lab6', rules); const s = a.subnet(v, 'web', '10.60.1.0/24', g);
      a.vm('vm-web1', s, '10.60.1.4', { state: web1 }); a.vm('vm-web2', s, '10.60.1.5');
      a.lb('lb-lab6', a.pip('pip-lab6', '203.0.113.60'), pool2 ? ['vm-web1', 'vm-web2'] : ['vm-web1']); a.t.workspaces.push({ id: 'law', kind: 'law', name: 'log-lab6' }); return a.t; };
    const fixed = { deny: false, pool2: true };
    cases['azure-lab6'] = { apply: { t: mk() }, see: { t: mk(), traced: true, history: h('azure-lab6', 'az network nsg rule list -g rg-lab6 --nsg-name nsg-lab6') }, deny: { t: mk({ deny: false }) }, pool: { t: mk(fixed) }, ssh: { t: mk({ ...fixed, sshWorld: false }) }, fail: { t: mk({ ...fixed, sshWorld: false, web1: 'deallocated' }) } };
  }
  return cases;
}

export function gcpOldCases() {
  const cases = {};
  const h = (lab, ...c) => H2(lab, 'gcp', ...c);
  {
    const mk = (data) => { const a = gcp(); const v = a.vpc('vpc-lab1'); a.subnet(v, 'web', 'us-central1', '10.20.1.0/24'); a.subnet(v, 'eu', 'europe-west1', '10.20.2.0/24'); if (data) a.subnet(v, 'data', 'us-central1', '10.20.3.0/24'); return a.t; };
    cases['gcp-lab1'] = { init: { history: h('gcp-lab1', 'terraform init') }, plan: { history: h('gcp-lab1', 'terraform plan') }, apply: { t: mk(false) }, list: { history: h('gcp-lab1', 'gcloud compute networks subnets list --network vpc-lab1') }, data: { t: mk(true) } };
  }
  {
    const mk = (versions, life) => { const a = gcp(); const b = a.bucket(2); b.versioning = true; for (let i = 0; i < versions; i++) b.objects.push({ name: 'hello.txt', size: 3, generation: String(i), live: i === versions - 1 }); if (life) b.lifecycle = [{ action: 'Delete', newer: 3 }]; return a.t; };
    cases['gcp-lab2'] = { apply: { t: mk(0) }, upload: { t: mk(1) }, overwrite: { t: mk(2), history: h('gcp-lab2', 'gcloud storage ls -a gs://x-lab2/hello.txt') }, restore: { history: h('gcp-lab2', 'gcloud storage cp gs://x-lab2/hello.txt#123 old.txt') }, stranger: { t: mk(2), traced: true }, lifecycle: { t: mk(2, true) } };
  }
  {
    const mk = (open, state = 'running') => { const a = gcp(); const v = a.vpc('vpc-lab3'); const s = a.subnet(v, 'lab3-web', 'us-central1', '10.30.1.0/24'); if (open) a.fw(v, 'allow-http', { from: ['0.0.0.0/0'], tags: ['web'] }); a.vm('vm-web', v, s, '10.30.1.2', { tags: ['web'], ip: a.ip('ip-web', '203.0.113.31'), state }); return a.t; };
    cases['gcp-lab3'] = { apply: { t: mk(false) }, blocked: { t: mk(false), traced: true }, open: { t: mk(true) }, code: { t: mk(true), state: [{ type: 'google_compute_firewall', attributes: { name: 'allow-http' } }] }, stop: { t: mk(true, 'terminated') } };
  }
  {
    const mk = (versions, second) => { const a = gcp(); const s = a.secret('db-password'); s.versions = versions; a.account('shop-app'); a.role('shop-app', 'roles/secretmanager.secretAccessor', 'secrets/db-password'); const t = a.t; if (second) t.secrets.push({ id: 'secrets/api-key', kind: 'secret', name: 'api-key', versions: [{ id: '1', state: 'enabled' }] }); return t; };
    cases['gcp-lab4'] = { apply: { t: mk([{ id: '1', state: 'enabled' }]) }, read: { history: h('gcp-lab4', 'gcloud secrets versions access latest --secret db-password') }, rotate: { t: mk([{ id: '1', state: 'enabled' }, { id: '2', state: 'enabled' }]) }, retire: { t: mk([{ id: '1', state: 'disabled' }, { id: '2', state: 'enabled' }]) }, second: { t: mk([{ id: '1', state: 'disabled' }, { id: '2', state: 'enabled' }], true) } };
  }
  {
    const mk = (least, project) => { const a = gcp(); const b = a.bucket(5); a.account('report-app'); if (least) a.role('report-app', 'roles/storage.objectViewer', b.id); else a.role('report-app', 'roles/editor', 'project'); if (project) a.role('report-app', 'roles/logging.viewer', 'project'); return a.t; };
    cases['gcp-lab5'] = { apply: { t: mk(false) }, find: { history: h('gcp-lab5', 'gcloud projects get-iam-policy x') }, fix: { t: mk(true) }, grant: { t: mk(true, true), history: h('gcp-lab5', 'gcloud projects add-iam-policy-binding x --role roles/logging.viewer') }, remove: { t: mk(true), history: h('gcp-lab5', 'gcloud projects remove-iam-policy-binding x --role roles/logging.viewer') } };
  }
  {
    const mk = ({ probes = false, second = false, sshWorld = true, web1 = 'running' } = {}) => { const a = gcp(); const v = a.vpc('vpc-lab6'); const s = a.subnet(v, 'lab6-web', 'us-central1', '10.60.1.0/24');
      a.fw(v, 'allow-lb', { from: probes ? ['35.191.0.0/16', '130.211.0.0/22'] : ['10.0.0.0/8'], tags: ['web'] });
      a.fw(v, 'allow-ssh', { ports: ['22'], from: [sshWorld ? '0.0.0.0/0' : '35.235.240.0/20'], tags: ['web'] });
      const w1 = a.vm('vm-web1', v, s, '10.60.1.2', { tags: ['web'], state: web1 }), w2 = a.vm('vm-web2', v, s, '10.60.1.3', { tags: ['web'] });
      a.lb('lb-lab6', '203.0.113.61', second ? [w1, w2] : [w1], 80); return a.t; };
    cases['gcp-lab6'] = { apply: { t: mk() }, see: { t: mk(), traced: true }, firewall: { t: mk({ probes: true }) }, second: { t: mk({ probes: true, second: true }) }, ssh: { t: mk({ probes: true, second: true, sshWorld: false }) }, fail: { t: mk({ probes: true, second: true, sshWorld: false, web1: 'terminated' }) } };
  }
  return cases;
}

export function ociOldCases() {
  const cases = {};
  const h = (lab, ...c) => H2(lab, 'oci', ...c);
  {
    const mk = (data) => { const a = oci(); const v = a.vcn('vcn-lab1', '10.20.0.0/16'); a.subnet(v, 'web', '10.20.1.0/24'); a.subnet(v, 'app', '10.20.2.0/24'); if (data) a.subnet(v, 'data', '10.20.3.0/24'); return a.t; };
    cases['oci-lab1'] = { init: { history: h('oci-lab1', 'terraform init') }, plan: { history: h('oci-lab1', 'terraform plan') }, apply: { t: mk(false) }, list: { history: h('oci-lab1', 'oci network subnet list --compartment-id x') }, data: { t: mk(true) } };
  }
  {
    const mk = (obj) => { const a = oci(); const b = a.bucket('lab2-docs', TENANCY, 'NoPublicAccess', true); if (obj) b.objects.push({ name: 'hello.txt', size: 4 }); return a.t; };
    cases['oci-lab2'] = { apply: { t: mk(false) }, upload: { t: mk(true) }, stranger: { t: mk(true), traced: true }, versioning: { t: mk(true), history: h('oci-lab2', 'oci os bucket get --bucket-name lab2-docs') } };
  }
  {
    const mk = (open) => { const a = oci(); const v = a.vcn('vcn-lab3', '10.30.0.0/16'); const igw = a.igw(v, 'igw-lab3'); a.route(a.defaultRt(v), '0.0.0.0/0', igw); if (open) a.defaultSl(v).ingress.push(a.ing('0.0.0.0/0', 80)); const s = a.subnet(v, 'web', '10.30.1.0/24'); a.vm('vm-web', s, '10.30.1.2', { publicIp: '203.0.113.32' }); return a.t; };
    cases['oci-lab3'] = { apply: { t: mk(false) }, blocked: { t: mk(false), traced: true }, open: { t: mk(true) }, nsg: { history: h('oci-lab3', 'oci network nsg list --compartment-id x') } };
  }
  {
    const mk = (second) => { const a = oci(); const v = a.vault('vault-lab4', TENANCY); a.secret('db-password', TENANCY, v); if (second) a.secret('api-key', TENANCY, v); return a.t; };
    cases['oci-lab4'] = { apply: { t: mk(false) }, read: { history: h('oci-lab4', 'oci secrets secret-bundle get-secret-bundle-by-name --secret-name db-password') }, second: { t: mk(true) } };
  }
  {
    const mk = (limited) => { const a = oci(); a.compartment('dev'); a.policy('developers-policy', [limited ? 'Allow group developers to manage all-resources in compartment dev' : 'Allow group developers to manage all-resources in tenancy']); return a.t; };
    cases['oci-lab5'] = { apply: { t: mk(false) }, find: { history: h('oci-lab5', 'oci iam policy list --compartment-id x') }, fix: { t: mk(true) }, list: { history: h('oci-lab5', 'oci iam compartment list --compartment-id x') } };
  }
  {
    const mk = ({ open80 = false, second = false, sshWorld = true, web1 = 'running' } = {}) => { const a = oci(); const v = a.vcn('vcn-lab6', '10.60.0.0/16'); const igw = a.igw(v, 'igw-lab6'); a.route(a.defaultRt(v), '0.0.0.0/0', igw);
      if (!sshWorld) a.defaultSl(v).ingress = [a.ing('10.60.0.0/16', 22)];
      if (open80) a.defaultSl(v).ingress.push(a.ing('0.0.0.0/0', 80));
      const s = a.subnet(v, 'web', '10.60.1.0/24'); a.vm('vm-web1', s, '10.60.1.2', { state: web1 }); a.vm('vm-web2', s, '10.60.1.3');
      a.lb('lb-lab6', s, '203.0.113.62', second ? ['10.60.1.2', '10.60.1.3'] : ['10.60.1.2'], 80); return a.t; };
    cases['oci-lab6'] = { apply: { t: mk() }, broken: { t: mk(), traced: true }, port: { t: mk({ open80: true }) }, backend: { t: mk({ open80: true, second: true }) }, works: { t: mk({ open80: true, second: true }) }, ssh: { t: mk({ open80: true, second: true, sshWorld: false }) }, fail: { t: mk({ open80: true, second: true, sshWorld: false, web1: 'stopped' }) } };
  }
  return cases;
}

// ---------- AWS labs ----------
export async function awsCases() {
  const { demoTopology } = await import('../server/demo.js');
  const { targetHealth } = await import('../server/trace.js');
  const ACC = '000000000000';
  const blank = () => { const t = demoTopology('moto'); t.demo = false; for (const k of Object.keys(t)) if (Array.isArray(t[k])) t[k] = []; t.raw = {}; return t; };
  const h = (lab, ...cmds) => cmds.map((c) => typeof c === 'string' ? { project: lab, engine: 'moto', code: 0, command: c } : { project: lab, engine: 'moto', ...c });
  const cases = {};
  {
    const mk = (pub, ports) => { const t = blank(); t.vpcs.push({ id: 'vpc-1', name: 'lab1-vpc', cidr: '10.1.0.0/16' }); t.subnets.push({ id: 'subnet-1', name: 'lab1-public', vpc: 'vpc-1', cidr: '10.1.1.0/24', public: pub }); t.sgs.push({ id: 'sg-1', name: 'lab1-web-sg', vpc: 'vpc-1', ingress: ports.map((p) => ({ proto: 'tcp', from: p, to: p, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] })), egress: [] }); return t; };
    cases.lab1 = { init: { history: h('lab1', 'terraform init') }, plan: { history: h('lab1', 'terraform plan') }, apply: { t: mk(false, []) }, public: { t: mk(true, []) }, sg: { t: mk(true, [80, 443]) } };
  }
  {
    const mk = (versioning, obj) => { const t = blank(); t.buckets.push({ id: 's3:b2', name: `cpt-lab2-${ACC}`, versioning: versioning ? 'Enabled' : 'Disabled', objects: obj ? [{ key: 'hello.txt', size: 5 }] : [], policy: null, blockPublic: null }); return t; };
    cases.lab2 = { apply: { t: mk(false) }, version: { t: mk(true) }, upload: { t: mk(true, true) }, overwrite: { t: mk(true, true), versions: async () => 2 }, private: { t: mk(true, true), traced: true } };
  }
  {
    const mk = (open) => { const t = demoTopology('moto'); t.demo = false; const i = t.instances[0]; i.name = 'lab3-web'; i.subnet = 'subnet-demoa'; i.publicIp = '203.0.113.33';
      const g = t.sgs[1]; g.name = 'lab3-web-sg'; g.ingress = open ? [{ proto: 'tcp', from: 80, to: 80, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }] : [];
      return t; };
    cases.lab3 = { apply: { t: mk(false) }, blocked: { t: mk(false), traced: true }, open: { t: mk(true) }, works: { t: mk(true) }, flow: { t: mk(true), history: h('lab3', 'aws logs filter-log-events --log-group-name flow-logs') }, ssh: { t: mk(true), history: h('lab3', 'aws ec2 describe-security-groups') } };
  }
  {
    const mk = (attached) => { const t = blank(); t.roles.push({ id: 'role:lab4', name: 'lab4-app-role', arn: `arn:aws:iam::${ACC}:role/lab4-app-role`, attached: attached ? ['lab4-read-reports'] : [], policies: [] }); return t; };
    cases.lab4 = { who: { history: h('lab4', 'aws sts get-caller-identity') }, apply: { t: mk(false) }, attached: { t: mk(true), history: h('lab4', 'aws iam list-attached-role-policies --role-name lab4-app-role') }, assume: { history: h('lab4', 'aws sts assume-role --role-arn x --role-session-name y') }, write: { state: [{ type: 'aws_iam_policy', attributes: { policy: JSON.stringify({ Statement: [{ Effect: 'Allow', Action: ['s3:GetObject', 's3:PutObject'], Resource: '*' }] }) } }] } };
  }
  {
    const t = blank(); t.logGroups.push({ name: '/lab5/shop-api', retention: 14 });
    cases.lab5 = { apply: { t }, push: { t, logs: async () => [1, 2, 3, 4, 5].map((n) => ({ message: 'e' + n })) }, filter: { history: h('lab5', 'aws logs filter-log-events --log-group-name /lab5/shop-api --filter-pattern ERROR') }, json: { history: h('lab5', 'aws logs filter-log-events --log-group-name /lab5/shop-api --filter-pattern "{ $.status >= 500 }"') }, viewer: { history: h('lab5', 'aws logs filter-log-events --log-group-name /lab5/shop-api --filter-pattern "{ $.ms >= 1000 }"') } };
  }
  {
    const mk = () => { const t = blank(); t.vpcs.push({ id: 'vpc-6', name: 'lab6-vpc', cidr: '10.6.0.0/16' }); t.buckets.push({ id: 's3:b6', name: `cpt-lab6-${ACC}`, tags: { Environment: 'training' }, objects: [] }); t.lambdas.push({ name: 'lab6-resize' }); return t; };
    cases.lab6 = { apply: { t: mk() }, state: { t: mk(), history: h('lab6', 'terraform state list') }, drift: { t: mk(), history: h('lab6', 'aws s3api put-bucket-tagging --bucket x') }, detect: { history: h('lab6', 'aws s3api put-bucket-tagging --bucket x', 'terraform plan') }, repair: { t: mk(), done: (s) => s === 'detect' }, destroy: { t: blank(), done: (s) => s === 'apply' } };
  }
  {
    const mk = (stopped) => { const t = demoTopology('moto'); t.demo = false; t.albs[0].name = 'lab7-alb'; t.zones[0].name = 'lab7-shop.example'; t.zones[0].records[0].name = 'www.lab7-shop.example'; t.tgs[0].name = 'lab7-web-tg'; t.sgs[1].name = 'lab7-web-sg'; t.instances[0].name = 'lab7-web-1'; t.instances[1].name = 'lab7-web-2'; if (stopped) t.instances[0].state = 'stopped'; for (const x of t.tgs[0].targets) Object.assign(x, targetHealth(t, t.albs[0], t.tgs[0], x)); return t; };
    cases.lab7 = { apply: { t: mk(false) }, see: { t: mk(false), traced: true }, fix: { t: mk(false) }, load: { t: mk(false) }, outage: { t: mk(true) } };
  }
  {
    const mk = () => { const t = blank(); const v = 'vpc-8'; t.vpcs.push({ id: v, name: 'lab8-vpc', cidr: '10.8.0.0/16' }); t.subnets.push({ id: 'subnet-8', name: 'lab8-private', vpc: v, cidr: '10.8.1.0/24', public: false });
      t.rts.push({ id: 'rtb-8', name: 'private', vpc: v, main: true, subnets: ['subnet-8'], routes: [{ dest: '10.8.0.0/16', target: 'local', state: 'active' }] });
      t.endpoints.push({ id: 'vpce-8', vpc: v, svc: 's3', type: 'Gateway', rts: ['rtb-8'] });
      t.instances.push({ id: 'i-8', name: 'lab8-app', role: 'role:lab8-app-role', state: 'running', vpc: v, subnet: 'subnet-8', privateIp: '10.8.1.10', publicIp: null, sgs: ['sg-8'], userData: '', tags: {} });
      t.sgs.push({ id: 'sg-8', name: 'lab8-app-sg', vpc: v, ingress: [], egress: [{ proto: '-1', from: 0, to: 65535, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }] });
      const b = `cpt-lab8-${ACC}`; t.buckets.push({ id: 's3:b8', name: b, objects: [{ key: 'reports/q4.csv', size: 3 }], policy: null, blockPublic: null });
      t.principals.push({ id: 'role:lab8-app-role', type: 'role', name: 'lab8-app-role', arn: `arn:aws:iam::${ACC}:role/lab8-app-role`, account: ACC, boundary: null, policies: [{ name: 'read', type: 'Inline policy', doc: { Statement: [{ Effect: 'Allow', Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${b}/reports/*`] }] } }] });
      return t; };
    cases.lab8 = { apply: { t: mk() }, blocked: { traced: true }, endpoint: { t: mk() }, denied: { checked: (a) => a === 's3:GetObject' }, least: { t: mk() }, prove: { t: mk(), history: h('lab8', { code: 0, command: 'aws s3 cp s3://x/reports/q4.csv .', as: 'role:lab8-app-role' }, { code: 1, command: 'aws s3 rm s3://x/reports/q4.csv', as: 'role:lab8-app-role' }) } };
  }
  return cases;
}

export async function awsMoreCases() {
  const { demoTopology } = await import('../server/demo.js');
  const { targetHealth } = await import('../server/trace.js');
  const ACC = '000000000000';
  const blank = () => { const t = demoTopology('moto'); t.demo = false; for (const k of Object.keys(t)) if (Array.isArray(t[k])) t[k] = []; t.raw = {}; return t; };
  const h = (lab, ...cmds) => cmds.map((c) => typeof c === 'string' ? { project: lab, engine: 'moto', code: 0, command: c } : { project: lab, engine: 'moto', ...c });
  const all = [{ proto: '-1', from: 0, to: 65535, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }];
  const tcp = (p, o) => ({ proto: 'tcp', from: p, to: p, cidrs: [], sgs: [], prefixLists: [], ...o });
  const cases = {};
  {
    const mk = () => { const t = blank(), v = 'vpc-9';
      t.vpcs.push({ id: v, name: 'lab9-vpc', cidr: '10.81.0.0/16' });
      t.subnets.push({ id: 'sn-web', name: 'lab9-web', vpc: v, cidr: '10.81.1.0/24', public: true }, { id: 'sn-app', name: 'lab9-app', vpc: v, cidr: '10.81.11.0/24', public: false }, { id: 'sn-db', name: 'lab9-db-1', vpc: v, cidr: '10.81.21.0/24', public: false });
      t.igws.push({ id: 'igw-9', name: 'lab9-igw', vpc: v });
      t.rts.push({ id: 'rt-pub', name: 'public', vpc: v, main: false, subnets: ['sn-web'], routes: [{ dest: '10.81.0.0/16', target: 'local', state: 'active' }, { dest: '0.0.0.0/0', target: 'igw-9', state: 'active' }] }, { id: 'rt-priv', name: 'private', vpc: v, main: true, subnets: ['sn-app', 'sn-db'], routes: [{ dest: '10.81.0.0/16', target: 'local', state: 'active' }] });
      t.endpoints.push({ id: 'vpce-9', vpc: v, svc: 'dynamodb', type: 'Gateway', rts: ['rt-priv'] });
      t.sgs.push({ id: 'sg-web', name: 'lab9-web-sg', vpc: v, ingress: [tcp(80, { cidrs: ['0.0.0.0/0'] })], egress: all }, { id: 'sg-app', name: 'lab9-app-sg', vpc: v, ingress: [], egress: all }, { id: 'sg-db', name: 'lab9-db-sg', vpc: v, ingress: [tcp(5432, { sgs: ['sg-app'] })], egress: all });
      t.instances.push({ id: 'i-web', name: 'lab9-web', state: 'running', vpc: v, subnet: 'sn-web', privateIp: '10.81.1.10', publicIp: '203.0.113.91', sgs: ['sg-web'], userData: 'nginx', tags: {} }, { id: 'i-app', name: 'lab9-app', role: 'role:lab9-app-role', role: 'role:lab9-app-role', state: 'running', vpc: v, subnet: 'sn-app', privateIp: '10.81.11.10', publicIp: null, sgs: ['sg-app'], userData: 'python3 -m http.server 8080', tags: {} });
      t.dbs.push({ id: 'db-9', name: 'lab9-db', engine: 'postgres', port: 5432, host: 'lab9-db.abc.us-east-1.rds.amazonaws.com', publicAccess: false, vpc: v, subnets: ['sn-db'], subnet: 'sn-db', privateIp: '10.81.21.10', publicIp: null, sgs: ['sg-db'], state: 'running', status: 'available', userData: 'listen 5432' });
      t.tables.push({ name: 'lab9-sessions' });
      t.principals.push({ id: 'role:lab9-app-role', type: 'role', name: 'lab9-app-role', arn: `arn:aws:iam::${ACC}:role/lab9-app-role`, account: ACC, boundary: null, policies: [{ name: 'sessions', type: 'Inline policy', doc: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:DescribeTable'], Resource: `arn:aws:dynamodb:us-east-1:${ACC}:table/lab9-sessions` }] } }] });
      return t; };
    cases.lab9 = { apply: { t: mk() }, exposed: { t: mk(), traced: true }, chain: { t: mk() }, private: { t: mk() }, web: { t: mk() }, dynamo: { t: mk(), history: h('lab9', { code: 0, command: 'aws dynamodb put-item --table-name lab9-sessions', as: 'role:lab9-app-role' }) } };
  }
  {
    const mk = (dlq, done) => { const t = blank(); t.queues.push({ name: 'lab10-orders', arn: `arn:aws:sqs:us-east-1:${ACC}:lab10-orders`, waiting: 0, inFlight: 0 }, { name: 'lab10-orders-dlq', arn: `arn:aws:sqs:us-east-1:${ACC}:lab10-orders-dlq`, waiting: dlq, inFlight: 0 }); t.mappings.push({ source: `arn:aws:sqs:us-east-1:${ACC}:lab10-orders`, on: true }); return t; };
    cases.lab10 = { apply: { t: mk(0) }, send: { logs: async () => [{ message: 'processed order 1001' }] }, logs: { history: h('lab10', 'aws logs filter-log-events --log-group-name /aws/lambda/lab10-worker') }, poison: { t: mk(1) }, inspect: { history: h('lab10', 'aws sqs receive-message --queue-url lab10-orders-dlq', 'aws logs filter-log-events --log-group-name /aws/lambda/lab10-worker --filter-pattern KeyError') }, redrive: { t: mk(0), logs: async () => [{ message: 'processed order 1002' }] } };
  }
  {
    const mk = () => { const t = blank();
      t.vpcs.push({ id: 'vpc-s', name: 'lab11-shop', cidr: '10.110.0.0/16' }, { id: 'vpc-d', name: 'lab11-data', cidr: '10.111.0.0/16' });
      t.subnets.push({ id: 'sn-s', name: 'lab11-shop-a', vpc: 'vpc-s', cidr: '10.110.1.0/24', public: false }, { id: 'sn-d', name: 'lab11-data-a', vpc: 'vpc-d', cidr: '10.111.1.0/24', public: false });
      t.peerings.push({ id: 'pcx-11', a: 'vpc-s', b: 'vpc-d', state: 'active' });
      t.rts.push({ id: 'rt-s', name: 'shop', vpc: 'vpc-s', main: true, subnets: ['sn-s'], routes: [{ dest: '10.110.0.0/16', target: 'local', state: 'active' }, { dest: '10.111.0.0/16', target: 'pcx-11', state: 'active' }] }, { id: 'rt-d', name: 'data', vpc: 'vpc-d', main: true, subnets: ['sn-d'], routes: [{ dest: '10.111.0.0/16', target: 'local', state: 'active' }, { dest: '10.110.0.0/16', target: 'pcx-11', state: 'active' }] });
      t.sgs.push({ id: 'sg-s', name: 'lab11-shop-sg', vpc: 'vpc-s', ingress: [], egress: all }, { id: 'sg-d', name: 'lab11-data-sg', vpc: 'vpc-d', ingress: [tcp(8080, { cidrs: ['10.110.0.0/16'] })], egress: all });
      t.instances.push({ id: 'i-s', name: 'lab11-web', state: 'running', vpc: 'vpc-s', subnet: 'sn-s', privateIp: '10.110.1.10', publicIp: null, sgs: ['sg-s'], userData: 'nginx', tags: {} }, { id: 'i-d', name: 'lab11-api', state: 'running', vpc: 'vpc-d', subnet: 'sn-d', privateIp: '10.111.1.10', publicIp: null, sgs: ['sg-d'], userData: 'python3 -m http.server 8080 --directory /srv', tags: {} });
      return t; };
    cases.lab11 = { apply: { t: mk() }, fail: { t: mk(), traced: true }, renumber: { t: mk() }, return: { t: mk() } };
  }
  {
    const mk = () => { const t = demoTopology('moto'); t.demo = false;
      t.albs[0].name = 'lab12-alb'; t.zones[0].name = 'lab12-shop.example'; t.zones[0].records[0].name = 'www.lab12-shop.example'; t.zones[0].records[0].alias = t.albs[0].dns;
      const l = t.albs[0].listeners[0];
      t.albs[0].listeners = [{ ...l, actions: [{ type: 'redirect', redirect: { Protocol: 'HTTPS', Port: '443' } }] }, { ...l, port: 443, protocol: 'HTTPS', certs: ['arn:c'] }];
      t.certs = [{ id: 'acm:c', arn: 'arn:c', names: ['www.lab12-shop.example'], status: 'ISSUED', type: 'AMAZON_ISSUED', issuer: 'Amazon', from: Date.UTC(2026, 0, 1), to: Date.UTC(2099, 0, 1), selfSigned: false, validation: [] }];
      t.sgs[0].name = 'lab12-alb-sg'; t.sgs[0].ingress.push({ ...t.sgs[0].ingress[0], from: 443, to: 443 });
      t.wafs = [{ id: 'waf:12', name: 'lab12-waf', arn: 'w', defaultAction: 'allow', ipSets: {}, albs: [t.albs[0].id], rules: [{ name: 'block-admin', priority: 1, action: 'block', statement: { ByteMatchStatement: { SearchString: '/admin', PositionalConstraint: 'STARTS_WITH', FieldToMatch: { UriPath: {} }, TextTransformations: [{ Priority: 0, Type: 'NONE' }] } } }] }];
      for (const x of t.tgs[0].targets) Object.assign(x, targetHealth(t, t.albs[0], t.tgs[0], x));
      return t; };
    cases.lab12 = { apply: { t: mk() }, see: { t: mk(), traced: true }, dns: { t: mk() }, path: { t: mk() }, cert: { t: mk() }, waf: { t: mk() }, green: { t: mk() } };
  }
  return cases;
}
