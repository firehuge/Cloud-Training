import { QUESTIONS, EXAMS } from './questions.js';

// Shared by the browser and the server, so both always mark an answer the same way.
export const grade = (q, picks) => picks.length === q.correct.length && q.correct.every((i) => picks.includes(i));
export const questionsFor = (exam, domain = 'all') => QUESTIONS.filter((q) => q.exam === exam && (domain === 'all' || q.domain === domain));

export function scoreByDomain(exam, results) {
  const out = Object.fromEntries(EXAMS[exam].domains.map((d) => [d.id, { right: 0, total: 0 }]));
  for (const r of results) { const d = out[QUESTIONS.find((q) => q.id === r.id)?.domain]; if (d) { d.total++; if (r.ok) d.right++; } }
  return out;
}
/**
 * How ready someone looks for an exam: the share of questions whose latest answer was right, in each
 * domain, weighted like the real exam. Questions never tried count as not known yet.
 */
export function readiness(exam, answers) {
  let percent = 0; const domains = {};
  for (const d of EXAMS[exam].domains) {
    const qs = questionsFor(exam, d.id), tried = qs.filter((q) => answers[q.id]), right = tried.filter((q) => answers[q.id].ok).length;
    domains[d.id] = { right, tried: tried.length, total: qs.length, percent: qs.length ? Math.round((100 * right) / qs.length) : 0 };
    percent += d.weight * (qs.length ? right / qs.length : 0);
  }
  percent = Math.round(percent);
  const tried = Object.values(domains).reduce((n, d) => n + d.tried, 0), total = Object.values(domains).reduce((n, d) => n + d.total, 0);
  return { percent, tried, total, domains, verdict: !tried ? 'Not started' : percent >= 80 ? 'Looking ready' : percent >= 60 ? 'Getting close' : 'Keep practising' };
}
/** Picks a mock exam with the domain mix of the real one. */
export function pickMock(exam, count, random = Math.random) {
  const shuffle = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pools = EXAMS[exam].domains.map((d) => ({ left: shuffle(questionsFor(exam, d.id)), want: (count * d.weight) / 100 })), out = [];
  for (const p of pools) out.push(...p.left.splice(0, Math.floor(p.want)));
  for (const p of [...pools].sort((a, b) => (b.want % 1) - (a.want % 1))) if (out.length < count && p.left.length) out.push(p.left.shift());
  while (out.length < count) { const p = pools.find((x) => x.left.length); if (!p) break; out.push(p.left.shift()); }
  return shuffle(out);
}
export const mockSeconds = (exam, count) => Math.round((EXAMS[exam].minutes * 60 * count) / EXAMS[exam].questions);
