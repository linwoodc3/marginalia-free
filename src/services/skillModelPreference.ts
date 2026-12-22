/**
 * A person's own pick of which model runs a given skill, chosen by comparing
 * models on that skill. Pure logic, no Obsidian: the view reads and applies it.
 */

/** One saved pick. Keyed by skill name in settings.skillModelPicks. */
export interface SkillModelPick {
  providerId: string;
  model: string;
  /** ISO time the person chose it; shown so an old pick is easy to recognise. */
  chosenAt: string;
}

export interface PickProvider {
  id: string;
  displayName?: string;
  models: string[];
}

/** The English form the slash menu writes; the localized form is checked too. */
export const SKILL_PROMPT_TEMPLATE_EN = 'Use the "{0}" skill: ';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The skill a message asks for, when it starts the way the slash menu writes
 * it ("Use the "name" skill: …"), in English or the interface language.
 * Only names of installed skills count; a quoted name that is not a skill,
 * or a skill named somewhere later in the message, is not a match.
 */
export function skillNamedInPrompt(text: string, skillNames: readonly string[], localizedTemplate?: string): string | null {
  const trimmed = text.trimStart();
  if (!trimmed || skillNames.length === 0) return null;
  const templates = [...new Set([SKILL_PROMPT_TEMPLATE_EN, localizedTemplate].filter((t): t is string => Boolean(t && t.includes('{0}'))))];
  // Longest names first, so "report" never wins over "report-weekly".
  const names = [...skillNames].sort((a, b) => b.length - a.length);
  for (const template of templates) {
    const [before, after] = template.split('{0}');
    const head = before.trimStart();
    for (const name of names) {
      const prefix = head + name + after.trimEnd();
      if (trimmed.startsWith(prefix)) return name;
    }
    // Same wording, different letter case in the name (typed by hand).
    const loose = new RegExp(`^${escapeRegExp(head)}(.+?)${escapeRegExp(after.trimEnd())}`, 'i');
    const found = trimmed.match(loose)?.[1];
    if (found) {
      const byCase = names.find((n) => n.toLowerCase() === found.toLowerCase());
      if (byCase) return byCase;
    }
  }
  return null;
}

export type ResolvedPick<P extends PickProvider> =
  | { status: 'none' }
  | { status: 'ready'; provider: P; model: string; pick: SkillModelPick }
  /** Saved, but the provider or the model is no longer connected. */
  | { status: 'unavailable'; pick: SkillModelPick };

/** What a saved pick means right now, given the connected providers. */
export function resolveSkillPick<P extends PickProvider>(
  picks: Record<string, SkillModelPick> | undefined,
  skillName: string | null,
  providers: readonly P[],
): ResolvedPick<P> {
  if (!skillName || !picks) return { status: 'none' };
  const pick = Object.prototype.hasOwnProperty.call(picks, skillName) ? picks[skillName] : undefined;
  if (!pick || !pick.providerId || !pick.model) return { status: 'none' };
  const provider = providers.find((p) => p.id === pick.providerId);
  if (!provider || !provider.models.includes(pick.model)) return { status: 'unavailable', pick };
  return { status: 'ready', provider, model: pick.model, pick };
}

/** A copy of the picks with one skill set (or removed when pick is null); never mutates the input. */
export function withSkillPick(
  picks: Record<string, SkillModelPick> | undefined,
  skillName: string,
  pick: SkillModelPick | null,
): Record<string, SkillModelPick> {
  const next: Record<string, SkillModelPick> = { ...(picks ?? {}) };
  if (pick) next[skillName] = pick;
  else delete next[skillName];
  return next;
}

/** The message a comparison sends: the task alone, or the task run through the chosen skill. */
export function comparisonPrompt(task: string, skillName: string | null, localizedTemplate?: string): string {
  const body = task.trim();
  if (!skillName) return body;
  const template = localizedTemplate && localizedTemplate.includes('{0}') ? localizedTemplate : SKILL_PROMPT_TEMPLATE_EN;
  return template.replace('{0}', skillName) + body;
}

/** The skill a SKILL.md path belongs to: the installed skill at that path, else its folder name. */
export function skillNameForPath(filePath: string, skills: readonly { name: string; path: string }[]): string | null {
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  const target = norm(filePath);
  const known = skills.find((s) => norm(s.path) === target || target.endsWith('/' + norm(s.path).split('/').slice(-2).join('/')));
  if (known) return known.name;
  const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length < 2 || !/^SKILL\.md$/i.test(parts[parts.length - 1])) return null;
  return parts[parts.length - 2] || null;
}

/** The task part of a message that starts with a skill instruction; the whole text when it does not. */
export function taskAfterSkillPrefix(text: string, skillName: string, localizedTemplate?: string): string {
  const trimmed = text.trimStart();
  for (const template of [localizedTemplate, SKILL_PROMPT_TEMPLATE_EN]) {
    if (!template || !template.includes('{0}')) continue;
    const [before, after] = template.split('{0}');
    const re = new RegExp(`^${escapeRegExp(before.trimStart())}${escapeRegExp(skillName)}${escapeRegExp(after.trimEnd())}`, 'i');
    const match = trimmed.match(re);
    if (match) return trimmed.slice(match[0].length).trim();
  }
  return text.trim();
}
