import type { AgentApiType, ProviderConfig } from '../types';
import { probeProviderModels } from './providerModelProbe';

import { t } from '../i18n/t';
/**
 * First-run setup for people who pay for no AI plan, or run AI on their own
 * computer. Both end the same way: one AI service saved, a working model
 * chosen, and Marginalia's built-in engine using it. Nothing to install.
 *
 * - Free: Google's free Gemini API key (aistudio.google.com/apikey). The key
 *   page and API address are the Google Gemini preset (providerPresets.ts).
 * - On this computer: Ollama (port 11434) and LM Studio (port 1234), the
 *   default ports in their own docs, plus the common OpenAI-compatible ports
 *   other local servers use. Their model lists come straight from the server.
 */

export const GEMINI_FREE = {
  displayName: 'Google Gemini',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  keyPageUrl: 'https://aistudio.google.com/apikey',
  apiType: 'google-generative-ai' as AgentApiType,
};
export const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download';

export interface LocalServer { name: string; baseUrl: string; models: string[] }

const LOCAL_SERVERS: { name: string; baseUrl: string; list: string; shape: 'ollama' | 'openai' }[] = [
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', list: 'http://localhost:11434/api/tags', shape: 'ollama' },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', list: 'http://localhost:1234/v1/models', shape: 'openai' },
  { name: 'Local server', baseUrl: 'http://localhost:8000/v1', list: 'http://localhost:8000/v1/models', shape: 'openai' },
  { name: 'llama.cpp', baseUrl: 'http://localhost:8080/v1', list: 'http://localhost:8080/v1/models', shape: 'openai' },
];

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** Model servers answering on this computer, each with the models it has. Quick: 800 ms per port. */
export async function findLocalServers(fetchFn: Fetch = fetch): Promise<LocalServer[]> {
  const found = await Promise.all(LOCAL_SERVERS.map(async (server) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const response = await fetchFn(server.list, { signal: controller.signal });
      if (!response.ok) return null;
      const body = await response.json() as { models?: { name?: string; model?: string }[]; data?: { id?: string }[] };
      const models = server.shape === 'ollama'
        ? (body.models ?? []).map((m) => m.name ?? m.model ?? '').filter(Boolean)
        : (body.data ?? []).map((m) => m.id ?? '').filter(Boolean)
          // Embedding models cannot chat.
          .filter((id) => !/embed/i.test(id));
      return { name: server.name, baseUrl: server.baseUrl, models };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }));
  return found.filter((s): s is LocalServer => s !== null);
}

/**
 * The free Gemini model to try first: a current "flash" model (fast, in the free
 * tier), skipping lite, image, audio, live and experimental variants; newest version first.
 */
export function preferredFreeGeminiModel(ids: readonly string[]): string | undefined {
  const version = (id: string) => Number((id.match(/(\d+(?:\.\d+)?)/) ?? [])[1] ?? 0);
  const flash = ids.filter((id) => /flash/i.test(id) && !/lite|image|tts|audio|live|exp|thinking|8b/i.test(id));
  const pick = (list: string[]) => [...list].sort((a, b) => version(b) - version(a) || a.length - b.length)[0];
  return pick(flash.filter((id) => !/preview/i.test(id))) ?? pick(flash) ?? ids[0];
}

export interface QuickConnectHost {
  providers: ProviderConfig[];
  listModels(provider: ProviderConfig): Promise<{ ids: string[]; contexts: Record<string, number> }>;
  testModel(provider: ProviderConfig, model: string): Promise<{ ok: boolean; message: string }>;
  /** Save the provider list and make this provider and model the default. */
  save(provider: ProviderConfig, model: string): Promise<void>;
}

/**
 * Connect one AI service and pick a model that answers. Reuses a saved provider
 * with the same address (a second run updates the key instead of adding a copy).
 * Throws with the service's own message when no model works.
 */
export async function quickConnect(
  host: QuickConnectHost,
  input: { displayName: string; baseUrl: string; apiKey: string; apiType: AgentApiType; model?: string },
): Promise<{ provider: ProviderConfig; model: string }> {
  const existing = host.providers.find((p) => !p.runtime && p.baseUrl.replace(/\/+$/, '') === input.baseUrl.replace(/\/+$/, ''));
  const provider: ProviderConfig = existing ?? { id: `provider-${Date.now()}`, displayName: input.displayName, baseUrl: input.baseUrl, apiKey: '', models: [], apiType: input.apiType };
  provider.apiKey = input.apiKey.trim();
  provider.apiType = input.apiType;
  const { ids, contexts } = await host.listModels(provider);
  if (!ids.length) throw new Error(t('The service answered but offered no chat models.'));
  provider.models = ids;
  provider.contextWindows = { ...contexts, ...(provider.contextWindows ?? {}) };
  const preferred = input.model && ids.includes(input.model) ? input.model : input.apiType === 'google-generative-ai' ? preferredFreeGeminiModel(ids) : ids[0];
  const result = await probeProviderModels(ids, (model) => host.testModel(provider, model), preferred);
  if (!result.model) throw new Error(result.failures[0]?.message || t('No model answered.'));
  if (!existing) host.providers.push(provider);
  await host.save(provider, result.model);
  return { provider, model: result.model };
}
