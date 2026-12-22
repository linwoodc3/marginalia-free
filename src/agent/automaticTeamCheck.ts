import { createHash, randomUUID } from 'crypto';
import type { AgentRuntime, AgentSessionConfig } from './types';

const checks = new Map<string, Promise<void>>();

/** One representative reviewer reply per configuration per plugin lifetime, shared by concurrent starts. */
export async function checkAutomaticTeam(config: AgentSessionConfig, makeRuntime: () => AgentRuntime, timeoutMs = 20000): Promise<void> {
    const team = config.agentTeam;
    if (!team?.automaticMix || !team.agents.length) return;
    const key = createHash('sha256').update(JSON.stringify({
        vault: config.vaultPath, runtime: config.openCodePathOverride, preference: team.mixPreference,
        coordinator: [config.provider.id, config.model],
        agents: team.agents.map(a => [a.providerId, a.model, a.provider, a.tools, a.steps]),
    })).digest('hex');
    const existing = checks.get(key);
    if (existing) return existing;
    const check = probe(config, makeRuntime, timeoutMs);
    // Cache failures as well: never loop through more models or silently retry a paid test.
    checks.set(key, check);
    if (checks.size > 64) checks.delete(checks.keys().next().value!);
    return check;
}

async function probe(config: AgentSessionConfig, makeRuntime: () => AgentRuntime, timeoutMs: number): Promise<void> {
    const agent = config.agentTeam!.agents[0];
    const runtime = makeRuntime();
    const id = `auto-team-check-${randomUUID()}`;
    let text = '', failure = '', settled = false;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const run = async () => {
            await runtime.start({
                ...config, marginaliaSessionId: id, resumeRuntimeSessionId: undefined,
                provider: agent.provider, model: agent.model, agentTeam: undefined,
                permissionProfile: 'readOnly', externalMcpServers: {}, openCodePlugins: [],
                skillPaths: [], skillAccess: { allowedSkillNames: [], blockedSkillDirs: [] }, guides: [],
                toolPermissions: { '*': 'deny', task: 'deny' }, stepLimit: 1, executionMode: 'perTurn',
                systemPromptAppend: 'This is a connection check. Reply exactly MARGINALIA_READY. Do not use tools, read files, delegate or perform other work.',
            }, event => {
                if (event.type === 'textDelta') text += event.delta;
                if (event.type === 'runtimeError') failure = event.message;
                if (event.type === 'sessionEnded') settled = event.reason === 'settled';
                if (event.type === 'permissionRequested') void runtime.respondPermission?.(id, event.requestId, 'reject').catch(() => {});
            });
            if (stopped) {
                try { await runtime.cancel(id); } finally { await runtime.dispose(id); }
                throw new Error('The reviewer test was stopped.');
            }
            await runtime.send(id, 'Reply exactly MARGINALIA_READY.');
            if (failure || !settled || text.trim() !== 'MARGINALIA_READY') throw new Error(failure || 'The reviewer did not return the expected test reply.');
        };
        await Promise.race([run(), new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('The reviewer test timed out.')), timeoutMs);
        })]);
    } catch (error) {
        throw new Error(`Automatic model mix check failed for ${agent.providerId}/${agent.model}: ${(error as Error).message} Change the model settings or restart Marginalia to retry. You can also use manual assignments or turn the team off.`);
    } finally {
        stopped = true;
        if (timer) clearTimeout(timer);
        try { await runtime.cancel(id); } finally { await runtime.dispose(id); }
    }
}
