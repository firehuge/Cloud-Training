// End-to-end Azure test against a running server with --clouds aws,azure. Does every Azure lab the way a trainee
// would: real terraform and az commands, no mocks. BASE=http://127.0.0.1:8088 LABS=azure-lab1,... node test/api-azure.mjs
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8088', stamp = Date.now().toString(36), HEAD = process.env.AUTH ? { authorization: 'Basic ' + Buffer.from('x:' + process.env.AUTH).toString('base64') } : {};
let passed = 0; const failures = [];
const check = (name, ok, info = '') => { if (ok) passed++; else { failures.push(name); console.log('  FAIL', name, String(info).slice(0, 1200)); } };
function client(ws) {
  const call = async (path, method = 'GET', body) => { const r = await fetch(BASE + '/api' + path, { method, headers: { 'x-workspace': ws, ...HEAD, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }), text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; } return { status: r.status, data }; };
  const stream = async (path, body) => { const { data } = await call(path, 'POST', body), [text, tail] = String(data).split('\x1e'); return { text, ...JSON.parse(tail || '{"code":99}') }; };
  const run = (project, line) => stream('/run', { project, line });
  const must = async (project, line, re) => { const r = await run(project, line); check(`${project}: ${line.slice(0, 100)}`, r.code === 0 && (!re || re.test(r.text)), `code ${r.code}: ${r.text.slice(-1100)}`); return r; };
  const topo = async () => (await call('/topology?fresh=1')).data;
  const trace = async (project, to, extra = {}) => (await call('/trace', 'POST', { from: 'internet', to, project, ...extra })).data;
  const steps = async (id) => (await call('/labs')).data.find((l) => l.id === id).steps;
  const verify = async (lab, want) => { const r = (await call(`/labs/${lab}/verify`, 'POST')).data, ok = r.steps?.filter((s) => s.ok).map((s) => s.id); check(`${lab}: verified ${want}`, want === 'all' ? r.passed : JSON.stringify(ok) === JSON.stringify(want), JSON.stringify(r)); };
  const edit = async (project, from, to, file = 'main.tf') => { const f = (await call(`/projects/${project}/files`)).data.files.find((x) => x.name === file).content; assert.ok(from instanceof RegExp ? from.test(f) : f.includes(from), `edit target missing in ${project}`); const r = await call(`/projects/${project}/files/${file}`, 'PUT', { content: f.replace(from, (...a) => (typeof to === 'function' ? to(...a) : to)) }); assert.equal(r.status, 200); };
  const clean = async (p, what) => { const r = await run(p, 'terraform plan -detailed-exitcode'); check(`${p}: ${what}: second plan is clean`, r.code === 0 && /No changes/.test(r.text), r.text.slice(-1100)); };
  const apply = async (p, count) => { await must(p, 'terraform init', /successfully initialized/); await must(p, 'terraform validate', /valid/); await must(p, 'terraform fmt -check'); await must(p, 'terraform apply -auto-approve', new RegExp(`Apply complete! Resources: ${count} added`)); await clean(p, 'first apply'); };
  return { ws, call, stream, run, must, topo, trace, steps, verify, edit, clean, apply };
}
const a = client('az1-' + stamp), b = client('az2-' + stamp), { call, stream, run, must, topo, trace, steps, verify, edit, clean, apply } = a;
const destroy = (p, n) => must(p, 'terraform destroy -auto-approve', new RegExp(`Destroy complete! Resources: ${n} destroyed`));

const LABS = {
  async 'azure-lab1'() {
    const s = await steps('azure-lab1'); await verify('azure-lab1', []); await must('azure-lab1', 'terraform init'); await must('azure-lab1', 'terraform plan', /4 to add/); await apply('azure-lab1', 4); await must('azure-lab1', s[3].cmds[0], /10\.20\.2\.0\/24/); await verify('azure-lab1', ['init', 'plan', 'apply', 'list']);
    await edit('azure-lab1', '# Your turn', `resource "azurerm_subnet" "data" {\n  name                 = "data"\n  resource_group_name  = azurerm_resource_group.main.name\n  virtual_network_name = azurerm_virtual_network.main.name\n  address_prefixes     = ["10.20.3.0/24"]\n}\n\n# Your turn`);
    await must('azure-lab1', 'terraform plan', /1 to add, 0 to change/); await must('azure-lab1', 'terraform apply -auto-approve', /1 added/); await clean('azure-lab1', 'data subnet'); await verify('azure-lab1', 'all');
    const t = await topo(); check('topology: group, VNet and 3 subnets', t.groups.some((g) => g.name === 'rg-lab1') && t.subnets.length === 3 && t.vnets[0].cidrs[0] === '10.20.0.0/16', JSON.stringify(t).slice(0, 900)); await destroy('azure-lab1', 5); check('topology is empty after destroy', !(await topo()).groups.length);
  },
  async 'azure-lab2'() {
    await apply('azure-lab2', 4); const s = await steps('azure-lab2'); for (const c of s[1].cmds) await must('azure-lab2', c); await must('azure-lab2', s[1].cmds[1], /hello\.txt/); const at = (await must('azure-lab2', s[2].cmds[0], /^\d{4}-\d\d-/)).text.trim(); await edit('azure-lab2', 'Hello', 'Second hello', 'hello.txt'); await must('azure-lab2', s[2].cmds[1]);
    await must('azure-lab2', s[3].cmds[0].replace('SNAPSHOT-TIME', at)); await must('azure-lab2', s[3].cmds[1], /^Hello from/);
    const r = await trace('azure-lab2', s[4].url); check('azure-lab2: strangers get 409', r.status === 409, JSON.stringify(r)); await verify('azure-lab2', ['apply', 'upload', 'snapshot', 'restore', 'stranger']);
    await edit('azure-lab2', '"LRS"', '"GRS"'); await must('azure-lab2', 'terraform plan', /0 to add, 1 to change, 0 to destroy/); await must('azure-lab2', 'terraform apply -auto-approve', /1 changed/); await clean('azure-lab2', 'GRS'); await verify('azure-lab2', 'all');
    const store = (await topo()).storage[0]; check('topology: storage details', store.versioning && !store.publicBlobs && store.containers[0].blobs[0].size > 30 && store.sku === 'Standard_GRS', JSON.stringify(store));
    await must('azure-lab2', s[1].cmds[0].replace('blob upload', 'blob download').replace('-f hello.txt', '-f copy.txt')); await must('azure-lab2', 'cat copy.txt', /Second hello/); await destroy('azure-lab2', 4);
  },
  async 'azure-lab3'() {
    await apply('azure-lab3', 8); const s = await steps('azure-lab3'); let r = await trace('azure-lab3', s[1].url); check('azure-lab3: blocked by the NSG', r.code === 'ERR_CONNECTION_TIMED_OUT' && /NSG nsg-web/.test(r.hops.at(-1).title), JSON.stringify(r)); await verify('azure-lab3', ['apply', 'blocked']);
    await must('azure-lab3', s[2].cmds[0]); r = await trace('azure-lab3', s[2].url); check('azure-lab3: page loads', r.ok && /Hello from Azure/.test(r.page.html), JSON.stringify(r)); await verify('azure-lab3', ['apply', 'blocked', 'open']); await must('azure-lab3', 'terraform plan', /1 to change/);
    await edit('azure-lab3', /  security_rule \{\n[\s\S]*?\n  \}\n/, (m) => m + '\n' + m.replace('allow-ssh-admin', 'allow-http').replace('300', '200').replace('"22"', '"80"').replace('203.0.113.10/32', 'Internet'));
    await must('azure-lab3', 'terraform apply -auto-approve', /Apply complete/); await clean('azure-lab3', 'rule in code'); await verify('azure-lab3', ['apply', 'blocked', 'open', 'code']);
    await must('azure-lab3', s[4].cmds[0]); await must('azure-lab3', s[4].cmds[1], /deallocated/); await verify('azure-lab3', 'all'); r = await trace('azure-lab3', s[2].url); check('azure-lab3: a stopped VM does not answer', !r.ok && /deallocated/.test(r.hops.at(-1).detail), JSON.stringify(r));
    const vm = (await topo()).vms[0]; r = await stream('/act', { project: 'azure-lab3', id: vm.id, verb: 'start' }); check('start from the page', r.code === 0 && (await topo()).vms[0].state === 'running', r.text); check('no password in the raw data', !/adminPassword/.test(JSON.stringify(await topo()))); await destroy('azure-lab3', 8);
  },
  async 'azure-lab4'() {
    await apply('azure-lab4', 4); const s = await steps('azure-lab4'); await must('azure-lab4', s[1].cmds[0], /Training-Only-1/); await must('azure-lab4', s[2].cmds[0]); const v = await must('azure-lab4', s[2].cmds[1]); check('azure-lab4: two versions listed', (v.text.match(/db-password\//g) || []).length === 2, v.text); await must('azure-lab4', s[1].cmds[0], /Training-Only-2/); await verify('azure-lab4', ['apply', 'read', 'rotate']);
    await edit('azure-lab4', /resource "azurerm_key_vault_secret" "db" \{[\s\S]*?\n\}\n/, (m) => m + '\n' + m.replace('"db"', '"api"').replace('db-password', 'api-key')); await must('azure-lab4', 'terraform plan', /1 to add, 0 to change, 0 to destroy/); await must('azure-lab4', 'terraform apply -auto-approve', /1 added/); await clean('azure-lab4', 'second secret'); await verify('azure-lab4', 'all');
    const kv = (await topo()).vaults[0]; check('topology: vault details', kv.rbac && kv.secrets.length === 2, JSON.stringify(kv)); await destroy('azure-lab4', 5);
  },
  async 'azure-lab5'() {
    await apply('azure-lab5', 4); let s = await steps('azure-lab5'); await must('azure-lab5', s[1].cmds[0], /Contributor/); await verify('azure-lab5', ['apply', 'who']);
    await edit('azure-lab5', 'scope                = azurerm_resource_group.main.id', 'scope                = azurerm_storage_account.reports.id'); await edit('azure-lab5', '"Contributor"', '"Storage Blob Data Reader"'); await must('azure-lab5', 'terraform plan', /1 to add, 0 to change, 1 to destroy/); await must('azure-lab5', 'terraform apply -auto-approve', /1 added, 0 changed, 1 destroyed/); await clean('azure-lab5', 'narrow role'); await verify('azure-lab5', ['apply', 'who', 'least']);
    s = await steps('azure-lab5'); await must('azure-lab5', s[3].cmds[0]); check('Reader shows up in the topology', (await topo()).roles.some((r) => r.role === 'Reader' && r.who === 'id-report-app')); await must('azure-lab5', s[3].cmds[1]); const l = await must('azure-lab5', s[3].cmds[2], /Storage Blob Data Reader/); check('azure-lab5: Reader is gone', !/^Reader/m.test(l.text), l.text); await verify('azure-lab5', 'all'); await clean('azure-lab5', 'after the CLI steps'); await destroy('azure-lab5', 4);
  },
  async 'azure-lab6'() {
    await apply('azure-lab6', 17); const s = await steps('azure-lab6'); let t = await topo(); check('azure-lab6: every card has its own address', new Set(t.nics.map((n) => n.privateIp)).size === 2 && t.nics.every((n) => /^10\.60\.1\./.test(n.privateIp)), JSON.stringify(t.nics));
    let r = await trace('azure-lab6', s[1].url); check('azure-lab6: the planted Deny rule stops it', !r.ok && /block-old-campaign/.test(JSON.stringify(r.hops.at(-1))), JSON.stringify(r)); await must('azure-lab6', s[1].cmds[0], /block-old-campaign[\s\S]*allow-http[\s\S]*allow-ssh/); await verify('azure-lab6', ['apply', 'see']);
    await edit('azure-lab6', /  security_rule \{\n    name                       = "block-old-campaign"[\s\S]*?\n  \}\n\n/, ''); await must('azure-lab6', 'terraform apply -auto-approve', /1 changed/); r = await trace('azure-lab6', s[2].url); check('azure-lab6: web1 answers', r.ok && r.page.servedBy === 'vm-web1', JSON.stringify(r)); await verify('azure-lab6', ['apply', 'see', 'deny']);
    await edit('azure-lab6', /resource "azurerm_network_interface_backend_address_pool_association" "web1" \{[\s\S]*?\n\}\n/, (m) => m + '\n' + m.replaceAll('web1', 'web2')); await must('azure-lab6', 'terraform apply -auto-approve', /1 added/); await verify('azure-lab6', ['apply', 'see', 'deny', 'pool']);
    await edit('azure-lab6', /(name                       = "allow-ssh"[\s\S]*?source_address_prefix      = )"Internet"/, (_m, x) => x + '"VirtualNetwork"'); await must('azure-lab6', 'terraform apply -auto-approve', /1 changed/); await clean('azure-lab6', 'all fixes'); await verify('azure-lab6', ['apply', 'see', 'deny', 'pool', 'ssh']);
    await must('azure-lab6', s[5].cmds[0]); r = await trace('azure-lab6', s[5].url); check('azure-lab6: web2 takes over', r.ok && r.page.servedBy === 'vm-web2', JSON.stringify(r)); await verify('azure-lab6', 'all'); t = await topo(); check('azure-lab6: load balancer on the canvas', t.lbs[0].rules[0].port === 80 && t.lbs[0].probes.length === 1 && t.workspaces.length === 1, JSON.stringify(t.lbs)); await destroy('azure-lab6', 18);
  },
};

async function general() {
  const h = (await call('/health')).data; check('health lists Azure', h.clouds.azure.enabled && h.clouds.azure.up && h.tools.az, JSON.stringify(h)); check('new workspaces start on AWS', (await call('/workspace')).data.cloud === 'aws'); check('az is refused in AWS mode', (await run('sandbox', 'az group list')).code === 1);
  for (const c of [a, b]) check('switch to Azure', (await c.call('/workspace/cloud', 'POST', { cloud: 'azure' })).data.cloud === 'azure'); check('unknown cloud', (await call('/workspace/cloud', 'POST', { cloud: 'x' })).status === 400);
  const [one, two] = [(await a.call('/workspace')).data.account, (await b.call('/workspace')).data.account]; check('own subscriptions', one !== two && /^[0-9a-f-]{36}$/.test(one));
  await must('azure-sandbox', 'az account show --query id -o tsv', new RegExp(one)); check('labs are the Azure ones', (await call('/labs')).data.map((l) => l.id).join() === Object.keys(LABS).join());
  await apply('azure-sandbox', 2);
  // Isolation: the second workspace sees nothing and cannot reach the first one, even when it knows the IDs.
  check('b sees no groups', (await b.must('azure-sandbox', 'az group list -o json', /^\s*\[\]\s*$/)).code === 0); check('b has an empty canvas', !(await b.topo()).groups.length); check('b cannot name the other subscription', (await b.run('azure-sandbox', `az group list --subscription ${one}`)).code !== 0); check('b cannot use the other subscription by ID', (await b.run('azure-sandbox', `az rest --method get --url https://management.azure.com/subscriptions/${one}/resourceGroups?api-version=2021-04-01`)).code !== 0);
  const make = async (type, params) => { const r = await stream('/create', { type, params, project: 'azure-sandbox' }); check(`palette: ${type}`, r.code === 0 && r.id, r.text.slice(-900)); return r.id; };
  const name = 'pal' + stamp, g = await make('group', { name: 'rg-palette' }), v = await make('vnet', { group: g, name: 'vnet-pal', cidr: '10.70.0.0/16' }), n = await make('nsg', { group: g, name: 'nsg-pal' }); await make('rule', { nsg: n, name: 'web', priority: 200, port: '443', from: 'Internet', access: 'Allow' }); const sn = await make('subnet', { vnet: v, name: 'web', cidr: '10.70.1.0/24', nsg: n }); const st = await make('storage', { group: g, name }); await make('container', { storage: st, name: 'files' }); await make('vault', { group: g, name: 'kv-' + name.slice(0, 18) }); await make('identity', { group: g, name: 'id-pal' });
  let t = await topo(); check('palette objects are on the canvas', t.subnets.find((s) => s.id === sn)?.nsg === n && t.storage.find((s) => s.id === st)?.containers.length === 1 && t.vaults.length === 1 && t.nsgs.find((x) => x.id === n)?.rules[0].priority === 200, JSON.stringify(t).slice(0, 900));
  check('a blob name cannot be reached from b', (await b.run('azure-sandbox', `az storage container list --account-name ${name} --auth-mode login`)).code !== 0);
  check('bad palette input', (await stream('/create', { type: 'vnet', params: { group: g, name: 'a b', cidr: 'x' }, project: 'azure-sandbox' })).code === 1); for (const id of [sn, st]) { const r = await stream('/act', { id, verb: 'delete', project: 'azure-sandbox' }); check('delete from the page', r.code === 0, r.text); } const gone = await stream('/act', { id: g, verb: 'delete', project: 'azure-sandbox' }); t = await topo(); check('delete a whole group', gone.code === 0 && !t.groups.some((x) => x.name === 'rg-palette') && t.vaults.length === 0, gone.text + JSON.stringify(t.groups));
  for (const line of ['az login', 'az account set -s x', 'az extension add -n ssh', 'az storage blob upload -f /etc/passwd -c a -n b', 'az storage blob upload -f ../x -c a -n b', 'az rest --method post --url https://management.azure.com/ --body @/etc/passwd', 'az storage blob download -c a -n b -f simulator_azure_override.tf', 'az storage blob download -c a -n b -f .terraform/x', 'az --debug login', 'aws s3 ls']) { const r = await run('azure-sandbox', line); check('refused: ' + line, r.code === 1, r.text); }
  const out = await run('azure-sandbox', 'az rest --method get --url https://example.com/ --skip-authorization-header'); check('no way out to the internet', out.code !== 0 && !/Example Domain/.test(out.text), out.text); check('AWS tools are hidden', (await call('/iam')).status === 400);
  check('aws project names are refused', (await run('lab1', 'terraform init')).code === 1); const x = (await call('/workspace/export')).data; check('export has the Azure files', x.cloud === 'azure' && x.files.azure?.['azure-sandbox']?.['main.tf'], JSON.stringify(x).slice(0, 300)); check('import puts them back', (await b.call('/workspace/import', 'POST', x)).data.cloud === 'azure');
  await destroy('azure-sandbox', 2);
}
async function reset() { const before = (await call('/workspace')).data, r = (await call('/workspace/reset', 'POST')).data, t = await topo(); check('reset gives a new empty subscription', r.account !== before.account && !t.groups.length && !Object.keys(r.progress).length, JSON.stringify(r)); check('back to AWS', (await call('/workspace/cloud', 'POST', { cloud: 'aws' })).data.account.length === 12); check('AWS topology is untouched', Array.isArray((await topo()).vpcs)); }

if (!(await call('/health')).data.clouds?.azure?.up) { console.log('Azure is not running at ' + BASE + '. Start it with ./install.sh --clouds aws,azure'); process.exit(2); }
const want = process.env.LABS?.split(',') || ['general', ...Object.keys(LABS), 'reset'];
if (!want.includes('general')) await call('/workspace/cloud', 'POST', { cloud: 'azure' });
for (const id of want) { const at = Date.now(), before = failures.length; try { await (id === 'general' ? general : id === 'reset' ? reset : LABS[id])(); } catch (e) { failures.push(id); console.log('  FAIL', id, e.stack); } console.log(`${failures.length === before ? 'ok  ' : 'FAIL'} ${id} (${Math.round((Date.now() - at) / 1000)} s)`); }
console.log(`${passed} checks passed, ${failures.length} failed`); process.exit(failures.length ? 1 : 0);
