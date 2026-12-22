/**
 * Sequence alignment and three-way merge for shared files. Pure; no fs.
 * Lines (text files) and paragraphs (Word) both go through `alignSequences`,
 * so the two merges agree on what "changed" means.
 */

/** A region where `a[aStart, aEnd)` was replaced by `b[bStart, bEnd)`. */
export interface Hunk { aStart: number; aEnd: number; bStart: number; bEnd: number }

/** Largest middle section aligned item by item; beyond this it is one replacement. */
const MAX_CELLS = 4_000_000;

/** Differing regions between two sequences, in order (longest common subsequence). */
export function alignSequences(a: readonly string[], b: readonly string[]): Hunk[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const n = a.length - start - end;
  const m = b.length - start - end;
  if (!n && !m) return [];
  if (!n || !m || n * m > MAX_CELLS) return [{ aStart: start, aEnd: start + n, bStart: start, bEnd: start + m }];
  const table = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * (m + 1) + j] = a[start + i] === b[start + j]
        ? table[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(table[(i + 1) * (m + 1) + j], table[i * (m + 1) + j + 1]);
    }
  }
  const hunks: Hunk[] = [];
  let open: Hunk | null = null;
  let i = 0;
  let j = 0;
  const close = () => { if (open) { hunks.push(open); open = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) { close(); i++; j++; continue; }
    open ??= { aStart: start + i, aEnd: start + i, bStart: start + j, bEnd: start + j };
    if (j >= m || (i < n && table[(i + 1) * (m + 1) + j] >= table[i * (m + 1) + j + 1])) { i++; open.aEnd = start + i; }
    else { j++; open.bEnd = start + j; }
  }
  close();
  return hunks;
}

/**
 * Where each item of `a` went in `b`: its index when kept or edited in
 * place, or null when removed. Inside a hunk, items pair up in order
 * (the common case is one edited paragraph or line).
 */
export function mapSequence(a: readonly string[], b: readonly string[]): { map: (number | null)[]; hunks: Hunk[] } {
  const hunks = alignSequences(a, b);
  const map = new Array<number | null>(a.length).fill(null);
  let ai = 0;
  let bi = 0;
  for (const h of hunks) {
    while (ai < h.aStart) map[ai++] = bi++;
    const paired = Math.min(h.aEnd - h.aStart, h.bEnd - h.bStart);
    for (let k = 0; k < paired; k++) map[h.aStart + k] = h.bStart + k;
    ai = h.aEnd;
    bi = h.bEnd;
  }
  while (ai < a.length) map[ai++] = bi++;
  return { map, hunks };
}

export type MergeChunk =
  | { kind: 'same'; lines: string[] }
  | { kind: 'merged'; lines: string[]; from: 'mine' | 'theirs' | 'both' }
  | { kind: 'conflict'; mine: string[]; theirs: string[]; base: string[] };

interface Side { hunk: Hunk; side: 'mine' | 'theirs' }

/** Three-way merge of sequences. Without a base, every difference is a conflict for the person to decide. */
export function merge3(base: readonly string[] | null, mine: readonly string[], theirs: readonly string[]): MergeChunk[] {
  if (!base) {
    const out: MergeChunk[] = [];
    let at = 0;
    for (const h of alignSequences(mine, theirs)) {
      if (h.aStart > at) out.push({ kind: 'same', lines: mine.slice(at, h.aStart) });
      out.push({ kind: 'conflict', mine: mine.slice(h.aStart, h.aEnd), theirs: theirs.slice(h.bStart, h.bEnd), base: [] });
      at = h.aEnd;
    }
    if (at < mine.length) out.push({ kind: 'same', lines: mine.slice(at) });
    return out;
  }
  const changes: Side[] = [
    ...alignSequences(base, mine).map((hunk) => ({ hunk, side: 'mine' as const })),
    ...alignSequences(base, theirs).map((hunk) => ({ hunk, side: 'theirs' as const })),
  ].sort((x, y) => x.hunk.aStart - y.hunk.aStart || x.hunk.aEnd - y.hunk.aEnd);
  // Group changes whose base ranges overlap, or that insert at the same point.
  const groups: Side[][] = [];
  for (const change of changes) {
    const group = groups[groups.length - 1];
    const lo = group ? Math.min(...group.map((c) => c.hunk.aStart)) : 0;
    const hi = group ? Math.max(...group.map((c) => c.hunk.aEnd)) : 0;
    const touches = group && (change.hunk.aStart < hi || (change.hunk.aStart === hi && (change.hunk.aStart === change.hunk.aEnd || lo === hi)));
    if (touches) group.push(change);
    else groups.push([change]);
  }
  const sideText = (group: Side[], side: 'mine' | 'theirs', lo: number, hi: number, seq: readonly string[]): string[] => {
    const own = group.filter((c) => c.side === side).map((c) => c.hunk);
    const out: string[] = [];
    let at = lo;
    for (const h of own) {
      out.push(...base.slice(at, h.aStart), ...seq.slice(h.bStart, h.bEnd));
      at = h.aEnd;
    }
    out.push(...base.slice(at, hi));
    return out;
  };
  const out: MergeChunk[] = [];
  let at = 0;
  for (const group of groups) {
    const lo = Math.min(...group.map((c) => c.hunk.aStart));
    const hi = Math.max(...group.map((c) => c.hunk.aEnd));
    if (lo > at) out.push({ kind: 'same', lines: base.slice(at, lo) });
    const sides = new Set(group.map((c) => c.side));
    const ours = sideText(group, 'mine', lo, hi, mine);
    const yours = sideText(group, 'theirs', lo, hi, theirs);
    if (sides.size === 1) out.push({ kind: 'merged', lines: sides.has('mine') ? ours : yours, from: sides.has('mine') ? 'mine' : 'theirs' });
    else if (ours.length === yours.length && ours.every((line, k) => line === yours[k])) out.push({ kind: 'merged', lines: ours, from: 'both' });
    else out.push({ kind: 'conflict', mine: ours, theirs: yours, base: base.slice(lo, hi) });
    at = hi;
  }
  if (at < base.length) out.push({ kind: 'same', lines: base.slice(at) });
  return out;
}

/** Lines with their own line endings, so a merge rebuilds the file byte for byte where nothing changed. */
export function splitLines(text: string): string[] {
  return text ? text.split(/(?<=\n)/) : [];
}

/**
 * Three-way text merge. Changes on one side merge cleanly; changes both
 * people made to the same lines are kept side by side between markers
 * naming whose is whose.
 */
export function mergeText(base: string | null, mine: string, theirs: string, labels: { mine: string; theirs: string }): { text: string; conflicts: number; fromTheirs: number } {
  const chunks = merge3(base === null ? null : splitLines(base), splitLines(mine), splitLines(theirs));
  const eol = /\r\n/.test(mine) ? '\r\n' : '\n';
  const ended = (lines: string[]) => (lines.length && !/\n$/.test(lines[lines.length - 1]) ? [...lines.slice(0, -1), lines[lines.length - 1] + eol] : lines);
  let text = '';
  let conflicts = 0;
  let fromTheirs = 0;
  for (const chunk of chunks) {
    if (chunk.kind === 'conflict') {
      conflicts++;
      text += `<<<<<<< ${labels.mine}${eol}${ended(chunk.mine).join('')}=======${eol}${ended(chunk.theirs).join('')}>>>>>>> ${labels.theirs}${eol}`;
    } else {
      if (chunk.kind === 'merged' && chunk.from !== 'mine') fromTheirs++;
      text += chunk.lines.join('');
    }
  }
  return { text, conflicts, fromTheirs };
}
