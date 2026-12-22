/**
 * Electron utility processes, reached from Obsidian's window through
 * electron.remote. A utility process runs Node.js inside Obsidian itself
 * (Node 24 with Electron 43), so Marginalia's bundled scripts run with no
 * separate Node installation. Obsidian's own binary cannot be started as Node
 * (its RunAsNode fuse is off), which is why this exists.
 *
 * Verified live 2026-12-01 in Obsidian 1.13.7 / Electron 43.3: fork works from
 * the plugin, process.argv has Node's layout, require.main is the script,
 * per-process env is honoured, stdout pipes, exit codes arrive and the child
 * can listen on localhost.
 */

export interface UtilityChild {
  readonly pid?: number;
  readonly stdout: NodeJS.ReadableStream | null;
  readonly stderr: NodeJS.ReadableStream | null;
  postMessage(message: unknown): void;
  kill(): boolean;
  on(event: 'spawn', listener: () => void): this;
  on(event: 'exit', listener: (code: number) => void): this;
  on(event: 'message', listener: (message: unknown) => void): this;
  once(event: 'spawn', listener: () => void): this;
  once(event: 'exit', listener: (code: number) => void): this;
  once(event: 'message', listener: (message: unknown) => void): this;
}

export interface UtilityProcessApi {
  fork(modulePath: string, args?: string[], options?: { env?: Record<string, string | undefined>; stdio?: 'pipe' | 'ignore' | 'inherit'; serviceName?: string; cwd?: string }): UtilityChild;
}

let cached: UtilityProcessApi | null | undefined;

/** The utility process API in Obsidian's desktop window; null anywhere else (tests, mobile, a plain Node process). */
export function utilityProcessApi(): UtilityProcessApi | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    if (typeof window === 'undefined') return cached;
    const electron = require('electron') as { remote?: { utilityProcess?: UtilityProcessApi } };
    const api = electron?.remote?.utilityProcess;
    if (api && typeof api.fork === 'function') cached = api;
  } catch {
    cached = null;
  }
  return cached;
}

/** For tests only. */
export function setUtilityProcessApiForTests(api: UtilityProcessApi | null | undefined): void {
  cached = api;
}
