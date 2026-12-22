import type { ProviderConfig } from '../types';

/**
 * PROVIDER CATALOG: the one place to edit marks, wordmarks and banners.
 *
 * Two questions, two answers:
 *   - The watermark shows who MADE the model (Meta for Llama, NVIDIA for Nemotron, Anthropic for Claude).
 *   - The banner shows where the model RUNS (Azure OpenAI, OpenRouter, Ollama at localhost:11434).
 *
 * Each entry:
 *   id        Watermark and banner key.
 *   name      Wordmark text under the mark, and the banner name (shown in capitals).
 *   families  Banner text after the name. Left out: the model in use.
 *   light/dark  Mid-strength hue per theme; the CSS mixes it into the pane background.
 *   kind      maker (makes models), service (hosts others' models), local (runs on your computer or network).
 *   art       Key in providerWatermarkArt.ts. Left out: a plain lettermark from `letters`.
 *   letters   Lettermark text, for makers whose marks are not bundled. Not their logo.
 *   hosts     API hostnames that mean this entry; subdomains match too.
 *   models    Model-id pattern that means this maker.
 *   ports     (local) Default ports that mean this server on this computer.
 *   names     (local) Words in the provider's name that mean this server.
 *
 * To add one, append an entry. Nothing else needs to change.
 */
export interface ProviderEntry {
  id: string;
  name: string;
  families?: string;
  light: string;
  dark: string;
  kind: 'maker' | 'service' | 'local';
  art?: string;
  letters?: string;
  hosts?: string[];
  models?: RegExp;
  ports?: number[];
  names?: RegExp;
}

// A model id's word boundary: start, or after / : . _ (as in meta-llama/Llama-3, anthropic.claude-v2).
const B = '(?:^|[/:._])';
const model = (words: string) => new RegExp(`${B}(?:${words})`, 'i');

export const PROVIDER_CATALOG: ProviderEntry[] = [
  // Makers. Order matters: the first match wins, so derivatives come before the base family
  // (DeepSeek R1 Distill Llama → DeepSeek; Nemotron → NVIDIA; Hermes → Nous; WizardLM → Microsoft).
  // Model names per family are from each maker's public model lists (general knowledge, 2026);
  // test/providerWatermark.test.mjs holds a table of real ids that must keep matching.
  { id: 'deepseek', name: 'DeepSeek', families: 'V / R / Coder', light: '#4f6fd6', dark: '#7f97ea', kind: 'maker', art: 'deepseek', hosts: ['api.deepseek.com'], models: model('deepseek|janus-') },
  { id: 'nvidia', name: 'NVIDIA', families: 'Nemotron', light: '#5f8f1f', dark: '#86b54a', kind: 'maker', art: 'nvidia', hosts: ['integrate.api.nvidia.com', 'build.nvidia.com'], models: model('(?:llama-[\\d.]+-)?nemotron|nv-embed|nvidia/(?!llama)|cosmos-') },
  { id: 'nous', name: 'Nous Research', families: 'Hermes', light: '#6a5a8a', dark: '#9c8cbc', kind: 'maker', letters: 'Nous', models: model('(?:open)?hermes|nous-|nousresearch') },
  { id: 'microsoft', name: 'Microsoft', families: 'Phi / MAI', light: '#3f7fb0', dark: '#6fa5d0', kind: 'maker', letters: 'Phi', models: model('phi-?\\d|phi$|phi-mini|wizardlm|wizardcoder|orca|mai-|microsoft/') },
  { id: 'perplexity', name: 'Perplexity', families: 'Sonar', light: '#22899a', dark: '#4fb0c0', kind: 'maker', art: 'perplexity', hosts: ['api.perplexity.ai'], models: model('sonar|r1-1776|pplx-') },
  { id: 'openai', name: 'OpenAI', families: 'Sol / Luna / Aastra / Mini', light: '#b24a40', dark: '#c9776c', kind: 'maker', art: 'openai', hosts: ['api.openai.com'], models: model('gpt-|gpt_|gpt\\d|o[134](?:-|$| )|chatgpt|codex-|davinci|babbage|text-embedding-|whisper|dall-e|tts-1|sora|omni-moderation|openai/') },
  { id: 'anthropic', name: 'Anthropic', families: 'Opus / Sonnet / Haiku', light: '#a8852c', dark: '#c7a55a', kind: 'maker', art: 'anthropic', hosts: ['api.anthropic.com'], models: model('claude|anthropic/') },
  { id: 'gemini', name: 'Gemini', families: 'Pro / Flash / Flash-Lite', light: '#3f8a67', dark: '#5fa985', kind: 'maker', art: 'gemini', hosts: ['generativelanguage.googleapis.com', 'aiplatform.googleapis.com'], models: model('gemini|learnlm|imagen-|veo-') },
  { id: 'google', name: 'Google', families: 'Gemma', light: '#3f6fb8', dark: '#6f97d6', kind: 'maker', art: 'google', models: model('(?:code|med|pali|shield|recurrent|data)?gemma|text-bison|chat-bison|palm|t5gemma|google/') },
  { id: 'mistral', name: 'Mistral', families: 'Large / Medium / Small / Codestral', light: '#c0612a', dark: '#d98655', kind: 'maker', art: 'mistral', hosts: ['api.mistral.ai', 'mistral.ai'], models: model('(?:open-)?mistral|mixtral|codestral|magistral|ministral|devstral|pixtral|voxtral|mathstral|mistralai/') },
  { id: 'qwen', name: 'Qwen', families: 'Alibaba', light: '#6a52c9', dark: '#9581e0', kind: 'maker', art: 'qwen', hosts: ['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'], models: model('qwen|qwq|qvq|wan\\d|wan-') },
  { id: 'moonshot', name: 'Moonshot', families: 'Kimi', light: '#55555a', dark: '#9a9aa0', kind: 'maker', art: 'moonshot', hosts: ['api.moonshot.ai', 'api.moonshot.cn'], models: model('kimi|moonshot') },
  { id: 'minimax', name: 'MiniMax', families: 'M / Text', light: '#c03a5c', dark: '#dc6e8a', kind: 'maker', art: 'minimax', hosts: ['api.minimax.io', 'api.minimaxi.com'], models: model('minimax|abab') },
  { id: 'zai', name: 'Z.ai', families: 'GLM', light: '#4a4a52', dark: '#a0a0aa', kind: 'maker', art: 'zai', hosts: ['api.z.ai', 'open.bigmodel.cn'], models: model('glm|chatglm|codegeex|cogview|cogvideo|zai-org|thudm') },
  { id: 'tencent', name: 'Tencent', families: 'Hunyuan', light: '#2f5fb0', dark: '#5f8ad6', kind: 'maker', art: 'tencent', hosts: ['api.hunyuan.cloud.tencent.com'], models: model('hunyuan') },
  { id: 'bytedance', name: 'ByteDance', families: 'Seed / Doubao', light: '#3a74c9', dark: '#6c9ae0', kind: 'maker', art: 'bytedance', hosts: ['ark.cn-beijing.volces.com'], models: model('doubao|seed-|seed\\d|ui-tars|bytedance') },
  { id: 'baidu', name: 'Baidu', families: 'ERNIE', light: '#3a3fc0', dark: '#7076e0', kind: 'maker', art: 'baidu', hosts: ['qianfan.baidubce.com'], models: model('ernie|baidu/') },
  { id: 'meta', name: 'Meta', families: 'Llama', light: '#2f63b0', dark: '#5f8fd6', kind: 'maker', art: 'meta', hosts: ['api.llama.com'], models: model('(?:meta-)?llama(?!\\.?cpp)|codellama|llama-guard|purple-?llama|meta-llama|facebook/') },
  // Makers without bundled marks: a plain lettermark, never an imitation of their logo.
  { id: 'cohere', name: 'Cohere', families: 'Command / Aya', light: '#5f6f52', dark: '#91a284', kind: 'maker', letters: 'Co', hosts: ['api.cohere.com', 'api.cohere.ai'], models: model('command(?:-|$)|c4ai|aya(?:-|$|:)|embed-(?:english|multilingual)|rerank-|coherelabs') },
  { id: 'xai', name: 'xAI', families: 'Grok', light: '#4f4f4f', dark: '#a5a5a5', kind: 'maker', letters: 'xAI', hosts: ['api.x.ai'], models: model('grok|x-ai/|xai/') },
  { id: 'ibm', name: 'IBM', families: 'Granite', light: '#3f5fa0', dark: '#7090c8', kind: 'maker', letters: 'IBM', models: model('granite|ibm/') },
  { id: 'ai21', name: 'AI21', families: 'Jamba', light: '#8a4fa0', dark: '#b07fc4', kind: 'maker', letters: 'AI21', hosts: ['api.ai21.com'], models: model('jamba|j2-|ai21') },
  { id: 'amazon', name: 'Amazon', families: 'Nova / Titan', light: '#b0772a', dark: '#d09a55', kind: 'maker', art: 'aws', models: model('amazon[./]|nova-(?:pro|lite|micro|premier|sonic|canvas|reel)|titan') },
  { id: 'allenai', name: 'Ai2', families: 'OLMo / Tülu / Molmo', light: '#c0508a', dark: '#dc7fae', kind: 'maker', letters: 'Ai2', models: model('olmo|tulu|molmo|allenai') },
  { id: 'yi', name: '01.AI', families: 'Yi', light: '#3f8a52', dark: '#6fb07f', kind: 'maker', letters: 'Yi', models: model('yi-|yi:|01-ai') },
  { id: 'liquid', name: 'Liquid AI', families: 'LFM', light: '#2f7fa0', dark: '#5fa8c8', kind: 'maker', letters: 'LFM', models: model('lfm|liquid') },
  { id: 'tii', name: 'TII', families: 'Falcon', light: '#8a6a2f', dark: '#b8975f', kind: 'maker', letters: 'TII', models: model('falcon|tiiuae') },
  { id: 'snowflake', name: 'Snowflake', families: 'Arctic', light: '#2a8fc0', dark: '#5ab3dc', kind: 'maker', letters: 'Sf', models: model('arctic|snowflake') },
  { id: 'databricks', name: 'Databricks', families: 'DBRX', light: '#b0403a', dark: '#d26e66', kind: 'maker', letters: 'Db', models: model('dbrx|databricks') },
  { id: 'upstage', name: 'Upstage', families: 'Solar', light: '#6a4fc0', dark: '#9580dc', kind: 'maker', letters: 'Up', models: model('solar|upstage') },
  { id: 'lg', name: 'LG AI Research', families: 'EXAONE', light: '#a03a5a', dark: '#c86a88', kind: 'maker', letters: 'LG', models: model('exaone|lgai') },
  { id: 'stepfun', name: 'StepFun', families: 'Step', light: '#3a6ac0', dark: '#6a92dc', kind: 'maker', letters: 'Step', models: model('step-\\d|stepfun') },
  { id: 'internlm', name: 'Shanghai AI Lab', families: 'InternLM / InternVL', light: '#2f6a8a', dark: '#5f98b8', kind: 'maker', letters: 'Int', models: model('internlm|internvl|intern-s') },
  { id: 'reka', name: 'Reka', families: 'Core / Flash', light: '#7a5a3a', dark: '#a88a6a', kind: 'maker', letters: 'Rk', models: model('reka') },
  // Services that host other makers' models: the banner names them.
  { id: 'azure', name: 'Azure OpenAI', light: '#3a7cc0', dark: '#6aa2dc', kind: 'service', art: 'azure', hosts: ['openai.azure.com', 'services.ai.azure.com', 'cognitiveservices.azure.com', 'models.inference.ai.azure.com'] },
  { id: 'bedrock', name: 'Amazon Bedrock', light: '#a8742c', dark: '#cc9a58', kind: 'service', art: 'aws', hosts: ['api.aws'] },
  { id: 'openrouter', name: 'OpenRouter', light: '#6a7688', dark: '#9aa6b8', kind: 'service', art: 'openrouter', hosts: ['openrouter.ai'] },
  { id: 'huggingface', name: 'Hugging Face', light: '#b08a1a', dark: '#d4b04a', kind: 'service', art: 'huggingface', hosts: ['huggingface.co', 'hf.space', 'endpoints.huggingface.cloud'] },
  { id: 'replicate', name: 'Replicate', light: '#55555a', dark: '#9a9aa0', kind: 'service', art: 'replicate', hosts: ['api.replicate.com'] },
  { id: 'groq', name: 'Groq', light: '#b0503a', dark: '#d27c66', kind: 'service', letters: 'Gq', hosts: ['api.groq.com'] },
  { id: 'together', name: 'Together AI', light: '#3f62b8', dark: '#6f8ed8', kind: 'service', letters: 'To', hosts: ['api.together.xyz', 'api.together.ai'] },
  { id: 'fireworks', name: 'Fireworks AI', light: '#7a4fb0', dark: '#a27fd0', kind: 'service', letters: 'Fw', hosts: ['api.fireworks.ai'] },
  { id: 'cerebras', name: 'Cerebras', light: '#b0602a', dark: '#d28a55', kind: 'service', letters: 'Cb', hosts: ['api.cerebras.ai'] },
  // Servers on this computer or the organization's network.
  { id: 'ollama', name: 'Ollama', light: '#55555a', dark: '#a0a0a6', kind: 'local', art: 'ollama', ports: [11434], names: /ollama/i },
  { id: 'lmstudio', name: 'LM Studio', light: '#4f5f88', dark: '#8a9ac0', kind: 'local', art: 'lmstudio', ports: [1234], names: /lm ?studio/i },
  { id: 'vllm', name: 'vLLM', light: '#2a7fc0', dark: '#5aa5dc', kind: 'local', art: 'vllm', names: /vllm/i },
  { id: 'llamacpp', name: 'llama.cpp', light: '#6a5f4f', dark: '#a89c88', kind: 'local', letters: 'cpp', ports: [8080], names: /llama\.?cpp/i },
  { id: 'local', name: 'Local', light: '#5f7488', dark: '#8a9db0', kind: 'local', art: 'local' },
];

/** Shown when no entry matches: the provider's own name and address go on the banner. */
export const UNKNOWN_PROVIDER: ProviderEntry = { id: 'unknown', name: 'Unknown', light: '#7a7a76', dark: '#9a9a96', kind: 'service' };

export function catalogEntry(id: string): ProviderEntry | undefined {
  return PROVIDER_CATALOG.find((entry) => entry.id === id);
}

// ---------------------------------------------------------------------------
// Address helpers (kept here, without Node modules, so the banner also builds for the browser).

export function providerHost(provider: Pick<ProviderConfig, 'baseUrl'> | null | undefined): { host: string; hostPort: string; port?: number } {
  try {
    const url = new URL(provider?.baseUrl ?? '');
    const host = url.hostname.toLowerCase();
    return { host, hostPort: url.host.toLowerCase(), ...(url.port ? { port: Number(url.port) } : {}) };
  } catch { return { host: '', hostPort: '' }; }
}

/** This computer, or an address that only makes sense inside an organization. */
export function isLocalOrPrivateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\./.test(h) || h === '0.0.0.0') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(h)) return true;
  if (/^[\d.]+$/.test(h) || h.includes(':')) return false;
  return !h.includes('.') || /\.(local|lan|internal|intranet|corp|home|home\.arpa|localdomain|private)$/.test(h);
}

function hostMatches(host: string, entry: ProviderEntry): boolean {
  return !!host && !!entry.hosts?.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The maker of a model, from its id. */
export function makerForModel(modelId: string): ProviderEntry | undefined {
  if (!modelId) return undefined;
  return PROVIDER_CATALOG.find((entry) => entry.kind === 'maker' && entry.models?.test(modelId));
}

/** The entry an API address belongs to (an official maker host or a service). */
export function entryForHost(host: string): ProviderEntry | undefined {
  return PROVIDER_CATALOG.find((entry) => entry.kind !== 'local' && hostMatches(host, entry));
}

/** Which local server this is: by the provider's name, then by its default port. */
export function localServer(provider: Pick<ProviderConfig, 'displayName' | 'baseUrl'>, port?: number): ProviderEntry {
  const locals = PROVIDER_CATALOG.filter((entry) => entry.kind === 'local' && entry.id !== 'local');
  return locals.find((entry) => entry.names?.test(provider.displayName ?? ''))
    ?? (port ? locals.find((entry) => entry.ports?.includes(port)) : undefined)
    ?? (catalogEntry('local') as ProviderEntry);
}

/** A plain lettermark for makers whose marks are not bundled: letters in a ring, in Marginalia's font. */
export function lettermarkSvg(letters: string): string {
  const size = letters.length <= 2 ? 30 : letters.length === 3 ? 24 : 19;
  const safe = letters.replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="3"/><text x="32" y="32" dy="0.35em" text-anchor="middle" font-size="${size}" font-weight="700" fill="currentColor" style="font-family: marginalia-sans, system-ui, sans-serif">${safe}</text></svg>`;
}
