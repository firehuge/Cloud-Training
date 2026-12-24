// Shared by api-azure.mjs and api-gcp.mjs: a trainee without a browser, and the pass and fail counters.
import assert from 'node:assert/strict';

export const BASE = process.env.BASE || 'http://127.0.0.1:8088', stamp = Date.now().toString(36), HEAD = process.env.AUTH ? { authorization: 'Basic ' + Buffer.from('x:' + process.env.AUTH).toString('base64') } : {};
export const failures = [], count = { passed: 0 };
export const check = (name, ok, info = '') => { if (ok) count.passed++; else { failures.push(name); console.log('  FAIL', name, String(info).slice(0, 1200)); } };
export function client(ws) {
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
