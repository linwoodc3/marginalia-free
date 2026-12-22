import { t } from '../i18n/t';
/**
 * Lanes: how an item reached the person, decided from routing facts (To, Cc,
 * list headers, invitation size, assignment, the person's own notes), never
 * from tone. Every item gets one lane and a reason in plain words:
 *
 *   to_you  in To, named with an ask, promised by the person, assigned to
 *           them, their meeting, or they present
 *   team    sent to the team's alias, shared team work someone else owns,
 *           or from their chain to a group they are in
 *   copied  Cc, mailing lists, bulk mail, invitations to 25 or more people,
 *           optional meetings, threads they are only on
 *
 * The person's answers become rules and beat routing. A copied item that
 * names the person with an ask is not guessed: it is raised with one
 * question, and the answer is stored as a rule (docs/template-design).
 *
 * Pure and dependency-free, so it runs anywhere Marginalia does with no
 * runtime. The suite's productivity/scripts/routing_rules.py gives the same
 * answers; both test suites read productivity/scripts/lane_cases.json.
 */

export const LANES = ['to_you', 'team', 'copied'] as const;
export type Lane = (typeof LANES)[number];

/** Who the person is, for matching addresses. */
export interface RoutingIdentity {
  emails: string[];
  /** Team aliases and groups the person belongs to. */
  team_aliases?: string[];
  /** Their manager and the chain above. */
  chain?: string[];
}

/** What is known about how an item arrived. Snake case: it is a data contract shared with the suite. */
export interface RoutingFacts {
  kind?: 'email' | 'meeting' | 'note' | 'task' | 'chat';
  from?: string;
  to?: string[];
  cc?: string[];
  list_id?: string;
  precedence?: string;
  auto_submitted?: string;
  conversation_id?: string;
  /** File identities attached, linked or named (path or content hash). */
  files?: string[];
  /** Meetings: how many were invited, and the person's part. */
  attendees?: number;
  role?: 'organizer' | 'presenter' | 'required' | 'optional';
  assigned_to?: string;
  /** The person promised it (their sent mail or notes). */
  promised?: boolean;
  /** Shared team work owned by someone else. */
  owned_by?: string;
  /** Content signals that can raise a copied item; never used to pick the lane. */
  names_person_with_ask?: boolean;
  changes_dependency?: boolean;
  matches_open_item?: boolean;
  goal?: string;
}

export const RULE_KINDS = ['thread', 'file', 'sender', 'list'] as const;
export const RULE_EFFECTS = ['mine', 'team', 'not_mine', 'mute'] as const;
export interface RoutingRule {
  id: string;
  kind: (typeof RULE_KINDS)[number];
  value: string;
  effect: (typeof RULE_EFFECTS)[number];
  created_at: string;
  /** Which page or person set it. */
  source: string;
  note?: string;
}

export type Raise = 'ask' | 'dependency' | 'open_item' | 'opportunity';
export interface LaneResult {
  lane: Lane;
  reason: string;
  /** A copied item shown above the fold, and why. */
  raise?: Raise;
  /** Set when routing and content disagree and no rule answers it: ask once. */
  question?: { text: string; match: { kind: RoutingRule['kind']; value: string }; options: { label: string; effect: RoutingRule['effect'] }[] };
  rule?: string;
  muted?: boolean;
}

/** "Dana Ruiz <Dana@Agency.gov>" → "dana@agency.gov"; anything else trimmed and lower-cased. */
export function address(text: string | undefined): string {
  const s = String(text ?? '').trim();
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1] : s).trim().toLowerCase();
}
const listKey = (text: string | undefined) => address(text).replace(/^<|>$/g, '');
/** Version-free file identity: "Q4 plan v3 FINAL.docx" and "q4-plan.docx" match; a path or hash wins when given. */
export function fileKey(text: string | undefined): string {
  const base = String(text ?? '').split(/[\\/]/).pop()!.toLowerCase();
  return base.replace(/\.[a-z0-9]{1,5}$/, '').replace(/\b(v\d+|final|draft|copy|\d{4}-\d{2}-\d{2}|\d{8})\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** The stored form of a rule's value, so one answer per list, sender, file or thread. */
export function ruleKey(kind: RoutingRule['kind'], value: string): string {
  return kind === 'file' ? fileKey(value) : kind === 'thread' ? String(value ?? '').trim() : listKey(value);
}

/** The person's rule for this item, most specific first: thread, file, sender, list. */
export function matchRule(facts: RoutingFacts, rules: RoutingRule[]): RoutingRule | undefined {
  const keys: Record<RoutingRule['kind'], string[]> = {
    thread: facts.conversation_id ? [facts.conversation_id.trim()] : [],
    file: (facts.files ?? []).map(fileKey).filter(Boolean),
    sender: facts.from ? [address(facts.from)] : [],
    list: facts.list_id ? [listKey(facts.list_id)] : [],
  };
  for (const kind of RULE_KINDS) {
    const hit = rules.filter((r) => r.kind === kind && keys[kind].includes(ruleKey(kind, r.value)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (hit) return hit;
  }
  return undefined;
}

const BULK_SENDER = /^(no-?reply|do-?not-?reply|notifications?|mailer-daemon|newsletter)@/;

export function classifyLane(facts: RoutingFacts, who: RoutingIdentity, rules: RoutingRule[] = []): LaneResult {
  const mine = new Set(who.emails.map(address));
  const team = new Set((who.team_aliases ?? []).map(address));
  const chain = new Set((who.chain ?? []).map(address));
  const to = (facts.to ?? []).map(address);
  const cc = (facts.cc ?? []).map(address);
  const from = address(facts.from);
  const bulk = Boolean(facts.list_id) || /^(bulk|list|junk)$/i.test(facts.precedence ?? '') || (!!facts.auto_submitted && !/^no$/i.test(facts.auto_submitted)) || BULK_SENDER.test(from);

  const rule = matchRule(facts, rules);
  if (rule) {
    const said = rule.kind === 'list' ? 'this list' : rule.kind === 'sender' ? 'mail from this sender' : rule.kind === 'file' ? 'this file' : 'this thread';
    if (rule.effect === 'mine') return { lane: 'to_you', reason: `you said ${said} is yours`, rule: rule.id };
    if (rule.effect === 'team') return { lane: 'team', reason: `you said ${said} is your team's`, rule: rule.id };
    if (rule.effect === 'mute') return { lane: 'copied', reason: `you muted ${said}`, rule: rule.id, muted: true };
    // Not mine: stays folded, but a change to something they depend on still shows.
    return { lane: 'copied', reason: `you said ${said} is not yours`, rule: rule.id, ...(facts.changes_dependency ? { raise: 'dependency' as const } : {}) };
  }

  let base: LaneResult;
  if (facts.kind === 'meeting') {
    const n = facts.attendees ?? 0;
    base = facts.role === 'organizer' ? { lane: 'to_you', reason: 'your meeting' }
      : facts.role === 'presenter' ? { lane: 'to_you', reason: 'you present' }
      : facts.role === 'optional' ? { lane: 'copied', reason: 'optional for you' }
      : n >= 25 ? { lane: 'copied', reason: `invitation to ${n} people` }
      : { lane: 'to_you', reason: 'you are needed' };
  } else if (facts.promised) base = { lane: 'to_you', reason: 'you promised it' };
  else if (facts.assigned_to && mine.has(address(facts.assigned_to))) base = { lane: 'to_you', reason: 'assigned to you' };
  else if (to.some((a) => mine.has(a))) base = bulk ? { lane: 'copied', reason: 'bulk mail addressed to you' } : { lane: 'to_you', reason: facts.names_person_with_ask ? 'asked by name' : 'you are in To' };
  else if ([...to, ...cc].some((a) => team.has(a))) base = { lane: 'team', reason: chain.has(from) ? 'from your chain to your team' : 'sent to your team' };
  else if (facts.owned_by) base = { lane: 'team', reason: `team work ${facts.owned_by} owns` };
  else if (cc.some((a) => mine.has(a))) base = { lane: 'copied', reason: 'you are copied' };
  else if (facts.list_id) base = { lane: 'copied', reason: 'sent to a mailing list' };
  else if (facts.kind === 'note' || facts.kind === 'task') base = { lane: 'to_you', reason: 'in your own notes' };
  else base = { lane: 'copied', reason: 'you are only on the thread' };

  if (base.lane !== 'copied') return base;
  // Copied moves up only for a reason the page can name; an ask is asked about, not assumed.
  if (facts.names_person_with_ask) {
    const match = facts.list_id ? { kind: 'list' as const, value: listKey(facts.list_id) } : facts.conversation_id ? { kind: 'thread' as const, value: facts.conversation_id.trim() } : { kind: 'sender' as const, value: from };
    return { ...base, raise: 'ask', question: { text: t("This {0} but names you. Is it part of your job, or did you help once?", facts.list_id ? t("went to a list") : t("was copied to you")), match, options: [{ label: t('Mine: add to due outs'), effect: 'mine' }, { label: t('Helped once: not mine'), effect: 'not_mine' }] } };
  }
  if (facts.changes_dependency) return { ...base, raise: 'dependency' };
  if (facts.matches_open_item) return { ...base, raise: 'open_item' };
  if (facts.goal) return { ...base, raise: 'opportunity' };
  return base;
}
