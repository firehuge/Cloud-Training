// v3.2.0: Custom Lab Builder and shareable JSON lab packs, opened from the Labs panel next to Incident Drills.
import { esc } from './canvas.js';

const CLOUD_LABEL = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const SHORT = { aws: 'AWS', azure: 'Azure', gcp: 'GCP', oci: 'OCI' };
const CHECK_NAMES = { contains: 'main.tf contains text', not_contains: 'main.tf does not contain text', hcl_resource: 'main.tf declares a resource', hcl_valid: 'main.tf has balanced braces' };

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.id = 'customLabDownload'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function customLabsUi(ctx) {
  const { S, api, toast, guard, confirmBox, switchCloud, setProject, setView, side, refreshLabs, buttonsUi } = ctx;
  const el = document.getElementById('labs');
  let labs = [], loaded = false, max = 50, open = null, editing = null, filter = 'all', results = {}, hintsShown = 0, message = '';

  const load = async () => { const r = await api('/custom-labs'); labs = r.labs || []; max = r.max || 50; loaded = true; };
  const doneCount = () => labs.filter((l) => l.done).length;
  const byId = (id) => labs.find((l) => l.id === id);

  /** Adds the Custom Labs entry under Incident Drills at the top of the lab list. */
  function decorateList() {
    if (open || !loaded || (S.lab && S.labs.some((x) => x.id === S.lab)) || el.querySelector('[data-custom-open]')) return;
    const b = document.createElement('button');
    b.className = 'drillsEntry customEntry'; b.dataset.customOpen = '1'; b.type = 'button';
    b.innerHTML = `<b>Custom Labs</b><small>Build, share and import your own labs · ${doneCount()}/${labs.length} completed</small><div class="bar"><i style="width:${labs.length ? (100 * doneCount()) / labs.length : 0}%"></i></div>`;
    b.onclick = guard(async () => { await load(); open = 'list'; render(); el.scrollTop = 0; });
    const drills = el.querySelector('[data-drills-open]');
    if (drills) drills.after(b); else el.prepend(b);
  }

  function render() {
    if (open === 'list') return renderList();
    if (open === 'edit') return renderForm();
    if (open) return renderLab(byId(open));
  }

  function renderList() {
    const clouds = ['all', 'aws', 'azure', 'gcp', 'oci'].filter((c) => c === 'all' || labs.some((l) => l.cloud === c));
    const shown = labs.filter((l) => filter === 'all' || l.cloud === filter);
    el.innerHTML = `<button class="ghost" data-back>All labs</button><h2 style="font-size:16px;margin:10px 0 4px">Custom Labs</h2>
      <p class="dim" style="margin:0 0 8px">Write your own labs with starter and solution Terraform, three hints and safe verification checks. Share them as a JSON lab pack. ${labs.length} of ${max} labs.</p>
      <div class="row customTools"><button class="primary" data-new ${labs.length >= max ? 'disabled' : ''}>Create Custom Lab</button><button data-export-all ${labs.length ? '' : 'disabled'}>Export Lab Pack</button><button data-import>Import Lab Pack</button><input type="file" accept=".json,application/json" data-import-file hidden></div>
      ${message ? `<p class="good" id="customMsg" role="status">${esc(message)}</p>` : ''}
      ${labs.length ? `<div class="seg drillFilter" role="group" aria-label="Filter custom labs by cloud">${clouds.map((c) => `<button data-filter="${c}" aria-pressed="${filter === c}">${c === 'all' ? 'All' : SHORT[c]}</button>`).join('')}</div>` : ''}
      <div id="customList">${shown.map((l) => `<div class="drillCard customCard ${l.done ? 'done' : ''}" data-custom="${esc(l.id)}"><span class="drillCloud">${esc(CLOUD_LABEL[l.cloud])}</span> <span class="dim">${esc(l.difficulty)}</span>${l.done ? ' <span class="good">✓ Completed</span>' : ''}<b>${esc(l.title)}</b><small class="mono">${esc(l.id)}</small>
        <div class="row"><button class="primary" data-open-lab="${esc(l.id)}">Open Lab</button><button data-edit="${esc(l.id)}">Edit</button><button data-export-one="${esc(l.id)}">Export</button><button class="danger" data-delete="${esc(l.id)}">Delete</button></div></div>`).join('') || '<p class="dim" id="customEmpty">No custom labs yet. Create one, or import a lab pack.</p>'}</div>`;
    el.querySelector('[data-back]').onclick = () => { open = null; message = ''; refreshLabs(); };
    el.querySelector('[data-new]').onclick = () => { editing = null; message = ''; open = 'edit'; renderForm(); el.scrollTop = 0; };
    for (const b of el.querySelectorAll('[data-filter]')) b.onclick = () => { filter = b.dataset.filter; renderList(); };
    for (const b of el.querySelectorAll('[data-open-lab]')) b.onclick = guard(() => start(b.dataset.openLab, false));
    for (const b of el.querySelectorAll('[data-edit]')) b.onclick = () => { editing = byId(b.dataset.edit); message = ''; open = 'edit'; renderForm(); el.scrollTop = 0; };
    for (const b of el.querySelectorAll('[data-export-one]')) b.onclick = guard(() => exportPack(b.dataset.exportOne));
    el.querySelector('[data-export-all]').onclick = guard(() => exportPack());
    for (const b of el.querySelectorAll('[data-delete]')) b.onclick = guard(async () => {
      const l = byId(b.dataset.delete);
      if (!(await confirmBox('Delete this custom lab?', `"${l.title}" and its completion are removed from this workspace. Its project folder stays until you reset.`, 'Delete'))) return;
      await api('/custom-labs/' + encodeURIComponent(l.id), { method: 'DELETE' });
      await load(); message = 'Deleted "' + l.title + '".'; renderList();
    });
    const file = el.querySelector('[data-import-file]');
    el.querySelector('[data-import]').onclick = () => file.click();
    file.onchange = guard(async () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 4_000_000) { message = ''; toast('A lab pack can be up to 4 MB.'); return; }
      let pack;
      try { pack = JSON.parse(await f.text()); } catch { toast('That file is not valid JSON.'); return; }
      try {
        const r = await api('/custom-labs/import', { method: 'POST', body: { pack } });
        await load();
        message = `Imported ${r.imported} custom lab${r.imported === 1 ? '' : 's'}.` + (r.renamed?.length ? ' Renamed to avoid duplicates: ' + r.renamed.map((x) => x.to).join(', ') + '.' : '');
      } catch (e) { message = ''; toast(e.message); }
      renderList();
    });
  }

  async function exportPack(id) {
    const r = await fetch('/api/custom-labs/export' + (id ? '?id=' + encodeURIComponent(id) : ''), { headers: { 'x-workspace': S.ws || 'main' } });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Export failed.'); }
    const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'cloud-simulator-lab-pack.json';
    download(name, await r.text());
    toast('Saved ' + name);
  }

  // ---------- create / edit form ----------
  const checkRow = (c = { type: 'contains' }) => `<div class="checkRow" data-check>
      <select data-c-type aria-label="Check type">${Object.entries(CHECK_NAMES).map(([k, v]) => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <input data-c-value placeholder="text to look for" aria-label="Text to look for" maxlength="200" value="${esc(c.value || '')}" ${c.type === 'contains' || c.type === 'not_contains' ? '' : 'hidden'}>
      <input data-c-rtype placeholder="resource type, e.g. aws_s3_bucket" aria-label="Resource type" maxlength="64" value="${esc(c.resourceType || '')}" ${c.type === 'hcl_resource' ? '' : 'hidden'}>
      <input data-c-name placeholder="resource name (optional)" aria-label="Resource name" maxlength="64" value="${esc(c.name || '')}" ${c.type === 'hcl_resource' ? '' : 'hidden'}>
      <input data-c-label placeholder="label shown to the learner (optional)" aria-label="Check label" maxlength="160" value="${esc(c.label && !/^(main\.tf )/.test(c.label) ? c.label : '')}">
      <button type="button" class="ghost danger" data-c-del aria-label="Remove check">×</button></div>`;

  function renderForm() {
    const l = editing || { cloud: S.info?.cloud || 'aws', difficulty: 'Foundations', hints: ['', '', ''], checks: [{ type: 'hcl_resource' }] };
    const field = (label, name, value, attrs = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value || '')}" ${attrs} autocomplete="off"></label>`;
    const area = (label, name, value, rows = 5) => `<label class="field"><span>${label}</span><textarea name="${name}" rows="${rows}" spellcheck="false" class="mono">${esc(value || '')}</textarea></label>`;
    el.innerHTML = `<button class="ghost" data-back>Custom Labs</button><h2 style="font-size:16px;margin:10px 0 4px">${editing ? 'Edit Custom Lab' : 'Create Custom Lab'}</h2>
      <form id="customForm" autocomplete="off">
        ${field('Title', 'title', l.title, 'maxlength="120" required')}
        ${editing ? `<p class="dim mono" style="margin:2px 0">ID: ${esc(editing.id)}</p>` : field('ID (optional, becomes custom-&lt;slug&gt;)', 'id', '', 'maxlength="60" placeholder="from the title"')}
        <div class="row"><label class="field"><span>Cloud</span><select name="cloud">${Object.entries(CLOUD_LABEL).map(([k, v]) => `<option value="${k}" ${l.cloud === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field"><span>Difficulty</span><select name="difficulty">${['Foundations', 'Intermediate', 'Senior'].map((d) => `<option ${l.difficulty === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>
        ${area('Scenario / goal', 'scenario', l.scenario, 4)}
        ${area('Starter Terraform (main.tf)', 'starterTf', l.starterTf, 6)}
        ${area('Solution Terraform (main.tf)', 'solutionTf', l.solutionTf, 6)}
        ${[1, 2, 3].map((n) => area('Hint ' + n + '/3', 'hint' + n, l.hints?.[n - 1], 2)).join('')}
        <h3 style="font-size:13px;margin:8px 0 4px">Verification checks <small class="dim">(literal text and resource checks only)</small></h3>
        <div id="checkRows">${(l.checks || []).map(checkRow).join('')}</div>
        <button type="button" data-add-check>Add check</button>
        <p class="warn" id="customFormError" role="alert"></p>
        <div class="row"><button class="primary" type="submit">${editing ? 'Save changes' : 'Save Custom Lab'}</button><button type="button" class="ghost" data-cancel>Cancel</button></div>
      </form>`;
    const back = () => { open = 'list'; editing = null; renderList(); };
    el.querySelector('[data-back]').onclick = back;
    el.querySelector('[data-cancel]').onclick = back;
    const rows = el.querySelector('#checkRows');
    const wire = () => {
      for (const row of rows.querySelectorAll('[data-check]')) {
        const sel = row.querySelector('[data-c-type]');
        sel.onchange = () => {
          const t = sel.value;
          row.querySelector('[data-c-value]').hidden = !(t === 'contains' || t === 'not_contains');
          row.querySelector('[data-c-rtype]').hidden = t !== 'hcl_resource';
          row.querySelector('[data-c-name]').hidden = t !== 'hcl_resource';
        };
        row.querySelector('[data-c-del]').onclick = () => row.remove();
      }
    };
    wire();
    el.querySelector('[data-add-check]').onclick = () => { if (rows.children.length >= 20) return toast('A lab can have up to 20 checks.'); rows.insertAdjacentHTML('beforeend', checkRow()); wire(); };
    el.querySelector('#customForm').onsubmit = guard(async (e) => {
      e.preventDefault();
      const f = e.target, v = (n) => f.elements[n]?.value ?? '';
      const checks = [...rows.querySelectorAll('[data-check]')].map((row) => {
        const type = row.querySelector('[data-c-type]').value, label = row.querySelector('[data-c-label]').value.trim();
        const c = { type };
        if (type === 'contains' || type === 'not_contains') c.value = row.querySelector('[data-c-value]').value;
        if (type === 'hcl_resource') { c.resourceType = row.querySelector('[data-c-rtype]').value.trim(); const n = row.querySelector('[data-c-name]').value.trim(); if (n) c.name = n; }
        if (label) c.label = label;
        return c;
      });
      const body = { title: v('title'), cloud: v('cloud'), difficulty: v('difficulty'), scenario: v('scenario'), starterTf: v('starterTf'), solutionTf: v('solutionTf'), hint1: v('hint1'), hint2: v('hint2'), hint3: v('hint3'), checks };
      if (!editing && v('id').trim()) body.id = v('id').trim();
      try {
        const saved = editing ? await api('/custom-labs/' + encodeURIComponent(editing.id), { method: 'PUT', body }) : await api('/custom-labs', { method: 'POST', body });
        if (editing) ctx.forgetAssist?.(editing.id);
        await load(); editing = null; open = 'list'; message = 'Saved "' + saved.title + '" (' + saved.id + ').'; renderList();
      } catch (err) { el.querySelector('#customFormError').textContent = err.message; }
    });
  }

  // ---------- run a custom lab ----------
  async function start(id, restart) {
    const l = byId(id); if (!l) return;
    if (!(await switchCloud(l.cloud))) return;
    const r = await api(`/custom-labs/${encodeURIComponent(id)}/load`, { method: 'POST', body: { restart } });
    S.lab = null;
    await setProject(r.project);
    await load();
    open = id; hintsShown = 0; side('labs'); render(); el.scrollTop = 0; setView('terraform'); buttonsUi();
  }

  function renderLab(l) {
    if (!l) { open = 'list'; return renderList(); }
    const res = results[l.id];
    el.innerHTML = `<button class="ghost" data-back>Custom Labs</button>
      <div class="ticket customTicket" id="customLabBanner" data-custom="${esc(l.id)}">
        <div class="ticketHead"><span class="drillCloud">${esc(CLOUD_LABEL[l.cloud])}</span><span class="dim">${esc(l.difficulty)}</span><span class="dim mono">${esc(l.id)}</span>${l.done ? '<span class="good">✓ Completed</span>' : ''}</div>
        <h2>${esc(l.title)}</h2>
        <p class="customScenario">${esc(l.scenario)}</p>
        <h3>Verification checks</h3><ul>${l.checks.map((c) => `<li>${esc(c.label)}</li>`).join('')}</ul>
        ${hintsShown ? `<h3>Hints</h3>${l.hints.slice(0, hintsShown).map((h, i) => `<div class="hintItem" data-hint="${i + 1}"><small>Hint ${i + 1}/3</small><pre>${esc(h || 'No hint written for this step.')}</pre></div>`).join('')}` : ''}
        <div class="row"><button data-hint-next ${hintsShown >= 3 ? 'disabled' : ''}>Hint (${hintsShown + 1}/3)</button><button data-diff>Diff vs. Solution</button></div>
        <div class="row"><button class="primary" data-verify>Verify</button><button class="ghost" data-restart>Restart lab</button><button class="ghost" data-edit>Edit</button></div>
        ${res ? `<div class="drillResults" id="customResults"><b class="${res.passed ? 'good' : 'bad'}">${res.passed ? 'Custom lab complete.' : 'Not complete yet.'}</b>${res.results.map((r) => `<div class="res ${r.ok ? 'good' : 'bad'}">${r.ok ? '✓' : '✗'} ${esc(r.title)}${r.detail ? ` <span class="dim">${esc(r.detail)}</span>` : ''}</div>`).join('')}</div>` : ''}
      </div>`;
    el.querySelector('[data-back]').onclick = () => { open = 'list'; renderList(); };
    el.querySelector('[data-hint-next]').onclick = () => { hintsShown = Math.min(3, hintsShown + 1); renderLab(l); const b = el.querySelector('[data-hint-next]'); if (hintsShown >= 3) { b.disabled = true; b.textContent = 'Hints (3/3)'; } };
    el.querySelector('[data-diff]').onclick = guard(() => ctx.openDiff());
    el.querySelector('[data-edit]').onclick = () => { editing = l; open = 'edit'; renderForm(); };
    el.querySelector('[data-verify]').onclick = guard(async () => {
      await ctx.saveFile();
      results[l.id] = await api(`/custom-labs/${encodeURIComponent(l.id)}/verify`, { method: 'POST', body: {} });
      await load(); renderLab(byId(l.id));
    });
    el.querySelector('[data-restart]').onclick = guard(async () => {
      if (!(await confirmBox('Restart this custom lab?', 'Your edits are replaced with the starter Terraform.', 'Restart'))) return;
      delete results[l.id];
      await start(l.id, true);
    });
  }

  return {
    load,
    decorateList,
    redraw() { if (open) render(); },
    projectOpened(p) {
      const l = labs.find((x) => x.id === p);
      if (l) { if (open !== l.id) hintsShown = 0; open = l.id; render(); }
      else if (open && open !== 'list' && open !== 'edit') open = null;
    },
    isOpen: () => !!open,
    close() { open = null; },
  };
}
