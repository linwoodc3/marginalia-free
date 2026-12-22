import type { App } from 'obsidian';
import { runAdversarialWorkflow, type AdversarialWorkflowResult } from '../agent/adversarialWorkflow';
import type { Block, IssueBlock, ReportSpec } from '../agent/viz/viz';
import type { MarginaliaSettings, ModelRolesConfig } from '../types';
import { confirmBeforeRun } from './confirmModal';
import { plainText, openSkillReport, shortTitle } from './skillReport';

/**
 * marginalia-debate's real implementation — the generator/challenger/
 * adjudicator adversarial workflow (adversarialWorkflow.ts), not full
 * N-model cross-react (debate_mode_service.py's complete pattern is still
 * unbuilt). This is the smaller, real version that actually ships: two
 * independent candidates, one adjudicator, roles configurable per-run.
 */

function roleLabel(settings: MarginaliaSettings, roles: ModelRolesConfig, role: keyof ModelRolesConfig): string {
  const assignment = roles[role];
  const provider = settings.providers.find((p) => p.id === assignment.providerId);
  return `${provider?.displayName || assignment.providerId}/${assignment.model}`;
}

export interface DebateHandle {
  cancel: () => void;
}

export interface DebateOptions {
  onProgress?: (message: string) => void;
  onHandle?: (handle: DebateHandle) => void;
}

type DebateResult = AdversarialWorkflowResult;

/**
 * Debate's report, laid out like the review-coordination report: status
 * first, the adjudicator's proposal (labelled as a proposal, not a
 * decision), each material disagreement as an issue for the reader's
 * judgment, then the exact evidence ledger and both candidate answers.
 */
export function buildDebateReport(task: string, evidenceContext: string, labels: Record<keyof ModelRolesConfig, string>, sameModel: boolean, result: DebateResult): ReportSpec {
  const a = result.adjudication;
  const disagreements = a?.materialDisagreements ?? [];
  const failures = [
    result.quotaExhausted ? 'Stopped early: a provider quota or rate limit was hit. Run this again once it resets.' : '',
    result.primaryFailed ? 'The primary model did not produce a usable answer.' : '',
    result.challengerFailed ? 'The challenger model did not produce a usable answer.' : '',
    result.adjudicatorFailed && !result.quotaExhausted ? 'The adjudicator did not produce a usable comparison.' : '',
  ].filter(Boolean);

  const issues: IssueBlock[] = disagreements.map((d, i) => ({
    kind: 'issue',
    heading: shortTitle(plainText(d), 120),
    tags: ['Primary vs challenger'],
    status: 'Needs your judgment',
    alert: true,
    // Only repeat the text when the heading had to be shortened.
    explanation: shortTitle(plainText(d), 120) === plainText(d) ? undefined : plainText(d),
    decision: 'Pending. Decide which answer the evidence supports, or what evidence would settle it.',
    open: i === 0,
  }));

  const ledger: { finding: string; standing: string }[] = [
    ...(a?.unsupportedElements ?? []).map((x) => ({ finding: x, standing: 'Not supported by the evidence' })),
    ...(a?.missingEvidence ?? []).map((x) => ({ finding: x, standing: 'Missing evidence' })),
    ...(a?.remainingUncertainty ?? []).map((x) => ({ finding: x, standing: 'Still uncertain' })),
    ...(a?.bestSupportedElements ?? []).map((x) => ({ finding: x, standing: 'Best supported' })),
    ...(a?.agreements ?? []).map((x) => ({ finding: x, standing: 'Both models agree' })),
  ].map((r) => ({ finding: plainText(r.finding), standing: r.standing }));

  const blocks: Block[] = [];
  if (a?.recommendedSynthesis) {
    blocks.push({
      kind: 'section',
      heading: 'Proposed answer',
      lede: `The adjudicator (${labels.adjudicator}) compared both answers and proposes this synthesis. It is a proposal for you to accept or change, not a decision.`,
      blocks: [{ kind: 'note', label: 'Proposed synthesis', text: plainText(a.recommendedSynthesis) }],
    });
  }
  if (issues.length) {
    blocks.push({
      kind: 'section',
      heading: `Where the two answers disagree (${issues.length})`,
      lede: 'Each disagreement the adjudicator judged material. Open one at a time.',
      blocks: issues,
    });
  }
  if (ledger.length) {
    blocks.push({
      kind: 'section',
      heading: 'How each point stands',
      lede: 'What the adjudicator found unsupported, missing or uncertain comes first.',
      blocks: [{
        kind: 'figure',
        wide: true,
        spec: {
          type: 'table',
          columns: [{ key: 'standing', label: 'Standing' }, { key: 'finding', label: 'Point' }],
          rows: ledger,
          maxRows: ledger.length,
        },
      }],
    });
  }
  const answers: Block[] = [];
  if (result.primaryAnswer) answers.push({ kind: 'note', label: `Primary · ${labels.primary}`, text: plainText(result.primaryAnswer) });
  if (result.challengerAnswer) answers.push({ kind: 'note', label: `Challenger · ${labels.challenger}`, text: plainText(result.challengerAnswer) });
  if (evidenceContext.trim()) answers.push({ kind: 'note', label: 'Evidence given to all three models', text: evidenceContext.trim() });
  if (answers.length) {
    blocks.push({ kind: 'section', heading: 'Supporting detail', blocks: [{ kind: 'details', summary: 'Show both answers and the evidence they were given', blocks: answers }] });
  }

  return {
    title: shortTitle(task),
    subtitle: `Debate · primary ${labels.primary}, challenger ${labels.challenger}, adjudicator ${labels.adjudicator}`,
    glance: [
      { label: 'Material disagreements', value: disagreements.length, ...(disagreements.length ? { tone: 'alert' as const } : {}) },
      { label: 'Unsupported points', value: a?.unsupportedElements.length ?? 0 },
      { label: 'Missing evidence', value: a?.missingEvidence.length ?? 0 },
      { label: 'Points both models agree on', value: a?.agreements.length ?? 0 },
    ],
    checks: [
      ...failures.map((text) => ({ level: 'check', text })),
      ...(sameModel ? [{ level: 'info', text: 'All three roles used the same model. The sessions were independent, but there was no cross-model diversity.' }] : []),
      { level: 'info', text: 'Agreement between the two answers does not show they are correct; check the evidence behind each point.' },
    ],
    blocks,
    source: `Task: ${task}`,
    footnote: 'Answers and the comparison are model-written',
  };
}

export async function runDebate(
  app: App,
  settings: MarginaliaSettings,
  task: string,
  evidenceContext: string,
  roles: ModelRolesConfig,
  options?: DebateOptions,
): Promise<void> {
  const abortController = new AbortController();
  options?.onHandle?.({ cancel: () => abortController.abort() });

  const sameModelAllRoles =
    roles.primary.providerId === roles.challenger.providerId &&
    roles.primary.model === roles.challenger.model &&
    roles.primary.providerId === roles.adjudicator.providerId &&
    roles.primary.model === roles.adjudicator.model;

  const labels = {
    primary: roleLabel(settings, roles, 'primary'),
    challenger: roleLabel(settings, roles, 'challenger'),
    adjudicator: roleLabel(settings, roles, 'adjudicator'),
  };

  const proceed = await confirmBeforeRun(
    app,
    'Debate',
    `This will make 3 model calls: primary (${labels.primary}), challenger (${labels.challenger}), adjudicator (${labels.adjudicator}).` +
      (sameModelAllRoles ? ' All three roles use the same model — sessions are still fully independent, but there is no cross-model diversity for this run.' : '') +
      ' Continue?',
  );
  if (!proceed) {
    options?.onProgress?.('Cancelled before any model call ran.');
    return;
  }

  const result = await runAdversarialWorkflow(app, settings, roles, { task, evidenceContext: evidenceContext || undefined }, {
    onProgress: options?.onProgress,
    signal: abortController.signal,
  });

  await openSkillReport(app, buildDebateReport(task, evidenceContext, labels, sameModelAllRoles, result), `Debate-${task}`);
}
