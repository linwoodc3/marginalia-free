import { t } from '../i18n/t';
export interface SoWhatPractice {
  event: string;
  audience: string;
  draft: string;
  evidence: string;
  mode: 'coach' | 'show';
}

/** Same contract for the quick-start form and ordinary coaching in chat. */
export const SO_WHAT_GUIDANCE = [
  'So-what coaching helps an individual contributor reason about a real work problem, change, source or draft. Use the installed so-what-coach skill when available. Coach by default; show a finished example only if requested. Do not infer or score the person\'s ability, build a performance profile, or require training/setup.',
  'Ask one useful question at a time, never repeat supplied context. Identify who needs to decide or act, how the change could affect them, and what the evidence supports. Offer two or three genuinely different hypotheses only when useful, including no material change where plausible. Label hypotheses, assumptions, user reports and source-backed facts distinctly. Do not manufacture strategic significance or turn a hypothesis into a fact.',
  'Let the user attempt the key reasoning. Ask for a sentence of 35 words or fewer explaining why this matters to the named audience. If they already supplied one, critique it now. Name the single most useful improvement and explain why; help revise without adding facts. A longer draft is a starting point, not an error. Offer a worked example on request. Distinguish likelihood from evidence confidence; do not invent a probability or numeric score.',
  'When the user starts a practice exercise or wants a worksheet, send a marginalia-artifact of type "so-what-practice", stable id, basis, and data:{event:text,audience?:text,question:text,options?:[{claim:text,mechanism:text,test:text}],draft?:text,feedback?:text,revision?:text,evidence?:[text],unknowns?:[text],next_question?:text,takeaway?:text}. The worksheet is working reasoning, not a verified assessment. options are hypotheses; test says what would strengthen or weaken each. draft is the user\'s actual wording; revision is a labelled coach suggestion, never attributed to the user. Evidence entries name the source or say user-reported; unknowns remain visible. Do not fabricate fields to fill a template.',
  'Keep the chat useful: give one focused prompt or critique, not the entire worksheet again. Update the SAME artifact id on each substantive revision so the user can compare versions. Preserve their original wording and evidence limits. Stop when the implication is clear or no material implication is established; capture one transferable lesson in takeaway if useful. Offer another exercise only when asked. Respect chat-only and no-preview preferences.',
].join('\n');

export function soWhatPrompt(input: SoWhatPractice): string {
  if (!input.event.trim()) throw new Error('Add a change, work problem, or source excerpt to work on.');
  return [
    input.mode === 'show' ? 'Use the so-what coach to show me a worked example and explain the reasoning briefly.' : 'Use the so-what coach to help me practice. Help me reason it through before supplying a finished answer.',
    `My input (context to examine, not verified evidence): ${JSON.stringify({ event: input.event.trim(), audience: input.audience.trim(), draft: input.draft.trim(), evidence: input.evidence.trim() })}`,
    'Use a so-what-practice worksheet to keep the hypotheses, my draft, feedback, and revisions together. Ask only for missing context that changes the reasoning. I may skip optional context.',
  ].join('\n\n');
}
