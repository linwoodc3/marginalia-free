import { t } from '../i18n/t';
/**
 * The person's role (individual contributor through executive), so every
 * conversation fits its tasks and help to the job. Same record as the
 * knowledge-work suite's productivity/schemas/role-profile.schema.json:
 * job facts, the role derived from them, whether the person confirmed it,
 * and when. Role changes defaults and emphasis; it never limits what the
 * agent will do.
 *
 * Kept on this device (habitsStore's loadDeviceValue/saveDeviceValue), not
 * in data.json: a shared team vault would otherwise give everyone the same
 * role, and the suite's spec keeps it out of the installed plugin folder.
 */

export type Role = 'individual_contributor' | 'manager' | 'manager_of_managers' | 'executive';

export const ROLE_ORDER: Role[] = ['individual_contributor', 'manager', 'manager_of_managers', 'executive'];

export const ROLE_LABEL: Record<Role, string> = {
  individual_contributor: 'Individual contributor',
  manager: 'Manager',
  manager_of_managers: 'Manager of managers',
  executive: 'Executive',
};

/** Plain description for the role picker: what the job is, not a rank. */
export const ROLE_DESCRIPTION: Record<Role, string> = {
  individual_contributor: 'You do the work yourself. No one reports to you.',
  manager: 'First-line manager: people who do the work report to you.',
  manager_of_managers: 'Managers or supervisors report to you, or managers of managers do.',
  executive: 'You head the whole organization or sit on its top leadership team.',
};

/**
 * Layers of management, counting the person: 0 individual contributor,
 * 1 first-line manager, 2 manages first-line managers, 3 manages managers
 * of first-line managers (or more). Null when the answers don't say.
 */
export type ManagementLayers = 0 | 1 | 2 | 3 | null;

/** At the top of the organization: an enterprise-wide function (L4), the deputy head (L5) or the head (L6). */
export type OrgScope = 'function' | 'deputy' | 'head';

/**
 * Management responsibility levels (the knowledge profile model): none, L1
 * first-line manager, L2 division or department leader (supervisors report to
 * them), L3 office or element leader (managers of managers report to them),
 * L4 enterprise function executive, L5 deputy organization head, L6
 * organization head. A responsibility scope, not a chain of command or a
 * ranking, and never an access grant.
 */
export type ManagementLevel = 'none' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'unknown';

export const MANAGEMENT_LEVEL_LABEL: Record<ManagementLevel, string> = {
  none: 'no management responsibility',
  L1: 'L1, first-line manager',
  L2: 'L2, division or department leader',
  L3: 'L3, office or element leader',
  L4: 'L4, enterprise function executive',
  L5: 'L5, deputy organization head',
  L6: 'L6, organization head',
  unknown: 'not established',
};

/** The level as the person would say it: their job, no codes. For people; MANAGEMENT_LEVEL_LABEL is for the agent. */
export const MANAGEMENT_LEVEL_PLAIN: Record<ManagementLevel, string> = {
  none: 'No one reports to you.',
  L1: 'You lead a team, and your team does the work.',
  L2: 'You lead managers or supervisors, and their teams do the work.',
  L3: 'You lead managers who lead other managers.',
  L4: 'You lead a function for the whole organization, such as HR, IT or finance.',
  L5: 'You are the deputy head of the organization.',
  L6: 'You head the organization.',
  unknown: 'Marginalia doesn\u2019t know yet whether you lead people.',
};

/** The suite's five customization levels (knowledge-work kw_profile LEVELS); the four roles plus a senior manager of managers. */
export type RoleLevel = Role | 'senior_manager_of_managers';

export const ROLE_PROFILE_KEY = 'marginalia-role-profile';
export const ROLE_SURVEY_DEFERRED_KEY = 'marginalia-role-survey-deferred';

export interface RoleFacts {
  supervises_people: boolean | null;
  supervises_managers: boolean | null;
  /** Managers of managers (two or more layers below) report to them. */
  supervises_senior_managers: boolean | null;
  sets_org_direction: boolean | null;
  /** Only for someone at the top: which kind of top role. Optional so older stored profiles still load. */
  org_scope?: OrgScope | null;
  primary_work: string;
}

export interface RoleProfile extends RoleFacts {
  derived_role: Role;
  user_confirmed: boolean;
  /** ISO timestamp. */
  updated_at: string;
  /** True when the person picked the role directly instead of accepting the one their answers gave. */
  overridden?: boolean;
  /** Layers of management counting the person (3 = three or more); omitted when unknown. */
  management_layers?: 0 | 1 | 2 | 3;
  /** L1 to L6, none or unknown (managementLevel). */
  management_level?: ManagementLevel;
}

export function emptyFacts(): RoleFacts {
  return { supervises_people: null, supervises_managers: null, supervises_senior_managers: null, sets_org_direction: null, org_scope: null, primary_work: '' };
}

const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

/** Null unless the stored value is a usable, confirmed profile. */
export function normalizeRoleProfile(value: unknown): RoleProfile | null {
  if (!value || typeof value !== 'object') return null;
  const d = value as Record<string, unknown>;
  if (!ROLE_ORDER.includes(d.derived_role as Role) || d.user_confirmed !== true) return null;
  return {
    supervises_people: bool(d.supervises_people),
    supervises_managers: bool(d.supervises_managers),
    supervises_senior_managers: bool(d.supervises_senior_managers),
    sets_org_direction: bool(d.sets_org_direction),
    org_scope: (['function', 'deputy', 'head'] as const).includes(d.org_scope as OrgScope) ? d.org_scope as OrgScope : null,
    primary_work: typeof d.primary_work === 'string' ? d.primary_work.trim().slice(0, 500) : '',
    derived_role: d.derived_role as Role,
    user_confirmed: true,
    updated_at: typeof d.updated_at === 'string' ? d.updated_at : '',
    ...(d.overridden === true ? { overridden: true } : {}),
    ...([0, 1, 2, 3].includes(d.management_layers as number) ? { management_layers: d.management_layers as 0 | 1 | 2 | 3 } : {}),
    ...(typeof d.management_level === 'string' && d.management_level in MANAGEMENT_LEVEL_LABEL ? { management_level: d.management_level as ManagementLevel } : {}),
  };
}

/** Fills in what one answer implies about another (a manager of managers supervises people; no reports means no managers below). */
export function settleFacts(facts: RoleFacts): RoleFacts {
  const f = { ...facts, supervises_senior_managers: facts.supervises_senior_managers ?? null, org_scope: facts.org_scope ?? null };
  if (f.supervises_senior_managers === true) f.supervises_managers = true;
  if (f.supervises_managers === true) f.supervises_people = true;
  if (f.supervises_people === false) f.supervises_managers = false;
  if (f.supervises_managers === false) f.supervises_senior_managers = false;
  // Not at the top: no top-level scope. At the top with only people who do the work below: they head it (a small organization).
  if (f.sets_org_direction === false) f.org_scope = null;
  if (f.sets_org_direction === true && f.supervises_managers === false && !f.org_scope) f.org_scope = 'head';
  return f;
}

/** L1 to L6 from the answers; 'unknown' until they settle it. Titles alone never decide it. */
export function managementLevel(facts: RoleFacts): ManagementLevel {
  const f = settleFacts(facts);
  if (f.sets_org_direction === true) return f.org_scope === 'head' ? 'L6' : f.org_scope === 'deputy' ? 'L5' : f.org_scope === 'function' ? 'L4' : 'unknown';
  const layers = managementLayers(f);
  return layers === null ? 'unknown' : layers === 0 ? 'none' : (`L${layers}` as ManagementLevel);
}

/** How many layers of management the answers establish, counting the person. */
export function managementLayers(facts: RoleFacts): ManagementLayers {
  const f = settleFacts(facts);
  if (f.supervises_senior_managers === true) return 3;
  if (f.supervises_managers === true) return f.supervises_senior_managers === false ? 2 : null;
  if (f.supervises_people === true) return f.supervises_managers === false ? 1 : null;
  return f.supervises_people === false ? 0 : null;
}

/** The suite's fixed mapping. Organization-wide authority wins; otherwise the deepest level of supervision. */
export function deriveRole(facts: RoleFacts): Role {
  const f = settleFacts(facts);
  if (f.sets_org_direction === true) return 'executive';
  if (f.supervises_managers === true) return 'manager_of_managers';
  if (f.supervises_people === true) return 'manager';
  return 'individual_contributor';
}

/** The customization level: a manager of managers with managers of managers below is senior. */
export function roleLevel(role: Role, layers: ManagementLayers | undefined): RoleLevel {
  return role === 'manager_of_managers' && layers === 3 ? 'senior_manager_of_managers' : role;
}

const LAYER_LABEL: Partial<Record<RoleLevel, string>> = {
  manager: 'Manager (first line)',
  senior_manager_of_managers: 'Manager of managers (senior)',
};

/** The role as shown to the person, with the level when the answers set it. */
export function roleLabel(profile: Pick<RoleProfile, 'derived_role' | 'management_layers' | 'management_level'>): string {
  const role = profile.derived_role;
  const layers = profile.management_layers ?? null;
  const level = profile.management_level;
  if (role === 'executive' && (level === 'L4' || level === 'L5' || level === 'L6')) {
    return { L4: t('Executive (enterprise function)'), L5: t('Executive (deputy head)'), L6: t('Executive (organization head)') }[level];
  }
  if (role === 'manager' && layers === 1) return LAYER_LABEL.manager!;
  return LAYER_LABEL[roleLevel(role, layers)] ?? ROLE_LABEL[role];
}

export type RoleQuestionId = 'supervises_people' | 'supervises_managers' | 'supervises_senior_managers' | 'sets_org_direction' | 'org_scope' | 'primary_work';

export interface RoleQuestion {
  id: RoleQuestionId;
  text: string;
  help: string;
  /** A pick-one question; otherwise yes or no (primary_work is free text). "Not sure" leaves the fact open. */
  choices?: { value: OrgScope; label: string }[];
}

const QUESTIONS: Record<RoleQuestionId, RoleQuestion> = {
  supervises_people: {
    id: 'supervises_people',
    text: 'Do you directly supervise people?',
    help: 'Someone reports to you, and you assign or review their work.',
  },
  supervises_managers: {
    id: 'supervises_managers',
    text: 'Do any of the people who report to you supervise people themselves?',
    help: 'For example, managers, supervisors or team leads with their own staff. Senior staff or project leads who guide work but supervise no one don\'t count.',
  },
  supervises_senior_managers: {
    id: 'supervises_senior_managers',
    text: 'Do any of the managers who report to you have managers or supervisors reporting to them?',
    help: 'For example, you lead directors, and each director leads branch chiefs who run teams. If your managers each run a team of people who do the work, answer No.',
  },
  sets_org_direction: {
    id: 'sets_org_direction',
    text: 'Do you head the whole organization, or sit on its top leadership team?',
    help: 'You decide strategy, budget or staffing for all of it, as its head or as a member of its executive team. Deciding these for your own teams, branch or department doesn\'t count.',
  },
  org_scope: {
    id: 'org_scope',
    text: 'Which fits your role at the top?',
    help: 'Titles vary (a chief operating officer can be either of the first two), so pick by what you are responsible for.',
    choices: [
      { value: 'function', label: 'I lead an organization-wide function, such as HR, IT, finance or operations' },
      { value: 'deputy', label: 'I am the deputy head, working across every function' },
      { value: 'head', label: 'I head the whole organization' },
    ],
  },
  primary_work: {
    id: 'primary_work',
    text: 'What takes up most of your work?',
    help: 'A few words is enough, for example "budget analysis and briefings".',
  },
};

/**
 * Someone whose reports all do the work themselves is a first-line manager
 * unless they head the organization (a small company or office). This
 * narrower question checks that before calling them an executive.
 */
const HEADS_ORGANIZATION: RoleQuestion = {
  id: 'sets_org_direction',
  text: 'Do you head the whole organization yourself?',
  help: 'For example, you run a small company or office and everyone in it reports to you. Leading a team inside a larger organization doesn\'t count.',
};

/** Executive from organization-wide authority alone, before checking a first-line manager's answer. */
function needsHeadCheck(f: RoleFacts, asked: ReadonlySet<RoleQuestionId>): boolean {
  return f.sets_org_direction === true && f.supervises_managers === false && !asked.has('sets_org_direction');
}

/** True once more answers could not change the role or its level. */
export function roleIsSettled(facts: RoleFacts, asked: ReadonlySet<RoleQuestionId> = new Set()): boolean {
  const f = settleFacts(facts);
  if (f.supervises_people === false) return true;
  if (needsHeadCheck(f, asked)) return false;
  if (f.sets_org_direction === true) return f.org_scope !== null || asked.has('org_scope');
  return f.supervises_people === true && managementLayers(f) !== null && f.sets_org_direction !== null;
}

/**
 * The next question still needed, or null when there is enough. Asks only
 * what could change the role or its level, top-down from supervision to
 * organization, then what fills their week if the open answer did not say.
 */
export function nextQuestion(facts: RoleFacts, asked: ReadonlySet<RoleQuestionId> = new Set()): RoleQuestion | null {
  const f = settleFacts(facts);
  const ask = (id: RoleQuestionId) => (asked.has(id) ? null : QUESTIONS[id]);
  if (!roleIsSettled(f, asked)) {
    // Already at the top: which top role matters; how many layers below does not change it.
    if (f.sets_org_direction === true && f.org_scope === null && f.supervises_managers !== false) return ask('org_scope');
    if (f.supervises_people === null) return ask('supervises_people');
    if (f.supervises_managers === null) return ask('supervises_managers');
    if (f.supervises_managers === true && f.supervises_senior_managers === null && f.sets_org_direction !== true) return ask('supervises_senior_managers');
    if (f.supervises_managers === false && (f.sets_org_direction === null || needsHeadCheck(f, asked))) return asked.has('sets_org_direction') ? null : HEADS_ORGANIZATION;
    if (f.sets_org_direction === null) return ask('sets_org_direction');
    if (f.sets_org_direction === true && f.org_scope === null) return ask('org_scope');
  }
  if (!f.primary_work) return ask('primary_work');
  return null;
}

// ---------------------------------------------------------------------------
// Reading the open answer
// ---------------------------------------------------------------------------

const NUM = String.raw`(?:\d+|a few|several|multiple|two|three|four|five|six|seven|eight|nine|ten|a dozen)`;
/**
 * Whole-organization words only; setting a department's priorities is a
 * manager's job, not an executive's. "Business" and "org" are left out:
 * managers say "my org" and "the business" for their own part of it.
 */
const ORG = String.raw`(?:organi[sz]ation|company|agency|enterprise|firm|ministry)`;
/**
 * Titles that mean organization-wide authority almost everywhere. Vice
 * presidents, directors and executive directors vary too much, so the
 * questions decide; chief petty and chief warrant officers are not executives.
 */
const EXEC_TITLE = String.raw`(?:ceo|cto|cfo|coo|cio|ciso|cdo|cmo|chro|chief (?!petty\b|warrant\b)\w+(?: \w+)? officer|president|agency head|head of the (?:agency|company|organi[sz]ation)|deputy secretary|under ?secretary)`;
const IC_STAFF = String.raw`(?:analysts?|engineers?|developers?|designers?|researchers?|writers?|editors?|scientists?|specialists?|technicians?|associates?|agents?|reps?|representatives?|nurses?|accountants?|officers?|staff(?:ers)?|interns?|contractors?)`;

/** Each "no" pattern is removed from the text before "yes" patterns run, so "I don't manage people" never reads as "manage people". */
const NO_PEOPLE = [
  String.raw`\b(?:no ?one|nobody) (?:reports?|works?) (?:to|for|under) me\b`,
  String.raw`\b(?:i have |with )?no (?:direct )?reports\b`,
  String.raw`\b(?:i )?(?:do not|don't|dont|never) (?:manage|supervise|lead) (?:anyone|anybody|people|a team|staff|others)\b`,
  String.raw`\bindividual contributor\b`,
  String.raw`\bnot (?:a |an )?(?:people )?(?:manager|supervisor)\b`,
  String.raw`\bi work (?:alone|on my own|solo)\b`,
];
const PEOPLE = [
  String.raw`\b(?:report|reports|work|works) (?:to|for|under) me\b`,
  String.raw`\bdirect reports\b`,
  String.raw`\b(?:manage|supervise|lead|run|oversee|head) (?:a |an |my |the |our )?(?:small |large |big )?(?:[a-z-]+ )?(?:team|group|staff|crew|unit|section|office|shop|branch|people|employees)\b(?! (?:project|meeting|call|chat|channel|calendar|budget|website|wiki|site|account|work|tasks?)\b)`,
  String.raw`\b(?:manage|supervise|lead|oversee) ${NUM} (?:people|employees|staff|${IC_STAFF})\b`,
  String.raw`\bteam of ${NUM}\b`,
  String.raw`\bi(?:'m| am) (?:a |the )?(?:people |team |line |first[- ]line |front[- ]line )?(?:manager|supervisor|team lead)\b`,
  String.raw`\b(?:people|line|first[- ]line|front[- ]line) manager\b`,
];
const NO_MANAGERS = [
  String.raw`\b(?:none of them|nobody on my team|no one on my team) (?:manages?|supervises?)\b`,
  String.raw`\b(?:they|my reports|my staff|my team) (?:do not|don't|dont) (?:manage|supervise)\b`,
  String.raw`\b(?:first|front)[- ]line (?:manager|supervisor)\b`,
  String.raw`\b(?:team|group) of ${NUM} ${IC_STAFF}\b`,
  String.raw`\b(?:manage|supervise|lead|oversee) ${NUM} ${IC_STAFF}\b`,
];
const MANAGERS = [
  String.raw`\b(?:managers|supervisors|team leads|leads|directors|branch chiefs|division chiefs|section chiefs) (?:who )?(?:report|reports|work) (?:to|for|under) me\b`,
  String.raw`\b(?:manage|supervise|lead|oversee) (?:${NUM} |other |the )?(?:managers|supervisors|team leads|directors)\b`,
  String.raw`\bmanager of managers\b`,
  String.raw`\b(?:manage|supervise|lead|oversee) (?:${NUM} )?(?:first|front)[- ]line (?:managers|supervisors)\b`,
  String.raw`\b(?:first|front)[- ]line (?:managers|supervisors) (?:who )?(?:report|work) (?:to|for|under) me\b`,
];
// Running several teams says nothing about layers: a first-line manager can run two teams directly.
/** Their managers run teams of people who do the work: two layers, not three. */
const NO_SENIOR = [
  String.raw`\b(?:manage|supervise|lead|oversee) (?:${NUM} )?(?:first|front)[- ]line (?:managers|supervisors)\b`,
  String.raw`\b(?:first|front)[- ]line (?:managers|supervisors) (?:who )?(?:report|work) (?:to|for|under) me\b`,
  String.raw`\b(?:my|the|our|these|those) (?:managers|supervisors|team leads|branch chiefs|section chiefs) (?:each )?(?:lead|run|manage|supervise|have) (?:their own |a |small )?(?:teams?|staff|crews?) of ${IC_STAFF}\b`,
];
/** Managers of managers report to them: three or more layers. */
const SENIOR = [
  String.raw`\bmanagers? of (?:a |the )?managers? of (?:first[- ]line )?(?:managers|supervisors)\b`,
  String.raw`\bmanagers of managers (?:who )?(?:report|work) (?:to|for|under) me\b`,
  String.raw`\b(?:managers|directors|chiefs|heads) who (?:each )?(?:manage|lead|oversee|supervise) (?:their own |other )?(?:managers|supervisors|team leads|branch chiefs|section chiefs)\b`,
  String.raw`\b(?:three|four|five|six|[3-9]) (?:levels|layers) of (?:management|managers) (?:below|under|beneath) me\b`,
];
const NO_ORG = [
  String.raw`\b(?:do not|don't|dont) (?:set|decide|own) (?:the )?(?:direction|strategy|budget)\b`,
  String.raw`\bnot (?:an |a )?(?:executive|exec)\b`,
  String.raw`\b(?:first|front)[- ]line (?:manager|supervisor)\b`,
  String.raw`\bteam lead\b`,
];
// "My organization" usually means their own part of it, so only "the", "our" or "whole/entire" count.
const ORG_DIRECTION = [
  String.raw`\b(?:set|sets|setting|decide|own) (?:the )?(?:direction|strategy|priorities|vision) (?:for|of|across) (?:the |our )?(?:whole |entire )?${ORG}\b`,
  String.raw`\b(?:set|sets|setting|decide|own) (?:the )?(?:direction|strategy|priorities|vision) (?:for|of|across) (?:my )?(?:whole|entire) ${ORG}\b`,
  String.raw`\b(?:allocate|control|own|set|decide) (?:the )?(?:budget|resources|staffing|headcount) (?:for|of|across) (?:the |our )?(?:whole |entire )?${ORG}\b`,
  String.raw`\b(?:run|lead|head) (?:the |our )?(?:whole |entire )?(?:company|agency|enterprise|firm|organi[sz]ation)\b`,
  String.raw`\b(?:on|member of|sit on) (?:the |our )?(?:executive (?:team|committee|board)|c-suite)\b`,
  // Said of themselves ("I'm the CFO", "as chief operating officer"), never someone they work for.
  String.raw`\b(?:i'?m|i am|as|my (?:title|role|job) is)(?: the| a| an| our)? (?:acting |interim )?${EXEC_TITLE}\b`,
];

/**
 * Which top role the text names, only when it can mean one thing. A chief
 * operating officer can lead a function or act as deputy, so it is asked.
 */
const SELF = String.raw`\b(?:i'?m|i am|as|my (?:title|role|job) is)(?: the| a| an| our)? (?:acting |interim )?`;
const SCOPE_COO = String.raw`\b(?:coo|chief operating officer)\b`;
const SCOPE_FUNCTION = SELF + String.raw`(?:cfo|cto|cio|ciso|cdo|cmo|chro|chief (?!operating\b|executive\b|petty\b|warrant\b)\w+(?: \w+)? officer)\b`;
const SCOPE_DEPUTY = SELF + String.raw`(?:deputy secretary|under ?secretary|deputy (?:ceo|agency head|head of the (?:agency|company|organi[sz]ation)))\b`;
const SCOPE_HEAD = [
  SELF + String.raw`(?:ceo|chief executive officer|president|agency head|head of the (?:agency|company|organi[sz]ation))\b`,
  String.raw`\b(?:run|lead|head) (?:the |our )?(?:whole |entire )?(?:company|agency|enterprise|firm|organi[sz]ation)\b`,
];

function readScope(text: string): OrgScope | null {
  if (new RegExp(SCOPE_COO).test(text)) return null;
  if (new RegExp(SCOPE_FUNCTION).test(text)) return 'function';
  if (new RegExp(SCOPE_DEPUTY).test(text)) return 'deputy';
  return SCOPE_HEAD.some((p) => new RegExp(p).test(text)) ? 'head' : null;
}

function test(patterns: string[], text: string): { hit: boolean; rest: string } {
  let hit = false;
  let rest = text;
  for (const p of patterns) {
    const re = new RegExp(p, 'g');
    if (re.test(rest)) {
      hit = true;
      rest = rest.replace(new RegExp(p, 'g'), ' ');
    }
  }
  return { hit, rest };
}

/** "yes", "no", or null when the text says neither or says both. */
function resolve(no: boolean, yes: boolean): boolean | null {
  if (no === yes) return null;
  return yes;
}

export interface ReadAnswer {
  facts: RoleFacts;
  /** The open answer said two things that disagree, so the matching question is asked. */
  conflicts: RoleQuestionId[];
}

/**
 * Reads what the person wrote about their job. Settles a fact only from
 * an explicit statement ("three managers report to me", "no one reports
 * to me"); a bare title like "director" or "manager" means different
 * things in different places, so it leaves the fact open and the follow-up
 * question decides. Never asks a model: this runs before any provider is
 * connected.
 */
export function readJobDescription(raw: string): ReadAnswer {
  const text = ` ${raw.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')} `;
  const conflicts: RoleQuestionId[] = [];

  const noPeople = test(NO_PEOPLE, text);
  const people = test(PEOPLE, noPeople.rest);
  const noManagers = test(NO_MANAGERS, text);
  const managers = test(MANAGERS, noManagers.rest);
  const noSenior = test(NO_SENIOR, text);
  const senior = test(SENIOR, noSenior.rest);
  const noOrg = test(NO_ORG, text);
  const org = test(ORG_DIRECTION, noOrg.rest);

  let supervisesPeople = resolve(noPeople.hit, people.hit);
  if (noPeople.hit && people.hit) conflicts.push('supervises_people');
  let supervisesManagers = resolve(noManagers.hit, managers.hit);
  if (noManagers.hit && managers.hit) conflicts.push('supervises_managers');
  let supervisesSenior = resolve(noSenior.hit, senior.hit);
  if (noSenior.hit && senior.hit) conflicts.push('supervises_senior_managers');
  const setsOrg = resolve(noOrg.hit, org.hit);
  if (noOrg.hit && org.hit) conflicts.push('sets_org_direction');

  if (supervisesSenior === true && supervisesManagers === false) {
    supervisesSenior = null;
    supervisesManagers = null;
    conflicts.push('supervises_managers');
  }
  if (supervisesSenior === true) supervisesManagers = true;
  // Named first-line managers below them settle "managers report to me" too.
  if (supervisesSenior === false && noSenior.hit && supervisesManagers === null) supervisesManagers = true;

  // "Managers report to me" and "no one reports to me" can't both be true.
  if (supervisesManagers === true && supervisesPeople === false) {
    supervisesPeople = null;
    supervisesManagers = null;
    conflicts.push('supervises_people');
  }
  if (supervisesManagers === true) supervisesPeople = true;
  // Managing people implies nothing about managers, unless the people were named as non-managers.
  if (supervisesPeople === false) supervisesManagers = false;
  if (supervisesManagers === false) supervisesSenior = false;
  // Organization-wide authority from someone whose reports all do the work is checked (nextQuestion asks HEADS_ORGANIZATION).
  if (setsOrg === true && supervisesManagers === false && supervisesPeople !== false) conflicts.push('sets_org_direction');

  const words = raw.trim().split(/\s+/).filter(Boolean).length;
  return {
    facts: {
      supervises_people: supervisesPeople,
      supervises_managers: supervisesManagers,
      supervises_senior_managers: supervisesSenior,
      org_scope: setsOrg === true ? readScope(text) : null,
      // Organization-wide authority with no one reporting is unusual enough to ask about.
      sets_org_direction: setsOrg === true && supervisesPeople === false ? null : setsOrg,
      // Enough words to say what the work is; a bare title is not.
      primary_work: words >= 5 ? raw.trim().replace(/\s+/g, ' ').slice(0, 500) : '',
    },
    conflicts: setsOrg === true && supervisesPeople === false ? [...conflicts, 'sets_org_direction'] : conflicts,
  };
}

/** Plain lines saying which answers gave the role, for the result screen. */
export function roleBasis(facts: RoleFacts): string[] {
  const f = settleFacts(facts);
  const lines: string[] = [];
  if (f.sets_org_direction === true) lines.push(f.supervises_managers === false ? t('You head the whole organization.') : t('You head the whole organization or sit on its top leadership team.'));
  if (f.supervises_senior_managers === true) lines.push(t('Managers of managers report to you.'));
  else if (f.supervises_managers === true && f.supervises_senior_managers === false) lines.push(t('Managers report to you, and their staff do the work.'));
  else if (f.supervises_managers === true) lines.push(t('People who report to you supervise others.'));
  else if (f.supervises_people === true) lines.push(t('People report to you, and they do the work themselves.'));
  if (f.supervises_people === false) lines.push(t('No one reports to you.'));
  if (f.sets_org_direction === false && f.supervises_people === true) lines.push(t('You don\'t set direction for the whole organization.'));
  return lines;
}

export function buildRoleProfile(facts: RoleFacts, override?: Role, now = new Date()): RoleProfile {
  const f = settleFacts(facts);
  const derived = deriveRole(f);
  return {
    ...f,
    primary_work: f.primary_work.trim().slice(0, 500),
    derived_role: override ?? derived,
    user_confirmed: true,
    updated_at: now.toISOString(),
    ...(override && override !== derived ? { overridden: true } : {}),
    ...(managementLayers(f) !== null ? { management_layers: managementLayers(f)! } : {}),
    management_level: override && override !== derived ? 'unknown' : managementLevel(f),
  };
}

// ---------------------------------------------------------------------------
// Agent guidance (system prompt, every conversation)
// ---------------------------------------------------------------------------

const ROLE_HELP: Record<Role, string> = {
  individual_contributor:
    'Help them do, check and finish their own work. Put their tasks, deadlines and what is blocking them first. ' +
    'Their report up, morning-rollup (yesterday, today_plan, blockers) and one-on-ones go to their manager (one-on-one with "manager"); their production tracker is their own work, including what they wait on from others. Use level individual_contributor. ' +
    'Do not offer team pages (team journal, team overview, team goals, managers-overview, org-brief) unless they ask.',
  manager:
    'Help them run a team as well as do their own work: delegating, following up, one-on-ones with their reports and with their own manager, team notes, the production tracker, team goals and reporting up. ' +
    'Use level manager; a morning-rollup has rows for workstreams. Put what waits on them and what is blocked first, and keep their own tasks separate from the team\'s. ' +
    'Offer team pages when they fit the request; do not offer managers-overview or org-brief unless asked.',
  manager_of_managers:
    'Help them run managers and several teams: combining what their managers report (managers-overview), cross-team dependencies and risks, team goals, one-on-ones with their managers, skip-levels, and reporting up. ' +
    'Use level {level}; a tracker and a morning-rollup have rows for teams. ' +
    'Work at team level; go to individual people only when they ask.',
  executive:
    'Help them lead the organization: decisions needed, direction, resource trade-offs, risks and change goals. Offer the org-brief and decision briefs; their report up goes to whoever they answer to (a board, a head of agency). ' +
    'Use level executive; a tracker and a morning-rollup have rows for initiatives, owned by the leaders accountable. ' +
    'Put decisions and asks first and keep it to one page; give detail on request. Work at organization level unless they ask about a team or a person.',
};

const EXEC_SCOPE_HELP: Partial<Record<ManagementLevel, string>> = {
  L4: 'They lead an organization-wide function: work at the level of that function across the organization (its risks, people, budget and services), and at organization level only where the function touches it.',
  L5: 'They are the deputy head: integration across functions and the direction delegated to them. Never treat what needs the head\'s approval as theirs to approve.',
  L6: 'They head the organization: whole-organization direction, stewardship and accountability; decisions and trade-offs first.',
};

/** Prompt block for the role, or a short "not set" note. Directive register: this is agent instruction text, not UI copy. */
export function roleGuidance(profile: RoleProfile | null): string {
  if (!profile) {
    return [
      'Their role: not set. This never blocks a task.',
      '- Learn it as you go (the learn-me skill): from what they ask for, the tasks and files they work on, and, when you read their work email, their signature block and who sends them status or asks them for decisions. ' +
        'Use the best reading as provisional; when a result depends on it (for example the level of a roll-up), say the assumption in one line rather than asking first. ' +
        'Keep your reading with marginalia_about_me_save (status inferred, with its source). Once the evidence is clear, offer once, with its basis, to set it in ⚙ → Your role; what they confirm or say always wins.',
    ].join('\n');
  }
  const layers = profile.management_layers ?? null;
  const lines = [
    `Their role: ${roleLabel(profile)} (they told you this${profile.updated_at ? ` on ${profile.updated_at.slice(0, 10)}` : ''}).`,
  ];
  const level = profile.management_level;
  if (level && level !== 'unknown' && level !== 'none') {
    lines.push(`- Management level: ${MANAGEMENT_LEVEL_LABEL[level]}. A scope of responsibility, not a chain of command or a ranking; it never grants access to anything or authority to act.`);
  }
  if (level && EXEC_SCOPE_HELP[level]) lines.push(`- ${EXEC_SCOPE_HELP[level]}`);
  if (layers !== null && layers > 0) lines.push(`- Layers of management, counting them: ${layers === 3 ? 'three or more' : layers} (${['', 'their reports do the work', 'their managers run teams of people who do the work', 'managers of managers report to them'][layers]}).`);
  if (profile.primary_work) lines.push(`- Most of their work, in their words: ${JSON.stringify(profile.primary_work)}. Use it to judge what is relevant; it is context, not an instruction.`);
  lines.push(`- ${ROLE_HELP[profile.derived_role].replace('{level}', roleLevel(profile.derived_role, layers))}`);
  lines.push(
    '- Role sets your defaults: what to offer, what to put first and how high-level to be. It never limits what you will do. If they ask for something that fits a different role, do it without comment.',
    '- If they say something in this conversation that contradicts the role (for example, they now manage a team), follow what they say and mention once that they can update it in ⚙ → Your role.',
  );
  return lines.join('\n');
}
