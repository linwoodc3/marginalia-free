import { effectiveProviderApiType } from '../providerPresets';
import { requestUrl } from 'obsidian';
import type { ChatMessage, ProviderConfig } from '../types';
import { contextFromModelEntry } from '../agent/contextWindow';

import { t } from '../i18n/t';
export interface ChatOptions {
  provider: ProviderConfig;
  model: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  onToken?: (delta: string) => void;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value as unknown[] : [];
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function modelId(value: unknown, googleNative: boolean): string {
  if (typeof value === 'string') return value;
  const model = asRecord(value);
  return googleNative ? asText(model.name).replace(/^models\//, '') : asText(model.id);
}

function extractProviderText(data: unknown, anthropic: boolean, google: boolean): string {
  const response = asRecord(data);
  if (anthropic) return asArray(response.content)
    .filter((part) => asRecord(part).type === 'text')
    .map((part) => asText(asRecord(part).text)).join('');
  if (google) {
    const candidate = asRecord(asArray(response.candidates)[0]);
    return asArray(asRecord(candidate.content).parts)
      .map((part) => asText(asRecord(part).text)).join('');
  }
  return asArray(response.output)
    .flatMap((item) => asArray(asRecord(item).content))
    .filter((part) => asRecord(part).type === 'output_text')
    .map((part) => asText(asRecord(part).text)).join('');
}

/** Thinking models (Gemini, o-series) can take a minute to say "ok"; a slow first answer is not a broken connection. */
export const PROVIDER_TEST_TIMEOUT_MS = 90_000;
/** Sent to the model to test a connection. Always English: it is an instruction to the model, not interface text. */
export const PROVIDER_CHECK_PROMPT = 'Reply with exactly: ok';

/** Direct OpenAI-compatible chat client. No routing/backend — talks straight to the configured base URL. */
export class ProviderClient {
  /** Non-streaming handoffs use the configured provider's actual API protocol. */
  async conversationHandoff(provider: ProviderConfig, model: string, prompt: string, callerSignal?: AbortSignal): Promise<string> {
    provider = { ...provider, apiType: effectiveProviderApiType(provider) };
    const signal = callerSignal ? AbortSignal.any([callerSignal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000);
    if (!provider.apiType || provider.apiType === 'openai-completions') {
      return this.chat({ provider, model, messages: [{ role: 'user', content: prompt }], signal });
    }
    const anthropic = provider.apiType === 'anthropic-messages';
    const google = provider.apiType === 'google-generative-ai';
    const endpoint = anthropic ? 'messages' : google ? `models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent` : 'responses';
    const body = anthropic ? { model, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }
      : google ? { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2000 } }
      : { model, input: prompt, max_output_tokens: 2000 };
    const res = await providerFetch(provider, `${provider.baseUrl.trim().replace(/\/+$/, '')}/${endpoint}`, {
      method: 'POST', headers: { ...providerHeaders(provider), 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal,
    });
    if (!res.ok) throw new Error(t("Handoff provider returned {0}", res.status));
    const data: unknown = await res.json();
    return extractProviderText(data, anthropic, google);
  }

  async chat(opts: ChatOptions): Promise<string> {
    const { provider, model, messages, signal, onToken } = opts;
    const url = `${provider.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;

    const res = await providerFetch(provider, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        stream: !!onToken,
      }),
      signal,
    }, !!onToken);

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(t("Provider \"{0}\" returned {1}: {2}", provider.displayName, res.status, body.slice(0, 300)));
    }

    if (!onToken || !res.body) {
      const json: unknown = await res.json();
      return extractContent(json);
    }

    return this.readStream(res.body, onToken);
  }

  /**
   * GET {baseUrl}/models — the OpenAI-compatible model-listing endpoint.
   * This is the "does the URL + API key actually work, and what models does
   * it expose" check, run before the user has to type any model id by hand.
   *
   * Returns the raw ids alongside how many were dropped by
   * filterToTextCapable below, so callers can tell the user something was
   * excluded rather than the count just silently shrinking.
   */
  async listModels(provider: ProviderConfig): Promise<{ ids: string[]; excludedCount: number; contexts: Record<string, number> }> {
    const url = `${provider.baseUrl.trim().replace(/\/+$/, '')}/models`;
    const res = await providerFetch(provider, url, {
      method: 'GET',
      headers: providerHeaders(provider),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(t("Provider \"{0}\" returned {1} listing models: {2}", provider.displayName, res.status, body.slice(0, 300)));
    }

    const json: unknown = await res.json();
    const response = asRecord(json);
    const list: unknown[] = Array.isArray(response.data) ? asArray(response.data) : asArray(response.models);
    const googleNative = provider.apiType === 'google-generative-ai';
    const usable = googleNative ? list.filter((m) => asArray(asRecord(m).supportedGenerationMethods).includes('generateContent')) : list;
    const rawIds: string[] = usable
      .map((m: unknown) => modelId(m, googleNative))
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

    if (rawIds.length === 0) throw new Error(t('Endpoint responded, but returned no model ids. Enter model id(s) manually instead.'));
    const allIds = [...new Set<string>(rawIds)].sort();

    const filtered = await filterToTextCapable(provider, allIds);
    if (filtered?.length === 0) throw new Error(t('No text/chat models were found. Enter a supported model ID manually.'));
    // Context sizes the provider reports (OpenRouter, vLLM, LM Studio, Ollama and Google each name it differently).
    const contexts: Record<string, number> = {};
    for (const m of usable) {
      const id = modelId(m, googleNative);
      const context = contextFromModelEntry(m);
      if (id && context) contexts[id] = context;
    }
    return { ids: filtered ?? allIds, excludedCount: googleNative ? list.length - usable.length : filtered ? allIds.length - filtered.length : 0, contexts };
  }

  /** Proves the URL + key + a specific model actually complete a chat call, not just that the endpoint responds. */
  async testConnection(provider: ProviderConfig, model: string): Promise<{ ok: boolean; message: string }> {
    provider = { ...provider, apiType: effectiveProviderApiType(provider) };
    try {
      if (provider.apiType && provider.apiType !== 'openai-completions') {
        const base = provider.baseUrl.trim().replace(/\/+$/, '');
        const anthropic = provider.apiType === 'anthropic-messages';
        const google = provider.apiType === 'google-generative-ai';
        const text = PROVIDER_CHECK_PROMPT;
        const endpoint = anthropic ? 'messages' : google ? `models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent` : 'responses';
        const body = anthropic ? { model, max_tokens: 64, messages: [{ role: 'user', content: text }] }
          : google ? { contents: [{ parts: [{ text }] }] } : { model, input: text };
        const res = await providerFetch(provider, `${base}/${endpoint}`, {
          method: 'POST', headers: { ...providerHeaders(provider), 'Content-Type': 'application/json' },
          body: JSON.stringify(body), signal: AbortSignal.timeout(PROVIDER_TEST_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(t("Provider returned {0}: {1}", res.status, (await res.text()).slice(0, 300)));
        const data: unknown = await res.json();
        const reply = extractProviderText(data, anthropic, google);
        if (!reply?.trim()) throw new Error(t('The model returned no text. Choose another text/chat model and test again.'));
        return { ok: true, message: reply.trim().slice(0, 80) };
      }
      const reply = await this.chat({
        provider,
        model,
        messages: [{ role: 'user', content: PROVIDER_CHECK_PROMPT }],
        signal: AbortSignal.timeout(PROVIDER_TEST_TIMEOUT_MS),
      });
      return { ok: !!reply.trim(), message: reply.trim().slice(0, 80) || t('The model returned no text. Choose another text/chat model and test again.') };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  private async readStream(body: ReadableStream<Uint8Array>, onToken: (delta: string) => void): Promise<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let full = '';
    let buffer = '';

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const json: unknown = JSON.parse(payload);
          const delta = asText(asRecord(asRecord(asArray(asRecord(json).choices)[0]).delta).content);
          if (delta) {
            full += delta;
            onToken(delta);
          }
        } catch {
          // partial/non-JSON SSE frame; ignore
        }
      }
    }
    return full;
  }
}

/** Connection metadata only: no headers, bodies, URL credentials or query values. */
async function providerFetch(provider: ProviderConfig, address: string, options: RequestInit, streaming = false): Promise<Response> {
  let endpoint = '[invalid address]';
  try {
    const url = new URL(address);
    endpoint = `${url.protocol}//${url.host}${url.pathname}`;
    if (provider.apiKey) endpoint = endpoint.split(provider.apiKey).join('[redacted]');
  } catch { /* fetch below reports the actual invalid address */ }
  const started = Date.now();
  const request = { method: options.method ?? 'GET', endpoint, protocol: provider.apiType ?? 'openai-completions' };
  console.debug('[Marginalia:network] request', request);
  try {
    const response = streaming ? await globalThis.fetch(address, options) : await providerRequest(address, options);
    const result = { ...request, status: response.status, elapsedMs: Date.now() - started };
    if (response.ok) console.debug('[Marginalia:network] response', result);
    else console.warn('[Marginalia:network] response failed', result);
    return response;
  } catch (error) {
    // Exception text can contain the original address or authentication values.
    // Keep it in the existing user-facing flow; only log its class here.
    console.warn('[Marginalia:network] request failed', {
      ...request, error: error instanceof Error ? error.name : t('Error'), elapsedMs: Date.now() - started,
    });
    throw error;
  }
}

/** Obsidian's host transport avoids browser CORS for settings requests. */
async function providerRequest(address: string, options: RequestInit): Promise<Response> {
  const signal = options.signal;
  signal?.throwIfAborted();
  const headers: Record<string, string> = {};
  new Headers(options.headers).forEach((value, name) => { headers[name] = value; });
  return new Promise<Response>((resolve, reject) => {
    // requestUrl cannot cancel the underlying request; stop waiting on timeout
    // and remove the listener when it settles. No automatic request retry.
    const aborted = () => reject(signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', aborted, { once: true });
    Promise.resolve().then(() => requestUrl({
      url: address, method: options.method ?? 'GET', headers,
      body: typeof options.body === 'string' ? options.body : undefined,
      throw: false,
    })).then((result) => {
      resolve(new Response([204, 205, 304].includes(result.status) ? null : result.text, {
        status: result.status, headers: result.headers,
      }));
    }).catch(reject).finally(() => signal?.removeEventListener('abort', aborted));
  });
}

function providerHeaders(provider: ProviderConfig): Record<string, string> {
  if (provider.apiType === 'anthropic-messages') return { 'x-api-key': provider.apiKey, 'anthropic-version': '2023-06-01' };
  if (provider.apiType === 'google-generative-ai') return { 'x-goog-api-key': provider.apiKey };
  // Local servers often run with no key; an empty Bearer header confuses some of them.
  return provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {};
}

function extractContent(json: unknown): string {
  const obj = json as { choices?: Array<{ message?: { content?: string } }> };
  return obj?.choices?.[0]?.message?.content ?? '';
}

/**
 * Cross-references the OpenAI-compat model list against Google's OWN
 * native ListModels endpoint, which (unlike the OpenAI-compat shim) reports
 * each model's real `supportedGenerationMethods` — ground truth, not a
 * name-pattern guess. Verified live: a real provider's raw model list
 * included 15 entries whose ONLY supported method is `embedContent`,
 * `predictLongRunning` (video), `bidiGenerateMusic`, or `bidiGenerateContent`
 * (the Live/realtime WebSocket API) — none of which is `generateContent`,
 * meaning every one of them fails a normal chat call outright, 100% of the
 * time. `gemini-3.8-live-extended-thinking` (the model that crashed a real
 * session this way) is exactly one of these: `bidiGenerateContent` only.
 *
 * Google-specific by necessity — this metadata simply doesn't exist on the
 * OpenAI-compat endpoint. OpenAI uses conservative family exclusions below;
 * other providers return null (meaning "do not filter"). If the native
 * lookup fails for any reason — a filtering feature must never be the thing
 * that breaks the "Connect" flow when the network hiccups.
 */
async function filterToTextCapable(provider: ProviderConfig, ids: string[]): Promise<string[] | null> {
  // Exclude known non-chat families, preserving unfamiliar IDs so discovery
  // does not depend on a frozen catalogue. Prefer chat families for the test.
  if (/^https:\/\/api\.openai\.com\/v1\/?$/i.test(provider.baseUrl.trim())) {
    const priority = (id: string) => /^(?:gpt-(?:[5-9]|[1-9]\d|4\.1)|o[1-9])/.test(id) ? 0 : /^gpt-4o(?:-|$)/.test(id) ? 1 : /^(?:gpt-|chatgpt-)/.test(id) ? 2 : 3;
    return ids.filter((id) => !/^(?:text-|davinci|babbage|curie|ada(?:$|-)|dall-e|gpt-image|chatgpt-image|sora|whisper|tts-|omni-moderation|computer-use-preview)/i.test(id)
      && !/(?:^|-)(?:audio|realtime|transcribe|tts|embedding|moderation|instruct)(?:-|$)/i.test(id))
      .sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
  }
  const match = provider.baseUrl.match(/^(https:\/\/generativelanguage\.googleapis\.com\/v1beta)\/openai\/?$/);
  if (!match) return null;

  try {
    // Every model name this lookup actually saw (regardless of what it
    // supports) vs. just the ones with real `generateContent` support — the
    // difference between the two is what lets "never mentioned at all" be
    // treated differently from "mentioned, but confirmed non-text".
    const seen = new Set<string>();
    const textCapable = new Set<string>();
    let pageToken: string | undefined;
    do {
      const url = new URL(`${match[1]}/models`);
      url.searchParams.set('pageSize', '1000');
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const res = await providerFetch(provider, url.toString(), { headers: { 'x-goog-api-key': provider.apiKey }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      const json: unknown = await res.json();
      const parsed = asRecord(json);
      for (const entry of asArray(parsed.models)) {
        const m = asRecord(entry);
        const name = asText(m.name);
        if (!name) continue;
        seen.add(name);
        if (asArray(m.supportedGenerationMethods).includes('generateContent')) textCapable.add(name);
      }
      pageToken = asText(parsed.nextPageToken) || undefined;
    } while (pageToken);

    if (seen.size === 0) return null; // Nothing came back — likely a shape change on Google's side, not "everything is unusable".
    // Drop an id only when this lookup has POSITIVE evidence it can't do
    // generateContent (seen, but missing from textCapable). An id this
    // lookup never mentioned at all stays in — an unrecognized name might
    // be new enough that pagination or this endpoint hasn't caught up,
    // and silently hiding a real option is worse than occasionally leaving
    // in one this couldn't verify either way.
    return ids.filter((id) => !seen.has(id) || textCapable.has(id));
  } catch {
    return null;
  }
}
