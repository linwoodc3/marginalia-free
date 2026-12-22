import type { AgentRuntime, AgentSessionConfig } from './types';

/** A manual check proves a reply and the actual analysis MCP connection, not just a version probe. */
export async function checkSubscriptionConnection(runtime: AgentRuntime, config: AgentSessionConfig): Promise<{ state: 'ready' | 'failed'; message: string }> {
  let failure = '', analysis = false, settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const status = await runtime.detect();
    if (!status.installed) throw new Error(status.error || `${runtime.name} was not found.`);
    await runtime.start({ ...config, permissionProfile: 'readOnly', agentTeam: undefined, systemPromptAppend: 'This is a connection check. Do not edit files, execute shell commands, use external connectors or delegate. Use the Marginalia analysis_runtime_info tool once, then reply Ready.' }, event => {
      if (event.type === 'runtimeError') failure = event.message;
      if (event.type === 'toolCompleted' && event.toolName === 'marginalia_analysis_runtime_info') analysis = true;
      if (event.type === 'sessionEnded') settled = event.reason === 'settled';
      if (event.type === 'permissionRequested') void runtime.respondPermission?.(config.marginaliaSessionId, event.requestId, 'reject');
    });
    await Promise.race([runtime.send(config.marginaliaSessionId, 'Check the Marginalia analysis tools using analysis_runtime_info, then reply Ready.'), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Connection check timed out.')), 45000); })]);
    if (failure || !settled || !analysis) throw new Error(failure || 'The runtime did not complete a call to Marginalia’s analysis server.');
    return { state: 'ready', message: `${runtime.name}: chat and Marginalia tools connected.` };
  } catch (error) { return { state: 'failed', message: `${runtime.name}: ${(error as Error).message}` }; }
  finally { if (timer) clearTimeout(timer); await runtime.dispose(config.marginaliaSessionId); }
}
