import { toText } from '../services/toText';
import path from 'path';
import { FORUM_FILE, TopicClosedError, forumConversationKey, forumPost, forumRead, forumUpdate, type Provenance } from './workForum';
import { agentRuntimeName, type AgentTeam } from './team';
import type { AgentEvent } from './types';
import { redactSecrets } from '../services/errorLog';

/** A short plain title from free text: its first line, ended at a word boundary when it must be shortened. */
function headline(text: string, max = 80): string {
    const first = text.split(/\r?\n/).map(l => l.trim()).find(Boolean)?.replace(/\s+/g, ' ') ?? '';
    if (first.length <= max) return first || '(no text)';
    const cut = first.slice(0, max - 1);
    const space = cut.lastIndexOf(' ');
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The forum caps titles at 120 characters; a host-built title is shortened to fit rather than rejected. */
function title(text: string): string {
    return headline(text, 120);
}

function bounded(text: string): string {
    text = redactSecrets(text);
    return text.length <= 19000 ? text : `${text.slice(0, 19000)}\n[Truncated in the forum; consult the conversation or exchange record for the complete output.]`;
}

function isClosed(error: unknown): boolean {
    return error instanceof TopicClosedError || (error as Error | undefined)?.name === 'TopicClosedError';
}

/** The conversation's own topic. The whole key is used: ids are `agent-<ms>`, so any prefix is shared by every conversation. */
export function teamTopicTitle(conversation: string): string {
    return `Agent team work · conversation ${conversation}`;
}

/**
 * Host-written coordination records; no Python and no extra agent file permissions.
 * When the vault owner closes the conversation's topic, recording stops and the
 * conversation keeps working; a closed record never fails a turn.
 */
export class AgentTeamForum {
    // Never rejects: each write records its failure here and the chain continues.
    private pending: Promise<void> = Promise.resolve();
    private failure: Error | undefined;
    private assignments = new Map<string, { post: string; agent: string; label: string; model: string; what: string; judge: boolean; finished: boolean }>();
    private constructor(private file: string, readonly topic: string, private team: AgentTeam, private conversation: string, private closed = false) { }

    /** Whether the owner closed this conversation's topic, so nothing more is recorded. */
    get recording(): boolean { return !this.closed; }

    /** Runs one write; a closed topic turns recording off instead of failing. */
    private async write<T>(fn: () => Promise<T>): Promise<T | undefined> {
        if (this.closed) return undefined;
        try { return await fn(); } catch (error) {
            if (!isClosed(error)) throw error;
            this.closed = true;
            return undefined;
        }
    }

    /** Host-written posts: the host is the origin; the model is the agent whose work is recorded, when there is one. */
    private as(model = ''): Provenance {
        return { origin: 'marginalia-host', model, conversation: this.conversation };
    }

    static async open(vault: string, session: string, team: AgentTeam): Promise<AgentTeamForum> {
        const file = path.join(vault, FORUM_FILE);
        const conversation = forumConversationKey(session);
        // Conversations from before readable names keep their topic, so resuming one does not split its record.
        const legacy = `Agent team / ${session}`;
        const hasLegacy = Boolean((await forumRead(file, { topic: legacy, limit: 1 })).topic);
        const topic = hasLegacy ? legacy : teamTopicTitle(conversation);
        const existing = (await forumRead(file, { topic, limit: 1 })).topic as { id?: unknown; status?: unknown } | undefined;
        if (existing?.status === 'closed') return new AgentTeamForum(file, String(existing.id), team, conversation, true);
        let record;
        try {
            record = await forumPost(file, {
            topic,
            purpose: 'Assignments, work products, challenges and independent assessments for this conversation.',
            kind: 'note', author: 'coordinator', title: title(`Team session started: ${team.agents.length} specialist${team.agents.length === 1 ? '' : 's'} available`),
            origin: 'marginalia-host', conversation,
            body: `Team session started. Configured specialists (availability does not mean they ran):\n${team.agents.map(a => `${agentRuntimeName(a)}: ${a.name}; ${a.providerId}/${a.model}; ${a.purpose ?? 'research'}`).join('\n')}\nThe host records assignments and returned results. Model outputs remain unverified unless the forum’s source-check criteria are met.`,
            });
        } catch (error) {
            // A closed parent topic, or a close between the read and the write.
            if (isClosed(error)) return new AgentTeamForum(file, topic, team, conversation, true);
            throw error;
        }
        return new AgentTeamForum(file, record.post.topic, team, conversation);
    }
    guidance(): string {
        if (this.closed) return `\nCoordination forum: ${FORUM_FILE}, topic ${this.topic}. The vault owner closed this topic, so nothing new is recorded there. You may read it with marginalia_forum_read to recover prior work; do not post to it or reopen it. Delegate and work as usual; return results in the conversation.\n`;
        return `\nCoordination forum: ${FORUM_FILE}, topic ${this.topic}. Use marginalia_forum_read on this topic to recover prior work. Load the agent-forum skill before posting: every post needs a plain title saying what it is for in a few words (under 80 characters; longer titles are shortened), and authors are short, stable role names. The host records delegated assignments and returned results here, including in Read Only mode; this is an application coordination log, not permission to edit other vault files. Keep specialist work linked to this topic and pass this topic ID in delegated prompts. Ask specialists to read relevant forum posts and return source/file references. Do not treat a forum post as proof: keep uncertainty, open challenges and source-check status visible. Only use the forum's decision kind to record a person's actual decision. The forum and delegation use JavaScript/SQLite and do not require Python.\n`;
    }
    async beginTurn(prompt: string): Promise<void> {
        await this.pending;
        await this.write(() => forumPost(this.file, { topic: this.topic, kind: 'note', author: 'coordinator', title: title(`Request: ${headline(prompt)}`), body: bounded(`Requested work:\n${prompt}`), ...this.as() }));
    }
    capture(event: AgentEvent): void {
        if (this.closed || !['toolStarted', 'toolInput', 'toolCompleted', 'toolFailed'].includes(event.type) || !('toolName' in event) || event.toolName !== 'task') return;
        this.pending = this.pending.then(async () => {
            if (event.type === 'toolStarted' || event.type === 'toolInput') {
                if (this.assignments.has(event.toolCallId)) return;
                const args = event.args as Record<string, unknown> | undefined;
                const agent = this.team.agents.find(a => agentRuntimeName(a) === args?.subagent_type);
                if (!agent) return;
                const author = agentRuntimeName(agent);
                const model = `${agent.providerId}/${agent.model}`;
                const what = headline(toText(args?.description ?? '') || toText(args?.prompt ?? ''), 70);
                // Titles name the specialist the way the person configured it; the stable role id stays the author.
                const label = headline(agent.name || author, 30);
                const task = await this.write(() => forumPost(this.file, { topic: this.topic, kind: 'task', author: 'coordinator', title: title(`Task for ${label}: ${what}`), ...this.as(), body: bounded(`Assigned to ${author} (${agent.providerId}/${agent.model}).\n${toText(args?.description ?? '')}\n${toText(args?.prompt ?? '')}`) }));
                if (!task) return;
                await this.write(() => forumUpdate(this.file, { item: task.post.id, action: 'claim', author, ...this.as(model) }));
                this.assignments.set(event.toolCallId, { post: task.post.id, agent: author, label, model, what, judge: agent.purpose === 'judge', finished: false });
            } else if (event.type === 'toolCompleted' || event.type === 'toolFailed') {
                const assignment = this.assignments.get(event.toolCallId);
                if (!assignment || assignment.finished) return;
                const failed = event.type === 'toolFailed';
                await this.write(() => forumPost(this.file, {
                    topic: this.topic, kind: failed ? 'handoff' : assignment.judge ? 'review' : 'result', author: assignment.agent, ...this.as(assignment.model),
                    title: title(`${failed ? 'Failed' : assignment.judge ? 'Assessment' : 'Result'} from ${assignment.label}: ${assignment.what}`),
                    body: bounded(failed ? `Assignment failed: ${event.errorText}` : event.resultText.trim() || 'The delegated tool completed without returning text. No substantive work product was captured.'),
                    refs: [assignment.post], replyTo: assignment.post,
                }));
                await this.write(() => forumUpdate(this.file, { item: assignment.post, action: failed ? 'block' : 'done', author: assignment.agent, ...this.as(assignment.model), note: failed ? 'Delegated task failed; output retained.' : 'Returned output recorded; completion does not establish source verification or human approval.' }));
                assignment.finished = true;
            }
        }).catch((error: Error) => { this.failure ??= error; });
    }
    /** Reports this turn's first forum failure once, then clears it, so one bad record cannot fail every later turn. */
    async finish(): Promise<void> {
        this.pending = this.pending.then(async () => {
            for (const assignment of this.assignments.values()) if (!assignment.finished) {
                await this.write(() => forumUpdate(this.file, { item: assignment.post, action: 'block', author: assignment.agent, ...this.as(assignment.model), note: 'The turn ended without a captured delegated result; inspect the conversation before resuming.' }));
                assignment.finished = true;
            }
        }).catch((error: Error) => { this.failure ??= error; });
        await this.pending;
        const failure = this.failure;
        this.failure = undefined;
        if (failure) throw failure;
    }
}
