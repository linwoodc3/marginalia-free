import { spawn } from 'child_process';
import { detectSubscriptionRuntime, subscriptionEnvironment } from './subscriptionRuntime';
import { killGracefully, utf8LineSplitter } from './processUtil';
import { ensureCodexApiSignIn, withApiKey } from './subscriptionAuth';

export interface SubscriptionModel { id: string; label: string }
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Read the signed-in CLI's catalog without starting a conversation or sending inference. */
export async function listSubscriptionModels(kind: 'claude' | 'codex' | 'gemini', override = '', auth: { apiKey?: string; pluginDir?: string } = {}): Promise<SubscriptionModel[]> {
  // Stable Claude CLI aliases; account access is checked by the CLI when used.
  if (kind === 'claude') return [{id:'opus',label:'Opus'}, {id:'sonnet',label:'Sonnet'}, {id:'haiku',label:'Haiku'}];
  if (kind === 'gemini') {
    const status = await detectSubscriptionRuntime(kind, override);
    if (!status.installed || !status.executablePath) throw Error(status.error || 'Gemini CLI was not found.');
    return new Promise((resolve, reject) => {
      const child = spawn(status.executablePath!, ['--list-models'], { env: subscriptionEnvironment(kind), windowsHide: true, stdio: 'pipe' });
      let output = '';
      const collect = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-100_000); };
      child.stdout.on('data', collect); child.stderr.on('data', collect);
      const timer = setTimeout(() => { void killGracefully(child); reject(Error('Gemini CLI did not list models. Sign in with Google, then refresh models.')); }, 15_000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('close', code => {
        clearTimeout(timer);
        if (code !== 0) { reject(Error(output.trim().slice(-500) || 'Gemini CLI could not list models. Sign in with Google first.')); return; }
        const ids = [...new Set((output.match(/\bgemini-[a-z0-9][a-z0-9._-]*/gi) || []))];
        resolve(ids.map(id => ({ id, label: id })));
      });
    });
  }
  const status = await detectSubscriptionRuntime(kind, override);
  if (!status.installed || !status.executablePath) throw Error(status.error || 'Codex was not found. Check its program location in Settings.');
  const apiKey = auth.apiKey?.trim();
  if (apiKey && auth.pluginDir) await ensureCodexApiSignIn(status.executablePath, auth.pluginDir, apiKey, subscriptionEnvironment(kind));
  return readCodexModels(status.executablePath, withApiKey(kind, subscriptionEnvironment(kind), apiKey && auth.pluginDir ? apiKey : '', auth.pluginDir));
}

/** Say why Codex quit: its own last words, or an older-version hint when app-server isn't supported. */
export function codexStoppedError(code: number | null, stderr: string): Error {
  const said = stderr.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' ').slice(0, 400);
  const tooOld = /unrecognized subcommand|unexpected argument|unknown command|invalid value.*app-server/i.test(said);
  if (tooOld) return Error(`This Codex version can't list models. Update Codex, then try again. Codex said: ${said}`);
  return Error(`Codex stopped while loading models${code === null ? '' : ` (exit ${code})`}.${said ? ` Codex said: ${said}` : ''}`);
}

export async function readCodexModels(executable: string, environment: NodeJS.ProcessEnv): Promise<SubscriptionModel[]> {
  const child = spawn(executable, ['app-server', '-c', 'model_provider="openai"', '-c', 'model_providers={}', '-c', 'mcp_servers={}', '-c', 'plugins={}', '-c', 'notify=[]'], {env:environment, windowsHide:true, stdio:'pipe'});
  let next = 1;
  const pending = new Map<number, {resolve(value:unknown):void; reject(error:Error):void}>();
  const fail = (error:Error) => { for (const p of pending.values()) p.reject(error); pending.clear(); };
  const request = (method:string, params:unknown = {}) => new Promise<unknown>((resolve,reject) => {
    const id=next++; pending.set(id,{resolve,reject}); child.stdin.write(JSON.stringify({id,method,params})+'\n');
  });
  const lines = utf8LineSplitter(line => {
    try {
      const message=record(JSON.parse(line) as unknown);
      const id=typeof message.id === 'number' ? message.id : -1;
      const entry=pending.get(id);
      if (!entry) return;
      pending.delete(id);
      const errorMessage=record(message.error).message;
      message.error ? entry.reject(Error(typeof errorMessage === 'string' ? errorMessage : 'Could not load Codex models.')) : entry.resolve(message.result);
    } catch { fail(Error('Codex returned an unreadable model list.')); }
  });
  child.stdout.on('data', (chunk:Buffer) => lines.push(chunk));
  let stderr = '';
  child.stderr.on('data', (chunk:Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000); });
  child.once('error', fail);
  child.once('close', code => fail(codexStoppedError(code, stderr)));
  child.stdin.on('error', fail);
  const timer=setTimeout(() => { fail(Error('Loading Codex models timed out. Try again from a new chat.')); void killGracefully(child); },15000);
  try {
    await request('initialize',{clientInfo:{name:'marginalia',version:'0.3.1'},capabilities:{experimentalApi:false}});
    child.stdin.write(JSON.stringify({method:'initialized'})+'\n');
    const account=record(record(await request('account/read',{refreshToken:false})).account);
    if (account.type !== 'chatgpt') throw Error('Sign in with ChatGPT using codex login. API-key sign-in is not used for subscription models.');
    const models:SubscriptionModel[]=[];
    let cursor:string|null=null;
    do {
      const result=record(await request('model/list',{limit:100,includeHidden:false,...(cursor?{cursor}:{})}));
      const entries:unknown[]=Array.isArray(result.data) ? result.data as unknown[] : [];
      for(const entry of entries){
        const item=record(entry), model=item.model;
        if(typeof model==='string' && model && !item.hidden && !models.some(m=>m.id===model)) models.push({id:model,label:typeof item.displayName==='string' && item.displayName ? item.displayName : model});
      }
      const nextCursor=typeof result.nextCursor==='string' && result.nextCursor ? result.nextCursor : null;
      if(nextCursor && nextCursor===cursor) throw Error('Codex repeated a model-list page.');
      cursor=nextCursor;
    } while(cursor);
    if(!models.length) throw Error('Codex did not return any models. Check your sign-in in Settings.');
    return models;
  } finally { clearTimeout(timer); fail(Error('Model listing finished.')); await killGracefully(child); }
}
