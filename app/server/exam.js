import { QUESTIONS, EXAMS } from '../public/questions.js';
import { grade, readiness, scoreByDomain } from '../public/exam-core.js';
import { UserError, saveWorkspace } from './workspaces.js';

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
const picksOf = (v) => (Array.isArray(v) ? [...new Set(v.filter((n) => Number.isInteger(n) && n >= 0 && n < 6))] : []);

export const summary = (ws) => ({ answers: ws.exam.answers, mocks: ws.exam.mocks, readiness: Object.fromEntries(Object.keys(EXAMS).map((e) => [e, readiness(e, ws.exam.answers)])) });

function mark(ws, id, picks) {
  const q = byId.get(id); if (!q) throw new UserError('Unknown question.', 404);
  const ok = grade(q, picks), old = ws.exam.answers[id];
  ws.exam.answers[id] = { ok, at: new Date().toISOString(), tries: (old?.tries || 0) + 1 };
  return ok;
}
export function answer(ws, body) {
  const ok = mark(ws, String(body.id), picksOf(body.picks)); saveWorkspace(ws);
  return { ok, ...summary(ws) };
}
export function mock(ws, body) {
  const exam = EXAMS[body.exam] ? body.exam : null; if (!exam) throw new UserError('Unknown exam.');
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))] : [];
  if (!ids.length || ids.length > 65 || ids.some((id) => byId.get(id)?.exam !== exam)) throw new UserError('This mock exam is not valid. Start a new one.');
  // Nothing is saved until every question has been checked, so a bad request leaves no half-marked exam.
  const results = ids.map((id) => ({ id, ok: mark(ws, id, picksOf(body.picks?.[id])) })), right = results.filter((r) => r.ok).length;
  ws.exam.mocks.push({ at: new Date().toISOString(), exam, right, total: ids.length, percent: Math.round((100 * right) / ids.length), seconds: Math.max(0, Math.min(36_000, Math.round(Number(body.seconds) || 0))), domains: scoreByDomain(exam, results) });
  ws.exam.mocks = ws.exam.mocks.slice(-20); saveWorkspace(ws);
  return { result: ws.exam.mocks.at(-1), results, ...summary(ws) };
}
export function clear(ws) { ws.exam = { answers: {}, mocks: [] }; saveWorkspace(ws); return summary(ws); }

/** Keeps only what this version understands from an imported file. */
export function cleanExam(x) {
  const answers = {}, when = (v) => (Number.isNaN(Date.parse(v)) ? new Date().toISOString() : new Date(v).toISOString()), num = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  for (const [id, a] of Object.entries(x?.answers || {})) if (byId.has(id)) answers[id] = { ok: a?.ok === true, at: when(a?.at), tries: num(a?.tries, 9999) || 1 };
  const mocks = (Array.isArray(x?.mocks) ? x.mocks : []).filter((m) => Object.hasOwn(EXAMS, m?.exam)).slice(-20).map((m) => ({ at: when(m.at), exam: m.exam, right: num(m.right, 65), total: num(m.total, 65) || 1, percent: num(m.percent, 100), seconds: num(m.seconds, 36_000), domains: Object.fromEntries(EXAMS[m.exam].domains.map((d) => [d.id, { right: num(m.domains?.[d.id]?.right, 65), total: num(m.domains?.[d.id]?.total, 65) }])) }));
  return { answers, mocks };
}
