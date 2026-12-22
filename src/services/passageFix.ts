import { FileSystemAdapter, Notice, TFile, type App } from 'obsidian';
import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { copyFile, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { nextVersionPath } from '../agent/keepOriginals';
import { originalOf, workingCopyFor } from './outsideCopyIndex';

import { t, tn } from '../i18n/t';
/**
 * From a problem found in a Word document to its fix, without touching the
 * original:
 *
 * 1. Fixes happen in an exact (byte-for-byte) copy in the vault. A file
 *    outside the vault gets its Outside files working copy; a vault file gets
 *    "Name (v2).docx" beside it (keep originals). The copy is reused while
 *    the original is unchanged.
 * 2. "Fix this passage" asks the agent to rewrite only that sentence or
 *    section. The answer comes back as a marginalia-edits block and lands as
 *    a tracked change on that spot, to accept or reject.
 */

interface FixCopyEntry { original: string; originalSha256: string; copiedAt: string }
type FixCopyIndex = Record<string, FixCopyEntry>;
const INDEX_FILE = 'fix-copies.json';

export interface FixingCopy {
  /** Vault-relative path of the file to work on. */
  vaultPath: string;
  /** The untouched original (vault-relative, or absolute when outside the vault). */
  original: string;
  /** True when this call made the copy. */
  created: boolean;
  /** False when the document itself is opened (nothing made yet, create: false). */
  isCopy: boolean;
}

const sha256 = async (file: string) => createHash('sha256').update(await readFile(file)).digest('hex');

function basePath(app: App): string | null {
  const adapter = app.vault.adapter;
  return adapter instanceof FileSystemAdapter ? path.resolve(adapter.getBasePath()) : null;
}

function indexFile(app: App, base: string): string {
  return path.join(base, app.vault.configDir, 'plugins', 'marginalia', INDEX_FILE);
}

async function loadIndex(file: string): Promise<FixCopyIndex> {
  try { return JSON.parse(await readFile(file, 'utf8')) as FixCopyIndex; } catch { return {}; }
}

/**
 * The vault file to fix `documentPath` in. With create: false, a vault
 * original is returned as-is when it has no copy yet (for looking, not
 * changing); a file outside the vault always needs its working copy, since
 * Marginalia's editor opens only vault files.
 */
export async function fixingCopyFor(app: App, documentPath: string, options: { create: boolean }): Promise<FixingCopy | null> {
  const base = basePath(app);
  if (!base) return null;
  const absolute = path.isAbsolute(documentPath) ? path.resolve(documentPath) : path.resolve(base, documentPath);
  const relative = path.relative(base, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    const vaultPath = await workingCopyFor(app, absolute);
    return { vaultPath, original: absolute, created: false, isCopy: true };
  }
  const rel = relative.split(path.sep).join('/');
  const index = await loadIndex(indexFile(app, base));
  const file = app.vault.getAbstractFileByPath(rel);
  // Already a working copy (of a vault file, or of a file outside the vault).
  if (index[rel]) return { vaultPath: rel, original: index[rel].original, created: false, isCopy: true };
  const outside = file instanceof TFile ? await originalOf(app, file) : null;
  if (outside) return { vaultPath: rel, original: outside.original, created: false, isCopy: true };
  const current = await sha256(absolute);
  const reusable = Object.entries(index)
    .filter(([copy, entry]) => entry.original === rel && entry.originalSha256 === current && existsSync(path.join(base, copy)))
    .sort((a, b) => b[1].copiedAt.localeCompare(a[1].copiedAt))[0];
  if (reusable) return { vaultPath: reusable[0], original: rel, created: false, isCopy: true };
  if (!options.create) return { vaultPath: rel, original: rel, created: false, isCopy: false };
  const target = nextVersionPath(absolute);
  await copyFile(absolute, target);
  if (await sha256(target) !== current) throw new Error(t('The copy does not match the original byte for byte, so it was not used.'));
  const copyRel = path.relative(base, target).split(path.sep).join('/');
  index[copyRel] = { original: rel, originalSha256: current, copiedAt: new Date().toISOString() };
  await writeFile(indexFile(app, base), JSON.stringify(index, null, 2), 'utf8');
  for (let i = 0; i < 20 && !(app.vault.getAbstractFileByPath(copyRel) instanceof TFile); i++) await new Promise((r) => setTimeout(r, 100));
  return { vaultPath: copyRel, original: rel, created: true, isCopy: true };
}

/** Says once, in plain words, where the fixes go. */
export function announceCopy(copy: FixingCopy): void {
  if (!copy.created) return;
  new Notice(t("Fixes go into an exact copy: {0}. {1} is unchanged.", path.basename(copy.vaultPath), path.basename(copy.original)), 8000);
}

export interface PassageFixRequest {
  /** Vault-relative path of the working copy. */
  documentPath: string;
  /** The exact text on the page. */
  passage: string;
  /** What is wrong with it. */
  problem: string;
  rule?: string;
  /** Id of the finding or comment this fixes; the fix replaces it in the editor. */
  anchorId?: string;
}

/** A complete, scoped request: change this passage only, answer as a tracked edit. */
export function buildPassageFixPrompt(request: PassageFixRequest): string {
  const id = `fix-${(request.anchorId ?? 'passage').replace(/[^A-Za-z0-9_-]+/g, '-')}`;
  const quote = request.passage.replace(/\s+/g, ' ').trim();
  return [
    `Fix one passage in the Word document "${request.documentPath}". Change only this passage; leave every other word, heading and format as it is.`,
    '',
    `Problem: ${request.problem.trim()}`,
    ...(request.rule ? [`Rule: ${request.rule.trim()}`] : []),
    '',
    `Passage (exact text on the page): "${quote}"`,
    '',
    'Read the paragraph around it in the document for context. Do not save or rewrite the file yourself.',
    'Reply with one or two sentences on what you changed and why, then exactly one block:',
    '```marginalia-edits',
    JSON.stringify({ documentPath: request.documentPath, suggestions: [{ id, original: quote, replacement: '<your rewrite of the passage>', reason: '<one line: the problem it fixes>', category: 'Fix' }] }, null, 2),
    '```',
    '"original" must stay exactly the passage above. If the problem cannot be fixed by rewriting this passage alone, say what is needed instead and leave out the block.',
  ].join('\n');
}

/** Sends the fix request through the chat, which shows the answer as a tracked change in the document. */
export async function requestPassageFix(app: App, request: PassageFixRequest): Promise<void> {
  let leaf = app.workspace.getLeavesOfType('marginalia-ai-partner')[0];
  if (!leaf) {
    leaf = app.workspace.getRightLeaf(false) ?? app.workspace.getLeaf('split');
    await leaf.setViewState({ type: 'marginalia-ai-partner', active: true });
  }
  await app.workspace.revealLeaf(leaf);
  const chat = leaf.view as unknown as { sendFixRequest?: (prompt: string, shown?: string) => void };
  if (!chat.sendFixRequest) { new Notice(t('Open the AI Partner chat first.')); return; }
  chat.sendFixRequest(buildPassageFixPrompt(request), t("Fix this passage in {0}: {1}", path.basename(request.documentPath), squashShort(request.problem)));
}

/** One finding to fix in a batch. */
export interface BatchFixItem {
  passage: string;
  problem: string;
  rule?: string;
  /** Id of the finding or comment this fixes. */
  anchorId: string;
}

/** Passages that share text become one fix: a rewrite of the longer one that solves every problem in it. */
export interface BatchFixGroup {
  passage: string;
  problems: { problem: string; rule?: string }[];
  anchorIds: string[];
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const safeId = (id: string) => id.replace(/[^A-Za-z0-9_-]+/g, '-');

/**
 * Groups findings so no two edits touch the same words: a passage inside
 * another joins it, and so does one that partly overlaps it (their exact
 * words are joined when one runs on into the other). Order follows the
 * findings as given.
 */
export function groupBatchFixes(items: BatchFixItem[]): BatchFixGroup[] {
  const groups: BatchFixGroup[] = [];
  for (const item of items) {
    const passage = squash(item.passage);
    if (!passage) continue;
    const entry = { problem: item.problem.trim(), ...(item.rule ? { rule: item.rule.trim() } : {}) };
    const match = groups.find((g) => g.passage.includes(passage) || passage.includes(g.passage) || joined(g.passage, passage) || joined(passage, g.passage));
    if (!match) { groups.push({ passage, problems: [entry], anchorIds: [item.anchorId] }); continue; }
    match.passage = match.passage.includes(passage) ? match.passage : passage.includes(match.passage) ? passage : (joined(match.passage, passage) ?? joined(passage, match.passage)!);
    match.problems.push(entry);
    match.anchorIds.push(item.anchorId);
  }
  return groups;
}

/** "a b c" + "b c d" = "a b c d" when the end of the first is the start of the second (at least three words). */
function joined(first: string, second: string): string | null {
  const words = second.split(' ');
  for (let n = words.length - 1; n >= 3; n--) {
    const head = words.slice(0, n).join(' ');
    if (first.endsWith(` ${head}`) || first === head) return `${first} ${words.slice(n).join(' ')}`.trim();
  }
  return null;
}

/** The suggestion id for a group: "fix-" then every finding it answers, joined by "~". */
export function batchFixId(group: BatchFixGroup): string {
  return `fix-${group.anchorIds.map(safeId).join('~')}`;
}

/** Every passage in one request: one marginalia-edits block back, one change per passage, each still accepted or rejected on its own. */
export function buildBatchPassageFixPrompt(documentPath: string, groups: BatchFixGroup[]): string {
  const sections = groups.flatMap((group, i) => [
    `${i + 1}. Passage (exact text on the page): "${group.passage}"`,
    ...group.problems.map((p) => `   Problem: ${p.problem}${p.rule ? ` (Rule: ${p.rule})` : ''}`),
    '',
  ]);
  return [
    `Fix ${groups.length} passages in the Word document "${documentPath}". Change only these passages; leave every other word, heading and format as it is. Where a passage lists more than one problem, one rewrite must fix them all.`,
    '',
    ...sections,
    'Read the paragraphs around them in the document for context, and keep the fixes consistent with each other. Do not save or rewrite the file yourself.',
    'Reply with one short line per passage on what you changed, then exactly one block with one suggestion per passage, in this order and with these ids:',
    '```marginalia-edits',
    JSON.stringify({
      documentPath,
      suggestions: groups.map((group) => ({ id: batchFixId(group), original: group.passage, replacement: '<your rewrite>', reason: '<one line: the problem it fixes>', category: 'Fix' })),
    }, null, 2),
    '```',
    'Each "original" must stay exactly the passage given. If a passage cannot be fixed by rewriting it alone, leave it out of the block and say what it needs instead.',
  ].join('\n');
}

/** Sends every selected fix through the chat in one request. */
export async function requestBatchPassageFix(app: App, documentPath: string, items: BatchFixItem[]): Promise<number> {
  const groups = groupBatchFixes(items);
  if (!groups.length) return 0;
  let leaf = app.workspace.getLeavesOfType('marginalia-ai-partner')[0];
  if (!leaf) {
    leaf = app.workspace.getRightLeaf(false) ?? app.workspace.getLeaf('split');
    await leaf.setViewState({ type: 'marginalia-ai-partner', active: true });
  }
  await app.workspace.revealLeaf(leaf);
  const chat = leaf.view as unknown as { sendFixRequest?: (prompt: string, shown?: string) => void };
  if (!chat.sendFixRequest) { new Notice(t('Open the AI Partner chat first.')); return 0; }
  chat.sendFixRequest(buildBatchPassageFixPrompt(documentPath, groups), batchFixLine(documentPath, items.length, groups.length));
  return groups.length;
}

/** First sentence of a problem, at most about 120 characters, for the chat line. */
function squashShort(text: string): string {
  const first = squash(text).split(/(?<=[.!?])\s/)[0];
  return first.length > 120 ? `${first.slice(0, 117).trimEnd()}…` : first;
}

/** The chat line for a batch: how many findings, and how many edits when overlapping passages were joined. */
export function batchFixLine(documentPath: string, findings: number, edits: number): string {
  return tn(findings, "Fix {0} passage in {2}{3}", "Fix {0} passages in {2}{3}", findings, '', path.basename(documentPath), edits < findings ? t(" ({0} edits; overlapping passages joined)", edits) : '');
}
