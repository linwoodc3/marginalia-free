import { spawn } from 'child_process';
import { killGracefully } from './processUtil';

/**
 * Signs in to Claude with the person's own, unmodified Claude Code program.
 * Claude Code opens Anthropic's sign-in page in the browser, receives the
 * result on its own local callback and stores its own credentials.
 * Marginalia never sees the token: it only starts the program and waits.
 *
 * If the browser cannot hand the result back (a blocked localhost callback),
 * Claude Code prints a page address that shows a code instead. That address
 * goes to `onManualLink`, together with a function that passes the code the
 * person pastes to Claude Code.
 */
export interface ClaudeSignInHooks {
  onManualLink?: (url: string, sendCode: (code: string) => void) => void;
  timeoutMs?: number;
}

// eslint-disable-next-line no-control-regex -- strips terminal colour codes
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const SIGN_IN_HOSTS = /^(?:[a-z0-9-]+\.)*(?:claude\.ai|claude\.com|anthropic\.com)$/i;

/** The first Anthropic sign-in address in Claude Code's output, or ''. */
export function claudeSignInLink(output: string): string {
  for (const candidate of output.replace(ANSI, '').match(/https:\/\/[^\s"'<>]+/g) ?? []) {
    try { if (SIGN_IN_HOSTS.test(new URL(candidate).hostname)) return candidate; } catch { /* not an address */ }
  }
  return '';
}

export async function claudeBrowserSignIn(executable: string, env: NodeJS.ProcessEnv, hooks: ClaudeSignInHooks = {}): Promise<void> {
  const child = spawn(executable, ['auth', 'login', '--claudeai'], { env, windowsHide: true, stdio: 'pipe' });
  let output = '';
  let offered = false;
  const read = (chunk: Buffer) => {
    output += chunk.toString('utf8');
    if (offered) return;
    const link = claudeSignInLink(output);
    if (!link) return;
    offered = true;
    hooks.onManualLink?.(link, (code) => { if (child.stdin.writable && code.trim()) child.stdin.write(`${code.trim()}\n`); });
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.stdin.on('error', () => { /* Claude Code closed its input: the exit code decides. */ });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Claude sign-in timed out. Select Sign in to try again.')), hooks.timeoutMs ?? 10 * 60_000);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('close', (code) => {
        clearTimeout(timer);
        if (code === 0) { resolve(); return; }
        const last = output.replace(ANSI, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^https?:\/\//.test(l)).pop() || '';
        reject(Error(last ? `Claude sign-in did not finish: ${last.slice(0, 200)}` : 'Claude sign-in did not finish.'));
      });
    });
  } finally {
    if (child.exitCode === null && child.signalCode === null) await killGracefully(child);
  }
}
