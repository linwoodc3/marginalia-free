import type { MarginaliaSettings, ProviderConfig } from '../types';
import type { AgentRuntime } from './types';
import { OpenCodeRuntime } from './openCodeRuntime';
import { SubscriptionRuntime } from './subscriptionRuntime';

export { workProviders, CLAUDE_CLI_PROVIDER, CODEX_CLI_PROVIDER } from './workProviders';

export function taskRuntime(provider: ProviderConfig, settings: Pick<MarginaliaSettings, 'agentRuntime' | 'debugLogging'>): AgentRuntime {
  if (provider.runtime === 'codex') return new SubscriptionRuntime('codex', () => ({path: settings.agentRuntime.codexPathOverride || '',model:settings.agentRuntime.codexModel || 'default',effort:settings.agentRuntime.codexEffort || '',apiKey:settings.agentRuntime.codexApiKey || ''}));
  return provider.runtime === 'claude'
    ? new SubscriptionRuntime('claude', () => ({ path: settings.agentRuntime.claudePathOverride || '', model: settings.agentRuntime.claudeModel || 'default', effort: settings.agentRuntime.claudeEffort || '', apiKey: settings.agentRuntime.claudeApiKey || '' }))
    : new OpenCodeRuntime(() => settings.agentRuntime.opencodePathOverride, () => settings.debugLogging);
}
