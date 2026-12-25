import { esc } from './canvas.js';
import { CLOUDS } from './clouds.js';
import { EXAMS } from './questions.js';
import { downloadReport } from './report.js';

/** The progress tab: labs, exam readiness, and moving a workspace to another server. */
export function progressPage(el, { api, guard, openLab, openExam, workspace, imported, confirmBox, toast, openRosetta }) {
  const save = guard(async (type) => {
    const r = await fetch('/api/workspace/export?type=' + type, { headers: { 'x-workspace': workspace() } }); if (!r.ok) throw new Error('The export did not work.');
    const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'workspace.' + type, url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  function draw(d) {
    const mixed = d.labs.some((l) => l.cloud !== 'aws'), row = (l, i, all) => { const n = all.filter((x) => x.cloud === l.cloud).indexOf(l) + 1; return `${mixed && n === 1 ? `<tr><th colspan="3">${CLOUDS[l.cloud].name}</th></tr>` : ''}<tr><td class="${l.done ? 'good' : 'dim'}">${l.done ? 'Done' : l.best ? 'Started' : ''}</td><td><button class="link" data-lab="${l.id}">${n}. ${esc(l.title)}</button><div class="bar"><i style="width:${(100 * l.best) / l.total}%"></i></div></td><td class="mono dim">${l.best}/${l.total}</td></tr>`; };
    el.innerHTML = `<div class="row"><h2>Your progress</h2><span class="grow"></span><button type="button" id="rosettaOpenProgress" class="ghost">Rosetta Stone</button><button type="button" id="exportReportProgress" class="ghost">Export Progress Report</button></div><p class="dim">${d.completed} of ${d.labs.length} labs complete. An AWS lab counts on whichever simulator you got furthest.</p><div class="prog"><section><h3>Labs</h3><table class="labTable">${d.labs.map(row).join('')}</table></section>
    <section><h3>Exam readiness</h3>${Object.entries(EXAMS).map(([k, e]) => { const r = d.exam.readiness[k]; return `<div class="ready"><div class="qhead"><b>${e.name} ${e.code}</b><b>${r.percent}%</b></div><div class="bar"><i style="width:${r.percent}%"></i></div><p class="dim">${r.verdict}. ${r.tried} of ${r.total} questions tried.</p><button data-exam="${k}">Practice</button></div>`; }).join('')}
    <h3>Recent commands</h3>${d.recent.length ? `<ul class="recent">${d.recent.map((h) => `<li class="${h.code ? 'bad' : ''}"><code>${esc(h.command.length > 90 ? h.command.slice(0, 89) + '…' : h.command)}</code>${h.as ? ` <span class="dim">as ${esc(h.as.split(':')[1])}</span>` : ''}</li>`).join('')}</ul>` : '<p class="dim">Nothing yet. Commands you run in the console appear here.</p>'}
    <h3>Move or back up this workspace</h3><p class="dim">The JSON file holds your Terraform files, lab progress and exam answers, and can be imported on any server that runs this app. The ZIP also has every Terraform project as a normal folder. Cloud resources are not included: after an import, run terraform apply again. Things you made from the palette or with CLI commands have to be made again.</p><div class="row"><button class="primary" data-save="json">Export workspace (JSON)</button><button data-save="zip">Export with Terraform files (ZIP)</button><button data-import>Import a workspace</button><input type="file" id="importFile" accept=".json,application/json" hidden></div></section></div>`;
    for (const b of el.querySelectorAll('[data-lab]')) b.onclick = () => openLab(b.dataset.lab);
    const rp = el.querySelector('#rosettaOpenProgress'); if (rp) rp.onclick = () => openRosetta?.();
    const ep = el.querySelector('#exportReportProgress'); if (ep) ep.onclick = () => downloadReport(d, workspace() || 'workspace');
    for (const b of el.querySelectorAll('[data-exam]')) b.onclick = () => openExam(b.dataset.exam);
    for (const b of el.querySelectorAll('[data-save]')) b.onclick = () => save(b.dataset.save);
    const file = el.querySelector('#importFile'); el.querySelector('[data-import]').onclick = () => file.click();
    file.onchange = guard(async () => {
      const f = file.files[0]; file.value = ''; if (!f) return; let body; try { body = JSON.parse(await f.text()); } catch { throw new Error('That file is not JSON. Use the .json file from Export.'); }
      if (!(await confirmBox('Import into this workspace?', 'Files of the imported projects, your lab progress and your exam answers here are replaced.', 'Import'))) return;
      const r = await api('/workspace/import', { method: 'POST', body }); await imported(); toast(`Imported ${r.projects} projects with ${r.files} files, ${r.steps} finished lab steps and ${r.answers} exam answers.`);
    });
  }
  return { show: guard(async () => draw(await api('/progress'))) };
}
