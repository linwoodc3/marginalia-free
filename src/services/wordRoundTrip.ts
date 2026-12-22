import { Document, Packer } from 'docx';
import JSZip from 'jszip';
import { markdownToDocx } from '../docTools/markdownDocx';
import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { copyFile, mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { nextVersionPath } from '../agent/keepOriginals';

import { t as i18nT } from '../i18n/t';
/**
 * Markdown → Word → back (docs/template-design, decision 9). The note stays the
 * store; Word is where people edit. Export writes a .docx and keeps the text it
 * sent (the base). Bringing it back compares Word's paragraphs with that base
 * and returns proposed changes, each one accepted or left; nothing is written
 * until the person accepts. Front matter, tables, code and hidden ids
 * (<!-- brag:… -->) are never touched. Word's tracked changes count as proposals: insertions are
 * read as added, deletions as removed.
 */

export type BlockKind = 'heading' | 'item' | 'para' | 'fixed';
export interface Block { kind: BlockKind; raw: string; prefix: string; text: string; hidden: string }

const FRONT = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
const HIDDEN = /\s*(<!--[\s\S]*?-->)\s*$/;

/** Inline Markdown to the words Word shows. */
export function plainInline(s: string): string {
  return s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/~~(.+?)~~/g, '$1').replace(/\s+/g, ' ').trim();
}

/** The note as blocks: front matter apart, one block per heading, list item or paragraph; tables and code fixed. */
export function noteBlocks(md: string): { front: string; blocks: Block[] } {
  const front = FRONT.exec(md)?.[0] ?? '';
  const lines = md.slice(front.length).split(/\r?\n/);
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { const raw = para.join('\n'); const h = HIDDEN.exec(raw); const body = h ? raw.slice(0, h.index) : raw; blocks.push({ kind: 'para', raw, prefix: '', text: plainInline(body), hidden: h?.[1] ?? '' }); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) { flush(); const fence = line.trim().slice(0, 3); const start = i; i++; while (i < lines.length && !lines[i].trim().startsWith(fence)) i++; blocks.push({ kind: 'fixed', raw: lines.slice(start, i + 1).join('\n'), prefix: '', text: '', hidden: '' }); continue; }
    if (/^\s*\|/.test(line)) { flush(); const start = i; while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) i++; blocks.push({ kind: 'fixed', raw: lines.slice(start, i + 1).join('\n'), prefix: '', text: '', hidden: '' }); continue; }
    if (/^\s*<!--[\s\S]*-->\s*$/.test(line)) { flush(); blocks.push({ kind: 'fixed', raw: line, prefix: '', text: '', hidden: '' }); continue; }
    if (!line.trim()) { flush(); continue; }
    const head = /^(#{1,6}\s+)(.*)$/.exec(line);
    const item = /^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)(.*)$/.exec(line);
    if (head || item) {
      flush();
      const m = (head ?? item)!;
      const h = HIDDEN.exec(m[2]);
      blocks.push({ kind: head ? 'heading' : 'item', raw: line, prefix: m[1], text: plainInline(h ? m[2].slice(0, h.index) : m[2]), hidden: h?.[1] ?? '' });
      continue;
    }
    para.push(line);
  }
  flush();
  return { front, blocks };
}

/** What Word is sent and later compared against: the editable blocks' words, in order. */
export function baseOf(md: string): string[] {
  return noteBlocks(md).blocks.filter((b) => b.kind !== 'fixed' && b.text).map((b) => b.text);
}

export async function noteToDocx(md: string, opts: { baseDir?: string; vaultPath?: string } = {}): Promise<Buffer> {
  // Hidden ids stay in the note; Word shows only what the person reads.
  const { children, footnotes } = markdownToDocx(md.replace(/<!--[\s\S]*?-->/g, ''), opts);
  return Packer.toBuffer(new Document({ footnotes, sections: [{ children }] }));
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENTITIES[e.toLowerCase()]));

/** Word's paragraphs as the person left them (tracked insertions in, deletions out), outside tables, empty ones skipped. */
export async function docxParagraphs(bytes: Buffer | Uint8Array): Promise<string[]> {
  const zip = await JSZip.loadAsync(bytes);
  const file = zip.file('word/document.xml');
  if (!file) throw new Error(i18nT('That file is not a Word document.'));
  const xml = (await file.async('string')).replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, '');
  const out: string[] = [];
  for (const p of xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? []) {
    const kept = p.replace(/<w:del\b[\s\S]*?<\/w:del>/g, '');
    const text = (kept.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\/>/g) ?? []).map((t) => (t.startsWith('<w:tab') || t.startsWith('<w:br') ? ' ' : unxml(t.replace(/<[^>]+>/g, '')))).join('');
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean) out.push(clean);
  }
  return out;
}

export interface Proposal { id: number; kind: 'change' | 'add' | 'remove'; block?: number; after?: number; before?: string; text?: string }

/** Paragraph-level comparison: anchors are paragraphs left unchanged; the gaps between them become proposals. */
export function proposeChanges(base: string[], word: string[]): Proposal[] {
  const n = base.length, m = word.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = base[i] === word[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Proposal[] = [];
  let i = 0, j = 0, id = 0;
  const gap = (bi: number[], wj: number[]) => {
    const k = Math.min(bi.length, wj.length);
    for (let x = 0; x < k; x++) out.push({ id: id++, kind: 'change', block: bi[x], before: base[bi[x]], text: word[wj[x]] });
    for (let x = k; x < wj.length; x++) out.push({ id: id++, kind: 'add', after: bi.length ? bi[bi.length - 1] : i - 1, text: word[wj[x]] });
    for (let x = k; x < bi.length; x++) out.push({ id: id++, kind: 'remove', block: bi[x], before: base[bi[x]] });
  };
  let bi: number[] = [], wj: number[] = [];
  while (i < n || j < m) {
    if (i < n && j < m && base[i] === word[j]) { if (bi.length || wj.length) { gap(bi, wj); bi = []; wj = []; } i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) wj.push(j++);
    else bi.push(i++);
  }
  if (bi.length || wj.length) gap(bi, wj);
  return out;
}

const pat = (t: string) => t.split(/(\s+)/).map((x) => (/^\s+$/.test(x) ? '\\s+' : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
/**
 * Puts only the words that changed into the original Markdown, found by the
 * unchanged words around them, so links, emphasis and line breaks survive.
 * Null when the edit cannot be placed exactly (it touches markup); the caller
 * then writes the paragraph as plain text.
 */
export function spliceRaw(raw: string, before: string, after: string): string | null {
  let p = 0;
  while (p < before.length && p < after.length && before[p] === after[p]) p++;
  let q = 0;
  while (q < before.length - p && q < after.length - p && before[before.length - 1 - q] === after[after.length - 1 - q]) q++;
  const midB = before.slice(p, before.length - q), midA = after.slice(p, after.length - q);
  // Context on both sides first, then one side, then shorter: the first exact, single match wins.
  for (const n of [24, 12]) {
    const left = before.slice(Math.max(0, p - n), p), right = before.slice(before.length - q, Math.min(before.length, before.length - q + n));
    for (const [l, r] of [[left, right], [left, ''], ['', right]]) {
      if (!l && !r) continue;
      const re = new RegExp(`(${pat(l)})(${pat(midB)})${r ? `(?=${pat(r)})` : ''}`, 'g');
      const hits = [...raw.matchAll(re)];
      if (hits.length !== 1) continue;
      const h = hits[0];
      const at = h.index + h[1].length;
      return raw.slice(0, at) + midA + raw.slice(at + h[2].length);
    }
  }
  return null;
}

/** Applies the accepted proposals to the note. Untouched blocks keep their exact Markdown; the front matter and hidden ids always stay. */
export function applyChanges(md: string, proposals: Proposal[], accepted: Set<number>): string {
  const { front, blocks } = noteBlocks(md);
  const newline = md.includes('\r\n') ? '\r\n' : '\n';
  let cursor = front.length;
  const spans = blocks.map((block) => {
    const raw = block.raw.replace(/\n/g, newline);
    const start = md.indexOf(raw, cursor);
    if (start < 0) throw new Error(i18nT('The note changed while Word was open. Review the note before bringing edits back.'));
    cursor = start + raw.length;
    return { block, start, end: cursor, raw };
  });
  const editable = spans.filter(({ block }) => block.kind !== 'fixed' && block.text);
  const take = proposals.filter((p) => accepted.has(p.id));
  const edits: { start: number; end: number; text: string }[] = [];
  for (const proposal of take.filter((p) => p.kind !== 'add')) {
    const span = editable[proposal.block ?? -1];
    if (!span || proposal.before !== span.block.text) throw new Error(i18nT('The note changed while Word was open. Review the note before bringing edits back.'));
    if (proposal.kind === 'remove') {
      edits.push({ start: span.start, end: span.end, text: span.block.hidden });
      continue;
    }
    const spliced = spliceRaw(span.raw, proposal.before, proposal.text ?? '');
    if (spliced === null) throw new Error(i18nT('This Word edit would remove a link or other note formatting. Make that edit in Marginalia instead.'));
    edits.push({ start: span.start, end: span.end, text: spliced });
  }
  const additions = new Map<number, string[]>();
  for (const proposal of take.filter((p) => p.kind === 'add')) {
    if (typeof proposal.text !== 'string' || !proposal.text.trim()) continue;
    const after = proposal.after ?? -1;
    if (after < -1 || after >= editable.length) throw new Error(i18nT('The Word edit no longer matches this note.'));
    const items = additions.get(after) ?? [];
    items.push(proposal.text);
    additions.set(after, items);
  }
  for (const [after, items] of additions) {
    let end = after < 0 ? front.length : editable[after].end;
    const next = spans.find((span) => span.start >= end);
    if (next?.block.kind === 'fixed' && /^<!--\s*brag:/i.test(next.block.raw)) end = next.end;
    const following = spans.find((span) => span.start >= end);
    const gapEnd = following?.start ?? md.length;
    if (md.slice(end, gapEnd).trim()) throw new Error(i18nT('The Word edit cannot be placed safely in this note.'));
    const prefix = after < 0 ? '' : newline + newline;
    const suffix = following ? newline + newline : newline;
    edits.push({ start: end, end: gapEnd, text: `${prefix}${items.join(newline + newline)}${suffix}` });
  }
  edits.sort((a, b) => b.start - a.start);
  for (let i = 1; i < edits.length; i++) if (edits[i].end > edits[i - 1].start) throw new Error(i18nT('These Word edits affect the same text. Review them one at a time.'));
  let result = md;
  for (const edit of edits) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
}

export interface WordDraftState { sourcePath: string; wordPath: string; sourceHash: string; exportedAt: string }
export interface WordImport { state: WordDraftState; wordHash: string; proposals: Proposal[] }
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

/** The draft is a working copy. The Markdown note remains the record. */
export function wordDraftStatePath(sourcePath: string, stateDir: string): string {
  return path.join(stateDir, `${hash(path.resolve(sourcePath))}.json`);
}

async function saveState(file: string, state: WordDraftState): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(temp, file);
}

export async function readWordDraft(sourcePath: string, stateDir: string, draftsDir: string): Promise<WordDraftState | null> {
  let state: unknown;
  try { state = JSON.parse(await readFile(wordDraftStatePath(sourcePath, stateDir), 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw new Error(i18nT('Marginalia could not read the Word copy details. The note has not changed.')); }
  if (!state || typeof state !== 'object') throw new Error(i18nT('The Word copy details are damaged. The note has not changed.'));
  const value = state as Partial<WordDraftState>;
  const relative = typeof value.wordPath === 'string' ? path.relative(path.resolve(draftsDir), path.resolve(value.wordPath)) : '..';
  if (value.sourcePath !== path.resolve(sourcePath) || typeof value.sourceHash !== 'string' || !/^[0-9a-f]{64}$/.test(value.sourceHash) ||
    !relative || relative.startsWith('..') || path.isAbsolute(relative) || !value.wordPath?.toLowerCase().endsWith('.docx')) {
    throw new Error(i18nT('The Word copy details are damaged. The note has not changed.'));
  }
  return value as WordDraftState;
}

export async function openWordDraft(sourcePath: string, stateDir: string, draftsDir: string, vaultPath: string): Promise<WordDraftState> {
  const source = path.resolve(sourcePath);
  const original = await readFile(source, 'utf8');
  const sourceHash = hash(original);
  const existing = await readWordDraft(source, stateDir, draftsDir);
  if (existing && existsSync(existing.wordPath)) {
    if (existing.sourceHash !== sourceHash) throw new Error(i18nT('This note changed since its Word copy was made. Review the note and its Word copy before making a new one.'));
    return existing;
  }
  await mkdir(draftsDir, { recursive: true });
  const preferred = path.join(draftsDir, `${path.basename(source, path.extname(source))} (Word copy).docx`);
  const wordPath = existsSync(preferred) ? nextVersionPath(preferred) : preferred;
  const bytes = await noteToDocx(original, { baseDir: path.dirname(source), vaultPath });
  const exported = await docxParagraphs(bytes);
  if (JSON.stringify(exported) !== JSON.stringify(baseOf(original))) {
    throw new Error(i18nT('This note has content Marginalia cannot safely bring back from Word yet. Nothing was exported.'));
  }
  await writeFile(wordPath, bytes, { flag: 'wx' });
  const state: WordDraftState = { sourcePath: source, wordPath, sourceHash, exportedAt: new Date().toISOString() };
  await saveState(wordDraftStatePath(source, stateDir), state);
  return state;
}

export async function prepareWordImport(sourcePath: string, stateDir: string, draftsDir: string): Promise<WordImport> {
  const state = await readWordDraft(sourcePath, stateDir, draftsDir);
  if (!state) throw new Error(i18nT('Open this note in Word first. Marginalia needs that copy to compare your edits.'));
  const original = await readFile(state.sourcePath, 'utf8');
  if (hash(original) !== state.sourceHash) throw new Error(i18nT('The note changed after the Word copy was made. No edits were brought back.'));
  const bytes = await readFile(state.wordPath);
  return { state, wordHash: hash(bytes), proposals: proposeChanges(baseOf(original), await docxParagraphs(bytes)) };
}

/** Returns the revised note and keeps a backup before the caller saves it through Obsidian. */
export async function acceptedWordChanges(result: WordImport, accepted: Set<number>, stateDir: string, draftsDir: string): Promise<{ markdown: string; backupPath: string }> {
  const state = await readWordDraft(result.state.sourcePath, stateDir, draftsDir);
  if (!state || state.wordPath !== result.state.wordPath || state.sourceHash !== result.state.sourceHash) throw new Error(i18nT('The Word copy changed while you were reviewing. Open the review again.'));
  const original = await readFile(state.sourcePath, 'utf8');
  if (hash(original) !== state.sourceHash || hash(await readFile(state.wordPath)) !== result.wordHash) throw new Error(i18nT('The note or Word copy changed while you were reviewing. Open the review again.'));
  const markdown = applyChanges(original, result.proposals, accepted);
  await mkdir(stateDir, { recursive: true });
  const backupPath = path.join(stateDir, `${hash(state.sourcePath)}-${Date.now()}.md`);
  await copyFile(state.sourcePath, backupPath);
  return { markdown, backupPath };
}

/** Called only after Obsidian has saved the accepted Markdown edits. */
export async function markWordChangesSaved(state: WordDraftState, markdown: string, stateDir: string): Promise<void> {
  await saveState(wordDraftStatePath(state.sourcePath, stateDir), { ...state, sourceHash: hash(markdown) });
}
