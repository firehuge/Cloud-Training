import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as EC2 from '@aws-sdk/client-ec2';
import * as S3 from '@aws-sdk/client-s3';
import * as IAM from '@aws-sdk/client-iam';
import * as LAMBDA from '@aws-sdk/client-lambda';
import * as LOGS from '@aws-sdk/client-cloudwatch-logs';
import * as DDB from '@aws-sdk/client-dynamodb';
import * as SQS from '@aws-sdk/client-sqs';
import * as SNS from '@aws-sdk/client-sns';
import * as ELB from '@aws-sdk/client-elastic-load-balancing-v2';
import * as R53 from '@aws-sdk/client-route-53';
import * as RDS from '@aws-sdk/client-rds';
import * as ACM from '@aws-sdk/client-acm';
import * as WAF from '@aws-sdk/client-wafv2';
import { AZURE, DATA_DIR, ENABLED_CLOUDS, ENGINES, GCP, OCI, TF_BIN } from './config.js';
import { getWorkspace, projectId, tenancyId, projectIn, saveWorkspace, subscriptionId } from './workspaces.js';
import { childEnv, freeSlot, takeSlot, workspaceRunning } from './runner.js';
import { clients } from './topology.js';

/**
 * Idle auto-suspend. A workspace nobody has touched for IDLE_TIMEOUT_MINUTES (default 30, 0 = off) is paused:
 * what is deployed in its simulated accounts is saved under <workspace>/suspended/ and then removed from the
 * simulators, so an abandoned sandbox stops using the server's memory. Files, lab progress and the PIN stay
 * where they are. The next time somebody opens or uses the workspace, the saved resources are put back.
 */

/** Milliseconds of inactivity before a workspace is paused. IDLE_TIMEOUT_MS (for tests) wins over IDLE_TIMEOUT_MINUTES. */
export function idleTimeoutMs(env = process.env) {
  if (env.IDLE_TIMEOUT_MS !== undefined && env.IDLE_TIMEOUT_MS !== '') {
    const n = Number(env.IDLE_TIMEOUT_MS);
    return Number.isFinite(n) && n >= 0 ? n : 30 * 60_000;
  }
  const raw = env.IDLE_TIMEOUT_MINUTES;
  if (raw === undefined || raw === '') return 30 * 60_000;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || (n > 0 && n < 5) || n > 1440) {
    console.warn('IDLE_TIMEOUT_MINUTES=' + JSON.stringify(raw) + ' is not 0 or 5 to 1440. Using 30 minutes.');
    return 30 * 60_000;
  }
  return n * 60_000;
}
export const IDLE_TIMEOUT_MS = idleTimeoutMs();

const SNAP = 'suspended';
const MAX_OBJECT = 20_000_000, MAX_TOTAL = 300_000_000;
const iso = (t = Date.now()) => new Date(t).toISOString();

// ---------- the spaces (engines) a workspace has used ----------
const SPACES = [
  { space: 'localstack', cloud: 'aws', engine: 'localstack', gen: 'gen' },
  { space: 'moto', cloud: 'aws', engine: 'moto', gen: 'gen' },
  { space: 'azure', cloud: 'azure', engine: 'azure', gen: 'azureGen' },
  { space: 'gcp', cloud: 'gcp', engine: 'gcp', gen: 'gcpGen' },
  { space: 'oci', cloud: 'oci', engine: 'oci', gen: 'ociGen' },
];
/** A view of the workspace as it works in one space, whatever cloud is selected now. */
const viewOf = (ws, s) => ({ ...ws, cloud: s.cloud, ...(s.cloud === 'aws' ? { engine: s.engine } : {}) });
function spaceAt(ws, space) {
  const s = SPACES.find((x) => x.space === space);
  const root = path.join(ws.dir, space + '-' + (ws[s.gen] || 0));
  let projects = [];
  try { projects = fs.readdirSync(root).filter((p) => projectIn(space, p) && fs.statSync(path.join(root, p)).isDirectory()); } catch { /* never opened */ }
  return { ...s, root, wsView: viewOf(ws, s), projects: projects.map((p) => ({ name: p, dir: path.join(root, p) })) };
}
function usedSpaces(ws) {
  return SPACES.filter((s) => ENABLED_CLOUDS.includes(s.cloud)).map((s) => spaceAt(ws, s.space))
    .filter((v) => v.projects.length || ws.history.some((h) => h.engine === v.space));
}

// ---------- files ----------
const readJson = (file, fallback = null) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 1), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
const snapDir = (ws) => path.join(ws.dir, SNAP);
const manifestFile = (ws) => path.join(snapDir(ws), 'suspended.json');
const idleOf = (ws) => (ws.idle ||= {});

// ---------- activity and jobs ----------
const jobs = new Map();   // workspace -> requests in flight that change or use the workspace
const chains = new Map(); // workspace -> suspend/restore work queued for it
export function jobStart(name) { jobs.set(name, (jobs.get(name) || 0) + 1); }
export function jobEnd(name) { const n = (jobs.get(name) || 1) - 1; if (n > 0) jobs.set(name, n); else jobs.delete(name); }
const busy = (ws) => (jobs.get(ws.name) || 0) > 0 || workspaceRunning(ws.name);
/** For the admin dashboard: a request, a command or a pause/restore is using this workspace. */
export const isBusy = (ws) => busy(ws) || chains.has(ws.name) || !!idleOf(ws).phase;
/** Forgets the in-memory activity of a deleted workspace. */
export function forgetIdle(name) { jobs.delete(name); savedAt.delete(name); }

// Activity is kept in memory and written to meta.json at most every few seconds: a keep-alive must never wait
// for the disk, and losing a few seconds of it across a restart does not matter.
const savedAt = new Map();
export function touch(ws, t = Date.now()) {
  idleOf(ws).lastActiveAt = t;
  if (!fs.existsSync(ws.dir)) return;
  if (t - (savedAt.get(ws.name) || 0) < 5000) return;
  savedAt.set(ws.name, t);
  saveWorkspace(ws);
}
export const isSuspended = (ws) => !!idleOf(ws).suspended || fs.existsSync(manifestFile(ws));

export function idleStatus(ws) {
  const idle = idleOf(ws), m = readJson(manifestFile(ws));
  return {
    enabled: IDLE_TIMEOUT_MS > 0,
    idleTimeoutMinutes: IDLE_TIMEOUT_MS / 60_000,
    lastActiveAt: idle.lastActiveAt ? iso(idle.lastActiveAt) : null,
    suspended: !!idle.suspended || !!m,
    suspendedAt: idle.suspendedAt || m?.suspendedAt || null,
    restoring: idle.phase === 'restoring',
    pausing: idle.phase === 'suspending',
    summary: idle.summary || m?.summary || null,
    ...(idle.lastRestore ? { lastRestore: idle.lastRestore } : {}),
    ...(idle.restoreError ? { restoreError: idle.restoreError } : {}),
  };
}

/** Runs work for one workspace after any suspend/restore already queued for it, so nothing runs twice at once. */
function serialize(name, work) {
  const prev = chains.get(name) || Promise.resolve();
  const next = prev.then(work, work);
  const held = next.catch(() => {});
  chains.set(name, held);
  held.then(() => { if (chains.get(name) === held) chains.delete(name); });
  return next;
}
export const pending = (name) => chains.get(name) || null;

// ---------- running commands ----------
async function exec(bin, args, { cwd, env, input }) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    const out = [], err = [];
    child.stdout.on('data', (d) => out.push(d)); child.stderr.on('data', (d) => err.push(d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 600_000);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: 127, out: Buffer.alloc(0), err: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? 1, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8') }); });
    if (input) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });
}
const CLI = { aws: 'aws', azure: 'az', gcp: 'gcloud', oci: 'oci' };
const workDir = (v, project) => { const d = project && fs.existsSync(path.join(v.root, project)) ? path.join(v.root, project) : (v.projects[0]?.dir || v.root); fs.mkdirSync(d, { recursive: true }); return d; };
async function cloud(v, args, project) {
  const extra = v.cloud === 'aws' ? ['--output', 'json', '--no-cli-pager'] : v.cloud === 'azure' ? ['-o', 'json', '--only-show-errors'] : v.cloud === 'oci' ? [] : ['--format=json', '--quiet'];
  const r = await exec(CLI[v.cloud], [...args, ...extra], { cwd: workDir(v, project), env: await childEnv(v.wsView) });
  if (r.code) throw Object.assign(new Error(CLI[v.cloud] + ' ' + args.slice(0, 3).join(' ') + ' failed: ' + r.err.trim().slice(0, 300)), { stderr: r.err });
  const text = r.out.toString('utf8');
  try { return text.trim() ? JSON.parse(text) : null; } catch { return text; }
}
async function terraform(v, project, args) {
  await takeSlot();
  try {
    const r = await exec(TF_BIN, [...args, '-input=false', '-no-color'], { cwd: path.join(v.root, project), env: await childEnv(v.wsView) });
    return { code: r.code, text: r.out.toString('utf8') + r.err };
  } finally { freeSlot(); }
}
const hasTf = (dir) => { try { return fs.readdirSync(dir).some((f) => f.endsWith('.tf') && !f.startsWith('simulator_')); } catch { return false; } };
/** Managed resources in the state, and every id/arn/name in it, to tell Terraform's resources from CLI-made ones. */
function stateInfo(dir) {
  const s = readJson(path.join(dir, 'terraform.tfstate'));
  const ids = new Set();
  if (!s) return { count: 0, ids };
  const walk = (x) => { if (typeof x === 'string') { if (x) ids.add(x.toLowerCase()); } else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  const managed = (s.resources || []).filter((r) => r.mode !== 'data');
  for (const r of managed) { ids.add(String(r.name).toLowerCase()); for (const i of r.instances || []) walk(i.attributes); }
  return { count: managed.reduce((n, r) => n + (r.instances || []).length, 0), ids };
}

// ---------- what is live in the simulators ----------
const quiet = (p, fallback = {}) => p.then((r) => r, () => fallback);
async function awsInventory(v) {
  const c = await clients(v.wsView), e = ENGINES[v.engine];
  const [vpcs, inst, buckets, roles, users, fns, logs, tables, queues, topics, lbs, tgs, zones, dbs, certs, wafs] = await Promise.all([
    quiet(c.ec2.send(new EC2.DescribeVpcsCommand({}))), quiet(c.ec2.send(new EC2.DescribeInstancesCommand({}))),
    quiet(c.s3.send(new S3.ListBucketsCommand({}))), quiet(c.iam.send(new IAM.ListRolesCommand({}))), quiet(c.iam.send(new IAM.ListUsersCommand({}))),
    quiet(c.lambda.send(new LAMBDA.ListFunctionsCommand({}))), quiet(c.logs.send(new LOGS.DescribeLogGroupsCommand({}))),
    quiet(c.ddb.send(new DDB.ListTablesCommand({}))), quiet(c.sqs.send(new SQS.ListQueuesCommand({}))), quiet(c.sns.send(new SNS.ListTopicsCommand({}))),
    e.alb ? quiet(c.elb.send(new ELB.DescribeLoadBalancersCommand({}))) : {}, e.alb ? quiet(c.elb.send(new ELB.DescribeTargetGroupsCommand({}))) : {},
    quiet(c.r53.send(new R53.ListHostedZonesCommand({}))), e.rds ? quiet(c.rds.send(new RDS.DescribeDBInstancesCommand({}))) : {},
    quiet(c.acm.send(new ACM.ListCertificatesCommand({}))), e.waf ? quiet(c.waf.send(new WAF.ListWebACLsCommand({ Scope: 'REGIONAL' }))) : {},
  ]);
  const items = [], add = (kind, id, extra = {}) => items.push({ kind, id: String(id), ...extra });
  for (const x of vpcs.Vpcs || []) if (!x.IsDefault) add('vpc', x.VpcId);
  for (const r of inst.Reservations || []) for (const i of r.Instances || []) if (i.State?.Name !== 'terminated') add('instance', i.InstanceId);
  for (const b of buckets.Buckets || []) add('bucket', b.Name);
  for (const r of roles.Roles || []) if (!r.Path?.startsWith('/aws-service-role/')) add('role', r.RoleName, { arn: r.Arn });
  for (const u of users.Users || []) add('user', u.UserName, { arn: u.Arn });
  for (const f of fns.Functions || []) add('lambda', f.FunctionName, { arn: f.FunctionArn });
  for (const g of logs.logGroups || []) if (g.logGroupName !== '/packet-tracer/vpc-flow-logs') add('logs', g.logGroupName);
  for (const t of tables.TableNames || []) add('table', t);
  for (const u of queues.QueueUrls || []) add('queue', u, { name: u.split('/').pop() });
  for (const t of topics.Topics || []) add('topic', t.TopicArn, { name: t.TopicArn.split(':').pop() });
  for (const l of lbs.LoadBalancers || []) add('alb', l.LoadBalancerArn, { name: l.LoadBalancerName });
  for (const g of tgs.TargetGroups || []) add('tg', g.TargetGroupArn, { name: g.TargetGroupName });
  for (const z of zones.HostedZones || []) add('zone', z.Id, { name: z.Name });
  for (const d of dbs.DBInstances || []) add('db', d.DBInstanceIdentifier);
  for (const x of certs.CertificateSummaryList || []) add('cert', x.CertificateArn, { name: x.DomainName });
  for (const w of wafs.WebACLs || []) add('waf', w.ARN, { name: w.Name, wid: w.Id });
  return items;
}
async function azureList(sub, p) {
  const r = await fetch(AZURE.url + '/subscriptions/' + sub + p, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) return [];
  return (await r.json()).value || [];
}
async function azureInventory(v) {
  const sub = subscriptionId(v.wsView);
  const groups = await azureList(sub, '/resourceGroups?api-version=2021-04-01');
  const items = groups.map((g) => ({ kind: 'group', id: g.name }));
  for (const [t, ver] of [['Microsoft.Network/virtualNetworks', '2024-05-01'], ['Microsoft.Network/networkSecurityGroups', '2024-05-01'], ['Microsoft.Storage/storageAccounts', '2023-05-01'], ['Microsoft.Compute/virtualMachines', '2024-07-01'], ['Microsoft.KeyVault/vaults', '2023-07-01'], ['Microsoft.ManagedIdentity/userAssignedIdentities', '2023-01-31']]) {
    for (const r of await azureList(sub, '/providers/' + t + '?api-version=' + ver)) items.push({ kind: t, id: r.id, name: r.name });
  }
  return items;
}
async function gcpGet(u) {
  const r = await fetch(GCP.url + u, { signal: AbortSignal.timeout(10_000) });
  return r.ok ? r.json() : {};
}
async function gcpInventory(v) {
  const p = projectId(v.wsView), items = [];
  for (const n of (await gcpGet('/compute/v1/projects/' + p + '/global/networks?maxResults=500')).items || []) if (n.name !== 'default') items.push({ kind: 'network', id: n.name });
  for (const f of (await gcpGet('/compute/v1/projects/' + p + '/global/firewalls?maxResults=500')).items || []) if (!/^default-allow-/.test(f.name)) items.push({ kind: 'firewall', id: f.name });
  const agg = await gcpGet('/compute/v1/projects/' + p + '/aggregated/instances?maxResults=500');
  for (const s of Object.values(agg.items || {})) for (const i of s.instances || []) items.push({ kind: 'vm', id: i.name, zone: String(i.zone || '').split('/').pop() });
  for (const b of (await gcpGet('/storage/v1/b?project=' + p)).items || []) items.push({ kind: 'bucket', id: b.name });
  for (const z of (await gcpGet('/dns/v1/projects/' + p + '/managedZones')).managedZones || []) items.push({ kind: 'zone', id: z.name });
  for (const a of (await gcpGet('/v1/projects/' + p + '/serviceAccounts?pageSize=100')).accounts || []) items.push({ kind: 'account', id: a.email, name: a.email });
  return items;
}
async function ociGet(tenancy, u) {
  const r = await fetch(OCI.url + u, { headers: { authorization: 'Signature version="1",keyId="' + tenancy + '/ocid1.user.oc1..cloudsimulator/aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99",algorithm="rsa-sha256",headers="date (request-target) host",signature="Y2xvdWQ="' }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) return [];
  const body = await r.json().catch(() => []);
  return Array.isArray(body) ? body : [];
}
async function ociInventory(v) {
  const t = tenancyId(v.wsView), items = [], q = encodeURIComponent;
  const comps = (await ociGet(t, '/20160918/compartments?compartmentId=' + q(t) + '&compartmentIdInSubtree=true')).filter((c) => c.lifecycleState === 'ACTIVE').map((c) => c.id);
  for (const c of [t, ...comps]) {
    for (const i of await ociGet(t, '/20160918/instances?compartmentId=' + q(c))) if (i.lifecycleState !== 'TERMINATED') items.push({ kind: 'instance', id: i.id, name: i.displayName });
    for (const l of await ociGet(t, '/20170115/loadBalancers?compartmentId=' + q(c))) if (l.lifecycleState !== 'DELETED') items.push({ kind: 'lb', id: l.id, name: l.displayName });
    for (const x of await ociGet(t, '/20160918/vcns?compartmentId=' + q(c))) if (x.lifecycleState !== 'TERMINATED') items.push({ kind: 'vcn', id: x.id, name: x.displayName, compartment: c });
  }
  const ns = await fetch(OCI.url + '/n', { headers: { authorization: 'Signature keyId="' + t + '/u/f"' }, signal: AbortSignal.timeout(10_000) }).then((r) => r.ok ? r.json() : '').catch(() => '');
  if (ns) for (const c of [t, ...comps]) for (const b of await ociGet(t, '/n/' + q(ns) + '/b/?compartmentId=' + q(c))) items.push({ kind: 'bucket', id: b.name, name: b.name, ns });
  for (const c of comps) items.push({ kind: 'compartment', id: c });
  return items;
}
const inventory = (v) => (v.cloud === 'aws' ? awsInventory(v) : v.cloud === 'azure' ? azureInventory(v) : v.cloud === 'oci' ? ociInventory(v) : gcpInventory(v));
const engineUp = async (v) => (await (await import('./workspaces.js')).engineHealth(v.space)).up;

// ---------- saving what is live ----------
const safeName = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
async function saveAwsData(v, items, dir) {
  const c = await clients(v.wsView), saved = { objects: [], lambdas: [] };
  let total = 0;
  for (const b of items.filter((i) => i.kind === 'bucket')) {
    let versions = [];
    try {
      let KeyMarker, VersionIdMarker;
      do {
        const r = await c.s3.send(new S3.ListObjectVersionsCommand({ Bucket: b.id, KeyMarker, VersionIdMarker }));
        versions.push(...(r.Versions || []).map((x) => ({ key: x.Key, versionId: x.VersionId })));
        KeyMarker = r.IsTruncated ? r.NextKeyMarker : undefined; VersionIdMarker = r.IsTruncated ? r.NextVersionIdMarker : undefined;
      } while (KeyMarker);
    } catch { versions = []; }
    if (!versions.length) {
      try { versions = ((await c.s3.send(new S3.ListObjectsV2Command({ Bucket: b.id, MaxKeys: 1000 }))).Contents || []).map((o) => ({ key: o.Key })); } catch { /* empty */ }
    }
    for (const { key, versionId } of versions) {
      if (total > MAX_TOTAL) break;
      try {
        const r = await c.s3.send(new S3.GetObjectCommand({ Bucket: b.id, Key: key, ...(versionId ? { VersionId: versionId } : {}) }));
        const bytes = Buffer.from(await r.Body.transformToByteArray());
        if (bytes.length > MAX_OBJECT) continue;
        total += bytes.length;
        const file = 'objects/' + safeName(b.id + '/' + key + '/' + (versionId || ''));
        fs.mkdirSync(path.join(dir, 'objects'), { recursive: true });
        fs.writeFileSync(path.join(dir, file), bytes);
        saved.objects.push({ bucket: b.id, key, file, type: r.ContentType || null });
      } catch { /* a delete marker or unreadable version */ }
    }
  }
  for (const f of items.filter((i) => i.kind === 'lambda')) {
    try {
      const g = await c.lambda.send(new LAMBDA.GetFunctionCommand({ FunctionName: f.id }));
      const res = await fetch(g.Code.Location, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) continue;
      fs.mkdirSync(path.join(dir, 'lambda'), { recursive: true });
      const file = 'lambda/' + safeName(f.id) + '.zip';
      fs.writeFileSync(path.join(dir, file), Buffer.from(await res.arrayBuffer()));
      saved.lambdas.push({ name: f.id, file });
    } catch { /* the code cannot be downloaded */ }
  }
  return saved;
}

const TOOL = { aws: /^(aws|awslocal)\s/, azure: /^az\s/, gcp: /^gcloud\s/, oci: /^oci\s/ };
const CHANGES = /\b(create|run-instances|put-|upload|mb\b|cp\b|attach|associate|authorize|add-|set-|import|deploy|update|modify|enable|subscribe|start|stop|terminate|delete|rm\b|remove|mv\b|sync|tag)/;
/** Successful CLI commands that changed something, oldest first. Terraform is left out: it is applied again from the files. */
const cliHistory = (ws, v) => ws.history.filter((h) => h.engine === v.space && h.code === 0 && TOOL[v.cloud].test(h.command) && CHANGES.test(h.command) && !h.as)
  .map((h) => ({ project: h.project, command: h.command }));

async function captureSpace(ws, v, dir) {
  const terraformProjects = [], tfIds = new Set();
  for (const p of v.projects) {
    const st = stateInfo(p.dir);
    for (const id of st.ids) tfIds.add(id);
    if (st.count > 0 && hasTf(p.dir)) {
      const to = path.join(dir, 'state', v.space, p.name);
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(path.join(p.dir, 'terraform.tfstate'), path.join(to, 'terraform.tfstate'));
      terraformProjects.push({ project: p.name, resources: st.count });
    }
  }
  const up = await engineUp(v);
  const items = up ? await inventory(v).catch(() => []) : [];
  const data = up && v.cloud === 'aws' ? await saveAwsData(v, items, path.join(dir, v.space)).catch(() => null) : null;
  const names = (i) => [i.id, i.arn, i.name].filter(Boolean).map((x) => String(x).toLowerCase());
  const managed = (i) => names(i).some((n) => tfIds.has(n) || [...tfIds].some((t) => t.length > 3 && (n.endsWith('/' + t) || n.endsWith(':' + t))));
  const cli = items.filter((i) => !managed(i));
  return { space: v.space, cloud: v.cloud, engineUp: up, terraform: terraformProjects, live: items.length, cliResources: cli.map((i) => i.kind + ':' + (i.name || i.id)).slice(0, 200), history: cli.length ? cliHistory(ws, v) : [], data };
}

// ---------- tearing down ----------
async function destroyTerraform(v, entry, log) {
  for (const t of entry.terraform) {
    if (!fs.existsSync(path.join(v.root, t.project, '.terraform'))) {
      const init = await terraform(v, t.project, ['init']);
      if (init.code) { log.push(v.space + '/' + t.project + ': terraform init failed'); continue; }
    }
    const r = await terraform(v, t.project, ['destroy', '-auto-approve']);
    if (r.code) log.push(v.space + '/' + t.project + ': terraform destroy exited ' + r.code + ': ' + r.text.slice(-300));
  }
}
async function deleteLeftovers(v, log) {
  if (!(await engineUp(v))) return;
  const note = (e) => log.push(e.message);
  try {
    if (v.cloud === 'azure') {
      for (const g of (await azureInventory(v)).filter((i) => i.kind === 'group')) await cloud(v, ['group', 'delete', '-n', g.id, '--yes']).catch(note);
      return;
    }
    if (v.cloud === 'oci') {
      const items = await ociInventory(v);
      for (const i of items.filter((x) => x.kind === 'instance')) await cloud(v, ['compute', 'instance', 'terminate', '--instance-id', i.id, '--force']).catch(note);
      for (const i of items.filter((x) => x.kind === 'lb')) await cloud(v, ['lb', 'load-balancer', 'delete', '--load-balancer-id', i.id, '--force']).catch(note);
      for (const i of items.filter((x) => x.kind === 'bucket')) {
        const objs = await cloud(v, ['os', 'object', 'list', '--bucket-name', i.id]).catch(() => null);
        for (const o of objs?.data || []) await cloud(v, ['os', 'object', 'delete', '--bucket-name', i.id, '--object-name', o.name, '--force']).catch(() => {});
        await cloud(v, ['os', 'bucket', 'delete', '--bucket-name', i.id, '--force']).catch(note);
      }
      for (const i of items.filter((x) => x.kind === 'vcn')) {
        const t = tenancyId(v.wsView);
        for (const sn of await ociGet(t, '/20160918/subnets?compartmentId=' + encodeURIComponent(i.compartment) + '&vcnId=' + encodeURIComponent(i.id))) await cloud(v, ['network', 'subnet', 'delete', '--subnet-id', sn.id, '--force']).catch(() => {});
        for (const g of await ociGet(t, '/20160918/internetGateways?compartmentId=' + encodeURIComponent(i.compartment) + '&vcnId=' + encodeURIComponent(i.id))) await cloud(v, ['network', 'internet-gateway', 'delete', '--ig-id', g.id, '--force']).catch(() => {});
        await cloud(v, ['network', 'vcn', 'delete', '--vcn-id', i.id, '--force']).catch(note);
      }
      return;
    }
    if (v.cloud === 'gcp') {
      const items = await gcpInventory(v);
      for (const i of items.filter((x) => x.kind === 'vm')) await cloud(v, ['compute', 'instances', 'delete', i.id, '--zone', i.zone]).catch(note);
      for (const i of items.filter((x) => x.kind === 'bucket')) await cloud(v, ['storage', 'rm', '--recursive', 'gs://' + i.id]).catch(note);
      for (const i of items.filter((x) => x.kind === 'firewall')) await cloud(v, ['compute', 'firewall-rules', 'delete', i.id]).catch(() => {});
      for (const i of items.filter((x) => x.kind === 'zone')) await cloud(v, ['dns', 'managed-zones', 'delete', i.id]).catch(() => {});
      for (const i of items.filter((x) => x.kind === 'network')) {
        const subs = await cloud(v, ['compute', 'networks', 'subnets', 'list', '--filter', 'network:' + i.id]).catch(() => []);
        for (const sn of Array.isArray(subs) ? subs : []) await cloud(v, ['compute', 'networks', 'subnets', 'delete', sn.name, '--region', String(sn.region).split('/').pop()]).catch(() => {});
        await cloud(v, ['compute', 'networks', 'delete', i.id]).catch(note);
      }
      return;
    }
    await deleteAws(v, log);
  } catch (e) { log.push(v.space + ': cleanup failed: ' + e.message); }
}
async function deleteAws(v, log) {
  const items = await awsInventory(v), c = await clients(v.wsView);
  const run = (args) => cloud(v, args).catch((e) => log.push(e.message));
  for (const i of items.filter((x) => x.kind === 'waf')) {
    for (const a of items.filter((x) => x.kind === 'alb')) await cloud(v, ['wafv2', 'disassociate-web-acl', '--resource-arn', a.id]).catch(() => {});
    const w = await cloud(v, ['wafv2', 'get-web-acl', '--name', i.name, '--scope', 'REGIONAL', '--id', i.wid]).catch(() => null);
    if (w?.LockToken) await run(['wafv2', 'delete-web-acl', '--name', i.name, '--scope', 'REGIONAL', '--id', i.wid, '--lock-token', w.LockToken]);
  }
  for (const i of items.filter((x) => x.kind === 'alb')) await run(['elbv2', 'delete-load-balancer', '--load-balancer-arn', i.id]);
  for (const i of items.filter((x) => x.kind === 'tg')) await run(['elbv2', 'delete-target-group', '--target-group-arn', i.id]);
  for (const i of items.filter((x) => x.kind === 'db')) await run(['rds', 'delete-db-instance', '--db-instance-identifier', i.id, '--skip-final-snapshot']);
  const inst = items.filter((x) => x.kind === 'instance').map((x) => x.id);
  if (inst.length) await run(['ec2', 'terminate-instances', '--instance-ids', ...inst]);
  for (const i of items.filter((x) => x.kind === 'lambda')) await run(['lambda', 'delete-function', '--function-name', i.id]);
  for (const i of items.filter((x) => x.kind === 'bucket')) {
    // Every version goes, otherwise a versioned bucket cannot be deleted.
    try {
      const r = await c.s3.send(new S3.ListObjectVersionsCommand({ Bucket: i.id }));
      const objs = [...(r.Versions || []), ...(r.DeleteMarkers || [])].map((x) => ({ Key: x.Key, VersionId: x.VersionId }));
      for (let k = 0; k < objs.length; k += 500) await c.s3.send(new S3.DeleteObjectsCommand({ Bucket: i.id, Delete: { Objects: objs.slice(k, k + 500), Quiet: true } }));
    } catch { /* not versioned or already gone */ }
    await cloud(v, ['s3', 'rb', 's3://' + i.id, '--force']).catch((e) => log.push(e.message));
  }
  for (const i of items.filter((x) => x.kind === 'queue')) await run(['sqs', 'delete-queue', '--queue-url', i.id]);
  for (const i of items.filter((x) => x.kind === 'topic')) await run(['sns', 'delete-topic', '--topic-arn', i.id]);
  for (const i of items.filter((x) => x.kind === 'table')) await run(['dynamodb', 'delete-table', '--table-name', i.id]);
  for (const i of items.filter((x) => x.kind === 'logs')) await run(['logs', 'delete-log-group', '--log-group-name', i.id]);
  for (const i of items.filter((x) => x.kind === 'zone')) {
    const recs = await cloud(v, ['route53', 'list-resource-record-sets', '--hosted-zone-id', i.id]).catch(() => null);
    const changes = (recs?.ResourceRecordSets || []).filter((r) => !['NS', 'SOA'].includes(r.Type)).map((r) => ({ Action: 'DELETE', ResourceRecordSet: r }));
    if (changes.length) await run(['route53', 'change-resource-record-sets', '--hosted-zone-id', i.id, '--change-batch', JSON.stringify({ Changes: changes })]);
    await run(['route53', 'delete-hosted-zone', '--id', i.id]);
  }
  for (const i of items.filter((x) => x.kind === 'cert')) await cloud(v, ['acm', 'delete-certificate', '--certificate-arn', i.id]).catch(() => {});
  // Transit gateways and peering connections between VPCs
  for (const a of (await quiet(c.ec2.send(new EC2.DescribeTransitGatewayVpcAttachmentsCommand({})))).TransitGatewayVpcAttachments || []) if (!/delet/.test(a.State)) await run(['ec2', 'delete-transit-gateway-vpc-attachment', '--transit-gateway-attachment-id', a.TransitGatewayAttachmentId]);
  for (const g of (await quiet(c.ec2.send(new EC2.DescribeTransitGatewaysCommand({})))).TransitGateways || []) if (!/delet/.test(g.State)) await run(['ec2', 'delete-transit-gateway', '--transit-gateway-id', g.TransitGatewayId]);
  for (const p of (await quiet(c.ec2.send(new EC2.DescribeVpcPeeringConnectionsCommand({})))).VpcPeeringConnections || []) if (p.Status?.Code === 'active') await run(['ec2', 'delete-vpc-peering-connection', '--vpc-peering-connection-id', p.VpcPeeringConnectionId]);
  const vpcs = [...items.filter((x) => x.kind === 'vpc').map((x) => x.id)];
  // Instances take a moment to go away, and their network cards hold on to subnets and groups.
  for (let n = 0; n < 30 && inst.length; n++) {
    const left = (await quiet(c.ec2.send(new EC2.DescribeInstancesCommand({ InstanceIds: inst })))).Reservations?.flatMap((r) => r.Instances).filter((i) => i.State?.Name !== 'terminated') || [];
    if (!left.length) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (const id of vpcs) {
    const f = [{ Name: 'vpc-id', Values: [id] }];
    const list = async (Cmd, field) => (await quiet(c.ec2.send(new Cmd({ Filters: f }))))[field] || [];
    for (const e of await list(EC2.DescribeVpcEndpointsCommand, 'VpcEndpoints')) await run(['ec2', 'delete-vpc-endpoints', '--vpc-endpoint-ids', e.VpcEndpointId]);
    for (const n of await list(EC2.DescribeNatGatewaysCommand, 'NatGateways')) if (!/deleted/.test(n.State)) await run(['ec2', 'delete-nat-gateway', '--nat-gateway-id', n.NatGatewayId]);
    for (const g of await list(EC2.DescribeInternetGatewaysCommand, 'InternetGateways')) { await run(['ec2', 'detach-internet-gateway', '--internet-gateway-id', g.InternetGatewayId, '--vpc-id', id]); await run(['ec2', 'delete-internet-gateway', '--internet-gateway-id', g.InternetGatewayId]); }
    for (const eni of await list(EC2.DescribeNetworkInterfacesCommand, 'NetworkInterfaces')) if (eni.Status === 'available') await cloud(v, ['ec2', 'delete-network-interface', '--network-interface-id', eni.NetworkInterfaceId]).catch(() => {});
    for (const s of await list(EC2.DescribeSubnetsCommand, 'Subnets')) await run(['ec2', 'delete-subnet', '--subnet-id', s.SubnetId]);
    for (const r of await list(EC2.DescribeRouteTablesCommand, 'RouteTables')) if (!r.Associations?.some((a) => a.Main)) await run(['ec2', 'delete-route-table', '--route-table-id', r.RouteTableId]);
    for (const a of await list(EC2.DescribeNetworkAclsCommand, 'NetworkAcls')) if (!a.IsDefault) await run(['ec2', 'delete-network-acl', '--network-acl-id', a.NetworkAclId]);
    for (const g of await list(EC2.DescribeSecurityGroupsCommand, 'SecurityGroups')) if (g.GroupName !== 'default') await cloud(v, ['ec2', 'delete-security-group', '--group-id', g.GroupId]).catch(() => {});
    await run(['ec2', 'delete-vpc', '--vpc-id', id]);
  }
  for (const i of items.filter((x) => x.kind === 'role')) {
    for (const p of (await cloud(v, ['iam', 'list-attached-role-policies', '--role-name', i.id]).catch(() => null))?.AttachedPolicies || []) await run(['iam', 'detach-role-policy', '--role-name', i.id, '--policy-arn', p.PolicyArn]);
    for (const p of (await cloud(v, ['iam', 'list-role-policies', '--role-name', i.id]).catch(() => null))?.PolicyNames || []) await run(['iam', 'delete-role-policy', '--role-name', i.id, '--policy-name', p]);
    for (const p of (await c.iam.send(new IAM.ListInstanceProfilesForRoleCommand({ RoleName: i.id })).catch(() => null))?.InstanceProfiles || []) { await run(['iam', 'remove-role-from-instance-profile', '--instance-profile-name', p.InstanceProfileName, '--role-name', i.id]); await run(['iam', 'delete-instance-profile', '--instance-profile-name', p.InstanceProfileName]); }
    await run(['iam', 'delete-role', '--role-name', i.id]);
  }
  for (const i of items.filter((x) => x.kind === 'user')) {
    for (const p of (await cloud(v, ['iam', 'list-attached-user-policies', '--user-name', i.id]).catch(() => null))?.AttachedPolicies || []) await run(['iam', 'detach-user-policy', '--user-name', i.id, '--policy-arn', p.PolicyArn]);
    for (const p of (await cloud(v, ['iam', 'list-user-policies', '--user-name', i.id]).catch(() => null))?.PolicyNames || []) await run(['iam', 'delete-user-policy', '--user-name', i.id, '--policy-name', p]);
    for (const g of (await cloud(v, ['iam', 'list-groups-for-user', '--user-name', i.id]).catch(() => null))?.Groups || []) await run(['iam', 'remove-user-from-group', '--user-name', i.id, '--group-name', g.GroupName]);
    for (const k of (await cloud(v, ['iam', 'list-access-keys', '--user-name', i.id]).catch(() => null))?.AccessKeyMetadata || []) await run(['iam', 'delete-access-key', '--user-name', i.id, '--access-key-id', k.AccessKeyId]);
    await run(['iam', 'delete-user', '--user-name', i.id]);
  }
  for (const p of (await cloud(v, ['iam', 'list-policies', '--scope', 'Local']).catch(() => null))?.Policies || []) await cloud(v, ['iam', 'delete-policy', '--policy-arn', p.Arn]).catch(() => {});
}

// ---------- suspend ----------
export async function suspendWorkspace(ws, { force = false } = {}) {
  return serialize(ws.name, async () => {
    const idle = idleOf(ws);
    if (idle.suspended || fs.existsSync(manifestFile(ws))) return { suspended: true, already: true };
    if (busy(ws) && !force) return { suspended: false, reason: 'busy' };
    if (workspaceRunning(ws.name)) return { suspended: false, reason: 'busy' };
    // Somebody may have come back while this pause was waiting in the queue.
    if (!force && idle.lastActiveAt && Date.now() - idle.lastActiveAt < IDLE_TIMEOUT_MS) return { suspended: false, reason: 'active' };
    const began = Date.now();
    idle.phase = 'suspending';
    const dir = snapDir(ws), tmp = dir + '.tmp';
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp, { recursive: true });
      const spaces = [];
      for (const v of usedSpaces(ws)) spaces.push(await captureSpace(ws, v, tmp));
      const tfCount = spaces.reduce((n, s) => n + s.terraform.reduce((m, t) => m + t.resources, 0), 0);
      const live = spaces.reduce((n, s) => n + s.live, 0);
      if (live === 0 && tfCount === 0) { fs.rmSync(tmp, { recursive: true, force: true }); idle.phase = null; return { suspended: false, reason: 'nothing to free' }; }
      // Saving can take a while. If somebody used the workspace meanwhile, or a command started, leave it alone.
      if (!force && ((idle.lastActiveAt || 0) >= began || busy(ws))) {
        fs.rmSync(tmp, { recursive: true, force: true }); idle.phase = null;
        return { suspended: false, reason: 'active' };
      }
      const active = spaces.filter((s) => s.live || s.terraform.length);
      const summary = { clouds: active.map((s) => s.space), resources: Math.max(live, tfCount), terraformResources: tfCount, liveResources: live, cliResources: active.reduce((n, s) => n + s.cliResources.length, 0) };
      const manifest = { version: 1, status: 'suspending', workspace: ws.name, suspendedAt: iso(), summary, spaces, log: [] };
      writeJson(path.join(tmp, 'suspended.json'), manifest);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      // From here on the workspace counts as paused, even if the server stops half way: restore puts everything back.
      idle.suspended = true; idle.suspendedAt = manifest.suspendedAt; idle.summary = summary;
      saveWorkspace(ws);
      for (const entry of spaces) {
        const v = spaceAt(ws, entry.space);
        await destroyTerraform(v, entry, manifest.log);
        await deleteLeftovers(v, manifest.log);
        entry.leftAfter = (await engineUp(v)) ? (await inventory(v).catch(() => [])).length : null;
      }
      manifest.status = 'suspended';
      writeJson(manifestFile(ws), manifest);
      idle.phase = null;
      saveWorkspace(ws);
      return { suspended: true, summary };
    } catch (e) {
      idle.phase = null;
      console.error('Pausing ' + ws.name + ' failed:', e);
      return { suspended: !!idle.suspended, error: e.message };
    }
  });
}

// ---------- restore ----------
async function applyTerraform(ws, v, entry, log) {
  for (const t of entry.terraform) {
    const dir = path.join(v.root, t.project);
    if (!fs.existsSync(dir) || !hasTf(dir)) continue;
    const saved = path.join(snapDir(ws), 'state', v.space, t.project, 'terraform.tfstate');
    if (!fs.existsSync(path.join(dir, 'terraform.tfstate')) && fs.existsSync(saved)) fs.copyFileSync(saved, path.join(dir, 'terraform.tfstate'));
    if (!fs.existsSync(path.join(dir, '.terraform'))) { const init = await terraform(v, t.project, ['init']); if (init.code) log.push(v.space + '/' + t.project + ': terraform init failed'); }
    const r = await terraform(v, t.project, ['apply', '-auto-approve']);
    if (r.code) log.push(v.space + '/' + t.project + ': terraform apply exited ' + r.code + ': ' + r.text.slice(-400));
  }
}
export function splitArgs(line) {
  const out = []; let cur = '', q = null, has = false;
  for (const ch of line) {
    if (q) { if (ch === q) q = null; else cur += ch; }
    else if (ch === '"' || ch === "'") { q = ch; has = true; }
    else if (/\s/.test(ch)) { if (has || cur) out.push(cur); cur = ''; has = false; }
    else cur += ch;
  }
  if (has || cur) out.push(cur);
  return out;
}
async function replayCli(v, entry, log) {
  for (const h of entry.history || []) {
    const line = h.command.replace(/\s*\|\s*(grep|head|tail|sort|wc)\b.*$/, '');
    const args = splitArgs(line);
    if (!args.length || /[;&<>]/.test(line.replace(/'[^']*'|"[^"]*"/g, ''))) continue;
    const r = await exec(args[0] === 'awslocal' ? 'aws' : args[0], args.slice(1), { cwd: workDir(v, h.project), env: await childEnv(v.wsView) });
    if (r.code && !/already|exists|EntityAlreadyExists|BucketAlreadyOwnedByYou|Conflict/i.test(r.err)) log.push('replay "' + h.command.slice(0, 80) + '": ' + r.err.trim().slice(0, 200));
  }
}
async function restoreAwsData(ws, v, entry, log) {
  if (v.cloud !== 'aws' || !entry.data) return;
  const c = await clients(v.wsView);
  for (const o of entry.data.objects || []) {
    try {
      const body = fs.readFileSync(path.join(snapDir(ws), v.space, o.file));
      let same = false;
      try { const cur = await c.s3.send(new S3.GetObjectCommand({ Bucket: o.bucket, Key: o.key })); same = Buffer.from(await cur.Body.transformToByteArray()).equals(body); } catch { /* missing */ }
      if (!same) await c.s3.send(new S3.PutObjectCommand({ Bucket: o.bucket, Key: o.key, Body: body, ...(o.type ? { ContentType: o.type } : {}) }));
    } catch (e) { log.push('object ' + o.bucket + '/' + o.key + ': ' + (e.name || e.message)); }
  }
}

export async function restoreWorkspace(ws) {
  return serialize(ws.name, async () => {
    const idle = idleOf(ws);
    const manifest = readJson(manifestFile(ws));
    if (!idle.suspended && !manifest) return { restored: false, reason: 'not paused' };
    idle.phase = 'restoring';
    const log = [];
    try {
      if (manifest) {
        manifest.status = 'restoring'; writeJson(manifestFile(ws), manifest);
        for (const entry of manifest.spaces || []) {
          const s = SPACES.find((x) => x.space === entry.space);
          if (!s || !ENABLED_CLOUDS.includes(s.cloud)) continue;
          const v = spaceAt(ws, entry.space);
          if (!(await engineUp(v))) { log.push(entry.space + ': simulator is not answering'); continue; }
          await applyTerraform(ws, v, entry, log);
          await replayCli(v, entry, log);
          await restoreAwsData(ws, v, entry, log);
        }
      }
      if (log.some((l) => /simulator is not answering/.test(l))) {
        idle.phase = null; idle.restoreError = 'The simulator is not answering yet. Your resources are put back on the next try.';
        return { restored: false, error: idle.restoreError };
      }
      fs.rmSync(snapDir(ws), { recursive: true, force: true });
      if (log.length && manifest) { manifest.log = [...(manifest.log || []), ...log]; manifest.status = 'restored-with-warnings'; writeJson(path.join(snapDir(ws), 'last-restore.json'), manifest); }
      idle.suspended = false; idle.phase = null; delete idle.suspendedAt; delete idle.summary; delete idle.restoreError;
      idle.lastActiveAt = Date.now();
      idle.lastRestore = { at: iso(), warnings: log.slice(0, 20) };
      saveWorkspace(ws);
      return { restored: true, warnings: log };
    } catch (e) {
      idle.phase = null; idle.restoreError = e.message;
      console.error('Restoring ' + ws.name + ' failed:', e);
      return { restored: false, error: e.message };
    }
  });
}

/** Before a request uses the workspace: wait for a pause in progress, then restore if paused. */
export async function ensureActive(ws) {
  const p = chains.get(ws.name);
  if (p) await p;
  if (isSuspended(ws)) return restoreWorkspace(ws);
  return null;
}

// ---------- sweeper ----------
export function knownWorkspaces() {
  try { return fs.readdirSync(path.join(DATA_DIR, 'ws')).filter((n) => /^[a-z0-9][a-z0-9-]{0,23}$/.test(n) && fs.statSync(path.join(DATA_DIR, 'ws', n)).isDirectory()); } catch { return []; }
}
export async function sweep(t = Date.now()) {
  if (IDLE_TIMEOUT_MS <= 0) return [];
  const done = [];
  for (const name of knownWorkspaces()) {
    const ws = getWorkspace(name), idle = idleOf(ws);
    if (idle.suspended || fs.existsSync(manifestFile(ws)) || chains.has(name)) continue;
    if (!idle.lastActiveAt) { idle.lastActiveAt = t; saveWorkspace(ws); continue; }
    if (t - idle.lastActiveAt < IDLE_TIMEOUT_MS) continue;
    if (busy(ws)) continue;
    const r = await suspendWorkspace(ws);
    if (r.suspended && !r.already) { done.push(name); console.log('Paused idle workspace ' + name + ': ' + JSON.stringify(r.summary)); }
  }
  return done;
}
let timer = null;
export function startSweeper() {
  if (IDLE_TIMEOUT_MS <= 0 || timer) return;
  // After a restart, a workspace that was paused stays paused and is restored on the next visit.
  for (const name of knownWorkspaces()) {
    const ws = getWorkspace(name), m = readJson(manifestFile(ws)), idle = idleOf(ws);
    if (m && !idle.suspended) { idle.suspended = true; idle.suspendedAt = m.suspendedAt; idle.summary = m.summary; saveWorkspace(ws); }
    if (!m && idle.suspended) { idle.suspended = false; delete idle.suspendedAt; saveWorkspace(ws); }
  }
  if (IDLE_TIMEOUT_MS > 0) console.log('Idle workspaces are paused after ' + (IDLE_TIMEOUT_MS / 60_000) + ' minutes and restored when they are used again.');
  const every = Math.max(250, Math.min(30_000, IDLE_TIMEOUT_MS / 4));
  timer = setInterval(() => { sweep().catch((e) => console.error('Idle check failed:', e)); }, every);
  timer.unref();
}
