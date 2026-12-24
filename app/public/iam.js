import { esc } from './canvas.js';

const ACTIONS = ['s3:GetObject', 's3:PutObject', 's3:DeleteObject', 's3:ListBucket', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Scan', 'sqs:SendMessage', 'sqs:ReceiveMessage', 'sns:Publish', 'lambda:InvokeFunction', 'ec2:StopInstances', 'ec2:DescribeInstances', 'ec2:TerminateInstances', 'iam:CreateUser', 'sts:AssumeRole', 'kms:Decrypt', 'secretsmanager:GetSecretValue', 'logs:PutLogEvents'];
const CLS = { Allow: 'ok', 'Explicit Deny': 'no', 'Implicit Deny': 'no' };
const WHAT = { Allow: 'A policy allows it and nothing denies it.', 'Explicit Deny': 'A Deny statement matches. It wins over every Allow.', 'Implicit Deny': 'No policy allows it, and what is not allowed is denied.' };

/** The IAM tab: ask whether one identity may do one thing, and see the statement that decides. */
export function iamPage(el, { api, guard, openLab, project, runAs }) {
  const V = { principal: '', action: 's3:GetObject', resource: '', context: '', draft: '', data: null, result: null };
  const json = (o) => esc(JSON.stringify(o, null, 2));
  function draw() {
    const ps = V.data.principals, p = ps.find((x) => x.id === V.principal), r = V.result;
    el.innerHTML = `<h2>IAM policy evaluator</h2><p class="dim">Pick who, what and where. The answer uses every policy in your simulated account: identity policies, groups, permissions boundaries, resource policies and role trust policies.</p>${!ps.length ? '<p>There are no roles or users in this account yet. Lab 4 creates a role, and Lab 8 has a policy with a mistake to find.</p><div class="row"><button class="primary" data-lab="lab4">Open Lab 4</button><button data-lab="lab8">Open Lab 8</button></div>' : `<div class="iam"><form id="iamForm">
      <label class="field"><span>Role or user</span><select name="principal">${ps.map((x) => `<option value="${esc(x.id)}" ${x.id === V.principal ? 'selected' : ''}>${esc(x.name)} (${x.type})</option>`).join('')}</select></label>
      <label class="field"><span>Action</span><input name="action" type="text" list="iamActions" value="${esc(V.action)}" autocomplete="off" spellcheck="false"></label><datalist id="iamActions">${ACTIONS.map((a) => `<option value="${a}">`).join('')}</datalist>
      <label class="field"><span>Resource</span><input name="resource" type="text" list="iamResources" value="${esc(V.resource)}" autocomplete="off" spellcheck="false" placeholder="arn:aws:s3:::my-bucket/file.txt"></label><datalist id="iamResources">${V.data.resources.map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
      <details ${V.context || V.draft ? 'open' : ''}><summary>Conditions and a draft policy</summary><label class="field"><span>Request details, one per line</span><textarea name="context" rows="3" spellcheck="false" placeholder="aws:SourceIp=203.0.113.10&#10;aws:MultiFactorAuthPresent=true">${esc(V.context)}</textarea></label><label class="field"><span>Try an extra policy without saving it</span><textarea name="draft" rows="8" spellcheck="false" placeholder='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"s3:PutObject","Resource":"*"}]}'>${esc(V.draft)}</textarea></label></details>
      <div class="row"><button class="primary">Evaluate</button><button type="button" class="ghost" data-as>Run commands as this identity</button></div>
      <h3>Policies on ${esc(p.name)}</h3>${p.usedBy?.length ? `<p class="dim">Used by ${esc(p.usedBy.join(', '))}.</p>` : ''}${p.policies.map((x) => `<details><summary>${esc(x.name)} <span class="dim">${esc(x.type)}</span></summary><pre class="json">${json(x.doc)}</pre></details>`).join('') || '<p class="dim">None, so this identity can do nothing.</p>'}${p.boundary ? `<details><summary>${esc(p.boundary.name)} <span class="dim">Permissions boundary</span></summary><pre class="json">${json(p.boundary.doc)}</pre></details>` : ''}${p.trust ? `<details><summary>Trust policy <span class="dim">Who may assume this role</span></summary><pre class="json">${json(p.trust)}</pre></details>` : ''}
    </form><section id="iamResult">${!r ? '<p class="dim">The result appears here: Allow, Explicit Deny or Implicit Deny, with the policy statement that decided it.</p>' : `<div class="decision ${CLS[r.decision]}"><b>${r.decision}</b><span>${WHAT[r.decision]}</span></div><p>${esc(r.reason[0].toUpperCase() + r.reason.slice(1))}</p>${r.matched ? `<h3>The statement that decided</h3><p class="dim">${esc(r.matched.policy)}, ${esc(r.matched.type)}, statement ${r.matched.index + 1}</p><pre class="json decided">${json(r.matched.statement)}</pre>` : ''}<h3>How AWS got there</h3><ol class="hops">${r.steps.map((s) => `<li class="${s.ok === false ? 'no' : ''}"><b>${esc(s.name)}</b><span>${esc(s.detail)}</span></li>`).join('')}</ol>${r.near.length ? `<h3>Statements that came close</h3>${r.near.map((n) => `<details><summary>${esc(n.sid || 'Statement ' + (n.index + 1))} in ${esc(n.policy)}: ${esc(n.why)}</summary><pre class="json">${json(n.statement)}</pre></details>`).join('')}` : ''}`}</section></div>`}`;
    for (const b of el.querySelectorAll('[data-lab]')) b.onclick = () => openLab(b.dataset.lab);
    const f = el.querySelector('#iamForm'); if (!f) return;
    const keep = () => { for (const k of ['principal', 'action', 'resource', 'context', 'draft']) V[k] = f.elements[k].value.trim(); };
    f.elements.principal.onchange = () => { keep(); V.result = null; draw(); };
    f.onsubmit = (e) => { e.preventDefault(); keep(); evaluate(); };
    f.querySelector('[data-as]').onclick = () => runAs(f.elements.principal.value);
  }
  const evaluate = guard(async () => {
    const context = Object.fromEntries(V.context.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const at = l.indexOf('='); if (at < 1) throw new Error('Write request details as key=value, one per line.'); return [l.slice(0, at).trim(), l.slice(at + 1).trim()]; }));
    V.result = await api('/iam/evaluate', { method: 'POST', body: { principal: V.principal, action: V.action, resource: V.resource, context, draft: V.draft, project: project() } }); draw();
  });
  return {
    show: guard(async (preset) => {
      V.data = await api('/iam?fresh=1');
      if (preset) { Object.assign(V, { context: '', draft: '' }, preset, { result: null }); if (typeof V.context === 'object') V.context = Object.entries(V.context).map(([k, v]) => `${k}=${v}`).join('\n'); }
      if (!V.data.principals.some((p) => p.id === V.principal)) { V.principal = V.data.principals[0]?.id || ''; V.result = null; }
      V.resource ||= V.data.resources[0] || '*';
      if (!el.contains(document.activeElement) || preset) draw();
      if (preset && V.principal === preset.principal) await evaluate();
    }),
    reset: () => { V.result = null; V.principal = ''; V.resource = ''; },
  };
}
