import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { errorCategory } from './analyticsTaxonomy';
import { classifyFailure, signedOutEngine, OWNER_LABEL, type FailureOwner } from '../agent/failureClassifier';

import { t } from '../i18n/t';
/**
 * A local, rolling list of what went wrong (failed tool calls and agent
 * errors), kept so "Save error report" can hand the user one note with
 * everything needed to diagnose a problem. Unlike usage analytics this
 * keeps the error text, so it never leaves the computer unless the user
 * shares the report. Secrets that look like keys or tokens are masked.
 */

const MAX_ENTRIES = 200;
const MAX_MESSAGE_CHARS = 2000;

export interface ErrorLogEntry {
  at: string;
  kind: 'tool_failed' | 'runtime_error';
  /** Tool name for tool failures. */
  tool?: string;
  message: string;
  runtime?: string;
  model?: string;
  providerCategory?: string;
  permission?: string;
  /** From agent/failureClassifier.ts, so the report says who has to act. */
  failureKind?: string;
  owner?: FailureOwner;
}

export interface ErrorReportContext {
  appVersion: string;
  platform: string;
  obsidianVersion?: string;
  runtime: string;
  runtimeVersion?: string | null;
  providerCategory?: string;
  model?: string;
  permission?: string;
  skillCount?: number;
  connectorNames?: string[];
}

export function redactSecrets(text: string): string {
  return text
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abpr]|AIza)[-_A-Za-z0-9]{12,}/g, '[redacted key]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/((?:api[_-]?key|token|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi, '$1[redacted]');
}

export class ErrorLog {
  private entries: ErrorLogEntry[] | null = null;

  constructor(private readonly filePath: () => string) {}

  record(entry: Omit<ErrorLogEntry, 'at' | 'message'> & { message: string }): void {
    const list = this.load();
    list.push({ ...entry, at: new Date().toISOString(), message: redactSecrets(entry.message).slice(0, MAX_MESSAGE_CHARS) });
    if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
    try {
      mkdirSync(path.dirname(this.filePath()), { recursive: true });
      writeFileSync(this.filePath(), JSON.stringify(list, null, 1));
    } catch (err) {
      console.warn('[Marginalia] could not save the error log:', err);
    }
  }

  recent(days = 7, now = Date.now()): ErrorLogEntry[] {
    const since = now - days * 86_400_000;
    return this.load().filter((entry) => Date.parse(entry.at) >= since);
  }

  clear(): void {
    this.entries = [];
    try {
      writeFileSync(this.filePath(), '[]');
    } catch {
      // Nothing to clear.
    }
  }

  private load(): ErrorLogEntry[] {
    if (this.entries) return this.entries;
    try {
      const parsed = JSON.parse(readFileSync(this.filePath(), 'utf8')) as unknown;
      this.entries = Array.isArray(parsed) ? (parsed as unknown[]).filter((e): e is ErrorLogEntry => !!e && typeof (e as { message?: unknown }).message === 'string' && typeof (e as { at?: unknown }).at === 'string') : [];
    } catch {
      this.entries = [];
    }
    return this.entries;
  }
}

/** Plain next steps for the errors people hit most; matched on the message. */
function likelyFix(entry: ErrorLogEntry): string {
  const text = entry.message;
  if (/Skill "[^"]+" not found/i.test(text)) {
    return t('The agent asked for a skill OpenCode could not load. Update Marginalia (skill folders are now passed to OpenCode), then start a new conversation. If it persists, check the skill is turned on in Settings → Skills.');
  }
  // Analytics lumps quota in with rate limits; for a fix they differ (waiting never restores a quota).
  const failure = classifyFailure({ message: text });
  if (failure.kind === 'quota' || failure.kind === 'session_lost') return failure.message;
  if (failure.kind === 'signed_out') {
    const engine = signedOutEngine(text) === 'codex' ? { name: t('Codex'), command: 'codex login' } : { name: t('Claude Code'), command: 'claude auth login' };
    return `${engine.name} isn't signed in for Marginalia. In the chat, click "Sign in to ${engine.name}" on the error and sign in in the window that opens. Or run \`${engine.command}\` in a terminal as the same computer user that runs Obsidian. Then try again.`;
  }
  switch (errorCategory(text)) {
    case 'auth': return t('The provider rejected the API key. Re-enter it in Settings → Providers and click Reconnect.');
    case 'rate_limit': return t('The provider is limiting requests or the quota is used up. Wait a minute, or check the plan with the provider.');
    case 'timeout': return t('Something took too long to answer. Try again; if it repeats, switch OpenCode to "per turn" mode in Settings → Agent runtime.');
    case 'network': return t('Marginalia could not reach the provider or connector. Check the internet connection, VPN or the address in Settings.');
    case 'context_length': return t('The conversation or files are too large for this model. Start a new conversation or attach fewer files.');
    case 'model_not_found': return t('The model is not available from this provider. Pick another model in Settings → Providers.');
    case 'provider_server': return t('The provider had a problem on its side. Try again shortly.');
    case 'permission': return t('The access level blocked this action. Change it in Settings → Access level if the action is expected.');
    case 'runtime_process': {
      const engine = /codex/i.test(entry.runtime ?? '') ? t('Codex') : /claude/i.test(entry.runtime ?? '') ? t('Claude Code') : 'OpenCode';
      return t("The agent program ({0}) stopped unexpectedly. Check {1} in Settings → Agent runtime, then try again.", engine, engine);
    }
    default: return t('No known fix. Include this report when you ask for help.');
  }
}

/** One Markdown note with the setup and the recent errors, grouped so repeats show once with a count. */
export function buildErrorReport(entries: ErrorLogEntry[], context: ErrorReportContext, now = new Date()): string {
  const lines: string[] = [];
  lines.push(`# Marginalia error report`, '');
  lines.push(t("Made {0}. Covers the last 7 days. Keys and tokens are masked; file paths are kept so the problem can be found. Read it before you share it.", now.toLocaleString()), '');
  lines.push('## Setup', '');
  lines.push(`- Marginalia ${context.appVersion} on ${context.platform}${context.obsidianVersion ? `, Obsidian ${context.obsidianVersion}` : ''}`);
  lines.push(`- Agent: ${context.runtime}${context.runtimeVersion ? ` ${context.runtimeVersion}` : ''}`);
  if (context.model) lines.push(`- Model: ${context.model}${context.providerCategory ? ` (${context.providerCategory})` : ''}`);
  if (context.permission) lines.push(`- Access level: ${context.permission}`);
  if (context.skillCount !== undefined) lines.push(`- Skills offered: ${context.skillCount}`);
  if (context.connectorNames) lines.push(`- Connectors: ${context.connectorNames.length > 0 ? context.connectorNames.join(', ') : 'none'}`);
  lines.push('');

  if (entries.length === 0) {
    lines.push('## Errors', '', t('No errors recorded in the last 7 days.'));
    return lines.join('\n') + '\n';
  }

  const groups = new Map<string, { first: ErrorLogEntry; last: ErrorLogEntry; count: number }>();
  for (const entry of entries) {
    const key = `${entry.kind}|${entry.tool ?? ''}|${entry.message.replace(/\d{2,}/g, '#').slice(0, 300)}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.last = entry;
    } else groups.set(key, { first: entry, last: entry, count: 1 });
  }
  const sorted = [...groups.values()].sort((a, b) => b.last.at.localeCompare(a.last.at));
  lines.push(`## Errors (${entries.length} in ${sorted.length} kind${sorted.length === 1 ? '' : 's'})`, '');
  for (const [index, group] of sorted.entries()) {
    const e = group.last;
    const what = e.kind === 'tool_failed' ? t("Tool `{0}` failed", e.tool ?? 'unknown') : t('Agent error');
    lines.push(`### ${index + 1}. ${what}${group.count > 1 ? t(" ({0} times)", group.count) : ''}`, '');
    lines.push(`- Last seen: ${new Date(e.at).toLocaleString()}${group.count > 1 ? `; first: ${new Date(group.first.at).toLocaleString()}` : ''}`);
    if (e.model) lines.push(`- Model: ${e.model}`);
    lines.push(`- Who needs to act: ${OWNER_LABEL[e.owner ?? classifyFailure({ message: e.message }).owner]}`);
    lines.push(`- Likely fix: ${likelyFix(e)}`, '');
    lines.push('```text', e.message.replace(/```/g, "'''"), '```', '');
  }
  return lines.join('\n');
}
