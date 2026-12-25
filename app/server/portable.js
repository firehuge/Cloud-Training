import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { ENABLED_CLOUDS, ENGINES } from './config.js';
import { UserError, folderOf, projectDir, projectIn, saveWorkspace } from './workspaces.js';
import { listFiles, checkFile } from './runner.js';
import { cleanExam } from './exam.js';
import { readCustom, writeCustom, cleanLab, CUSTOM_ID, MAX_LABS } from './custom-labs.js';
import { cleanCohort } from './workspaces.js';

// Kept from the app's first name, so older exports still import.
const FORMAT = 'cloud-packet-tracer-workspace', VERSION = 2;
const SPACES = [...Object.keys(ENGINES), 'azure', 'gcp', 'oci'];
const inSpace = (ws, space) => (Object.hasOwn(ENGINES, space) ? { ...ws, cloud: 'aws', engine: space } : { ...ws, cloud: space });

/** Files of every project that has been opened, on every engine. Terraform state stays behind: it describes one account only. */
export function exportWorkspace(ws) {
  const files = {};
  for (const engine of SPACES) {
    const root = path.join(ws.dir, folderOf(inSpace(ws, engine)));
    if (!fs.existsSync(root)) continue;
    for (const p of fs.readdirSync(root).filter((x) => projectIn(engine, x))) (files[engine] ||= {})[p] = Object.fromEntries(listFiles(path.join(root, p)).map((f) => [f.name, f.content]));
  }
  return { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), workspace: ws.name, cloud: ws.cloud, engine: ws.engine, files, progress: ws.progress, exam: ws.exam, customLabs: readCustom(ws), ...(ws.cohort ? { cohort: ws.cohort } : {}) };
}
export function exportZip(ws) {
  const x = exportWorkspace(ws), out = { 'workspace.json': strToU8(JSON.stringify(x, null, 2)) };
  for (const [engine, projects] of Object.entries(x.files)) for (const [p, files] of Object.entries(projects)) for (const [n, c] of Object.entries(files)) out[`terraform/${engine}/${p}/${n}`] = strToU8(c);
  return Buffer.from(zipSync(out));
}

/** Everything is checked before anything is written, so a bad file cannot leave a half-imported workspace. */
export function importWorkspace(ws, x) {
  if (x?.format !== FORMAT) throw new UserError('This is not a Cloud Simulator workspace file. Use the .json file from Export.');
  if (x.version !== VERSION) throw new UserError(`This file has format version ${Number(x.version) || 'unknown'}, but this app reads version ${VERSION}.`);
  const plan = [], obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  for (const [engine, projects] of Object.entries(obj(x.files))) {
    if (!SPACES.includes(engine)) throw new UserError('The file names an engine this app does not have.');
    for (const [p, files] of Object.entries(obj(projects))) {
      if (!projectIn(engine, p)) throw new UserError('The file contains a project this app does not have.');
      const list = Object.entries(obj(files)); if (list.length > 30) throw new UserError('A project can hold up to 30 files.');
      for (const [n, c] of list) { try { checkFile(n, c); } catch (e) { throw new UserError(`${p}, ${n.slice(0, 60)}: ${e.message}`); } }
      plan.push([engine, p, list]);
    }
  }
  const progress = {};
  for (const [k, v] of Object.entries(obj(x.progress))) if (v === true && /^((localstack|moto):lab([1-9]|1[0-2])|azure:azure-lab([1-9]|1[0-2])|gcp:gcp-lab([1-9]|1[0-2])|oci:oci-lab([1-9]|1[0-2])|(localstack|moto):drill[1-3]|azure:azure-drill[1-3]|gcp:gcp-drill[1-3]|oci:oci-drill[1-3])\.[a-z0-9-]{1,30}$|^custom:custom-[a-z0-9][a-z0-9-]{0,47}\.done$/.test(k)) progress[k] = true;
  const exam = cleanExam(x.exam);
  // v3.2.0: custom labs and the cohort tag. A file without them (older export) leaves what is there alone.
  let customLabs = null;
  if (x.customLabs !== undefined) {
    if (!Array.isArray(x.customLabs)) throw new UserError('The custom labs in this file are not a list.');
    if (x.customLabs.length > MAX_LABS) throw new UserError('A workspace can hold up to ' + MAX_LABS + ' custom labs.');
    customLabs = [];
    for (const [i, l] of x.customLabs.entries()) {
      try { const c = cleanLab(l, { id: CUSTOM_ID.test(l?.id) ? l.id : undefined }); if (!customLabs.some((y) => y.id === c.id)) customLabs.push(c); }
      catch (e) { throw new UserError('Custom lab ' + (i + 1) + ': ' + e.message); }
    }
  }
  let cohort;
  if (x.cohort !== undefined) { try { cohort = cleanCohort(x.cohort); } catch (e) { throw new UserError('Cohort tag: ' + e.message); } }
  for (const [engine, p, list] of plan) {
    const dir = projectDir(inSpace(ws, engine), p);
    for (const f of listFiles(dir)) fs.rmSync(path.join(dir, f.name), { force: true });
    for (const [n, c] of list) fs.writeFileSync(path.join(dir, n), c);
  }
  if (customLabs) writeCustom(ws, customLabs);
  if (cohort !== undefined) { if (cohort) ws.cohort = cohort; else delete ws.cohort; }
  ws.progress = progress; ws.exam = exam; if (Object.hasOwn(ENGINES, x.engine)) ws.engine = x.engine;
  if (ENABLED_CLOUDS.includes(x.cloud)) ws.cloud = x.cloud;
  saveWorkspace(ws);
  return { projects: plan.length, files: plan.reduce((n, [, , l]) => n + l.length, 0), steps: Object.keys(progress).length, answers: Object.keys(exam.answers).length };
}
