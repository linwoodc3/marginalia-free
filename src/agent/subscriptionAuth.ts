import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import path from 'path';

/**
 * Optional API keys for the Claude Code and Codex programs. Without a key,
 * each program uses its own sign-in, as before.
 *
 * Claude Code reads ANTHROPIC_API_KEY. Codex (0.155) does not read a key
 * from the environment for app-server, so Marginalia signs Codex in with
 * the key in a separate Codex folder inside this plugin's protected folder.
 * The person's own Codex sign-in in ~/.codex is never changed.
 */
export const CODEX_API_SIGN_IN_DIR = 'codex-api-sign-in';
const KEY_CHECK_FILE = '.marginalia-key-check';

export function codexApiHome(pluginDir: string): string {
  return path.join(pluginDir, CODEX_API_SIGN_IN_DIR);
}

/** The environment for a program run: the key for Claude Code, the separate sign-in folder for Codex. */
export function withApiKey(kind: 'claude' | 'codex', env: NodeJS.ProcessEnv, apiKey: string | undefined, pluginDir: string | undefined): NodeJS.ProcessEnv {
  const key = apiKey?.trim();
  if (!key) return env;
  if (kind === 'claude') return { ...env, ANTHROPIC_API_KEY: key };
  if (!pluginDir) throw new Error('Marginalia could not find its plugin folder to keep the Codex API key sign-in.');
  return { ...env, CODEX_HOME: codexApiHome(pluginDir) };
}

const keyCheck = (key: string) => createHash('sha256').update(key).digest('hex');

/** Signs the separate Codex folder in with the key, once per key. The key goes on stdin, never on the command line. */
export async function ensureCodexApiSignIn(executable: string, pluginDir: string, apiKey: string, env: NodeJS.ProcessEnv): Promise<void> {
  const key = apiKey.trim();
  const home = codexApiHome(pluginDir);
  const check = path.join(home, KEY_CHECK_FILE);
  try { if (existsSync(path.join(home, 'auth.json')) && readFileSync(check, 'utf8').trim() === keyCheck(key)) return; } catch { /* sign in below */ }
  mkdirSync(home, { recursive: true, mode: 0o700 });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, ['login', '--with-api-key'], { env: { ...env, CODEX_HOME: home }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Codex did not finish signing in with the API key within 30 seconds.')); }, 30_000);
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Codex could not sign in with the API key. ${output.replace(/sk-[A-Za-z0-9_*-]+/g, '[key]').trim().slice(0, 300)}`));
    });
    child.stdin.end(key);
  });
  writeFileSync(check, keyCheck(key), { mode: 0o600 });
}

/** Removes the separate Codex sign-in when the person clears the key. */
export function clearCodexApiSignIn(pluginDir: string): void {
  rmSync(codexApiHome(pluginDir), { recursive: true, force: true });
}
