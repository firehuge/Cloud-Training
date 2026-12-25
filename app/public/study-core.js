import { QUESTIONS, EXAMS } from './questions.js';
import { pickMock, scoreByDomain } from './exam-core.js';

// v3.1.0 study helpers, shared by the browser and the unit tests: scaled mock scores, domain
// breakdowns, per-domain mastery and the weak-domain drill picker.

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
export const DEFAULT_PASS = 700;
/** The scaled pass mark of an exam. Providers that do not publish one are treated as 700 of 1000. */
export const passMark = (exam) => (Number.isFinite(EXAMS[exam]?.pass) ? EXAMS[exam].pass : DEFAULT_PASS);

/** A practice scaled score from 100 to 1000: 100 for nothing right, 1000 for everything right. */
export function scaledScore(right, total) {
  const t = Number(total) || 0, r = Math.max(0, Math.min(t, Number(right) || 0));
  if (t <= 0) return 100;
  return Math.round(100 + (900 * r) / t);
}

/**
 * The score report of a finished mock exam. results: [{ id, ok }].
 * Domains with no question on this mock are listed with total 0 and missing: true.
 */
export function scoreReport(exam, results, seconds = 0) {
  const list = (Array.isArray(results) ? results : []).filter((r) => r && byId.has(r.id));
  const right = list.filter((r) => r.ok).length, total = list.length, scaled = scaledScore(right, total), pass = passMark(exam);
  const by = scoreByDomain(exam, list);
  const domains = (EXAMS[exam]?.domains || []).map((d) => {
    const x = by[d.id] || { right: 0, total: 0 };
    return { id: d.id, name: d.name, weight: d.weight, right: x.right, total: x.total, percent: x.total ? Math.round((100 * x.right) / x.total) : 0, missing: !x.total };
  });
  return { exam, right, total, percent: total ? Math.round((100 * right) / total) : 0, scaled, pass, passed: scaled >= pass, published: Number.isFinite(EXAMS[exam]?.pass), seconds: Math.max(0, Math.round(Number(seconds) || 0)), domains };
}

export const masteryLevel = (percent, tried) => (!tried ? 'Not tried' : percent >= 80 ? 'Strong' : percent >= 60 ? 'Needs Work' : 'Weak');

/**
 * Per-domain accuracy for one exam or, with exam 'all', for every exam.
 * Uses the recorded attempt counts (study.domains) when there are any, otherwise the latest answers.
 */
export function domainMastery(exam, answers = {}, study = {}) {
  const exams = exam === 'all' ? Object.keys(EXAMS) : EXAMS[exam] ? [exam] : [];
  const out = [];
  for (const e of exams) for (const d of EXAMS[e].domains) {
    const rec = study?.domains?.[e]?.[d.id];
    let right, tried;
    if (rec && rec.attempts > 0) { right = rec.right; tried = rec.attempts; }
    else { const qs = QUESTIONS.filter((q) => q.exam === e && q.domain === d.id && answers[q.id]); tried = qs.length; right = qs.filter((q) => answers[q.id].ok).length; }
    const percent = tried ? Math.round((100 * right) / tried) : 0;
    out.push({ exam: e, id: d.id, name: d.name, right, tried, percent, level: masteryLevel(percent, tried) });
  }
  return out;
}

/** Question IDs whose latest answer was wrong, most recently missed first. */
export function recentlyMissed(answers = {}, study = {}) {
  const wrong = (id) => byId.has(id) && answers[id] && !answers[id].ok;
  const stored = (Array.isArray(study?.missed) ? study.missed : []).filter(wrong);
  const rest = Object.keys(answers).filter(wrong).sort((a, b) => String(answers[b].at || '').localeCompare(String(answers[a].at || '')));
  return [...new Set([...stored, ...rest])];
}

function shuffle(list, random) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** A balanced diagnostic set across every exam: one question per domain in turn. */
function balancedAll(count, random) {
  const pools = Object.keys(EXAMS).flatMap((e) => EXAMS[e].domains.map((d) => shuffle(QUESTIONS.filter((q) => q.exam === e && q.domain === d.id), random)));
  const out = [];
  while (out.length < count && pools.some((p) => p.length)) for (const p of pools) if (p.length && out.length < count) out.push(p.shift());
  return out;
}

/**
 * Picks a weak-domain drill. exam is one exam key or 'all'.
 * Order: recently missed questions first, then questions from the lowest-accuracy domains
 * (untried questions before already-correct ones inside a domain). With no history at all the
 * drill is a balanced diagnostic set, and diagnostic is true.
 */
export function pickWeakDrill(exam, answers = {}, study = {}, count = 10, random = Math.random) {
  const exams = exam === 'all' ? Object.keys(EXAMS) : EXAMS[exam] ? [exam] : [];
  const pool = QUESTIONS.filter((q) => exams.includes(q.exam));
  count = Math.max(1, Math.min(count, pool.length));
  const missed = recentlyMissed(answers, study).filter((id) => pool.includes(byId.get(id)));
  const hasHistory = missed.length > 0 || pool.some((q) => answers[q.id]) || exams.some((e) => Object.values(study?.domains?.[e] || {}).some((x) => x?.attempts > 0));
  if (!hasHistory) {
    const qs = exam === 'all' ? balancedAll(count, random) : pickMock(exam, count, random);
    return { ids: qs.map((q) => q.id), diagnostic: true, missed: [] };
  }
  const ids = missed.slice(0, count);
  const domains = exams.flatMap((e) => domainMastery(e, answers, study)).map((d, i) => ({ ...d, i }));
  // Lowest accuracy first. A domain never tried sits between weak and strong, so known weak spots come first.
  const score = (d) => (d.tried ? d.right / d.tried : 0.5);
  domains.sort((a, b) => score(a) - score(b) || a.i - b.i);
  for (const d of domains) {
    if (ids.length >= count) break;
    const qs = pool.filter((q) => q.exam === d.exam && q.domain === d.id && !ids.includes(q.id));
    const rank = (q) => (!answers[q.id] ? 0 : answers[q.id].ok ? 2 : 1);
    qs.sort((a, b) => rank(a) - rank(b));
    for (const q of qs) { if (ids.length >= count) break; ids.push(q.id); }
  }
  return { ids, diagnostic: false, missed: missed.slice(0, count) };
}
