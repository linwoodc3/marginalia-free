import { readFile } from 'fs/promises';
import os from 'os';
import path from 'path';

interface CachedModelEntry {
  attachment?: boolean;
  modalities?: { input?: string[] };
}

interface CachedProviderEntry {
  models?: Record<string, CachedModelEntry>;
}

/**
 * OpenCode's own models.dev-sourced cache — populated by OpenCode itself
 * (`opencode models --refresh`, and on first run), not something Marginalia
 * writes. Real per-model capability data (confirmed live: `attachment` and
 * `modalities.input` fields, e.g. gemini-2.5-flash has
 * `modalities.input: [text, image, audio, video, pdf]`), not a guessed
 * name pattern like "contains 'vision' or '4o' in the id."
 */
function candidateCachePaths(): string[] {
  const home = os.homedir();
  const paths = [path.join(home, '.cache', 'opencode', 'models.json')];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    paths.push(path.join(process.env.LOCALAPPDATA, 'opencode', 'models.json'));
  }
  return paths;
}

let cachedData: Record<string, CachedProviderEntry> | null | undefined;

async function loadModelsCache(): Promise<Record<string, CachedProviderEntry> | null> {
  if (cachedData !== undefined) return cachedData;
  for (const p of candidateCachePaths()) {
    try {
      const parsed = JSON.parse(await readFile(p, 'utf8')) as Record<string, CachedProviderEntry>;
      cachedData = parsed;
      return parsed;
    } catch {
      continue;
    }
  }
  cachedData = null;
  return cachedData;
}

/**
 * Whether a model accepts image input — looked up by model id ALONE
 * (searched across every provider bucket in the cache), not by
 * Marginalia's own provider id. Marginalia's `ProviderConfig.id` is an
 * arbitrary user-chosen string for a custom endpoint (see
 * openCodeBridge.ts) — it almost never matches OpenCode's own catalog
 * provider ids ("google", "openai", ...), but the underlying model id
 * itself (e.g. "gemini-2.5-flash") usually is the real upstream name, so
 * matching on that is what actually finds real data for a custom-endpoint
 * setup.
 *
 * Returns `null` — genuinely unknown — when the cache is missing or the
 * model id isn't in it (a brand-new or self-hosted model, for instance).
 * Callers must treat `null` as "can't tell," never silently as "no."
 */
export async function supportsImageInput(modelId: string): Promise<boolean | null> {
  const data = await loadModelsCache();
  if (!data || !modelId) return null;
  for (const provider of Object.values(data)) {
    const entry = provider.models?.[modelId];
    if (!entry) continue;
    if (entry.attachment !== true) return false;
    return entry.modalities?.input?.includes('image') ?? null;
  }
  return null;
}
