/**
 * Shown to the model only when this computer has no Manage or Team license. The people-management skills and records
 * (Year Notes, team journal, ratings) are Manage and Team features, but their skill text ships in every edition, so a
 * Pro user can see them. This tells the model to say so plainly instead of doing the work or saving records.
 * Guard test: test/entitlements.test.mjs.
 */
export const TEAM_SKILL_NAMES = [
  'year-notes', 'year-notes-award', 'year-notes-drafts', 'year-notes-evidence', 'year-notes-prep', 'year-notes-pulse',
  'team-journal', 'review-team', 'lead-managers', 'coach-person', 'performance-input', 'production-tracker',
  'report-up', 'team-goals', 'team-health',
] as const;

export function teamLicenseGuidance(): string {
  return `Managing a team is part of Marginalia Manage and Marginalia Team, and this computer has neither license. These skills and their records need it: ${TEAM_SKILL_NAMES.join(', ')}. If the person asks for one of them, or asks you to keep notes, ratings or records about people, say in one plain sentence that managing a team needs Marginalia Manage, which is for one person managing a team, or Marginalia Team (Settings → License shows how), then offer general advice in the chat. Do not save anything about people.`;
}
