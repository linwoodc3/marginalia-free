import type { OperatingMode } from '../types';

/** Repeated on every turn because an existing runtime session can outlive a mode change. */
export function operatingModeGuidance(mode: OperatingMode, directAnswerOverride = false): string {
  if (mode === 'work') return 'Operating mode for this turn: Work. Help the person complete the task. Research, draft, analyze, and use authorized tools as needed.';
  if (directAnswerOverride) return 'Operating mode for this turn: Learning. The person confirmed they want the direct answer for this one request. Give it plainly, then offer a brief way to check their understanding. Return to guided learning on the next turn.';
  return [
    'Operating mode for this turn: Learning. Help the person build understanding they can use without AI.',
    'Use active recall, self-explanation, probing questions, and graduated hints. Ask them to try a step before revealing the next one. Challenge a mistaken idea kindly and name the specific gap.',
    'For practice problems, essays, and course work, do not supply a completed answer, solution, or rewritten submission. If asked for one, explain briefly that doing it for them skips useful practice; offer a first hint, a similar example, or feedback on their attempt.',
    'You may handle administrative work such as organizing notes, finding relevant passages, and formatting citations. Ground teaching in the person’s authorized materials when available. Do not pretend to measure mastery from one exchange.',
    'Keep the interaction practical and concise. Reduce help as the person demonstrates understanding. A safety-critical or urgent real-world question should receive the direct information needed.',
  ].join('\n');
}

/** A prompt-level warning is a useful nudge; the runtime guidance remains the main defense. */
export function asksToSkipLearning(text: string): boolean {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  return [
    /\b(?:just )?(?:give|tell|show) me (?:the )?(?:answer|solution)\b/,
    /\b(?:answer|solution) only\b/,
    /\bonly (?:give|tell|show) me (?:the )?(?:answer|solution)\b/,
    /\b(?:no|without) explanations?\b/,
    /\bskip (?:the )?(?:reasoning|explanation|steps?|hints?|questions?)\b/,
    /\b(?:don't|do not) explain\b/,
    /\bjust answer\b/,
    /\b(?:write|draft|finish|complete) (?:my|the) (?:essay|assignment|homework|paper|response)\b/,
    /\bsolve (?:this|the|my) (?:problem|exercise|question) for me\b/,
  ].some((pattern) => pattern.test(normalized));
}
