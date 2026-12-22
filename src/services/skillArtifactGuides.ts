import guideData from './skillArtifactGuides.json';
import { artifactTypes } from '../agent/viz/artifacts';
import '../agent/viz/yearNotesArtifacts';
import type { ReportSpec } from '../agent/viz/viz';

import { t } from '../i18n/t';
interface GuideFamily { type: string; fields: string; form: string; gallery: string[] }
export interface SkillArtifactGuide extends GuideFamily {
  family: string;
  existing: boolean;
  fallback: boolean;
}

export const ARTIFACT_GUIDE_RULES = [
  'Artifact guides describe delivery, not permission to perform a task. Follow the skill and the user\'s requested format. Existing skill-specific artifact/template instructions take priority over the fallback guide; keep their human approval and saving rules.',
  'Chat is the default. Use a preview only for rows to scan/compare/act on or a record to revisit. A concise result, a real file link, or no material finding can be enough. Respect no-preview preferences. Never manufacture rows, urgency, statistics or a chart to fill a template.',
  'For a preview send data in a marginalia-artifact JSON fence with artifact, stable id, title, lead, basis:{read,unavailable,not_checked}, task and data. Chat answers on its own; preview holds detail. Update the same id on a meaningful follow-up. Use Marginalia\'s house renderer, not custom HTML/CSS. Native types use their validated schema; other named types use the generic fields/table layout, not a promised bespoke or interactive renderer.',
  'Lead with the next action or finding, keep source and uncertainty beside the claim, fold optional depth, and distinguish proposals from decisions. Mark factual basis; verified/corroborated needs sources from this run. Leave missing evidence visible. Never score or rank people. Do not replace a requested document, interactive workbench, image or website with a preview.',
  'The visual gallery is a design reference, not a menu of required charts or proof every pattern is supported by a native artifact builder. Use its simplest useful form: text for qualitative findings, table for exact comparisons, bars for comparable categories, line for measured time series, slope/dumbbell for comparable before/after values, calendar/Gantt for actual dates. A chart needs real data, units, source and a table twin. Use supported chart/report tools for figures. One accent only for what needs the reader; no decorative animation.',
].join('\n');

export function hasSkillArtifactGuide(body: string): boolean {
  return /artifact-design\.md|artifact-render\.md|marginalia-artifact|^#{1,6}[^\n]*(?:artifact|preview)\s+(?:guide|design|delivery|output)/im.test(body);
}

export function artifactGuideForSkill(skill: { name: string; body: string }): SkillArtifactGuide {
  const name = skill.name.trim().toLowerCase().split(':').pop()!;
  const yearNotesTypes: Record<string, string> = { 'year-notes': 'year-notes-record', 'year-notes-drafts': 'year-notes-draft',
    'year-notes-evidence': 'year-notes-draft', 'year-notes-prep': 'year-notes-prep', 'year-notes-pulse': 'year-notes-pulse', 'year-notes-award': 'year-notes-award' };
  if (yearNotesTypes[name]) return { family: 'year-notes', type: yearNotesTypes[name],
    fields: 'records:[authorized saved Year Notes records], subject, period, today; suggestions:[tool-produced Pulse candidates] for year-notes-pulse',
    form: t('Call year_notes action artifact for the authorized envelope. Use year-notes-team for the alphabetical record overview and year-notes-goals for approved story coverage. These are native read-only previews: the person approves or edits in Open Year Notes. Never insert private notebook content, infer ratings, treat story counts as performance, or mark source links as verified claims. Full draft wording stays beside its evidence gaps.'),
    gallery: ['text_block', 'table'], existing: hasSkillArtifactGuide(skill.body), fallback: false };
  const family = (guideData.skills as Record<string, string>)[name];
  if (family) return { ...(guideData.families as Record<string, GuideFamily>)[family], family, existing: hasSkillArtifactGuide(skill.body), fallback: false };
  return {
    family: 'fallback', type: 'skill-result', fields: 'result, items:[{item,basis,status,next_step}], limitations:[text]',
    form: t('Use the skill\'s actual output contract. Normally give its result in chat or the requested file. Only make a generic result preview when its detail warrants one; do not infer a specialized workflow from the skill name.'),
    gallery: ['text_block', 'table'], existing: hasSkillArtifactGuide(skill.body), fallback: true,
  };
}

/**
 * The shared delivery rules, sent with every message. Each skill's own route
 * and data contract (artifactGuideText) comes back with the skill when
 * marginalia_load_skill loads it, so the per-skill lines for every installed
 * skill (about 26,000 characters for 139 skills, measured 2026-10-17) are not
 * repeated in every request.
 */
export function artifactGuidesForPrompt(skills: { name: string; body: string }[]): string {
  if (!skills.length) return '';
  return '\n\n## Marginalia artifact guides\n' + ARTIFACT_GUIDE_RULES + '\n\nEach skill\'s artifact guide (its family, data fields and form) comes with the skill when you load it.';
}

/** One skill's artifact guide, appended to what marginalia_load_skill returns. */
export function artifactGuideText(skill: { name: string; body: string }): string {
  const g = artifactGuideForSkill(skill);
  return `## Marginalia artifact guide for ${skill.name}\n${skill.name}: ${g.family}${g.existing ? t(' (this skill\'s own artifact guide takes priority)') : ''}.\n` +
    `Artifact: ${g.type}. Renderer: ${artifactTypes().includes(g.type) ? 'native layout' : 'generic fields/table layout'}. Data fields: {${g.fields}}. ${g.form} Gallery references: ${g.gallery.join(', ')}.
${ARTIFACT_GUIDE_RULES}`;
}

/** Browse the same guide data in the catalogue, using the house report renderer. */
export function skillArtifactGuideSpec(): ReportSpec {
  const entries = Object.entries(guideData.skills);
  const native = new Set(artifactTypes());
  return {
    title: t('Skill artifact guides'),
    lead: t('Choose the form that helps finish the task. A short chat answer is often enough.'),
    basis: `${entries.length} curated skill mappings. This is a delivery reference, not a list of installed or enabled skills.`,
    blocks: [
      { kind: 'section', heading: t('Delivery rules'), fold: { open: true }, blocks: [{ kind: 'list', items: ARTIFACT_GUIDE_RULES.split('\n').map((text) => ({ text })) }] },
      ...Object.entries(guideData.families).map(([family, guide]) => ({
        kind: 'section' as const, heading: family, fold: { open: false, summary: `${entries.filter(([, f]) => f === family).length} skills · ${guide.type} · ${native.has(guide.type) ? 'native layout' : 'generic layout'}` },
        blocks: [
          { kind: 'note' as const, text: guide.form },
          { kind: 'facts' as const, items: [{ label: t('Skills'), value: entries.filter(([, f]) => f === family).map(([name]) => name).join(', ') }, { label: t('Data fields'), value: guide.fields.replace(/([,:|])/g, '$1 ') }] },
          { kind: 'links' as const, items: guide.gallery.map((pattern) => ({ label: pattern.replace(/_/g, ' '), href: `visual-gallery.html#${pattern}`, note: '— visual reference; use only when it helps this task' })) },
        ],
      })),
    ],
    source: 'src/services/skillArtifactGuides.json; Marginalia visual gallery',
    footnote: t('Delivery guidance maintained with Marginalia. Existing skill instructions and the user’s requested format take priority.'),
  };
}
