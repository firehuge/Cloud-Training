// End-to-end Oracle Cloud test against a running server with Oracle Cloud turned on. Real terraform and oci commands, no mocks.
// BASE=http://127.0.0.1:8099 node test/api-oci.mjs
import { check, client, count, failures, stamp } from './api-kit.mjs';

const a = client('oc1-' + stamp), b = client('oc2-' + stamp), { call, stream, run, must, topo, trace, steps, verify, edit, clean, apply } = a;
const destroy = async (p) => { if (p === 'oci-lab2') await run(p, 'oci os object bulk-delete-versions --bucket-name lab2-docs --force'); const r = await run(p, 'terraform destroy -auto-approve'); check(`${p}: terraform destroy`, r.code === 0 && /Destroy complete/.test(r.text), r.text.slice(-900)); };
const doStep = async (lab, id, re) => { const s = (await steps(lab)).find((x) => x.id === id); let r; for (const c of s.cmds || []) r = await must(lab, c); if (re) check(`${lab} ${id}: output`, re.test(r.text), r?.text.slice(-900)); return s; };

const LABS = {
  async 'oci-lab1'() {
    const p = 'oci-lab1'; await verify(p, []); await must(p, 'terraform init'); await must(p, 'terraform plan', /3 to add/); await apply(p, 3); await doStep(p, 'list', /10\.20\.2\.0\/24/); await verify(p, ['init', 'plan', 'apply', 'list']);
    await edit(p, '# Your turn: add a third subnet called "data" with the range 10.20.3.0/24.', 'resource "oci_core_subnet" "data" {\n  compartment_id = local.simulator_tenancy\n  vcn_id         = oci_core_vcn.main.id\n  cidr_block     = "10.20.3.0/24"\n  display_name   = "data"\n  dns_label      = "data"\n}');
    await must(p, 'terraform plan', /1 to add, 0 to change, 0 to destroy/); await must(p, 'terraform apply -auto-approve', /1 added/); await clean(p, 'data subnet'); await verify(p, 'all');
    check('lab1: 3 subnets on the canvas', (await topo()).subnets.filter((s) => s.name !== 'sandbox-web').length >= 3);
    await destroy(p);
  },
  async 'oci-lab2'() {
    const p = 'oci-lab2'; await apply(p, 1); await doStep(p, 'upload', /hello\.txt/);
    const url = (await steps(p)).find((s) => s.id === 'stranger').url; const shot = await trace(p, url);
    check('lab2: a stranger cannot read the private file', !shot.ok && shot.status === 404, JSON.stringify(shot).slice(0, 500));
    await doStep(p, 'versioning', /Enabled/); await verify(p, 'all'); await destroy(p);
  },
  async 'oci-lab3'() {
    const p = 'oci-lab3'; await apply(p, 5); const url = (await steps(p)).find((s) => s.id === 'blocked').url;
    check('lab3: the address is filled in', /^http:\/\/\d/.test(url), url);
    let r = await trace(p, url); check('lab3: times out at the security list', !r.ok && r.code === 'ERR_CONNECTION_TIMED_OUT', JSON.stringify(r).slice(0, 700)); await verify(p, ['apply', 'blocked']);
    await edit(p, '# Your turn, in step 3: add an ingress rule for TCP port 80 from 0.0.0.0/0 to the default security list.', 'resource "oci_core_default_security_list" "web" {\n  manage_default_resource_id = oci_core_vcn.main.default_security_list_id\n  ingress_security_rules {\n    protocol = "6"\n    source   = "0.0.0.0/0"\n    tcp_options {\n      min = 22\n      max = 22\n    }\n  }\n  ingress_security_rules {\n    protocol = "6"\n    source   = "0.0.0.0/0"\n    tcp_options {\n      min = 80\n      max = 80\n    }\n  }\n  egress_security_rules {\n    protocol    = "all"\n    destination = "0.0.0.0/0"\n  }\n}');
    await must(p, 'terraform apply -auto-approve', /added|changed/); r = await trace(p, url); check('lab3: the page opens', r.ok, JSON.stringify(r).slice(0, 700));
    await doStep(p, 'nsg'); await verify(p, 'all'); await destroy(p);
  },
  async 'oci-lab4'() {
    const p = 'oci-lab4'; await apply(p, 3); await doStep(p, 'read', /VHJhaW5pbmctT25seS0x|Training-Only-1/); await verify(p, ['apply', 'read']);
    await edit(p, '# Your turn: add a second secret called "api-key" in the same vault.', 'resource "oci_vault_secret" "api" {\n  compartment_id = local.simulator_tenancy\n  vault_id       = oci_kms_vault.main.id\n  key_id         = oci_kms_key.main.id\n  secret_name    = "api-key"\n  secret_content {\n    content_type = "BASE64"\n    content      = base64encode("Training-Key")\n  }\n}');
    await must(p, 'terraform apply -auto-approve', /1 added/); await clean(p, 'second secret'); await verify(p, 'all'); await destroy(p);
  },
  async 'oci-lab5'() {
    const p = 'oci-lab5'; await apply(p, 3); await doStep(p, 'find', /tenancy/); await verify(p, ['apply', 'find']);
    await edit(p, 'in tenancy', 'in compartment dev'); await must(p, 'terraform apply -auto-approve', /changed/); await clean(p, 'policy');
    await doStep(p, 'list', /dev/); await verify(p, 'all'); await destroy(p);
  },
  async 'oci-lab6'() {
    const p = 'oci-lab6'; await apply(p, 10); const url = (await steps(p)).find((s) => s.id === 'broken').url;
    let r = await trace(p, url); check('lab6: the broken site does not open', !r.ok, JSON.stringify(r).slice(0, 500)); await verify(p, ['apply', 'broken']);
    await edit(p, '# Mistake 1: the security list lets in SSH, but not the web port, and not the health checks.', 'resource "oci_core_default_security_list" "web" {\n  manage_default_resource_id = oci_core_vcn.main.default_security_list_id\n  ingress_security_rules {\n    protocol = "6"\n    source   = "10.60.0.0/16"\n    tcp_options {\n      min = 22\n      max = 22\n    }\n  }\n  ingress_security_rules {\n    protocol = "6"\n    source   = "0.0.0.0/0"\n    tcp_options {\n      min = 80\n      max = 80\n    }\n  }\n  egress_security_rules {\n    protocol    = "all"\n    destination = "0.0.0.0/0"\n  }\n}');
    await must(p, 'terraform apply -auto-approve', /added|changed/);
    await edit(p, '# Mistake 2: the second server is missing from the backend set. Add it.', 'resource "oci_load_balancer_backend" "web2" {\n  load_balancer_id = oci_load_balancer_load_balancer.web.id\n  backendset_name  = oci_load_balancer_backend_set.web.name\n  ip_address       = oci_core_instance.web2.private_ip\n  port             = 80\n}');
    await must(p, 'terraform apply -auto-approve', /1 added/);
    r = await trace(p, url); check('lab6: the site opens', r.ok, JSON.stringify(r).slice(0, 700));
    const id = (await topo()).instances.find((v) => v.name === 'vm-web1').id;
    await must(p, `oci compute instance action --instance-id ${id} --action STOP`);
    r = await trace(p, url); check('lab6: vm-web2 still answers', r.ok && /vm-web2/.test(r.page?.servedBy || ''), JSON.stringify(r).slice(0, 500));
    await verify(p, 'all'); await destroy(p);
  },
};

async function platform() {
  const h = (await call('/health')).data; check('health lists Oracle Cloud', h.clouds.oci.enabled && h.clouds.oci.up && h.tools.oci, JSON.stringify(h.clouds.oci) + JSON.stringify(h.tools));
  const one = (await call('/workspace')).data.account, two = (await b.call('/workspace')).data.account;
  check('each workspace has its own tenancy', /^ocid1\.tenancy\.oc1\.\.cloudsim[0-9a-f]{16}$/.test(one) && one !== two, one + ' ' + two);
  const p = 'oci-sandbox'; await apply(p, 2);
  check('b has an empty canvas', !(await b.topo()).vcns.length);
  check('b cannot see the VCN of a', !/vcn-sandbox/.test((await b.run(p, `oci network vcn list --compartment-id ${one}`)).text));
  for (const line of ['oci setup config', 'oci session authenticate', 'aws s3 ls', 'oci network vcn list --endpoint https://example.com']) { const r = await run(p, line); check('console refuses: ' + line, r.code !== 0, r.text.slice(-300)); }
  await destroy(p);
}

for (const w of [a, b]) { const r = await w.call('/workspace/cloud', 'POST', { cloud: 'oci' }); check('switch to Oracle Cloud', r.status === 200 && r.data.cloud === 'oci', JSON.stringify(r.data)); }
const want = (process.env.LABS || [...Object.keys(LABS), 'platform'].join(',')).split(',');
for (const id of want) { console.log(id); try { await (id === 'platform' ? platform() : LABS[id]()); } catch (e) { check(id + ' ran to the end', false, e.stack); } }
for (const w of [a, b]) await w.call('/workspace/reset', 'POST');
console.log(`${count.passed} passed, ${failures.length} failed`); process.exit(failures.length ? 1 : 0);
