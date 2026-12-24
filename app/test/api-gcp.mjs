// End-to-end Google Cloud test against a running server with --clouds aws,gcp. Does every GCP lab the way a trainee
// would: real terraform and gcloud commands, no mocks. BASE=http://127.0.0.1:8088 LABS=gcp-lab1,... node test/api-gcp.mjs
import { BASE, check, client, count, failures, stamp } from './api-kit.mjs';

const a = client('gc1-' + stamp), b = client('gc2-' + stamp), { call, stream, run, must, topo, trace, steps, verify, edit, clean, apply } = a;
const destroy = (p, n) => must(p, 'terraform destroy -auto-approve', new RegExp(`Destroy complete! Resources: ${n} destroyed`));
/** Runs the commands a lab step shows, exactly as they are shown. */
const doStep = async (lab, id, re, fix = (x) => x) => { const s = (await steps(lab)).find((x) => x.id === id); let r; for (const c of s.cmds || []) r = await must(lab, fix(c)); if (re) check(`${lab} ${id}: output`, re.test(r.text), r.text.slice(-900)); return { ...s, text: r?.text || '' }; };

const LABS = {
  async 'gcp-lab1'() {
    const p = 'gcp-lab1'; await verify(p, []); await must(p, 'terraform init'); await must(p, 'terraform plan', /3 to add/); await apply(p, 3); await doStep(p, 'list', /10\.20\.2\.0\/24/); await verify(p, ['init', 'plan', 'apply', 'list']);
    await edit(p, '# Your turn: add a third subnet called "data" in us-central1 with the range 10.20.3.0/24.', 'resource "google_compute_subnetwork" "data" {\n  name          = "data"\n  network       = google_compute_network.main.id\n  region        = "us-central1"\n  ip_cidr_range = "10.20.3.0/24"\n}');
    await must(p, 'terraform plan', /1 to add, 0 to change, 0 to destroy/); await must(p, 'terraform apply -auto-approve', /1 added/); await clean(p, 'data subnet'); await verify(p, 'all');
    const t = await topo(); check('lab1: 3 subnets in 2 regions on the canvas', t.subnets.length === 3 && new Set(t.subnets.map((s) => s.region)).size === 2);
    await destroy(p, 4); check('lab1: canvas is empty', !(await topo()).vpcs.length);
  },
  async 'gcp-lab2'() {
    const p = 'gcp-lab2'; await apply(p, 1); await doStep(p, 'upload', /hello\.txt/); await edit(p, /^.*$/m, 'Changed on purpose', 'hello.txt'); const v = await doStep(p, 'overwrite', /hello\.txt#\d+[\s\S]*hello\.txt#\d+/);
    const old = /hello\.txt#(\d+)/.exec(v.text)?.[1]; await verify(p, ['apply', 'upload', 'overwrite']); const r = await doStep(p, 'restore', null, (c) => c.replace('GENERATION', old)); check('lab2: the old text is back', !/Changed on purpose/.test(r.text) && r.text.trim().length > 5, r.text);
    const shot = await trace(p, (await steps(p)).find((s) => s.id === 'stranger').url); check('lab2: a stranger gets 403', !shot.ok && shot.status === 403, JSON.stringify(shot)); await verify(p, ['apply', 'upload', 'overwrite', 'restore', 'stranger']);
    await edit(p, '  # Your turn: add a lifecycle_rule here.', '  lifecycle_rule {\n    condition {\n      num_newer_versions = 3\n    }\n    action {\n      type = "Delete"\n    }\n  }');
    await must(p, 'terraform plan', /0 to add, 1 to change, 0 to destroy/); await must(p, 'terraform apply -auto-approve', /1 changed/); await clean(p, 'lifecycle'); await verify(p, 'all');
  },
  async 'gcp-lab3'() {
    const p = 'gcp-lab3'; await apply(p, 5); const url = (await steps(p)).find((s) => s.id === 'blocked').url; check('lab3: the address is filled in', /^http:\/\/\d/.test(url), url);
    let r = await trace(p, url); check('lab3: times out at the firewall', !r.ok && r.code === 'ERR_CONNECTION_TIMED_OUT' && /VPC firewall/.test(r.hops.at(-1).title), JSON.stringify(r)); await verify(p, ['apply', 'blocked']);
    await doStep(p, 'open'); r = await trace(p, url); check('lab3: the page opens', r.ok && /Hello from vm-web/.test(r.page.html), JSON.stringify(r)); await verify(p, ['apply', 'blocked', 'open']);
    await edit(p, '# Your turn, in step 4: add a rule called allow-http here.', 'resource "google_compute_firewall" "http" {\n  name          = "allow-http"\n  network       = google_compute_network.main.name\n  source_ranges = ["0.0.0.0/0"]\n  target_tags   = ["web"]\n\n  allow {\n    protocol = "tcp"\n    ports    = ["80"]\n  }\n}');
    await doStep(p, 'code', /No changes/); await clean(p, 'imported rule'); await verify(p, ['apply', 'blocked', 'open', 'code']);
    await doStep(p, 'stop', /TERMINATED/); r = await trace(p, url); check('lab3: a stopped VM times out', r.code === 'ERR_CONNECTION_TIMED_OUT', JSON.stringify(r)); await verify(p, 'all');
    await must(p, 'gcloud compute instances start vm-web --zone us-central1-a'); check('lab3: it opens again', (await trace(p, url)).ok); await destroy(p, 6);
  },
  async 'gcp-lab4'() {
    const p = 'gcp-lab4'; await apply(p, 4); await doStep(p, 'read', /Training-Only-1/); await doStep(p, 'rotate'); await must(p, 'gcloud secrets versions access latest --secret db-password', /Training-Only-2/); await verify(p, ['apply', 'read', 'rotate']);
    await edit(p, 'secret_data = "Training-Only-1"', 'secret_data = "Training-Only-1"\n  enabled     = false'); await must(p, 'terraform apply -auto-approve', /1 changed/); await clean(p, 'retired'); await verify(p, ['apply', 'read', 'rotate', 'retire']);
    check('lab4: version 1 cannot be read', (await run(p, 'gcloud secrets versions access 1 --secret db-password')).code !== 0);
    await edit(p, '# Your turn: add a secret called "api-key" with one version.', 'resource "google_secret_manager_secret" "api" {\n  secret_id = "api-key"\n\n  replication {\n    auto {}\n  }\n}\n\nresource "google_secret_manager_secret_version" "api" {\n  secret      = google_secret_manager_secret.api.id\n  secret_data = "Training-Key"\n}');
    await must(p, 'terraform apply -auto-approve', /2 added/); await clean(p, 'second secret'); await verify(p, 'all');
  },
  async 'gcp-lab5'() {
    const p = 'gcp-lab5'; await apply(p, 3); await doStep(p, 'find', /roles\/editor/); await verify(p, ['apply', 'find']);
    await edit(p, /resource "google_project_iam_member" "app" \{[\s\S]*?\n\}/, 'resource "google_storage_bucket_iam_member" "app" {\n  bucket = google_storage_bucket.reports.name\n  role   = "roles/storage.objectViewer"\n  member = "serviceAccount:${google_service_account.app.email}"\n}');
    await must(p, 'terraform apply -auto-approve', /1 added, 0 changed, 1 destroyed/); await clean(p, 'least privilege'); await verify(p, ['apply', 'find', 'fix']);
    await doStep(p, 'grant'); check('lab5: the canvas shows the extra role', (await topo()).roles.some((r) => r.role === 'roles/logging.viewer')); await verify(p, ['apply', 'find', 'fix', 'grant']); await doStep(p, 'remove'); await verify(p, 'all'); await clean(p, 'after the grant');
  },
  async 'gcp-lab6'() {
    const p = 'gcp-lab6'; await apply(p, 14); const s = await steps(p), url = s.find((x) => x.id === 'see').url; await doStep(p, 'see', /allow-lb/);
    let r = await trace(p, url); check('lab6: 502 at the health check', r.status === 502 && /35\.191/.test(r.hops.at(-1).detail), JSON.stringify(r)); await verify(p, ['apply', 'see']);
    await edit(p, 'source_ranges = ["10.0.0.0/8"]', 'source_ranges = ["35.191.0.0/16", "130.211.0.0/22"]'); await must(p, 'terraform apply -auto-approve', /1 changed/); r = await trace(p, url); check('lab6: the shop opens', r.ok && /Served by vm-web1/.test(r.page.html), JSON.stringify(r)); await verify(p, ['apply', 'see', 'firewall']);
    await edit(p, /resource "google_compute_network_endpoint" "web1" \{[\s\S]*?\n\}\n/, (m) => m + '\n' + m.replaceAll('web1', 'web2')); await must(p, 'terraform plan', /1 to add, 0 to change, 0 to destroy/); await must(p, 'terraform apply -auto-approve', /1 added/); await verify(p, ['apply', 'see', 'firewall', 'second']);
    await edit(p, 'source_ranges = ["0.0.0.0/0"]', 'source_ranges = ["35.235.240.0/20"]'); await must(p, 'terraform apply -auto-approve', /1 changed/); await clean(p, 'all three fixes'); await verify(p, ['apply', 'see', 'firewall', 'second', 'ssh']);
    await doStep(p, 'fail'); r = await trace(p, url); check('lab6: vm-web2 answers', r.ok && /Served by vm-web2/.test(r.page.html), JSON.stringify(r)); await verify(p, 'all'); await destroy(p, 15);
  },
};

async function platform() {
  const h = (await call('/health')).data; check('health lists Google Cloud', h.clouds.gcp.enabled && h.clouds.gcp.up && h.tools.gcloud, JSON.stringify(h.clouds));
  const p = 'gcp-sandbox', one = (await call('/workspace')).data.account, two = (await b.call('/workspace')).data.account; check('each workspace has its own project', /^cloudsim-[0-9a-f]{10}$/.test(one) && one !== two, `${one} ${two}`);
  await apply(p, 2);
  // Isolation: the second workspace sees nothing and cannot reach the first one, even when it knows the names.
  check('b has an empty canvas', !(await b.topo()).vpcs.length); check('b sees only the default list', !/vpc-sandbox/.test((await b.run(p, 'gcloud compute networks list')).text)); check('b cannot name the other project', (await b.run(p, `gcloud compute networks list --project ${one}`)).code !== 0);
  const make = async (type, params, who = a) => { const r = await who.stream('/create', { type, params, project: p }); check(`palette: ${type}`, r.code === 0 && r.id, r.text.slice(-900)); return r.id; };
  const bn = 'pal' + stamp, v = await make('vpc', { name: 'vpc-pal' }), sn = await make('subnet', { vpc: v, name: 'web', region: 'us-central1', cidr: '10.70.1.0/24' }), vm = await make('vm', { subnet: sn, name: 'vm-pal', size: 'e2-micro', tags: 'web', external: true, web: true });
  let t = await topo(); const m = t.vms.find((x) => x.id === vm); check('palette: the VM has an external address and its tag', m?.publicIp && m.tags.includes('web') && m.external, JSON.stringify(m)); check('packet stops at the implied deny', (await trace(p, `http://${m.publicIp}/`)).code === 'ERR_CONNECTION_TIMED_OUT');
  const fw = await make('fw', { vpc: v, name: 'allow-http', port: 'tcp:80', from: '0.0.0.0/0', tags: 'web', priority: 1000, access: 'Allow' }); check('packet arrives after the rule', (await trace(p, `http://${m.publicIp}/`)).ok);
  await make('fw', { vpc: v, name: 'deny-http', port: 'tcp:80', from: '198.51.100.0/24', tags: '', priority: 900, access: 'Deny' }); check('a lower number wins', !(await trace(p, `http://${m.publicIp}/`)).ok);
  const ip = await make('ip', { name: 'ip-pal', region: 'us-central1' }), bk = await make('bucket', { name: bn, storageClass: 'NEARLINE', versioning: true }), acc = await make('account', { name: 'app-pal' }), sec = await make('secret', { name: 'pal-secret', value: 'Training-Only' }), z = await make('zone', { name: 'pal-zone', domain: 'pal.example' });
  await make('record', { zone: z, host: 'www', value: m.publicIp }); await make('grant', { account: acc, role: 'roles/secretmanager.secretAccessor', where: sec }); await make('grant', { account: acc, role: 'roles/storage.objectViewer', where: bk }); await make('grant', { account: acc, role: 'roles/logging.viewer', where: 'project' });
  t = await topo(); check('palette objects are on the canvas', t.ips.some((x) => x.id === ip) && t.buckets.find((x) => x.id === bk)?.versioning && t.buckets.find((x) => x.id === bk)?.storageClass === 'NEARLINE' && t.secrets.find((x) => x.id === sec)?.versions.length === 1 && t.zones[0].records.some((r) => r.type === 'A') && t.roles.filter((r) => r.who.includes('app-pal@')).length === 3, JSON.stringify({ ...t, raw: 0 }).slice(0, 1100));
  check('DNS name resolves, and the deny rule still applies', /Cloud DNS/.test((await trace(p, 'http://www.pal.example/')).hops[1].title)); check('the secret file is not left behind', !(await call(`/projects/${p}/files`)).data.files.some((f) => /secret/.test(f.name)));
  check('b cannot read the bucket of a', (await b.run(p, `gcloud storage ls gs://${bn}`)).code !== 0); check('b cannot take the bucket name', (await b.stream('/create', { type: 'bucket', params: { name: bn, storageClass: 'STANDARD' }, project: p })).code !== 0); check('b cannot read the secret of a', (await b.run(p, `gcloud secrets versions access latest --secret pal-secret --project ${one}`)).code !== 0);
  for (const [params, type] of [[{ name: 'Bad Name' }, 'vpc'], [{ vpc: v, name: 'x', region: 'mars-1', cidr: '10.1.0.0/24' }, 'subnet'], [{ vpc: v, name: 'x', region: 'us-central1', cidr: '10.1.0.5/24' }, 'subnet'], [{ vpc: v, name: 'x', port: 'tcp:80 --foo', from: '0.0.0.0/0', priority: 1, access: 'Allow' }, 'fw']]) check(`palette refuses ${JSON.stringify(params).slice(0, 60)}`, (await stream('/create', { type, params, project: p })).code !== 0);
  for (const verb of ['stop', 'start']) { await stream('/act', { id: vm, verb, project: p }); check(`act: ${verb}`, (await topo()).vms.find((x) => x.id === vm).state === (verb === 'stop' ? 'terminated' : 'running')); }
  for (const id of [fw, vm, ip, bk, sec, acc, z, v]) { const r = await stream('/act', { id, verb: 'delete', project: p }); check(`act: delete ${id.slice(0, 40)}`, r.code === 0, r.text.slice(-700)); }
  t = await topo(); const left = new Set([...t.vpcs, ...t.subnets, ...t.vms, ...t.ips, ...t.buckets, ...t.secrets, ...t.accounts, ...t.zones, ...t.firewalls].map((x) => x.id)); check('deleted objects are gone', t.vpcs.some((x) => x.name === 'vpc-sandbox') && ![fw, vm, sn, ip, bk, sec, acc, z, v].some((id) => left.has(id)) && !t.firewalls.some((f) => ['allow-http', 'deny-http'].includes(f.name)), JSON.stringify({ ...t, raw: 0 }).slice(0, 900));
  // The console stays inside the simulator.
  for (const line of ['aws s3 ls', 'az group list', 'gcloud auth login', 'gcloud config set project other', 'gcloud compute ssh vm-pal', 'gcloud components install beta', `gcloud projects delete ${one}`, 'gcloud compute networks list --log-http --flags-file x', 'curl http://example.com']) check(`refused: ${line}`, (await run(p, line)).code !== 0);
  // Reset: a new project and an empty canvas, while the other clouds and the other workspace keep theirs.
  await must(p, 'gcloud compute networks list', /vpc-sandbox/); await make('vpc', { name: 'vpc-b' }, b); const r = (await call('/workspace/reset', 'POST')).data; check('reset gives a new project', r.account !== one && !(await topo()).vpcs.length, JSON.stringify(r)); check('reset leaves the other workspace alone', (await b.topo()).vpcs.length === 1);
  const file = (await b.call('/workspace/export')).data; check('export names the Google Cloud project files', JSON.stringify(file).includes('gcp-sandbox'));
}

for (const w of [a, b]) { const r = await w.call('/workspace/cloud', 'POST', { cloud: 'gcp' }); check('switch to Google Cloud', r.status === 200 && r.data.cloud === 'gcp', JSON.stringify(r.data)); }
const want = (process.env.LABS || [...Object.keys(LABS), 'platform'].join(',')).split(',');
for (const id of want) { const t0 = Date.now(), before = failures.length; console.log(id); try { await (id === 'platform' ? platform() : LABS[id]()); } catch (e) { check(`${id} ran to the end`, false, e.stack); } console.log(`  ${failures.length === before ? 'ok' : 'FAILED'} in ${Math.round((Date.now() - t0) / 1000)} s`); }
for (const w of [a, b]) await w.call('/workspace/reset', 'POST');
console.log(`${count.passed} passed, ${failures.length} failed (${BASE})`); process.exit(failures.length ? 1 : 0);
