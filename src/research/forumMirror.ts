import path from 'path';
import { FORUM_FILE, forumPost, forumRead } from '../agent/workForum';
import { redactSecrets } from '../services/errorLog';
import type { Forum, Item, Thread } from './forum';

/** Everything the research forum tells a mirror: a thread starting, a record posted, a status change. */
export type MirrorEvent =
    | { type: 'thread'; thread: Thread }
    | { type: 'item'; item: Item }
    | { type: 'status'; thread: string; item: string; status: string; reason: string };

function headline(text: string, max: number): string {
    const first = text.split(/\r?\n/).map(l => l.trim()).find(Boolean)?.replace(/\s+/g, ' ') ?? '';
    if (first.length <= max) return first || '(no text)';
    const cut = first.slice(0, max - 1), space = cut.lastIndexOf(' ');
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
function bounded(text: string): string {
    text = redactSecrets(text);
    return text.length <= 19000 ? text : `${text.slice(0, 19000)}\n[Truncated here; the research record keeps the full text.]`;
}

/** Every investigation is a sub-topic of this one, so the whole of the person's research can be opened at once. */
export const RESEARCH_PARENT_TOPIC = 'Marginalia research';

/** How each research record is filed in the agent forum, and what a reader is told it is. */
const FILING: Record<string, { kind: string; label: string; needsReply?: boolean }> = {
    source: { kind: 'note', label: 'Source read' },
    evidence: { kind: 'note', label: 'Evidence' },
    claim: { kind: 'finding', label: 'Claim' },
    hypothesis: { kind: 'hypothesis', label: 'Hypothesis' },
    challenge: { kind: 'challenge', label: 'Challenge', needsReply: true },
    response: { kind: 'response', label: 'Response', needsReply: true },
    judgment: { kind: 'judgment', label: 'Judgment', needsReply: true },
    discovery: { kind: 'note', label: 'Discovery' },
    branch: { kind: 'note', label: 'Follow-up branch' },
    report: { kind: 'result', label: 'Report' },
    annotation: { kind: 'note', label: 'Note from the person' },
    gap: { kind: 'note', label: 'Gap' },
};

/**
 * Copies an investigation into the vault's agent forum as it happens: one topic per investigation,
 * every claim, challenge, response, judgment and report a post by the model that wrote it, challenges
 * and responses as replies to what they dispute, so the whole debate can be read and searched there.
 * The research database stays the source of truth; a failed copy never stops the research.
 */
export class ResearchForumMirror {
    private chain: Promise<void> = Promise.resolve();
    private topics = new Map<string, string>();
    private posts = new Map<string, string>();
    private models = new Map<string, string>();
    private file: string;
    constructor(vaultPath: string, private forum: Forum) {
        this.file = path.join(vaultPath, FORUM_FILE);
        forum.onRecord = (event) => this.enqueue(event);
    }
    /** Resolves when every queued copy has been written (used by tests and shutdown). */
    async flush(): Promise<void> { await this.chain; }
    /** Copies an investigation already in the database, oldest record first; safe to run again (it adds a fresh copy only if none was started). */
    async backfill(threadId: string): Promise<number> {
        const thread = this.forum.thread(threadId);
        const existing = (await forumRead(this.file, { topic: this.topicTitle(thread), limit: 1 }).catch(() => ({ topic: undefined }))).topic;
        if (existing) return 0;
        const items = this.forum.items(threadId).slice().sort((a, b) => a.created.localeCompare(b.created));
        this.enqueue({ type: 'thread', thread });
        for (const item of items) this.enqueue({ type: 'item', item });
        await this.flush();
        return items.length;
    }
    private enqueue(event: MirrorEvent): void {
        this.chain = this.chain.then(() => this.write(event)).catch(() => undefined);
    }
    /** The forum topic holding this investigation. */
    topicTitle(thread: Thread): string { return `Research · ${headline(thread.question, 90)} · ${thread.id.slice(0, 8)}`; }
    private topicFor(thread: Thread): string {
        let topic = this.topics.get(thread.id);
        if (!topic) {
            topic = this.topicTitle(thread);
            this.topics.set(thread.id, topic);
            for (const f of thread.families) this.models.set(`${thread.id}:${f.family}`, `${f.providerId}/${f.model}`);
        }
        return topic;
    }
    private parentReady = false;
    private async ensureParent(): Promise<void> {
        if (this.parentReady) return;
        try {
            const found = (await forumRead(this.file, { topic: RESEARCH_PARENT_TOPIC, limit: 1 })).topic;
            if (!found) await forumPost(this.file, { topic: RESEARCH_PARENT_TOPIC, kind: 'note', author: 'coordinator', origin: 'marginalia-host', title: 'Research investigations are filed under this topic', purpose: 'Every Marginalia Agentic research investigation: the question, each model’s findings, challenges and responses.', body: 'Each investigation is a sub-topic named “Research · <question> · <id>”.' });
            this.parentReady = true;
        } catch { /* a missing parent only flattens the topic list */ }
    }
    private async post(topic: string, input: { kind: string; title: string; author: string; body: string; model?: string; replyTo?: string; refs?: string[]; purpose?: string }): Promise<string | undefined> {
        const base = { topic, author: input.author, origin: 'marginalia-host' as const, model: input.model ?? '', purpose: input.purpose, refs: input.refs ?? [], parent: this.parentReady ? RESEARCH_PARENT_TOPIC : undefined };
        try {
            return (await forumPost(this.file, { ...base, kind: input.kind, title: input.title.slice(0, 120), body: bounded(input.body), replyTo: input.replyTo })).post.id;
        } catch {
            // A rule of the forum (a reply target in a closed topic, a hypothesis's round limit) refused it: keep the record as a plain note.
            try { return (await forumPost(this.file, { ...base, kind: 'note', title: input.title.slice(0, 120), body: bounded(input.body) })).post.id; } catch { return undefined; }
        }
    }
    private async write(event: MirrorEvent): Promise<void> {
        if (event.type === 'thread') {
            const t = event.thread, topic = this.topicFor(t);
            await this.ensureParent();
            await this.post(topic, {
                kind: 'note', author: 'coordinator', title: `Investigation started: ${t.families.length} model${t.families.length === 1 ? '' : 's'}, up to ${t.limits.rounds} rounds`,
                purpose: `Marginalia research. ${t.question}`.slice(0, 2000),
                body: `Question:\n${t.question}\n\nProject: ${t.project}\nModels: ${t.families.map(f => `${f.family} (${f.providerId}/${f.model})`).join(', ')}\nLimits: ${JSON.stringify(t.limits)}\nResearch record: ${t.id}`,
            });
            return;
        }
        const thread = this.forum.thread(event.type === 'item' ? event.item.thread : event.thread);
        const topic = this.topicFor(thread);
        if (event.type === 'status') {
            const target = this.posts.get(event.item);
            await this.post(topic, { kind: 'note', author: 'coordinator', title: `Status ${event.status}: ${headline(event.reason || event.item, 70)}`, body: `A record in this investigation is now ${event.status}.\n${event.reason}`.trim(), refs: [event.item], replyTo: target });
            return;
        }
        const i = event.item, filing = FILING[i.kind] ?? { kind: 'note', label: i.kind };
        const refTarget = i.refs.map(r => this.posts.get(r)).find(Boolean) ?? (i.previous ? this.posts.get(i.previous) : undefined);
        const author = i.author === 'human' ? 'person' : i.author;
        const text = i.text || '(no text)';
        const kind = filing.needsReply && !refTarget ? 'note' : filing.kind;
        const id = await this.post(topic, {
            kind, author, model: this.models.get(`${thread.id}:${i.author}`) ?? '',
            title: i.kind === 'source' ? `Source added: ${headline(text, 90)}` : `${filing.label} from ${author} (round ${i.round + 1}, ${i.phase}): ${headline(text, 60)}`,
            body: `${text}\n\n— Research record ${i.id} · round ${i.round + 1} · ${i.phase} phase${i.refs.length ? ` · refers to ${i.refs.join(', ')}` : ''}`,
            replyTo: kind === 'note' ? undefined : refTarget, refs: [i.id],
        });
        if (id) this.posts.set(i.id, id);
    }
}
