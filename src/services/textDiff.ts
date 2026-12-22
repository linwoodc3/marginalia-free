/** Character diff used to turn a page's edits into minimal Word changes. Pure; no DOM. */
export interface DiffOp { type: 'equal' | 'insert' | 'delete'; text: string }

/** Largest middle section diffed cell by cell; beyond this the middle is one replacement. */
const MAX_CELLS = 2_000_000;

export function diffText(before: string, after: string): DiffOp[] {
  const a = Array.from(before);
  const b = Array.from(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const ops: DiffOp[] = [];
  const push = (type: DiffOp['type'], text: string) => {
    if (!text) return;
    const last = ops[ops.length - 1];
    if (last && last.type === type) last.text += text;
    else ops.push({ type, text });
  };
  push('equal', a.slice(0, start).join(''));
  const midA = a.slice(start, a.length - end);
  const midB = b.slice(start, b.length - end);
  if (midA.length * midB.length > MAX_CELLS || !midA.length || !midB.length) {
    push('delete', midA.join(''));
    push('insert', midB.join(''));
  } else {
    // Longest common subsequence table, then walk it forward.
    const n = midA.length;
    const m = midB.length;
    const table = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * (m + 1) + j] = midA[i] === midB[j]
          ? table[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(table[(i + 1) * (m + 1) + j], table[i * (m + 1) + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { push('equal', midA[i]); i++; j++; }
      else if (table[(i + 1) * (m + 1) + j] >= table[i * (m + 1) + j + 1]) { push('delete', midA[i]); i++; }
      else { push('insert', midB[j]); j++; }
    }
    push('delete', midA.slice(i).join(''));
    push('insert', midB.slice(j).join(''));
  }
  push('equal', a.slice(a.length - end).join(''));
  return cleanup(ops);
}

/** Merges neighbours and puts each change's deletion before its insertion. */
function cleanup(ops: DiffOp[]): DiffOp[] {
  const out = ops;
  // Normalise to delete-before-insert inside each change.
  const result: DiffOp[] = [];
  let pendingDel = '';
  let pendingIns = '';
  const flush = () => {
    if (pendingDel) result.push({ type: 'delete', text: pendingDel });
    if (pendingIns) result.push({ type: 'insert', text: pendingIns });
    pendingDel = '';
    pendingIns = '';
  };
  for (const op of out) {
    if (op.type === 'delete') pendingDel += op.text;
    else if (op.type === 'insert') pendingIns += op.text;
    else { flush(); result.push(op); }
  }
  flush();
  return result;
}

/** Diff as position-based edits on `before`: replace [start, end) with `text`. Offsets are string (UTF-16) indices. */
export function diffEdits(before: string, after: string): { start: number; end: number; text: string }[] {
  const edits: { start: number; end: number; text: string }[] = [];
  let pos = 0;
  let current: { start: number; end: number; text: string } | null = null;
  for (const op of diffText(before, after)) {
    const len = op.text.length;
    if (op.type === 'equal') { if (current) { edits.push(current); current = null; } pos += len; continue; }
    current ??= { start: pos, end: pos, text: '' };
    if (op.type === 'delete') { current.end += len; pos += len; }
    else current.text += op.text;
  }
  if (current) edits.push(current);
  return edits;
}
