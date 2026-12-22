import { workProviders } from './workProviders';
import { resolveAgentPaths } from './agentPaths';
import { extractJsonObject } from './grounding';
import { runFanOut, type FanOutOutcome, type FanOutTask } from './multiModelOrchestrator';
import { agentTeamRunOptions } from '../agent/teamRuntime';
import type { App } from 'obsidian';
import type { MarginaliaSettings, ModelRoleAssignment, ModelRolesConfig } from '../types';

/**
 * The Marginalia ADAPTER for the generator/challenger/adjudicator
 * adversarial pattern: "the plugin defines the workflow, the adapter knows
 * how to make it happen on a particular host." On Marginalia, that means
 * multiModelOrchestrator.ts's existing fan-out — independent OpenCode
 * sessions per role, which is the exact primitive this needed and already
 * had, from marginalia-summarize-corpus's map step.
 *
 * Fixed logic lives here. WHICH provider/model fills each role is a
 * ModelRolesConfig the CALLER supplies (types.ts) — this file never
 * hardcodes a vendor, matching "agent roles belong to the plugin, model
 * assignment belongs to host/user configuration."
 *
 * Candidates are labeled A/B to the adjudicator, never "Claude/GPT" — so
 * it reasons from the actual answer content, not brand identity. This is
 * the real implementation behind analyst-debate's simplified 3-role case
 * (full N-model debate_mode_service.py-style cross-react is still
 * unbuilt; this is the smaller, real version that actually ships).
 */

function requireRoleProvider(settings: MarginaliaSettings, role: keyof ModelRolesConfig, assignment: ModelRoleAssignment) {
  const provider = workProviders(settings).find((p) => p.id === assignment.providerId);
  if (!provider) {
    throw new Error(`The "${role}" role's provider ("${assignment.providerId}") is no longer configured — pick a current provider in the role picker.`);
  }
  if (!provider.models.includes(assignment.model)) {
    throw new Error(`The "${role}" role's model ("${assignment.model}") is no longer in provider "${provider.displayName || provider.id}"'s model list.`);
  }
  return provider;
}

export interface AdversarialWorkflowInput {
  /** The question, claim, or task to answer/evaluate — framed generically so this workflow isn't citation-specific (a caller doing citation-grounded work, like investigate, can still feed quoted evidence into `evidenceContext` and apply grounding.ts itself afterward). */
  task: string;
  /** Given to BOTH primary and challenger independently — "the challenger gets the original evidence independently, rather than only the primary's answer" is what makes this adversarial rather than just a self-critique pass. */
  evidenceContext?: string;
}

export interface AdjudicationResult {
  agreements: string[];
  materialDisagreements: string[];
  bestSupportedElements: string[];
  unsupportedElements: string[];
  missingEvidence: string[];
  remainingUncertainty: string[];
  recommendedSynthesis: string;
}

export interface AdversarialWorkflowResult {
  primaryAnswer: string | null;
  challengerAnswer: string | null;
  /** Null when the adjudicator step didn't run (primary/challenger failed) or didn't return parseable JSON — never a guessed/empty-shaped result standing in for a real one. */
  adjudication: AdjudicationResult | null;
  roles: ModelRolesConfig;
  quotaExhausted: boolean;
  primaryFailed: boolean;
  challengerFailed: boolean;
  adjudicatorFailed: boolean;
}

function buildCandidatePrompt(role: 'primary' | 'challenger', task: string, evidenceContext: string | undefined): string {
  const roleInstruction =
    role === 'challenger'
      ? 'You are independently evaluating this — you have not seen any other answer and will not see one. If the evidence plausibly supports a different reading or an important caveat exists, surface it; do not just validate the obvious interpretation for its own sake.'
      : 'Answer directly and specifically, grounded in the evidence given.';
  return [
    roleInstruction,
    '',
    `Task: ${task}`,
    evidenceContext ? `\nEvidence:\n${evidenceContext}` : '',
    '',
    'Return ONLY this JSON object, no other text:',
    '{"answer": "your full answer"}',
  ].join('\n');
}

function buildAdjudicatorPrompt(task: string, answerA: string, answerB: string, evidenceContext: string | undefined): string {
  return [
    `Task under evaluation: ${task}`,
    evidenceContext ? `\nOriginal evidence:\n${evidenceContext}` : '',
    '',
    'Two independent candidate answers to the SAME task, labeled only A and B — judge by content, not by guessing which model produced which.',
    '',
    `Candidate A:\n${answerA}`,
    '',
    `Candidate B:\n${answerB}`,
    '',
    'Compare them against the task and the evidence (not against each other\'s rhetoric). Return ONLY this JSON object, no other text:',
    '{"agreements": ["..."], "material_disagreements": ["..."], "best_supported_elements": ["..."],',
    ' "unsupported_elements": ["..."], "missing_evidence": ["..."], "remaining_uncertainty": ["..."],',
    ' "recommended_synthesis": "one direct, decision-useful synthesis, not a restatement of both candidates"}',
    '',
    'A material disagreement is a claim where the two candidates actually conflict, not a difference in emphasis or wording.',
    'An unsupported element is present in a candidate but not actually backed by the evidence given, regardless of how confidently it\'s stated.',
  ].join('\n');
}

export interface AdversarialWorkflowOptions {
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
}

export async function runAdversarialWorkflow(
  app: App,
  settings: MarginaliaSettings,
  roles: ModelRolesConfig,
  input: AdversarialWorkflowInput,
  options?: AdversarialWorkflowOptions,
): Promise<AdversarialWorkflowResult> {
  const primaryProvider = requireRoleProvider(settings, 'primary', roles.primary);
  const challengerProvider = requireRoleProvider(settings, 'challenger', roles.challenger);
  const adjudicatorProvider = requireRoleProvider(settings, 'adjudicator', roles.adjudicator);

  const paths = resolveAgentPaths(app);
  const fanOutOpts = {
    ...await agentTeamRunOptions(settings),
    vaultPath: paths.vaultPath,
    sessionDir: paths.sessionDir,
    analysisMcpServerPath: paths.analysisMcpServerPath,
    vaultOnlyTempFiles: settings.vaultOnlyTempFiles,
    permissionProfile: 'readOnly' as const,
    concurrency: 2,
    getOpenCodePathOverride: () => settings.agentRuntime.opencodePathOverride,
    getDebugLogging: () => settings.debugLogging,
    signal: options?.signal,
  };

  options?.onProgress?.('Primary and challenger answering independently…');
  const candidateTasks: FanOutTask[] = [
    { id: 'primary', provider: primaryProvider, model: roles.primary.model, prompt: buildCandidatePrompt('primary', input.task, input.evidenceContext) },
    { id: 'challenger', provider: challengerProvider, model: roles.challenger.model, prompt: buildCandidatePrompt('challenger', input.task, input.evidenceContext) },
  ];
  const candidateRun = await runFanOut(candidateTasks, fanOutOpts);
  candidateRun.cleanup(); // Short, single-task-pair exchange — nothing worth persisting beyond what parses into the result below.

  const byId = (id: string): FanOutOutcome | undefined => candidateRun.outcomes.find((o) => o.id === id);
  const primaryOutcome = byId('primary');
  const challengerOutcome = byId('challenger');
  const primaryParsed = primaryOutcome?.ok ? (extractJsonObject(primaryOutcome.text) as { answer?: string } | null) : null;
  const challengerParsed = challengerOutcome?.ok ? (extractJsonObject(challengerOutcome.text) as { answer?: string } | null) : null;

  const primaryAnswer = primaryParsed?.answer ?? null;
  const challengerAnswer = challengerParsed?.answer ?? null;
  const primaryFailed = !primaryOutcome?.ok || !primaryParsed;
  const challengerFailed = !challengerOutcome?.ok || !challengerParsed;

  if (candidateRun.quotaExhausted || (primaryFailed && challengerFailed)) {
    return {
      primaryAnswer,
      challengerAnswer,
      adjudication: null,
      roles,
      quotaExhausted: candidateRun.quotaExhausted,
      primaryFailed,
      challengerFailed,
      adjudicatorFailed: true,
    };
  }

  // Adjudication still runs on a single surviving candidate — "compare
  // against the task and evidence" degrades gracefully to "evaluate the
  // one answer against the task and evidence" rather than being skipped
  // outright just because one side failed.
  options?.onProgress?.('Adjudicating…');
  const adjudicatorRun = await runFanOut(
    [
      {
        id: 'adjudicator',
        provider: adjudicatorProvider,
        model: roles.adjudicator.model,
        prompt: buildAdjudicatorPrompt(input.task, primaryAnswer ?? '(no answer — this candidate failed)', challengerAnswer ?? '(no answer — this candidate failed)', input.evidenceContext),
      },
    ],
    fanOutOpts,
  );
  adjudicatorRun.cleanup();

  const adjudicatorOutcome = adjudicatorRun.outcomes[0];
  const adjudicatorParsed = adjudicatorOutcome?.ok
    ? (extractJsonObject(adjudicatorOutcome.text) as {
        agreements?: string[];
        material_disagreements?: string[];
        best_supported_elements?: string[];
        unsupported_elements?: string[];
        missing_evidence?: string[];
        remaining_uncertainty?: string[];
        recommended_synthesis?: string;
      } | null)
    : null;

  const adjudication: AdjudicationResult | null = adjudicatorParsed
    ? {
        agreements: adjudicatorParsed.agreements ?? [],
        materialDisagreements: adjudicatorParsed.material_disagreements ?? [],
        bestSupportedElements: adjudicatorParsed.best_supported_elements ?? [],
        unsupportedElements: adjudicatorParsed.unsupported_elements ?? [],
        missingEvidence: adjudicatorParsed.missing_evidence ?? [],
        remainingUncertainty: adjudicatorParsed.remaining_uncertainty ?? [],
        recommendedSynthesis: adjudicatorParsed.recommended_synthesis ?? '',
      }
    : null;

  return {
    primaryAnswer,
    challengerAnswer,
    adjudication,
    roles,
    quotaExhausted: adjudicatorRun.quotaExhausted,
    primaryFailed,
    challengerFailed,
    adjudicatorFailed: !adjudication,
  };
}
