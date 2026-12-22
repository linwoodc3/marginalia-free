import { agentTeamRunOptions } from '../agent/teamRuntime';
import { normalizePath, TFile, type App } from 'obsidian';
import path from 'path';
import { resolveAgentPaths } from '../agent/agentPaths';
import { checkCitations, extractJsonObject, type CitationCheckInput } from '../agent/grounding';
import { runFanOut } from '../agent/multiModelOrchestrator';
import { openRunDatabase } from '../agent/runDatabase';
import { openMarginaliaPreview, type Finding } from '../previewView';
import type { MarginaliaSettings } from '../types';
import { requirePrimaryModel } from './validate';

/**
 * marginalia-reground-citations: re-verify that every claim in an EXISTING
 * note that cites another vault file is still backed by text actually
 * present in that file right now — ragamuffin's equilibrium/challenge.py
 * grounding gate, applied to a finished draft instead of a live research
 * round. Distinct from view.ts's buildRegroundingGuidance, which only tells
 * a resumed chat session how much time has passed — this re-reads the
 * cited files themselves and checks the quote, it doesn't just warn.
 *
 * No vector DB and no persisted evidence ledger exist here (unlike
 * ragamuffin), so "the source" is whatever the cited vault file currently
 * contains, read fresh via app.vault — this is live re-verification
 * against the vault as it is right now, not a check against a frozen
 * snapshot from when the citation was first written.
 *
 * Renders through the EXISTING "findings" preview (previewView.ts) rather
 * than a bespoke panel: a per-citation grounded/ungrounded check IS a
 * conformance finding in that panel's own vocabulary (pass/fail + a
 * standard + evidence), so this gets Dismiss, "Draft a fix", round-over-
 * round comparison, and Save as Word doc for free.
 */

interface ExtractedCitation {
  claim: string;
  citedPathHint: string;
  quotedText: string;
}

type CitedFileResolution =
  | { kind: 'found'; file: TFile }
  | { kind: 'ambiguous'; candidates: TFile[] }
  | { kind: 'not_found' };

/**
 * A basename match across multiple vault folders used to resolve to
 * `candidates[0]` — an arbitrary pick with no signal it was arbitrary.
 * That is the worst kind of bug for a trust-dependent check: it would
 * silently verify a citation against the WRONG file and report "verified"
 * with no indication anything was ambiguous. Ambiguity is now its own
 * outcome, surfaced as a finding the user must resolve themselves, never
 * silently guessed.
 */
function resolveCitedFile(app: App, hint: string, sourcePath: string): CitedFileResolution {
  const trimmed = hint.trim();
  if (!trimmed) return { kind: 'not_found' };

  const linkDest = app.metadataCache.getFirstLinkpathDest(trimmed, sourcePath);
  if (linkDest) return { kind: 'found', file: linkDest };

  const direct = app.vault.getAbstractFileByPath(normalizePath(trimmed));
  if (direct instanceof TFile) return { kind: 'found', file: direct };

  const basename = trimmed.replace(/\.[a-zA-Z0-9]+$/, '').toLowerCase();
  const candidates = app.vault.getFiles().filter((f) => f.basename.toLowerCase() === basename);
  if (candidates.length === 0) return { kind: 'not_found' };
  if (candidates.length === 1) return { kind: 'found', file: candidates[0] };
  return { kind: 'ambiguous', candidates };
}

function buildExtractionPrompt(draftText: string): string {
  return [
    'Read the draft below. List every claim that cites another source — an inline [[wikilink]], a markdown link, a',
    'footnote, or a plain parenthetical like "(see notes/foo.md)" — along with the exact text the draft implies came',
    'from that source, if it quotes or closely paraphrases one.',
    '',
    'For each one, output: claim (the sentence making the claim, verbatim from the draft), citedPathHint (the file',
    'name or path as referenced in the draft, exactly as written there), quotedText (the exact quoted/paraphrased',
    "text the claim rests on — empty string if the claim merely links a source without quoting it).",
    '',
    'Return ONLY this JSON object, no other text:',
    '{"citations": [{"claim": "...", "citedPathHint": "...", "quotedText": "..."}]}',
    '',
    'If the draft has no citations at all, return {"citations": []}. Do not invent a citation that is not actually',
    'present in the draft text below.',
    '',
    '--- DRAFT ---',
    draftText,
  ].join('\n');
}

const STANDARD = "Citation is grounded in the cited source's current text";
const SOURCE = "Marginalia's own text-match check against the cited file, read just now — not an external authority";

/** Rough chars-to-tokens guess (4:1), not exact — only used to decide whether to warn, never to truncate or silently drop content. */
const LARGE_DRAFT_WARNING_CHARS = 60_000;

export async function runRegroundCitations(app: App, settings: MarginaliaSettings, file: TFile): Promise<void> {
  const { provider, model } = requirePrimaryModel(settings);
  const draftText = await app.vault.read(file);
  const paths = resolveAgentPaths(app);
  const sizeWarning =
    draftText.length > LARGE_DRAFT_WARNING_CHARS
      ? `This note is large (${draftText.length.toLocaleString()} characters) — citation extraction runs as a single model turn with no chunking yet, so citations near the end of a very long note are more likely to be missed than a false negative on any one check actually found.`
      : null;

  const run = await runFanOut(
    [{ id: 'extract', provider, model, prompt: buildExtractionPrompt(draftText) }],
    {
      ...await agentTeamRunOptions(settings),
      vaultPath: paths.vaultPath,
      sessionDir: paths.sessionDir,
      analysisMcpServerPath: paths.analysisMcpServerPath,
      vaultOnlyTempFiles: settings.vaultOnlyTempFiles,
      permissionProfile: 'readOnly',
      getOpenCodePathOverride: () => settings.agentRuntime.opencodePathOverride,
      getDebugLogging: () => settings.debugLogging,
    },
  );

  const outcome = run.outcomes[0];
  if (!outcome.ok) {
    run.cleanup();
    throw new Error(outcome.error || 'The extraction turn produced no result.');
  }

  const parsed = extractJsonObject(outcome.text) as { citations?: ExtractedCitation[] } | null;
  run.cleanup(); // Single extraction call — nothing left worth keeping once parsed, unlike summarize-corpus's many-file exchange.

  // No multi-task resume needed here (one extraction call, not a fan-out)
  // — this just records each citation check into the SAME on-disk
  // database summarize-corpus and (eventually) investigate write to, so
  // "which source is cited across the most drafts" spans every skill, not
  // just one.
  const db = await openRunDatabase(paths.vaultPath, path.join(paths.pluginDir, 'sql-wasm.wasm'));
  const { runId } = db.startOrResumeRun('reground-citations', file.path);

  const findings: Finding[] = [];
  if (sizeWarning) {
    findings.push({ id: 'reground-size-warning', testType: 'conformance', standard: 'Document size vs. single-turn extraction', source: SOURCE, status: 'open', detail: sizeWarning });
  }

  // Distinct from "the draft genuinely has no citations" — extraction
  // returning unparseable JSON must never be silently read as a clean
  // result. See buildExtractionPrompt: the model is told to return
  // {"citations": []} explicitly for a citation-free draft, so a non-array
  // `parsed` here means the turn itself failed to follow the contract.
  if (parsed === null || !Array.isArray(parsed.citations)) {
    findings.push({
      id: 'reground-extraction-failed',
      testType: 'execution',
      standard: 'Citation extraction must return valid, parseable JSON',
      source: SOURCE,
      status: 'fail',
      detail: `The model's citation-extraction turn did not return parseable JSON — no citations could be checked. Raw response started with: "${outcome.text.slice(0, 200)}${outcome.text.length > 200 ? '…' : ''}"`,
    });
    db.markRunStatus(runId, 'failed');
    db.close();
    await openMarginaliaPreview(app, { kind: 'findings', findings, title: `Reground: ${file.basename}` });
    return;
  }

  const extracted = parsed.citations;
  for (let i = 0; i < extracted.length; i++) {
    const item = extracted[i];
    const resolution = resolveCitedFile(app, item.citedPathHint, file.path);

    if (resolution.kind === 'not_found') {
      findings.push({
        id: `reground-${i}`,
        testType: 'conformance',
        standard: STANDARD,
        source: SOURCE,
        status: 'fail',
        detail: `Could not find "${item.citedPathHint || '(no source given)'}" in the vault anymore — it may have been renamed, moved, or deleted.`,
        blockRef: item.claim,
      });
      continue;
    }

    if (resolution.kind === 'ambiguous') {
      findings.push({
        id: `reground-${i}`,
        testType: 'conformance',
        standard: STANDARD,
        source: SOURCE,
        status: 'open',
        detail: `"${item.citedPathHint}" matches ${resolution.candidates.length} different files in the vault (same filename, different folders) — Marginalia cannot tell which one this citation means, so it was NOT checked. Rename one of them, or cite the full path, to resolve.`,
        blockRef: item.claim,
        blockRefTable: [['Candidate files'], ...resolution.candidates.map((f) => [f.path])],
      });
      continue;
    }

    const citedFile = resolution.file;
    const sourceText = await app.vault.read(citedFile);
    const input: CitationCheckInput = { citationId: `reground-${i}`, claim: item.claim, quotedText: item.quotedText, sourceText };
    const [result] = checkCitations([input]);
    findings.push({
      id: `reground-${i}`,
      testType: 'conformance',
      standard: STANDARD,
      source: SOURCE,
      status: result.grounded ? 'pass' : 'fail',
      detail: result.reason,
      blockRef: item.claim,
      sourceExcerpt: result.matchedExcerpt,
      sourcePath: path.join(paths.vaultPath, citedFile.path),
    });
    db.recordCitationCheck(runId, file.path, citedFile.path, item.claim, item.quotedText, result.grounded, result.reason);
  }

  db.markRunStatus(runId, 'completed');
  db.close();
  await openMarginaliaPreview(app, { kind: 'findings', findings, title: `Reground: ${file.basename}` });
}
