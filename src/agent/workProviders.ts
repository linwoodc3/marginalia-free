import type { MarginaliaSettings, ProviderConfig } from '../types';

export const CLAUDE_CLI_PROVIDER = 'marginalia-claude-cli';
export const CODEX_CLI_PROVIDER = 'marginalia-codex-cli';
export const GEMINI_CLI_PROVIDER = 'marginalia-gemini-cli';
/** Research may use an installed CLI runtime regardless of the main chat runtime. */
export function researchProviders(settings: Pick<MarginaliaSettings, 'providers' | 'agentRuntime'>): ProviderConfig[] {
  const cli: ProviderConfig[] = [
    { id: CLAUDE_CLI_PROVIDER, runtime: 'claude', displayName: 'Claude Code', baseUrl: '', apiKey: '', models: [settings.agentRuntime?.claudeModel?.trim() || 'default'] },
    { id: CODEX_CLI_PROVIDER, runtime: 'codex', displayName: 'Codex', baseUrl: '', apiKey: '', models: [settings.agentRuntime?.codexModel?.trim() || 'default'] },
    { id: GEMINI_CLI_PROVIDER, runtime: 'gemini', displayName: 'Gemini CLI', baseUrl: '', apiKey: '', models: [settings.agentRuntime?.geminiModel?.trim() || 'default'] },
  ];
  return [...settings.providers.filter(p => !cli.some(c => c.id === p.id)), ...cli];
}
export function workProviders(settings: Pick<MarginaliaSettings, 'providers' | 'agentRuntime'>): ProviderConfig[] {
  const kind = settings.agentRuntime?.selectedRuntime;
  if (kind !== 'claude' && kind !== 'codex' && kind !== 'gemini') return settings.providers;
  const model = (kind === 'claude' ? settings.agentRuntime.claudeModel : kind === 'codex' ? settings.agentRuntime.codexModel : settings.agentRuntime.geminiModel)?.trim() || 'default';
  return [...settings.providers, { id: kind === 'claude' ? CLAUDE_CLI_PROVIDER : kind === 'codex' ? CODEX_CLI_PROVIDER : GEMINI_CLI_PROVIDER, runtime: kind, displayName: kind === 'claude' ? 'Claude Code subscription' : kind === 'codex' ? 'Codex subscription' : 'Gemini CLI', baseUrl: '', apiKey: '', models: [model] }];
}
