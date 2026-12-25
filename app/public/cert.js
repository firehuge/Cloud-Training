import { esc } from './canvas.js';
import { EXAMS, TOPICS, QUESTIONS } from './questions.js';
import { grade, questionsFor, readiness, pickMock, mockSeconds } from './exam-core.js';
import { AZURE_NOTES, EXAM_NOTES, GCP_NOTES, NOTES, OCI_NOTES } from './study.js';
import { labName } from './clouds.js';
import { ROWS, CERTS } from './crosscloud.js';

const store = localStorage, byId = new Map(QUESTIONS.map((q) => [q.id, q])), LETTER = 'ABCDEF';
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const CLOUDS = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const TRACKS = { ...CLOUDS, terraform: 'Terraform', finops: 'FinOps' };
const PUBLISHER = { aws: 'AWS', azure: 'Microsoft', gcp: 'Google', oci: 'Oracle', terraform: 'HashiCorp', finops: 'The FinOps Foundation' };

/** Cert Prep: practice questions, study notes and the cross-cloud translator. */
export function certPage(el, { api, guard, openLab, confirmBox }) {
  const V = { tab: store.cptCert || 'practice', exam: store.cptExam || 'clf', domain: 'all', topic: 'all', show: 'all', at: 0, picks: [], shown: null, answers: {}, mocks: [], mock: null, result: null, find: '', group: 'all' };
  if (!EXAMS[V.exam]) V.exam = 'clf';
  const track = () => EXAMS[V.exam].cloud, examsOf = (cloud) => Object.entries(EXAMS).filter(([, e]) => e.cloud === cloud), notesOf = () => EXAM_NOTES[V.exam] || ({ aws: NOTES, azure: AZURE_NOTES, gcp: GCP_NOTES, oci: OCI_NOTES })[track()];
  const setExam = (exam) => { V.exam = store.cptExam = exam; V.domain = V.topic = 'all'; V.result = null; restart(); };
  let timer = null;
  const pool = () => questionsFor(V.exam, V.domain).filter((q) => (V.topic === 'all' || q.topic === V.topic) && (V.show === 'all' || (V.show === 'new' ? !V.answers[q.id] : V.answers[q.id] && !V.answers[q.id].ok)));
  let list = [];
  const restart = () => { list = pool(); V.at = 0; V.picks = []; V.shown = null; };
  const take = (r) => { V.answers = r.answers; V.mocks = r.mocks; };
  const domainName = (exam, id) => EXAMS[exam].domains.find((d) => d.id === id)?.name;

  const labLink = (q) => (q.lab ? labButton(q.lab) : '');
  const labButton = (id) => `<button class="handson" data-lab="${id}">Practice this hands-on -&gt; ${labName(id)}</button>`;
  /** One question. marked: show which options are right and why. */
  function card(q, picks, marked, name = 'q') {
    const many = q.correct.length > 1;
    return `<fieldset class="question" data-q="${q.id}"><legend>${esc(q.text)}</legend>${many ? `<p class="dim">Choose ${q.correct.length}.</p>` : ''}${q.options.map(([text, why], i) => { const right = q.correct.includes(i), mine = picks.includes(i); return `<label class="opt ${marked ? (right ? 'right' : mine ? 'wrong' : '') : ''}"><input type="${many ? 'checkbox' : 'radio'}" name="${name}" value="${i}" ${mine ? 'checked' : ''} ${marked ? 'disabled' : ''}><span><b>${LETTER[i]}.</b> ${esc(text)}${marked ? `<em>${right ? 'Correct' : 'Wrong'}${mine ? ', your answer' : ''}. ${esc(why)}</em>` : ''}</span></label>`; }).join('')}</fieldset>`;
  }
  const chosen = () => [...el.querySelectorAll('.question input:checked')].map((i) => Number(i.value));

  function scorePanel() {
    const e = EXAMS[V.exam], r = readiness(V.exam, V.answers), last = V.mocks.filter((m) => m.exam === V.exam).slice(-3).reverse();
    return `<aside class="score"><h3>${e.code} readiness</h3><div class="big">${r.percent}%</div><p class="dim">${r.verdict}. ${r.tried} of ${r.total} questions tried.</p>${e.domains.map((d) => `<div class="dom"><span>${d.name}</span><span class="mono">${r.domains[d.id].right}/${r.domains[d.id].total}</span><div class="bar"><i style="width:${r.domains[d.id].percent}%"></i></div><small class="dim">${d.weight}% of the exam</small></div>`).join('')}<p class="dim">The share of questions you last answered correctly, weighted like the exam. ${PUBLISHER[e.cloud]} does not publish how it turns answers into a score. Aim for 80% or more here.</p>${last.length ? '<h3>Recent mock exams</h3>' + last.map((m) => `<div class="mockRow"><b class="${m.percent >= 80 ? 'good' : m.percent >= 60 ? 'warn' : 'bad'}">${m.percent}%</b><span>${m.right} of ${m.total} in ${clock(m.seconds)}</span></div>`).join('') : ''}${r.tried ? '<button class="ghost" data-clear>Clear my answers</button>' : ''}</aside>`;
  }
  function practice() {
    const e = EXAMS[V.exam], q = list[V.at], sel = (id, label, options, value) => `<label>${label} <select data-set="${id}">${options.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    return `<div class="filters">${sel('domain', 'Domain', [['all', 'All domains'], ...e.domains.map((d) => [d.id, d.name])], V.domain)}${sel('topic', 'Topic', [['all', 'All topics'], ...Object.entries(TOPICS).filter(([k]) => questionsFor(V.exam).some((x) => x.topic === k))], V.topic)}${sel('show', 'Show', [['all', 'All questions'], ['new', 'Not tried yet'], ['wrong', 'Last answered wrong']], V.show)}<span class="grow"></span><button class="primary" data-mock>Start timed mock exam</button></div>
    <div class="cols"><section>${!q ? '<p class="dim">No questions match these filters. Change one of them to see more.</p>' : `<div class="qhead"><span>Question ${V.at + 1} of ${list.length}</span><span class="dim">${esc(domainName(q.exam, q.domain))}, ${esc(TOPICS[q.topic])}</span></div>${card(q, V.shown ? V.shown.picks : V.picks, !!V.shown)}<p class="result ${V.shown ? (V.shown.ok ? 'good' : 'bad') : ''}" role="status">${V.shown ? (V.shown.ok ? 'Correct.' : 'Not this time. The explanations show why.') : ''}</p><div class="row">${V.shown ? '' : '<button class="primary" data-answer disabled>Check answer</button>'}<button data-move="-1" ${V.at ? '' : 'disabled'}>Previous</button><button data-move="1" class="${V.shown ? 'primary' : ''}" ${V.at < list.length - 1 ? '' : 'disabled'}>Next</button>${V.shown ? labLink(q) : ''}</div>`}</section>${scorePanel()}</div>`;
  }
  function mockView() {
    const m = V.mock, q = m.qs[m.at], n = m.qs.filter((x) => m.picks[x.id]?.length).length;
    return `<div class="qhead"><b>${EXAMS[m.exam].code} mock exam</b><span class="timer mono" id="examClock" role="timer">${clock(m.left)}</span></div><p class="dim">${m.qs.length} questions at the pace of the real exam. You see answers and explanations at the end.</p><div class="dots">${m.qs.map((x, i) => `<button data-go="${i}" class="${m.picks[x.id]?.length ? 'answered' : ''} ${m.flags.has(x.id) ? 'flag' : ''}" ${i === m.at ? 'aria-current="true"' : ''} aria-label="Question ${i + 1}${m.flags.has(x.id) ? ', marked for review' : ''}">${i + 1}</button>`).join('')}</div>${card(q, m.picks[q.id] || [], false)}<div class="row"><button data-go="${m.at - 1}" ${m.at ? '' : 'disabled'}>Previous</button><button data-go="${m.at + 1}" ${m.at < m.qs.length - 1 ? '' : 'disabled'}>Next</button><button data-flag class="ghost">${m.flags.has(q.id) ? 'Remove mark' : 'Mark for review'}</button><span class="grow"></span><span class="dim">${n} of ${m.qs.length} answered</span><button class="primary" data-finish>Finish exam</button></div>`;
  }
  function resultView() {
    const { result: r, results, picks, exam } = V.result;
    return `<h3 style="font-size:16px">${EXAMS[exam].code} mock exam: ${r.percent}%</h3><p>${r.right} of ${r.total} correct in ${clock(r.seconds)}. ${r.percent >= 80 ? 'That is a comfortable result.' : r.percent >= 70 ? 'Close. The real pass mark is about this level, so build up some margin.' : 'Study the domains with the lowest bars, then try again.'}</p><div class="domGrid">${EXAMS[exam].domains.map((d) => { const x = r.domains[d.id]; return `<div class="dom"><span>${d.name}</span><span class="mono">${x.right}/${x.total}</span><div class="bar"><i style="width:${x.total ? (100 * x.right) / x.total : 0}%"></i></div></div>`; }).join('')}</div><div class="row"><button class="primary" data-mock>Another mock exam</button><button data-leave>Back to practice</button></div>${results.map((x, i) => { const q = byId.get(x.id); return `<details class="review" ${x.ok ? '' : 'open'}><summary><b class="${x.ok ? 'good' : 'bad'}">${x.ok ? 'Correct' : 'Wrong'}</b> ${i + 1}. ${esc(q.text)}</summary>${card(q, picks[x.id] || [], true, 'r' + i)}${labLink(q)}</details>`; }).join('')}`;
  }
  const notes = () => `<div class="notes">${Object.entries(notesOf()).map(([k, n]) => `<section><h3>${TOPICS[k]}</h3><ul>${n.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul><table class="rules"><tr><th>When you read</th><th>Think of</th></tr>${n.pick.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table><div class="row"><button data-study="${k}">Practice questions</button>${n.labs.map(labButton).join('')}</div></section>`).join('')}</div>`;
  function sheet() {
    const words = V.find.toLowerCase().split(/\s+/).filter(Boolean), groups = [...new Set(ROWS.map((r) => r.group))];
    const rows = ROWS.filter((r) => (V.group === 'all' || r.group === V.group) && words.every((w) => JSON.stringify(r).toLowerCase().includes(w)));
    return `<div class="filters"><input id="sheetFind" type="search" placeholder="Search a service, a command or a Terraform resource" aria-label="Search the translator" value="${esc(V.find)}"><label>Area <select data-set="group"><option value="all">All areas</option>${groups.map((g) => `<option ${g === V.group ? 'selected' : ''}>${g}</option>`).join('')}</select></label><span class="dim" id="sheetCount">${rows.length} of ${ROWS.length}</span></div><div class="sheetWrap"><table class="sheet"><thead><tr><th>Job</th>${Object.entries(CLOUDS).map(([k, n]) => `<th>${n}<small>${CERTS[k]}</small></th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.job)}</b>${r.note ? `<p>${esc(r.note)}</p>` : ''}</td>${Object.keys(CLOUDS).map((k) => `<td><b>${esc(r[k][0])}</b>${r[k][1] ? `<code>${esc(r[k][1])}</code><code class="tf">${esc(r[k][2])}</code>` : ''}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="dim">Nothing matches. Try a shorter word.</td></tr>'}</tbody></table></div>`;
  }

  function stopClock() { clearInterval(timer); timer = null; }
  function startMock() {
    const qs = pickMock(V.exam, 20), left = mockSeconds(V.exam, qs.length);
    V.result = null; V.mock = { exam: V.exam, qs, at: 0, picks: {}, flags: new Set(), left, total: left, end: Date.now() + left * 1000 };
    stopClock(); timer = setInterval(() => { const m = V.mock; if (!m) return stopClock(); m.left = Math.max(0, Math.round((m.end - Date.now()) / 1000)); const c = document.getElementById('examClock'); if (c) { c.textContent = clock(m.left); c.classList.toggle('bad', m.left < 120); } if (!m.left) finish(); }, 500);
    draw();
  }
  const finish = guard(async () => {
    const m = V.mock; if (!m || m.sending) return; m.sending = true;
    try {
      const r = await api('/exam/mock', { method: 'POST', body: { exam: m.exam, ids: m.qs.map((q) => q.id), picks: m.picks, seconds: m.total - m.left } });
      stopClock(); take(r); V.result = { ...r, picks: m.picks, exam: m.exam }; V.mock = null; draw(); el.scrollTop = 0;
    } finally { m.sending = false; }
  });

  function draw() {
    const inMock = !!V.mock;
    el.innerHTML = `<div class="certHead"><h2>Cert Prep</h2><div class="seg" role="tablist">${[['practice', 'Practice'], ['notes', 'Study notes'], ['sheet', 'Cross-cloud translator']].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${V.tab === k}" ${inMock ? 'disabled' : ''}>${t}</button>`).join('')}</div>${V.tab !== 'sheet' ? `<div class="seg" aria-label="Cloud of the exams">${[['aws', 'AWS'], ['azure', 'Azure'], ['gcp', 'Google Cloud'], ['oci', 'Oracle Cloud'], ['terraform', 'Terraform'], ['finops', 'FinOps']].map(([k, t]) => `<button data-track="${k}" aria-pressed="${track() === k}" ${inMock ? 'disabled' : ''}>${t}</button>`).join('')}</div>` : ''}${V.tab === 'practice' || V.tab === 'notes' ? `<div class="seg" aria-label="Exam">${examsOf(track()).map(([k, e]) => `<button data-exam="${k}" aria-pressed="${V.exam === k}" ${inMock ? 'disabled' : ''}>${e.name} ${e.code}</button>`).join('')}</div>` : ''}</div>${V.tab === 'practice' ? (V.mock ? mockView() : V.result ? resultView() : practice()) : V.tab === 'notes' ? notes() : sheet()}`;
    wire();
  }
  const on = (sel, fn) => { for (const b of el.querySelectorAll(sel)) b.onclick = guard(() => fn(b)); };
  function wire() {
    on('[data-tab]', (b) => { V.tab = store.cptCert = b.dataset.tab; draw(); el.scrollTop = 0; });
    on('[data-exam]', (b) => { setExam(b.dataset.exam); draw(); });
    on('[data-track]', (b) => { if (b.dataset.track !== track()) setExam(examsOf(b.dataset.track)[0][0]); draw(); });
    on('[data-lab]', (b) => openLab(b.dataset.lab));
    on('[data-study]', (b) => { V.topic = b.dataset.study; V.domain = V.show = 'all'; V.tab = store.cptCert = 'practice'; if (!pool().length) V.exam = store.cptExam = examsOf(track()).map(([k]) => k).find((k) => k !== V.exam); restart(); draw(); el.scrollTop = 0; });
    on('[data-mock]', startMock);
    on('[data-leave]', () => { V.result = null; restart(); draw(); });
    on('[data-move]', (b) => { V.at += Number(b.dataset.move); V.picks = []; V.shown = null; draw(); });
    on('[data-go]', (b) => { V.mock.at = Number(b.dataset.go); draw(); });
    on('[data-flag]', () => { const m = V.mock, id = m.qs[m.at].id; if (!m.flags.delete(id)) m.flags.add(id); draw(); });
    on('[data-finish]', async () => { const m = V.mock, open = m.qs.filter((q) => !m.picks[q.id]?.length).length; if (open && !(await confirmBox('Finish now?', `${open} question${open === 1 ? ' has' : 's have'} no answer yet and will count as wrong.`, 'Finish'))) return; await finish(); });
    on('[data-clear]', async () => { if (!(await confirmBox('Clear your exam answers?', 'Your answers, mock exams and readiness for all exams are removed. Lab progress stays.', 'Clear'))) return; take(await api('/exam', { method: 'DELETE' })); restart(); draw(); });
    on('[data-answer]', async () => { const q = list[V.at], picks = chosen(); const r = await api('/exam/answer', { method: 'POST', body: { id: q.id, picks } }); take(r); V.shown = { picks, ok: grade(q, picks) }; draw(); });
    for (const i of el.querySelectorAll('.question input:not(:disabled)')) i.onchange = () => {
      const q = byId.get(i.closest('.question').dataset.q), picks = chosen();
      if (picks.length > q.correct.length) { i.checked = false; return; }
      if (V.mock) { V.mock.picks[q.id] = picks; el.querySelector('.dots [aria-current]').classList.toggle('answered', picks.length > 0); } else { V.picks = picks; el.querySelector('[data-answer]').disabled = picks.length !== q.correct.length; }
    };
    for (const s of el.querySelectorAll('[data-set]')) s.onchange = () => { V[s.dataset.set] = s.value; if (V.tab === 'practice') restart(); draw(); };
    const f = el.querySelector('#sheetFind'); if (f) f.oninput = () => { V.find = f.value; const at = f.selectionStart; draw(); const n = el.querySelector('#sheetFind'); n.focus(); n.setSelectionRange(at, at); };
  }
  return {
    /** The page switched clouds, so show that cloud's exams. A running mock exam is left alone. */
    setCloud: (cloud) => { if (!V.mock && track() !== cloud) setExam(examsOf(cloud)[0][0]); },
    show: guard(async () => { take(await api('/exam')); if (!V.mock && !V.shown) { const keep = list[V.at]?.id; list = pool(); V.at = Math.max(0, list.findIndex((q) => q.id === keep)); } draw(); }),
    reset: () => { stopClock(); V.mock = V.result = null; V.answers = {}; V.mocks = []; restart(); },
    openNotes: (exam) => { if (!EXAMS[exam]) return; V.exam = store.cptExam = exam; V.tab = store.cptCert = 'notes'; },
    openSheet: () => { V.tab = store.cptCert = 'sheet'; },
    openExam: (exam) => { V.exam = store.cptExam = exam; V.tab = store.cptCert = 'practice'; V.domain = V.topic = V.show = 'all'; V.result = V.mock ? V.result : null; if (!V.mock) restart(); },
  };
}
