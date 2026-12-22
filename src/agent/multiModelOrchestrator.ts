import type { AgentRuntime } from './types';
import { cpSync, mkdirSync, renameSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { generateId, type ProviderConfig } from '../types';
import { OpenCodeRuntime } from './openCodeRuntime';
import { isQuotaExhaustedError, type ResumedTask, type RunDatabase } from './runDatabase';
import { cleanupVaultTemp, scratchMkdtemp } from './vaultTemp';
import type { AgentEvent, PermissionProfile } from './types';

/**
 * Fans a set of independent prompts out across one or more OpenCode turns —
 * the one piece of real harness ragamuffin's multi-model features
 * (debate_mode_service.py, equilibrium/engine.py) needed that Marginalia
 * didn't have: OpenCode's own config is single-provider per run
 * (openCodeBridge.ts's buildOpenCodeConfig), so "N models on the same
 * question" or "N files against the same question" both mean N separate
 * spawns, not one. Deliberately generic over WHAT varies per task (model,
 * or file, or both) — debate fans across models with the same prompt;
 * marginalia-summarize-corpus's map step fans across files with the same
 * model. Same fan-out machinery either way.
 */
export interface FanOutTask {
  /** Caller-assigned id (a model id, a file path, whatever makes sense for this run) — used only for labeling, never parsed. */
  id: string;
  provider: ProviderConfig;
  model: string;
  prompt: string;
  /** Original/rendered source images supplied to a vision-capable model. */
  attachmentPaths?: string[];
}

export interface FanOutOutcome {
  id: string;
  ok: boolean;
  /** Full accumulated text of the turn, raw — callers run their own JSON extraction (grounding.ts's extractJsonObject) rather than this module guessing a shape. */
  text: string;
  error?: string;
}

/**
 * What a caller's later grounding check (grounding.ts's checkCitation)
 * needs to be independently reproducible from the exchange directory
 * alone — not just what the model said, but what it was actually shown.
 * Without `prompt`, re-verifying an excerpt after the fact (or recovering
 * after a crash mid-run) would fall back to whatever the LIVE vault file
 * contains now, which may have changed since the task ran — silently
 * checking a claim against the wrong snapshot of the source. Written to
 * disk as soon as a task STARTS (not just on completion), so a crash
 * mid-task still leaves this artifact behind.
 */
interface PersistedExchangeEntry {
  attachmentPaths?: string[];
  providerId?: string;
  model?: string;
  configuredAgents?: { id: string; providerId: string; model: string; tools: string[]; steps: number }[];
  id: string;
  prompt: string;
  outcome?: FanOutOutcome;
}

export interface FanOutRunOptions {
  runtimeForProvider?: (provider: ProviderConfig) => AgentRuntime;
  agentTeam?: import('./team').AgentTeam;
  externalMcpServers?: Record<string, Record<string, unknown>>;
  vaultPath: string;
  sessionDir: string;
  analysisMcpServerPath?: string;
  vaultOnlyTempFiles: boolean;
  /**
   * Every fanned-out turn runs under this profile. Callers running several
   * processes concurrently and unsupervised should pass 'readOnly' — the
   * default this harness ships with everywhere it's invoked — rather than
   * whatever profile the parent chat session happens to be using.
   */
  permissionProfile: PermissionProfile;
  /** Caps concurrent OpenCode child processes. Default 4 — enough to make a 100-file map step not take forever, not so many it saturates the machine or the provider's own rate limit. */
  concurrency?: number;
  getOpenCodePathOverride: () => string;
  getDebugLogging?: () => boolean;
  /**
   * Called after each task settles, with how many have settled so far out
   * of the total — the only way a caller running a 25-task map step can
   * show real progress instead of one static "Working…" notice for
   * however long the whole run takes. Errors thrown by this callback are
   * swallowed (a UI update must never crash the run it's reporting on).
   */
  onTaskSettled?: (outcome: FanOutOutcome, completed: number, total: number) => void;
  /**
   * Checked before starting each NOT-YET-STARTED task — a task already
   * running when this fires is allowed to finish rather than being killed
   * mid-flight (killing an in-progress OpenCode child risks a half-written
   * exchange-log entry and an inconsistent session; letting it finish and
   * just not starting new ones is the safer stop). Every task that never
   * got to start is still recorded as a real outcome (ok: false, "cancelled
   * before starting"), never silently missing from the result.
   */
  signal?: AbortSignal;
  /**
   * Makes this run resumable and checkpointed via runDatabase.ts.
   * `doneTasks` (from `db.startOrResumeRun`) are skipped entirely — their
   * cached result is reused as-is, no model call repeated. Every task that
   * DOES run gets recorded via `db.recordTask` as soon as it settles, so a
   * quota error or crash on task 18 of 25 leaves tasks 1-17 checkpointed,
   * not lost.
   */
  resume?: { db: RunDatabase; runId: string; doneTasks: Map<string, ResumedTask> };
}

export interface FanOutRun {
  /**
   * A vault-local temp directory — the "place for agents to talk": every
   * task's raw outcome is written here as soon as that task finishes, not
   * just held in memory, so a crash mid-run still leaves completed
   * exchanges on disk and inspectable. Lives under
   * .obsidian/plugins/marginalia/tmp via vaultTemp.ts, same mechanism
   * OpenCode's own per-turn scratch files already use.
   */
  runDir: string;
  outcomes: FanOutOutcome[];
  /** Deletes runDir. Call once nothing downstream needs to re-inspect the raw per-task exchange (e.g. after a reduce step has already consumed it). */
  cleanup: () => void;
  /**
   * Moves runDir out of the temp root into a durable, named location
   * (.obsidian/plugins/marginalia/agent-exchange/<label>-<timestamp>)
   * instead of deleting it — for a run worth keeping (an expensive map
   * step, an audit trail, or anything the user asked to keep). Returns the
   * new path. Safe to call instead of cleanup(); calling both is harmless
   * (cleanup() on an already-moved runDir is a no-op).
   */
  persist: (label: string) => string;
  /** True when this run stopped early because a task's error looked like a provider quota/rate-limit error — distinct from a user cancellation or a genuine failure, so a caller can tell the user "paused, resume anytime" rather than "failed." Remaining not-yet-started tasks are recorded as not-run, same as a user cancellation. */
  quotaExhausted: boolean;
}

function safeFileName(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120) || 'task';
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  isCancelled: () => boolean,
  onCancelledItem: (item: T, index: number) => R,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = isCancelled() ? onCancelledItem(items[i], i) : await fn(items[i], i);
    }
  }
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

/** One isolated runtime turn: start a fresh session, send the prompt, collect every textDelta, dispose. No session reuse across tasks — each fan-out task is independent by construction. */
async function runOneTurn(runtime: AgentRuntime, task: FanOutTask, opts: FanOutRunOptions): Promise<FanOutOutcome> {
  const sessionId = generateId();
  let text = '';
  let errorMessage: string | undefined;

  await new Promise<void>((resolve) => {
    const onEvent = (event: AgentEvent): void => {
      if (event.type === 'textDelta') text += event.delta;
      else if (event.type === 'runtimeError') errorMessage = event.message;
      // Nobody watches a fan-out turn, so nobody can approve. Refusing keeps
      // the person's decision theirs and stops the turn from waiting forever.
      else if (event.type === 'permissionRequested') void runtime.respondPermission?.(sessionId, event.requestId, 'reject').catch(() => undefined);
      else if (event.type === 'sessionEnded') resolve();
    };
    runtime
      .start(
        {
          marginaliaSessionId: sessionId,
          provider: task.provider,
          model: task.model,
          permissionProfile: opts.permissionProfile,
          vaultPath: opts.vaultPath,
          sessionDir: opts.sessionDir,
          analysisMcpServerPath: opts.analysisMcpServerPath,
          agentTeam: opts.agentTeam,
          externalMcpServers: opts.externalMcpServers,
          vaultOnlyTempFiles: opts.vaultOnlyTempFiles,
        },
        onEvent,
      )
      .then((session) => runtime.send(session.id, task.prompt, task.attachmentPaths))
      .catch((err: unknown) => {
        errorMessage = err instanceof Error ? err.message : String(err);
        resolve();
      });
  });

  await runtime.dispose(sessionId);
  return { id: task.id, ok: !errorMessage, text, error: errorMessage };
}

function persistRunDir(vaultPath: string, runDir: string, label: string): string {
  const dest = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'agent-exchange', `${safeFileName(label)}-${Date.now()}`);
  mkdirSync(path.dirname(dest), { recursive: true });
  try {
    renameSync(runDir, dest);
  } catch {
    // Cross-device rename (e.g. vault tmp and this destination resolve to different mounts) — copy, then clean up the source.
    cpSync(runDir, dest, { recursive: true });
    cleanupVaultTemp(runDir);
  }
  return dest;
}

export async function runFanOut(tasks: FanOutTask[], opts: FanOutRunOptions): Promise<FanOutRun> {
  const runtimes = new Map<string, AgentRuntime>();
  const runtimeFor = (provider: ProviderConfig) => {
    const key = provider.runtime || 'opencode';
    let runtime = runtimes.get(key);
    if (!runtime) { runtime = opts.runtimeForProvider?.(provider) || new OpenCodeRuntime(opts.getOpenCodePathOverride, opts.getDebugLogging ?? (() => false)); runtimes.set(key, runtime); }
    return runtime;
  };
  for (const task of tasks) runtimeFor(task.provider);
  for (const runtime of runtimes.values()) {
    const status = await runtime.detect();
    if (!status.installed) throw new Error(`${runtime.name} is not available. Set its program location in Marginalia settings.`);
  }

  const runDir = scratchMkdtemp(opts.vaultPath, opts.vaultOnlyTempFiles, 'marginalia-agent-exchange-', os.tmpdir());
  let completed = 0;
  let quotaExhausted = false;

  const outcomes = await mapWithConcurrency(
    tasks,
    opts.concurrency ?? 4,
    async (task) => {
      // A task already checkpointed as 'done' from a prior attempt at this
      // SAME run — reuse its result outright, no model call repeated. A
      // prior 'failed' task is deliberately NOT in doneTasks (see
      // runDatabase.ts: only 'done' tasks matter for resume), so it's
      // retried normally below, same as a task that never ran at all.
      const resumed = opts.resume?.doneTasks.get(task.id);
      if (resumed?.status === 'done') {
        const outcome: FanOutOutcome = { id: task.id, ok: true, text: resumed.resultJson ?? '' };
        completed += 1;
        try {
          opts.onTaskSettled?.(outcome, completed, tasks.length);
        } catch {
          // A caller's progress-UI callback must never abort the run it's reporting on.
        }
        return outcome;
      }

      const logPath = path.join(runDir, `${safeFileName(task.id)}.json`);
      const provenance = { providerId: task.provider.id, model: task.model, configuredAgents: opts.agentTeam?.agents.map(a => ({ id: a.id, providerId: a.providerId, model: a.model, tools: a.tools, steps: a.steps })) };
      try {
        writeFileSync(logPath, JSON.stringify({ ...provenance, id: task.id, prompt: task.prompt, attachmentPaths: task.attachmentPaths } satisfies PersistedExchangeEntry, null, 2), 'utf8');
      } catch {
        // Best-effort — a write failure here must not block the task itself from running.
      }
      const outcome = await runOneTurn(runtimeFor(task.provider), task, opts);
      try {
        writeFileSync(logPath, JSON.stringify({ ...provenance, id: task.id, prompt: task.prompt, attachmentPaths: task.attachmentPaths, outcome } satisfies PersistedExchangeEntry, null, 2), 'utf8');
      } catch {
        // Best-effort exchange log only — a write failure here must not lose the in-memory outcome already held above.
      }
      if (opts.resume) {
        opts.resume.db.recordTask(opts.resume.runId, task.id, outcome.ok ? 'done' : 'failed', outcome.ok ? outcome.text : null);
      }
      if (!outcome.ok && outcome.error && isQuotaExhaustedError(outcome.error)) {
        // Stop launching new tasks (same mechanism as a user cancellation,
        // checked by mapWithConcurrency below) rather than let the
        // remaining tasks each independently hit the same exhausted quota
        // — same "fail fast once, not N times" reasoning as the
        // not-installed check above, just discovered mid-run instead of
        // up front.
        quotaExhausted = true;
      }
      completed += 1;
      try {
        opts.onTaskSettled?.(outcome, completed, tasks.length);
      } catch {
        // A caller's progress-UI callback must never abort the run it's reporting on.
      }
      return outcome;
    },
    () => Boolean(opts.signal?.aborted) || quotaExhausted,
    (task) => {
      completed += 1;
      const outcome: FanOutOutcome = {
        id: task.id,
        ok: false,
        text: '',
        error: quotaExhausted ? 'Not started — a prior task in this run hit a provider quota/rate limit.' : 'Cancelled before this task started.',
      };
      try {
        opts.onTaskSettled?.(outcome, completed, tasks.length);
      } catch {
        // Same as above — never let a progress callback break cancellation bookkeeping.
      }
      return outcome;
    },
  );

  let movedTo: string | null = null;
  return {
    runDir,
    outcomes,
    quotaExhausted,
    cleanup: () => {
      if (!movedTo) cleanupVaultTemp(runDir);
    },
    persist: (label: string) => {
      if (movedTo) return movedTo;
      movedTo = persistRunDir(opts.vaultPath, runDir, label);
      return movedTo;
    },
  };
}
