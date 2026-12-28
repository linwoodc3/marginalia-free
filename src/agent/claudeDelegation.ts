import { randomUUID } from 'crypto';
import path from 'path';
import { OpenCodeRuntime } from './openCodeRuntime';
import { agentRuntimeName, agentPrompt, agentToolPermissions, selectAgentServers } from './team';
import { recordConversationGrant, recordShortConversationGrant } from './readGrants';
import type { AgentRuntime, AgentSessionConfig, AgentEventListener, PermissionReply } from './types';

/** Configured specialists retain their configured provider/model and inherit the coordinator's limits. */
export function claudeDelegation(config: AgentSessionConfig, rules: Record<string, unknown>, emit: AgentEventListener, createRuntime?: (provider: import('../types').ProviderConfig) => AgentRuntime | undefined, generalHelperId?: string) {
  const running = new Map<string, AgentRuntime>();
  const approvals = new Map<string, { runtime: AgentRuntime; session: string; permission?: string; patterns?: string[] }>();
  // A stop must also release specialists waiting for their turn to end: cancel() never emits sessionEnded.
  const waiting = new Set<() => void>();
  let closed = false;
  return {
    async invoke(input: Record<string, unknown>): Promise<string> {
      if (closed) throw new Error('The conversation was stopped.');
      const agent = config.agentTeam?.agents.find(agent => agentRuntimeName(agent) === input.subagent_type);
      if (!agent) throw new Error('Choose one of the configured specialist names.');
      if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 100000) throw new Error('Give the specialist a bounded prompt.');
      const session = `${config.marginaliaSessionId}-specialist-${randomUUID()}`;
      const runtime = createRuntime?.(agent.provider) || new OpenCodeRuntime(() => config.openCodePathOverride || '');
      running.set(session, runtime);
      let text = '', failure = '', ended = false;
      let finished!: () => void;
      const turnEnded = new Promise<void>(resolve => { finished = resolve; });
      const ordinary = agent.id === generalHelperId;
      const inherited = ordinary ? {...rules} : agentToolPermissions(agent, rules);
      inherited.task = 'deny';
      const forward = (event: Parameters<AgentEventListener>[0]) => {
        if (event.type === 'textDelta') text += event.delta;
        if (event.type === 'runtimeError') failure = event.message;
        if (event.type === 'sessionEnded') { ended = true; if (event.reason !== 'settled' && !failure) failure = `Specialist ended: ${event.reason}`; finished(); }
        if (event.type === 'permissionRequested') {
          approvals.set(event.requestId, { runtime, session, permission: event.permission, patterns: event.patterns });
          emit({ ...event, subagent: agent.name });
        }
        if (['toolStarted', 'toolInput', 'toolCompleted', 'toolFailed', 'toolProgress'].includes(event.type) && 'toolCallId' in event) emit({ ...event, toolCallId: `${session}:${event.toolCallId}` });
      };
      try {
        await runtime.start({ ...config, marginaliaSessionId: session, resumeRuntimeSessionId: undefined, provider: agent.provider, model: agent.model,
          externalMcpServers: ordinary ? config.externalMcpServers : selectAgentServers(agent.tools, config.externalMcpServers || {}), agentTeam: undefined,
          toolPermissions: inherited, stepLimit: agent.steps, executionMode: 'perTurn',
          systemPromptAppend: `${config.systemPromptAppend || ''}\n\n${agentPrompt(agent, config.operatingMode)}\nDo not delegate further. Use only your selected tools. Stop after ${agent.steps} steps; report unfinished work and access needed.`,
        }, forward);
        if (closed) throw new Error('The conversation was stopped.');
        await runtime.send(session, input.prompt);
        // Server-backed turns return from send() once the prompt is accepted; the work ends with sessionEnded.
        if (!ended && !closed) {
          waiting.add(finished);
          await turnEnded;
        }
        if (closed && !ended) throw new Error('The conversation was stopped.');
        if (failure) throw new Error(failure);
        if (!ended) throw new Error('The specialist did not report completion.');
        return `${agent.name} (${agent.providerId}/${agent.model})\n${text}`;
      } finally {
        waiting.delete(finished);
        for (const [id, approval] of approvals) if (approval.session === session) approvals.delete(id);
        await runtime.dispose(session); running.delete(session);
      }
    },
    async respond(id: string, reply: PermissionReply): Promise<boolean> {
      const approval = approvals.get(id);
      if (!approval) return false;
      approvals.delete(id);
      if (reply !== 'reject' && config.analysisMcpServerPath) { recordConversationGrant(path.dirname(config.analysisMcpServerPath), approval.session, approval.permission, approval.patterns); recordShortConversationGrant(path.dirname(config.analysisMcpServerPath), approval.session, approval.permission, approval.patterns); }
      await approval.runtime.respondPermission?.(approval.session, id, reply);
      return true;
    },
    async close() { closed = true; for (const release of waiting) release(); waiting.clear(); await Promise.all([...running].map(async ([id, runtime]) => { await runtime.cancel(id); await runtime.dispose(id); })); approvals.clear(); },
  };
}

/** Small stdio MCP transport; the host, not the model, chooses providers and restrictions. */
export function teamMcpSource(endpoint: string, names: string[]): string {
  return `const http=require('http');let buffer='';const tools=[{name:'task',description:'Delegate to a configured specialist. Provider, model, tools and access are fixed by Marginalia. Each specialist uses its configured runtime and model. API providers bill separately; Claude Code specialists use the CLI sign-in.',inputSchema:{type:'object',additionalProperties:false,required:['subagent_type','prompt'],properties:{subagent_type:{type:'string',enum:${JSON.stringify(names)}},prompt:{type:'string'},description:{type:'string'}}}}];
function reply(id,result){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\\n')}
async function call(m){if(m.id===undefined)return;if(m.method==='initialize')return reply(m.id,{protocolVersion:m.params?.protocolVersion||'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'marginalia-team',version:'1.0'}});if(m.method==='tools/list')return reply(m.id,{tools});if(m.method==='ping')return reply(m.id,{});if(m.method!=='tools/call')return reply(m.id,{});if(m.params?.name!=='task')return reply(m.id,{isError:true,content:[{type:'text',text:'Unknown tool'}]});const r=http.request(${JSON.stringify(endpoint)},{method:'POST'},s=>{let body='';s.on('data',c=>body+=c);s.on('end',()=>{try{reply(m.id,JSON.parse(body))}catch{reply(m.id,{isError:true,content:[{type:'text',text:'Invalid specialist response'}]})}})});r.on('error',()=>reply(m.id,{isError:true,content:[{type:'text',text:'Specialist host unavailable'}]}));r.end(JSON.stringify(m.params.arguments||{}))}
const input=globalThis.__marginaliaStdin||process.stdin;input.setEncoding('utf8');input.on('data',c=>{buffer+=c;for(;;){const n=buffer.indexOf('\\n');if(n<0)break;const line=buffer.slice(0,n);buffer=buffer.slice(n+1);try{call(JSON.parse(line))}catch{}}});`;
}
