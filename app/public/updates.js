import { esc } from './canvas.js';

const RAW = 'https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh';
const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };
const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** The Updates window. Nothing is checked or installed until someone presses a button here. */
export function updatesWindow(button, dlg, { api }) {
  // sure: the button that was pressed once and waits for a second press. picked: the clouds that are ticked.
  let S = null, note = '', working = '', watching = null, sure = '', picked = null;
  const running = () => ['queued', 'running'].includes(S?.progress?.state);
  const list = (ids) => S.clouds.all.filter((c) => ids.includes(c.id));
  const names = (ids) => list(ids).map((c) => c.name).join(', ');
  const wanted = () => list(picked).map((c) => c.id).join(',');
  const changed = () => !!S.clouds && wanted() !== S.clouds.installed.join(',');
  const have = (id) => S.clouds.installed.includes(id);

  /** AWS is always part of the app. The others can be ticked here, and are added or removed by the installer on the server. */
  function cloudsPart(offer) {
    if (!S.clouds) return '';
    const adds = picked.filter((id) => !have(id)), drops = S.clouds.installed.filter((id) => !picked.includes(id));
    const state = (id) => (id === 'aws' ? ['on', 'Installed, always included'] : have(id) ? (picked.includes(id) ? ['on', 'Installed'] : ['drop', 'Will be removed']) : (picked.includes(id) ? ['add', 'Will be added'] : ['', 'Not installed, can be added']));
    let html = `<fieldset class="cloudpick"><legend>Clouds on this server</legend>${S.clouds.all.map(({ id, name }) => { const [cls, text] = state(id); return `<label><input type="checkbox" data-cloud="${esc(id)}" ${picked.includes(id) ? 'checked' : ''} ${id === 'aws' || working ? 'disabled' : ''}><b>${esc(name)}</b><span class="${cls}">${text}</span></label>`; }).join('')}`;
    if (adds.length) html += `<p>The server downloads the tools for ${esc(names(adds))}: about 1 GB of disk space for each cloud. This can take 10 minutes or more.</p>`;
    if (drops.length) html += `<p>${esc(names(drops))} disappears from this page for everyone, and what was built there is gone. The files in each workspace stay.</p>`;
    if (changed() && !S.clouds.canChange) html += `<p>This server cannot change its clouds from this page. On the server, run this in the app folder (usually /opt/cloud-simulator/app):</p><pre class="cmdline">sudo ./install.sh --keep-settings --clouds ${esc(wanted())}</pre>`;
    else if (changed()) html += `<button type="button" data-clouds class="${offer ? '' : 'primary'}" ${working ? 'disabled' : ''}>${sure === 'clouds' ? `Yes, change to ${esc(names(picked))} now` : 'Apply cloud changes'}</button><p class="dim">${offer ? `This keeps version ${esc(S.current)}. Install update below applies the same changes together with the new version.` : `This keeps version ${esc(S.current)}. If it does not work, the server goes back to the clouds it has now.`}</p>`;
    return html + '</fieldset>';
  }

  function draw() {
    const last = S.last, p = S.progress, offer = last?.ok && last.available;
    let body = '';
    if (running()) {
      const what = p.version === S.current && p.clouds && S.clouds ? `Changing the clouds to <b>${esc(names(p.clouds.split(',')))}</b>` : `Installing version <b>${esc(p.version)}</b>${p.clouds && S.clouds ? ` with ${esc(names(p.clouds.split(',')))}` : ''}`;
      body = `<p>${what}. This takes a few minutes. Commands stop while the server restarts, and this page reloads when it is done.</p><progress max="100" value="${p.percent}" aria-label="Update progress"></progress><p role="status">${esc(p.message)}</p>`;
    } else {
      if (p?.state === 'failed') body += `<div class="notice bad" role="status"><b>${p.version === S.current && p.clouds ? 'The last change of clouds did not finish.' : 'The last update did not finish.'}</b> ${esc(p.message)}</div>`;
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
      body += cloudsPart(offer && !last.problem && S.canApply);
      if (note) body += `<p class="warn" role="alert">${esc(note)}</p>`;
      body += `<details><summary>No internet on this server?</summary><p>On a computer with internet, download <code>cloud-simulator-&lt;version&gt;.tar.gz</code>, <code>SHA256SUMS</code> and <code>SHA256SUMS.sig</code> from the release on GitHub. Unpack the release there and run <code>app/install.sh --bundle images.tar.gz</code> to collect the container images. Copy all four files to a folder on the server, then run:</p><pre class="cmdline">sudo cloud-simulator-update --from &lt;folder&gt; --images &lt;folder&gt;/images.tar.gz</pre></details>`;
    }
    const install = offer && !last.problem && S.canApply && !running();
    const withClouds = install && changed() && S.clouds.canChange;
    dlg.innerHTML = `<form method="dialog"><h2>Updates</h2><p>Installed version: <b id="installedVersion">${esc(S.current)}</b></p>${body}<div class="actions"><button class="ghost">Close</button>${running() ? '' : `<button type="button" data-check ${working ? 'disabled' : ''} class="${install || changed() ? '' : 'primary'}">${working === 'check' ? 'Checking...' : 'Check for updates'}</button>`}${install ? `<button type="button" data-install class="primary" ${working ? 'disabled' : ''}>${sure === 'install' ? `Yes, install ${esc(last.version)}${withClouds ? ` with ${esc(names(picked))}` : ''} now` : 'Install update'}</button>` : ''}</div>${sure ? '<p class="warn" role="status">Everyone using this server is interrupted for a few minutes. Running Terraform commands are stopped.</p>' : ''}</form>`;
    const on = (sel, fn) => { const b = dlg.querySelector(sel); if (b) b.onclick = fn; };
    on('[data-check]', () => act('check', () => api('/update/check', { method: 'POST' })));
    /** The first press asks, the second one does it. */
    const twice = (key, body) => on(`[data-${key}]`, () => { if (sure !== key) { sure = key; draw(); dlg.querySelector(`[data-${key}]`).focus(); return; } act(key, () => api('/update/apply', { method: 'POST', body })); });
    twice('install', { version: last?.version, ...(withClouds ? { clouds: wanted() } : {}) });
    twice('clouds', { version: S.current, clouds: S.clouds && wanted() });
    for (const box of dlg.querySelectorAll('[data-cloud]')) box.onchange = () => { const id = box.dataset.cloud; picked = box.checked ? [...picked, id] : picked.filter((c) => c !== id); sure = ''; note = ''; draw(); dlg.querySelector(`[data-cloud="${id}"]`).focus(); };
  }
  async function act(what, run) {
    working = what; note = ''; draw();
    try { S = await run(); } catch (e) { note = e.message; }
    working = ''; sure = ''; draw();
    if (running()) watch();
  }
  /** The server goes away while it is replaced, so a failed answer here only means: ask again. */
  function watch() {
    if (watching) return;
    const from = S.current, had = S.clouds?.installed.join(), target = S.progress.version, clouds = S.progress.clouds;
    watching = setInterval(async () => {
      let next; try { next = await api('/update/status'); } catch { return; }
      S = next;
      const now = next.clouds?.installed.join(), there = next.current === target && (!clouds || now === clouds);
      if (next.progress?.state === 'done' && there && (next.current !== from || now !== had)) { clearInterval(watching); return location.reload(); }
      if (!running()) { clearInterval(watching); watching = null; }
      if (dlg.open) draw();
    }, 2000);
  }
  dlg.addEventListener('close', () => { dlg.innerHTML = ''; });
  button.onclick = async () => {
    note = ''; sure = '';
    try { S = await api('/update/status'); } catch (e) { S = { current: '?', canApply: false, last: null, progress: null }; note = e.message; }
    picked = [...(S.clouds?.installed || ['aws'])];
    draw(); dlg.showModal();
    if (running()) watch();
  };
}
