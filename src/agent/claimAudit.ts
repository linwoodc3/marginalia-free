import type { ClaimStatus } from './workForum';

/**
 * Checks an answer against the forum it reports on. Code, not a model, so it
 * holds whatever the answer says:
 *
 * - Every forum post the answer cites ([p-…]) is looked up. A cited claim
 *   that is not verified, stated in a sentence with no hedge, is flagged.
 * - "Where the forum stands" lists the job's claims by status, so a cause or
 *   finding the answer states without citing still shows up as a lead.
 *
 * Matching an uncited sentence to a claim by its words was tried on a real
 * run and could not tell verified from unverified claims apart (overlap
 * 0.48 against 0.56), so the check rests on citations and the standing list.
 */

const CITED = /\bp-[0-9a-f]{10}\b/g;
/**
 * Words that present a statement as unsettled; a sentence with one is not
 * stating it as fact. Not a bare "lead": research is often about the metal
 * (a real run on lead pipes had "lead levels" in every sentence).
 */
const HEDGE = /\b(as (?:a )?leads?|is (?:only )?a lead|unverified|not verified|not yet verified|unconfirmed|possible|possibly|might|could|suggests?|hypothes\w*|unclear|uncertain|unresolved|disputed|challenged|remains? (?:unknown|unidentified|open)|only partly|partly supported)\b/i;

/** beyond_status: stated as fact, but not verified. not_new: called new or a discovery, but its evidence was already known. */
export interface AnswerFlag { post: string; title: string; status: ClaimStatus['status']; why: string; sentence: string; problem: 'beyond_status' | 'not_new' }
/** Wording that presents a finding as a discovery. */
const CALLED_NEW = /\b(new (?:finding|evidence|discovery)|novel|discover(?:ed|y|ies)|uncovered|nobody (?:had|asked|noticed)|no one (?:had|asked|noticed)|previously unknown|first time)\b/i;
export interface ForumStanding {
  flags: AnswerFlag[];
  verified: { post: string; title: string; isNew: boolean }[];
  leads: { post: string; title: string; status: ClaimStatus['status']; why: string }[];
  revised: number;
  /** Cited ids that are not posts in this conversation's jobs at all. */
  unknownCitations: string[];
}

/** The status in plain words, for the person. */
export function plainStatus(status: ClaimStatus['status']): string {
  switch (status) {
    case 'verified': return 'verified';
    case 'unverified': return 'not checked by two agents yet';
    case 'narrow': return 'the source supports only part of it';
    case 'challenged': return 'an open challenge disputes it';
    case 'disputed': return 'a check found the source says otherwise';
    case 'unsourced': return 'it names no source';
    case 'superseded': return 'it was replaced by a later claim';
    case 'narrowed': return 'it was restated more narrowly by a later claim';
    case 'withdrawn': return 'it was withdrawn';
    default: return status;
  }
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

/** knownPosts: every post id in the conversation's jobs, so citing a hypothesis or judgment is not reported as unknown. */
export function auditAnswer(answer: string, claims: ClaimStatus[], knownPosts?: Set<string>): ForumStanding {
  const byId = new Map(claims.map((c) => [c.post, c]));
  const flags: AnswerFlag[] = [];
  const unknown = new Set<string>();
  for (const sentence of sentences(answer)) {
    for (const id of new Set(sentence.match(CITED) ?? [])) {
      const claim = byId.get(id);
      if (!claim) { if (!knownPosts?.has(id)) unknown.add(id); continue; }
      if (HEDGE.test(sentence)) continue;
      const flag = (problem: AnswerFlag['problem'], why: string) => {
        if (!flags.some((f) => f.post === id && f.sentence === sentence.slice(0, 400))) flags.push({ post: id, title: claim.title, status: claim.status, why, sentence: sentence.slice(0, 400), problem });
      };
      if (claim.status !== 'verified') flag('beyond_status', claim.why);
      else if (CALLED_NEW.test(sentence) && claim.novelty.status !== 'new') flag('not_new', claim.novelty.why);
    }
  }
  const revisedStatuses = new Set(['superseded', 'narrowed', 'withdrawn']);
  return {
    flags,
    verified: claims.filter((c) => c.status === 'verified').map((c) => ({ post: c.post, title: c.title, isNew: c.novelty.status === 'new' })),
    leads: claims.filter((c) => c.status !== 'verified' && !revisedStatuses.has(c.status)).map((c) => ({ post: c.post, title: c.title, status: c.status, why: c.why })),
    revised: claims.filter((c) => revisedStatuses.has(c.status)).length,
    unknownCitations: [...unknown],
  };
}
