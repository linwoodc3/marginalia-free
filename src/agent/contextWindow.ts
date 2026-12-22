import { readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import type { ProviderConfig } from '../types';

/**
 * A model's context window in tokens, so OpenCode can compact a long
 * conversation before it overflows instead of after (verified with OpenCode
 * 1.18.31: proactive compaction runs only when the model has limit.context).
 * Sources, first that knows: the person's setting, what the provider reported
 * when its models were listed, then OpenCode's own cached model catalog on
 * this computer (read locally; nothing is fetched). Unknown stays unknown:
 * OpenCode then still compacts when the provider reports an overflow.
 */

/** The context size a model-list entry reports, under the names providers use. */
export function contextFromModelEntry(entry: unknown): number | undefined {
  if (!entry || typeof entry !== 'object') return undefined;
  const e = entry as Record<string, unknown>;
  const nested = (e.top_provider && typeof e.top_provider === 'object' ? (e.top_provider as Record<string, unknown>).context_length : undefined);
  for (const value of [e.context_length, e.context_window, e.max_model_len, e.max_context_length, e.inputTokenLimit, e.max_input_tokens, nested]) {
    const n = typeof value === 'string' ? Number(value) : value;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 1024) return Math.floor(n);
  }
  return undefined;
}

/** OpenCode's model catalog cache (models.dev data it downloaded earlier, if any). */
export function openCodeCatalogPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'opencode', 'models.json');
}

let catalog: { file: string; data: Record<string, { models?: Record<string, { limit?: { context?: number } }> }> | null } | null = null;

function catalogContext(model: string, file: string): number | undefined {
  if (!catalog || catalog.file !== file) {
    try { catalog = { file, data: JSON.parse(readFileSync(file, 'utf8')) as NonNullable<typeof catalog>['data'] }; } catch { catalog = { file, data: null }; }
  }
  if (!catalog.data) return undefined;
  const bare = model.split('/').pop()!;
  for (const provider of Object.values(catalog.data)) {
    const limit = provider?.models?.[model]?.limit ?? provider?.models?.[bare]?.limit;
    if (limit?.context && limit.context >= 1024) return limit.context;
  }
  return undefined;
}

export function contextWindowFor(provider: Pick<ProviderConfig, 'contextWindows'>, model: string, catalogFile = openCodeCatalogPath()): number | undefined {
  const set = provider.contextWindows?.[model];
  if (typeof set === 'number' && set >= 1024) return Math.floor(set);
  return catalogContext(model, catalogFile);
}

/** OpenCode reserves the output limit from the window; keep the reserve modest so long chats compact late, not early. */
export function openCodeLimit(context: number): { context: number; output: number } {
  return { context, output: Math.max(1024, Math.min(16_000, Math.floor(context * 0.15))) };
}
