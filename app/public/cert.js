import { esc } from './canvas.js';
import { EXAMS, TOPICS, QUESTIONS } from './questions.js';
import { grade, questionsFor, readiness, pickMock, mockSeconds } from './exam-core.js';
import { AZURE_NOTES, EXAM_NOTES, GCP_NOTES, NOTES, OCI_NOTES } from './study.js';
import { labName } from './clouds.js';
import { ROWS, CERTS } from './crosscloud.js';
import { scoreReport, domainMastery, pickWeakDrill } from './study-core.js';
import { FLASHCARDS, CARD_TRACKS } from './flashcards.js';

const store = localStorage, byId = new Map(QUESTIONS.map((q) => [q.id, q])), LETTER = 'ABCDEF';
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const CLOUDS = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const TRACKS = { ...CLOUDS, terraform: 'Terraform', finops: 'FinOps' };
const PUBLISHER = { aws: 'AWS', azure: 'Microsoft', gcp: 'Google', oci: 'Oracle', terraform: 'HashiCorp', finops: 'The FinOps Foundation' };

/** Cert Prep: practice questions, study notes and the cross-cloud translator. */
export function certPage(el, { api, guard, openLab, confirmBox }) {
  const V = { tab: store.cptCert || 'practice', exam: store.cptExam || 'clf', domain: 'all', topic: 'all', show: 'all', at: 0, picks: [], shown: null, answers: {}, mocks: [], mock: null, result: null, find: '', group: 'all', study: { domains: {}, missed: [], cards: { mastered: [], review: [] } }, drill: null, review: 'all', fc: { track: 'all', deck: 'all', at: 0, flipped: false, order: null } };
  if (!EXAMS[V.exam]) V.exam = 'clf';
  const track = () => EXAMS[V.exam].cloud, examsOf = (cloud) => Object.entries(EXAMS).filter(([, e]) => e.cloud === cloud), notesOf = () => EXAM_NOTES[V.exam] || ({ aws: NOTES, azure: AZURE_NOTES, gcp: GCP_NOTES, oci: OCI_NOTES })[track()];
  const setExam = (exam) => { V.exam = store.cptExam = exam; V.domain = V.topic = 'all'; V.result = null; restart(); };
  let timer = null;
  const pool = () => questionsFor(V.exam, V.domain).filter((q) => (V.topic === 'all' || q.topic === V.topic) && (V.show === 'all' || (V.show === 'new' ? !V.answers[q.id] : V.answers[q.id] && !V.answers[q.id].ok)));
  let list = [];
  const restart = () => { list = pool(); V.at = 0; V.picks = []; V.shown = null; };
  const take = (r) => { V.answers = r.answers; V.mocks = r.mocks; if (r.study) V.study = { domains: {}, missed: [], cards: { mastered: [], review: [] }, ...r.study }; };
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
    return `<div class="filters">${sel('domain', 'Domain', [['all', 'All domains'], ...e.domains.map((d) => [d.id, d.name])], V.domain)}${sel('topic', 'Topic', [['all', 'All topics'], ...Object.entries(TOPICS).filter(([k]) => questionsFor(V.exam).some((x) => x.topic === k))], V.topic)}${sel('show', 'Show', [['all', 'All questions'], ['new', 'Not tried yet'], ['wrong', 'Last answered wrong']], V.show)}<span class="grow"></span><button data-drill="${V.exam}" title="Questions you missed, then your lowest-scoring domains">Weak-Domain Drill</button><button class="primary" data-mock>Start timed mock exam</button></div>
    ${masteryPanel(V.exam)}
    <div class="cols"><section>${!q ? '<p class="dim">No questions match these filters. Change one of them to see more.</p>' : `<div class="qhead"><span>Question ${V.at + 1} of ${list.length}</span><span class="dim">${esc(domainName(q.exam, q.domain))}, ${esc(TOPICS[q.topic])}</span></div>${card(q, V.shown ? V.shown.picks : V.picks, !!V.shown)}<p class="result ${V.shown ? (V.shown.ok ? 'good' : 'bad') : ''}" role="status">${V.shown ? (V.shown.ok ? 'Correct.' : 'Not this time. The explanations show why.') : ''}</p><div class="row">${V.shown ? '' : '<button class="primary" data-answer disabled>Check answer</button>'}<button data-move="-1" ${V.at ? '' : 'disabled'}>Previous</button><button data-move="1" class="${V.shown ? 'primary' : ''}" ${V.at < list.length - 1 ? '' : 'disabled'}>Next</button>${V.shown ? labLink(q) : ''}</div>`}</section>${scorePanel()}</div>`;
  }
  function mockView() {
    const m = V.mock, q = m.qs[m.at], n = m.qs.filter((x) => m.picks[x.id]?.length).length, flagged = m.qs.filter((x) => m.flags.has(x.id)).length;
    const shownIdx = m.qs.map((x, i) => i).filter((i) => !m.onlyFlagged || m.flags.has(m.qs[i].id));
    return `<div class="qhead mockHead"><b>${EXAMS[m.exam].code} mock exam</b><span class="timerBox"><span class="timer mono ${m.paused ? 'paused' : m.left < 300 ? 'warnTime' : ''}" id="examClock" role="timer" aria-label="Time left">${clock(m.left)}</span>${m.paused ? '<span class="pausedTag">Paused</span>' : m.left < 300 ? '<span class="warnTag">Under 5 minutes</span>' : ''}<button data-pause class="ghost">${m.paused ? 'Resume' : 'Pause'}</button></span></div><p class="dim">${m.qs.length} questions at the pace of the real exam. You see answers and explanations at the end.</p>
    <div class="navBar"><span class="dim">Question navigator</span><span class="legend"><i class="lg answered"></i>Answered <i class="lg"></i>Unanswered <i class="lg flag"></i>Flagged <i class="lg current"></i>Current</span><span class="grow"></span><button data-onlyflagged class="ghost" aria-pressed="${m.onlyFlagged}">Review Flagged Only${flagged ? ` (${flagged})` : ''}</button></div>
    <div class="dots" role="group" aria-label="Question navigator grid">${shownIdx.map((i) => { const x = m.qs[i]; return `<button data-go="${i}" class="${m.picks[x.id]?.length ? 'answered' : 'unanswered'} ${m.flags.has(x.id) ? 'flag' : ''}" ${i === m.at ? 'aria-current="true"' : ''} aria-label="Question ${i + 1}${m.picks[x.id]?.length ? ', answered' : ', unanswered'}${m.flags.has(x.id) ? ', flagged for review' : ''}">${i + 1}${m.flags.has(x.id) ? '<sup aria-hidden="true">&#9873;</sup>' : ''}</button>`; }).join('') || '<span class="dim">No questions are flagged for review.</span>'}</div>
    ${m.paused ? '<div class="pausedBox" role="status"><b>Exam paused.</b> The timer is stopped and the question is hidden. <button data-pause class="primary">Resume</button></div>' : `${card(q, m.picks[q.id] || [], false)}<div class="row"><button data-go="${m.at - 1}" ${m.at ? '' : 'disabled'}>Previous</button><button data-go="${m.at + 1}" ${m.at < m.qs.length - 1 ? '' : 'disabled'}>Next</button><button data-flag class="ghost ${m.flags.has(q.id) ? 'flagged' : ''}" aria-pressed="${m.flags.has(q.id)}">${m.flags.has(q.id) ? 'Flagged for Review (remove)' : 'Flag for Review'}</button><span class="grow"></span><span class="dim">${n} of ${m.qs.length} answered</span><button class="primary" data-finish>Finish exam</button></div>`}`;
  }
  function resultView() {
    const { result: r, results, picks, exam } = V.result, flags = new Set(V.result.flags || []), rep = scoreReport(exam, results, r.seconds);
    const missed = results.filter((x) => !x.ok).length, flaggedN = results.filter((x) => flags.has(x.id)).length;
    const keep = (x) => V.review === 'all' || (V.review === 'missed' && !x.ok) || (V.review === 'flagged' && flags.has(x.id)) || (V.review === 'both' && (!x.ok || flags.has(x.id)));
    const shown = results.map((x, i) => [x, i]).filter(([x]) => keep(x));
    return `<h3 style="font-size:16px">${EXAMS[exam].code} mock exam: ${r.percent}%</h3>
    <section class="scoreReport" aria-label="Scaled score report"><div class="scaledBox"><span class="dim">Scaled score</span><div class="big mono" id="scaledScore">${rep.scaled}</div><span class="dim">of 1000</span><span class="badge ${rep.passed ? 'pass' : 'fail'}" id="passBadge">${rep.passed ? 'Pass' : 'Not yet passing'}</span></div>
      <div class="scaledMeta"><p>Pass mark: <b>${rep.pass}</b>${rep.published ? '' : ' <span class="dim">(this provider does not publish a pass mark, so 700 is used)</span>'}. ${r.right} of ${r.total} correct.</p><p>Time taken: <b class="mono" id="timeTaken">${clock(r.seconds)}</b>${V.result.timedOut ? ' <span class="warn">(time ran out, submitted automatically)</span>' : ''}</p><p class="dim">Practice estimate: 100 + 900 x share correct. Real exams use their own scoring.</p></div></section>
    <h4 class="sub">Domain-by-Domain Breakdown</h4><div class="domGrid">${rep.domains.map((d) => `<div class="dom ${d.missing ? 'missing' : ''}" data-domain="${d.id}"><span>${esc(d.name)}</span><span class="mono">${d.missing ? 'not on this mock' : `${d.percent}% (${d.right}/${d.total})`}</span><div class="bar"><i style="width:${d.percent}%"></i></div></div>`).join('')}</div>
    <div class="row"><button class="primary" data-mock>Another mock exam</button><button data-drill="${exam}">Weak-Domain Drill</button><button data-leave>Back to practice</button></div>
    <div class="row reviewFilter" role="group" aria-label="Review filter"><b>Review:</b>${[['all', `All (${results.length})`], ['both', `Review Missed &amp; Flagged (${results.filter((x) => !x.ok || flags.has(x.id)).length})`], ['missed', `Missed (${missed})`], ['flagged', `Flagged (${flaggedN})`]].map(([k, t]) => `<button data-review="${k}" aria-pressed="${V.review === k}">${t}</button>`).join('')}</div>
    ${shown.map(([x, i]) => { const q = byId.get(x.id); return `<details class="review" ${x.ok ? '' : 'open'}><summary><b class="${x.ok ? 'good' : 'bad'}">${x.ok ? 'Correct' : 'Wrong'}</b> ${i + 1}. ${esc(q.text)}${flags.has(x.id) ? ' <span class="flagTag">Flagged</span>' : ''}${picks[x.id]?.length ? '' : ' <span class="dim">(no answer)</span>'}</summary>${card(q, picks[x.id] || [], true, 'r' + i)}${labLink(q)}</details>`; }).join('') || '<p class="dim">Nothing matches this filter.</p>'}`;
  }
  function masteryPanel(exam) {
    const rows = domainMastery(exam, V.answers, V.study);
    return `<section class="mastery" aria-label="Domain Mastery"><div class="masteryHead"><b>Domain Mastery${exam === 'all' ? ' (all exams)' : ''}</b><span class="dim">Strong 80%+, Needs Work 60-79%, Weak under 60%</span><span class="grow"></span><button data-drill="all" class="ghost">Drill Weakest Domains (all exams)</button></div><div class="masteryGrid">${rows.map((d) => `<div class="mItem" data-mdomain="${d.exam}:${d.id}"><span>${exam === 'all' ? `<small class="dim">${esc(EXAMS[d.exam].code)}</small> ` : ''}${esc(d.name)}</span><span class="lvl ${d.level.replace(/\s/g, '').toLowerCase()}">${d.level}${d.tried ? ` ${d.percent}%` : ''}</span></div>`).join('')}</div></section>`;
  }
  function drillView() {
    const d = V.drill, q = byId.get(d.ids[d.at]);
    return `<div class="qhead"><b>Weak-Domain Drill: ${d.exam === 'all' ? 'all exams' : EXAMS[d.exam].code}</b><span>Question ${d.at + 1} of ${d.ids.length}</span></div>
    ${d.diagnostic ? '<p class="diagNote" role="status"><b>Diagnostic set.</b> No answer history yet for this selection, so this drill is a balanced mix across domains. Answer these to build your Domain Mastery.</p>' : `<p class="dim">${d.missed.length ? `Starts with ${d.missed.length} question${d.missed.length === 1 ? '' : 's'} you recently missed, then` : 'Picks'} questions from your lowest-scoring domains.</p>`}
    ${masteryPanel(d.exam)}
    <div class="qhead"><span class="dim">${esc(EXAMS[q.exam].code)}, ${esc(domainName(q.exam, q.domain))}</span><span class="dim">Drill score: ${d.right} of ${d.done}</span></div>
    <div data-drill-q="${q.id}">${card(q, d.shown ? d.shown.picks : V.picks, !!d.shown)}</div><p class="result ${d.shown ? (d.shown.ok ? 'good' : 'bad') : ''}" role="status">${d.shown ? (d.shown.ok ? 'Correct.' : 'Not this time. The explanations show why.') : ''}</p>
    <div class="row">${d.shown ? '' : '<button class="primary" data-danswer disabled>Check answer</button>'}${d.shown ? (d.at < d.ids.length - 1 ? '<button class="primary" data-dnext>Next</button>' : '<button class="primary" data-dend>Finish drill</button>') : ''}${d.shown ? labLink(q) : ''}<span class="grow"></span><button data-leave class="ghost">Leave drill</button></div>`;
  }
  function flashView() {
    const f = V.fc, cards = deckCards(), c = cards[f.at], mastered = new Set(V.study.cards.mastered), review = new Set(V.study.cards.review);
    const inTrack = FLASHCARDS.filter((x) => f.track === 'all' || x.track === f.track);
    const seg = (attr, items, value) => `<div class="seg" aria-label="${attr === 'ftrack' ? 'Flashcard track' : 'Deck filter'}">${items.map(([k, t]) => `<button data-${attr}="${k}" aria-pressed="${value === k}">${t}</button>`).join('')}</div>`;
    const state = c ? (mastered.has(c.id) ? 'Mastered' : review.has(c.id) ? 'Needs review' : 'New') : '';
    return `<div class="filters fcFilters">${seg('ftrack', [['all', 'All'], ...Object.entries(CARD_TRACKS)], f.track)}${seg('fdeck', [['all', 'All Cards'], ['review', 'Needs Review'], ['mastered', 'Mastered']], f.deck)}<span class="grow"></span><span class="dim" id="fcCounts">${inTrack.filter((x) => mastered.has(x.id)).length} mastered, ${inTrack.filter((x) => review.has(x.id)).length} to review, of ${inTrack.length}</span><button data-shuffle>Shuffle</button><button data-resetdeck class="ghost">Reset Deck</button></div>
    ${!c ? '<p class="dim">No cards in this deck. Choose another filter.</p>' : `<div class="fcTop"><span id="fcPos">Card ${f.at + 1} of ${cards.length}</span><span class="dim">${esc(CARD_TRACKS[c.track])}</span><span class="fcState ${state === 'Mastered' ? 'good' : state === 'Needs review' ? 'warn' : 'dim'}" id="fcState" data-card="${c.id}">${state}</span></div>
    <div class="fcScene"><div class="fcCard ${f.flipped ? 'flipped' : ''}" id="fcCard" data-flip role="button" tabindex="0" aria-pressed="${f.flipped}" aria-label="Flashcard. Press to flip."><div class="fcFace fcFront"><small>Question</small><span class="fcText">${esc(c.front)}</span><small class="dim">Click or press Space to flip</small></div><div class="fcFace fcBack" aria-hidden="${!f.flipped}"><small>Answer</small><span class="fcText">${esc(c.back)}</span><code class="fcTip">${esc(c.tip)}</code></div></div></div>
    <div class="row fcRow"><button data-fcmove="-1" ${cards.length > 1 ? '' : 'disabled'}>Previous</button><button data-know class="goodBtn">Know It (K)</button><button data-again class="warnBtn">Review Again (R)</button><button data-fcmove="1" ${cards.length > 1 ? '' : 'disabled'}>Next</button></div>
    <p class="dim keys">Keys: Space flips, Left/Right arrows move, K marks Know It, R marks Review Again.</p>`}`};
  function deckCards() {
    const f = V.fc, mastered = new Set(V.study.cards.mastered), review = new Set(V.study.cards.review);
    let list = FLASHCARDS.filter((x) => f.track === 'all' || x.track === f.track);
    if (f.deck === 'review') list = list.filter((x) => review.has(x.id));
    if (f.deck === 'mastered') list = list.filter((x) => mastered.has(x.id));
    if (f.order) { const pos = new Map(f.order.map((id, i) => [id, i])); list = [...list].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)); }
    return list;
  }
  const clampCard = () => { const n = deckCards().length; V.fc.at = n ? Math.min(Math.max(0, V.fc.at), n - 1) : 0; V.fc.flipped = false; };

  const notes = () => `<div class="notes">${Object.entries(notesOf()).map(([k, n]) => `<section><h3>${TOPICS[k]}</h3><ul>${n.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul><table class="rules"><tr><th>When you read</th><th>Think of</th></tr>${n.pick.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table><div class="row"><button data-study="${k}">Practice questions</button>${n.labs.map(labButton).join('')}</div></section>`).join('')}</div>`;
  function sheet() {
    const words = V.find.toLowerCase().split(/\s+/).filter(Boolean), groups = [...new Set(ROWS.map((r) => r.group))];
    const rows = ROWS.filter((r) => (V.group === 'all' || r.group === V.group) && words.every((w) => JSON.stringify(r).toLowerCase().includes(w)));
    return `<div class="filters"><input id="sheetFind" type="search" placeholder="Search a service, a command or a Terraform resource" aria-label="Search the translator" value="${esc(V.find)}"><label>Area <select data-set="group"><option value="all">All areas</option>${groups.map((g) => `<option ${g === V.group ? 'selected' : ''}>${g}</option>`).join('')}</select></label><span class="dim" id="sheetCount">${rows.length} of ${ROWS.length}</span></div><div class="sheetWrap"><table class="sheet"><thead><tr><th>Job</th>${Object.entries(CLOUDS).map(([k, n]) => `<th>${n}<small>${CERTS[k]}</small></th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.job)}</b>${r.note ? `<p>${esc(r.note)}</p>` : ''}</td>${Object.keys(CLOUDS).map((k) => `<td><b>${esc(r[k][0])}</b>${r[k][1] ? `<code>${esc(r[k][1])}</code><code class="tf">${esc(r[k][2])}</code>` : ''}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="dim">Nothing matches. Try a shorter word.</td></tr>'}</tbody></table></div>`;
  }

  function stopClock() { clearInterval(timer); timer = null; }
  function startMock() {
    const qs = pickMock(V.exam, 20), left = mockSeconds(V.exam, qs.length);
    V.result = null; V.drill = null; V.review = 'all'; V.mock = { exam: V.exam, qs, at: 0, picks: {}, flags: new Set(), left, total: left, end: Date.now() + left * 1000, paused: false, onlyFlagged: false };
    stopClock(); timer = setInterval(() => { const m = V.mock; if (!m) return stopClock(); if (m.paused) return; m.left = Math.max(0, Math.round((m.end - Date.now()) / 1000)); const c = document.getElementById('examClock'); if (c) { c.textContent = clock(m.left); c.classList.toggle('warnTime', m.left < 300); c.classList.toggle('bad', m.left < 60); } if (!m.left) { m.timedOut = true; finish(); } }, 500);
    draw();
  }
  function togglePause() {
    const m = V.mock; if (!m) return;
    if (m.paused) { m.end = Date.now() + m.left * 1000; m.paused = false; } else { m.left = Math.max(0, Math.round((m.end - Date.now()) / 1000)); m.paused = true; }
    draw();
  }
  const finish = guard(async () => {
    const m = V.mock; if (!m || m.sending) return; m.sending = true;
    try {
      if (!m.paused) m.left = Math.max(0, Math.round((m.end - Date.now()) / 1000));
      const r = await api('/exam/mock', { method: 'POST', body: { exam: m.exam, ids: m.qs.map((q) => q.id), picks: m.picks, seconds: m.total - m.left } });
      stopClock(); take(r); V.result = { ...r, picks: m.picks, exam: m.exam, flags: [...m.flags], timedOut: !!m.timedOut }; V.mock = null; V.review = 'all'; draw(); el.scrollTop = 0;
    } finally { m.sending = false; }
  });
  const startDrill = guard(async (exam) => {
    take(await api('/exam'));
    const pick = pickWeakDrill(exam, V.answers, V.study, 10);
    V.result = null; V.picks = []; V.drill = { exam, ...pick, at: 0, shown: null, right: 0, done: 0 };
    V.tab = 'practice'; draw(); el.scrollTop = 0;
  });
  const markCard = guard(async (state) => {
    const cards = deckCards(), c = cards[V.fc.at]; if (!c) return;
    take(await api('/exam/cards', { method: 'POST', body: { id: c.id, state } }));
    const n = deckCards().length;
    if (V.fc.deck === 'all') V.fc.at = n ? (V.fc.at + 1) % n : 0; else V.fc.at = n ? Math.min(V.fc.at, n - 1) : 0;
    V.fc.flipped = false; draw();
  });

  function draw() {
    const inMock = !!V.mock;
    el.innerHTML = `<div class="certHead"><h2>Cert Prep</h2><div class="seg" role="tablist">${[['practice', 'Practice'], ['notes', 'Study notes'], ['flashcards', 'Flashcards'], ['sheet', 'Cross-cloud translator']].map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${V.tab === k}" ${inMock ? 'disabled' : ''}>${t}</button>`).join('')}</div>${V.tab !== 'sheet' && V.tab !== 'flashcards' ? `<div class="seg" aria-label="Cloud of the exams">${[['aws', 'AWS'], ['azure', 'Azure'], ['gcp', 'Google Cloud'], ['oci', 'Oracle Cloud'], ['terraform', 'Terraform'], ['finops', 'FinOps']].map(([k, t]) => `<button data-track="${k}" aria-pressed="${track() === k}" ${inMock ? 'disabled' : ''}>${t}</button>`).join('')}</div>` : ''}${V.tab === 'practice' || V.tab === 'notes' ? `<div class="seg" aria-label="Exam">${examsOf(track()).map(([k, e]) => `<button data-exam="${k}" aria-pressed="${V.exam === k}" ${inMock ? 'disabled' : ''}>${e.name} ${e.code}</button>`).join('')}</div>` : ''}</div>${V.tab === 'practice' ? (V.mock ? mockView() : V.drill ? drillView() : V.result ? resultView() : practice()) : V.tab === 'notes' ? notes() : V.tab === 'flashcards' ? flashView() : sheet()}`;
    wire();
  }
  const on = (sel, fn) => { for (const b of el.querySelectorAll(sel)) b.onclick = guard(() => fn(b)); };
  function wire() {
    on('[data-tab]', (b) => { V.tab = store.cptCert = b.dataset.tab; V.drill = null; draw(); el.scrollTop = 0; });
    on('[data-drill]', (b) => startDrill(b.dataset.drill));
    on('[data-pause]', togglePause);
    on('[data-onlyflagged]', () => { V.mock.onlyFlagged = !V.mock.onlyFlagged; draw(); });
    on('[data-review]', (b) => { V.review = b.dataset.review; draw(); });
    on('[data-danswer]', async () => { const d = V.drill, q = byId.get(d.ids[d.at]), picks = chosen(); const r = await api('/exam/answer', { method: 'POST', body: { id: q.id, picks } }); take(r); d.shown = { picks, ok: grade(q, picks) }; d.done++; if (d.shown.ok) d.right++; draw(); });
    on('[data-dnext]', () => { V.drill.at++; V.drill.shown = null; V.picks = []; draw(); });
    on('[data-dend]', () => { V.drill = null; restart(); draw(); });
    on('[data-ftrack]', (b) => { V.fc.track = b.dataset.ftrack; V.fc.at = 0; clampCard(); draw(); });
    on('[data-fdeck]', (b) => { V.fc.deck = b.dataset.fdeck; V.fc.at = 0; clampCard(); draw(); });
    on('[data-flip]', () => { V.fc.flipped = !V.fc.flipped; draw(); el.querySelector('#fcCard')?.focus({ preventScroll: true }); });
    on('[data-fcmove]', (b) => moveCard(Number(b.dataset.fcmove)));
    on('[data-know]', () => markCard('mastered'));
    on('[data-again]', () => markCard('review'));
    on('[data-shuffle]', () => { const ids = deckCards().map((c) => c.id); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } V.fc.order = ids; V.fc.at = 0; V.fc.flipped = false; draw(); });
    on('[data-resetdeck]', async () => { const ids = FLASHCARDS.filter((x) => V.fc.track === 'all' || x.track === V.fc.track).map((x) => x.id); if (!(await confirmBox('Reset this deck?', 'Mastered and Review Again marks are cleared for ' + (V.fc.track === 'all' ? 'every track.' : CARD_TRACKS[V.fc.track] + '.'), 'Reset'))) return; take(await api('/exam/cards/reset', { method: 'POST', body: { ids } })); clampCard(); draw(); });

    on('[data-exam]', (b) => { setExam(b.dataset.exam); draw(); });
    on('[data-track]', (b) => { if (b.dataset.track !== track()) setExam(examsOf(b.dataset.track)[0][0]); draw(); });
    on('[data-lab]', (b) => openLab(b.dataset.lab));
    on('[data-study]', (b) => { V.topic = b.dataset.study; V.domain = V.show = 'all'; V.tab = store.cptCert = 'practice'; if (!pool().length) V.exam = store.cptExam = examsOf(track()).map(([k]) => k).find((k) => k !== V.exam); restart(); draw(); el.scrollTop = 0; });
    on('[data-mock]', startMock);
    on('[data-leave]', () => { V.result = null; V.drill = null; restart(); draw(); });
    on('[data-move]', (b) => { V.at += Number(b.dataset.move); V.picks = []; V.shown = null; draw(); });
    on('[data-go]', (b) => { V.mock.at = Number(b.dataset.go); draw(); });
    on('[data-flag]', () => { const m = V.mock, id = m.qs[m.at].id; if (!m.flags.delete(id)) m.flags.add(id); draw(); });
    on('[data-finish]', async () => { const m = V.mock, open = m.qs.filter((q) => !m.picks[q.id]?.length).length; if (open && !(await confirmBox('Finish now?', `${open} question${open === 1 ? ' has' : 's have'} no answer yet and will count as wrong.`, 'Finish'))) return; await finish(); });
    on('[data-clear]', async () => { if (!(await confirmBox('Clear your exam answers?', 'Your answers, mock exams and readiness for all exams are removed. Lab progress stays.', 'Clear'))) return; take(await api('/exam', { method: 'DELETE' })); restart(); draw(); });
    on('[data-answer]', async () => { const q = list[V.at], picks = chosen(); const r = await api('/exam/answer', { method: 'POST', body: { id: q.id, picks } }); take(r); V.shown = { picks, ok: grade(q, picks) }; draw(); });
    for (const i of el.querySelectorAll('.question input:not(:disabled)')) i.onchange = () => {
      const q = byId.get(i.closest('.question').dataset.q), picks = chosen();
      if (picks.length > q.correct.length) { i.checked = false; return; }
      if (V.mock) { V.mock.picks[q.id] = picks; const dot = el.querySelector('.dots [aria-current]'); if (dot) { dot.classList.toggle('answered', picks.length > 0); dot.classList.toggle('unanswered', !picks.length); } } else { V.picks = picks; const b = el.querySelector('[data-answer], [data-danswer]'); if (b) b.disabled = picks.length !== q.correct.length; }
    };
    for (const s of el.querySelectorAll('[data-set]')) s.onchange = () => { V[s.dataset.set] = s.value; if (V.tab === 'practice') restart(); draw(); };
    const f = el.querySelector('#sheetFind'); if (f) f.oninput = () => { V.find = f.value; const at = f.selectionStart; draw(); const n = el.querySelector('#sheetFind'); n.focus(); n.setSelectionRange(at, at); };
  }
  function moveCard(step) { const n = deckCards().length; if (!n) return; V.fc.at = (V.fc.at + step + n) % n; V.fc.flipped = false; draw(); }
  function keyHandler(e) {
    if (V.tab !== 'flashcards' || !el.offsetParent || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target; if (t && (t.matches?.('input, select, textarea') || t.isContentEditable)) return;
    const k = e.key;
    if (k === ' ' || k === 'Spacebar') { if (t?.tagName === 'BUTTON') return; e.preventDefault(); V.fc.flipped = !V.fc.flipped; draw(); el.querySelector('#fcCard')?.focus({ preventScroll: true }); }
    else if (k === 'Enter' && t?.id === 'fcCard') { e.preventDefault(); V.fc.flipped = !V.fc.flipped; draw(); el.querySelector('#fcCard')?.focus({ preventScroll: true }); }
    else if (k === 'ArrowRight') { e.preventDefault(); moveCard(1); }
    else if (k === 'ArrowLeft') { e.preventDefault(); moveCard(-1); }
    else if (k === 'k' || k === 'K') { e.preventDefault(); markCard('mastered'); }
    else if (k === 'r' || k === 'R') { e.preventDefault(); markCard('review'); }
  }
  document.addEventListener('keydown', keyHandler);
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
