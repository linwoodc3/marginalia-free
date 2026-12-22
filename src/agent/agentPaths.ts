import { FileSystemAdapter, type App } from 'obsidian';
import path from 'path';
import { agentToolServerPath, describeDeterministicAnalysis } from './analysisRuntimeDescriptor';

/**
 * The small set of filesystem paths every agent-runtime caller needs
 * (vault root, session storage dir, the analysis MCP server if available).
 * Factored out of view.ts's private helpers of the same purpose (
 * vaultBasePath/agentSessionDir/analysisMcpServerPath) so skill modules
 * outside view.ts — which don't have those private methods — can resolve
 * the same paths the same way, rather than re-deriving them.
 */
export interface AgentPaths {
  vaultPath: string;
  sessionDir: string;
  pluginDir: string;
  analysisMcpServerPath?: string;
}

export function resolveAgentPaths(app: App): AgentPaths {
  const adapter = app.vault.adapter;
  if (!(adapter instanceof FileSystemAdapter)) {
    throw new Error('This requires the desktop app (local filesystem vault).');
  }
  const vaultPath = adapter.getBasePath();
  const pluginDir = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia');
  const sessionDir = path.join(pluginDir, 'agent-sessions');
  const descriptor = describeDeterministicAnalysis(pluginDir);
  return {
    vaultPath,
    sessionDir,
    pluginDir,
    analysisMcpServerPath: agentToolServerPath(descriptor),
  };
}
