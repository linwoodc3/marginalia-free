import { toText } from './toText';
/**
 * The editorial design choice shared by every output Marginalia makes
 * (movies, PowerPoint, Word, PDF, report and chart pages), and the
 * instruction ledger that records what the person asked for.
 *
 * One choice, five options: Economist-inspired, Reuters-inspired,
 * NYT-inspired, Custom, or Choose for me. Pure TypeScript with no Node or
 * DOM imports: the movie player, the doc tools, the MCP server and the
 * settings UI all use it.
 *
 * Precedence, highest first: element > artifact > project > the person's
 * saved preference > the task-aware suggestion. An explicit colour or font
 * the person gave always wins over a preset's token. Changing the profile
 * changes visual tokens only: never facts, numbers, citations, scene order,
 * user-written text, geometry or interactions.
 */
import { contrastRatio, parseCssColor, readableAccent } from '../agent/viz/cssColor';
import { normalizeVisualStyle, SWD_RULES, VISUAL_STYLE_SPECS, type PageTokens, type VisualStyle } from './visualStyles';

import { t as i18nT } from '../i18n/t';
export const EDITORIAL_SCHEMA = 'marginalia.editorial/1';

export const EDITORIAL_PROFILES = ['economist-inspired', 'reuters-inspired', 'nyt-inspired', 'custom', 'choose-for-me'] as const;
export type EditorialProfile = (typeof EDITORIAL_PROFILES)[number];
/** What may be stored or passed: one of the five, or the legacy "clean" look kept for earlier projects. */
export type EditorialChoice = EditorialProfile | 'clean';
export type PresetProfile = 'economist-inspired' | 'reuters-inspired' | 'nyt-inspired';

export const EDITORIAL_LABELS: Record<EditorialChoice, string> = {
  'economist-inspired': 'Economist-inspired',
  'reuters-inspired': 'Reuters-inspired',
  'nyt-inspired': 'NYT-inspired',
  custom: 'Custom',
  'choose-for-me': 'Choose for me',
  clean: 'Clean professional',
};

export const EDITORIAL_HELP: Record<EditorialChoice, string> = {
  'economist-inspired': 'Analytical and direct: the headline states the finding, red marks the one thing that matters.',
  'reuters-inspired': 'Documentary and source-forward: precise annotations, chronology, orange marks, sources always visible.',
  'nyt-inspired': 'Narrative: serif headlines, black and white with sparse saffron, generous space, gradual reveal.',
  custom: 'Your colours and font. Marginalia keeps them exactly and checks they stay readable.',
  'choose-for-me': 'Marginalia picks from the content (data, timeline or story) and tells you which, so you can switch.',
  clean: 'Warm white, ink rule, one deep green accent, system font.',
};

const PROFILE_STYLE: Record<PresetProfile | 'clean', VisualStyle> = {
  'economist-inspired': 'economist', 'reuters-inspired': 'reuters', 'nyt-inspired': 'nyt', clean: 'clean',
};
const STYLE_PROFILE: Record<VisualStyle, PresetProfile | 'clean'> = { economist: 'economist-inspired', reuters: 'reuters-inspired', nyt: 'nyt-inspired', clean: 'clean' };

export function styleForProfile(profile: PresetProfile | 'clean'): VisualStyle { return PROFILE_STYLE[profile]; }
export function profileForStyle(style: VisualStyle): PresetProfile | 'clean' { return STYLE_PROFILE[style]; }

/** Accepts what people and agents say: "Economist", "nyt-inspired", "custom", "choose for me", "auto", "clean". */
export function normalizeEditorialChoice(value: unknown): EditorialChoice | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!v) return null;
  if (['chooseforme', 'choose', 'auto', 'automatic', 'pickforme', 'suggest', 'recommend'].includes(v)) return 'choose-for-me';
  if (['custom', 'mine', 'brand', 'own', 'myown'].includes(v)) return 'custom';
  const style = normalizeVisualStyle(value);
  return style ? STYLE_PROFILE[style] : null;
}

export function isEditorialChoice(value: unknown): value is EditorialChoice {
  return typeof value === 'string' && (value === 'clean' || (EDITORIAL_PROFILES as readonly string[]).includes(value));
}

/** The person's own tokens. Every value given is kept exactly; nothing is silently replaced. */
export interface CustomDesign {
  /** The preset the rest of the tokens start from (default clean). */
  base?: VisualStyle;
  background?: string;
  surface?: string;
  ink?: string;
  muted?: string;
  accent?: string;
  font?: 'sans' | 'serif' | 'mono';
}
const CUSTOM_COLORS = ['background', 'surface', 'ink', 'muted', 'accent'] as const;
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export type EditorialTarget = 'pptx' | 'docx' | 'pdf' | 'html' | 'html-graphic' | 'movie' | 'mp4';

/** What the content is, so Choose for me can say why it chose. */
export interface DesignTask {
  target: EditorialTarget;
  /** Movie scene types, or block kinds for pages and decks. */
  parts?: string[];
  /** Request text, headlines and captions. */
  text?: string;
}

/**
 * Choose for me: a stated, deterministic rule, so the reason can be shown
 * and the person can switch. Data signals (charts, tables, numbers) point to
 * Economist-inspired; chronology and evidence (timelines, time-lapses,
 * screenshots, dates) to Reuters-inspired; narrative (prose, quotes, people)
 * to NYT-inspired. Ties go to Economist-inspired.
 */
export function chooseProfileForTask(task: DesignTask): { profile: PresetProfile; reason: string; scores: Record<PresetProfile, number> } {
  const parts = task.parts ?? [];
  const text = (task.text ?? '').toLowerCase();
  const count = (names: string[]) => parts.filter((p) => names.includes(p)).length;
  const hits = (re: RegExp) => (text.match(re) ?? []).length;
  const data = count(['chart', 'table', 'figure', 'kpi', 'glance']) * 2 + Math.min(4, hits(/\d+(?:\.\d+)?\s*(?:%|percent|\$|million|billion|bn|m\b)/g));
  const chronology = count(['timeline', 'timelapse', 'screenshot', 'steps', 'map']) * 2 + Math.min(4, hits(/\b(timeline|chronolog|time-?lapse|what happened|walkthrough|tutorial|step|before and after|(19|20)\d\d)\b/g));
  const story = count(['text', 'document', 'quote', 'narrative', 'scrolly']) * 2 + Math.min(4, hits(/\b(story|people|person|experience|why|journey|profile|voices?)\b/g));
  const scores: Record<PresetProfile, number> = { 'economist-inspired': data, 'reuters-inspired': chronology, 'nyt-inspired': story };
  const best = (Object.entries(scores) as [PresetProfile, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));
  const profile = best[1] > 0 ? best[0] : 'economist-inspired';
  const why = profile === 'economist-inspired'
    ? (data ? `mostly data (${data} data signals: charts, tables, numbers)` : 'no strong signal, so the analytical default')
    : profile === 'reuters-inspired' ? `mostly chronology and evidence (${chronology} signals: timelines, screenshots, steps, dates)`
    : `mostly narrative (${story} signals: prose, quotes, people)`;
  return { profile, reason: i18nT("Chose {0} because the content is {1}. Switch any time; content stays the same.", EDITORIAL_LABELS[profile], why), scores };
}

/** One layer of the choice, from the most specific (element) to the least (preference). */
export interface DesignLayer {
  from: 'element' | 'artifact' | 'project' | 'preference';
  profile?: unknown;
  overrides?: CustomDesign;
}

export interface DesignTokens {
  ground: string;
  surface: string;
  ink: string;
  muted: string;
  /** The accent exactly as chosen: marks, rules, fills, highlight strokes. */
  accent: string;
  /** The accent when it carries words: the same hue made readable (4.5:1), or ink. */
  accentText: string;
  /** Text on an accent fill. */
  onAccent: string;
  grid: string;
  /** Grey for context: everything that is not the focus. */
  context: string;
  /** Extra series colours, in order, used only when a chart needs them. */
  series: string[];
  font: 'sans' | 'serif' | 'mono';
}

export interface ResolvedDesign {
  schema: typeof EDITORIAL_SCHEMA;
  /** What was asked for, before Choose for me ran. */
  requested: EditorialChoice;
  /** The profile drawn: a preset, custom, or clean. */
  profile: PresetProfile | 'custom' | 'clean';
  style: VisualStyle;
  chosenBy: DesignLayer['from'] | 'suggested';
  reason?: string;
  overrides: CustomDesign;
  tokens: DesignTokens;
  warnings: string[];
}

const hex6 = (c: string) => (c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c).toUpperCase();
const ratio = (a: string, b: string) => {
  const x = parseCssColor(a), y = parseCssColor(b);
  return x && y ? contrastRatio(x, y) : 21;
};

export class DesignError extends Error {}

/** Validates custom tokens: hex colours only, known fonts. Throws a DesignError naming the field. */
export function validateCustomDesign(input: unknown, where = 'overrides'): CustomDesign {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new DesignError(`${where} must be an object.`);
  const raw = input as Record<string, unknown>;
  const out: CustomDesign = {};
  for (const key of CUSTOM_COLORS) {
    const value = raw[key] ?? (key === 'ink' ? raw.text : key === 'background' ? raw.ground : undefined);
    if (value === undefined) continue;
    if (typeof value !== 'string' || !HEX.test(value)) throw new DesignError(`${where}.${key} must be a hex colour such as #1f232a.`);
    out[key] = hex6(value);
  }
  if (raw.font !== undefined) {
    if (raw.font !== 'sans' && raw.font !== 'serif' && raw.font !== 'mono') throw new DesignError(`${where}.font must be sans, serif or mono.`);
    out.font = raw.font;
  }
  if (raw.base !== undefined) {
    const base = normalizeVisualStyle(raw.base);
    if (!base) throw new DesignError(`${where}.base must be economist, reuters, nyt or clean.`);
    out.base = base;
  }
  return out;
}

/**
 * Resolves the layers into one design. Layers come most specific first; the
 * first that names a profile decides it, and colour overrides merge with the
 * more specific layer winning each key.
 */
export function resolveDesign(layers: DesignLayer[], task: DesignTask): ResolvedDesign {
  const warnings: string[] = [];
  let requested: EditorialChoice | null = null;
  let chosenBy: ResolvedDesign['chosenBy'] = 'suggested';
  for (const layer of layers) {
    if (layer.profile === undefined || layer.profile === null || layer.profile === '') continue;
    const choice = normalizeEditorialChoice(layer.profile);
    if (!choice) throw new DesignError(i18nT("Unknown design profile {0}. Use {1}.", JSON.stringify(layer.profile), EDITORIAL_PROFILES.join(', ')));
    requested = choice;
    chosenBy = layer.from;
    break;
  }
  const overrides: CustomDesign = {};
  for (const layer of [...layers].reverse()) Object.assign(overrides, validateCustomDesign(layer.overrides, `${layer.from}.overrides`));
  requested ??= 'choose-for-me';
  let profile: ResolvedDesign['profile'];
  let reason: string | undefined;
  if (requested === 'choose-for-me') {
    const chosen = chooseProfileForTask(task);
    profile = chosen.profile;
    reason = chosen.reason;
  } else profile = requested;
  if (profile === 'custom' && !CUSTOM_COLORS.some((k) => overrides[k]) && !overrides.font) warnings.push(i18nT('Custom was chosen without colours or a font, so it starts from the Clean look. Add accent, background, ink or font to make it yours.'));
  const style: VisualStyle = profile === 'custom' ? (overrides.base ?? 'clean') : PROFILE_STYLE[profile];
  const s = VISUAL_STYLE_SPECS[style];
  const ground = overrides.background ?? s.movie.background;
  const surface = overrides.surface ?? (overrides.background && !overrides.surface ? overrides.background : s.movie.surface);
  const ink = overrides.ink ?? s.movie.text;
  const muted = overrides.muted ?? s.movie.muted;
  const accent = overrides.accent ?? s.movie.accent;
  // A user accent keeps its exact value for marks; words in it get a readable version of the same hue.
  const accentText = overrides.accent ? readableAccent(accent, [ground, surface], 4.5) ?? ink : s.movie.accentText;
  const onAccent = ratio('#FFFFFF', accent) >= ratio('#111111', accent) ? '#FFFFFF' : '#111111';
  if (ratio(ink, ground) < 4.5) warnings.push(i18nT("Ink {0} on {1} is {2}:1, below 4.5:1; text will be hard to read. Your colours are kept as given.", ink, ground, ratio(ink, ground).toFixed(2)));
  if (ratio(muted, ground) < 4.5) warnings.push(i18nT("Secondary text {0} on {1} is {2}:1, below 4.5:1.", muted, ground, ratio(muted, ground).toFixed(2)));
  if (ratio(accent, ground) < 3) warnings.push(i18nT("Accent {0} is {1}:1 on {2}, so it is used for fills and marks with an ink edge, and words in the accent use {3}.", accent, ratio(accent, ground).toFixed(2), ground, accentText));
  const tokens: DesignTokens = {
    ground, surface, ink, muted, accent, accentText, onAccent,
    grid: s.light.grid,
    context: s.movie.context,
    series: s.palette.supporting.filter((c) => c.toUpperCase() !== accent.toUpperCase()),
    font: overrides.font ?? s.movie.font,
  };
  return { schema: EDITORIAL_SCHEMA, requested, profile, style, chosenBy, ...(reason ? { reason } : {}), overrides, tokens, warnings };
}

/** Light and dark page tokens for a resolved design; presets keep their tuned tokens, custom colours replace theirs. */
export function pageTokensFor(design: ResolvedDesign): { light: PageTokens; dark: PageTokens } {
  const s = VISUAL_STYLE_SPECS[design.style];
  const o = design.overrides;
  if (!CUSTOM_COLORS.some((k) => o[k])) return { light: s.light, dark: s.dark };
  const t = design.tokens;
  const light: PageTokens = { ...s.light, bg: t.ground, panel: t.surface, ink: t.ink, muted: t.muted, focus: t.accentText, mark: t.accent };
  const darkFocus = o.accent ? readableAccent(o.accent, [s.dark.bg, s.dark.panel], 4.5) ?? s.dark.focus : s.dark.focus;
  return { light, dark: { ...s.dark, focus: darkFocus, mark: o.accent ?? s.dark.focus } };
}

/** Office (Word, PowerPoint, PDF) tokens: 6-digit hex without '#', fonts by name. */
export function officeTokensFor(design: ResolvedDesign): { headFont: string; bodyFont: string; ink: string; muted: string; accent: string; mark: string; background: string; rule: string } {
  const s = VISUAL_STYLE_SPECS[design.style].office;
  const o = design.overrides;
  const strip = (c: string) => c.replace('#', '').toUpperCase();
  const font = o.font === 'serif' ? 'Georgia' : o.font === 'mono' ? i18nT('Consolas') : o.font === 'sans' ? i18nT('Arial') : undefined;
  return {
    headFont: font ?? s.headFont, bodyFont: font ?? s.bodyFont,
    ink: o.ink ? strip(o.ink) : s.ink, muted: o.muted ? strip(o.muted) : s.muted,
    accent: o.accent ? strip(design.tokens.accentText) : s.accent,
    mark: o.accent ? strip(o.accent) : s.mark,
    background: o.background ? strip(o.background) : s.background,
    rule: o.accent ? strip(o.accent) : s.rule,
  };
}

/** A short, plain description of the result, for tool replies and file metadata. */
export function describeDesign(design: ResolvedDesign): string {
  const label = EDITORIAL_LABELS[design.profile];
  const how = design.requested === 'choose-for-me' ? i18nT(' (chosen for you)') : '';
  const own = Object.keys(design.overrides).filter((k) => k !== 'base');
  return `${label}${how}${own.length ? `, with your ${own.join(', ')}` : ''}`;
}

// ---- Instruction ledger ----

export type RequirementKind = 'typing' | 'timelapse' | 'highlight' | 'callout' | 'style' | 'color' | 'duration' | 'aspect' | 'words' | 'animation' | 'source' | 'map' | 'scrollytelling' | 'chart' | 'illustration' | 'video' | 'other';
export type RequirementStatus = 'pending' | 'passed' | 'failed' | 'unverified';
export const REQUIREMENT_KINDS: RequirementKind[] = ['typing', 'timelapse', 'highlight', 'callout', 'style', 'color', 'duration', 'aspect', 'words', 'animation', 'source', 'map', 'scrollytelling', 'chart', 'illustration', 'video', 'other'];

/** One explicit request, kept in the person's own words. */
export interface Requirement {
  id: string;
  /** The person's exact words; never paraphrased away. */
  exactRequest: string;
  priority: 'hard' | 'preference' | 'default';
  kind?: RequirementKind;
  /** Where it applies: a scene id, "slide 3", "artifact". */
  scope?: string;
  acceptanceTest: string;
  status?: RequirementStatus;
  /** How the output meets it (filled in by the check). */
  implementation?: string;
  /** What the check found. */
  evidence?: string;
  /** When the format cannot do it: what it cannot do and the companion offered instead. */
  limitation?: string;
  /** Semantic (spec) and render (actual frames/pages) checks, kept apart. */
  checks?: { semantic: RequirementStatus; render: RequirementStatus };
}

/** Guesses the kind from the person's words when the agent did not say. */
export function inferRequirementKind(text: string): RequirementKind {
  const t = text.toLowerCase();
  if (/\btyp(e|es|ing|ed)\b|typewriter/.test(t)) return 'typing';
  if (/time-?\s?lapse|timelapse|over time|sped[- ]up process/.test(t)) return 'timelapse';
  if (/scrolly|scroll-?telling|scroll through|as (you|they) scroll/.test(t)) return 'scrollytelling';
  if (/\bmaps?\b|latitude|longitude|lat\/?lon|coordinates|choropleth|\bglobe\b|fly (to|over)|provinces?|countries/.test(t)) return 'map';
  if (/screen recording|video clip|footage|\.mp4\b|play the (video|clip)/.test(t)) return 'video';
  if (/illustrat|\bicons?\b|drawing|pictogram|cartoon|moving picture/.test(t)) return 'illustration';
  if (/highlight|circle|box around|point (to|at)|emphasi[sz]e (this|the)/.test(t)) return 'highlight';
  if (/callout|annotation|label/.test(t)) return 'callout';
  if (/economist|reuters|nyt|new york times|style|look like|professional/.test(t)) return 'style';
  if (/#[0-9a-f]{3,6}\b|colou?r/.test(t)) return 'color';
  if (/\b\d+\s*(s|sec|seconds?|minutes?|min)\b|duration|long/.test(t)) return 'duration';
  if (/16:9|4:3|9:16|1:1|portrait|landscape|square|aspect/.test(t)) return 'aspect';
  if (/source|cite|citation/.test(t)) return 'source';
  if (/\b(chart|graph|plot|scatter|histogram|treemap|sankey|waterfall|heatmap|gantt|slopegraph|dumbbell|waffle|bullet graph|boxplot|network graph|flow ?chart|radar|spider)\b/.test(t)) return 'chart';
  if (/animat|fade|slide in|zoom|pan/.test(t)) return 'animation';
  if (/"[^"]+"|exact words|verbatim|say/.test(t)) return 'words';
  return 'other';
}

/**
 * What each format can truly do with each kind of request. "static" means a
 * truthful still equivalent; "none" means the format cannot do it at all and
 * the check fails with a limitation and a companion suggestion.
 */
export const FORMAT_SUPPORT: Record<EditorialTarget, Partial<Record<RequirementKind, 'native' | 'static' | 'none'>>> = {
  movie: { typing: 'native', timelapse: 'native', highlight: 'native', callout: 'native', animation: 'native' },
  mp4: { typing: 'native', timelapse: 'native', highlight: 'native', callout: 'native', animation: 'native' },
  html: { typing: 'none', timelapse: 'static', highlight: 'native', callout: 'native', animation: 'none' },
  'html-graphic': { typing: 'none', timelapse: 'static', highlight: 'native', callout: 'native', animation: 'none' },
  pptx: { typing: 'none', timelapse: 'static', highlight: 'native', callout: 'native', animation: 'none' },
  docx: { typing: 'none', timelapse: 'static', highlight: 'static', callout: 'static', animation: 'none' },
  pdf: { typing: 'none', timelapse: 'static', highlight: 'static', callout: 'static', animation: 'none' },
};

const COMPANION = 'Offer an interactive movie or MP4 (marginalia_make_movie) as a companion; do not substitute it silently.';

/** Validates a ledger: ids, exact words, priority and test are required; kinds are inferred when missing. */
export function validateRequirements(input: unknown, where = 'requirements'): { requirements: Requirement[]; errors: string[] } {
  const errors: string[] = [];
  if (input === undefined) return { requirements: [], errors };
  if (!Array.isArray(input)) return { requirements: [], errors: [`${where} must be an array of {id, exactRequest, priority, acceptanceTest}.`] };
  const ids = new Set<string>();
  const requirements: Requirement[] = [];
  input.forEach((value, i) => {
    const at = `${where}[${i}]`;
    if (!value || typeof value !== 'object' || Array.isArray(value)) { errors.push(`${at} must be an object.`); return; }
    const r = value as Record<string, unknown>;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
    if (!id) errors.push(`${at}.id is required.`);
    else if (ids.has(id)) errors.push(`${at}.id ${id} is used twice.`);
    ids.add(id);
    if (typeof r.exactRequest !== 'string' || !r.exactRequest.trim()) errors.push(`${at}.exactRequest must hold the person's exact words.`);
    if (r.priority !== 'hard' && r.priority !== 'preference' && r.priority !== 'default') errors.push(`${at}.priority must be hard, preference or default.`);
    if (typeof r.acceptanceTest !== 'string' || !r.acceptanceTest.trim()) errors.push(`${at}.acceptanceTest must say how it will be checked.`);
    if (r.kind !== undefined && !REQUIREMENT_KINDS.includes(r.kind as RequirementKind)) errors.push(`${at}.kind must be one of ${REQUIREMENT_KINDS.join(', ')}.`);
    requirements.push({
      id, exactRequest: toText(r.exactRequest ?? ''), priority: (r.priority as Requirement['priority']) ?? 'hard',
      kind: (r.kind as RequirementKind | undefined) ?? inferRequirementKind(toText(r.exactRequest ?? '')),
      ...(typeof r.scope === 'string' ? { scope: r.scope } : {}),
      acceptanceTest: toText(r.acceptanceTest ?? ''),
    });
  });
  return { requirements, errors };
}

/**
 * Checks a ledger against one output. `facts` says what the output really
 * contains (filled in by each producer from its own spec); requirements the
 * format cannot meet fail with a limitation. Render checks stay
 * "unverified" until someone or something has looked at real output.
 */
export function evaluateRequirements(target: EditorialTarget, requirements: Requirement[], facts: (r: Requirement) => { ok: boolean | null; implementation?: string; evidence?: string } | undefined, rendered: RequirementStatus = 'unverified'): Requirement[] {
  return requirements.map((r) => {
    const support = FORMAT_SUPPORT[target][r.kind ?? 'other'];
    if (support === 'none') {
      return { ...r, status: r.priority === 'hard' ? 'failed' : 'unverified', checks: { semantic: 'failed', render: 'unverified' }, limitation: `${target.toUpperCase()} cannot do "${r.kind}" (for example, a document cannot type characters). ${COMPANION}` };
    }
    const found = facts(r);
    const semantic: RequirementStatus = !found || found.ok === null ? 'unverified' : found.ok ? 'passed' : 'failed';
    const status: RequirementStatus = semantic === 'failed' ? 'failed' : semantic === 'passed' && rendered === 'passed' ? 'passed' : rendered === 'failed' ? 'failed' : 'unverified';
    return {
      ...r, status, checks: { semantic, render: rendered },
      ...(found?.implementation ? { implementation: found.implementation } : {}),
      ...(found?.evidence ? { evidence: found.evidence } : {}),
      ...(support === 'static' ? { limitation: `${target.toUpperCase()} shows a still equivalent of "${r.kind}", not motion. ${COMPANION}` } : {}),
    };
  });
}

/** "3/4 explicit requirements met in the spec; 1 failed (...); render not yet checked." */
export function ledgerSummary(requirements: Requirement[]): string {
  if (!requirements.length) return i18nT('No explicit requirements recorded.');
  const failed = requirements.filter((r) => r.status === 'failed');
  const semantic = requirements.filter((r) => r.checks?.semantic === 'passed').length;
  const rendered = requirements.filter((r) => r.checks?.render === 'passed').length;
  return `${semantic}/${requirements.length} explicit requirements met in the spec; ${rendered}/${requirements.length} confirmed in rendered output` +
    (failed.length ? `; failed: ${failed.map((r) => `${r.id} ("${r.exactRequest.slice(0, 60)}")${r.limitation ? ` - ${r.limitation.split('.')[0]}` : ''}`).join('; ')}` : '') + '.';
}

/** The agent instruction for a chosen profile: where it goes in each tool. */
export function editorialInstruction(choice: EditorialChoice, custom?: CustomDesign): string {
  const own = custom && Object.keys(custom).length ? ` Custom tokens (keep exactly): ${JSON.stringify(custom)}.` : '';
  const how = choice === 'choose-for-me'
    ? 'Let Marginalia choose: pass profile "choose-for-me"; the tool picks from the content, returns which profile and why, and you tell the person in one line so they can switch.'
    : `Pass profile "${choice}"${choice === 'custom' ? ' with the overrides below' : ''}.`;
  return `Design: ${EDITORIAL_LABELS[choice]}. ${EDITORIAL_HELP[choice]} ${how} Movies: make_movie spec.design {profile, overrides}. Reports and dashboards: make_report spec.design. Word, PowerPoint and PDF: doc-tools args design {profile, overrides}. An explicit colour, font or effect the person asked for beats the preset. Record each explicit instruction (typing, time-lapse, highlights, exact words, colours, duration) in requirements [{id, exactRequest (their exact words), priority:"hard", acceptanceTest}] and report the ledger summary the tool returns. Inspired-by styles only: no publication names, logos, mastheads or proprietary fonts. ${SWD_RULES}${own}`;
}
