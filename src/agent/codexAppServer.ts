import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { killGracefully, utf8LineSplitter } from './processUtil';

interface AppTurn {
  executable: string; args: string[]; cwd: string; environment: NodeJS.ProcessEnv;
  threadId: string | null; model: string; effort: string; instructions: string; prompt: string; attachments: string[];
  onChild(child: ChildProcessWithoutNullStreams | null): void;
  onEvent(event: Record<string, unknown>): void;
  onSession(id: string): void;
}
export interface CodexSubscriptionUsage { authMethod:'chatgpt'; planType?:string; model?:string; before?:unknown; after?:unknown }
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function entries(value: unknown): unknown[] { return Array.isArray(value) ? value as unknown[] : []; }
/** Minimal v2 stdio client. Native mutations cannot bypass the host MCP guard. */
/** Windows caps a whole command line at 32,767 characters; leave room for quoting. */
export const WINDOWS_COMMAND_LINE_LIMIT = 32_000;
export function commandLineLength(executable: string, args: string[]): number {
  return [executable, ...args].reduce((total, part) => total + part.length + 3, 0);
}
export async function runCodexAppTurn(input: AppTurn): Promise<CodexSubscriptionUsage> {
  if (process.platform === 'win32' && commandLineLength(input.executable, input.args) > WINDOWS_COMMAND_LINE_LIMIT) {
    throw new Error(`Marginalia could not start Codex: its settings came to ${commandLineLength(input.executable, input.args).toLocaleString()} characters, more than Windows allows on one command line. Turn off some connectors or private folders in Settings and try again, and save an error report so this can be fixed.`);
  }
  const child=spawn(input.executable,input.args,{cwd:input.cwd,env:input.environment,windowsHide:true,detached:process.platform!=='win32',stdio:'pipe'});
  input.onChild(child);
  let next=1,stderr='',closed=false,finish!:()=>void,fail!:(error:Error)=>void;
  const pending=new Map<number,{resolve:(result:unknown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
  const done=new Promise<void>((resolve,reject)=>{finish=resolve;fail=reject;});void done.catch(()=>{});
  const send=(value:unknown)=>{if(closed)throw Error('Codex app-server stopped.');child.stdin.write(JSON.stringify(value)+'\n');};
  const request=(method:string,params:unknown={},timeoutMs=45000):Promise<unknown>=>new Promise((resolve,reject)=>{
    const id=next++,timer=setTimeout(()=>{pending.delete(id);reject(Error(`Codex ${method} timed out.`));},timeoutMs);
    pending.set(id,{resolve,reject,timer});try{send({id,method,params});}catch(error){clearTimeout(timer);pending.delete(id);reject(error instanceof Error ? error : Error(String(error)));}
  });
  const stopPending=(error:Error)=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(error);}pending.clear();};
  const lines=utf8LineSplitter(line=>{
    try {
      const event=record(JSON.parse(line) as unknown);
      const eventId=typeof event.id==='number'?event.id:undefined;
      const method=text(event.method);
      if(eventId!==undefined&&!method){const p=pending.get(eventId);if(p){clearTimeout(p.timer);pending.delete(eventId);event.error?p.reject(Error(text(record(event.error).message)||'Codex request failed.')):p.resolve(event.result);}return;}
      if(eventId!==undefined&&method){
        // Native editing/permission escalation would bypass original-preserving redirection.
        // File and command approvals are handled by host tools, not granted to the native executor.
        if(method==='item/commandExecution/requestApproval'||method==='item/fileChange/requestApproval')send({id:eventId,result:{decision:'decline'}});
        else if(method==='item/permissions/requestApproval')send({id:eventId,result:{permissions:{},scope:'turn'}});
        else send({id:eventId,error:{code:-32601,message:'Use Marginalia’s guarded tools and approval cards.'}});
        return;
      }
      input.onEvent(event);
      if(method==='turn/completed')finish();
      const params=record(event.params);
      if(method==='error'&&!params.willRetry)fail(Error(text(record(params.error).message)||'Codex app-server error.'));
    }catch(error){const failure=Error(`Invalid Codex app-server event: ${(error as Error).message}`);stopPending(failure);fail(failure);}
  });
  child.stdout.on('data',(chunk:Buffer)=>lines.push(chunk));child.stderr.on('data',(chunk:Buffer)=>{stderr=(stderr+chunk.toString()).slice(-4000);});
  child.stdin.on('error',error=>{if((error as NodeJS.ErrnoException).code!=='EPIPE')fail(error);});
  child.once('error',error=>{stopPending(error);fail(error);});
  child.once('close',code=>{closed=true;const error=Error(stderr.trim()||`Codex app-server exited (${code}).`);stopPending(error);fail(error);});
  try {
    await request('initialize',{clientInfo:{name:'marginalia',version:'0.3.1'},capabilities:{experimentalApi:true,requestAttestation:false}});
    send({method:'initialized'});
    const account=record(record(await request('account/read',{refreshToken:false})).account);
    if(account.type!=='chatgpt')throw Error('Codex must be signed in with ChatGPT. Run codex login in a terminal. API-key authentication is not used by this adapter.');
    const usage:CodexSubscriptionUsage={authMethod:'chatgpt',planType:text(account.planType)||undefined};
    const rateSnapshot=async()=>{try{const result=record(await request('account/rateLimits/read',{},1000));const r=record(result.rateLimits);return result.rateLimits?{limitId:r.limitId,planType:r.planType,primary:r.primary,secondary:r.secondary,ordinaryUsageAllowed:result.ordinaryUsageAllowed}:undefined;}catch{return undefined;}};
    usage.before=await rateSnapshot();
    let model=input.model;
    if(!model||model==='default'){
      const models=record(await request('model/list',{limit:100,includeHidden:false}));
      model=text(record(entries(models.data).find((item)=>record(item).isDefault)).model);
      if(!model)throw Error('Codex did not advertise a default model. Choose an available model in Marginalia Settings.');
    }
    usage.model=model;
    const config={cwd:input.cwd,approvalPolicy:'on-request',developerInstructions:input.instructions,model,experimentalRawEvents:true};
    const thread=record(await request(input.threadId?'thread/resume':'thread/start',input.threadId?{...config,threadId:input.threadId,excludeTurns:true}:config));
    const id=record(thread.thread).id;if(typeof id!=='string')throw Error('Codex did not return a conversation ID.');input.onSession(id);
    const content:Record<string,unknown>[]=[{type:'text',text:input.prompt,text_elements:[]}];
    for(const file of input.attachments){if(/\.(png|jpe?g|webp|gif)$/i.test(file))content.push({type:'localImage',path:file});else content.push({type:'text',text:`Attached file (read it with marginalia_read_file): ${file}`,text_elements:[]});}
    await request('turn/start',{threadId:id,input:content,summary:'auto',...(input.effort?{effort:input.effort}:{})});
    await done;
    usage.after=await rateSnapshot();
    return usage;
  } finally {
    stopPending(Error('Codex turn finished.'));
    if(process.platform!=='win32'&&child.pid){try{process.kill(-child.pid,'SIGTERM');}catch{/* Cleanup must preserve the turn's result or original failure. */}}
    await killGracefully(child);
    if(process.platform!=='win32'&&child.pid){try{process.kill(-child.pid,'SIGKILL');}catch{/* The child may already have exited. */}}
    input.onChild(null);
  }
}

