/**
 * Brings another person's Word changes into your copy as real tracked
 * changes in their name, so you accept or reject each one in Word or in
 * Marginalia's Word view. Your copy is the target: its formatting, styles,
 * comments and every untouched paragraph stay exactly as they were
 * (patchDocx verifies this before writing).
 *
 * With the shared version you last pulled (the base), only what THEY
 * changed is shown; your own edits stay as they are. Where you both
 * changed the same paragraph, their version is tracked over yours and a
 * comment says so. Without a base, every difference is shown as theirs.
 */
import { patchDocx, readDocxParagraphs, type NewParagraph, type PatchParagraph, type TrackedOp } from './docxPatch';
import { diffEdits } from '../services/textDiff';
import { mapSequence } from '../services/threeWayMerge';

export interface DocxMergeArgs {
  /** The shared version you last pulled; omit when unknown. */
  basePath?: string;
  /** Your copy (the target). */
  minePath: string;
  /** Their copy (the shared one). */
  theirsPath: string;
  outputPath: string;
  /** Name their tracked changes carry. */
  theirAuthor: string;
}

export interface DocxMergeResult {
  outputPath: string;
  /** Paragraphs carrying their tracked edits, deletions or insertions. */
  changes: number;
  /** Paragraphs you both changed differently (flagged with a comment). */
  conflicts: number;
  /** Their edits to paragraphs you deleted; your deletion was kept. */
  skipped: number;
}

function trackedOps(from: string, to: string, author: string): TrackedOp[] {
  const ops: TrackedOp[] = [];
  for (const e of diffEdits(from, to)) {
    if (e.end > e.start) ops.push({ type: 'del', start: e.start, end: e.end, author });
    if (e.text) ops.push({ type: 'ins', start: e.start, text: e.text, author });
  }
  return ops;
}

export async function mergeDocxTracked(args: DocxMergeArgs): Promise<DocxMergeResult> {
  const mine = await readDocxParagraphs(args.minePath);
  const theirs = (await readDocxParagraphs(args.theirsPath)).paragraphs;
  const base = args.basePath ? (await readDocxParagraphs(args.basePath)).paragraphs : mine.paragraphs;
  const toTheirs = mapSequence(base, theirs);
  const toMine = mapSequence(base, mine.paragraphs).map;

  const paragraphs: PatchParagraph[] = [];
  const newParagraphs: NewParagraph[] = [];
  const newComments: { id: string; author: string; text: string }[] = [];
  let conflicts = 0;
  let skipped = 0;

  base.forEach((baseText, b) => {
    const t = toTheirs.map[b];
    const theirText = t === null ? null : theirs[t];
    if (theirText === baseText) return;
    const m = toMine[b];
    if (m === null) { skipped++; return; }
    const mineText = mine.paragraphs[m];
    if (theirText === mineText) return;
    const target = theirText ?? '';
    const edit: PatchParagraph = { index: m, original: mineText, base: mineText, tracked: trackedOps(mineText, target, args.theirAuthor), final: target };
    if (mineText !== baseText) {
      conflicts++;
      const id = `merge-conflict-${conflicts}`;
      if (theirText === null) {
        // Your edit wins over their deletion; the comment carries the decision.
        edit.tracked = [];
        edit.final = mineText;
      }
      if (edit.final.length) {
        newComments.push({ id, author: 'Marginalia', text: theirText === null
          ? `${args.theirAuthor} deleted this paragraph after you changed it. Your version is kept; delete it yourself if you agree.`
          : `You and ${args.theirAuthor} both changed this paragraph. The tracked changes show ${args.theirAuthor}'s version over yours; accept or reject them.` });
        edit.comments = [{ id, start: 0, end: edit.final.length }];
      }
      if (!edit.tracked?.length && !edit.comments) return;
    }
    paragraphs.push(edit);
  });

  // Their new paragraphs go after the nearest earlier paragraph that both copies still share.
  const anchorFor = (baseIndex: number): number => {
    for (let b = baseIndex; b >= 0; b--) if (toMine[b] !== null) return toMine[b]!;
    return -1;
  };
  for (const h of toTheirs.hunks) {
    const paired = Math.min(h.aEnd - h.aStart, h.bEnd - h.bStart);
    for (let k = h.bStart + paired; k < h.bEnd; k++) {
      newParagraphs.push({ after: anchorFor(h.aStart + paired - 1), text: theirs[k], tracked: true });
    }
  }

  const changes = paragraphs.length + newParagraphs.length;
  if (!changes) return { outputPath: args.outputPath, changes: 0, conflicts: 0, skipped };
  await patchDocx({ inputPath: args.minePath, outputPath: args.outputPath, sourceHash: mine.sourceHash, author: args.theirAuthor, track: true, paragraphs, newParagraphs, newComments });
  return { outputPath: args.outputPath, changes, conflicts, skipped };
}
