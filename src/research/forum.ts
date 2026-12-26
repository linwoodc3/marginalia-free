import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { existsSync, mkdirSync, readFileSync, openSync, closeSync, writeFileSync, fsyncSync, renameSync, unlinkSync, statSync, utimesSync } from 'fs';
import path from 'path';
import { randomUUID, createHash } from 'crypto';
import { validateResearchTools } from './team';
import { researchLineage } from './config';
export type Phase = 'research' | 'challenge' | 'respond' | 'verify' | 'revise';
export type Kind = 'source' | 'evidence' | 'claim' | 'hypothesis' | 'challenge' | 'response' | 'judgment' | 'discovery' | 'branch' | 'report' | 'annotation' | 'gap';
export interface Family {
    /** Unique participant label within this investigation. */
    family: string;
    providerId: string;
    model: string;
    /** Underlying model family; multiple routes to it do not establish cross-family verification. */
    lineage?: string;
}
export interface Limits {
    researchTools?: string[];
    rounds: number;
    concurrency: number;
    invocations: number;
    minutes: number;
    contextChars: number;
    outputChars: number;
    taskSeconds: number;
    retries: number;
    python: boolean;
}
export const DEFAULT_LIMITS: Limits = { rounds: 5, concurrency: 2, invocations: 160, minutes: 60, contextChars: 32000, outputChars: 24000, taskSeconds: 300, retries: 1, python: false };
/** Set by a mirror that copies the investigation elsewhere; a failure there never reaches the research. */
export type RecordListener = (event: import('./forumMirror').MirrorEvent) => void;
export interface Thread {
    id: string;
    project: string;
    question: string;
    families: Family[];
    limits: Limits;
    status: string;
    phase: Phase;
    round: number;
    plateau: number;
    outcome: string;
    stopReason: string;
    created: string;
    elapsedMs: number;
    epistemic: string;
}
export interface Item {
    id: string;
    thread: string;
    project: string;
    kind: Kind;
    author: string;
    task: string | null;
    round: number;
    phase: Phase;
    text: string;
    data: Record<string, unknown>;
    refs: string[];
    previous: string | null;
    status: string;
    sealed: boolean;
    created: string;
}
export interface Task {
    id: string;
    thread: string;
    family: string;
    phase: Phase;
    round: number;
    target: string;
    status: string;
    attempts: number;
    prompt: string;
    output: string;
    error: string;
}
export interface Access {
    thread: string;
    task: string;
    family: string;
    phase: Phase;
    round: number;
    target: string;
}
const KINDS = ['source', 'evidence', 'claim', 'hypothesis', 'challenge', 'response', 'judgment', 'discovery', 'branch', 'report', 'annotation', 'gap'];
const schema = `
CREATE TABLE retention_log(id TEXT PRIMARY KEY, project TEXT NOT NULL, deleted_thread TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE projects(id TEXT PRIMARY KEY, created TEXT NOT NULL);
CREATE TABLE threads(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), question TEXT NOT NULL, config TEXT NOT NULL,
 status TEXT NOT NULL, phase TEXT NOT NULL, round INTEGER NOT NULL, plateau INTEGER NOT NULL DEFAULT 0, outcome TEXT NOT NULL DEFAULT 'UNKNOWN', reason TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, elapsed_ms INTEGER NOT NULL DEFAULT 0, UNIQUE(id,project));
CREATE TABLE tasks(id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES threads(id), family TEXT NOT NULL, phase TEXT NOT NULL, round INTEGER NOT NULL,
 target TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, prompt TEXT NOT NULL DEFAULT '', output TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', UNIQUE(id,thread));
CREATE TABLE items(id TEXT PRIMARY KEY, thread TEXT NOT NULL, project TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('source','evidence','claim','hypothesis','challenge','response','judgment','discovery','branch','report','annotation','gap')),
 author TEXT NOT NULL, task TEXT, round INTEGER NOT NULL, phase TEXT NOT NULL, text TEXT NOT NULL, data TEXT NOT NULL, previous TEXT, created TEXT NOT NULL,
 FOREIGN KEY(thread,project) REFERENCES threads(id,project), FOREIGN KEY(task,thread) REFERENCES tasks(id,thread), FOREIGN KEY(previous) REFERENCES items(id), UNIQUE(id,thread));
CREATE TABLE links(item TEXT NOT NULL, target TEXT NOT NULL, thread TEXT NOT NULL, PRIMARY KEY(item,target), FOREIGN KEY(item,thread) REFERENCES items(id,thread), FOREIGN KEY(target,thread) REFERENCES items(id,thread));
CREATE TABLE events(seq INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT NOT NULL REFERENCES threads(id), item TEXT REFERENCES items(id), type TEXT NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE submissions(task TEXT NOT NULL REFERENCES tasks(id), key TEXT NOT NULL, item TEXT NOT NULL REFERENCES items(id), PRIMARY KEY(task,key));
CREATE TABLE checkpoints(id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES threads(id), state TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE invocations(id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks(id), started TEXT NOT NULL, ended TEXT, state TEXT NOT NULL, provenance TEXT NOT NULL);
CREATE INDEX item_thread_kind ON items(thread,kind,round);
CREATE INDEX event_thread_seq ON events(thread,seq);
CREATE INDEX task_thread_status ON tasks(thread,status);
CREATE TRIGGER immutable_items_update BEFORE UPDATE ON items BEGIN SELECT RAISE(ABORT,'Original submissions are immutable'); END;
CREATE TRIGGER immutable_items_delete BEFORE DELETE ON items BEGIN SELECT RAISE(ABORT,'Original submissions are immutable'); END;
CREATE TRIGGER immutable_events_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'Events are append-only'); END;
CREATE TRIGGER immutable_events_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'Events are append-only'); END;
PRAGMA user_version=1;`;
const owners = new Set<string>();
export const digest = (s: string): string => createHash('sha256').update(s).digest('hex');
const now = (): string => new Date().toISOString();
export function textInput(value: unknown, label: string, max = 12000): string {
    if (typeof value !== 'string' || !value.trim() || value.length > max)
        throw new Error(`${label} must be non-empty text, at most ${max} characters.`);
    return value.trim();
}
export function validateConfig(families: Family[], limits: Limits): void {
    if (!Array.isArray(families) || families.length < 1 || families.length > 8)
        throw new Error('Select one to eight research models.');
    for (const f of families) {
        textInput(f.family, 'Family', 60);
        textInput(f.providerId, 'Provider', 120);
        textInput(f.model, 'Model', 200);
        if (f.lineage && f.lineage !== researchLineage(f.providerId, f.model))
            throw new Error('The research model family does not match its runtime and model.');
    }
    if (new Set(families.map(f => f.family.trim().toLowerCase())).size !== families.length)
        throw new Error('Give each research model a distinct name.');
    if (new Set(families.map(f => JSON.stringify([f.providerId, f.model]))).size !== families.length)
        throw new Error('The same model through the same runtime is already selected.');
    const bounds: Record<string, [
        number,
        number
    ]> = { rounds: [1, 10], concurrency: [1, 4], invocations: [1, 1000], minutes: [1, 1440], contextChars: [4000, 200000], outputChars: [2000, 100000], taskSeconds: [1, 3600], retries: [0, 3] };
    for (const [key, [min, max]] of Object.entries(bounds))
        if (!Number.isInteger(limits[key as keyof Limits]) || Number(limits[key as keyof Limits]) < min || Number(limits[key as keyof Limits]) > max)
            throw new Error(`Invalid ${key} budget (${min}–${max}).`);
    if (typeof limits.python !== 'boolean')
        throw new Error('Python permission must be boolean.');
    validateResearchTools(limits.researchTools ?? []);
}
export class Forum {
    private closed = false;
    constructor(private db: Database, private file: string, private lock: string) { }
    rows(sql: string, values: SqlValue[] = []): Record<string, SqlValue>[] {
        if (this.closed)
            throw new Error('Research database is closed.');
        const stmt = this.db.prepare(sql);
        try {
            stmt.bind(values);
            const out: Record<string, SqlValue>[] = [];
            while (stmt.step())
                out.push(stmt.getAsObject());
            return out;
        }
        finally {
            stmt.free();
        }
    }
    private persist(): void {
        const temp = `${this.file}.${randomUUID()}.tmp`;
        const fd = openSync(temp, 'wx', 0o600);
        try {
            writeFileSync(fd, Buffer.from(this.db.export()));
            fsyncSync(fd);
            this.db.run('PRAGMA foreign_keys=ON');
        }
        finally {
            closeSync(fd);
        }
        try {
            renameSync(temp, this.file);
        }
        finally {
            if (existsSync(temp))
                unlinkSync(temp);
        }
    }
    transaction<T>(fn: () => T): T {
        const prior = this.db.export();
        // sql.js export closes/reopens its connection and resets connection pragmas.
        this.db.run('PRAGMA foreign_keys=ON');
        this.db.run('BEGIN IMMEDIATE');
        try {
            const result = fn();
            this.db.run('COMMIT');
            this.persist();
            return result;
        }
        catch (err) {
            this.db.close();
            this.db = new (this.db.constructor as {
                new (bytes: Uint8Array): Database;
            })(prior);
            this.db.run('PRAGMA foreign_keys=ON');
            throw err;
        }
    }
    event(thread: string, type: string, payload: unknown, item: string | null = null): void {
        this.db.run('INSERT INTO events(thread,item,type,payload,created) VALUES(?,?,?,?,?)', [thread, item, type, JSON.stringify(payload), now()]);
    }
    onRecord?: RecordListener;
    private notify(event: Parameters<RecordListener>[0]): void { try { this.onRecord?.(event); } catch { /* mirroring must not affect research */ } }
    create(project: string, question: string, families: Family[], limits: Limits, initialStatus = 'paused'): Thread {
        textInput(project, 'Project', 120);
        textInput(question, 'Question', 8000);
        validateConfig(families, limits);
        const id = randomUUID();
        this.transaction(() => {
            this.db.run('INSERT OR IGNORE INTO projects VALUES(?,?)', [project, now()]);
            this.db.run('INSERT INTO threads(id,project,question,config,status,phase,round,created) VALUES(?,?,?,?,?,?,?,?)', [id, project, question, JSON.stringify({ families, limits }), initialStatus, 'research', 0, now()]);
            this.event(id, 'created', { families, limits });
        });
        const created = this.thread(id);
        this.notify({ type: 'thread', thread: created });
        return created;
    }
    thread(id: string): Thread {
        const r = this.rows('SELECT * FROM threads WHERE id=?', [id])[0];
        if (!r)
            throw new Error('Research thread not found.');
        const config = JSON.parse(String(r.config)) as Omit<Thread, 'epistemic' | 'id' | 'project' | 'question'>;
        const disabled = new Set(this.rows("SELECT payload FROM events WHERE thread=? AND type='family_disabled'", [id]).map(e => (JSON.parse(String(e.payload)) as { family?: string }).family));
        config.families = config.families.filter((f: Family) => !disabled.has(f.family));
        const assessment = this.rows("SELECT payload FROM events WHERE thread=? AND type='final_assessment' ORDER BY seq DESC LIMIT 1", [id])[0];
        return { epistemic: assessment ? (JSON.parse(String(assessment.payload)) as { epistemic: string }).epistemic : 'UNKNOWN', id: String(r.id), project: String(r.project), question: String(r.question), ...config, status: String(r.status), phase: r.phase as Phase, round: Number(r.round), plateau: Number(r.plateau), outcome: String(r.outcome), stopReason: String(r.reason), created: String(r.created), elapsedMs: Number(r.elapsed_ms) };
    }
    list(project?: string): Thread[] { return this.rows(project ? 'SELECT id FROM threads WHERE project=? ORDER BY created DESC' : 'SELECT id FROM threads ORDER BY created DESC', project ? [project] : []).map(r => this.thread(String(r.id))); }
    update(id: string, state: Partial<Pick<Thread, 'status' | 'phase' | 'round' | 'plateau' | 'outcome' | 'stopReason' | 'elapsedMs'>>): void {
        const names: Record<string, string> = { status: 'status', phase: 'phase', round: 'round', plateau: 'plateau', outcome: 'outcome', stopReason: 'reason', elapsedMs: 'elapsed_ms' };
        this.transaction(() => {
            for (const [key, value] of Object.entries(state)) {
                if (!names[key])
                    throw new Error('Unknown workflow field');
                this.db.run(`UPDATE threads SET ${names[key]}=? WHERE id=?`, [value, id]);
            }
            this.event(id, 'workflow', state);
            this.db.run('INSERT INTO checkpoints VALUES(?,?,?,?)', [randomUUID(), id, JSON.stringify(this.thread(id)), now()]);
        });
    }
    task(id: string): Task { const r = this.rows('SELECT * FROM tasks WHERE id=?', [id])[0]; if (!r)
        throw new Error('Task not found.'); return { id: String(r.id), thread: String(r.thread), family: String(r.family), phase: r.phase as Phase, round: Number(r.round), target: String(r.target), status: String(r.status), attempts: Number(r.attempts), prompt: String(r.prompt), output: String(r.output), error: String(r.error) }; }
    tasks(thread: string): Task[] { return this.rows('SELECT id FROM tasks WHERE thread=? ORDER BY rowid', [thread]).map(r => this.task(String(r.id))); }
    ensureTask(thread: string, family: string, phase: Phase, round: number, target = ''): Task {
        if (!this.thread(thread).families.some(f => f.family === family)) throw new Error('Task family is not configured for this investigation.');
        const id = digest(JSON.stringify([thread, family, phase, round, target]));
        if (!this.rows('SELECT id FROM tasks WHERE id=?', [id]).length)
            this.transaction(() => this.db.run('INSERT INTO tasks(id,thread,family,phase,round,target,status) VALUES(?,?,?,?,?,?,?)', [id, thread, family, phase, round, target, 'pending']));
        return this.task(id);
    }
    startTask(id: string, prompt: string): string {
        const invocation = randomUUID();
        const t = this.task(id);
        this.transaction(() => { this.db.run("UPDATE tasks SET status='running',attempts=attempts+1,prompt=?,error='' WHERE id=?", [prompt, id]); this.db.run('INSERT INTO invocations VALUES(?,?,?,?,?,?)', [invocation, id, now(), null, 'running', JSON.stringify({ prompt, family: t.family, phase: t.phase })]); this.event(t.thread, 'task_started', { task: id, invocation }); });
        return invocation;
    }
    finishTask(id: string, invocation: string, output: string, error: string, provenance: unknown): void {
        const t = this.task(id);
        this.transaction(() => { this.db.run('UPDATE tasks SET status=?,output=?,error=? WHERE id=?', [error ? 'failed' : 'done', output, error, id]); this.db.run('UPDATE invocations SET ended=?,state=?,provenance=? WHERE id=?', [now(), error ? 'failed' : 'done', JSON.stringify(provenance), invocation]); this.event(t.thread, 'task_finished', { task: id, error }); });
    }
    disableFamily(thread: string, family: string, reason: string): void {
        const t = this.thread(thread);
        if (t.status === 'running')
            throw new Error('Pause research before changing its model configuration.');
        if (t.families.length < 2 || !t.families.some(f => f.family === family))
            throw new Error('At least one configured research model must remain.');
        textInput(reason, 'Configuration reason', 1000);
        this.transaction(() => this.event(thread, 'family_disabled', { family, reason, reducedIndependence: true }));
    }
    completeFromSubmission(id: string): void {
        const t = this.task(id);
        const report = this.items(t.thread).find(i => i.task === id && i.kind === 'report');
        if (!report)
            throw new Error('No final submission to recover.');
        this.transaction(() => { this.db.run("UPDATE tasks SET status='done',error='' WHERE id=?", [id]); this.event(t.thread, 'task_recovered_from_report', { task: id, report: report.id, priorError: t.error }); });
    }
    /** A revision is optional: when a model cannot submit one, keep its earlier report and let the investigation finish. */
    keepPriorReport(id: string, reason: string): void {
        const t = this.task(id);
        this.transaction(() => { this.db.run("UPDATE tasks SET status='done',error=? WHERE id=?", [reason.slice(0, 500), id]); this.event(t.thread, 'task_kept_prior_report', { task: id, reason }); });
    }
    deleteThread(thread: string, reason: string): void {
        const t = this.thread(thread);
        if (t.status === 'running')
            throw new Error('Stop the investigation before deleting it.');
        textInput(reason, 'Deletion reason', 1000);
        this.transaction(() => {
            this.db.run('DROP TRIGGER immutable_items_delete');
            this.db.run('DROP TRIGGER immutable_events_delete');
            this.db.run('DELETE FROM submissions WHERE task IN (SELECT id FROM tasks WHERE thread=?)', [thread]);
            this.db.run('DELETE FROM links WHERE thread=?', [thread]);
            this.db.run('DELETE FROM events WHERE thread=?', [thread]);
            this.db.run('DELETE FROM checkpoints WHERE thread=?', [thread]);
            this.db.run('DELETE FROM invocations WHERE task IN (SELECT id FROM tasks WHERE thread=?)', [thread]);
            this.db.run('DELETE FROM items WHERE thread=?', [thread]);
            this.db.run('DELETE FROM tasks WHERE thread=?', [thread]);
            this.db.run('DELETE FROM threads WHERE id=?', [thread]);
            this.db.run("CREATE TRIGGER immutable_items_delete BEFORE DELETE ON items BEGIN SELECT RAISE(ABORT,'Original submissions are immutable'); END;");
            this.db.run("CREATE TRIGGER immutable_events_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'Events are append-only'); END;");
            this.db.run('INSERT INTO retention_log VALUES(?,?,?,?,?)', [randomUUID(), t.project, thread, reason, now()]);
        });
    }
    recover(): void {
        this.transaction(() => {
            for (const t of this.list().filter(t => t.status === 'running')) {
                const active = this.rows("SELECT v.started FROM invocations v JOIN tasks k ON k.id=v.task WHERE k.thread=? AND v.state='running'", [t.id]);
                // Concurrent tasks share one wall clock. Charge the longest interrupted span,
                // capped at its deadline; application downtime cannot be distinguished after a crash.
                const checkpoints = this.rows("SELECT created,payload FROM events WHERE thread=? AND type='workflow' ORDER BY seq DESC", [t.id]);
                const lastClock = checkpoints.find(e => (JSON.parse(String(e.payload)) as { elapsedMs?: unknown }).elapsedMs !== undefined);
                const accountedAt = lastClock ? Date.parse(String(lastClock.created)) : 0;
                const chargedMs = Math.max(0, ...active.map(v => Math.min(t.limits.taskSeconds * 1000, Math.max(0, Date.now() - Math.max(accountedAt, Date.parse(String(v.started)))))));
                this.db.run('UPDATE threads SET elapsed_ms=? WHERE id=?', [Math.min(t.limits.minutes * 60000, t.elapsedMs + chargedMs), t.id]);
                this.event(t.id, 'interrupted_time_accounted', { chargedMs, conservative: true });
            }
            this.db.run("UPDATE invocations SET state='interrupted',ended=? WHERE state='running'", [now()]); this.db.run("UPDATE tasks SET status='pending',error='Interrupted; completed submissions preserved' WHERE status='running'"); for (const t of this.list().filter(t => t.status === 'running')) {
            this.db.run("UPDATE threads SET status='paused',reason='Application interrupted. Resume to continue.' WHERE id=?", [t.id]);
            this.event(t.id, 'recovered', {});
        } });
    }
    items(thread: string): Item[] {
        const events = this.rows("SELECT item,type,payload FROM events WHERE thread=? AND item IS NOT NULL ORDER BY seq", [thread]);
        const states = new Map<string, {
            status?: string;
            sealed?: boolean;
        }>();
        for (const e of events) {
            const s = states.get(String(e.item)) ?? {};
            const p = JSON.parse(String(e.payload)) as { status?: string };
            if (e.type === 'status')
                s.status = p.status;
            if (e.type === 'sealed')
                s.sealed = true;
            states.set(String(e.item), s);
        }
        return this.rows('SELECT * FROM items WHERE thread=? ORDER BY rowid', [thread]).map(r => { const s = states.get(String(r.id)); return { id: String(r.id), thread: String(r.thread), project: String(r.project), kind: r.kind as Kind, author: String(r.author), task: r.task === null ? null : String(r.task), round: Number(r.round), phase: r.phase as Phase, text: String(r.text), data: JSON.parse(String(r.data)) as Record<string, unknown>, refs: this.rows('SELECT target FROM links WHERE item=?', [String(r.id)]).map(x => String(x.target)), previous: r.previous === null ? null : String(r.previous), status: s?.status ?? 'UNVERIFIED', sealed: s?.sealed ?? false, created: String(r.created) }; });
    }
    visible(a: Access): Item[] {
        const t = this.task(a.task);
        if (t.thread !== a.thread || t.family !== a.family || t.phase !== a.phase || t.round !== a.round || t.target !== a.target)
            throw new Error('Invalid task capability.');
        const all = this.items(a.thread);
        const visible = all.filter(i => {
            if (i.kind === 'source')
                return !i.task || i.author === a.family || (i.sealed && !(a.phase === 'research' || ((a.phase === 'challenge' || a.phase === 'verify') && i.round === a.round && i.phase === a.phase)));
            if (i.author === a.family)
                return true;
            if (a.phase === 'research')
                return i.author === 'human';
            if (!i.sealed)
                return false;
            // This round's challengers and verifiers cannot see one another, even through history/search/changes.
            if ((a.phase === 'challenge' || a.phase === 'verify') && i.round === a.round && (i.phase === 'challenge' || i.phase === 'verify'))
                return false;
            if (a.phase === 'challenge')
                return i.round < a.round || i.kind === 'report';
            return true;
        });
        // Closed references cannot indirectly expose hidden records.
        const ids = new Set(visible.map(i => i.id));
        return visible.map(i => ({ ...i, refs: i.refs.filter(r => ids.has(r)), previous: i.previous && ids.has(i.previous) ? i.previous : null }));
    }
    add(thread: string, kind: Kind, text: string, data: Record<string, unknown>, refs: string[], author = 'human', task: string | null = null, previous: string | null = null, key?: string): Item {
        const t = this.thread(thread);
        textInput(text, 'Submission', t.limits.outputChars);
        if (!KINDS.includes(kind))
            throw new Error('Invalid forum record type');
        if (JSON.stringify(data).length > (kind === 'source' ? 300000000 : t.limits.outputChars) || refs.length > 100 || !refs.every(r => typeof r === 'string'))
            throw new Error('Submission exceeds resource limit');
        if (task && key) {
            const r = this.rows('SELECT item FROM submissions WHERE task=? AND key=?', [task, key])[0];
            if (r)
                return this.items(thread).find(i => i.id === r.item)!;
        }
        const all = this.items(thread);
        if (refs.some(r => !all.some(i => i.id === r)) || (previous && !all.some(i => i.id === previous && i.kind === kind && i.author === author)))
            throw new Error('References must belong to this thread and revisions to the same author and kind');
        if (previous && all.some(i => i.previous === previous))
            throw new Error('This version has already been superseded.');
        const id = randomUUID();
        const assignment = task ? this.task(task) : null;
        if (assignment && (assignment.thread !== thread || assignment.family !== author || assignment.status !== 'running'))
            throw new Error('Submission task is not active');
        this.transaction(() => {
            this.db.run('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [id, thread, t.project, kind, author, task, assignment?.round ?? t.round, assignment?.phase ?? t.phase, text, JSON.stringify(data), previous, now()]);
            for (const ref of new Set(refs))
                this.db.run('INSERT INTO links VALUES(?,?,?)', [id, ref, thread]);
            this.event(thread, 'submitted', { kind, status: 'UNVERIFIED' }, id);
            if (!task)
                this.event(thread, 'sealed', {}, id);
            if (task && key)
                this.db.run('INSERT INTO submissions VALUES(?,?,?)', [task, key, id]);
            if (previous)
                this.event(thread, 'status', { status: 'SUPERSEDED', successor: id }, previous);
        });
        const added = this.items(thread).find(i => i.id === id)!;
        this.notify({ type: 'item', item: added });
        return added;
    }
    setStatus(thread: string, id: string, status: string, reason: string): void { if (!this.items(thread).some(i => i.id === id))
        throw new Error('Record not in this thread'); this.transaction(() => this.event(thread, 'status', { status, reason }, id)); this.notify({ type: 'status', thread, item: id, status, reason }); }
    seal(thread: string, phase: Phase, round: number): void { this.transaction(() => { for (const i of this.items(thread).filter(i => i.phase === phase && i.round === round && !i.sealed))
        this.event(thread, 'sealed', {}, i.id); this.event(thread, 'phase_sealed', { phase, round }); }); }
    changes(thread: string): unknown[] { return this.rows('SELECT seq,type,payload,created,item FROM events WHERE thread=? ORDER BY seq', [thread]).map(r => ({ ...r, payload: JSON.parse(String(r.payload)) as unknown })); }
    export(thread: string): unknown { return { schemaVersion: 2, thread: this.thread(thread), items: this.items(thread), tasks: this.tasks(thread), events: this.changes(thread), invocations: this.rows('SELECT v.* FROM invocations v JOIN tasks t ON t.id=v.task WHERE t.thread=?', [thread]), checkpoints: this.rows('SELECT * FROM checkpoints WHERE thread=?', [thread]) }; }
    close(): void { if (this.closed)
        return; this.db.close(); this.closed = true; owners.delete(this.file); stopHeartbeat(this.file); if (existsSync(this.lock))
        unlinkSync(this.lock); }
}
const heartbeats = new Map<string, ReturnType<typeof setInterval>>();
const HEARTBEAT_MS = 10000;
/** A lock not touched for this long is left over from a crash, whatever process id it names (ids are reused). */
const STALE_LOCK_MS = 45000;
function stopHeartbeat(file: string): void {
    const timer = heartbeats.get(file);
    if (timer) clearInterval(timer);
    heartbeats.delete(file);
}
export async function openForum(file: string, wasm: string): Promise<Forum> {
    file = path.resolve(file);
    // Turning Marginalia off and on closes the old copy a moment after the new one starts; wait for it.
    for (let waited = 0; owners.has(file) && waited < 3000; waited += 250)
        await new Promise(r => setTimeout(r, 250));
    if (owners.has(file))
        throw new Error('Research database already has a writer.');
    mkdirSync(path.dirname(file), { recursive: true });
    const lock = `${file}.lock`;
    if (existsSync(lock)) {
        const pid = Number(readFileSync(lock, 'utf8'));
        let alive = true;
        // Our own process id with no open database here means a previous load of this plugin left it; a crash
        // or an old lock nobody has refreshed lately is also stale, even if another program now has that id.
        if (pid === process.pid || Date.now() - statSync(lock).mtimeMs > STALE_LOCK_MS)
            alive = false;
        else {
            try {
                process.kill(pid, 0);
            }
            catch (err) {
                if ((err as NodeJS.ErrnoException).code === 'ESRCH')
                    alive = false;
            }
        }
        if (alive)
            throw new Error('Research database is in use by another window.');
        unlinkSync(lock);
    }
    const fd = openSync(lock, 'wx', 0o600);
    writeFileSync(fd, String(process.pid));
    closeSync(fd);
    owners.add(file);
    const beat = setInterval(() => { try { const now = new Date(); utimesSync(lock, now, now); } catch { /* lock gone: closed */ } }, HEARTBEAT_MS);
    beat.unref?.();
    heartbeats.set(file, beat);
    try {
        const bytes = readFileSync(wasm);
        const SQL = await initSqlJs({ wasmBinary: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
        const db = new SQL.Database(existsSync(file) ? readFileSync(file) : undefined);
        db.run('PRAGMA foreign_keys=ON');
        const version = Number(db.exec('PRAGMA user_version')[0].values[0][0]);
        if (version > 2) {
            db.close();
            throw new Error('Research database requires a newer Marginalia version.');
        }
        const forum = new Forum(db, file, lock);
        if (version === 0)
            forum.transaction(() => db.exec(schema));
        if (version < 2)
            forum.transaction(() => db.exec("CREATE TABLE IF NOT EXISTS retention_log(id TEXT PRIMARY KEY, project TEXT NOT NULL, deleted_thread TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL); PRAGMA user_version=2;"));
        forum.recover();
        return forum;
    }
    catch (err) {
        owners.delete(file);
        stopHeartbeat(file);
        if (existsSync(lock))
            unlinkSync(lock);
        throw err;
    }
}
