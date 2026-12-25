// Line-by-line diff (longest common subsequence) in plain JavaScript, shared by the browser and the tests.
// diffLines(a, b) returns rows: { type: 'same' | 'add' | 'del', text, a: line number in a or null, b: line number in b or null }.

const split = (text) => {
  const s = String(text ?? '').replace(/\r\n/g, '\n');
  if (s === '') return [];
  const lines = s.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/** Plain LCS over the lines that remain after the common start and end are trimmed. */
function lcsRows(a, b, aOff, bOff) {
  const n = a.length, m = b.length;
  // Very large inputs fall back to "everything removed, then everything added", so the page never freezes.
  if (n * m > 4_000_000) {
    return [...a.map((text, i) => ({ type: 'del', text, a: aOff + i + 1, b: null })), ...b.map((text, j) => ({ type: 'add', text, a: null, b: bOff + j + 1 }))];
  }
  const w = m + 1, dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const rows = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { rows.push({ type: 'same', text: a[i], a: aOff + i + 1, b: bOff + j + 1 }); i++; j++; }
    // Prefer showing removals before additions, the usual unified-diff order.
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { rows.push({ type: 'del', text: a[i], a: aOff + i + 1, b: null }); i++; }
    else { rows.push({ type: 'add', text: b[j], a: null, b: bOff + j + 1 }); j++; }
  }
  while (i < n) { rows.push({ type: 'del', text: a[i], a: aOff + i + 1, b: null }); i++; }
  while (j < m) { rows.push({ type: 'add', text: b[j], a: null, b: bOff + j + 1 }); j++; }
  return rows;
}

/** Diff from the learner's text (a) to the solution (b): '-' lines are in the editor only, '+' lines are in the solution only. */
export function diffLines(aText, bText) {
  const a = split(aText), b = split(bText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const head = a.slice(0, start).map((text, i) => ({ type: 'same', text, a: i + 1, b: i + 1 }));
  const mid = lcsRows(a.slice(start, endA), b.slice(start, endB), start, start);
  const tail = a.slice(endA).map((text, k) => ({ type: 'same', text, a: endA + k + 1, b: endB + k + 1 }));
  const rows = [...head, ...mid, ...tail];
  return { rows, added: rows.filter((r) => r.type === 'add').length, removed: rows.filter((r) => r.type === 'del').length, same: a.length === b.length && rows.every((r) => r.type === 'same') };
}

/** Keeps changed lines and up to `context` unchanged lines around them; long unchanged stretches become a gap marker. */
export function compactRows(rows, context = 3) {
  const keep = new Array(rows.length).fill(false);
  rows.forEach((r, i) => { if (r.type !== 'same') for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) keep[k] = true; });
  const out = [];
  let gap = 0;
  rows.forEach((r, i) => {
    if (keep[i]) { if (gap) { out.push({ type: 'gap', count: gap }); gap = 0; } out.push(r); } else gap++;
  });
  if (gap) out.push({ type: 'gap', count: gap });
  return out;
}
