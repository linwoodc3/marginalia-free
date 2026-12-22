import { taskRuntime } from './taskRuntime';
import type { ProviderConfig } from '../types';
import type { MarginaliaSettings } from '../types';
import { discoverAgentCapabilitiesForSettings } from '../services/connectors';
import { agentTeamSettings, resolveAgentTeam, selectAgentServers } from './team';

/** Shared by unattended workflows. No connector discovery when off. */
export async function agentTeamRunOptions(settings: MarginaliaSettings) {
    if (!agentTeamSettings(settings)?.enabled) return { runtimeForProvider: (provider: ProviderConfig) => taskRuntime(provider, settings) };
    const capabilities = await discoverAgentCapabilitiesForSettings(settings);
    const agentTeam = resolveAgentTeam(settings, capabilities.mcpServers);
    const externalMcpServers = selectAgentServers([...new Set(agentTeam?.agents.flatMap(a => a.tools) ?? [])], capabilities.mcpServers);
    return { runtimeForProvider: (provider: ProviderConfig) => taskRuntime(provider, settings), agentTeam: agentTeam ? { ...agentTeam, restrictConnectorTools: true } : undefined, externalMcpServers };
}
