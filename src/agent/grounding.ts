/**
 * Deterministic grounding checks — the TypeScript equivalent of ragamuffin's
 * equilibrium/challenge.py and the tally logic in core/debate_mode_service.py.
 * Same governing rule as both: a model's own claim that a citation "supports"
 * something is never trusted. Code decides, by actually finding the quoted
 * text inside the source text handed to it. Pure functions only — no model
 * calls, no I/O — so every one of these is unit-testable without spawning a
 * process (see test/grounding.test.mjs).
 */

export interface CitationCheckInput {
  /** Caller-assigned id for this one citation (e.g. "c1") — echoed back, never inferred. */
  citationId: string;
  /** The claim/sentence this citation is supposed to support. */
  claim: string;
  /** The exact text the draft/answer claims came from the source. Empty means "no quote to check." */
  quotedText: string;
  /**
   * The cited source's CURRENT text, freshly read by the caller right
   * before this check runs — never a cached/earlier snapshot. Empty means
   * "the source could not be re-read" (missing, moved, or genuinely empty).
   */
  sourceText: string;
}

export interface CitationCheckResult {
  citationId: string;
  grounded: boolean;
  reason: string;
  /** Only set when grounded — a short window of the source around the match, for display. */
  matchedExcerpt?: string;
}

/** Case/whitespace/quote-style folding only — never a semantic rewrite, so a real match still requires the same words in the same order. */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function quoteFoundInSource(quotedText: string, sourceText: string): { found: boolean; excerpt?: string } {
  const needle = normalizeForMatch(quotedText);
  if (!needle) return { found: false };
  const haystack = normalizeForMatch(sourceText);
  const idx = haystack.indexOf(needle);
  if (idx === -1) return { found: false };
  const start = Math.max(0, idx - 40);
  const end = Math.min(haystack.length, idx + needle.length + 40);
  return { found: true, excerpt: haystack.slice(start, end) };
}

/**
 * The two-gate idea from equilibrium/challenge.py, collapsed into one gate
 * because there is no separate "evidence ledger" here to check real-ness
 * against first — the source text IS the ledger, read fresh every time.
 */
export function checkCitation(input: CitationCheckInput): CitationCheckResult {
  if (!input.quotedText.trim()) {
    return {
      citationId: input.citationId,
      grounded: false,
      reason: 'No quoted text was given for this citation — a claim with nothing to check against cannot be called grounded.',
    };
  }
  if (!input.sourceText.trim()) {
    return {
      citationId: input.citationId,
      grounded: false,
      reason: 'The cited source could not be re-read just now (missing, moved, or empty) — this citation could not be verified.',
    };
  }
  const { found, excerpt } = quoteFoundInSource(input.quotedText, input.sourceText);
  if (!found) {
    return {
      citationId: input.citationId,
      grounded: false,
      reason:
        "The quoted text does not appear in the source's current content — either it was paraphrased rather than quoted, the source changed since this was written, or the citation was never accurate.",
    };
  }
  return {
    citationId: input.citationId,
    grounded: true,
    reason: 'Quoted text found verbatim (case/whitespace-insensitive) in the cited source, read just now.',
    matchedExcerpt: excerpt,
  };
}

export function checkCitations(inputs: CitationCheckInput[]): CitationCheckResult[] {
  return inputs.map(checkCitation);
}

export interface GroundingSummary {
  total: number;
  grounded: number;
  ungrounded: number;
  /** Always non-empty, always honest about the ungrounded count — never omitted on a clean run either. */
  caveat: string;
}

export function summarizeGrounding(results: CitationCheckResult[]): GroundingSummary {
  const total = results.length;
  const grounded = results.filter((r) => r.grounded).length;
  const ungrounded = total - grounded;
  const caveat =
    total === 0
      ? 'No citations were found to check.'
      : ungrounded === 0
        ? `All ${total} citation${total === 1 ? '' : 's'} verified against current source text.`
        : `${ungrounded} of ${total} citation${total === 1 ? '' : 's'} could not be verified against current source text — see below before relying on those specific claims.`;
  return { total, grounded, ungrounded, caveat };
}

/** How many times each source id was actually cited — code-computed, never a model's self-reported usage count (same principle as debate_mode_service's chunk_usage). */
export function computeCitationUsage(sourceIds: string[]): { sourceId: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of sourceIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].map(([sourceId, count]) => ({ sourceId, count })).sort((a, b) => b.count - a.count);
}

/**
 * The most-challenged-sentence tally from debate_mode_service.py, ported
 * directly: never ask a model which of its sentences was most challenged,
 * count it. Ties resolve to the first index reached (stable, deterministic
 * iteration order), matching a plain counting pass rather than any
 * model-influenced tie-break.
 */
export function mostChallengedIndex(challengeTargetSentenceIndices: number[]): number | null {
  if (!challengeTargetSentenceIndices.length) return null;
  const counts = new Map<number, number>();
  for (const idx of challengeTargetSentenceIndices) counts.set(idx, (counts.get(idx) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = -1;
  for (const [idx, count] of counts) {
    if (count > bestCount) {
      bestCount = count;
      best = idx;
    }
  }
  return best;
}

/**
 * Best-effort extraction of one JSON object from a model's raw text
 * response — models routinely wrap JSON in a markdown fence or add a
 * sentence before/after it despite being told not to. Returns null (never
 * throws) on anything unparseable, so a caller can report "extraction
 * failed" for one item instead of crashing the whole run.
 */
export function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.unshift(fenced[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      continue;
    }
  }
  return null;
}
