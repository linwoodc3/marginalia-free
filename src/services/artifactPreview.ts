import { toText } from './toText';
import { createHash } from 'crypto';
import { MARGINALIA_FOLDERS } from './vaultLayout';
import '../agent/viz/emailCatchUpArtifact';
import '../agent/viz/soWhatArtifact';
import '../agent/viz/coreTaskArtifacts';
import '../agent/viz/workArtifacts';
import '../agent/viz/managerArtifacts';
import '../agent/viz/careerArtifacts';
import '../agent/viz/yearNotesArtifacts';
import '../agent/viz/assistantArtifacts';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { artifactTypeLabel, buildArtifact, ArtifactError, reportSpecToMarkdown, TASK_LABELS, type BuiltArtifact, type TaskLabel } from '../agent/viz/artifacts';
import { renderReportPage, type ReportSpec } from '../agent/viz/viz';

import { t } from '../i18n/t';
/**
 * Chat-side handling of ```marginalia-artifact blocks: pull them out of a
 * reply, build each into a page, and keep versions so a follow-up request
 * ("only the overdue ones") updates the open preview instead of adding a
 * new one. Nothing here writes to disk; saving is the reader's Keep (or a
 * builder's autoSave for durable records).
 */

export const ARTIFACT_FENCE = /```marginalia-artifact[^\n]*\n([\s\S]*?)```/g;

export interface ExtractedArtifact {
  /** The parsed envelope, or undefined when the JSON itself is broken. */
  value?: unknown;
  parseError?: string;
}

/** Removes every artifact fence from the reply text and returns what was inside. */
export function extractArtifactFences(markdown: string): { stripped: string; items: ExtractedArtifact[] } {
  const items: ExtractedArtifact[] = [];
  const stripped = markdown.replace(ARTIFACT_FENCE, (_whole, body: string) => {
    try {
      items.push({ value: JSON.parse(body) });
    } catch (err) {
      items.push({ parseError: (err as Error).message });
    }
    return '';
  });
  return { stripped: items.length ? stripped.replace(/\n{3,}/g, '\n\n').trim() : markdown, items };
}

export interface ArtifactVersion {
  built: BuiltArtifact;
  html: string;
  markdown: string;
  hash: string;
  /** Set when the page didn't pass its builder's checks and is shown with the generic layout. */
  problem?: string;
}

export interface ArtifactThread {
  key: string;
  versions: ArtifactVersion[];
  /** The kept file, once the reader keeps it (or an autoSave type saves it). */
  keptPath?: string;
  /** Hash of the version last written to keptPath. */
  keptHash?: string;
  /** Exact content last written or checked at keptPath. */
  keptContentHash?: string;
}

/** Stable across renders: the spec without its timestamp. */
export function specHash(spec: ReportSpec): string {
  const { generatedAt: _generatedAt, ...rest } = spec;
  return createHash('sha1').update(JSON.stringify(rest)).digest('hex').slice(0, 12);
}

export type BuildOutcome =
  | { ok: true; version: ArtifactVersion; id?: string }
  | { ok: false; message: string };

/**
 * Builds one artifact. A builder check that fails (a "verified" claim with
 * no source, say) does not lose the content: it's shown with the generic
 * layout and a plain warning, so the reader sees both the data and why it
 * can't be trusted as labelled.
 */
export function buildVersion(item: ExtractedArtifact): BuildOutcome {
  if (item.parseError !== undefined) return { ok: false, message: t("The preview couldn't be shown because its data is not valid JSON ({0}).", item.parseError) };
  const id = item.value && typeof item.value === 'object' && typeof (item.value as Record<string, unknown>).id === 'string'
    ? ((item.value as Record<string, unknown>).id as string)
    : undefined;
  try {
    return { ok: true, version: toVersion(buildArtifact(item.value)), id };
  } catch (err) {
    if (!(err instanceof ArtifactError)) return { ok: false, message: t("The preview couldn't be shown: {0}", (err as Error).message) };
    const record = item.value as Record<string, unknown>;
    try {
      const fallback = buildArtifact({ ...record, artifact: `unchecked-${toText(record.artifact ?? 'results')}`, title: typeof record.title === 'string' ? record.title : artifactTypeLabel(toText(record.artifact ?? 'results')), outcome: undefined });
      const problem = t("This didn't pass Marginalia's checks ({0}). It's shown without its usual layout; don't rely on its labels until it's fixed.", err.message);
      fallback.spec.lead = problem;
      fallback.spec.leadAlert = true;
      return { ok: true, version: { ...toVersion(fallback), problem }, id };
    } catch {
      return { ok: false, message: t("The preview couldn't be shown: {0}", err.message) };
    }
  }
}

function toVersion(built: BuiltArtifact): ArtifactVersion {
  return { built, html: renderReportPage({ ...built.spec, generatedAt: new Date() }), markdown: reportSpecToMarkdown(built.spec), hash: specHash(built.spec) };
}

/**
 * Adds a version to its thread. Same id = same preview. A version identical
 * to the latest one adds nothing ("Same result as before"), so a re-check
 * with the same inputs never looks like new work.
 */
export function addVersion(threads: Map<string, ArtifactThread>, key: string, version: ArtifactVersion): { thread: ArtifactThread; isNew: boolean; changed: boolean } {
  const existing = threads.get(key);
  if (!existing) {
    const thread = { key, versions: [version] };
    threads.set(key, thread);
    return { thread, isNew: true, changed: true };
  }
  const latest = existing.versions[existing.versions.length - 1];
  if (latest?.hash === version.hash) return { thread: existing, isNew: false, changed: false };
  existing.versions.push(version);
  return { thread: existing, isNew: false, changed: true };
}

/** "Evidence_ledger-3f2a9c1b04de.html": same content, same name, so keeping twice reuses the file. */
export function keptFileName(title: string, hash: string): string {
  const stem = title.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || t('Preview');
  return `${stem}-${hash}.html`;
}

/**
 * Saves the version at `index` to "Marginalia Exports". The first keep
 * writes `<title>-<hash>.html`, or reuses that file if the same content was
 * kept before. Once a thread has a kept file, later versions update it in
 * place rather than adding copies. Returns the path and what happened.
 */
const keepQueues = new Map<string, Promise<void>>();

export async function keepVersion(vaultBasePath: string, thread: ArtifactThread, index: number): Promise<{ path: string; action: 'written' | 'updated' | 'reused' | 'unchanged' }> {
  const version = thread.versions[index];
  if (!version) throw new Error(t('No such version.'));
  const dir = path.join(vaultBasePath, MARGINALIA_FOLDERS.exports);
  await mkdir(dir, { recursive: true });
  const target = thread.keptPath ?? path.join(dir, keptFileName(version.built.title, version.hash));
  const previous = keepQueues.get(target) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(resolve => { release = resolve; });
  keepQueues.set(target, current);
  await previous;
  try {
    const contentHash = (html: string) => createHash('sha256').update(html).digest('hex');
    let existing: string | undefined;
    try { existing = await readFile(target, 'utf8'); }
    catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
    if (thread.keptPath) {
      const priorHash = thread.keptContentHash ?? (thread.versions.find(v => v.hash === thread.keptHash)?.html
        ? contentHash(thread.versions.find(v => v.hash === thread.keptHash)!.html) : undefined);
      if (existing === undefined || !priorHash || contentHash(existing) !== priorHash) {
        throw new Error(t('The kept preview changed outside Marginalia. Save it under a new name before keeping another version.'));
      }
      if (thread.keptHash === version.hash) return { path: target, action: 'unchanged' };
      await writeFile(target, version.html, 'utf8');
      thread.keptHash = version.hash;
      thread.keptContentHash = contentHash(version.html);
      return { path: target, action: 'updated' };
    }
    if (existing !== undefined && existing !== version.html) throw new Error(t('A different file already uses this preview name. Save it under a new name before keeping this version.'));
    if (existing === undefined) {
      try { await writeFile(target, version.html, { encoding: 'utf8', flag: 'wx' }); }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || await readFile(target, 'utf8') !== version.html) throw err;
      }
    }
    thread.keptPath = target;
    thread.keptHash = version.hash;
    thread.keptContentHash = contentHash(version.html);
    return { path: target, action: existing === undefined ? 'written' : 'reused' };
  } finally {
    release();
    if (keepQueues.get(target) === current) keepQueues.delete(target);
  }
}

/**
 * The agent ends a reply with <!-- task: label --> (one label from
 * TASK_LABELS). Only the label is kept, for learning from use; the marker
 * never shows.
 */
export function stripTaskMarker(text: string): { text: string; task?: TaskLabel } {
  let task: TaskLabel | undefined;
  const stripped = text.replace(/<!--\s*task:\s*([a-z_]+)\s*-->/gi, (_m, label: string) => {
    const value = label.toLowerCase();
    if ((TASK_LABELS as readonly string[]).includes(value)) task = value as TaskLabel;
    return '';
  });
  return { text: stripped.trimEnd(), task };
}


/** Team notes and ratings are drafts for the manager to approve in the chat, not previews. */
export function isTeamDraft(value: unknown): boolean {
  const type = value && typeof value === 'object' ? toText((value as Record<string, unknown>).artifact ?? '').toLowerCase() : '';
  return type === 'team-note' || type === 'team-rating';
}

/** A Year Notes suggestion to approve in the chat, like a team note: `{artifact: "year-notes-approval", data: {record_ids: [...]}}`. */
export function isYearNotesApproval(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && toText((value as Record<string, unknown>).artifact ?? '').toLowerCase() === 'year-notes-approval');
}
