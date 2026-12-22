import type { AgentRuntime, AgentSessionConfig, AgentEventListener, PermissionProfile, PermissionReply } from './types';

/** A live conversation keeps its own runtime, even when the default changes. */
export class RuntimeRouter implements AgentRuntime {
  private owners = new Map<string, AgentRuntime>();
  constructor(private selected: () => AgentRuntime) {}
  get id(): string { return this.selected().id; }
  get name(): string { return this.selected().name; }
  detect() { return this.selected().detect(); }
  async start(config: AgentSessionConfig, emit: AgentEventListener) {
    if (this.owners.has(config.marginaliaSessionId)) await this.dispose(config.marginaliaSessionId);
    const runtime = this.selected();
    const session = await runtime.start(config, emit);
    this.owners.set(session.id, runtime);
    return session;
  }
  private owner(id: string): AgentRuntime { const runtime = this.owners.get(id); if (!runtime) throw new Error(`No active runtime session: ${id}`); return runtime; }
  hasSession(id: string): boolean { const runtime = this.owners.get(id); return !!runtime && (runtime.hasSession?.(id) ?? true); }
  send(id: string, prompt: string, files?: string[], permission?: PermissionProfile) { return this.owner(id).send(id, prompt, files, permission); }
  async setModel(id: string, model: { provider: string; modelId: string }) { const runtime = this.owner(id); if (!runtime.setModel) throw new Error('Start a new conversation to change models.'); await runtime.setModel(id, model); }
  async respondPermission(id: string, request: string, reply: PermissionReply) { await this.owner(id).respondPermission?.(id, request, reply); }
  async cancel(id: string) { await this.owners.get(id)?.cancel(id); }
  async dispose(id: string) { const owner = this.owners.get(id); if (owner) { await owner.dispose(id); this.owners.delete(id); } }
  async getState(id: string) { return this.owner(id).getState?.(id); }
}
