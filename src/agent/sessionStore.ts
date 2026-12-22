import type MarginaliaPlugin from '../main';
import { generateId, type AgentSessionRecord } from '../types';
import { promises as fs } from 'fs';
import path from 'path';
import { loadSql, setSqlWasmPath } from './vaultDatabase';
export { restoredConversationContext } from './conversationMemory';

interface StoreState {
  records: AgentSessionRecord[];
  ready?: Promise<void>;
  writes: Promise<void>;
  file?: string;
}
const stores = new WeakMap<MarginaliaPlugin, StoreState>();

/** Vault-local SQLite history, shared by all conversation panes. Never stores credentials. */
export class SessionStore {
  private state: StoreState;
  constructor(private plugin: MarginaliaPlugin) {
    let state = stores.get(plugin);
    if (!state) {
      state = { records: [], writes: Promise.resolve() };
      stores.set(plugin, state);
    }
    this.state = state;
  }

  initialize(): Promise<void> {
    return this.state.ready ??= this.load().catch((err) => {
      this.state.ready = undefined;
      throw err;
    });
  }

  private normalize(record: AgentSessionRecord): AgentSessionRecord {
    if (!Array.isArray(record.transcript)) record.transcript = [];
    for (const entry of record.transcript) if (!entry.id) entry.id = generateId();
    return record;
  }

  private async load(): Promise<void> {
    const adapter = this.plugin.app.vault.adapter as { getBasePath?: () => string };
    if (!adapter.getBasePath) return; // Conversations are desktop-only.
    const pluginDir = path.join(adapter.getBasePath(), this.plugin.manifest.dir ?? '.obsidian/plugins/marginalia');
    setSqlWasmPath(path.join(pluginDir, 'sql-wasm.wasm'));
    this.state.file = path.join(pluginDir, 'agent-sessions', 'conversations.sqlite');
    const SQL = await loadSql();
    let bytes: Buffer | undefined;
    try { bytes = await fs.readFile(this.state.file); }
    catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; }
    const db = new SQL.Database(bytes);
    try {
      db.run('CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, record TEXT NOT NULL)');
      this.state.records = (db.exec('SELECT record FROM conversations')[0]?.values ?? [])
        .map(([json]) => this.normalize(JSON.parse(String(json)) as AgentSessionRecord));
      // Import once. An existing SQLite file is authoritative, including an empty one.
      if (!bytes) {
        this.state.records = (this.plugin.settings.agentSessions ?? []).map((r) => this.normalize(r));
        for (const record of this.state.records) db.run('INSERT INTO conversations VALUES (?, ?)', [record.marginaliaSessionId, JSON.stringify(record)]);
        await this.commit(db.export());
      }
    } finally { db.close(); }
    // Clear legacy history only after the database has been safely written/read.
    if (this.plugin.settings.agentSessions.length) {
      this.plugin.settings.agentSessions = [];
      await this.plugin.saveSettings();
    }
  }

  list(): AgentSessionRecord[] { return this.state.records; }

  databasePath(): string | undefined { return this.state.file; }

  async upsert(record: AgentSessionRecord): Promise<void> {
    await this.initialize();
    const snapshot = JSON.stringify(this.normalize(record));
    // Keep the live record current while disk writes queue; completing an
    // older write must never replace messages appended by a newer one.
    const index = this.state.records.findIndex((r) => r.marginaliaSessionId === record.marginaliaSessionId);
    if (index >= 0) this.state.records[index] = record;
    else this.state.records.push(record);
    return this.enqueue(() => this.mutate('INSERT OR REPLACE INTO conversations VALUES (?, ?)', [record.marginaliaSessionId, snapshot]));
  }

  async remove(id: string): Promise<void> {
    await this.initialize();
    return this.enqueue(async () => {
      await this.mutate('DELETE FROM conversations WHERE id = ?', [id]);
      this.state.records = this.state.records.filter((r) => r.marginaliaSessionId !== id);
    });
  }

  private enqueue(write: () => Promise<void>): Promise<void> {
    const next = this.state.writes.then(write);
    this.state.writes = next.catch(() => undefined); // A failed write must not block later retries.
    return next;
  }

  private async mutate(sql: string, params: string[]): Promise<void> {
    if (!this.state.file) throw new Error('Conversations require a local filesystem vault.');
    const SQL = await loadSql();
    const db = new SQL.Database(await fs.readFile(this.state.file));
    try {
      db.run(sql, params);
      await this.commit(db.export());
    } finally { db.close(); }
  }

  private async commit(bytes: Uint8Array): Promise<void> {
    const file = this.state.file!;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${generateId()}.tmp`;
    try {
      const handle = await fs.open(temp, 'wx');
      try { await handle.writeFile(bytes); await handle.sync(); }
      finally { await handle.close(); }
      await fs.rename(temp, file);
    } finally { await fs.rm(temp, { force: true }); }
  }
}
