import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { windowsTaskkillArgs } from './processUtil';

/**
 * OpenCode servers Marginalia started, by process id, in a small file in the
 * plugin folder. Quitting Obsidian can end Marginalia before its async
 * shutdown finishes, which left servers running for days. On the next start,
 * anything still listed is stopped. On macOS and Linux, ownerless servers
 * with Marginalia's exact launch command are stopped too, which covers
 * servers left before this registry existed.
 */

/** The exact arguments Marginalia launches `opencode serve` with (openCodeRuntime.ts). */
const MARGINALIA_SERVE = /opencode(?:\.exe|\.cmd)?["']?\s+serve --hostname 127\.0\.0\.1 --port 0 --log-level (?:ERROR|DEBUG)\s*$/;

let registryFile: string | null = null;

export function setServerRegistryFile(file: string): void {
  registryFile = file;
}

function read(): number[] {
  if (!registryFile) return [];
  try {
    const value = JSON.parse(readFileSync(registryFile, 'utf8')) as unknown;
    return Array.isArray(value) ? (value as unknown[]).filter((pid): pid is number => typeof pid === "number" && Number.isInteger(pid) && pid > 0) : [];
  } catch {
    return [];
  }
}

function write(pids: number[]): void {
  if (!registryFile) return;
  try {
    writeFileSync(registryFile, JSON.stringify([...new Set(pids)]), 'utf8');
  } catch {
    // Best effort: a missing record only means a leftover is found by the orphan scan instead.
  }
}

export function recordServer(pid: number | undefined): void {
  if (pid) write([...read(), pid]);
}

export function forgetServer(pid: number | undefined): void {
  if (pid) write(read().filter((item) => item !== pid));
}

/** Stops a process tree now, without waiting: safe to call while Obsidian is closing. */
export function stopNow(pid: number): void {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', windowsTaskkillArgs(pid), { stdio: 'ignore', windowsHide: true });
    else process.kill(pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

function isMarginaliaServer(pid: number): boolean {
  if (process.platform === 'win32') {
    // tasklist shows the image; the [.]cmd shim's tree is node/opencode under cmd.
    const out = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
    return /"(?:opencode|node|cmd)\.exe"/i.test(out);
  }
  const out = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '';
  return MARGINALIA_SERVE.test(out.trim());
}

/** Run once at startup, before any new server starts. Returns how many were stopped. */
export function reapLeftoverServers(): number {
  let stopped = 0;
  for (const pid of read()) {
    if (pid !== process.pid && isMarginaliaServer(pid)) {
      stopNow(pid);
      stopped += 1;
    }
  }
  write([]);
  if (process.platform !== 'win32') {
    const out = spawnSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout ?? '';
    for (const line of out.split('\n')) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
      // ppid 1: its Obsidian is gone. Never touches a server another app still owns.
      if (match && match[2] === '1' && MARGINALIA_SERVE.test(match[3])) {
        stopNow(Number(match[1]));
        stopped += 1;
      }
    }
  }
  return stopped;
}
