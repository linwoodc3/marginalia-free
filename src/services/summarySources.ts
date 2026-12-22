import { listAll, openConnectorSession, type McpSession } from './connectorTools';

import { t } from '../i18n/t';
export type SummaryConnectors = Record<string, Record<string, unknown>>;
export interface DriveSummarySource { connectorName: string; id: string; name: string; url?: string; mimeType?: string }
interface Tool { name: string; inputSchema?: { properties?: Record<string, { type?: string }>; required?: string[] }; annotations?: { readOnlyHint?: boolean } }
type Call = { name: string; arguments: Record<string, unknown> };
export function driveToolCall(tools: Tool[], operation: 'list' | 'read', value: string, cursor?: string, parentId?: string): Call | null {
  for (const tool of tools) {
    const name = tool.name.toLowerCase(), properties = tool.inputSchema?.properties ?? {};
    const args: Record<string, unknown> = {};
    if (tool.annotations?.readOnlyHint === false) continue;
    if (operation === 'list' && /(?:^|_)(?:list_files|search|search_files)$/.test(name)) {
      const key = properties.q?.type === 'string' ? 'q' : properties.query?.type === 'string' ? 'query' : null;
      if (!key) continue;
      if (parentId && key !== 'q') continue;
      args[key] = key === 'q' ? `trashed = false${value ? ` and (name contains '${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}')` : ''}` : value;
      if (parentId) args[key] = `trashed = false and '${parentId.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' in parents`;
      if (cursor) {
        const pageKey = properties.page_token ? 'page_token' : properties.pageToken ? 'pageToken' : null;
        if (!pageKey) continue;
        args[pageKey] = cursor;
      }
    } else if (operation === 'read' && /(?:^|_)(?:export_file|read_file|get_file_content|fetch)$/.test(name)) {
      const key = ['file_id', 'fileId', 'id', 'url', 'uri'].find((p) => properties[p]?.type === 'string');
      if (!key) continue;
      args[key] = key === 'url' || key === 'uri' ? `https://drive.google.com/file/d/${encodeURIComponent(value)}/view` : value;
      if (name.endsWith('export_file')) {
        const mimeKey = properties.mime_type ? 'mime_type' : properties.mimeType ? 'mimeType' : null;
        if (!mimeKey) continue;
        args[mimeKey] = 'text/plain';
      }
    } else continue;
    if ((tool.inputSchema?.required ?? []).some((key) => !(key in args))) continue;
    return { name: tool.name, arguments: args };
  }
  return null;
}

function toolPayload(result: Record<string, unknown>): unknown {
  if (result.isError) throw new Error(t('The Drive connector could not read this selection.'));
  if (result.structuredContent) return result.structuredContent;
  const content = result.content as { type?: string; text?: string }[] | undefined;
  const text = (content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n');
  try { return JSON.parse(text); } catch { return text; }
}
export function parseDriveFiles(payload: unknown, connectorName: string): DriveSummarySource[] {
  const object = payload as Record<string, unknown> | null;
  const rows = Array.isArray(payload) ? payload : object?.files ?? object?.results ?? object?.items;
  if (!Array.isArray(rows)) throw new Error(t('The connector returned no structured file list. Use a Google Drive connector that returns file IDs and titles.'));
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') throw new Error(t('The connector returned a file without an ID or title; folder coverage cannot be verified.'));
    const r = row as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || typeof (r.name ?? r.title) !== 'string') throw new Error(t('The connector returned a file without an ID or title; folder coverage cannot be verified.'));
    return [{ connectorName, id: r.id, name: String(r.name ?? r.title), ...(typeof r.mimeType === 'string' ? { mimeType: r.mimeType } : {}), url: typeof r.webViewLink === 'string' ? r.webViewLink : `https://drive.google.com/file/d/${encodeURIComponent(r.id)}/view` }];
  });
}
export class DriveSummaryBrowser {
  private session?: McpSession;
  private closed = false;
  private tools: Tool[] = [];
  private cursor?: string;
  constructor(private connectorName: string, private config: Record<string, unknown>) {}
  async search(query: string, more = false): Promise<{ files: DriveSummarySource[]; hasMore: boolean }> {
    if (this.closed) throw new Error(t('Drive browser closed.'));
    if (!this.session) {
      const session = await openConnectorSession(this.config);
      if (this.closed) { await session.close().catch(() => undefined); throw new Error(t('Drive browser closed.')); }
      this.session = session;
      this.tools = await listAll<Tool>(this.session, 'tools/list', 'tools');
    }
    if (!more) this.cursor = undefined;
    const call = driveToolCall(this.tools, 'list', query, this.cursor);
    if (!call) throw new Error(t('This connector has no supported read-only Drive file listing tool. Use another Drive connector in Settings.'));
    const payload = toolPayload(await this.session.request('tools/call', call));
    const p = payload as Record<string, unknown>;
    this.cursor = typeof p?.nextPageToken === 'string' ? p.nextPageToken : typeof p?.next_page_token === 'string' ? p.next_page_token : undefined;
    return { files: parseDriveFiles(payload, this.connectorName), hasMore: !!this.cursor };
  }
  async close(): Promise<void> { this.closed = true; const session = this.session; this.session = undefined; await session?.close().catch(() => undefined); }
}

export async function readDriveSummarySources(connectors: SummaryConnectors, sources: DriveSummarySource[], options: { signal?: AbortSignal; onProgress?: (message: string) => void } = {}): Promise<{
  documents: { id: string; label: string; text: string; url?: string }[]; failures: { label: string; reason: string }[];
}> {
  const documents: { id: string; label: string; text: string; url?: string }[] = [], failures: { label: string; reason: string }[] = [];
  const queue = sources.slice(0, 2000), visited = new Set<string>();
  if (sources.length > queue.length) failures.push({ label: t('Drive selection'), reason: `${sources.length - queue.length} selected entries were excluded by the 2,000-entry limit. Select smaller folders for complete coverage.` });
  for (let index = 0; index < queue.length; index++) {
    const source = queue[index], key = `${source.connectorName}:${source.id}`;
    if (options.signal?.aborted) throw new Error(t('Summary cancelled.'));
    if (visited.has(key)) continue;
    visited.add(key);
    let session: McpSession | undefined;
    const onAbort = () => { void session?.close().catch(() => undefined); };
    try {
      options.onProgress?.(t("Reading Drive: {0}", source.name));
      const config = connectors[source.connectorName];
      if (!config) throw new Error(t('This Drive connector is no longer configured.'));
      session = await openConnectorSession(config);
      if (options.signal?.aborted) throw new Error(t('Summary cancelled.'));
      options.signal?.addEventListener('abort', onAbort, { once: true });
      const tools = await listAll<Tool>(session, 'tools/list', 'tools');
      if (source.mimeType === 'application/vnd.google-apps.folder') {
        let cursor: string | undefined;
        const cursors = new Set<string>();
        do {
          const call = driveToolCall(tools, 'list', '', cursor, source.id);
          if (!call) throw new Error(t('This connector cannot list folder contents. Select its documents individually.'));
          const payload = toolPayload(await session.request('tools/call', call));
          const files = parseDriveFiles(payload, source.connectorName);
          const remaining = 2000 - queue.length;
          queue.push(...files.slice(0, remaining));
          if (files.length > remaining) throw new Error(t('This selection exceeds 2,000 Drive entries. Additional entries were skipped. Select smaller folders for complete coverage.'));
          const p = payload as Record<string, unknown>;
          cursor = typeof p?.nextPageToken === 'string' ? p.nextPageToken : typeof p?.next_page_token === 'string' ? p.next_page_token : undefined;
          if (cursor && cursors.has(cursor)) throw new Error(t('The connector repeated a page; folder coverage is incomplete.'));
          if (cursor) cursors.add(cursor);
        } while (cursor);
        continue;
      }
      const call = driveToolCall(tools, 'read', source.id);
      if (!call) throw new Error(t('This connector has no supported text export or read tool.'));
      const payload = toolPayload(await session.request('tools/call', call));
      const p = payload as Record<string, unknown>;
      if (p?.encoding === 'base64' || p?.mimeType === 'application/octet-stream') throw new Error(t('The connector returned binary content instead of readable text.'));
      const text = typeof payload === 'string' ? payload : [p?.text, p?.content, p?.body].find((v) => typeof v === 'string');
      if (typeof text !== 'string' || !text.trim()) throw new Error(t('The connector returned no readable text.'));
      documents.push({ id: `${source.connectorName}:${source.id}`, label: source.name, text, url: source.url });
    } catch (err) {
      if (options.signal?.aborted) throw new Error(t('Summary cancelled.'));
      failures.push({ label: source.name, reason: (err as Error).message });
    }
    finally { options.signal?.removeEventListener('abort', onAbort); await session?.close().catch(() => undefined); }
  }
  return { documents, failures };
}
