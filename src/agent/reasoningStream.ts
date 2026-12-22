import type { AgentEventListener } from './types';

/** Merge CLI deltas and completed snapshots into the shared Thinking area. */
export class ReasoningStream {
  private parts = new Map<string, string>();
  private lastPart: string | undefined;
  constructor(private emit: AgentEventListener) {}
  append(key: string, value: unknown, snapshot = false): void {
    if (typeof value !== 'string' || !value) return;
    const previous = this.parts.get(key) || '';
    // Completed blocks repeat streamed text. Only append a genuinely new suffix.
    const delta = snapshot ? (value.startsWith(previous) ? value.slice(previous.length) : '') : value;
    if (!delta) return;
    if (this.lastPart !== undefined && this.lastPart !== key) this.emit({type:'thinkingDelta', delta:'\n\n'});
    this.parts.set(key, previous + delta);
    this.lastPart = key;
    this.emit({type:'thinkingDelta', delta});
  }
  codexItem(item: { id?: unknown; summary?: unknown; content?: unknown; text?: unknown }): void {
    const id = typeof item.id === 'string' && item.id ? item.id : 'reasoning';
    const textOf = (part: unknown): unknown => (typeof part === 'string' ? part : (part as { text?: unknown } | null)?.text);
    for (const [kind, parts] of [['summary',item.summary], ['content',item.content]] as const) {
      if (!Array.isArray(parts)) continue;
      (parts as unknown[]).forEach((part, index) => this.append(`codex:${id}:${kind}:${index}`, textOf(part), true));
    }
    // Earlier Codex exec streams expose reasoning as a single text item.
    const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
    if (!count(item.summary) && !count(item.content)) this.append(`codex:${id}:summary:0`, item.text, true);
  }
}
