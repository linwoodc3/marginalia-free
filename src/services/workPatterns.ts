import type { AboutMeFact } from '../agent/aboutMe';

import { t } from '../i18n/t';
/**
 * Work patterns (archetypes) from what Marginalia has learned, for the small
 * profile in Settings → How I work. Model: knowledge-work suite
 * references/work-profile-model.md. Bar length follows fixed rules, never a
 * model's judgment: confirmed as primary 3, confirmed 2, Marginalia's reading
 * only 1. It says how established a pattern is, not confidence or performance.
 */
export const ARCHETYPE_NAMES: Record<string, string> = {
  administrative_supporter: 'Administrative supporter',
  executive_enabler: 'Executive enabler',
  operations_practitioner: 'Service and operations practitioner',
  content_producer: 'Knowledge and content producer',
  analyst_investigator: 'Analyst and investigator',
  specialist_advisor: 'Specialist and expert advisor',
  builder_problem_solver: 'Builder and problem solver',
  project_orchestrator: 'Project and program orchestrator',
  governance_steward: 'Governance and assurance steward',
  team_leader: 'Team leader',
  functional_division_leader: 'Functional or division leader',
  strategic_integrator: 'Strategic integrator',
  enterprise_executive: 'Enterprise executive',
};

/** What each pattern means in everyday words; the names above are the model's terms. */
export const ARCHETYPE_PLAIN: Record<string, string> = {
  administrative_supporter: 'Keeping records, schedules and requests moving',
  executive_enabler: 'Helping a leader prepare, decide and follow through',
  operations_practitioner: 'Delivering a service the same way, day after day',
  content_producer: 'Writing documents and keeping them current',
  analyst_investigator: 'Digging into evidence to answer questions',
  specialist_advisor: 'Giving expert advice in your field',
  builder_problem_solver: 'Building and fixing tools, systems and processes',
  project_orchestrator: 'Running projects: scope, milestones and people',
  governance_steward: 'Checking work against rules and standards',
  team_leader: 'Leading a team and helping people grow',
  functional_division_leader: 'Running several teams and their budgets',
  strategic_integrator: 'Lining up work across groups',
  enterprise_executive: 'Setting direction for the organization',
};

export interface WorkPattern { id: string; key: string; name: string; stage: 1 | 2 | 3; label: string; confirmed: boolean }

export function workPatterns(facts: AboutMeFact[]): WorkPattern[] {
  const byId = new Map<string, WorkPattern>();
  for (const f of facts) {
    if (f.category !== 'core_work' || !f.key.startsWith('archetype/')) continue;
    const id = f.key === 'archetype/primary' ? f.value.trim() : f.key.slice('archetype/'.length);
    if (!ARCHETYPE_NAMES[id]) continue;
    const confirmed = f.status === 'confirmed';
    const stage: 1 | 2 | 3 = !confirmed ? 1 : f.key === 'archetype/primary' ? 3 : 2;
    const prev = byId.get(id);
    if (prev && prev.stage >= stage) continue;
    byId.set(id, { id, key: f.key, name: ARCHETYPE_PLAIN[id], stage, confirmed, label: stage === 3 ? 'most of your work, you said so' : stage === 2 ? 'part of your work, you said so' : t('Marginalia’s guess') });
  }
  return [...byId.values()].sort((a, b) => b.stage - a.stage || a.name.localeCompare(b.name));
}
