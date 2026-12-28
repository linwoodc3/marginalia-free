import { workProviders, CLAUDE_CLI_PROVIDER, CODEX_CLI_PROVIDER, GEMINI_CLI_PROVIDER } from '../agent/workProviders';
import type { MarginaliaSettings, ProviderConfig } from '../types';

/**
 * A model id that's stale relative to the provider's current model list
 * (the provider was edited in Settings after this model was selected)
 * would otherwise fail deep inside OpenCode with a cryptic provider-level
 * error on every single fanned-out task — surfaced here, once, before
 * spawning anything. Shared by every skill rather than duplicated per
 * skill, since the failure mode and fix are identical everywhere.
 */
export function requirePrimaryModel(settings: MarginaliaSettings): { provider: ProviderConfig; model: string } {
  if (settings.agentRuntime?.selectedRuntime === 'claude' || settings.agentRuntime?.selectedRuntime === 'codex' || settings.agentRuntime?.selectedRuntime === 'gemini') {
    const provider = workProviders(settings).find(p => p.id === (settings.agentRuntime.selectedRuntime === 'codex' ? CODEX_CLI_PROVIDER : settings.agentRuntime.selectedRuntime === 'gemini' ? GEMINI_CLI_PROVIDER : CLAUDE_CLI_PROVIDER))!;
    return { provider, model: provider.models[0] };
  }
  const provider = settings.providers.find((p) => p.id === settings.primaryProviderId);
  if (!provider || !settings.primaryModel) {
    throw new Error('No primary provider/model is configured — set one in Settings → Marginalia → Agent runtime first.');
  }
  if (!provider.models.includes(settings.primaryModel)) {
    throw new Error(
      `The configured model "${settings.primaryModel}" is no longer in provider "${provider.displayName || provider.id}"'s model list — pick a current model in Settings → Marginalia → Agent runtime.`,
    );
  }
  return { provider, model: settings.primaryModel };
}
