import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';
import { AZURE, DATA_DIR, ENABLED_CLOUDS, ENGINES, DEFAULT_ENGINE, GCP, OCI, REGION, ROOT } from './config.js';

// A workspace is one trainee's private sandbox: its own simulated AWS account per engine, its own
// Terraform folders and state, and its own lab progress. Several people can share one server.
const NAME = /^[a-z0-9][a-z0-9-]{0,23}$/;
export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const cache = new Map();

export function getWorkspace(name) {
  if (!NAME.test(name || '')) throw new UserError('Workspace names use 1-24 lowercase letters, numbers and dashes.');
  if (cache.has(name)) return cache.get(name);
  const dir = path.join(DATA_DIR, 'ws', name);
  let meta = { cloud: 'aws', gen: 0, azureGen: 0, gcpGen: 0, ociGen: 0, engine: DEFAULT_ENGINE, progress: {}, history: [], exam: { answers: {}, mocks: [] } };
  try { meta = { ...meta, ...JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) }; } catch { /* first visit */ }
  if (!ENGINES[meta.engine]) meta.engine = DEFAULT_ENGINE;
  if (!ENABLED_CLOUDS.includes(meta.cloud)) meta.cloud = 'aws';
  const ws = { name, dir, ...meta };
  cache.set(name, ws);
  return ws;
}
/** Forgets a deleted workspace, so the next visit starts from a fresh, empty one. */
export function forgetWorkspace(name) { cache.delete(name); creds.clear(); }
/** Someone has already opened this workspace. */
export const isUsed = (ws) => fs.existsSync(ws.dir);
export function saveWorkspace(ws) {
  fs.mkdirSync(ws.dir, { recursive: true });
  const { cloud, gen, azureGen, gcpGen, ociGen, engine, progress, history, exam, pin, idle, cohort } = ws;
  const file = path.join(ws.dir, 'meta.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify({ cloud, gen, azureGen, gcpGen, ociGen, engine, progress, history: history.slice(-200), exam, pin, ...(idle ? { idle } : {}), ...(cohort ? { cohort } : {}) }, null, 1), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
/** Where this workspace is working now: one of the AWS engines, azure or gcp. Files and progress are kept per space. */
export const spaceOf = (ws) => (ws.cloud === 'aws' ? ws.engine : ws.cloud);
/** The number that a reset counts up: both AWS engines share one, every other cloud has its own. */
const GEN = { aws: 'gen', azure: 'azureGen', gcp: 'gcpGen', oci: 'ociGen' };
export const folderOf = (ws) => `${spaceOf(ws)}-${ws[GEN[ws.cloud]]}`;
const cloudOf = (space) => (Object.hasOwn(ENGINES, space) ? 'aws' : space);

export function record(ws, project, command, code, as, engine = spaceOf(ws)) {
  ws.history.push({ at: new Date().toISOString(), engine, project, command, code, ...(as ? { as } : {}) });
  if (ws.history.length > 200) ws.history.splice(0, ws.history.length - 200);
  saveWorkspace(ws);
}
/** A reset moves the workspace to a brand-new empty account instead of deleting things one by one. */
export function resetWorkspace(ws) {
  const space = spaceOf(ws);
  fs.rmSync(path.join(ws.dir, folderOf(ws)), { recursive: true, force: true });
  ws[GEN[ws.cloud]] += 1;
  ws.history = ws.history.filter((h) => cloudOf(h.engine) !== ws.cloud);
  for (const k of Object.keys(ws.progress)) if (k.startsWith(space + ':')) delete ws.progress[k];
  saveWorkspace(ws);
}
/** Each workspace has its own made-up Azure subscription. The ID is always the same for the same workspace. */
export function subscriptionId(ws) {
  const h = createHash('sha256').update(`azure:${ws.name}:${ws.azureGen}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** Each workspace has its own made-up Google Cloud project, always with the same ID until it is reset. */
/** Each workspace has its own made-up Oracle Cloud tenancy, always with the same OCID until it is reset. */
export const tenancyId = (ws) => `ocid1.tenancy.oc1..cloudsim${createHash('sha256').update(`oci:${ws.name}:${ws.ociGen || 0}`).digest('hex').slice(0, 16)}`;
export const projectId = (ws) => `cloudsim-${createHash('sha256').update(`gcp:${ws.name}:${ws.gcpGen}`).digest('hex').slice(0, 10)}`;
export function accountId(ws) {
  if (ws.cloud === 'azure') return subscriptionId(ws);
  if (ws.cloud === 'gcp') return projectId(ws);
  if (ws.cloud === 'oci') return tenancyId(ws);
  if (ws.name === 'main' && ws.gen === 0) return ENGINES[ws.engine].rootAccount;
  const h = createHash('sha256').update(`${ws.name}:${ws.gen}`).digest();
  return String(100000000000 + (h.readUIntBE(0, 6) % 899999999999));
}

export const PROJECT = /^(sandbox|lab([1-9]|1[0-2]))$/, AZURE_PROJECT = /^azure-(sandbox|lab([1-9]|1[0-2]))$/, GCP_PROJECT = /^gcp-(sandbox|lab([1-9]|1[0-2]))$/, OCI_PROJECT = /^oci-(sandbox|lab([1-9]|1[0-2]))$/;
const DRILL = { azure: /^azure-drill[1-3]$/, gcp: /^gcp-drill[1-3]$/, oci: /^oci-drill[1-3]$/ };
/** Lab, sandbox and incident-drill folders of one space. */
const CUSTOM = /^custom-[a-z0-9][a-z0-9-]{0,47}$/;
/** Lab, sandbox, incident-drill and custom-lab folders of one space. */
export const projectIn = (space, project) => ({ azure: AZURE_PROJECT, gcp: GCP_PROJECT, oci: OCI_PROJECT }[space] || PROJECT).test(project || '') || (DRILL[space] || /^drill[1-3]$/).test(project || '') || CUSTOM.test(project || '');
export function projectDir(ws, project) {
  if (!projectIn(spaceOf(ws), project)) throw new UserError('Unknown project.');
  const dir = path.join(ws.dir, folderOf(ws), project);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    // Custom labs have no folder in labs/; their starter is written when the lab is opened.
    if (CUSTOM.test(project)) fs.writeFileSync(path.join(dir, 'main.tf'), customStarter(ws, project));
    else fs.cpSync(path.join(ROOT, 'labs', project), dir, { recursive: true });
  }
  return dir;
}

const creds = new Map();
/**
 * LocalStack reads the account straight from a 12-digit access key. Moto hands out an account through
 * sts:AssumeRole. The short cache matters: a restarted Moto forgets old keys and would silently
 * use its default account instead.
 */
export async function credentials(ws) {
  const id = accountId(ws);
  if (id === ENGINES[ws.engine].rootAccount) return { accessKeyId: 'test', secretAccessKey: 'test' };
  if (ws.engine === 'localstack') return { accessKeyId: id, secretAccessKey: 'test' };
  const hit = creds.get(id);
  if (hit && Date.now() - hit.at < 5000) return hit.value;
  const sts = new STSClient({ endpoint: ENGINES.moto.url, region: REGION, maxAttempts: 1, credentials: { accessKeyId: 'test', secretAccessKey: 'test' } });
  const { Credentials: c } = await sts.send(new AssumeRoleCommand({ RoleArn: `arn:aws:iam::${id}:role/trainee`, RoleSessionName: ws.name.padEnd(2, '-') }));
  const value = { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken };
  creds.set(id, { at: Date.now(), value });
  return value;
}

const health = {};
export async function engineHealth(name) {
  const e = { azure: AZURE, gcp: GCP, oci: OCI }[name] || ENGINES[name], hit = health[name];
  if (hit && Date.now() - hit.at < 2500) return hit.value;
  let value = { up: false };
  try {
    const r = await fetch(e.url + e.healthPath, { signal: AbortSignal.timeout(2500) });
    const body = await r.json().catch(() => ({}));
    if (r.ok) value = { up: true, version: body.version, services: body.services };
  } catch { /* still booting or not deployed */ }
  health[name] = { at: Date.now(), value };
  return value;
}

/** Starter Terraform of a custom lab, read straight from the workspace's custom-labs.json. */
function customStarter(ws, project) {
  try { const l = (JSON.parse(fs.readFileSync(path.join(ws.dir, 'custom-labs.json'), 'utf8')).labs || []).find((x) => x.id === project); return typeof l?.starterTf === 'string' ? l.starterTf : ''; } catch { return ''; }
}

// ---------- v3.2.0: cohort / team tag ----------
export const COHORT = /^[A-Za-z0-9 _.-]{0,32}$/;
/** Trims, collapses spaces and drops characters outside [A-Za-z0-9 _.-]; longer than 32 is refused. */
export function cleanCohort(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new UserError('The cohort tag must be text.');
  let out = '';
  for (const ch of value) if (/[A-Za-z0-9 _.-]/.test(ch)) out += ch;
  out = out.replace(/ +/g, ' ').trim();
  if (out.length > 32) throw new UserError('A cohort tag can be up to 32 characters.');
  return out;
}
export function setCohort(ws, value) {
  const c = cleanCohort(value);
  if (c) ws.cohort = c; else delete ws.cohort;
  saveWorkspace(ws);
  return c;
}
