import fs from 'node:fs';
import path from 'node:path';
import { UserError, saveWorkspace } from './workspaces.js';
import { checkFile } from './runner.js';
import { stripComments, hclBalanced } from './drills.js';

// v3.2.0: custom labs made by learners or instructors, kept per workspace in <workspace>/custom-labs.json,
// and shared as JSON lab packs (format "cloud-simulator-lab-pack-v1").
// Verification uses only fixed, literal checks (contains, not_contains, hcl_resource, hcl_valid), so a lab
// author can never supply a regular expression or run a command.

export const PACK_FORMAT = 'cloud-simulator-lab-pack-v1';
export const MAX_LABS = 50;
export const LIMITS = { title: 120, scenario: 6000, tf: 60_000, hint: 1500, checks: 20, label: 160, value: 200, packBytes: 4_000_000 };
export const CLOUDS = ['aws', 'azure', 'gcp', 'oci'];
export const DIFFICULTIES = ['Foundations', 'Intermediate', 'Senior'];
export const CHECK_TYPES = ['contains', 'not_contains', 'hcl_resource', 'hcl_valid'];
export const CUSTOM_ID = /^custom-[a-z0-9][a-z0-9-]{0,47}$/;
export const isCustomProject = (p) => CUSTOM_ID.test(p || '');

const FILE = 'custom-labs.json';
const fileOf = (ws) => path.join(ws.dir, FILE);

/** Turns any text into the slug part of a custom lab ID. */
export function slugify(text) {
  let s = '';
  for (const ch of String(text ?? '').toLowerCase()) s += /[a-z0-9]/.test(ch) ? ch : '-';
  while (s.includes('--')) s = s.replaceAll('--', '-');
  s = s.replace(/^-+/, '').replace(/-+$/, '').slice(0, 48).replace(/-+$/, '');
  return s;
}
/** "My Lab", "my-lab" or "custom-my-lab" all become "custom-my-lab". Path tricks are refused. */
export function customId(raw, fallbackTitle = '') {
  let s = String(raw ?? '').trim();
  if (/[\\/]|\.\./.test(s) || /[\0-\x1f]/.test(s)) throw new UserError('A lab ID cannot contain slashes, "..", or control characters.');
  if (s.toLowerCase().startsWith('custom-')) s = s.slice(7);
  const slug = slugify(s) || slugify(fallbackTitle);
  if (!slug) throw new UserError('Give the lab a title with at least one letter or number.');
  const id = 'custom-' + slug;
  if (!CUSTOM_ID.test(id)) throw new UserError('That lab ID is not valid.');
  return id;
}

const text = (v, name, max, { required = false } = {}) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new UserError(name + ' must be text.');
  v = v.replace(/\r\n/g, '\n');
  if (v.length > max) throw new UserError(name + ' can be up to ' + max.toLocaleString('en-US') + ' characters.');
  if (required && !v.trim()) throw new UserError(name + ' is required.');
  return v;
};

const IDENT = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;

export function cleanCheck(c, i) {
  const where = 'Check ' + (i + 1) + ': ';
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new UserError(where + 'each check is an object.');
  const type = String(c.type ?? c.kind ?? '');
  if (!CHECK_TYPES.includes(type)) throw new UserError(where + 'the type must be contains, not_contains, hcl_resource or hcl_valid.');
  const out = { type };
  if (type === 'contains' || type === 'not_contains') {
    const value = text(c.value, where + 'the text to look for', LIMITS.value, { required: true });
    out.value = value;
    out.ignoreComments = c.ignoreComments !== false;
    out.caseSensitive = c.caseSensitive === true;
  } else if (type === 'hcl_resource') {
    const rt = String(c.resourceType ?? c.resource ?? '').trim();
    if (!IDENT.test(rt)) throw new UserError(where + 'write the resource type, for example aws_s3_bucket.');
    out.resourceType = rt;
    const name = String(c.name ?? '').trim();
    if (name && !IDENT.test(name)) throw new UserError(where + 'the resource name uses letters, numbers, underscores and dashes.');
    if (name) out.name = name;
  }
  const label = text(c.label, where + 'the label', LIMITS.label).trim();
  out.label = label || defaultLabel(out);
  return out;
}
function defaultLabel(c) {
  if (c.type === 'contains') return 'main.tf contains "' + c.value + '"';
  if (c.type === 'not_contains') return 'main.tf does not contain "' + c.value + '"';
  if (c.type === 'hcl_resource') return 'main.tf declares resource "' + c.resourceType + '"' + (c.name ? ' "' + c.name + '"' : '');
  return 'main.tf is valid Terraform syntax (balanced braces)';
}

/** Validates and normalizes one custom lab. Throws UserError with a plain message. */
export function cleanLab(input, { id } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new UserError('A custom lab is a JSON object.');
  const title = text(input.title, 'The title', LIMITS.title, { required: true }).trim();
  const cloud = String(input.cloud ?? 'aws').toLowerCase();
  if (!CLOUDS.includes(cloud)) throw new UserError('The cloud must be aws, azure, gcp or oci.');
  const difficulty = input.difficulty ? String(input.difficulty) : 'Foundations';
  const diff = DIFFICULTIES.find((d) => d.toLowerCase() === difficulty.toLowerCase());
  if (!diff) throw new UserError('The difficulty must be Foundations, Intermediate or Senior.');
  const hints = Array.isArray(input.hints) ? input.hints : [];
  const lab = {
    id: id || customId(input.id, title),
    title, cloud, difficulty: diff,
    scenario: text(input.scenario ?? input.goal, 'The scenario', LIMITS.scenario, { required: true }),
    starterTf: text(input.starterTf, 'The starter Terraform', LIMITS.tf),
    solutionTf: text(input.solutionTf, 'The solution Terraform', LIMITS.tf),
    hints: [0, 1, 2].map((n) => text(input['hint' + (n + 1)] ?? hints[n], 'Hint ' + (n + 1), LIMITS.hint)),
  };
  for (const f of ['starterTf', 'solutionTf']) { try { checkFile('main.tf', lab[f]); } catch (e) { throw new UserError((f === 'starterTf' ? 'Starter' : 'Solution') + ' Terraform: ' + e.message); } }
  const checks = input.checks ?? [];
  if (!Array.isArray(checks)) throw new UserError('Verification checks are a list.');
  if (checks.length > LIMITS.checks) throw new UserError('A lab can have up to ' + LIMITS.checks + ' verification checks.');
  lab.checks = checks.map(cleanCheck);
  if (!lab.checks.length) lab.checks = [{ type: 'hcl_valid', label: defaultLabel({ type: 'hcl_valid' }) }];
  return lab;
}

// ---------- storage ----------
export function readCustom(ws) {
  let data = null;
  try { data = JSON.parse(fs.readFileSync(fileOf(ws), 'utf8')); } catch { data = null; }
  const labs = [];
  for (const l of Array.isArray(data?.labs) ? data.labs : []) {
    try { const c = cleanLab(l, { id: CUSTOM_ID.test(l?.id) ? l.id : undefined }); if (!labs.some((x) => x.id === c.id) && labs.length < MAX_LABS) labs.push(c); } catch { /* skip damaged entries */ }
  }
  return labs;
}
export function writeCustom(ws, labs) {
  fs.mkdirSync(ws.dir, { recursive: true });
  const f = fileOf(ws);
  fs.writeFileSync(f + '.tmp', JSON.stringify({ version: 1, labs }, null, 1), { mode: 0o600 });
  fs.renameSync(f + '.tmp', f);
}
export const findCustom = (ws, id) => (CUSTOM_ID.test(id || '') ? readCustom(ws).find((l) => l.id === id) : undefined);
export const customDone = (ws, id) => ws.progress?.['custom:' + id + '.done'] === true;

export function publicCustom(ws, l) {
  return { ...l, hint1: l.hints[0], hint2: l.hints[1], hint3: l.hints[2], project: l.id, done: customDone(ws, l.id) };
}

export function saveCustom(ws, input, { id } = {}) {
  const labs = readCustom(ws);
  if (id) {
    const i = labs.findIndex((l) => l.id === id);
    if (i < 0) throw new UserError('There is no custom lab "' + String(id).slice(0, 60) + '".', 404);
    const lab = cleanLab({ ...input, id }, { id });
    labs[i] = lab; writeCustom(ws, labs);
    return lab;
  }
  if (labs.length >= MAX_LABS) throw new UserError('A workspace can hold up to ' + MAX_LABS + ' custom labs.', 409);
  const lab = cleanLab(input);
  if (labs.some((l) => l.id === lab.id)) throw new UserError('A custom lab with the ID "' + lab.id + '" already exists. Pick another title or ID.', 409);
  labs.push(lab); writeCustom(ws, labs);
  return lab;
}

export function deleteCustom(ws, id) {
  const labs = readCustom(ws);
  if (!labs.some((l) => l.id === id)) throw new UserError('There is no custom lab "' + String(id).slice(0, 60) + '".', 404);
  writeCustom(ws, labs.filter((l) => l.id !== id));
  if (ws.progress) { delete ws.progress['custom:' + id + '.done']; saveWorkspace(ws); }
}

// ---------- lab packs ----------
const packLab = (l) => ({ id: l.id, title: l.title, cloud: l.cloud, difficulty: l.difficulty, scenario: l.scenario, starterTf: l.starterTf, solutionTf: l.solutionTf, hint1: l.hints[0], hint2: l.hints[1], hint3: l.hints[2], checks: l.checks });
export function exportPack(ws, id) {
  const labs = readCustom(ws);
  let chosen = labs, name = ws.name;
  if (id) {
    const l = labs.find((x) => x.id === id);
    if (!l) throw new UserError('There is no custom lab "' + String(id).slice(0, 60) + '".', 404);
    chosen = [l]; name = l.id.slice(7);
  }
  return { pack: { format: PACK_FORMAT, version: 1, name, exportedAt: new Date().toISOString(), labs: chosen.map(packLab) }, filename: 'cloud-simulator-lab-pack-' + name + '.json' };
}

/** Adds labs from a pack. Existing IDs are kept and the imported copy gets a numbered ID, unless mode is "replace". */
export function importPack(ws, pack, mode = 'keep') {
  if (typeof pack === 'string') {
    if (pack.length > LIMITS.packBytes) throw new UserError('A lab pack can be up to 4 MB.');
    try { pack = JSON.parse(pack); } catch { throw new UserError('This file is not valid JSON.'); }
  }
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) throw new UserError('This is not a Cloud Simulator lab pack.');
  if (pack.format !== PACK_FORMAT) throw new UserError('This is not a Cloud Simulator lab pack. Expected format "' + PACK_FORMAT + '".');
  if (pack.version !== undefined && pack.version !== 1) throw new UserError('This lab pack has version ' + String(pack.version).slice(0, 10) + ', but this app reads version 1.');
  if (!Array.isArray(pack.labs)) throw new UserError('The lab pack has no list of labs.');
  if (!pack.labs.length) throw new UserError('The lab pack is empty.');
  if (pack.labs.length > MAX_LABS) throw new UserError('A lab pack can hold up to ' + MAX_LABS + ' labs.');
  const incoming = pack.labs.map((l, i) => { try { return cleanLab(l); } catch (e) { throw new UserError('Lab ' + (i + 1) + ': ' + e.message); } });
  const labs = mode === 'replace' ? [] : readCustom(ws);
  if (labs.length + incoming.length > MAX_LABS) throw new UserError('Importing ' + incoming.length + ' labs would go over the limit of ' + MAX_LABS + ' custom labs per workspace.', 409);
  const added = [], renamed = [];
  for (const lab of incoming) {
    let id = lab.id, n = 2;
    while (labs.some((l) => l.id === id)) {
      const base = lab.id.slice(0, 48 - String(n).length - 1).replace(/-+$/, '');
      id = base + '-' + n; n++;
    }
    if (id !== lab.id) renamed.push({ from: lab.id, to: id });
    labs.push({ ...lab, id }); added.push(id);
  }
  writeCustom(ws, labs);
  if (mode === 'replace') {
    for (const k of Object.keys(ws.progress || {})) if (k.startsWith('custom:')) delete ws.progress[k];
    saveWorkspace(ws);
  }
  return { imported: added.length, added, renamed, total: labs.length };
}

// ---------- verification ----------
const isWord = (c) => !!c && /[A-Za-z0-9_]/.test(c);
/** Finds resource blocks by scanning, without building a regular expression from lab content. */
export function hasResource(src, type, name) {
  const s = stripComments(src);
  let i = 0;
  while ((i = s.indexOf('resource', i)) >= 0) {
    const start = i; i += 8;
    if (isWord(s[start - 1]) || isWord(s[i])) continue;
    let j = i; while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] !== '"') continue;
    const e1 = s.indexOf('"', j + 1); if (e1 < 0) return false;
    const t = s.slice(j + 1, e1);
    j = e1 + 1; while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] !== '"') continue;
    const e2 = s.indexOf('"', j + 1); if (e2 < 0) return false;
    const n = s.slice(j + 1, e2);
    j = e2 + 1; while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] !== '{') continue;
    if (t === type && (!name || n === name)) return true;
  }
  return false;
}

export function runCheck(check, tf) {
  const raw = String(tf ?? '');
  if (check.type === 'contains' || check.type === 'not_contains') {
    let hay = check.ignoreComments === false ? raw : stripComments(raw), needle = check.value;
    if (!check.caseSensitive) { hay = hay.toLowerCase(); needle = needle.toLowerCase(); }
    const found = hay.includes(needle);
    const ok = check.type === 'contains' ? found : !found;
    return { ok, detail: ok ? '' : check.type === 'contains' ? 'not found in main.tf' : 'still in main.tf' };
  }
  if (check.type === 'hcl_resource') {
    const ok = hasResource(raw, check.resourceType, check.name);
    return { ok, detail: ok ? '' : 'no such resource block in main.tf' };
  }
  const ok = raw.trim().length > 0 && hclBalanced(raw);
  return { ok, detail: ok ? '' : raw.trim() ? 'braces, brackets or quotes are not balanced' : 'main.tf is empty' };
}

export function verifyCustom(lab, tf) {
  const results = lab.checks.map((c) => ({ type: c.type, title: c.label, ...runCheck(c, tf) }));
  return { passed: results.length > 0 && results.every((r) => r.ok), results };
}

export function markCustomDone(ws, id) {
  ws.progress['custom:' + id + '.done'] = true;
  saveWorkspace(ws);
}
