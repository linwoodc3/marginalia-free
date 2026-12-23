/**
 * "What else do you need from me?": the one rule for asking the person for input, everywhere in
 * Marginalia. Ask only when the answer changes the result, never ask twice, and end with the one to
 * three inputs that would most improve the result, or with nothing when nothing would.
 *
 * The knowledge-work suite carries the same rule as knowledge-work/references/inputs-and-gaps.md
 * (every skill's "What else is needed" line points to it). Keep the two in step.
 *
 * Answers and skips that should carry over go to the about-me record (agent/aboutMe.ts): a durable
 * answer as a confirmed fact, a skip as key ask/<topic> in category need. Nothing is kept when
 * "Learn from how I work" is off; about_me_save refuses then.
 *
 * Agent instruction text, not UI copy: not translated.
 */

/** The full rule, sent once in every conversation's instructions. */
export const WHAT_ELSE_GUIDANCE = [
  '"What else do you need from me?" Make sure you can do what the person wants, without being annoying about it.',
  '- Before the work: do not ask for anything you can find in the request, this conversation, attached files, their connected sources, or what you know about them (about_me, preferences). Ask only what would change the result: one question, or at most three at once, each with the default you will use if they skip it. When you can start, start: do the best version now and say what is missing. Wait only when the work cannot be done to standard without the answer.',
  '- After the work: when something would improve the result, end with the one to three inputs that would change it most, each with why it matters and what you will do if they skip it (a missing source, better examples, a decision only they can make, an assumption to confirm). When nothing would, say "Nothing else needed" or nothing at all in a short reply. Never invent asks to look thorough, and never end with a generic offer to help further.',
  '- Never ask twice. In this conversation, do not ask again for anything already answered or skipped; if something they said answers it, say in one line what you took from it and move on. Across conversations, when learning is on: save a durable answer with about_me_save (status confirmed, its usual category), and save a skip ("don\'t ask me that", or the same question skipped twice) with key ask/<topic>, category need, and a value naming what not to ask and the default to use instead. Read about_me before asking; ask again only if the situation clearly changed, and say why.',
  '- Plain words, no preamble. Never ask "shall I continue?" or permission to think.',
].join('\n');

/** The same rule in two sentences, for task prompts that must stand on their own. */
export const ASK_ONLY_WHEN_NEEDED =
  'Start with what you have, and ask only for what you cannot find and that would change the result: one question, or at most three at once, each with the default you will use if they skip it; never ask again for anything already answered or skipped. ' +
  'End with the one to three inputs that would most improve the result, or with nothing when nothing would; no generic offer to continue.';
