import { hasProFeature } from '../license/gate';
import { agentTeamRunOptions } from '../agent/teamRuntime';
import { agentTeamRunKey } from '../agent/team';
import path from 'path';
import type { App } from 'obsidian';
import { resolveAgentPaths } from '../agent/agentPaths';
import { checkCitation, extractJsonObject } from '../agent/grounding';
import { runFanOut, type FanOutTask } from '../agent/multiModelOrchestrator';
import { openRunDatabase } from '../agent/runDatabase';
import type { Block, IssueBlock, ReportSpec } from '../agent/viz/viz';
import type { MarginaliaSettings } from '../types';
import { confirmBeforeRun } from './confirmModal';
import { humanize, openSkillReport, shortTitle } from './skillReport';
import { requirePrimaryModel } from './validate';

/**
 * marginalia-investigate: ragamuffin's Equilibrium engine, single-model
 * (no multi-model fan-out — that's marginalia-debate's job, not yet wired
 * to a command). Each round is one real OpenCode turn with full read-only
 * tool access (grep/glob/read), so the model genuinely searches the vault
 * each round rather than answering from what it already said.
 *
 * Saturation is code-computed, not self-reported: a round only counts as
 * adding material evidence if it cites a (source, quote) pair not already
 * seen in an EARLIER round — matches equilibrium/engine.py's
 * diff_states-driven decision, never a model's own "I found new evidence"
 * claim. Every citation is grounding-checked the same way reground-
 * citations checks one, and recorded to the SAME on-disk database
 * (runDatabase.ts) summarize-corpus and reground-citations write to — this
 * is what makes mostCitedSources() a genuinely cross-SKILL ranking, not
 * just cross-run-of-this-one-skill.
 *
 * Resumable the same way summarize-corpus is: each round is a fan-out task
 * (id "round-N"); an interrupted run (crash, quota exhaustion, user
 * cancel) picks up at the next un-done round on its next identical
 * invocation, not round 1.
 */

/** Investigate's full depth; the free edition runs one round (research_deep is a Pro feature). */
const FULL_ROUNDS = 4;
/** Two consecutive rounds with nothing new is the stop signal — matches equilibrium/engine.py's consecutive_no_yield threshold. */
const NO_YIELD_ROUNDS_TO_STOP = 2;

interface RoundCitation {
  sourcePath: string;
  claim: string;
  quotedText: string;
}

interface RoundResult {
  answer: string;
  verdict: 'confirmed' | 'partially_confirmed' | 'not_confirmed';
  citations: RoundCitation[];
}

function citationKey(c: RoundCitation): string {
  return `${c.sourcePath}::${c.quotedText.trim().toLowerCase()}`;
}

function buildRoundPrompt(question: string, roundNumber: number, priorAnswer: string | null): string {
  return [
    `Question under investigation: ${question}`,
    '',
    `This is round ${roundNumber}. Search this vault (grep/glob/read — you have real read access) for evidence bearing on`,
    'the question. Read actual files; do not answer from assumption.',
    '',
    priorAnswer
      ? `Prior round's answer (revise it in light of anything new you find this round, or restate it if nothing changed):\n${priorAnswer}`
      : 'This is the first round — there is no prior answer yet.',
    '',
    'Return ONLY this JSON object, no other text:',
    '{"answer": "your current best answer, citing sources inline like (path/to/file.md)",',
    ' "verdict": "confirmed"|"partially_confirmed"|"not_confirmed",',
    ' "citations": [{"sourcePath": "vault-relative path", "claim": "the specific claim this supports", "quotedText": "exact verbatim quote from that file"}]}',
    '',
    'Every citation must be a real file you actually read this round and a real verbatim quote from it — not a quote from',
    'memory of an earlier round. If you find nothing new this round, return the same citations as before plus any new ones;',
    'do not drop evidence from earlier rounds just because this prompt does not show it to you again.',
  ].join('\n');
}

/** One distinct (source, quote) pair across all rounds, with its latest grounding check. */
interface EvidenceRow {
  sourcePath: string;
  claim: string;
  quotedText: string;
  firstRound: number;
  grounded: boolean;
  reason?: string;
}

export interface InvestigateOutcome {
  status: string;
  verdict?: RoundResult['verdict'];
  answer?: string;
  roundsRun: number;
  limits: string[];
  evidence: EvidenceRow[];
  ranking: { sourcePath: string; draftCount: number }[];
}

const VERDICT_ALERT = new Set(['not_confirmed']);

/**
 * Investigate's report, laid out like the review-coordination report:
 * status first, the answer, then the evidence grouped by source with each
 * quote beside the claim it supports, and the exact check table last.
 */
export function buildInvestigateReport(question: string, model: string, outcome: InvestigateOutcome): ReportSpec {
  const unverified = outcome.evidence.filter((e) => !e.grounded);
  const sources = [...new Set(outcome.evidence.map((e) => e.sourcePath))];
  const rounds = `${outcome.roundsRun} round${outcome.roundsRun === 1 ? '' : 's'}`;

  const bySource = new Map<string, EvidenceRow[]>();
  for (const row of outcome.evidence) bySource.set(row.sourcePath, [...(bySource.get(row.sourcePath) ?? []), row]);
  const sourceIssues: IssueBlock[] = [...bySource.entries()]
    .sort(([, a], [, b]) => b.filter((r) => !r.grounded).length - a.filter((r) => !r.grounded).length || b.length - a.length)
    .map(([sourcePath, rows]) => {
      const missing = rows.filter((r) => !r.grounded).length;
      return {
        kind: 'issue',
        heading: sourcePath,
        tags: [`${rows.length} quote${rows.length === 1 ? '' : 's'}`],
        status: missing ? `${missing} not found` : 'All found',
        alert: missing > 0,
        quotesLabel: 'Quoted evidence and the claim it supports',
        quotes: rows.map((r) => ({
          text: r.quotedText,
          cite: sourcePath,
          href: `../${sourcePath}`,
          ref: `Round ${r.firstRound}`,
          where: `Supports: ${r.claim}`,
          flag: r.grounded ? undefined : 'Not found in source',
        })),
      };
    });
  if (sourceIssues.length) sourceIssues[0].open = true;

  const blocks: Block[] = [];
  if (outcome.answer) {
    blocks.push({
      kind: 'section',
      heading: 'Answer',
      lede: `Written by ${model} after reading the vault. Check the quoted evidence below before relying on it.`,
      blocks: [{ kind: 'note', label: outcome.verdict ? humanize(outcome.verdict) : 'Current answer', text: outcome.answer }],
    });
  }
  if (sourceIssues.length) {
    blocks.push({
      kind: 'section',
      heading: 'Evidence by source',
      lede: unverified.length
        ? 'Sources with quotes that could not be found in the file come first. Open a source to check it.'
        : 'Every quote was found in its source file. Open a source to read the surrounding text.',
      blocks: sourceIssues,
    });
  }
  const supporting: Block[] = [];
  if (outcome.evidence.length) {
    const rows = outcome.evidence.map((e) => ({ round: e.firstRound, source: e.sourcePath, claim: e.claim, quote: e.quotedText, check: e.grounded ? 'Yes' : `No: ${e.reason ?? 'not found'}` }));
    supporting.push({
      kind: 'figure',
      wide: true,
      spec: {
        type: 'table',
        title: 'Every quote checked against its source',
        columns: [
          { key: 'round', label: 'Round' },
          { key: 'source', label: 'Source' },
          { key: 'claim', label: 'Claim' },
          { key: 'quote', label: 'Quote' },
          { key: 'check', label: 'Found in source' },
        ],
        rows,
        maxRows: rows.length,
      },
    });
  }
  if (outcome.ranking.length) {
    supporting.push({
      kind: 'figure',
      spec: {
        type: 'table',
        title: 'Most-cited sources across all research runs in this vault',
        subtitle: 'Counts every Investigate, Reground citations and Summarize corpus run, not only this one',
        columns: [{ key: 'source', label: 'Source' }, { key: 'count', label: 'Questions or drafts citing it' }],
        rows: outcome.ranking.map((r) => ({ source: r.sourcePath, count: r.draftCount })),
      },
    });
  }
  if (supporting.length) blocks.push({ kind: 'section', heading: 'Supporting detail', blocks: [{ kind: 'details', summary: 'Show every citation check', blocks: supporting }] });

  return {
    title: shortTitle(question),
    subtitle: `Investigation · ${outcome.status}${outcome.verdict && VERDICT_ALERT.has(outcome.verdict) ? ': the evidence found does not support it' : ''}`,
    glance: [
      { label: 'Rounds run', value: outcome.roundsRun },
      { label: 'Quotes checked', value: outcome.evidence.length },
      { label: 'Sources cited', value: sources.length },
      { label: 'Quotes not found in source', value: unverified.length, ...(unverified.length ? { tone: 'alert' as const } : {}) },
    ],
    checks: [
      ...(unverified.length
        ? [{ level: 'check', text: `${unverified.length} of ${outcome.evidence.length} quotes could not be found in their source's current text.`, action: 'Open those sources before relying on the claims they support.' }]
        : []),
      ...outcome.limits.map((text) => ({ level: 'info', text })),
    ],
    blocks,
    source: `Question: ${question} · ${rounds} with ${model}, read-only vault search`,
    footnote: 'The answer is model-written; quotes are checked against file text by code',
  };
}

export interface InvestigateHandle {
  cancel: () => void;
}

export interface InvestigateOptions {
  onProgress?: (message: string) => void;
  onHandle?: (handle: InvestigateHandle) => void;
}

export async function runInvestigate(app: App, settings: MarginaliaSettings, question: string, options?: InvestigateOptions): Promise<void> {
  const onProgress = options?.onProgress;
  const MAX_ROUNDS = hasProFeature('research_deep') ? FULL_ROUNDS : 1;
  const abortController = new AbortController();
  options?.onHandle?.({ cancel: () => abortController.abort() });

  const { provider, model } = requirePrimaryModel(settings);
  const paths = resolveAgentPaths(app);
  const db = await openRunDatabase(paths.vaultPath, path.join(paths.pluginDir, 'sql-wasm.wasm'));
  const finish = async (outcome: InvestigateOutcome): Promise<void> => {
    db.close();
    await openSkillReport(app, buildInvestigateReport(question, model, outcome), `Investigate-${question}`);
  };

  const { runId, isResume, doneTasks } = db.startOrResumeRun('investigate', question + agentTeamRunKey(settings));
  const alreadyDoneRounds = [...doneTasks.entries()].filter(([, t]) => t.status === 'done').length;

  const proceed = await confirmBeforeRun(
    app,
    'Investigate',
    isResume
      ? `Resuming a previous investigation — ${alreadyDoneRounds} round(s) already completed. This will run up to ${MAX_ROUNDS - alreadyDoneRounds} more round(s) using "${model}". Continue?`
      : `This will run up to ${MAX_ROUNDS} rounds using "${model}", stopping early if two rounds in a row add no new evidence. Continue?`,
  );
  if (!proceed) {
    onProgress?.('Cancelled before any model call ran.');
    db.close();
    return;
  }

  const fanOutOpts = {
    ...await agentTeamRunOptions(settings),
    vaultPath: paths.vaultPath,
    sessionDir: paths.sessionDir,
    analysisMcpServerPath: paths.analysisMcpServerPath,
    vaultOnlyTempFiles: settings.vaultOnlyTempFiles,
    permissionProfile: 'readOnly' as const,
    concurrency: 1, // Rounds are sequential by construction — each one needs the prior round's answer.
    getOpenCodePathOverride: () => settings.agentRuntime.opencodePathOverride,
    getDebugLogging: () => settings.debugLogging,
    signal: abortController.signal,
    resume: { db, runId, doneTasks },
  };

  const seenCitationKeys = new Set<string>();
  // Pre-seed from already-resumed rounds so round N+1's "is this new"
  // comparison is correct even when rounds 1..N were skipped entirely
  // (resumed from cache) in this very invocation.
  for (const [, resumedTask] of doneTasks) {
    if (resumedTask.status !== 'done' || !resumedTask.resultJson) continue;
    const parsed = extractJsonObject(resumedTask.resultJson) as RoundResult | null;
    for (const c of parsed?.citations ?? []) seenCitationKeys.add(citationKey(c));
  }

  let priorAnswer: string | null = null;
  let lastRound: RoundResult | null = null;
  let consecutiveNoYield = 0;
  let roundsRun = 0;
  let stopReason: 'saturated' | 'budget' | 'quota' | 'cancelled' | 'extraction_failed' = 'budget';
  const evidence = new Map<string, EvidenceRow>();

  for (let roundNumber = 1; roundNumber <= MAX_ROUNDS; roundNumber++) {
    const taskId = `round-${roundNumber}`;
    const resumedRound = doneTasks.get(taskId);
    let roundText: string;

    if (resumedRound?.status === 'done' && resumedRound.resultJson) {
      roundText = resumedRound.resultJson;
      onProgress?.(`Round ${roundNumber} of ${MAX_ROUNDS} (resumed from a prior attempt)…`);
    } else {
      onProgress?.(`Round ${roundNumber} of ${MAX_ROUNDS}…`);
      const task: FanOutTask = { id: taskId, provider, model, prompt: buildRoundPrompt(question, roundNumber, priorAnswer) };
      const run = await runFanOut([task], fanOutOpts);

      if (run.quotaExhausted) {
        stopReason = 'quota';
        break;
      }
      if (abortController.signal.aborted) {
        stopReason = 'cancelled';
        break;
      }
      const outcome = run.outcomes[0];
      if (!outcome.ok) {
        stopReason = 'extraction_failed';
        break;
      }
      roundText = outcome.text;
    }

    roundsRun++;
    const parsed = extractJsonObject(roundText) as RoundResult | null;
    if (!parsed || !Array.isArray(parsed.citations)) {
      stopReason = 'extraction_failed';
      break;
    }
    lastRound = parsed;
    priorAnswer = parsed.answer;

    let newThisRound = 0;
    for (const citation of parsed.citations) {
      const key = citationKey(citation);
      if (!seenCitationKeys.has(key)) {
        newThisRound++;
        seenCitationKeys.add(key);
      }
    }

    // Grounding check every citation this round, not just new ones —
    // cheap (no model call), and a citation that silently stopped being
    // grounded between rounds (source file edited mid-investigation) is
    // exactly the kind of thing a self-report would never catch.
    for (const citation of parsed.citations) {
      const sourceFile = app.vault.getFileByPath(citation.sourcePath);
      const sourceText = sourceFile ? await app.vault.read(sourceFile) : '';
      const key = citationKey(citation);
      const check = checkCitation({ citationId: key, claim: citation.claim, quotedText: citation.quotedText, sourceText });
      // One row per distinct quote; a later round's check replaces an earlier one.
      evidence.set(key, {
        sourcePath: citation.sourcePath,
        claim: citation.claim,
        quotedText: citation.quotedText,
        firstRound: evidence.get(key)?.firstRound ?? roundNumber,
        grounded: check.grounded,
        reason: check.grounded ? undefined : check.reason,
      });
      db.recordCitationCheck(runId, question, citation.sourcePath, citation.claim, citation.quotedText, check.grounded, check.reason);
    }

    if (newThisRound === 0 && roundNumber > 1) consecutiveNoYield++;
    else consecutiveNoYield = 0;

    if (consecutiveNoYield >= NO_YIELD_ROUNDS_TO_STOP) {
      stopReason = 'saturated';
      break;
    }
  }

  const base = { verdict: lastRound?.verdict, answer: lastRound?.answer, roundsRun, evidence: [...evidence.values()], ranking: [] as InvestigateOutcome['ranking'] };

  if (stopReason === 'quota') {
    db.markRunStatus(runId, 'paused_quota');
    return finish({
      ...base,
      status: `Paused after ${roundsRun} round(s): provider quota or rate limit reached`,
      limits: ['Stopped to avoid spending more calls against an exhausted quota. Run the same question again once the quota resets; it resumes from the next round.'],
    });
  }
  if (stopReason === 'cancelled') {
    db.markRunStatus(runId, 'cancelled');
    return finish({
      ...base,
      status: `Cancelled after ${roundsRun} round(s)`,
      limits: ['Cancelled partway through. Completed rounds are saved; run the same question again to resume.'],
    });
  }
  if (stopReason === 'extraction_failed' && !lastRound) {
    db.markRunStatus(runId, 'failed');
    return finish({
      ...base,
      status: `Failed on round ${roundsRun + 1}`,
      limits: ['The model turn for this round failed or did not return usable JSON, and no earlier round completed, so there is nothing to report.'],
    });
  }

  db.markRunStatus(runId, 'completed');

  return finish({
    ...base,
    status: `${humanize(lastRound?.verdict ?? 'unknown')} after ${roundsRun} round${roundsRun === 1 ? '' : 's'}`,
    ranking: db.mostCitedSources(10),
    limits: [
      stopReason === 'saturated'
        ? `Stopped after ${roundsRun} round(s): ${NO_YIELD_ROUNDS_TO_STOP} rounds in a row added no new evidence.`
        : stopReason === 'budget'
          ? `Reached the ${MAX_ROUNDS}-round limit. This may not be a settled conclusion; the round cap stopped it.`
          : `Stopped early on round ${roundsRun + 1}: the model turn did not return usable JSON. The ${roundsRun} earlier round(s) are reflected here.`,
    ],
  });
}
