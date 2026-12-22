import { spawn, type ChildProcess } from 'child_process';
import { StringDecoder } from 'string_decoder';

/** SIGTERM, escalate to a hard kill after `graceMs` if the process hasn't exited. */
export async function killGracefully(child: ChildProcess, graceMs = 3000): Promise<void> {
  if (child.exitCode !== null || child.killed) return;
  if (process.platform === 'win32' && child.pid) {
    await killWindowsProcessTree(child, graceMs);
    return;
  }
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      hardKill(child);
      resolve();
    }, graceMs);
    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
    // On Windows, Node's signal names don't map to real POSIX signals —
    // child.kill('SIGTERM') just force-terminates immediately there anyway,
    // so there's no meaningful "graceful" step to skip; this still works,
    // it just resolves on the same tick as the graceMs timeout path would.
    child.kill('SIGTERM');
  });
}

export function windowsTaskkillArgs(pid: number): string[] {
  return ['/pid', String(pid), '/T', '/F'];
}

async function killWindowsProcessTree(child: ChildProcess, graceMs: number): Promise<void> {
  const pid = child.pid;
  if (!pid) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve();
    };
    const timeout = setTimeout(finish, graceMs);
    child.once('exit', finish);
    const killer = spawn('taskkill', windowsTaskkillArgs(pid), { windowsHide: true });
    killer.once('error', () => {
      // Last resort if taskkill itself is unavailable.
      child.kill('SIGTERM');
    });
    killer.once('close', () => {
      if (child.exitCode !== null) finish();
    });
  });
}

/**
 * On Windows, a process spawned with `shell: true` (needed for [.]cmd/[.]bat
 * shims) means `child` is cmd[.]exe, not the real executable — child.kill()
 * there only kills the shell and can orphan the process underneath it.
 * `taskkill /T` kills the whole process tree by PID; on macOS/Linux the
 * plain kill below already targets the right process directly.
 */
export function hardKill(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', windowsTaskkillArgs(child.pid), { windowsHide: true });
    return;
  }
  child.kill('SIGKILL');
}

/**
 * Splits a child process's UTF-8 output into lines. Decoding each chunk on
 * its own (`chunk.toString('utf8')`) turns any character whose bytes land
 * across a chunk boundary — accented letters, em dashes, emoji, any
 * non-Latin script — into U+FFFD replacement characters; how often that
 * happens depends on the OS pipe buffer size, so it shows up on one
 * platform and not another. StringDecoder holds the partial bytes until
 * the rest arrive. Lines are passed without their `\n` or a trailing `\r`
 * (Windows line endings); blank lines are skipped. `end()` returns
 * whatever is left after the last newline.
 */
export function utf8LineSplitter(onLine: (line: string) => void): { push(chunk: Buffer): void; end(): string } {
  const decoder = new StringDecoder('utf8');
  let buffer = '';
  const drain = () => {
    for (;;) {
      const i = buffer.indexOf('\n');
      if (i === -1) break;
      let line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (line.trim()) onLine(line);
    }
  };
  return {
    push(chunk) {
      buffer += decoder.write(chunk);
      drain();
    },
    end() {
      buffer += decoder.end();
      const rest = buffer;
      buffer = '';
      return rest;
    },
  };
}
