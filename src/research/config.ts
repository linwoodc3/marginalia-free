export const SOURCE_EXTENSIONS = new Set(['md', 'txt', 'csv', 'tsv', 'json', 'yaml', 'yml', 'docx', 'pdf', 'pptx', 'xlsx', 'xls', 'ods', 'eml', 'msg', 'oft']);
/** Model ids no research task can use: generation-only or non-chat endpoints. */
export function isResearchCapable(model: string): boolean {
    return !/(embed|tts|transcribe|whisper|dall-e|image|imagen|veo|sora|lyria|audio|realtime|moderation|babbage|davinci|computer-use)/i.test(model);
}
/**
 * A model's family from its id. Families matter because models trained by one maker don't check
 * each other independently. Besides maker words (claude, gpt…), current product names count too,
 * as whole name parts, from the makers' own model lists as of 2026-12-22 (see MODEL_NAMES_AS_OF in
 * modelInfo.ts): Claude Haiku/Sonnet/Opus/Fable, GPT Luna/Terra/Sol/Astra, Gemini
 * Hydrogen/Helium/Neon/Argon/Carbon. Gemma is Google's open family, so it shares Gemini's lineage.
 */
const PART = (words: string) => new RegExp(`(^|[-_.:/\\s])(${words})($|[-_.:/\\s\\d])`);
const FAMILY_RULES: [RegExp, string][] = [
    [/claude|anthropic/, 'claude'], [PART('haiku|sonnet|opus|fable'), 'claude'],
    [/gemini|gemma/, 'gemini'], [PART('hydrogen|helium|neon|argon|carbon'), 'gemini'],
    [/grok|xai/, 'grok'],
    [/gpt|openai|(?:^|[/\s-])o[134](?:[\s-]|$)/, 'gpt'], [PART('luna|terra|sol|astra'), 'gpt'],
    [/deepseek/, 'deepseek'],
    [/qwen/, 'qwen'],
    [/llama/, 'llama'],
    [/mistral|ministral|magistral|mixtral|codestral|devstral/, 'mistral'],
    [/(^|[-_.:/\s])phi($|[-_.:/\s\d])/, 'phi'],
    [/amazon|(^|[-_.:/\s])nova($|[-_.:/\s\d])/, 'nova'],
    [/nemotron|nvidia/, 'nemotron'],
];
export function inferFamily(model: string): string {
    const m = model.toLowerCase();
    return FAMILY_RULES.find(([rule]) => rule.test(m))?.[1] ?? '';
}
/** Keep model lineage separate from the unique participant name used by the forum. */
export function researchLineage(providerId: string, model: string): string {
    if (providerId === 'marginalia-claude-cli') return 'claude';
    if (providerId === 'marginalia-codex-cli') return 'gpt';
    return inferFamily(model) || 'unknown';
}
export function hasCrossFamilyModels(models: { providerId: string; model: string; lineage?: string }[]): boolean {
    return new Set(models.map(m => m.lineage || researchLineage(m.providerId, m.model)).filter(x => x !== 'unknown')).size > 1;
}
