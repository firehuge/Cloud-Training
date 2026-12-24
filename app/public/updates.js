import { esc } from './canvas.js';

const RAW = 'https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh';
const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** The Updates window. Nothing is checked or installed until someone presses a button here. */
export function updatesWindow(button, dlg, { api }) {
  let S = null, note = '', working = '', watching = null, sure = false;
  const running = () => ['queued', 'running'].includes(S?.progress?.state);

  function draw() {
    const last = S.last, p = S.progress, offer = last?.ok && last.available;
    let body = '';
    if (running()) {
      body = `<p>Installing version <b>${esc(p.version)}</b>. This takes a few minutes. Commands stop while the server restarts, and this page reloads when it is done.</p><progress max="100" value="${p.percent}" aria-label="Update progress"></progress><p role="status">${esc(p.message)}</p>`;
    } else {
      if (p?.state === 'failed') body += `<div class="notice bad" role="status"><b>The last update did not finish.</b> ${esc(p.message)}</div>`;
      if (last && !last.ok) body += `<div class="notice" role="status">${esc(last.message)}</div>`;
      else if (offer) {
        body += `<h3>Version ${esc(last.version)} is available</h3>${last.publishedAt ? `<p class="dim">Released ${esc(when(last.publishedAt))}. <a href="${esc(last.page)}" target="_blank" rel="noopener noreferrer">Open on GitHub</a></p>` : ''}
          ${last.notes ? `<pre class="relnotes" tabindex="0" aria-label="Release notes">${esc(last.notes)}</pre>` : ''}
          <details><summary>Files (${last.assets.length})</summary><ul>${last.assets.map((a) => `<li><code>${esc(a.name)}</code> <span class="dim">${size(a.size)}</span></li>`).join('')}</ul></details>`;
        if (last.problem) body += `<div class="notice bad" role="status">${esc(last.problem)}</div>`;
        else if (S.canApply) body += '<p>The server checks the signature, saves a copy of this version, then installs. If the new version does not start, the old one is put back. Settings and saved work stay.</p>';
        else body += `<p>This server cannot install updates from this page. On the server, run:</p><pre class="cmdline">curl -fsSL ${RAW} | sudo bash</pre><p class="dim">That updates /opt/cloud-simulator and keeps your settings. If you installed somewhere else, add: <code>-s -- --dir &lt;folder&gt;</code></p>`;
      } else if (last) body += '<div class="notice good" role="status">You have the newest version.</div>';
      if (last) body += `<p class="dim">Checked ${esc(when(last.at))}</p>`;
      if (note) body += `<p class="warn" role="alert">${esc(note)}</p>`;
      body += `<details><summary>No internet on this server?</summary><p>On a computer with internet, download <code>cloud-simulator-&lt;version&gt;.tar.gz</code>, <code>SHA256SUMS</code> and <code>SHA256SUMS.sig</code> from the release on GitHub. Unpack the release there and run <code>app/install.sh --bundle images.tar.gz</code> to collect the container images. Copy all four files to a folder on the server, then run:</p><pre class="cmdline">sudo cloud-simulator-update --from &lt;folder&gt; --images &lt;folder&gt;/images.tar.gz</pre></details>`;
    }
    const install = offer && !last.problem && S.canApply && !running();
    dlg.innerHTML = `<form method="dialog"><h2>Updates</h2><p>Installed version: <b id="installedVersion">${esc(S.current)}</b></p>${body}<div class="actions"><button class="ghost">Close</button>${running() ? '' : `<button type="button" data-check ${working ? 'disabled' : ''} class="${install ? '' : 'primary'}">${working === 'check' ? 'Checking...' : 'Check for updates'}</button>`}${install ? `<button type="button" data-install class="primary" ${working ? 'disabled' : ''}>${sure ? `Yes, install ${esc(last.version)} now` : 'Install update'}</button>` : ''}</div>${sure && install ? '<p class="warn" role="status">Everyone using this server is interrupted for a few minutes. Running Terraform commands are stopped.</p>' : ''}</form>`;
    const on = (sel, fn) => { const b = dlg.querySelector(sel); if (b) b.onclick = fn; };
    on('[data-check]', () => act('check', () => api('/update/check', { method: 'POST' })));
    on('[data-install]', () => { if (!sure) { sure = true; draw(); dlg.querySelector('[data-install]').focus(); return; } act('install', () => api('/update/apply', { method: 'POST', body: { version: last.version } })); });
  }
  async function act(what, run) {
    working = what; note = ''; draw();
    try { S = await run(); } catch (e) { note = e.message; }
    working = ''; sure = false; draw();
    if (running()) watch();
  }
  /** The server goes away while it is replaced, so a failed answer here only means: ask again. */
  function watch() {
    if (watching) return;
    const from = S.current, target = S.progress.version;
    watching = setInterval(async () => {
      let next; try { next = await api('/update/status'); } catch { return; }
      S = next;
      if (next.progress?.state === 'done' && next.current === target && next.current !== from) { clearInterval(watching); return location.reload(); }
      if (!running()) { clearInterval(watching); watching = null; }
      if (dlg.open) draw();
    }, 2000);
  }
  dlg.addEventListener('close', () => { dlg.innerHTML = ''; });
  button.onclick = async () => {
    note = ''; sure = false;
    try { S = await api('/update/status'); } catch (e) { S = { current: '?', canApply: false, last: null, progress: null }; note = e.message; }
    draw(); dlg.showModal();
    if (running()) watch();
  };
}
