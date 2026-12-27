
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs';

import path from 'path';
import { quoteFoundInSource } from './grounding';
import { extractedText, runDocTool } from './fileReader';

/**
 * Proof that a cited source is real, decided by code, never by a model.
 *
 * What code can guarantee: the file exists (in the vault or a folder the
 * person allowed), the quoted words appear in its current text, and a web
 * address was actually opened or returned by a tool in this conversation.
 * What it cannot: that a summary or interpretation of the source is right.
 * Every material claim carries an explicit basis, so a reader can tell them apart:
 *
 *   evidence           from a source, with the exact words; checked here
 *   inference          the agent's reasoning from named evidence
 *   general_knowledge  the model's own knowledge; no source, never dressed as one
 */

export type Basis = 'evidence' | 'inference' | 'model_knowledge' | 'general_knowledge' | 'assumption';
export const BASES: Basis[] = ['evidence', 'inference', 'model_knowledge', 'general_knowledge', 'assumption'];

export const BASIS_LABEL: Record<Basis, string> = {
  evidence: 'Evidence from an inspected source',
  model_knowledge: 'Model knowledge, not checked against a source',
  assumption: 'Assumption, not an established fact',
  inference: 'Inferred',
  general_knowledge: 'General knowledge, not checked against a source',
};

export const SUPPORT_STATUSES = ['directly_supported', 'supported_by_inference', 'contested', 'unsupported', 'unverified'] as const;
export type ClaimSupport = (typeof SUPPORT_STATUSES)[number];

export interface SourceItem {
  id: string;
  basis: Basis;
  claim?: string;
  /** A file (vault-relative or absolute) or a web address. Required for evidence. */
  source?: string;
  /** The exact words in the source that carry the claim. Required for evidence from a file. */
  quote?: string;
  /** Page, section, sheet or row. Shown, not checked. */
  locator?: string;
  /** Inference: the ids of the evidence it reasons from. */
  from?: string[];
  /** Agent's explicit support assessment; never a machine-certified verdict. */
  support_status?: ClaimSupport;
  rationale?: string;
  assumptions?: string[];
  sensitivity?: string;
}

/** One parser shared by source tools and native writers, including legacy general_knowledge. */
export function parseSourceItem(value: unknown, fallbackId: string, defaultBasis = ''): SourceItem {
  const r = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const text = (key: string) => typeof r[key] === 'string' ? r[key] : undefined;
  const list = (key: string) => Array.isArray(r[key]) ? (r[key] as unknown[]).filter((v): v is string => typeof v === 'string') : undefined;
  return { id: text('id') || fallbackId, basis: (text('basis') ?? defaultBasis) as Basis,
    claim: text('claim'), source: text('source'), quote: text('quote'), locator: text('locator'), from: list('from'),
    support_status: text('support_status') as ClaimSupport | undefined, rationale: text('rationale'), assumptions: list('assumptions'), sensitivity: text('sensitivity') };
}

export type SourceStatus =
  | 'verified' // file exists and the quote is in it
  | 'quote_not_found' // the file is real; those words are not in it
  | 'no_quote' // the file is real; nothing quoted to check
  | 'missing' // no such file
  | 'not_allowed' // outside the vault and not approved for reading
  | 'unreadable' // exists, but its text could not be read
  | 'web_seen' // a web address opened or returned by a tool in this conversation
  | 'web_quote_ok' // a page read in this conversation, and the quote is on it as read
  | 'web_quote_not_found' // a page read in this conversation; those words are not on it
  | 'web_not_seen' // a web address Marginalia never opened or saw: may not exist
  | 'inference_ok' // reasons from evidence that checked out
  | 'inference_unsupported' // names no evidence, or evidence that failed
  | 'assumption' // provisional premise, never verified evidence
  | 'model_knowledge' // training-derived background, not retrieved
  | 'general_knowledge' // labelled as the model's own knowledge
  | 'invalid';

export interface SourceResult {
  id: string;
  /** A Basis, or another label an agent wrote. */
  basis: string;
  status: SourceStatus;
  /** True when the claim can be shown with its label as is. */
  ok: boolean;
  /** One line for the person. */
  label: string;
  detail: string;
  excerpt?: string;
  claim?: string;
  source?: string;
  quote?: string;
  locator?: string;
  from?: string[];
  support_status?: ClaimSupport;
  rationale?: string;
  assumptions?: string[];
  sensitivity?: string;
  checked_at?: string;
}

export interface SourceCheckDeps {
  /** Absolute path of a file the tools may read; throws when it is outside what is allowed. */
  resolve(ref: string): string;
  readText(absolutePath: string): Promise<string>;
  /** Web addresses opened or returned by tools in this conversation. */
  seenUrls?: Set<string>;
  /** The text of a page as a tool read it in this conversation (savePageCopy), so a web quote can be checked. */
  pageCopy?(url: string): PageCopy | undefined;
}

export function isWebAddress(ref: string): boolean {
  return /^https?:\/\//i.test(ref.trim());
}

/** Compares addresses the way a person would: no trailing slash, fragment or letter-case difference in the host. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    u.hash = '';
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return url.trim().replace(/\/+$/, '');
  }
}

export async function checkSources(items: SourceItem[], deps: SourceCheckDeps): Promise<SourceResult[]> {
  const ids = new Set<string>();
  if (items.some(item => {
    if (!item.id || ids.has(item.id)) return true;
    ids.add(item.id);
    return false;
  })) {
    return items.map(item => ({ id: item.id, basis: item.basis, status: 'invalid', ok: false, label: 'Invalid claim identifiers', detail: 'Every claim needs a unique nonempty id; duplicate ids cannot establish evidence links.' }));
  }
  const results = new Map<string, SourceResult>();
  const seen = new Set([...(deps.seenUrls ?? [])].map(normalizeUrl));
  // Evidence first, so inference can rely on what checked out.
  const ordered = [...items].sort((a, b) => Number(a.basis === 'inference') - Number(b.basis === 'inference'));
  for (const item of ordered) results.set(item.id, await checkOne(item, deps, seen, results));
  return items.map((item) => results.get(item.id)!);
}

async function checkOne(item: SourceItem, deps: SourceCheckDeps, seen: Set<string>, done: Map<string, SourceResult>): Promise<SourceResult> {
  const base = { ...item, checked_at: new Date().toISOString(), support_status: item.support_status ?? 'unverified' };
  if (item.support_status && !SUPPORT_STATUSES.includes(item.support_status)) return { ...base, status: 'invalid', ok: false, label: 'Invalid support assessment', detail: 'Use directly_supported, supported_by_inference, contested, unsupported or unverified. Basis and support are separate.' };
  if ((item.basis === 'model_knowledge' || item.basis === 'general_knowledge' || item.basis === 'assumption') && ['directly_supported', 'supported_by_inference'].includes(base.support_status)) return { ...base, status: 'invalid', ok: false, label: 'Unsupported verification claim', detail: 'Model knowledge and assumptions cannot certify their own evidentiary support. Retrieve evidence or leave support unverified.' };
  if (item.basis === 'inference' && item.support_status === 'directly_supported') return { ...base, status: 'invalid', ok: false, label: 'Inference is not direct evidence', detail: 'Keep the evidence and inferential conclusion separate.' };
  if (!BASES.includes(item.basis)) {
    return { ...base, status: 'invalid', ok: false, label: 'No basis given', detail: 'Say whether this is evidence (from a source), inference (reasoning from evidence), model_knowledge (unverified training knowledge) or assumption.' };
  }
  if (item.basis === 'assumption') {
    if (item.source || item.quote || item.from?.length) return { ...base, status: 'invalid', ok: false, label: 'Assumption presented as evidence', detail: 'Record the provisional premise separately from source evidence.' };
    if (!item.claim?.trim() || !item.rationale?.trim() || !item.sensitivity?.trim()) return { ...base, status: 'invalid', ok: false, label: 'Incomplete assumption', detail: 'State the assumption (claim), why it is needed (rationale), and how changing it could affect the conclusion (sensitivity).' };
    return { ...base, status: 'assumption', ok: true, label: BASIS_LABEL.assumption, detail: 'A provisional premise supplied by the agent; this check establishes neither truth nor user acceptance.' };
  }
  if (item.basis === 'general_knowledge' || item.basis === 'model_knowledge') {
    if (item.source || item.quote || item.from?.length) return { ...base, status: 'invalid', ok: false, label: 'General knowledge with a source', detail: 'General knowledge has no source. If a source supports it, mark it evidence and quote it.' };
    return { ...base, status: item.basis, ok: true, label: BASIS_LABEL[item.basis], detail: 'Shown as the model\'s own knowledge; it was not checked against any source.' };
  }
  if (item.basis === 'inference') {
    const from = (item.from ?? []).map((id) => done.get(id));
    const backed = from.filter((r): r is SourceResult => !!r && r.basis === 'evidence' && r.ok);
    if (!from.length || backed.length !== from.length) {
      return { ...base, status: 'inference_unsupported', ok: false, label: 'Inference without checked evidence', detail: from.length ? `Some evidence it relies on did not check out: ${(item.from ?? []).filter((id) => !done.get(id)?.ok).join(', ')}.` : 'Name the evidence ids it reasons from (from: [...]).' };
    }
    return { ...base, status: 'inference_ok', ok: true, label: `Inferred from ${backed.map((r) => r.id).join(', ')}`, detail: 'The evidence references passed the listed source checks. Those checks do not establish source truth, claim support, or inferential validity.' };
  }
  // Evidence.
  const ref = (item.source ?? '').trim();
  if (!ref) return { ...base, status: 'invalid', ok: false, label: 'Evidence without a source', detail: 'Give the file or web address it comes from, or mark it general_knowledge.' };
  if (isWebAddress(ref)) {
    if (seen.has(normalizeUrl(ref))) {
      const copy = item.quote?.trim() ? deps.pageCopy?.(ref) : undefined;
      if (copy) {
        const when = copy.retrieved.slice(0, 16).replace('T', ' ');
        if (!quoteFoundInSource(item.quote as string, copy.text).found) {
          return { ...base, status: 'web_quote_not_found', ok: false, label: `Quote not on ${hostOf(ref)} as read`, detail: `The page was read at ${when} UTC, but these words are not in it: "${(item.quote as string).slice(0, 120)}". Quote it exactly, or present this as inference.` };
        }
        return { ...base, status: 'web_quote_ok', ok: true, label: `Quote found on ${hostOf(ref)}${copy.signedIn ? ' (read with your sign-in)' : ''}`, detail: `The words are on the page as Marginalia read it at ${when} UTC. That shows the page said it, not that it is true.` };
      }
      return { ...base, status: 'web_seen', ok: true, label: `From ${hostOf(ref)}, opened in this conversation`, detail: item.quote?.trim() ? 'The address is real: a tool opened or returned it in this conversation. Marginalia has no copy of this page to check the quote against; read it with web_fetch or browser_read to have the quote checked.' : 'The address is real: a tool opened or returned it in this conversation. Quote the exact words to have them checked.' };
    }
    return { ...base, status: 'web_not_seen', ok: false, label: `Web address not opened: ${hostOf(ref)}`, detail: 'Marginalia never opened or saw this address in this conversation, so it may not exist. Open it with a tool first, or remove it.' };
  }
  let file: string;
  try {
    file = deps.resolve(ref);
  } catch (err) {
    return { ...base, status: 'not_allowed', ok: false, label: 'Source outside what Marginalia may read', detail: (err as Error).message };
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    return { ...base, status: 'missing', ok: false, label: `Source not found: ${path.basename(ref)}`, detail: `No file at ${ref}. Cite a file that exists, or remove the citation.` };
  }
  const name = path.basename(file);
  if (!item.quote?.trim()) {
    return { ...base, status: 'no_quote', ok: true, label: `From ${name}${item.locator ? `, ${item.locator}` : ''} (file found; no quote checked)`, detail: 'The file is real. Quote the exact words to have them checked.' };
  }
  let text: string;
  try {
    text = await deps.readText(file);
  } catch (err) {
    return { ...base, status: 'unreadable', ok: false, label: `Could not read ${name}`, detail: (err as Error).message };
  }
  const match = quoteFoundInSource(item.quote, text);
  if (!match.found) {
    return { ...base, status: 'quote_not_found', ok: false, label: `Quote not in ${name}`, detail: `${name} exists, but these words are not in it: "${item.quote.slice(0, 120)}". Quote it exactly, or present this as inference.` };
  }
  return { ...base, status: 'verified', ok: true, label: `From ${name}${item.locator ? `, ${item.locator}` : ''} (quote checked)`, detail: 'The file exists and the quoted words are in it. This checks quote fidelity, not source truth or whether the quote supports the claim.', excerpt: match.excerpt };
}

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

const PLAIN_TEXT = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.yaml', '.yml', '.xml', '.log', '.eml', '.ics', '.rtf', '.py', '.js', '.ts', '.sql']);
const HTML = new Set(['.html', '.htm']);
const DOC_TOOLS: Record<string, string> = { '.pdf': 'pdf-read', '.docx': 'docx-read', '.pptx': 'pptx-read', '.xlsx': 'xlsx-read', '.xlsm': 'xlsx-read', '.xls': 'xlsx-read' };

/**
 * A source's current text, read fresh: plain text directly, HTML without
 * its tags, Office and PDF through the bundled Node document tools (no
 * Python). Scanned PDFs have no text layer, so their quotes can't be found.
 */
export async function readSourceText(file: string, docToolsPath: string, node: string | null = process.execPath): Promise<string> {
  const ext = path.extname(file).toLowerCase();
  if (PLAIN_TEXT.has(ext)) return readFileSync(file, 'utf8');
  if (HTML.has(ext)) return htmlText(readFileSync(file, 'utf8'));
  const command = DOC_TOOLS[ext];
  if (!command) throw new Error(`Quotes can't be checked in ${ext || 'this kind of'} file yet.`);
  return extractedText(await runDocTool(file, command, docToolsPath, node));
}

function htmlText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// ---------------------------------------------------------------------------
// Auditing a finished answer: every file or web address it cites
// ---------------------------------------------------------------------------

export interface CitedRef { kind: 'file' | 'url' | 'note'; ref: string; label: string }

/** Files, notes and web addresses an answer cites: links, [[notes]], bare addresses and absolute paths. Code is skipped. */
export function extractCitedRefs(markdown: string): CitedRef[] {
  const text = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const refs = new Map<string, CitedRef>();
  const add = (kind: CitedRef['kind'], ref: string, label = ref) => {
    const clean = ref.trim().replace(/[).,;:!?'"\]]+$/, '');
    if (!clean) return;
    const key = kind === 'url' ? normalizeUrl(clean) : `${kind}:${clean}`;
    if (!refs.has(key)) refs.set(key, { kind, ref: clean, label: label.trim() || clean });
  };
  for (const m of text.matchAll(/!?\[([^\]]*)\]\(<?([^)>\s]+)>?(?:\s+"[^"]*")?\)/g)) {
    const target = decodeURIComponentSafe(m[2]);
    if (isWebAddress(target)) add('url', target, m[1]);
    else if (/^(file:\/\/|\/|[A-Za-z]:[\\/]|\.{0,2}[\\/]?[^:]+\.[A-Za-z0-9]{1,6}$)/.test(target) && !target.startsWith('#') && !/^(mailto|obsidian|app):/i.test(target)) add('file', target.replace(/^file:\/\//, ''), m[1]);
  }
  for (const m of text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)) add('note', m[1], m[2] ?? m[1]);
  const withoutLinks = text.replace(/!?\[[^\]]*\]\([^)]*\)/g, ' ');
  for (const m of withoutLinks.matchAll(/https?:\/\/[^\s<>()"']+/g)) add('url', m[0]);
  for (const m of withoutLinks.matchAll(/(?:^|[\s(])((?:\/(?:Users|home|Volumes|private|tmp|var|opt|mnt)\/|[A-Za-z]:\\)[^\s<>"'|*?]+\.[A-Za-z0-9]{1,6})/g)) add('file', m[1]);
  return [...refs.values()];
}

function decodeURIComponentSafe(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

export interface RefAudit { ref: CitedRef; status: 'found' | 'missing' | 'web_seen' | 'web_not_seen'; where?: string }

export interface AuditDeps {
  /** Absolute file for a cited path or note, or null when there is none. */
  locate(ref: CitedRef): string | null;
  seenUrls: Set<string>;
}

/** Existence only, and fast: this runs on every finished answer. */
export function auditCitedRefs(refs: CitedRef[], deps: AuditDeps): RefAudit[] {
  const seen = new Set([...deps.seenUrls].map(normalizeUrl));
  return refs.map((ref) => {
    if (ref.kind === 'url') return { ref, status: seen.has(normalizeUrl(ref.ref)) ? 'web_seen' : 'web_not_seen' };
    const where = deps.locate(ref);
    return where ? { ref, status: 'found', where } : { ref, status: 'missing' };
  });
}

/** Web addresses inside any tool input or output, to know which ones are real. */
export function urlsIn(value: unknown, into: Set<string>, depth = 0): void {
  if (depth > 6 || value == null) return;
  if (typeof value === 'string') {
    for (const m of value.matchAll(/https?:\/\/[^\s<>()"'\\\]]+/g)) into.add(normalizeUrl(m[0].replace(/[).,;:!?]+$/, '')));
    return;
  }
  if (Array.isArray(value)) { for (const v of value.slice(0, 500)) urlsIn(v, into, depth + 1); return; }
  if (typeof value === 'object') for (const v of Object.values(value as Record<string, unknown>).slice(0, 500)) urlsIn(v, into, depth + 1);
}

/**
 * The rule every agent, skill and plugin follows for sources. Sent with
 * every conversation (view.ts) and repeated in the check_sources tool.
 */
export const SOURCE_INTEGRITY_GUIDANCE = [
  'Distinguish four bases for consequential claims: evidence (what you actually inspected: source, exact passage or executed tool result), inference (a conclusion from named evidence, with the material connection and alternatives), model_knowledge (parametric knowledge recalled from training, not retrieved or verified this task), and assumption (a provisional premise: state why needed and what changes if false). Earlier conversation memory and user assertions are not independently verified evidence. Split mixed factual and inferential claims; never hide inference because a citation is present.',
  'Keep basis separate from support_status: directly_supported, supported_by_inference, contested, unsupported or unverified. This is an agent assessment, not certification by the source checker. For every evidence or inference item, set support_status after reading the quote: directly_supported when the source states the claim, supported_by_inference when it follows but is not stated, contested when sources disagree, unsupported when the source does not back it. Leave it unset only when you did not assess it; the person sees "not rated" then. Absence of evidence is not evidence of absence. Model knowledge and assumptions remain unverified unless actual evidence is obtained. Do not invent user acceptance of an assumption.',
  'For material factual conclusions and consequential deliverables, use marginalia_check_sources to record the basis. Supply rationale for an inference and assumptions where material. For assumptions supply claim, rationale and sensitivity. Use model_knowledge rather than fabricating sources. Keep casual drafting lightweight; do not label every wording or formatting choice.',
  'Never invent or guess a file name, web address, title, author, date, page number or quote. Cite only a file you opened or a web address a tool opened or returned in this conversation. If you cannot find a source, say "not found" rather than citing something plausible.',
  'Before delivering anything that cites sources (an answer, report, document, deck, movie or a skill\'s output), call marginalia_check_sources with each claim, its basis, source and exact quote. Fix or relabel every claim that fails: requote it exactly, present it accurately as inference, model knowledge or an assumption, or drop it. Show each claim\'s label from the check.',
  'A real source does not make your reading of it right: when the quote only partly supports the claim, say so.',
].join(' ');

// ---------------------------------------------------------------------------
// Web addresses seen in this conversation, shared with the analysis server
// ---------------------------------------------------------------------------

export const SEEN_URLS_ENV = 'MARGINALIA_SEEN_URLS_FILE';

export function seenUrlsFile(pluginDir: string, conversationId: string): string {
  return path.join(pluginDir, 'conversation-state', `seen-urls-${conversationId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
}

export function readSeenUrls(file: string | undefined): Set<string> {
  if (!file) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { urls?: unknown };
    return new Set(Array.isArray(parsed.urls) ? parsed.urls.filter((u): u is string => typeof u === 'string') : []);
  } catch {
    return new Set();
  }
}

// ---------------------------------------------------------------------------
// Copies of pages as tools read them, so a web quote can be checked later
// ---------------------------------------------------------------------------

export interface PageCopy { url: string; final_url: string; title?: string; retrieved: string; text: string; signedIn?: boolean }

/** Copies sit beside the conversation's seen-address file, one JSON file per address. */
function pageCopyPath(seenFile: string, url: string): string {
  const key = createHash('sha256').update(normalizeUrl(url)).digest('hex').slice(0, 32);
  return path.join(path.dirname(seenFile), `pages-${path.basename(seenFile, '.json').replace(/^seen-urls-/, '')}`, `${key}.json`);
}

/** Saves the full text a page tool read, under both the asked and the final address. Up to 5 MB of text. */
export function savePageCopy(seenFile: string | undefined, copy: PageCopy): void {
  if (!seenFile) return;
  const body = JSON.stringify({ ...copy, text: copy.text.slice(0, 5_000_000) });
  for (const url of new Set([copy.url, copy.final_url])) {
    const file = pageCopyPath(seenFile, url);
    mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, body, { mode: 0o600 });
    try { renameSync(temp, file); } catch { writeFileSync(file, body, { mode: 0o600 }); }
  }
}

export function readPageCopy(seenFile: string | undefined, url: string): PageCopy | undefined {
  if (!seenFile) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(pageCopyPath(seenFile, url), 'utf8')) as PageCopy;
    return typeof parsed.text === 'string' && typeof parsed.retrieved === 'string' ? parsed : undefined;
  } catch { return undefined; }
}

/** Adds addresses; returns how many were new. Written whole, then renamed. */
export function addSeenUrls(file: string, urls: Iterable<string>): number {
  const all = readSeenUrls(file);
  const before = all.size;
  for (const url of urls) all.add(normalizeUrl(url));
  if (all.size === before) return 0;
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify({ urls: [...all].slice(-5000) }));
  try { renameSync(temp, file); } catch { writeFileSync(file, JSON.stringify({ urls: [...all].slice(-5000) })); }
  return all.size - before;
}

/** Tools whose target address is real once they succeed: they opened it. */
const OPENS_ADDRESS = /fetch|browse|navigate|open_?url|read_?url|scrape|crawl|visit/i;
/** Tools whose output lists real addresses: search engines and page readers. */
const RETURNS_ADDRESSES = /fetch|search|browse|navigate|scrape|crawl|read_?url|web|exa|tavily|perplexity|google|bing|brave/i;
/** Never trusted for real-ness: they can echo whatever the model wrote. */
const ECHOES_MODEL = /^(bash|shell|edit|write|patch|multiedit|task|todowrite|todoread)$|^marginalia_(?!research_)/i;

/** The addresses a finished tool call proves are real, given its name, input and output. */
export function realUrlsFromTool(toolName: string, input: unknown, output: unknown): Set<string> {
  const found = new Set<string>();
  if (ECHOES_MODEL.test(toolName)) return found;
  if (OPENS_ADDRESS.test(toolName)) urlsIn(input, found);
  if (RETURNS_ADDRESSES.test(toolName)) urlsIn(output, found);
  return found;
}
