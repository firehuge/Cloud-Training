import { esc } from './canvas.js';

const CLOUD_SHORT = { aws: 'AWS', azure: 'Azure', gcp: 'GCP', oci: 'OCI' };
const STATE_NAME = { active: 'Active', paused: 'Paused', busy: 'Busy', restoring: 'Restoring', empty: 'Empty' };
const bytes = (n) => {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(v < 10 ? 1 : 0)) + ' ' + units[i];
};
const uptime = (s) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`; };
const ago = (w) => {
  if (w.idleMinutes === null || w.idleMinutes === undefined) return '<span class="dim">never</span>';
  const m = w.idleMinutes, text = m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
  const at = w.lastActivityAt ? new Date(w.lastActivityAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return `<span title="${esc(at)}">${esc(text)}</span>`;
};

/** The Admin window: server status, and pause, resume or delete workspaces. */
export function adminWindow(button, dlg) {
  let cfg = null, status = null, error = '', note = '', filter = 'all', search = '', confirmDelete = '', busyAction = '', loading = false;

  async function call(route, { method = 'GET', body } = {}) {
    const r = await fetch('/api/admin' + route, { method, credentials: 'same-origin', headers: { 'x-admin': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || `The server answered ${r.status}.`); e.status = r.status; throw e; }
    return data;
  }

  function disabledView() {
    return `<div class="notice" role="status" id="adminDisabled"><b>The admin dashboard is turned off.</b> Nobody can see server status or manage workspaces until an admin password is set.</div>
      <p>On the server, in the app folder (usually <code>/opt/cloud-simulator/app</code>), run:</p>
      <pre class="cmdline">sudo ./install.sh --keep-settings --admin-password &lt;password&gt;</pre>
      <p>Or add <code>ADMIN_PASSWORD=&lt;password&gt;</code> to the <code>.env</code> file and restart the server. If only <code>APP_PASSWORD</code> is set, that password opens the dashboard.</p>`;
  }
  function loginView() {
    const which = cfg?.passwordSource === 'app' ? 'Enter the app password (<code>APP_PASSWORD</code>) to open the dashboard.' : 'Enter the admin password to open the dashboard.';
    return `<form id="adminLogin"><p>${which}</p><label class="field"><span>Password</span><input type="password" name="password" id="adminPassword" autocomplete="current-password" required></label>
      <p class="warn" id="adminLoginError" role="alert">${esc(error)}</p><div class="actions"><button type="button" class="ghost" data-close>Close</button><button class="primary" id="adminSignIn">Sign in</button></div></form>`;
  }
  const kpi = (label, value, sub, id) => `<div class="kpi" id="${id}"><span class="kpiLabel">${esc(label)}</span><b class="kpiValue">${value}</b><span class="kpiSub dim">${sub}</span></div>`;

  function dashboard() {
    const s = status, sum = s.summary, c = s.concurrency, srv = s.server;
    const engines = Object.values(srv.engineStatus || {}).filter((e) => e.enabled);
    const engineText = engines.map((e) => `${esc(e.label)} ${e.up ? 'up' : 'down'}`).join(', ');
    const cards = `<div class="kpis" id="adminKpis">
      ${kpi('Workspaces', `${sum.active} active · ${sum.paused} paused`, `${sum.totalWorkspaces} total${sum.busy ? ` · ${sum.busy} busy` : ''}${sum.restoring ? ` · ${sum.restoring} restoring` : ''}${sum.empty ? ` · ${sum.empty} empty` : ''}`, 'kpiWorkspaces')}
      ${kpi('Terraform queue', `${c.running} running · ${c.queued} queued`, `max ${c.max} at the same time`, 'kpiQueue')}
      ${kpi('Disk usage', bytes(sum.totalDiskBytes), 'all workspace folders', 'kpiDisk')}
      ${kpi('Idle timeout', srv.idleTimeoutMinutes > 0 ? `${srv.idleTimeoutMinutes} min` : 'off', `clouds: ${esc(srv.clouds.map((x) => CLOUD_SHORT[x] || x).join(', '))}`, 'kpiIdle')}
    </div>
    <p class="dim adminMeta" id="adminMeta">Version ${esc(srv.version)} · up ${esc(uptime(srv.uptimeSec))} · memory ${bytes(srv.memory.rssBytes)} · engines: ${engineText || 'none'}</p>`;
    const counts = (st) => s.workspaces.filter((w) => w.state === st).length;
    const pills = [['all', 'All', s.workspaces.length], ['active', 'Active', counts('active')], ['paused', 'Paused', counts('paused')], ['busy', 'Busy', counts('busy') + counts('restoring')]]
      .map(([id, label, n]) => `<button type="button" class="pill" data-filter="${id}" aria-pressed="${filter === id}">${label} <span class="dim">${n}</span></button>`).join('');
    const q = search.trim().toLowerCase();
    const rows = s.workspaces.filter((w) => (filter === 'all' || w.state === filter || (filter === 'busy' && w.state === 'restoring')) && (!q || w.id.toLowerCase().includes(q)));
    const actions = (w) => {
      if (confirmDelete === w.id) return `<span class="confirmDel">Delete <b>${esc(w.id)}</b>? <button type="button" class="danger" data-confirm="${esc(w.id)}" ${busyAction ? 'disabled' : ''}>Confirm</button><button type="button" class="ghost" data-cancel="${esc(w.id)}">Cancel</button></span>`;
      const stop = busyAction || w.state === 'busy' || w.state === 'restoring';
      const pause = w.state === 'paused' ? '' : `<button type="button" data-pause="${esc(w.id)}" ${stop || w.state === 'empty' ? 'disabled' : ''} title="${w.state === 'empty' ? 'Nothing is deployed here' : 'Pause and free its simulated resources'}">Pause</button>`;
      const resume = w.state === 'paused' ? `<button type="button" data-resume="${esc(w.id)}" ${busyAction ? 'disabled' : ''}>Resume</button>` : '';
      return `${pause}${resume}<button type="button" class="danger" data-delete="${esc(w.id)}" ${stop ? 'disabled' : ''}>Delete</button>`;
    };
    const table = `<div class="adminTableWrap"><table class="adminTable" id="adminTable"><thead><tr><th>Workspace</th><th>State</th><th>PIN</th><th>Last active</th><th>Disk</th><th>Clouds</th><th>Labs</th><th>Actions</th></tr></thead><tbody>
      ${rows.map((w) => `<tr data-ws="${esc(w.id)}" data-state="${esc(w.state)}"><td class="mono">${esc(w.id)}</td><td><span class="state st-${esc(w.state)}">${esc(STATE_NAME[w.state] || w.state)}</span></td><td>${w.hasPin ? '<span class="pinBadge">PIN</span>' : '<span class="dim">none</span>'}</td><td>${ago(w)}</td><td>${bytes(w.diskBytes)}</td><td>${w.clouds.length ? w.clouds.map((x) => `<span class="cloudTag">${esc(CLOUD_SHORT[x] || x)}</span>`).join(' ') : '<span class="dim">none</span>'}</td><td>${w.completedLabs}</td><td class="rowActions">${actions(w)}</td></tr>`).join('')}
      ${rows.length ? '' : `<tr><td colspan="8" class="dim" id="adminNoRows">${s.workspaces.length ? 'No workspaces match.' : 'No workspaces yet.'}</td></tr>`}</tbody></table></div>`;
    return `${cards}<div class="adminTools"><div class="pills" role="group" aria-label="Filter by state">${pills}</div><input type="search" id="adminSearch" placeholder="Search workspaces" aria-label="Search workspaces" value="${esc(search)}" autocomplete="off"><span class="grow"></span><button type="button" id="adminExport" title="Download workspace status as CSV">Export CSV</button><button type="button" id="adminRefresh" ${loading ? 'disabled' : ''}>${loading ? 'Refreshing...' : 'Refresh'}</button><button type="button" class="ghost" id="adminSignOut">Sign out</button></div>
      ${note ? `<p class="warn" role="status" id="adminNote">${esc(note)}</p>` : ''}${table}<div class="actions"><button type="button" class="ghost" data-close>Close</button></div>`;
  }

  function draw(focus) {
    let body;
    if (!cfg) body = '<p class="dim">Loading...</p><div class="actions"><button type="button" class="ghost" data-close>Close</button></div>';
    else if (!cfg.enabled) body = disabledView() + '<div class="actions"><button type="button" class="ghost" data-close>Close</button></div>';
    else if (!cfg.authenticated || !status) body = loginView();
    else body = dashboard();
    dlg.innerHTML = `<div class="adminHead"><h2 id="adminTitle">Admin: server status</h2></div>${body}`;
    const on = (sel, fn) => { for (const b of dlg.querySelectorAll(sel)) b.onclick = fn(b); };
    on('[data-close]', () => () => dlg.close());
    const form = dlg.querySelector('#adminLogin');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const pw = form.password.value;
        error = '';
        try {
          const r = await call('/login', { method: 'POST', body: { password: pw } });
          if (!r.ok) { error = r.error || 'That password is not right.'; draw('#adminPassword'); return; }
          cfg = await call('/config'); await refresh();
        } catch (err) { error = err.message; draw('#adminPassword'); }
      };
      form.password.focus();
    }
    on('[data-filter]', (b) => () => { filter = b.dataset.filter; draw(); dlg.querySelector(`[data-filter="${filter}"]`)?.focus(); });
    const box = dlg.querySelector('#adminSearch');
    if (box) box.oninput = () => { search = box.value; const pos = box.selectionStart; draw(); const again = dlg.querySelector('#adminSearch'); again.focus(); again.setSelectionRange(pos, pos); };
    on('#adminRefresh', () => () => refresh());
    on('#adminExport', () => async () => {
      try {
        const r = await fetch('/api/admin/export.csv', { credentials: 'same-origin', headers: { 'x-admin': '1' } });
        if (!r.ok) { const data = await r.json().catch(() => ({})); throw Object.assign(new Error(data.error || `The server answered ${r.status}.`), { status: r.status }); }
        const url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
        a.href = url; a.download = 'cloud-simulator-workspaces.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
        note = 'Downloaded cloud-simulator-workspaces.csv.'; draw();
      } catch (e) {
        note = e.message;
        if (e.status === 401 || e.status === 403) { status = null; if (cfg) cfg.authenticated = false; }
        draw();
      }
    });
    on('#adminSignOut', () => async () => {
      try { await call('/logout', { method: 'POST' }); } catch { /* already signed out */ }
      status = null; note = ''; confirmDelete = '';
      cfg = await call('/config').catch(() => ({ ...cfg, authenticated: false }));
      draw();
    });
    on('[data-pause]', (b) => () => act(b.dataset.pause, 'pause'));
    on('[data-resume]', (b) => () => act(b.dataset.resume, 'resume'));
    on('[data-delete]', (b) => () => { confirmDelete = b.dataset.delete; draw(); dlg.querySelector('[data-confirm]')?.focus(); });
    on('[data-cancel]', () => () => { const id = confirmDelete; confirmDelete = ''; draw(); dlg.querySelector(`[data-delete="${id}"]`)?.focus(); });
    on('[data-confirm]', (b) => () => act(b.dataset.confirm, 'delete'));
    if (focus) dlg.querySelector(focus)?.focus();
  }

  async function refresh() {
    loading = true; if (status) draw();
    try { status = await call('/status'); }
    catch (e) { if (e.status === 401 || e.status === 403) { status = null; cfg = await call('/config').catch(() => cfg); } else note = e.message; }
    loading = false; draw();
  }
  async function act(id, what) {
    busyAction = what; note = ''; draw();
    try {
      const r = what === 'delete' ? await call('/workspaces/' + encodeURIComponent(id), { method: 'DELETE' }) : await call(`/workspaces/${encodeURIComponent(id)}/${what}`, { method: 'POST' });
      if (what === 'pause') note = r.paused === false ? (r.already ? `${id} is already paused.` : `Nothing is deployed in ${id}, so there was nothing to pause.`) : `Paused ${id}.`;
      if (what === 'resume') note = r.already ? `${id} is not paused.` : `Resumed ${id}.`;
      if (what === 'delete') note = `Deleted ${id}.`;
    } catch (e) {
      note = e.message;
      if (e.status === 401) { status = null; if (cfg) cfg.authenticated = false; }
    }
    confirmDelete = ''; busyAction = '';
    if (status) await refresh(); else draw();
  }

  dlg.addEventListener('close', () => { dlg.innerHTML = ''; confirmDelete = ''; note = ''; error = ''; });
  button.onclick = async () => {
    error = ''; note = ''; confirmDelete = ''; status = null; cfg = null; draw(); dlg.showModal();
    try { cfg = await call('/config'); } catch { cfg = { enabled: false, passwordSource: null, authenticated: false }; }
    if (cfg.enabled && cfg.authenticated) await refresh(); else draw();
  };
}
