import { existsSync } from 'fs';
import path from 'path';
import type { GitHubConnectionConfig } from '../types';
import { githubHostKind, githubWebBase } from './githubDeviceFlow';
import { platformMcpCommand } from './agentCapabilityRegistry';

import { t } from '../i18n/t';
/**
 * Several GitHub connections (github.com, Enterprise Cloud on ghe.com,
 * Enterprise Server), each becoming its own read-only connector for the
 * agent. github.com and ghe.com can use GitHub's hosted server; Enterprise
 * Server has none, so GitHub's own server runs on this computer, as a
 * program or in Docker.
 */

/** GitHub's server program, run on this computer: https://github.com/github/github-mcp-server */
export const GITHUB_SERVER_PROGRAM = 'github-mcp-server';
export const GITHUB_SERVER_IMAGE = 'ghcr.io/github/github-mcp-server';

/** The connections in settings, including one saved by an older version as `githubConnection`. */
export function githubConnectionsOf(settings: { githubConnections?: GitHubConnectionConfig[]; githubConnection?: GitHubConnectionConfig }): GitHubConnectionConfig[] {
  if (settings.githubConnections) return settings.githubConnections;
  return settings.githubConnection ? [settings.githubConnection] : [];
}

/** Moves an older single connection into the list, and gives every connection an id. Returns true when settings changed. */
export function migrateGitHubConnections(settings: { githubConnections?: GitHubConnectionConfig[]; githubConnection?: GitHubConnectionConfig }, newId: () => string): boolean {
  let changed = false;
  if (!settings.githubConnections) {
    settings.githubConnections = settings.githubConnection && (settings.githubConnection.token || settings.githubConnection.host !== 'github.com')
      ? [settings.githubConnection]
      : [];
    changed = true;
  }
  if (settings.githubConnection) {
    delete settings.githubConnection;
    changed = true;
  }
  for (const connection of settings.githubConnections) {
    if (!connection.id) {
      connection.id = newId();
      changed = true;
    }
  }
  return changed;
}

/** Hosted server address for github.com and ghe.com; null for Enterprise Server, which has none. */
export function githubHostedMcpUrl(host: string): string | null {
  switch (githubHostKind(host)) {
    case 'dotcom': return 'https://api.githubcopilot.com/mcp/';
    case 'ghe-cloud': return githubWebBase(host).replace(/^(https?:\/\/)/i, '$1copilot-api.') + '/mcp';
    default: return null;
  }
}

/** Whether this connection reaches the agent through GitHub's hosted server or a server on this computer. */
export function githubServerPlace(connection: GitHubConnectionConfig): 'hosted' | 'local' {
  if (githubHostKind(connection.host) === 'server') return 'local';
  return connection.serverMode === 'local' ? 'local' : 'hosted';
}

/**
 * The connector name the agent sees: `github` for github.com, `github-<name>`
 * otherwise (acme.ghe.com → github-acme; github.mycompany.com →
 * github-mycompany). Repeats get -2, -3 in list order.
 */
export function githubConnectorNames(connections: GitHubConnectionConfig[]): string[] {
  const taken = new Set<string>();
  return connections.map((connection) => {
    let base = 'github';
    const kind = githubHostKind(connection.host);
    if (kind !== 'dotcom') {
      const hostname = githubWebBase(connection.host).replace(/^https?:\/\//i, '').split(/[/:]/)[0].toLowerCase();
      const labels = hostname.split('.').filter((label) => label && !['github', 'git', 'www', 'ghe', 'com', 'net', 'org', 'io', 'co'].includes(label));
      const label = (kind === 'ghe-cloud' ? hostname.split('.')[0] : labels[0] ?? hostname.split('.')[0]).replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
      base = label ? `github-${label}` : 'github-enterprise';
    }
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}`;
    taken.add(name);
    return name;
  });
}

export interface LocalRunner {
  kind: 'program' | 'docker';
  /** The program or docker, as a path when found. */
  command: string;
}

/** Looks a program up on a PATH string, adding [.]exe on Windows. */
export function findOnPath(program: string, searchPath: string, platform: string = process.platform, exists: (file: string) => boolean = existsSync): string | null {
  const separator = platform === 'win32' ? ';' : ':';
  const names = platform === 'win32' && !/\.(exe|cmd|bat)$/i.test(program) ? [`${program}.exe`, `${program}.cmd`, program] : [program];
  for (const dir of searchPath.split(separator).filter(Boolean)) {
    for (const name of names) {
      const candidate = (platform === 'win32' ? path.win32 : path.posix).join(dir.replace(/^"|"$/g, ''), name);
      if (exists(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * How to run GitHub's server here: the program (a path set in Settings, or
 * found on PATH) first, then Docker. Null when neither is available, with
 * the reason for Settings to show.
 */
export function resolveGitHubLocalRunner(
  connection: GitHubConnectionConfig,
  searchPath: string,
  platform: string = process.platform,
  exists: (file: string) => boolean = existsSync,
): LocalRunner | { problem: string } {
  const choice = connection.localRunner ?? 'auto';
  const programPath = connection.programPath?.trim().replace(/^"|"$/g, '');
  if (choice !== 'docker') {
    if (programPath) {
      if (exists(programPath)) return { kind: 'program', command: programPath };
      return { problem: t("GitHub’s server program isn’t at {0}. Check the path in this connection’s settings.", programPath) };
    }
    const found = findOnPath(GITHUB_SERVER_PROGRAM, searchPath, platform, exists);
    if (found) return { kind: 'program', command: found };
    if (choice === 'program') return { problem: t('GitHub’s server program wasn’t found. Download github-mcp-server from GitHub’s releases page and set its path here.') };
  }
  const docker = findOnPath('docker', searchPath, platform, exists);
  if (docker) return { kind: 'docker', command: docker };
  return {
    problem: choice === 'docker'
      ? t('Docker wasn’t found. Install Docker Desktop, or choose “GitHub’s server program” instead.')
      : t('To let the agent use this GitHub, install GitHub’s server program (github-mcp-server, from GitHub’s releases page) and set its path here, or install Docker.'),
  };
}

export interface GitHubConnectorPlan {
  name: string;
  connection: GitHubConnectionConfig;
  /** The OpenCode connector, or null when it can't be offered yet. */
  config: Record<string, unknown> | null;
  /** Why it isn't offered, in plain words. */
  problem?: string;
}

/**
 * One connector per connection that has a working token. Every one is
 * read-only: the hosted server gets GitHub's read-only header; the local
 * server runs with --read-only (GITHUB_READ_ONLY=1 in Docker).
 */
export function githubConnectorPlans(
  connections: GitHubConnectionConfig[],
  searchPath: string,
  platform: string = process.platform,
  exists: (file: string) => boolean = existsSync,
): GitHubConnectorPlan[] {
  const names = githubConnectorNames(connections);
  return connections.map((connection, index) => {
    const name = names[index];
    const token = connection.token?.trim();
    if (connection.signInExpired) return { name, connection, config: null, problem: t('The sign-in has expired. Sign in again.') };
    if (!token) return { name, connection, config: null, problem: t('Not signed in yet.') };
    if (githubServerPlace(connection) === 'hosted') {
      return {
        name,
        connection,
        config: { type: 'remote', url: githubHostedMcpUrl(connection.host), enabled: true, headers: { Authorization: `Bearer ${token}`, 'X-MCP-Readonly': 'true' }, oauth: false },
      };
    }
    const runner = resolveGitHubLocalRunner(connection, searchPath, platform, exists);
    if ('problem' in runner) return { name, connection, config: null, problem: runner.problem };
    const host = githubHostKind(connection.host) === 'dotcom' ? null : githubWebBase(connection.host);
    const environment: Record<string, string> = { GITHUB_PERSONAL_ACCESS_TOKEN: token, ...(host ? { GITHUB_HOST: host } : {}) };
    const command = runner.kind === 'program'
      ? [runner.command, 'stdio', '--read-only', ...(host ? ['--gh-host', host] : [])]
      : [runner.command, 'run', '-i', '--rm', '-e', 'GITHUB_PERSONAL_ACCESS_TOKEN', '-e', 'GITHUB_READ_ONLY=1', ...(host ? ['-e', 'GITHUB_HOST'] : []), GITHUB_SERVER_IMAGE];
    // A [.]cmd launcher on Windows still needs cmd /c; an [.]exe runs as is.
    return { name, connection, config: { type: 'local', command: platformMcpCommand(command, platform), enabled: true, environment } };
  });
}
