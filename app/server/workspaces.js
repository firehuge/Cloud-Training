import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';
import { DATA_DIR, ENGINES, DEFAULT_ENGINE, REGION, ROOT } from './config.js';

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
  let meta = { gen: 0, engine: DEFAULT_ENGINE, progress: {}, history: [], exam: { answers: {}, mocks: [] } };
  try { meta = { ...meta, ...JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) }; } catch { /* first visit */ }
  if (!ENGINES[meta.engine]) meta.engine = DEFAULT_ENGINE;
  const ws = { name, dir, ...meta };
  cache.set(name, ws);
  return ws;
}
export function saveWorkspace(ws) {
  fs.mkdirSync(ws.dir, { recursive: true });
  const { gen, engine, progress, history, exam } = ws;
  const file = path.join(ws.dir, 'meta.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify({ gen, engine, progress, history: history.slice(-200), exam }, null, 1));
  fs.renameSync(file + '.tmp', file);
}
export function record(ws, project, command, code, as) {
  ws.history.push({ at: new Date().toISOString(), engine: ws.engine, project, command, code, ...(as ? { as } : {}) });
  if (ws.history.length > 200) ws.history.splice(0, ws.history.length - 200);
  saveWorkspace(ws);
}
/** A reset moves the workspace to a brand-new empty account instead of deleting things one by one. */
export function resetWorkspace(ws) {
  fs.rmSync(path.join(ws.dir, `${ws.engine}-${ws.gen}`), { recursive: true, force: true });
  ws.gen += 1; ws.history = [];
  for (const k of Object.keys(ws.progress)) if (k.startsWith(ws.engine + ':')) delete ws.progress[k];
  saveWorkspace(ws);
}
export function accountId(ws) {
  if (ws.name === 'main' && ws.gen === 0) return ENGINES[ws.engine].rootAccount;
  const h = createHash('sha256').update(`${ws.name}:${ws.gen}`).digest();
  return String(100000000000 + (h.readUIntBE(0, 6) % 899999999999));
}

export const PROJECT = /^(sandbox|lab([1-9]|1[0-2]))$/;
export function projectDir(ws, project) {
  if (!PROJECT.test(project || '')) throw new UserError('Unknown project.');
  const dir = path.join(ws.dir, `${ws.engine}-${ws.gen}`, project);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.cpSync(path.join(ROOT, 'labs', project), dir, { recursive: true });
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
  const e = ENGINES[name], hit = health[name];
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
