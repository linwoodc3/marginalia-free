import type { AgentApiType, ProviderConfig } from './types';

/**
 * Quick-add providers shown in Settings → Providers. Each one fills in the
 * name, API address and protocol; the user only pastes a key, and
 * `keyPageUrl` links straight to the page where that key is created.
 *
 * To offer another provider, add one entry here. Nothing else needs to change.
 */
export interface ProviderPreset {
  displayName: string;
  baseUrl: string;
  /** Where the user signs in and creates an API key. */
  keyPageUrl: string;
  /** Defaults to OpenAI-compatible when omitted. */
  apiType?: AgentApiType;
  /** A model server on this computer: no key, no sign-in, works with no internet. */
  local?: boolean;
  /** The address has a part only the person knows (resource name, region): shown as setup help. */
  addressHelp?: string;
  /** Matches the provider's address after the person filled in that part, so the key link stays. */
  matches?: RegExp;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    displayName: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPageUrl: 'https://aistudio.google.com/apikey',
    apiType: 'google-generative-ai',
  },
  {
    displayName: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keyPageUrl: 'https://platform.openai.com/api-keys',
    apiType: 'openai-responses',
  },
  {
    displayName: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    keyPageUrl: 'https://console.anthropic.com/settings/keys',
    apiType: 'anthropic-messages',
  },
  {
    // Azure OpenAI's v1 API is OpenAI-compatible: the deployment name goes where the model goes.
    displayName: 'Azure OpenAI',
    baseUrl: 'https://YOUR-RESOURCE.openai.azure.com/openai/v1',
    keyPageUrl: 'https://portal.azure.com/#view/Microsoft_Azure_ProjectOxford/CognitiveServicesHub/~/OpenAI',
    addressHelp: 'Replace YOUR-RESOURCE with your Azure OpenAI resource name. Add your deployment names as models. Your organization’s Azure admin can give you the resource name and key.',
    matches: /^https:\/\/[a-z0-9-]+\.openai\.azure\.com\/openai\/v1$/,
  },
  {
    // Bedrock's OpenAI-compatible endpoint, with a Bedrock API key.
    displayName: 'Amazon Bedrock',
    baseUrl: 'https://bedrock-mantle.us-east-1.api.aws/v1',
    keyPageUrl: 'https://console.aws.amazon.com/bedrock/home#/api-keys',
    addressHelp: 'Change us-east-1 to your AWS Region if needed. Use a Bedrock API key. Check which models your Region offers through this endpoint.',
    matches: /^https:\/\/bedrock-mantle\.[a-z0-9-]+\.api\.aws\/v1$/,
  },
  {
    displayName: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    keyPageUrl: 'https://console.mistral.ai/api-keys',
  },
  {
    displayName: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    keyPageUrl: 'https://ollama.com/download',
    local: true,
  },
  {
    displayName: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    keyPageUrl: 'https://lmstudio.ai/',
    local: true,
  },
  {
    displayName: 'llama.cpp',
    baseUrl: 'http://localhost:8080/v1',
    keyPageUrl: 'https://github.com/ggml-org/llama.cpp',
    local: true,
  },
];

const normalizeUrl = (url: string): string => url.trim().replace(/\/+$/, '').toLowerCase();

/** The preset a provider was added from, matched by its API address, so the key link survives restarts. */
export function presetForBaseUrl(baseUrl: string): ProviderPreset | undefined {
  const target = normalizeUrl(baseUrl);
  if (!target) return undefined;
  return PROVIDER_PRESETS.find((preset) => normalizeUrl(preset.baseUrl) === target || preset.matches?.test(target));
}

/** Native OpenAI uses Responses, including providers saved before the preset changed. */
export function effectiveProviderApiType(provider: Pick<ProviderConfig, 'baseUrl' | 'apiType'>): AgentApiType {
  if (presetForBaseUrl(provider.baseUrl)?.displayName === 'OpenAI'
    && (!provider.apiType || provider.apiType === 'openai-completions')) return 'openai-responses';
  return provider.apiType ?? 'openai-completions';
}

/** Native Gemini and Anthropic APIs do not offer the image tool's /images/generations route. */
export function canOfferImageGenerationProvider(provider: Pick<ProviderConfig, 'baseUrl' | 'apiType'>): boolean {
  if (!provider.baseUrl.trim()) return false;
  const preset = presetForBaseUrl(provider.baseUrl);
  const apiType = provider.apiType ?? preset?.apiType;
  return apiType !== 'anthropic-messages' && apiType !== 'google-generative-ai'
    && preset?.apiType !== 'anthropic-messages' && preset?.apiType !== 'google-generative-ai';
}
