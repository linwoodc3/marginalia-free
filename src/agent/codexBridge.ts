import { activeToolHost, hostClaudeServers } from './toolHost';
import { analysisNodeExecutable } from './analysisRuntimeDescriptor';
import { createServer, type ServerResponse } from 'http';
import { randomBytes } from 'crypto';
import { writeFile } from 'fs/promises';
import path from 'path';
import { openConnectorSession, listAll, NeedsBrowserSignInError, type McpSession } from '../services/connectorTools';
import { prepareClaudeParity, permissionDecision, claudeToolName } from './claudeParity';
import { createClaudeGuard } from './claudeGuard';
import { SUBSCRIPTION_HOST_TOOLS, subscriptionHostTools } from './subscriptionHostTools';
import { claudeDelegation } from './claudeDelegation';
import { agentRuntimeName } from './team';
import { connectedReadAllowed } from './connectorPermission';
import type { AgentSessionConfig, AgentEventListener, AgentRuntime, PermissionProfile, PermissionReply } from './types';

type Tool = { name: string; annotations?: { readOnlyHint?: boolean }; [key: string]: unknown };
/** Discovery and execution use the exact same effective policy table. */
export function codexToolAllowed(server: string, tool: Tool, rules: Record<string, unknown>): boolean {
  const name = server === 'marginalia_host' ? claudeToolName(tool.name) : `${server}_${tool.name}`;
  // Pattern-based policies need actual arguments; enforce those at invocation, not catalog time.
  const rule = rules[name] ?? rules['*'];
  return typeof rule === 'object' || permissionDecision(rules, name) !== 'deny';
}

/** Private stdio transport. Only tool metadata/results cross into the CLI, never connector credentials. */
function proxySource(endpoint: string): string {
  return `const http=require('http');let buffer='';function send(id,result,error){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error:{code:-32603,message:error}}:{result})})+'\\n')}
async function handle(m){if(m.id===undefined)return;if(m.method==='initialize')return send(m.id,{protocolVersion:m.params?.protocolVersion||'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'marginalia-codex-bridge',version:'1.0'}});if(m.method==='ping')return send(m.id,{});if(!['tools/list','tools/call'].includes(m.method))return send(m.id,undefined,'Unsupported method');const r=http.request(${JSON.stringify(endpoint)},{method:'POST'},s=>{let body='';s.on('data',c=>{body+=c;if(body.length>20000000)r.destroy(Error('Response too large'))});s.on('end',()=>{try{const reply=JSON.parse(body);send(m.id,reply.result,reply.error)}catch{send(m.id,undefined,'Invalid bridge response')}})});r.on('error',()=>send(m.id,undefined,'Marginalia tool bridge unavailable'));r.end(JSON.stringify({server:process.argv[2],method:m.method,params:m.params||{}}))}
const input=globalThis.__marginaliaStdin||process.stdin;input.setEncoding('utf8');input.on('data',c=>{buffer+=c;if(buffer.length>2000000)process.exit(1);for(;;){const n=buffer.indexOf('\\n');if(n<0)break;const line=buffer.slice(0,n);buffer=buffer.slice(n+1);try{handle(JSON.parse(line))}catch{}}});`;
}
export async function createCodexBridge(config: AgentSessionConfig, profile: PermissionProfile, emit: AgentEventListener, conversationApprovals: Map<string, Set<string>>, runtimeFor: (provider: import('../types').ProviderConfig) => AgentRuntime | undefined, environment: NodeJS.ProcessEnv, options: { modelLabel?: string; allowDelegation?: boolean; helperRuntime?: 'codex' | 'gemini'; observeTool?: (name: string) => void } = {}) {

  // process.execPath is Obsidian's Electron binary in the desktop app.
  // Without Node, Marginalia's servers and this bridge's proxy run in Obsidian's tool host (toolHost.ts).
  const node = analysisNodeExecutable(config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : config.vaultPath);
  const toolHost = activeToolHost();
  if (!node && !toolHost?.ready) throw new Error('Marginalia’s tool connections could not start: Node.js was not found and Obsidian’s built-in tool host is not running. Reload Marginalia, or install Node.js.');
  const parity = prepareClaudeParity(config, profile);
  // Before hosting: a hosted server receives its environment when it is registered.
  if (parity.servers.marginalia) parity.servers.marginalia.env = { ...parity.servers.marginalia.env, MARGINALIA_MODEL: `${options.modelLabel ?? 'codex'}/${config.model}` };
  hostClaudeServers(parity.servers, toolHost);
  const rules = parity.rules;
  const host = subscriptionHostTools(config, environment);
  let guard: Awaited<ReturnType<typeof createClaudeGuard>> | undefined;
  let calls = 0;
  const clients = new Map<string, McpSession>();
  const catalogs = new Map<string, Tool[]>();
  const connectorReadTools = new Set<string>();
  /** Connectors that could not start, with a plain reason: the conversation goes on without them. */
  const unavailableConnectors: { name: string; reason: string }[] = [];
  const responses = new Set<ServerResponse>();
  const helperRuntime = options.helperRuntime ?? 'codex';
  const helper = {id:`${helperRuntime}-helper`,name:'General-purpose helper',purpose:'custom' as const,instructions:'Complete the bounded assignment with inherited protections. Do not delegate further. Return sources, changes, failures and access needed honestly.',providerId:config.provider.id,provider:{...config.provider,runtime:helperRuntime},model:config.model,tools:['read','edit','bash','webfetch'],steps:20};
  const team = {...(config.agentTeam || {decision:'automatic' as const}), agents:[...(config.agentTeam?.agents || []),helper]};
  const delegate = options.allowDelegation !== false && permissionDecision(rules,'task') !== 'deny' ? claudeDelegation({ ...config, permissionProfile:profile,agentTeam:team }, rules, emit, runtimeFor, helper.id) : undefined;
  let closed = false;
  const token = randomBytes(32).toString('hex');
  /** One tools/list or tools/call through every guard; the Codex proxy and Marginalia's built-in engine both use it. */
  const invoke=async(input:{server:string;method:string;params?:{name?:unknown;arguments?:unknown}}):Promise<unknown>=>{
    const name=input.server;
        if(typeof name!=='string'||!catalogs.has(name))throw Error('Unknown tool server.');
        if(input.method==='tools/list')return {tools:catalogs.get(name)};
        if(input.method!=='tools/call')throw Error('Unsupported method.');
        const tool=catalogs.get(name)!.find(t=>t.name===input.params?.name);
        if(!tool)throw Error('This tool is unavailable under the current access policy.');
        const given=input.params?.arguments;let args: Record<string, unknown>={...(given && typeof given==='object' && !Array.isArray(given) ? given as Record<string, unknown> : {})};
        if(config.stepLimit !== undefined && ++calls > config.stepLimit)throw Error('The specialist step limit was reached. Return unfinished work and access needed.');
        const toolId=randomBytes(12).toString('hex');
        const toolName=name==='marginalia_host'?tool.name:`mcp__${name}__${tool.name}`;
        const decision=await guard!.check({hook_event_name:'PreToolUse',tool_name:toolName,tool_use_id:toolId,tool_input:args,session_id:config.marginaliaSessionId}) as {hookSpecificOutput?:{permissionDecision?:string;permissionDecisionReason?:string;updatedInput?:Record<string, unknown>}};
        if(decision.hookSpecificOutput?.permissionDecision!=='allow')throw Error(decision.hookSpecificOutput?.permissionDecisionReason || 'This action was not approved.');
        args=decision.hookSpecificOutput.updatedInput ?? args;
        if(closed)throw Error('The conversation was stopped.');
        let result: unknown;
        if(name==='marginalia_team') {
          if(!delegate)throw Error('No specialist team is configured.');
          if(closed)throw Error('The conversation was stopped.');
          result={content:[{type:'text',text:await delegate.invoke(args)}]};
        } else if(name==='marginalia_host') {
          result=await host.invoke(tool.name,args);
          await guard!.check({hook_event_name:'PostToolUse',tool_name:tool.name,tool_use_id:toolId,tool_input:args});
        } else {
          if(!codexToolAllowed(name,tool,rules))throw Error('This tool is not allowed.');
          if(closed)throw Error('The conversation was stopped.');
          if(name==='marginalia')args.__marginalia_session=`codex:${config.marginaliaSessionId}:coordinator`;
          result=await clients.get(name)!.request('tools/call',{name:tool.name,arguments:args}, Number(parity.servers[name]?.timeout)||3660000);
          if(name==='marginalia' && tool.name==='check_capabilities' && !(result as {isError?:boolean})?.isError)host.resetFailures();
        }
        options.observeTool?.(claudeToolName(toolName));
        return result;
  };
  const server = createServer((req,res) => {
    if(closed || req.method!=='POST'||req.url!==`/${token}`||req.headers.origin){res.writeHead(403).end();return;}
    responses.add(res);res.once('close',()=>responses.delete(res));let raw='';
    req.on('data',chunk=>{raw+=chunk;if(raw.length>2000000)req.destroy();});
    req.on('end',()=>{void (async()=>{
      try {
        const result=await invoke(JSON.parse(raw) as Parameters<typeof invoke>[0]);
        if(!res.destroyed)res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({result}));
      }catch(error){if(!res.destroyed)res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({result:{isError:true,content:[{type:'text',text:(error as Error).message}]}}));}
    })();});
  });
  server.requestTimeout=30000;server.headersTimeout=30000;
  const close=async()=>{
    if(closed)return;closed=true;
    for(const response of responses)response.destroy();
    server.closeAllConnections();
    const results = await Promise.allSettled([guard ? guard.close() : delegate?.close(),host.close(),...Array.from(clients.values(),client=>client.close())]);
    if(server.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));
    parity.close();
    const failure = results.find(result=>result.status==='rejected');
    if(failure?.status==='rejected')throw failure.reason;
  };
  try {
    guard=await createClaudeGuard(config,profile,emit,{rules,delegate,conversationApprovals,richReader:true,connectorReadTools});
    catalogs.set('marginalia_host',SUBSCRIPTION_HOST_TOOLS.filter(tool=>codexToolAllowed('marginalia_host',tool,rules)));
    // Connector failures are visible, never silently presented as an empty successful search.
    for(const [name,source] of Object.entries(parity.servers)) {
      const serverConfig=source;
      const translated=serverConfig.type==='stdio'?{type:'local',command:[serverConfig.command,...serverConfig.args],environment:serverConfig.env}:{type:'remote',url:serverConfig.url,headers:serverConfig.headers};
      let client: McpSession | undefined;
      let tools: Tool[];
      try {
        client=await openConnectorSession(translated,30000);
        tools=await listAll<Tool>(client,'tools/list','tools');
      } catch (error) {
        await client?.close().catch(() => undefined);
        // Marginalia's own tools are required. Any other connector that cannot start (a browser
        // sign-in held by another engine, a missing key setting, a refused key, an unreachable
        // service) is left out, so one broken connector never stops every Codex conversation.
        if (name === 'marginalia') throw error;
        unavailableConnectors.push({ name, reason: error instanceof NeedsBrowserSignInError
          ? 'its browser sign-in belongs to another agent engine'
          : (error as Error)?.message || 'it did not say why' });
        continue;
      }
      clients.set(name,client);
      if (name !== 'marginalia') for (const tool of tools) if (connectedReadAllowed(tool.name, tool.annotations)) connectorReadTools.add(`mcp__${name}__${tool.name}`);
      catalogs.set(name,tools.filter(tool=>codexToolAllowed(name,tool,rules)).map(tool=>{
        if(name!=='marginalia')return tool;
        const schema=(tool.inputSchema ?? {}) as Record<string, unknown> & {properties?:Record<string, unknown>;required?:unknown};
        const properties={...schema.properties};delete properties.__marginalia_session;
        return {...tool,inputSchema:{...schema,properties,required:(Array.isArray(schema.required)?schema.required as unknown[]:[]).filter((key)=>key!=='__marginalia_session')}};
      }));
    }

    if(delegate)catalogs.set('marginalia_team',[{name:'task',description:`Delegate to a configured specialist or general-purpose helper (marginalia-agent-${helperRuntime}-helper). The host enforces inherited permissions, records configured assignments in the coordination forum and preserves model identity. Helpers cannot delegate again.`,inputSchema:{type:'object',required:['subagent_type','prompt'],properties:{subagent_type:{type:'string',enum:team.agents.map(agentRuntimeName)},prompt:{type:'string'},description:{type:'string'}},additionalProperties:false}}]);
    await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const address=server.address();if(!address||typeof address==='string')throw Error('No Codex tool bridge address.');
    const script=path.join(parity.dir,'codex-tools.cjs');await writeFile(script,proxySource(`http://127.0.0.1:${address.port}/${token}`),{mode:0o600});
    const common={required:true,startup_timeout_sec:30,tool_timeout_sec:3660,default_tools_approval_mode:'approve'};
    const configs=Object.fromEntries([...catalogs].filter(([,tools])=>tools.length).map(([name])=>{
      // Codex's own streamable HTTP client reaches the hosted proxy; otherwise Codex starts it with Node.
      const hosted=toolHost?.register({command:node??'node',args:[script,name]});
      return [name,hosted?{url:hosted.url,http_headers:hosted.headers,...common}:{command:node??'node',args:[script,name],env:{ELECTRON_RUN_AS_NODE:'1'},...common}];
    }));
    const connectorNotice = unavailableConnectors.length
      ? `\nThese connectors could not start with Codex, so their tools are unavailable in this conversation: ${unavailableConnectors.map(item => `${item.name} (${item.reason})`).join('; ')}. Tell the person which connectors are unavailable and why. To use them, they can fix or reconnect them in Marginalia Settings → Connectors, then start a new conversation.`
      : '';
    return {instructions:parity.instructions + connectorNotice,configs,invoke,catalogs:()=>catalogs,webSearch:permissionDecision(rules,'websearch')!=='deny',close,respond:(id:string,reply:PermissionReply)=>guard?.respond(id,reply)};
  }catch(error){await close();throw error;}
}

/** TOML inline tables, never JSON masquerading as TOML. All secrets stay in host memory. */
export function inlineToml(value: unknown): string {
  if(typeof value==='string')return JSON.stringify(value);
  if(typeof value==='number'||typeof value==='boolean')return String(value);
  if(Array.isArray(value))return `[${value.map(inlineToml).join(',')}]`;
  if(value&&typeof value==='object')return `{${Object.entries(value).map(([key,item])=>`${JSON.stringify(key)}=${inlineToml(item)}`).join(',')}}`;
  throw Error('Unsupported Codex configuration value.');
}
