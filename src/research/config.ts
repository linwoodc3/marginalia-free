export const SOURCE_EXTENSIONS = new Set(['md', 'txt', 'csv', 'tsv', 'json', 'yaml', 'yml', 'docx', 'pdf', 'pptx', 'xlsx', 'xls', 'ods', 'eml', 'msg', 'oft']);
/** Model ids no research task can use: generation-only or non-chat endpoints. */
export function isResearchCapable(model: string): boolean {
    return !/(embed|tts|transcribe|whisper|dall-e|image|imagen|veo|sora|lyria|audio|realtime|moderation|babbage|davinci|computer-use)/i.test(model);
}
export function inferFamily(model: string): string { const m = model.toLowerCase(); if (/claude/.test(m))
    return 'claude'; if (/gemini/.test(m))
    return 'gemini'; if (/grok/.test(m))
    return 'grok'; if (/gpt|(?:^|[/\s-])o[134](?:[\s-]|$)/.test(m))
    return 'gpt'; if (/deepseek/.test(m))
    return 'deepseek'; if (/qwen/.test(m))
    return 'qwen'; if (/llama/.test(m))
    return 'llama'; return ''; }
/** Keep model lineage separate from the unique participant name used by the forum. */
export function researchLineage(providerId: string, model: string): string {
    if (providerId === 'marginalia-claude-cli') return 'claude';
    if (providerId === 'marginalia-codex-cli') return 'gpt';
    return inferFamily(model) || 'unknown';
}
export function hasCrossFamilyModels(models: { providerId: string; model: string; lineage?: string }[]): boolean {
    return new Set(models.map(m => m.lineage || researchLineage(m.providerId, m.model)).filter(x => x !== 'unknown')).size > 1;
}
