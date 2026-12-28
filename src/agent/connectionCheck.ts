import { createHash } from 'crypto';
import { classifyFailure } from './failureClassifier';
import type { AgentEvent, AgentEventListener, AgentSessionConfig, RuntimeStatus, TurnTiming } from './types';
import type { ProviderConfig } from '../types';
import type { ConnectorStatus } from './openCodeRuntime';

import { t } from '../i18n/t';
import { isLocalBaseURL, resolveProviderTransport } from './openCodeBridge';
/**
 * Proves chat will work before anyone types: OpenCode is found, the
 * provider answers Marginalia directly, and (the step the old "Test
 * connection" never covered) the provider answers through OpenCode, in fast
 * mode, with Marginalia's tool server connected. Runs in the background as
 * soon as OpenCode and a provider are both set up, and again when either
 * changes. One short model call per run.
 */

export type CheckStepId = 'opencode' | 'provider' | 'through-opencode' | 'tools';

export interface CheckStep {
  id: CheckStepId;
  ok: boolean;
  /** What was checked, in plain words. */
  label: string;
  /** What happened; for a failure, the cause and what to do. */
  detail: string;
  ms?: number;
}

export interface ConnectionCheckResult {
  fingerprint: string;
  /** ISO time the check finished. */
  at: string;
  ok: boolean;
  steps: CheckStep[];
  /** The test message's timing through OpenCode, when it ran. */
  timing?: TurnTiming;
  /** Fast mode started and answered; false means chat should use per-message mode. */
  fastModeWorks: boolean;
  /** One plain sentence for the chat when something failed. */
  summary: string;
}

/** What makes an earlier result stale: a different OpenCode, provider, address, key, model or Marginalia version. The key is hashed, never stored. */
export function connectionFingerprint(input: { opencodePath: string; opencodeVersion: string | null; provider: ProviderConfig; model: string; pluginVersion: string }): string {
  const { provider } = input;
  return createHash('sha256').update(JSON.stringify([
    input.opencodePath, input.opencodeVersion, provider.id, provider.baseUrl.trim(), provider.apiType ?? '', createHash('sha256').update(provider.apiKey ?? '').digest('hex'), input.model, input.pluginVersion,
  ])).digest('hex');
}

export interface CheckRuntime {
  detect(): Promise<RuntimeStatus>;
  start(config: AgentSessionConfig, onEvent: AgentEventListener): Promise<{ id: string }>;
  send(sessionId: string, prompt: string): Promise<void>;
  dispose(sessionId: string): Promise<void>;
  lastTurnTiming(sessionId: string): TurnTiming | null;
  sessionMode(sessionId: string): { mode: 'fast' | 'per-message'; fastModeError: string | null } | null;
  toolServerStatus(sessionId: string): Promise<Record<string, ConnectorStatus> | null>;
}

export interface CheckInput {
  provider: ProviderConfig;
  model: string;
  vaultPath: string;
  sessionDir: string;
  analysisMcpServerPath?: string;
  vaultOnlyTempFiles: boolean;
  pluginVersion: string;
}

export const CHECK_PROMPT = 'This is Marginalia checking its connection. Reply with exactly: ok';
export const ANSWER_TIMEOUT_MS = 120_000;
/** A model on this computer's CPU can need many minutes to read the first prompt. */
export const LOCAL_ANSWER_TIMEOUT_MS = 1_200_000;

const plain = (message: string, statusCode?: number) => classifyFailure({ message, statusCode }).message;
const isTimeout = (message: string) => /signal timed out|timeouterror|aborted due to timeout/i.test(message);

/**
 * Runs every step it can and reports each. Stops early only when a later
 * step could not mean anything (no OpenCode, so nothing runs through it).
 */
export async function runConnectionCheck(runtime: CheckRuntime, input: CheckInput, testProvider: () => Promise<{ ok: boolean; message: string }>, answerTimeoutOverride?: number): Promise<ConnectionCheckResult> {
  const answerTimeoutMs = answerTimeoutOverride ?? (isLocalBaseURL(resolveProviderTransport(input.provider).baseURL) ? LOCAL_ANSWER_TIMEOUT_MS : ANSWER_TIMEOUT_MS);
  const steps: CheckStep[] = [];
  const timed = async <T>(fn: () => Promise<T>): Promise<[T, number]> => { const s = Date.now(); const v = await fn(); return [v, Date.now() - s]; };

  const [status, detectMs] = await timed(() => runtime.detect().catch((err) => ({ installed: false, executablePath: null, version: null, error: (err as Error).message })));
  steps.push(status.installed && status.executablePath
    ? { id: 'opencode', ok: true, label: t('OpenCode is installed'), detail: t("Version {0} at {1}.", status.version ?? 'unknown', status.executablePath), ms: detectMs }
    : { id: 'opencode', ok: false, label: t('OpenCode is installed'), detail: status.executablePath ? t("OpenCode was found but did not run: {0}. Reinstall it or set its path in Settings → Agent runtime.", status.error ?? 'unknown error') : t('OpenCode was not found. Install it (npm install -g opencode-ai) or set its path in Settings → Agent runtime.'), ms: detectMs });
  const fingerprint = connectionFingerprint({ opencodePath: status.executablePath ?? '', opencodeVersion: status.version ?? null, provider: input.provider, model: input.model, pluginVersion: input.pluginVersion });

  const [direct, directMs] = await timed(() => testProvider().catch((err) => ({ ok: false, message: (err as Error).message })));
  steps.push({ id: 'provider', ok: direct.ok, label: `${input.model} answers Marginalia through ${input.provider.displayName || input.provider.id}`, detail: direct.ok ? `${input.model} replied.` : plain(direct.message), ms: directMs });

  let timing: TurnTiming | undefined;
  let fastModeWorks = false;
  if (steps[0].ok) {
    const sessionId = `connection-check-${Date.now()}`;
    let text = '';
    const errors: { message: string; statusCode?: number }[] = [];
    let settle: (reason: string) => void = () => {};
    const ended = new Promise<string>((resolve) => { settle = resolve; });
    const onEvent = (event: AgentEvent) => {
      if (event.type === 'textDelta') text += event.delta;
      else if (event.type === 'runtimeError') errors.push({ message: event.message, statusCode: event.statusCode });
      else if (event.type === 'sessionEnded') settle(event.reason);
    };
    let started = false;
    try {
      await runtime.start({
        marginaliaSessionId: sessionId, provider: input.provider, model: input.model, permissionProfile: 'readOnly',
        vaultPath: input.vaultPath, sessionDir: input.sessionDir, analysisMcpServerPath: input.analysisMcpServerPath,
        vaultOnlyTempFiles: input.vaultOnlyTempFiles, executionMode: 'persistentServer',
        systemPromptAppend: 'This conversation is an automatic connection check. Do not use tools. Reply with exactly the word requested.',
      }, onEvent);
      started = true;
      await runtime.send(sessionId, CHECK_PROMPT);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const reason = await Promise.race([ended, new Promise<string>((resolve) => { timer = setTimeout(() => resolve('timeout'), answerTimeoutMs); })]);
      clearTimeout(timer);
      timing = runtime.lastTurnTiming(sessionId) ?? undefined;
      const mode = runtime.sessionMode(sessionId);
      fastModeWorks = mode?.mode === 'fast';
      const ok = reason === 'settled' && text.trim().length > 0 && !errors.length;
      const firstText = timing?.firstTextMs != null ? t(" First words after {0} s.", (timing.firstTextMs / 1000).toFixed(1)) : '';
      steps.push({
        id: 'through-opencode', ok, label: `${input.model} answers through OpenCode`,
        detail: ok
          ? t("It replied{0}.{1}{2}", fastModeWorks ? t(" in fast mode") : '', firstText, mode?.fastModeError ? t(" Fast mode did not start ({0}), so chat will start OpenCode for each message.", mode.fastModeError) : '')
          : reason === 'timeout' ? t("No answer within {0} seconds. {1}", Math.round(answerTimeoutMs / 1000), errors[0] ? plain(errors[0].message, errors[0].statusCode) : t("OpenCode may be waiting on a network connection the provider test did not need (a proxy or certificate)."))
            : errors[0] ? plain(errors[0].message, errors[0].statusCode) : t('OpenCode finished without any text from the model. Choose a text or chat model and check again.'),
        ms: timing?.totalMs,
      });
      if (input.analysisMcpServerPath) {
        const tools = await runtime.toolServerStatus(sessionId).catch(() => null);
        const marginalia = tools?.marginalia;
        if (tools) {
          steps.push(marginalia?.status === 'connected'
            ? { id: 'tools', ok: true, label: t("Marginalia's tools are connected"), detail: t('The forum, reports and file tools are available to the agent.') }
            : { id: 'tools', ok: false, label: t("Marginalia's tools are connected"), detail: t("OpenCode reports Marginalia's tool server as {0}{1}. Chat will work, but without the forum, reports or file tools. Sync Marginalia's files and check again.", marginalia?.status ?? 'missing', marginalia?.error ? `: ${marginalia.error}` : '') });
        }
      }
    } catch (err) {
      steps.push({ id: 'through-opencode', ok: false, label: `${input.model} answers through OpenCode`, detail: plain((err as Error).message) });
    } finally {
      if (started) await runtime.dispose(sessionId).catch(() => {});
    }
  }
  // A direct test that only ran out of time is not a failure when the same model answered through OpenCode, the path chat uses.
  const providerStep = steps.find((s) => s.id === 'provider');
  if (providerStep && !providerStep.ok && isTimeout(direct.message) && steps.some((s) => s.id === 'through-opencode' && s.ok)) {
    providerStep.ok = true;
    providerStep.detail = `${input.model} was slow to answer the direct check but replied through OpenCode, which is what chat uses.`;
  }
  const failed = steps.find((s) => !s.ok && s.id !== 'tools');
  const toolsFailed = steps.find((s) => s.id === 'tools' && !s.ok);
  return {
    fingerprint, at: new Date().toISOString(), ok: !failed, steps, timing, fastModeWorks,
    summary: failed ? `${failed.id === 'provider' || failed.id === 'through-opencode' ? t("The check for {0} failed. Other models remain available.", input.model) : t("Chat won't work yet.")} ${failed.detail}` : toolsFailed ? t("Chat works. {0}", toolsFailed.detail) : 'Ready.',
  };
}

/**
 * Fast mode unless the person chose a mode, or the last check found fast
 * mode does not start here. A stored 'persistentServer' was always a choice
 * (it was never the default); a stored 'perTurn' without the chosen flag is
 * the old default and follows the automatic rule.
 */
export function effectiveExecutionMode(runtime: { openCodeExecutionMode?: 'perTurn' | 'persistentServer'; openCodeExecutionModeChosen?: boolean }, check: Pick<ConnectionCheckResult, 'ok' | 'fastModeWorks'> | null): 'perTurn' | 'persistentServer' {
  if (runtime.openCodeExecutionModeChosen || runtime.openCodeExecutionMode === 'persistentServer') return runtime.openCodeExecutionMode ?? 'perTurn';
  return check?.ok && !check.fastModeWorks ? 'perTurn' : 'persistentServer';
}
