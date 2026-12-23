/**
 * Plain information about a research model, for people who don't know which to pick: its family
 * (models in one family share training, so they don't check each other independently) and a
 * rough strength/speed note read from the model's name. The note is a hint from the name only,
 * not a measurement; an unknown name says so.
 */
import { researchLineage } from './config';
import { t as i18nT } from '../i18n/t';

/** Family display names; literal i18nT calls so every name is extracted for translation. */
function familyLabel(lineage: string): string {
  switch (lineage) {
    case 'claude': return i18nT('Claude (Anthropic)');
    case 'gpt': return i18nT('GPT (OpenAI)');
    case 'gemini': return i18nT('Gemini and Gemma (Google)');
    case 'grok': return i18nT('Grok (xAI)');
    case 'deepseek': return i18nT('DeepSeek');
    case 'qwen': return i18nT('Qwen (Alibaba)');
    case 'llama': return i18nT('Llama (Meta)');
    case 'mistral': return i18nT('Mistral');
    case 'phi': return i18nT('Phi (Microsoft)');
    case 'nova': return i18nT('Nova (Amazon)');
    case 'nemotron': return i18nT('Nemotron (NVIDIA)');
    default: return i18nT('Unknown family');
  }
}

export type ModelTier = 'strongest' | 'balanced' | 'fastest' | 'default' | 'unknown';

/**
 * Current product names and where each maker places them, from the makers' own model lists.
 * Checked 2026-12-22 (sources: Marginalia help resources/AI model guides). Names are labels, not
 * rankings across makers: a tier says where a model sits in its own maker's line-up. Update this
 * table, and the family rules in config.ts, when line-ups change.
 */
export const MODEL_NAMES_AS_OF = '2026-12-22';
const PART = (words: string) => new RegExp(`(^|[-_.:/\\s])(${words})($|[-_.:/\\s\\d])`);
const NAMED_TIERS: [RegExp, ModelTier][] = [
  [PART('haiku|luna|hydrogen|helium|ministral|micro|lightning'), 'fastest'],
  [/deepseek-flash|nova-lite|nova-2-lite/, 'fastest'],
  [PART('fable|opus|astra|carbon|argon|magistral|premier'), 'strongest'],
  [/v4-pro|nemotron.*ultra/, 'strongest'],
  [PART('sonnet|sol|terra|neon|omni|bolt|super'), 'balanced'],
];

/** Rough tier from the model name; order matters (a "mini" of a strong line is still light). */
export function modelTier(model: string): ModelTier {
  const m = model.toLowerCase().trim();
  if (!m || m === 'default') return 'default';
  const named = NAMED_TIERS.find(([rule]) => rule.test(m));
  if (named) return named[1];
  // Tier words count only as whole name parts: "gemini" must not read as "mini".
  if (/haiku|(^|[-_.:/\s])(mini|nano|flash|lite|small)($|[-_.:/\s])|(^|[-_.:/\s])([1-9]|1[0-4])(\.\d)?b($|[-_.:/\s])/.test(m)) return 'fastest';
  if (/opus|\bpro\b|-pro|ultra|large|max|\bo[134]\b|(^|[-_:])(7\d|[1-9]\d\d)b\b|gpt-?5(?![-.]?(mini|nano))/.test(m)) return 'strongest';
  if (/sonnet|medium|\bplus\b|turbo|gpt-?4|chat|(^|[-_:])(1[5-9]|[2-6]\d)b\b/.test(m)) return 'balanced';
  return 'unknown';
}

function tierNote(tier: ModelTier): string {
  switch (tier) {
    case 'strongest': return i18nT('Most capable: best for hard questions; slower and uses more of your plan.');
    case 'balanced': return i18nT('Balanced: good for most research at moderate speed and cost.');
    case 'fastest': return i18nT('Fastest and lightest: good for quick checks; may miss subtle points.');
    case 'default': return i18nT('The runtime’s own default model.');
    default: return i18nT('No size information in the name; check your provider for details.');
  }
}

export function familyName(providerId: string, model: string): string {
  return familyLabel(researchLineage(providerId, model));
}

/** One line under a model row: family, then the tier note. */
/** A maker's own description where the name alone would mislead. */
function specialNote(model: string): string | undefined {
  const m = model.toLowerCase();
  if (PART('argon').test(m)) return i18nT('Retired by Google on 2026-12-15: calls now go to Carbon. Choose Carbon instead.');
  if (PART('terra').test(m)) return i18nT('Specialized for visual reasoning and computer use; Sol is the everyday choice.');
  if (PART('sonic').test(m)) return i18nT('A speech model: not suited to written research.');
  if (/deepseek-(flash|v4-pro)/.test(m)) return i18nT('Has thinking on and off modes; thinking is slower but more careful.');
  return undefined;
}

export function describeModel(providerId: string, model: string): string {
  const note = specialNote(model);
  const base = i18nT('{0} family. {1}', familyName(providerId, model), tierNote(modelTier(model)));
  return note ? `${base} ${note}` : base;
}

/** Label for a dropdown option: the model id with its tier in a few words. */
export function modelOptionLabel(model: string, label = model): string {
  const tier = modelTier(model);
  if (tier === 'default') return i18nT('Default (the runtime chooses)');
  if (tier === 'unknown') return label;
  const short = tier === 'strongest' ? i18nT('Most capable') : tier === 'balanced' ? i18nT('Balanced') : i18nT('Fastest');
  return `${label} · ${short}`;
}

/**
 * A starting lineup for someone who doesn't know what to pick: one model from each family
 * available (up to `max`), preferring a balanced model, then a strong one, then any.
 */
export function suggestLineup(providers: { id: string; models: string[] }[], max = 3): { providerId: string; model: string }[] {
  const rank: Record<ModelTier, number> = { balanced: 0, strongest: 1, default: 2, unknown: 3, fastest: 4 };
  const best = new Map<string, { providerId: string; model: string; score: number }>();
  for (const p of providers) {
    for (const model of p.models) {
      const lineage = researchLineage(p.id, model);
      const key = lineage === 'unknown' ? `unknown:${p.id}` : lineage;
      const score = rank[modelTier(model)];
      const seen = best.get(key);
      if (!seen || score < seen.score) best.set(key, { providerId: p.id, model, score });
    }
  }
  // Known families first: they give independent checks; unknown ones can't prove that.
  return [...best.entries()]
    .sort(([a], [b]) => Number(a.startsWith('unknown:')) - Number(b.startsWith('unknown:')))
    .slice(0, max)
    .map(([, v]) => ({ providerId: v.providerId, model: v.model }));
}
