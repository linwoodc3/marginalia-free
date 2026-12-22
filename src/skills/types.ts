/**
 * Shared result shape for every Marginalia skill (reground-citations,
 * summarize-corpus, and the five still-prompt-only skills once wired) —
 * one renderer (resultPresentation.ts) instead of one per skill, mirroring
 * ShiiTakE's Ask-answer card sequence and Glasshouse's DebateModePanel
 * breakdown view.
 */

export interface SkillCitationRow {
  id: string;
  /** Shown as the row's clickable label — e.g. "sources/report.md:120-134" or "Source 3". */
  label: string;
  claim: string;
  /** Undefined when this skill doesn't run a grounding check (e.g. a plain summary with no re-verification step). */
  grounded?: boolean;
  reason?: string;
  quotedText?: string;
  onOpen?: () => void;
}

export interface SkillDisagreementRow {
  kind: 'sourcing_conflict' | 'interpretation_conflict';
  targetLabel: string;
  targetText: string;
  challengerLabel: string;
  challengerClaim: string;
}

export interface SkillFollowUp {
  category: string;
  question: string;
  onAsk?: () => void;
}

export interface SkillResult {
  skillName: string;
  /** One line of real status — "3 of 4 files extracted", "Round 2 of 4", etc. Never a vague "Done." */
  statusLine: string;
  /**
   * Always rendered when present, never suppressed on an otherwise-clean
   * run — matches Glasshouse's "agreement alone does not show..." line and
   * ShiiTakE's quality-strip caption. State the limitation plainly.
   */
  caveat?: string;
  executiveSummary?: string;
  keyPoints?: string[];
  fullAnalysis?: string;
  citations?: SkillCitationRow[];
  disagreements?: SkillDisagreementRow[];
  followUps?: SkillFollowUp[];
  /** Where this run's raw agent exchange was written (or persisted to) — shown as a small byline so the result is never unverifiable. */
  exchangeDirNote?: string;
}
