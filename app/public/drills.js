// v3.0.0: Break-fix incident drills, listed from the Labs panel.
import { esc } from './canvas.js';

const CLOUD_LABEL = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };

export function drillsUi(ctx) {
  const { S, api, toast, guard, confirmBox, switchCloud, setProject, setView, side, refreshLabs, buttonsUi } = ctx;
  const el = document.getElementById('labs');
  let drills = [], open = null, filter = 'all', results = {}, hintsShown = 0;

  const load = async () => { drills = await api('/drills'); };
  const doneCount = () => drills.filter((d) => d.done).length;

  /** Adds the Incident Drills entry at the top of the lab list. */
  function decorateList() {
    if (open || (S.lab && S.labs.some((x) => x.id === S.lab)) || el.querySelector('[data-drills-open]') || !drills.length) return;
    const b = document.createElement('button');
    b.className = 'drillsEntry'; b.dataset.drillsOpen = '1'; b.type = 'button';
    b.innerHTML = `<b>Incident Drills</b><small>Break-fix incidents on AWS, Azure, GCP and OCI · ${doneCount()}/${drills.length} fixed</small><div class="bar"><i style="width:${(100 * doneCount()) / drills.length}%"></i></div>`;
    b.onclick = guard(async () => { await load(); open = 'list'; render(); el.scrollTop = 0; });
    el.prepend(b);
  }

  function render() {
    if (open === 'list') return renderList();
    if (open) return renderDrill(drills.find((d) => d.id === open));
  }

  function renderList() {
    const clouds = ['all', 'aws', 'azure', 'gcp', 'oci'].filter((c) => c === 'all' || drills.some((d) => d.cloud === c));
    const shown = drills.filter((d) => filter === 'all' || d.cloud === filter);
    el.innerHTML = `<button class="ghost" data-back>All labs</button><h2 style="font-size:16px;margin:10px 0 4px">Incident Drills</h2><p class="dim" style="margin:0 0 8px">Something broke in production. Read the incident ticket, find the fault, fix the Terraform, apply it and press Verify Fix. ${doneCount()} of ${drills.length} fixed.</p>
      <div class="seg drillFilter" role="group" aria-label="Filter drills by cloud">${clouds.map((c) => `<button data-filter="${c}" aria-pressed="${filter === c}">${c === 'all' ? 'All' : c === 'gcp' ? 'GCP' : c === 'oci' ? 'OCI' : CLOUD_LABEL[c]}</button>`).join('')}</div>
      <div id="drillList">${shown.map((d) => `<button class="drillCard drill ${d.done ? 'done' : ''}" data-drill="${esc(d.id)}"><span class="sev ${d.severity === 'SEV-1' ? 'sev1' : 'sev2'}">${esc(d.severity)}</span> <span class="drillCloud">${esc(CLOUD_LABEL[d.cloud])}</span>${d.done ? ' <span class="good">✓ Fixed</span>' : ''}<b>${esc(d.title)}</b><small>${esc(d.summary)}</small></button>`).join('')}</div>`;
    el.querySelector('[data-back]').onclick = () => { open = null; refreshLabs(); };
    for (const b of el.querySelectorAll('[data-filter]')) b.onclick = () => { filter = b.dataset.filter; renderList(); };
    for (const b of el.querySelectorAll('[data-drill]')) b.onclick = guard(() => start(b.dataset.drill, false));
  }

  async function start(id, restart) {
    const d = drills.find((x) => x.id === id); if (!d) return;
    if (!(await switchCloud(d.cloud))) return;
    const r = await api(`/drills/${id}/load`, { method: 'POST', body: { restart } });
    S.lab = null;
    await setProject(r.project);
    await load();
    open = id; hintsShown = 0; side('labs'); render(); el.scrollTop = 0; setView('terraform'); buttonsUi();
  }

  function renderDrill(d) {
    if (!d) { open = 'list'; return renderList(); }
    const res = results[d.id];
    el.innerHTML = `<button class="ghost" data-back>All drills</button>
      <div class="ticket" id="incidentTicket" data-drill="${esc(d.id)}">
        <div class="ticketHead"><span class="sev ${d.severity === 'SEV-1' ? 'sev1' : 'sev2'}">${esc(d.severity)}</span><span class="drillCloud">${esc(CLOUD_LABEL[d.cloud])}</span><span class="dim">${esc(d.id.toUpperCase().replace('DRILL', ''))}</span>${d.done ? '<span class="good">✓ Fixed</span>' : ''}</div>
        <h2>${esc(d.title)}</h2>
        <p>${esc(d.summary)}</p>
        <h3>Symptoms</h3><ul>${d.symptoms.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        <h3>Diagnostic clues</h3>${d.clues.map((c) => `<button class="cmd plain" data-clue="${esc(c)}">${esc(c)}</button>`).join('')}
        ${hintsShown ? `<h3>Hints</h3>${d.hints.slice(0, hintsShown).map((h, i) => `<div class="hintItem" data-hint="${i + 1}"><small>Hint ${i + 1}/3</small><pre>${esc(h)}</pre></div>`).join('')}` : ''}
        <div class="row"><button data-hint-next ${hintsShown >= 3 ? 'disabled' : ''}>${hintsShown >= 3 ? 'Hints (3/3)' : `Hint (${hintsShown + 1}/3)`}</button><button data-diff>Diff vs. Fix</button></div>
        <div class="row"><button class="primary" data-verify>Verify Fix</button><button class="ghost" data-restart>Restart drill</button></div>
        ${res ? `<div class="drillResults" id="drillResults"><b class="${res.passed ? 'good' : 'bad'}">${res.passed ? 'Incident resolved.' : 'Not fixed yet.'}</b>${res.results.map((r) => `<div class="res ${r.ok === true ? 'good' : r.ok === false ? 'bad' : 'dim'}">${r.ok === true ? '✓' : r.ok === false ? '✗' : '–'} ${esc(r.title)} <span class="dim">(${r.kind === 'live' ? 'live state' : 'Terraform'}) ${esc(r.detail)}</span></div>`).join('')}</div>` : ''}
      </div>`;
    el.querySelector('[data-back]').onclick = () => { open = 'list'; renderList(); };
    for (const b of el.querySelectorAll('[data-clue]')) b.onclick = () => { const c = b.dataset.clue; if (/^(aws|az|gcloud|oci) /.test(c)) { document.getElementById('cmd').value = c; document.getElementById('cmd').focus(); } else toast(c); };
    el.querySelector('[data-hint-next]').onclick = () => { hintsShown = Math.min(3, hintsShown + 1); renderDrill(d); };
    el.querySelector('[data-diff]').onclick = guard(() => ctx.openDiff());
    el.querySelector('[data-verify]').onclick = guard(async () => {
      await ctx.saveFile();
      results[d.id] = await api(`/drills/${d.id}/verify`, { method: 'POST', body: {} });
      S.info = await api('/workspace');
      await load(); renderDrill(drills.find((x) => x.id === d.id));
    });
    el.querySelector('[data-restart]').onclick = guard(async () => {
      if (!(await confirmBox('Restart this drill?', 'Your edits are replaced with the broken Terraform. Resources you built stay until you destroy them.', 'Restart'))) return;
      delete results[d.id];
      await start(d.id, true);
    });
  }

  return {
    load,
    decorateList,
    redraw() { if (open) render(); },
    hintFor: (id) => drills.find((d) => d.id === id)?.hints || [],
    titleFor: (id) => drills.find((d) => d.id === id)?.title || id,
    /** Called when a project is opened from elsewhere, so the ticket follows the open drill. */
    projectOpened(p) {
      const d = drills.find((x) => x.project === p);
      if (d) { if (open !== d.id) hintsShown = 0; open = d.id; render(); } else if (open && open !== 'list') { open = null; }
    },
    isOpen: () => !!open,
    showList() { open = 'list'; render(); },
  };
}
