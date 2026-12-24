import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { ENGINES } from './config.js';
import { PROJECT, UserError, projectDir, saveWorkspace } from './workspaces.js';
import { listFiles, checkFile } from './runner.js';
import { cleanExam } from './exam.js';

// Kept from the app's first name, so older exports still import.
const FORMAT = 'cloud-packet-tracer-workspace', VERSION = 2;
const onEngine = (ws, engine) => ({ ...ws, engine });

/** Files of every project that has been opened, on both engines. Terraform state stays behind: it describes one account only. */
export function exportWorkspace(ws) {
  const files = {};
  for (const engine of Object.keys(ENGINES)) {
    const root = path.join(ws.dir, `${engine}-${ws.gen}`);
    if (!fs.existsSync(root)) continue;
    for (const p of fs.readdirSync(root).filter((x) => PROJECT.test(x))) (files[engine] ||= {})[p] = Object.fromEntries(listFiles(path.join(root, p)).map((f) => [f.name, f.content]));
  }
  return { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), workspace: ws.name, engine: ws.engine, files, progress: ws.progress, exam: ws.exam };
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
    if (!Object.hasOwn(ENGINES, engine)) throw new UserError('The file names an engine this app does not have.');
    for (const [p, files] of Object.entries(obj(projects))) {
      if (!PROJECT.test(p)) throw new UserError('The file contains a project this app does not have.');
      const list = Object.entries(obj(files)); if (list.length > 30) throw new UserError('A project can hold up to 30 files.');
      for (const [n, c] of list) { try { checkFile(n, c); } catch (e) { throw new UserError(`${p}, ${n.slice(0, 60)}: ${e.message}`); } }
      plan.push([engine, p, list]);
    }
  }
  const progress = {};
  for (const [k, v] of Object.entries(obj(x.progress))) if (v === true && /^(localstack|moto):lab([1-9]|1[0-2])\.[a-z0-9-]{1,30}$/.test(k)) progress[k] = true;
  const exam = cleanExam(x.exam);
  for (const [engine, p, list] of plan) {
    const dir = projectDir(onEngine(ws, engine), p);
    for (const f of listFiles(dir)) fs.rmSync(path.join(dir, f.name), { force: true });
    for (const [n, c] of list) fs.writeFileSync(path.join(dir, n), c);
  }
  ws.progress = progress; ws.exam = exam; if (Object.hasOwn(ENGINES, x.engine)) ws.engine = x.engine;
  saveWorkspace(ws);
  return { projects: plan.length, files: plan.reduce((n, [, , l]) => n + l.length, 0), steps: Object.keys(progress).length, answers: Object.keys(exam.answers).length };
}
