import type { AgentRuntime } from './types';

/** A saved conversation ID is not proof of registration in the current host. */
export async function ensureActiveSession(
  runtime: Pick<AgentRuntime, 'hasSession'>,
  sessionId: string,
  reconnect: () => Promise<boolean>,
): Promise<void> {
  if (!runtime.hasSession || runtime.hasSession(sessionId)) return;
  if (!(await reconnect())) {
    throw new Error('Could not reconnect this conversation. Choose a provider and model in Settings, then try again.');
  }
  if (!runtime.hasSession(sessionId)) {
    throw new Error(`No active OpenCode session: ${sessionId}`);
  }
}
