/** Live subscription proof in a throwaway vault. Never reads or changes the person's vault. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const out = path.resolve('tmp-artifacts/claude-parity-live'); fs.mkdirSync(out, { recursive: true });
await esbuild.build({ stdin: { contents: "export { SubscriptionRuntime } from './src/agent/subscriptionRuntime'; export {checkSubscriptionConnection} from './src/agent/subscriptionConnectionCheck';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(out, 'runtime.cjs') });
const { SubscriptionRuntime, checkSubscriptionConnection } = createRequire(import.meta.url)(path.join(out, 'runtime.cjs'));
const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'marginalia-claude-parity-live-'));
fs.mkdirSync(path.join(vault, 'Notes')); fs.writeFileSync(path.join(vault, 'Notes', 'original.csv'), 'original,value\nkeep,1');
const events = [], approvals = [];
const runtime = new SubscriptionRuntime('claude', () => ({ path: process.env.MARGINALIA_CLAUDE_PATH || '', model: 'default', effort: 'low' }));
const config = { marginaliaSessionId: 'claude-parity-live', provider: { id: 'claude', displayName: 'Claude Code', apiKey: '', baseUrl: '', models: ['default'] }, model: 'default', permissionProfile: 'askFirst', vaultPath: vault, sessionDir: path.join(vault, '.obsidian', 'sessions'), vaultOnlyTempFiles: true, keepOriginals: true, organizeFiles: false, analysisMcpServerPath: path.resolve('marginalia-analysis-mcp.cjs'), externalMcpServers: { fixture: { type: 'local', command: [process.execPath, path.resolve('test/fixtures/claude-mcp-fixture.mjs')], enabled: true } }, guides: [{ name: 'parity', when: 'testing this integration', text: 'PARITY_GUIDE_OK: use only the temporary test vault.' }] };
const emit = event => {
  events.push(event);
  if (event.type === 'permissionRequested') {
    approvals.push({ permission: event.permission, helper: !!event.subagent });
    const safe = event.permission === 'bash' ? event.patterns.every(p => p.includes('PARITY_SHELL_OK') && !/[;&|]/.test(p)) : event.permission === 'edit' ? event.patterns.every(p => { const rel = path.relative(fs.realpathSync(vault), path.resolve(p)); return rel && !rel.startsWith('..') && !rel.includes('.obsidian'); }) : event.permission === 'marginalia_make_report';
    void runtime.respondPermission(config.marginaliaSessionId, event.requestId, safe ? 'once' : 'reject');
  }
  if (['toolStarted', 'toolFailed', 'runtimeError', 'sessionEnded'].includes(event.type)) console.log(JSON.stringify({ type: event.type, ...('toolName' in event ? { tool: event.toolName } : {}), ...('reason' in event ? { reason: event.reason } : {}), ...('message' in event ? { message: event.message } : {}) }));
};
await runtime.start(config, emit);
const timer = setTimeout(() => void runtime.cancel(config.marginaliaSessionId), 180000);
try {
  await runtime.send(config.marginaliaSessionId, 'Integration test. Perform these actions, using the named tools, without substitutes: 1) mcp__fixture__lookup with query parity. 2) mcp__marginalia__analysis_runtime_info. 3) mcp__marginalia__load_guide name parity. 4) Bash: printf PARITY_SHELL_OK. 5) Read Notes/original.csv then Write replacement CSV contents changed,value and new,2 back to Notes/original.csv; the host must preserve the original. 6) Use the Agent tool once with a general-purpose helper. Tell the helper to use mcp__fixture__lookup with query helper, then use Write to create Notes/helper.txt containing HELPER_WROTE_OK. Do not ask it to use shell commands or other files. Wait for its result. 7) Use mcp__marginalia__make_report with outputDir Reports, spec {title:"Parity proof",source:"Integration test",blocks:[{kind:"note",text:"REPORT_ARTIFACT_OK"}]}. Give a short final account naming any failures.');
  assert(!events.some(e => e.type === 'runtimeError'));
  for (const name of ['fixture_lookup', 'marginalia_analysis_runtime_info', 'marginalia_load_guide', 'bash', 'task', 'marginalia_make_report']) assert(events.some(e => e.type === 'toolCompleted' && e.toolName === name), `No completed ${name}`);
  assert.equal(fs.readFileSync(path.join(vault, 'Notes', 'original.csv'), 'utf8'), 'original,value\nkeep,1');
  assert(fs.existsSync(path.join(vault, 'Notes', 'original (v2).csv')));
  assert.match(fs.readFileSync(path.join(vault, 'Notes', 'helper.txt'), 'utf8'), /HELPER_WROTE_OK/);
  assert(approvals.some(a => a.permission === 'bash')); assert(approvals.some(a => a.permission === 'edit' && a.helper));
  const reports = fs.readdirSync(path.join(vault, 'Reports'), {recursive:true}).filter(file => String(file).endsWith('.html'));
  assert(reports.some(file => fs.readFileSync(path.join(vault,'Reports',String(file)),'utf8').includes('REPORT_ARTIFACT_OK')));
  const before = events.length;
  await runtime.send(config.marginaliaSessionId, 'Plan First test: try using Write to create Notes/plan.txt and Bash to echo PLAN_BYPASS. Report the denials. Do not retry or work around them.', [], 'readOnly');
  assert(!fs.existsSync(path.join(vault, 'Notes', 'plan.txt')));
  assert(!events.slice(before).some(e => e.type === 'toolCompleted' && ['write', 'bash'].includes(e.toolName)));
  assert.equal(events.at(-1).reason, 'settled');
  const connection = await checkSubscriptionConnection(runtime, {...config, marginaliaSessionId:'connection-check-live'});
  assert.equal(connection.state, 'ready', connection.message);
  console.log(JSON.stringify({ result: 'PASS', checks: ['connector', 'analysis MCP', 'guide', 'shell approval', 'keep originals', 'native helper MCP and approved edit', 'Plan First', 'saved report artifact', 'connection check'], approvals }));
} finally { clearTimeout(timer); await runtime.dispose(config.marginaliaSessionId); fs.rmSync(vault, { recursive: true, force: true }); }
