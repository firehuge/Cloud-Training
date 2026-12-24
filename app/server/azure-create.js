import { UserError } from './workspaces.js';
import { allOf } from './azure-topology.js';

// What the palette builds in Azure mode. Every step is an ordinary az command that the learner sees in the console.
const name = (s, what = 'name', re = /^[A-Za-z0-9][\w.-]{0,62}$/) => { const v = String(s || '').trim(); if (!re.test(v)) throw new UserError(`That ${what} is not valid. Use letters, numbers and dashes.`); return v; };
const cidr = (s) => { const v = String(s || '').trim(); if (!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(v)) throw new UserError('Write the range like 10.20.1.0/24.'); return v; };
const one = (list, id, what) => { const x = list.find((i) => i.id === String(id || '').toLowerCase()); if (!x) throw new UserError(`Pick ${what} first.`); return x; };
const group = (t, p) => one(t.groups, p.group, 'a resource group').name;

export const AZURE_CREATORS = {
  async group({ az, p }) { return (await az(['group', 'create', '-n', name(p.name), '-l', 'eastus'])).id?.toLowerCase(); },
  async vnet({ az, p, t }) { return (await az(['network', 'vnet', 'create', '-g', group(t, p), '-n', name(p.name), '--address-prefixes', cidr(p.cidr)])).newVNet?.id?.toLowerCase(); },
  async subnet({ az, p, t }) {
    const v = one(t.vnets, p.vnet, 'a VNet'), nsg = p.nsg ? one(t.nsgs, p.nsg, 'a network security group') : null;
    return (await az(['network', 'vnet', 'subnet', 'create', '-g', v.group, '--vnet-name', v.name, '-n', name(p.name), '--address-prefixes', cidr(p.cidr), ...(nsg ? ['--network-security-group', nsg.arm] : [])])).id?.toLowerCase();
  },
  async nsg({ az, p, t }) { return (await az(['network', 'nsg', 'create', '-g', group(t, p), '-n', name(p.name)])).NewNSG?.id?.toLowerCase(); },
  async rule({ az, p, t }) {
    const g = one(t.nsgs, p.nsg, 'a network security group'), priority = Number(p.priority), port = String(p.port || '').trim();
    if (!Number.isInteger(priority) || priority < 100 || priority > 4096) throw new UserError('Priority is a whole number from 100 to 4096.');
    if (!/^(\*|\d{1,5}(-\d{1,5})?)$/.test(port)) throw new UserError('Write one port, a range like 8000-8080, or *.');
    const from = String(p.from || '').trim() || 'Internet'; if (!/^(\*|[A-Za-z.]+|\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?)$/.test(from)) throw new UserError('Write the source as an address range or a tag such as Internet.');
    await az(['network', 'nsg', 'rule', 'create', '-g', g.group, '--nsg-name', g.name, '-n', name(p.name), '--priority', String(priority), '--direction', 'Inbound', '--access', p.access === 'Deny' ? 'Deny' : 'Allow', '--protocol', 'Tcp', '--source-address-prefixes', from, '--destination-port-ranges', port]);
    return g.id;
  },
  async storage({ az, p, t }) { return (await az(['storage', 'account', 'create', '-g', group(t, p), '-n', name(p.name, 'name (3 to 24 lowercase letters and numbers)', /^[a-z0-9]{3,24}$/), '--sku', 'Standard_LRS', '--allow-blob-public-access', 'false'])).id?.toLowerCase(); },
  async container({ az, p, t }) { const s = one(t.storage, p.storage, 'a storage account'); await az(['storage', 'container', 'create', '--account-name', s.name, '-n', name(p.name, 'name (lowercase)', /^[a-z0-9](-?[a-z0-9]){2,62}$/), '--auth-mode', 'login']); return s.id; },
  async vault({ az, p, t }) { return (await az(['keyvault', 'create', '-g', group(t, p), '-n', name(p.name, 'name (3 to 24 letters, numbers and dashes)', /^[A-Za-z][A-Za-z0-9-]{1,22}[A-Za-z0-9]$/), '--enable-rbac-authorization', 'true'])).id?.toLowerCase(); },
  async identity({ az, p, t }) { return (await az(['identity', 'create', '-g', group(t, p), '-n', name(p.name)])).id?.toLowerCase(); },
};

export async function azureAct({ az, t }, { id, verb }) {
  const x = allOf(t).find((i) => i.id === id.toLowerCase()); if (!x) throw new UserError('That resource no longer exists.');
  if (verb === 'start' && x.kind === 'vm') await az(['vm', 'start', '-g', x.group, '-n', x.name]);
  else if (verb === 'stop' && x.kind === 'vm') await az(['vm', 'deallocate', '-g', x.group, '-n', x.name]);
  else if (verb === 'delete' && x.kind === 'group') await az(['group', 'delete', '-n', x.name, '--yes']);
  else if (verb === 'delete' && x.kind === 'subnet') await az(['network', 'vnet', 'subnet', 'delete', '--ids', x.arm]);
  else if (verb === 'delete') await az(['resource', 'delete', '--ids', x.arm]);
  else throw new UserError('That action is not available for this resource.');
}
