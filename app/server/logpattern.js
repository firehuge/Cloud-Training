// CloudWatch Logs filter patterns. The free engines ignore or only partly support them, so the app
// evaluates them itself (used by the log viewer and, through gateway.js, by "aws logs filter-log-events").
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/FilterAndPatternSyntax.html
export class PatternError extends Error {}

export function compilePattern(pattern) {
  const p = (pattern || '').trim();
  if (!p) return () => true;
  if (p.startsWith('{')) return json(p);
  if (p.startsWith('[')) return columns(p);
  return terms(p);
}
const wild = (v) => new RegExp('^' + v.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 's');
function regex(body) {
  if (/[()]/.test(body) || body.length > 200) throw new PatternError('Regular expressions between % signs cannot use parentheses.');
  try { return new RegExp(body); } catch { throw new PatternError(`%${body}% is not a valid regular expression.`); }
}

function terms(p) {
  const all = [], any = [], none = [];
  for (const m of p.matchAll(/([?-]?)(?:"((?:[^"\\]|\\.)*)"|%([^%]+)%|(\S+))/g)) {
    const text = m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[4];
    if (m[4] && /[^\w]/.test(m[4])) throw new PatternError(`Put quotes around ${m[4]}: terms with characters other than letters, numbers and underscores need them.`);
    const re = m[3] && regex(m[3]);
    (m[1] === '?' ? any : m[1] === '-' ? none : all).push(re ? (s) => re.test(s) : (s) => s.includes(text));
  }
  return (msg) => all.every((f) => f(msg)) && !none.some((f) => f(msg)) && (!any.length || all.length > 0 || any.some((f) => f(msg)));
}

const OPS = { '=': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b };
function comparison(op, raw) {
  const v = raw.trim(), re = /^%(.+)%$/.exec(v);
  if (re) { const r = regex(re[1]); return (x) => (op === '!=') !== r.test(String(x)); }
  const text = v.replace(/^"([\s\S]*)"$/, '$1'), quoted = text !== v;
  if (!quoted && v !== '' && !Number.isNaN(Number(v))) return (x) => x !== null && x !== '' && !Number.isNaN(Number(x)) && OPS[op](Number(x), Number(v));
  if (!['=', '!='].includes(op)) throw new PatternError(`${op} compares numbers only.`);
  const w = wild(text);
  return (x) => (op === '!=') !== w.test(String(x));
}
function split(text, sep) {
  const out = []; let depth = 0, q = false, cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') q = !q;
    if (!q && c === '(') depth++;
    if (!q && c === ')') depth--;
    if (!q && !depth && text.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; } else cur += c;
  }
  return [...out, cur];
}
function json(p) {
  if (!p.endsWith('}')) throw new PatternError('A JSON pattern has to end with }.');
  const pick = (o, path) => path.split(/[.[\]]+/).filter(Boolean).reduce((v, k) => (v == null ? undefined : v[k]), o);
  const build = (e) => {
    const s = e.trim();
    const or = split(s, '||'); if (or.length > 1) { const f = or.map(build); return (o) => f.some((x) => x(o)); }
    const and = split(s, '&&'); if (and.length > 1) { const f = and.map(build); return (o) => f.every((x) => x(o)); }
    if (s.startsWith('(') && s.endsWith(')')) return build(s.slice(1, -1));
    let m = /^\$\.?([\w.[\]-]+)\s+(IS NULL|IS TRUE|IS FALSE|NOT EXISTS)$/i.exec(s);
    if (m) { const k = m[2].toUpperCase(); return (o) => { const v = pick(o, m[1]); return k === 'IS NULL' ? v === null : k === 'NOT EXISTS' ? v === undefined : v === (k === 'IS TRUE'); }; }
    m = /^\$\.?([\w.[\]-]+)\s*(!=|>=|<=|=|>|<)\s*(.+)$/.exec(s);
    if (!m) throw new PatternError(`Cannot read "${s}". Use a form like { $.status >= 500 }.`);
    const f = comparison(m[2], m[3]);
    return (o) => { const v = pick(o, m[1]); return v !== undefined && f(v); };
  };
  const f = build(p.slice(1, -1));
  return (msg) => { let o; try { o = JSON.parse(msg); } catch { return false; } return !!o && typeof o === 'object' && f(o); };
}

/** Splits a line the way CloudWatch does: spaces separate, quotes and square brackets hold together. */
export const fields = (msg) => [...msg.matchAll(/"([^"]*)"|\[([^\]]*)\]|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
function columns(p) {
  if (!p.endsWith(']')) throw new PatternError('A column pattern has to end with ].');
  const cols = p.slice(1, -1).split(',').map((c) => c.trim());
  const dots = cols.indexOf('...');
  const rule = (c) => {
    const parts = split(c, '&&').flatMap((x) => [x.trim()]), name = /^[\w-]*/.exec(parts[0])[0];
    const tests = parts.map((x) => { const m = /^[\w-]*\s*(!=|>=|<=|=|>|<)\s*(.+)$/.exec(x); return m ? comparison(m[1], m[2]) : null; }).filter(Boolean);
    if (!name && !tests.length) throw new PatternError(`Cannot read column "${c}".`);
    return (v) => tests.every((t) => t(v));
  };
  const before = (dots < 0 ? cols : cols.slice(0, dots)).map(rule), after = dots < 0 ? [] : cols.slice(dots + 1).map(rule);
  return (msg) => {
    const f = fields(msg);
    if (dots < 0 ? f.length !== before.length : f.length < before.length + after.length) return false;
    return before.every((t, i) => t(f[i])) && after.every((t, i) => t(f[f.length - after.length + i]));
  };
}
