import { t as i18nT } from '../i18n/t';
import type { AgentPurpose } from '../agent/team';

/**
 * Named helpers. When the coordinator hands part of a job to a helper (the
 * `task` tool, on every chat engine), its step shows a short name, its role and
 * an icon that moves while it works: "Scout (Research): Find renewal terms".
 */
export type HelperRole = AgentPurpose | 'auto';

/** Each role's icon is one of the bundled animated task icons. */
export const HELPER_ICONS: Record<HelperRole, string> = {
  research: 'search', analysis: 'bar-chart-2', writing: 'pencil', review: 'verify',
  judge: 'hypotheses', coding: 'code', custom: 'sparkles', auto: 'cross-check',
};

export function isHelperRole(value: unknown): value is HelperRole {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(HELPER_ICONS, value);
}

export function helperName(role: HelperRole): string {
  switch (role) {
    case 'research': return i18nT('Scout');
    case 'analysis': return i18nT('Tally');
    case 'writing': return i18nT('Scribe');
    case 'review': return i18nT('Checker');
    case 'judge': return i18nT('Referee');
    case 'coding': return i18nT('Builder');
    case 'auto': return i18nT('Second opinion');
    default: return i18nT('Helper');
  }
}

export function helperRoleLabel(role: HelperRole): string {
  switch (role) {
    case 'research': return i18nT('Research');
    case 'analysis': return i18nT('Analysis');
    case 'writing': return i18nT('Writing');
    case 'review': return i18nT('Review');
    case 'judge': return i18nT('Disinterested judge');
    case 'coding': return i18nT('Coding');
    case 'auto': return i18nT('Automatic reviewer');
    default: return i18nT('Other work');
  }
}

/** A configured specialist, as the coordinator addresses it (agentRuntimeName). */
export interface KnownHelper {
  runtimeName: string;
  name: string;
  purpose?: AgentPurpose;
  model: string;
  automatic?: boolean;
}

export interface HelperIdentity {
  role: HelperRole;
  icon: string;
  label: string;
}

// Checked in order; the first match wins. A helper with no clear role is a Helper.
const ROLE_WORDS: [AgentPurpose, RegExp][] = [
  ['judge', /\b(judge|adjudicat\w*|referee|weigh (?:up )?(?:the )?(?:answers|candidates|options))\b/i],
  ['review', /\b(review\w*|check\w*|verif\w*|audit\w*|proofread\w*|validat\w*|critiqu\w*|fact-check\w*)\b/i],
  ['coding', /\b(code|coding|script\w*|implement\w*|debug\w*|refactor\w*|program\w*|unit tests?|bug\w*)\b/i],
  ['analysis', /\b(analy[sz]\w*|calculat\w*|comput\w*|numbers?|statistic\w*|tabulat\w*|totals?|charts?|spreadsheets?|data)\b/i],
  ['writing', /\b(writ\w*|draft\w*|rewrit\w*|summari[sz]\w*|edit\w*|compos\w*|translat\w*|memo|outline\w*)\b/i],
  ['research', /\b(research\w*|find\w*|search\w*|look\w* up|investigat\w*|explor\w*|gather\w*|sources?|survey\w*|read\w*)\b/i],
];

export function guessHelperRole(text: string): AgentPurpose {
  return ROLE_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'custom';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Who a delegated step is, from the `task` call's arguments and the configured agent team. */
export function identifyHelper(args: unknown, known: KnownHelper[] = []): HelperIdentity {
  const input = args && typeof args === 'object' ? (args as Record<string, unknown>) : {};
  const type = text(input.subagent_type);
  const prompt = text(input.prompt);
  const task = text(input.description) || prompt.slice(0, 80);
  const agent = type ? known.find(a => a.runtimeName === type) : undefined;
  let role: HelperRole;
  let name: string;
  let roleLabel: string;
  if (agent?.automatic) {
    role = 'auto'; name = helperName(role); roleLabel = agent.model;
  } else if (agent) {
    role = agent.purpose ?? 'research';
    name = agent.name.trim() || helperName(role);
    roleLabel = helperRoleLabel(role);
  } else {
    role = type === 'explore' ? 'research' : guessHelperRole(`${task} ${prompt.slice(0, 200)}`);
    name = helperName(role);
    roleLabel = helperRoleLabel(role);
  }
  const label = task ? `${name} (${roleLabel}): ${task}` : `${name} (${roleLabel})`;
  return { role, icon: HELPER_ICONS[role], label };
}
