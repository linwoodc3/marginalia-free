/**
 * What the chat says while a model has not answered yet. A model on this computer can take
 * minutes to load and to read the first message, and "Thinking" for that long looks like a hang.
 * This reports the stage and the time, and asks Ollama (when that is what answers) whether the
 * model is already in memory.
 */
export type WaitPhase = 'loading' | 'reading' | 'waiting';

export interface WaitStatus { phase: WaitPhase; model: string; elapsedSeconds: number }

/** "45s", "2m 05s". */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** Ollama answers /api/ps with the models in memory. Other servers have no such page: 'unknown'. */
export async function modelInMemory(baseURL: string, model: string, fetchImpl: FetchLike = fetch): Promise<'yes' | 'no' | 'unknown'> {
  let origin: string;
  try { origin = new URL(baseURL).origin; } catch { return 'unknown'; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetchImpl(`${origin}/api/ps`, { signal: controller.signal });
    if (!res.ok) return 'unknown';
    const body = await res.json() as { models?: { name?: string; model?: string }[] };
    if (!Array.isArray(body.models)) return 'unknown';
    return body.models.some((m) => m.name === model || m.model === model) ? 'yes' : 'no';
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}

export interface WaitTickerOptions {
  model: string;
  baseURL: string;
  local: boolean;
  emit: (status: WaitStatus) => void;
  intervalMs?: number;
  probeEveryMs?: number;
  fetchImpl?: FetchLike;
  now?: () => number;
}

/** Calls emit about every two seconds until stop(). The first call comes after the first interval. */
export function startWaitTicker(options: WaitTickerOptions): { stop(): void } {
  const now = options.now ?? (() => Date.now());
  const started = now();
  const interval = options.intervalMs ?? 2000;
  const probeEvery = options.probeEveryMs ?? 5000;
  let inMemory: 'yes' | 'no' | 'unknown' = 'unknown';
  let lastProbe = -Infinity;
  let stopped = false;
  let probing = false;
  const tick = () => {
    if (stopped) return;
    const elapsed = now() - started;
    if (options.local && !probing && elapsed - lastProbe >= probeEvery) {
      lastProbe = elapsed;
      probing = true;
      void modelInMemory(options.baseURL, options.model, options.fetchImpl).then((answer) => { inMemory = answer; }).finally(() => { probing = false; });
    }
    const phase: WaitPhase = !options.local || inMemory === 'unknown' ? 'waiting' : inMemory === 'no' ? 'loading' : 'reading';
    options.emit({ phase, model: options.model, elapsedSeconds: Math.round(elapsed / 1000) });
  };
  const timer = setInterval(tick, interval);
  return { stop() { stopped = true; clearInterval(timer); } };
}
