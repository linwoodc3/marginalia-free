import { researchProviders } from '../agent/workProviders';
import { taskRuntime } from '../agent/taskRuntime';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { analysisNodeExecutable } from '../agent/analysisRuntimeDescriptor';
import { ForumGateway } from './gateway';
import type { Forum } from './forum';
import type { ResearchExecutor, ExecutionRequest, ExecutionResult } from './engine';
import type { MarginaliaSettings } from '../types';
import { discoverAgentCapabilitiesForSettings } from '../services/connectors';
import { selectResearchServers, RESEARCH_AGENT_PROMPT } from './team';
export function liveExecutor(forum: Forum, gateway: ForumGateway, settings: MarginaliaSettings, pluginDir: string, analysisMcpServerPath?: string, privateSourceRoot?: string): ResearchExecutor {
    return async (r: ExecutionRequest): Promise<ExecutionResult> => {
        const provider = researchProviders(settings).find(p => p.id === r.family.providerId);
        if (!provider || (!provider.runtime && !provider.models.includes(r.family.model)))
            throw new Error(`Configured provider/model unavailable for ${r.family.family}. Change provider configuration before resuming.`);
        const researchTools = r.thread.limits.researchTools ?? [];
        const capabilities = researchTools.length ? await discoverAgentCapabilitiesForSettings(settings) : undefined;
        const researchServers = selectResearchServers(researchTools, capabilities?.mcpServers ?? {});
        const root = path.join(pluginDir, 'research-workspaces');
        mkdirSync(root, { recursive: true });
        const workspace = mkdtempSync(path.join(root, 'task-'));
        const sessionId = randomUUID();
        // Safe neutral file names: selected AGENTS.md and malicious path names cannot become runtime instructions.
        for (const source of forum.visible(r.access).filter(i => i.kind === 'source'))
            writeFileSync(path.join(workspace, `source-${source.id}.txt`), String(source.data.content), { mode: 0o600 });
        const token = gateway.grant(r.access);
        let output = '';
        const activity: unknown[] = [];
        const runtime = taskRuntime(provider, settings);
        let settled = false;
        let resolve!: () => void;
        let reject!: (err: Error) => void;
        const done = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
        void done.catch(() => { });
        const abort = () => { if (settled)
            return; settled = true; gateway.revoke(token); void runtime.cancel(sessionId).catch(() => { }); reject(new Error('Research invocation interrupted or timed out.')); };
        r.signal.addEventListener('abort', abort, { once: true });
        try {
            if (r.signal.aborted)
                throw new Error('Research invocation cancelled before start.');
            await runtime.start({ marginaliaSessionId: sessionId, provider, model: r.family.model, vaultPath: workspace, sessionDir: path.join(workspace, 'sessions'), permissionProfile: r.thread.limits.python ? 'vault' : 'readOnly', vaultOnlyTempFiles: true, analysisMcpServerPath, researchPolicy: { tools: researchTools, python: r.thread.limits.python, privateRoots: [pluginDir, ...(privateSourceRoot ? [privateSourceRoot] : [])] }, externalMcpServers: { ...researchServers, research: { type: 'local', enabled: true, command: [analysisNodeExecutable(pluginDir) ?? 'node', path.join(pluginDir, 'marginalia-research-mcp.cjs')], environment: { MARGINALIA_RESEARCH_ENDPOINT: gateway.url, MARGINALIA_RESEARCH_TOKEN: token }, timeout: 20000 } }, skillAccess: { allowedSkillNames: [], blockedSkillDirs: [] }, systemPromptAppend: `${RESEARCH_AGENT_PROMPT}\nThis is an isolated forum task. The task-bound forum tools govern scope and visibility. Only the explicitly permitted research connector tools may access external sources. No delegation, unrelated files, shell or direct network tools are authorized. Save retrieved passages with register_external_source before citing them with post_evidence. Include exact Boolean queries, connector tool names and source locators in the search log.` }, event => {
                if (settled)
                    return;
                if (event.type === 'permissionRequested') void runtime.respondPermission?.(sessionId, event.requestId, 'reject').catch(() => {});
                if (event.type === 'textDelta') {
                    output += event.delta;
                    if (output.length > r.thread.limits.outputChars)
                        abort();
                }
                if (event.type === 'runtimeError') {
                    settled = true;
                    reject(new Error(event.message));
                }
                if (event.type === 'sessionEnded') {
                    settled = true;
                    if (event.reason === 'error')
                        reject(new Error('Model runtime failed.'));
                    else
                        resolve();
                }
                if (['toolStarted', 'toolInput', 'toolCompleted', 'toolFailed', 'providerRetrying'].includes(event.type)) {
                    if (JSON.stringify(activity).length < 2000000)
                        activity.push(event);
                    r.onActivity(event.type === 'providerRetrying' ? `Provider retrying: ${event.message}` : 'toolName' in event ? `${event.toolName}: ${event.type === 'toolFailed' ? 'failed' : 'toolCompleted' === event.type ? 'finished' : 'working'}` : 'Working');
                }
            });
            if (r.signal.aborted)
                throw new Error('Research invocation cancelled before sending.');
            // Observe send rejection and runtime completion concurrently; cancellation does not emit sessionEnded.
            const sending = runtime.send(sessionId, `${r.prompt}\nPython source inputs, if authorized, use source-<source ID>.txt in this workspace. No source files may be modified.`).catch(err => reject(err instanceof Error ? err : new Error(String(err))));
            await done;
            await sending;
            return { output, provenance: { adapter: runtime.id, model: r.family.model, providerId: r.family.providerId, researchTools, events: activity } };
        }
        catch (err) {
            const failure = err instanceof Error ? err : new Error(String(err));
            Object.assign(failure, { researchOutput: output, researchProvenance: { adapter: runtime.id, model: r.family.model, providerId: r.family.providerId, events: activity } });
            throw failure;
        }
        finally {
            r.signal.removeEventListener('abort', abort);
            gateway.revoke(token);
            await runtime.dispose(sessionId);
            rmSync(workspace, { recursive: true, force: true });
        }
    };
}
