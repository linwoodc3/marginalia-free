import { activeToolHost } from './toolHost';
import { analysisNodeExecutable } from './analysisRuntimeDescriptor';
import { createServer, request, type ServerResponse } from 'http';
import { randomBytes, randomUUID } from 'crypto';
import { existsSync, realpathSync, statSync } from 'fs';
import { permissionConfigFor, permissionDecision, claudeToolName, claudeShellGuard } from './claudeParity';
import { grantCovers, readGrantFile, conversationGrantFile, vaultGrantFile, recordConversationGrant, recordShortConversationGrant } from './readGrants';
import { teamMcpSource } from './claudeDelegation';
import { agentRuntimeName } from './team';
import { copyFile, mkdir, mkdtemp, readFile, writeFile, rm } from 'fs/promises';
import path from 'path';
import { nextVersionPath, isKeptDocument } from './keepOriginals';
import { organizedPath } from './organizeFiles';
import { protectedPathsFor, readRefusal, writeRefusal, isAttachment, withoutAttachmentPaths, withoutScriptRuns, PRIVATE_PLUGIN_FILES, PRIVATE_PLUGIN_FOLDERS } from './protectedPaths';
import { isPlainText } from './fileReader';
import { privatePathRefusal } from './privatePaths';
import { connectedReadAllowed } from './connectorPermission';
import { nextAgentBackupPath, nextOutsideBackupPath, nextOutsideCopyPath, parseDestinationReply, type OutsideDestination } from './outsideDestination';
import { listAll, openConnectorSession } from '../services/connectorTools';
import type { AgentSessionConfig, AgentEventListener, PermissionProfile, PermissionReply } from './types';

function resolved(file: string): string {
  const tail: string[] = [];
  let current = path.resolve(file);
  for (;;) {
    try { return path.join(realpathSync(current), ...tail.reverse()); }
    catch { const parent = path.dirname(current); if (parent === current) return path.resolve(file); tail.push(path.basename(current)); current = parent; }
  }
}
function within(parent: string, child: string): boolean {
  const fold = (p: string) => process.platform === 'linux' ? resolved(p) : resolved(p).toLowerCase();
  const rel = path.relative(fold(parent), fold(child));
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const stringOr = (value: unknown, fallback = ''): string => typeof value === 'string' ? value : fallback;

/** File and skill boundaries supplement the shared tool permission map. */
export function claudeToolRefusal(config: AgentSessionConfig, profile: PermissionProfile, tool: string, input: Record<string, unknown>, privateDir: string, richReader = false): string | null {
  const name = claudeToolName(tool);
  if (['bash', 'webfetch', 'websearch', 'task', 'todowrite', 'tool_search'].includes(name) || tool.startsWith('mcp__')) {
    if (['bash', 'webfetch'].includes(name) && profile === 'readOnly') return 'This tool is disabled in Read Only and Plan First.';
    return null;
  }
  const write = tool === 'Write' || tool === 'Edit';
  if (!['Read', 'Glob', 'Grep', 'List', 'Write', 'Edit'].includes(tool)) return 'This tool has no Marginalia permission adapter.';
  if (write && profile === 'readOnly') return 'This turn is read-only. Propose the change without editing.';
  const file = input.file_path ?? input.path ?? config.vaultPath;
  if (typeof file !== 'string') return 'The tool needs a file path.';
  const target = path.resolve(config.vaultPath, file);
  const privateReason = privatePathRefusal(target, config.privatePaths ?? []);
  if (privateReason) return privateReason;
  // Read opens files. Pointing it at a folder would ask for access and then fail, so send it to the folder tool first.
  if (tool === 'Read' && (() => { try { return statSync(target).isDirectory(); } catch { return false; } })()) return `${target} is a folder. To see what it contains, call marginalia_list_folder with this path.`;
  if ((tool === 'Glob' || tool === 'Grep') && config.privatePaths?.length) return 'Use Marginalia’s file search. It leaves private locations out of results.';
  // Claude's built-in Read opens text, PDF and images; for Word, Excel, PowerPoint and email it returns a binary-file error, so send it to the reader that works.
  if (tool === 'Read' && !richReader && !/\.(pdf|png|jpe?g|gif|webp|ipynb)$/i.test(target) && !isPlainText(target)) return `The built-in Read can't open ${path.extname(target) || 'this'} files. Call marginalia_read_file with this path instead; it reads Word, Excel, PowerPoint, Outlook, email and other work files.`;
  // Files the person attached are staged in the session folder; reading them is the point of attaching.
  if (tool === 'Read' && isAttachment(target, config.sessionDir)) return null;
  if (within(privateDir, target) || within(config.sessionDir, target)) return 'Marginalia’s runtime configuration is private.';
  const protectedPaths = protectedPathsFor(config.vaultPath, config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : undefined);
  const protectedReason = write ? writeRefusal(target, protectedPaths) : readRefusal(target, protectedPaths);
  if (protectedReason) return protectedReason;
  if (config.skillAccess?.blockedSkillDirs.some(dir => within(dir, target))) return 'That skill is turned off for this conversation.';
  if (tool === 'Grep' || tool === 'Glob') {
    if (!(tool === 'Glob' && input.pattern === '*') && protectedPaths.configDirs.some(dir => within(target, dir))) return 'Search a specific content folder rather than the vault root, so private settings stay excluded.';
    if (tool === 'Glob' && typeof input.pattern === 'string' && /(?:\.\.|\.obsidian|\.claude)/i.test(input.pattern)) return 'Search patterns may not traverse private configuration folders.';
  }
  if (protectedPaths.configDirs.some(dir => within(dir, target))) return 'Obsidian settings are private in this runtime. Choose a content file.';
  if (!within(config.vaultPath, target) && (profile === 'readOnly' || profile === 'vault')) return 'This access level only uses files inside the vault. To use files outside it, the person can switch to Ask me first and approve the location.';
  return null;
}

export interface ClaudeGuardOptions {
  richReader?: boolean;
  rules?: Record<string, unknown>;
  servers?: Record<string, unknown>;
  conversationApprovals?: Map<string, Set<string>>;
  connectorReadTools?: Set<string>;
  /** OpenCode has already handled the access-level prompt for connector calls. */
  connectorAccessHandled?: boolean;
  delegate?: { invoke(input: Record<string, unknown>): Promise<string>; respond(id: string, reply: PermissionReply): Promise<boolean>; close(): Promise<void> };
}

export async function createClaudeGuard(config: AgentSessionConfig, profile: PermissionProfile, emit: AgentEventListener, options: ClaudeGuardOptions = {}) {
  // process.execPath is Obsidian's Electron binary in the desktop app.
  // Without Node, hooks post straight to this bridge (Claude Code HTTP hooks) and
  // Marginalia's tool servers run in Obsidian's tool host (toolHost.ts).
  const node = analysisNodeExecutable(config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : config.vaultPath);
  if (!node && !activeToolHost()?.ready) throw new Error('Marginalia’s tool connections could not start: Node.js was not found and Obsidian’s built-in tool host is not running. Reload Marginalia, or install Node.js.');

  await mkdir(config.sessionDir, { recursive: true });
  const dir = await mkdtemp(path.join(config.sessionDir, 'claude-guard-'));
  const rules = options.rules || permissionConfigFor(profile, config.vaultPath, config.skillAccess);
  const shellGuard = await claudeShellGuard(config);
  const pluginDir = config.analysisMcpServerPath ? path.dirname(config.analysisMcpServerPath) : undefined;
  const approvedOutside = new Set<string>();
  const conversationApprovals = options.conversationApprovals || new Map<string, Set<string>>();
  const connectorReadTools = options.connectorReadTools ?? new Set<string>();
  if (!options.connectorReadTools) await Promise.all(Object.entries(config.externalMcpServers ?? {}).map(async ([server, source]) => {
    if (config.privatePaths?.length && source.type === 'local') return;
    try {
      const client = await openConnectorSession(source, 6_000);
      try {
        const tools = await listAll<{ name: string; annotations?: { readOnlyHint?: boolean } }>(client, 'tools/list', 'tools');
        for (const tool of tools) if (connectedReadAllowed(tool.name, tool.annotations)) connectorReadTools.add(`mcp__${server}__${tool.name}`);
      } finally { await client.close(); }
    } catch { /* Unknown tools ask before use; a failed metadata check grants nothing. */ }
  }));
  const token = randomBytes(32).toString('hex');
  const pending = new Map<string, (reply: PermissionReply) => void>();
  const redirected = new Map<string, string>();
  const vaultCopyTargets = new Map<string, string>();
  const backedUpOutside = new Set<string>();
  const backedUpRisk = new Set<string>();
  let destinationChoice: OutsideDestination | null = config.outsideDestination ?? null;
  const created = new Set<string>();
  const writes = new Map<string, string>();
  const responses = new Set<ServerResponse>();
  const deny = (reason: string) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
  const server = createServer((req, res) => {
    if (req.headers.origin || req.method !== 'POST' || (req.url !== `/${token}` && req.url !== `/${token}/delegate`)) { res.writeHead(403).end(); return; }
    responses.add(res); res.on('close', () => responses.delete(res));
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 2_000_000) req.destroy(); });
    req.on('end', () => { void (async () => {
      let result: unknown;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed)) throw new Error('Invalid permission hook event.');
        if (req.url === `/${token}/delegate`) {
          if (!options.delegate) throw new Error('No specialist team is configured.');
          try { const text = await options.delegate.invoke(parsed); res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text }] })); }
          catch (error) { if (!res.destroyed) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ isError: true, content: [{ type: 'text', text: (error as Error).message }] })); }
          return;
        }
        const event = {
          tool_name: stringOr(parsed.tool_name),
          tool_input: isRecord(parsed.tool_input) ? parsed.tool_input : {},
          tool_use_id: stringOr(parsed.tool_use_id),
          hook_event_name: stringOr(parsed.hook_event_name),
          agent_id: stringOr(parsed.agent_id),
          agent_type: stringOr(parsed.agent_type),
          session_id: stringOr(parsed.session_id),
        };
        const tool = event.tool_name;
        const input = event.tool_input;
        if (event.hook_event_name === 'PostToolUse') {
          const file = writes.get(event.tool_use_id);
          if (file) { emit({ type: 'fileChanged', path: file, kind: tool === 'Write' ? 'write' : 'edit' }); writes.delete(event.tool_use_id); }
          result = {};
        } else {
          const sharedRead = tool === 'mcp__marginalia__read_file';
          const sharedSearch = ['mcp__marginalia__find_files', 'mcp__marginalia__search_text', 'mcp__marginalia__list_folder'].includes(tool);
          const accessTool = sharedRead ? 'Read' : sharedSearch ? 'List' : tool;
          const accessInput = sharedRead || sharedSearch ? { ...input, file_path: input.path ?? config.vaultPath } : input;
          const checkAccess = () => claudeToolRefusal(config, profile, accessTool, accessInput, dir, sharedRead || options.richReader === true);
          const reason = checkAccess();
          if (reason) result = deny(reason);
          else {
            const write = tool === 'Write' || tool === 'Edit';
            const name = claudeToolName(tool);
            const requestedPath = input.file_path ?? input.path;
            const target = typeof requestedPath === 'string' ? path.resolve(config.vaultPath, requestedPath) : config.vaultPath;
            const outside = ['Read', 'Glob', 'Grep', 'List', 'Write', 'Edit'].includes(accessTool) && !within(config.vaultPath, target);
            const grants = pluginDir && profile === 'askFirst' ? [...readGrantFile(vaultGrantFile(pluginDir)), ...readGrantFile(conversationGrantFile(pluginDir, config.marginaliaSessionId))] : [];
            const granted = grantCovers([...approvedOutside], resolved(target)) || grantCovers(grants, resolved(target));
            const command = stringOr(input.command);
            const subagentType = stringOr(input.subagent_type, 'general-purpose');
            const patterns = name === 'bash' ? [command] : name === 'task' ? [subagentType] : [target, path.relative(config.vaultPath, target)];
            let decision = name === 'tool_search' ? 'allow' : permissionDecision(rules, name, patterns);
            if (decision !== 'deny' && tool.startsWith('mcp__') && !tool.startsWith('mcp__marginalia__') && !tool.startsWith('mcp__marginalia_team__') && !(config.researchPolicy && tool.startsWith('mcp__research__'))) {
              decision = connectorReadTools.has(tool) ? 'allow' : options.connectorAccessHandled ? decision : profile === 'readOnly' ? 'deny' : profile === 'askFirst' || profile === 'vault' ? 'ask' : decision;
            }
            if (name === 'bash') {
              if (profile === 'vault') throw new Error('Vault only does not run commands because commands can reach outside the vault. Choose Ask me first or Full access for this work.');
              if (config.privatePaths?.length) throw new Error('Commands are unavailable because this chat has a hidden drive, file or folder. A script could reach it indirectly. Check Ignored drives and network folders and Private files and folders in Marginalia Settings, then start a new chat. Marginalia’s guarded file and analysis tools still work.');
              await shellGuard(command);
              const checked = withoutAttachmentPaths(command, config.sessionDir, config.vaultPath);
              const privatePaths = [dir, config.sessionDir, ...(pluginDir ? [...PRIVATE_PLUGIN_FILES, ...PRIVATE_PLUGIN_FOLDERS].map((name) => path.join(pluginDir, name)) : [])];
              if (privatePaths.some(file => checked.includes(file) || checked.includes(path.relative(config.vaultPath, file)))) throw new Error('Shell commands cannot read or change Marginalia’s private settings or access files.');
              if (/MARGINALIA_(?:KEEP_ORIGINALS|ORGANIZE_ROOT|ANALYSIS_READ_ONLY)\s*=|(?:unset|env\s+-u)\s+MARGINALIA_/i.test(command)) throw new Error('Only the person may change Marginalia’s protection settings.');
              if (/\.obsidian/i.test(withoutScriptRuns(checked, pluginDir)) && /(?:^|[;&|]\s*)(?:rm|mv|cp|mkdir|rmdir|del|move)\s|(?:writeFile|unlink|rename|truncate)\s*\(/i.test(command)) throw new Error('Shell commands cannot change Obsidian’s settings folder.');
            }
            if (decision === 'deny') throw new Error(`Marginalia’s ${profile} tool policy does not allow ${name}.`);
            // shown: what this call would do, for the card. always: what "Always allow" saves, which must match later calls too.
            const ask = (permission: string, shown: string[], always: string[] = shown) => new Promise<boolean>(resolve => {
              if (always.length && always.every(pattern => conversationApprovals.get(permission)?.has(pattern))) { resolve(true); return; }
              const requestId = randomUUID();
              const expiresAt = Date.now() + 10 * 60_000;
              const timeout = setTimeout(() => { pending.delete(requestId); resolve(false); }, 10 * 60_000);
              pending.set(requestId, reply => {
                clearTimeout(timeout); pending.delete(requestId);
                if (reply === 'always') {
                  const scopes = conversationApprovals.get(permission) || new Set<string>();
                  for (const pattern of always) scopes.add(pattern);
                  conversationApprovals.set(permission, scopes);
                }
                resolve(reply === 'once' || reply === 'always');
              });
              res.once('close', () => pending.get(requestId)?.('reject'));
              emit({ type: 'permissionRequested', requestId, expiresAt, message: `Allow ${permission}?`, permission, patterns: shown, always, ...(event.agent_id ? { subagent: event.agent_type || 'Claude helper' } : {}) });
            });
            const chooseDestination = (file: string) => new Promise<OutsideDestination | null>(resolve => {
              const requestId = randomUUID();
              const expiresAt = Date.now() + 10 * 60_000;
              const timeout = setTimeout(() => { pending.delete(requestId); resolve(null); }, 10 * 60_000);
              pending.set(requestId, reply => {
                clearTimeout(timeout); pending.delete(requestId);
                const choice = parseDestinationReply(reply);
                if (choice && choice.scope !== 'once') {
                  destinationChoice = choice.destination;
                  config.outsideDestination = choice.destination;
                }
                resolve(choice?.destination ?? null);
              });
              res.once('close', () => pending.get(requestId)?.('reject'));
              emit({ type: 'permissionRequested', requestId, expiresAt, permission: 'outside_edit_destination', patterns: [file], always: [], message: 'Choose where to save this outside-file change.', ...(event.agent_id ? { subagent: event.agent_type || 'Claude helper' } : {}) });
            });
            let allowed = true;
            if (outside && !granted && profile !== 'fullComputer') {
              allowed = profile !== 'readOnly' && await ask('external_directory', [target]);
              if (allowed) {
                let scope = resolved(target);
                try { if (statSync(scope).isDirectory()) scope = path.join(scope, '*'); } catch { /* The tool reports a missing path. */ }
                approvedOutside.add(scope);
                if (pluginDir) { recordConversationGrant(pluginDir, config.marginaliaSessionId, 'external_directory', [scope]); recordShortConversationGrant(pluginDir, config.marginaliaSessionId, 'external_directory', [scope]); }
              }
            }
            if (allowed && (decision === 'ask' || (name === 'task' && config.agentTeam?.decision === 'ask'))) {
              const shown = name === 'bash' ? [command] : name === 'task' ? [subagentType] : tool.startsWith('mcp__') ? [JSON.stringify(input)] : [target];
              // A Marginalia or connector tool's input (a whole movie spec, say) never repeats, so its standing rule is the tool, as in OpenCode.
              allowed = await ask(name, shown, tool.startsWith('mcp__') ? ['*'] : shown);
            }
            // A shell command can run another program or write to paths the
            // host cannot enumerate. Give it a separate, once-only review.
            if (allowed && name === 'bash') allowed = await ask('unbounded_command', [command], []);
            if (allowed && tool === 'mcp__marginalia__run_python' && Array.isArray(input.databases) && input.databases.length > 0) {
              const databases = input.databases.filter((value: unknown): value is string => typeof value === 'string');
              if (databases.length !== input.databases.length) throw new Error('Database names must be text.');
              allowed = await ask('risky_database_change', databases, []);
            }
            if (allowed && tool.startsWith('mcp__') && !tool.startsWith('mcp__marginalia__') && !tool.startsWith('mcp__marginalia_team__') && !(config.researchPolicy && tool.startsWith('mcp__research__')) && !connectorReadTools.has(tool)) {
              allowed = await ask('risky_connected_action', [tool, JSON.stringify(input)], []);
            }
            let destination: OutsideDestination | null = null;
            if (allowed && outside && write) {
              destination = destinationChoice ?? await chooseDestination(target);
              allowed = destination !== null;
            }
            let riskReason: string | null = null;
            if (allowed && write && existsSync(target)) {
              if (tool === 'Write' && (statSync(target).size > 1_000_000 || (typeof input.content === 'string' && input.content.length > 1_000_000))) {
                riskReason = 'This replaces a file larger than 1 MB or writes more than 1 MB at once.';
              } else if (tool === 'Edit') {
                const size = statSync(target).size;
                if (size > 1_000_000) riskReason = 'This changes a file larger than 1 MB.';
                else if (input.replace_all === true && typeof input.old_string === 'string' && input.old_string && (await readFile(target, 'utf8')).split(input.old_string).length - 1 > 10) riskReason = 'This replaces the same text in more than 10 places.';
              }
              if (riskReason) allowed = await ask('risky_file_change', [target, riskReason], []);
            }
            if (!allowed) result = deny('The person did not approve this action.');
            else {
              // Recheck after approval; links or settings may have changed while waiting.
              const refusal = checkAccess();
              if (refusal) result = deny(refusal);
              else {
                const updated = { ...input };
                if (tool === 'Bash' || name === 'task') updated.run_in_background = false;
                if (tool === 'Agent' || tool === 'Task') delete updated.model;
                if (tool.startsWith('mcp__marginalia__')) updated.__marginalia_session = `claude:${event.session_id || config.marginaliaSessionId}:${event.agent_id || 'coordinator'}`;
                if (write) {
                  if (typeof input.file_path !== 'string') throw new Error('The tool needs a file path.');
                  const original = path.resolve(config.vaultPath, input.file_path);
                  let target = outside && destination === 'vault_copy' ? vaultCopyTargets.get(original) || original : redirected.get(original) || original;
                  if (riskReason && destination !== 'vault_copy' && !backedUpRisk.has(original)) {
                    const backup = nextAgentBackupPath(config.vaultPath, original);
                    const backupRefusal = privatePathRefusal(backup, config.privatePaths ?? []);
                    if (backupRefusal) throw new Error(backupRefusal);
                    await mkdir(path.dirname(backup), { recursive: true });
                    await copyFile(original, backup);
                    backedUpRisk.add(original);
                  }
                  if (outside && destination === 'vault_copy' && !vaultCopyTargets.has(original)) {
                    target = nextOutsideCopyPath(config.vaultPath, original);
                    const copyRefusal = claudeToolRefusal(config, profile, tool, { ...input, file_path: target }, dir);
                    if (copyRefusal) throw new Error(copyRefusal);
                    await mkdir(path.dirname(target), { recursive: true });
                    if (existsSync(original)) await copyFile(original, target);
                    vaultCopyTargets.set(original, target);
                    created.add(target);
                  }
                  if (outside && destination === 'original' && existsSync(original) && !backedUpOutside.has(original)) {
                    const backup = nextOutsideBackupPath(config.vaultPath, original);
                    const backupRefusal = privatePathRefusal(backup, config.privatePaths ?? []);
                    if (backupRefusal) throw new Error(backupRefusal);
                    await mkdir(path.dirname(backup), { recursive: true });
                    await copyFile(original, backup);
                    backedUpOutside.add(original);
                  }
                  if (!(outside && destination === 'original') && destination !== 'vault_copy' && config.keepOriginals !== false && isKeptDocument(original) && existsSync(original) && !created.has(original) && !redirected.has(original)) {
                    target = nextVersionPath(original);
                    if (tool === 'Edit') await copyFile(original, target);
                    redirected.set(original, target);
                  }
                  if (destination !== 'vault_copy' && config.organizeFiles !== false && tool === 'Write' && !redirected.has(original)) target = organizedPath(target, config.vaultPath, existsSync) || target;
                  const finalRefusal = claudeToolRefusal(config, profile, tool, { ...input, file_path: target }, dir);
                  if (finalRefusal) throw new Error(finalRefusal);
                  await mkdir(path.dirname(target), { recursive: true });
                  if (!existsSync(target)) created.add(target);
                  updated.file_path = target;
                  writes.set(event.tool_use_id, target);
                }
                result = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: updated } };
              }
            }
          }
        }
      } catch (error) { result = deny(`Marginalia could not verify this action: ${(error as Error).message}`); }
      if (!res.destroyed) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    })(); });
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 30000;
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()); }).catch(async error => { await rm(dir, { recursive: true, force: true }); throw error; });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start the Claude permission bridge.');
  const hook = path.join(dir, 'hook.cjs');
  await writeFile(hook, `const http=require('http');let input='';process.stdin.on('data',c=>input+=c);process.stdin.on('end',()=>{const r=http.request({hostname:'127.0.0.1',port:${address.port},path:'/${token}',method:'POST'},s=>{let body='';s.on('data',c=>body+=c);s.on('end',()=>process.stdout.write(body))});r.on('error',()=>{process.stderr.write('Marginalia approval bridge is unavailable');process.exitCode=2});r.end(input)});`, { mode: 0o600 }).catch(async error => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
    throw error;
  });
  const quote = (s: string) => process.platform === 'win32' ? `"${s.replace(/"/g, '""')}"` : `'${s.replace(/'/g, `'\\''`)}'`;
  // With Node: the command hook (any Claude Code version). Without: an HTTP hook to the same
  // bridge (Claude Code 2.1+), failing closed like the command hook's exit code 2.
  const hookEntry = (timeout: number) => node
    ? { type: 'command', command: `${quote(node)} ${quote(hook)}`, timeout }
    : { type: 'http', url: `http://127.0.0.1:${address.port}/${token}`, timeout, onFailure: 'block' };
  const settings = { hooks: { PreToolUse: [{ matcher: '.*', hooks: [hookEntry(660)] }], PostToolUse: [{ matcher: 'Write|Edit', hooks: [hookEntry(10)] }] } };
  return {
    endpoint: `http://127.0.0.1:${address.port}/${token}`,
    directory: dir,
    hasPending: (id: string): boolean => pending.has(id),
    /** The Codex host bridge uses the same checks as vendor PreToolUse hooks. */
    check: (event: Record<string, unknown>): Promise<any> => new Promise((resolve, reject) => {
      const req = request({hostname:'127.0.0.1',port:address.port,path:`/${token}`,method:'POST'}, response => {
        let body='';response.on('data', chunk => {body+=chunk;if(body.length>2000000)req.destroy(new Error('Guard response too large.'));});
        response.on('end',()=>{try{if(response.statusCode!==200)throw new Error('Permission bridge refused the request.');resolve(JSON.parse(body));}catch(error){reject(error instanceof Error ? error : new Error('Invalid permission bridge response.'));}});
      });
      req.setTimeout(660000,()=>req.destroy(new Error('Permission request timed out.')));req.on('error',(error: Error)=>reject(error));req.end(JSON.stringify(event));
    }),
    settings,
    async addTeamServer(servers: Record<string, unknown>) {
      if (!options.delegate || !config.agentTeam) return;
      const file = path.join(dir, 'team-mcp.cjs');
      await writeFile(file, teamMcpSource(`http://127.0.0.1:${address.port}/${token}/delegate`, config.agentTeam.agents.map(agentRuntimeName)), { mode: 0o600 });
      servers.marginalia_team = { type: 'stdio', timeout: 3660000, command: node ?? 'node', args: [file], env: { ELECTRON_RUN_AS_NODE: '1' } };
    },
    respond: (id: string, reply: PermissionReply) => { const answer = pending.get(id); if (answer) answer(reply); else void options.delegate?.respond(id, reply); },
    close: async () => {
      await options.delegate?.close();
      for (const resolve of pending.values()) resolve('reject');
      for (const response of responses) response.destroy();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}
