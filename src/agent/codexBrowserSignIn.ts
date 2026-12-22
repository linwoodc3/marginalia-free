import { spawn } from 'child_process';
import { killGracefully, utf8LineSplitter } from './processUtil';

/** Let Codex own the callback, token exchange, and credential storage. Marginalia opens only its URL. */
export async function codexBrowserSignIn(executable: string, openUrl: (url: string) => Promise<unknown>, env: NodeJS.ProcessEnv): Promise<void> {
  const child = spawn(executable, ['app-server'], { env, windowsHide: true, stdio: 'pipe' });
  let nextId = 1;
  let closed = false;
  let loginId = '';
  let completed: { loginId: string; success: boolean; error: string } | null = null;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let resolveLogin!: () => void;
  let rejectLogin!: (error: Error) => void;
  const loginDone = new Promise<void>((resolve, reject) => { resolveLogin = resolve; rejectLogin = reject; });
  void loginDone.catch(() => {});
  const fail = (error: Error) => {
    if (closed) return;
    closed = true;
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); }
    pending.clear();
    rejectLogin(error);
  };
  const send = (value: unknown) => {
    if (closed) throw Error('Codex sign-in stopped.');
    child.stdin.write(JSON.stringify(value) + '\n');
  };
  const request = (method: string, params: unknown): Promise<unknown> => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`Codex ${method} timed out.`)); }, 15_000);
    pending.set(id, { resolve, reject, timer });
    try { send({ id, method, params }); } catch (error) { clearTimeout(timer); pending.delete(id); reject(error instanceof Error ? error : Error(String(error))); }
  });
  const finishLogin = (event: { loginId: string; success: boolean; error: string }) => {
    if (event.loginId !== loginId) return;
    if (event.success) resolveLogin();
    else rejectLogin(Error(event.error || 'ChatGPT sign-in did not finish.'));
  };
  const lines = utf8LineSplitter((line) => {
    try {
      const message = JSON.parse(line) as Record<string, unknown>;
      if (typeof message.id === 'number' && !message.method) {
        const p = pending.get(message.id);
        if (!p) return;
        clearTimeout(p.timer); pending.delete(message.id);
        if (message.error) p.reject(Error(String((message.error as { message?: string }).message || 'Codex sign-in failed.')));
        else p.resolve(message.result);
      } else if (message.method === 'account/login/completed') {
        const params = (message.params || {}) as { loginId?: string; success?: boolean; error?: string };
        const event = { loginId: params.loginId || '', success: params.success === true, error: params.error || '' };
        completed = event;
        if (loginId) finishLogin(event);
      }
    } catch { fail(Error('Codex returned an invalid sign-in response.')); }
  });
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => lines.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000); });
  child.stdin.on('error', fail);
  child.once('error', fail);
  child.once('close', (code) => {
    const said = stderr.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' ').slice(0, 400);
    fail(Error(`Codex sign-in stopped before it finished${code === null ? '' : ` (exit ${code})`}.${said ? ` Codex said: ${said}` : ''}`));
  });
  try {
    await request('initialize', { clientInfo: { name: 'marginalia', version: '0.3.17' }, capabilities: { experimentalApi: true } });
    send({ method: 'initialized' });
    const result = await request('account/login/start', { type: 'chatgpt' }) as { type?: string; loginId?: string; authUrl?: string };
    if (result.type !== 'chatgpt' || !result.loginId || !result.authUrl || new URL(result.authUrl).protocol !== 'https:') throw Error('Codex did not provide a browser sign-in link.');
    loginId = result.loginId;
    if (completed) finishLogin(completed);
    await openUrl(result.authUrl);
    const timeout = setTimeout(() => rejectLogin(Error('ChatGPT sign-in timed out. Select Sign in to try again.')), 5 * 60_000);
    try { await loginDone; } finally { clearTimeout(timeout); }
    const account = await request('account/read', { refreshToken: false }) as { account?: { type?: string } };
    if (account.account?.type !== 'chatgpt') throw Error('Codex did not report a ChatGPT sign-in.');
  } finally {
    closed = true;
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(Error('Codex sign-in ended.')); }
    pending.clear();
    await killGracefully(child);
  }
}
