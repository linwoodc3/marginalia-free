import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { request } from 'node:http';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// PDF, Word, Excel and PowerPoint must read out of the box: no Node.js
// installed, no Python, no shell. In Obsidian, Marginalia runs doc-tools and
// its tool servers on Obsidian's own Node (Electron utility processes) and
// agents reach the tool server over localhost (toolHost.ts). Here a forked
// Node with a parentPort stands in for the utility process; PATH is empty and
// any attempt to start doc-tools as a separate process fails the test.

const root = await mkdtemp(path.join(tmpdir(), 'marginalia-built-in-node-'));
const vault = path.join(root, 'vault');
const plugin = path.join(vault, '.obsidian', 'plugins', 'marginalia');
const files = path.join(vault, 'Files');
await mkdir(plugin, { recursive: true }); await mkdir(files, { recursive: true });
const docTools = path.join(plugin, 'doc-tools.cjs');
const server = path.join(plugin, 'marginalia-analysis-mcp.cjs');
const shim = path.join(plugin, 'marginalia-tool-shim.cjs');
const bundle = path.join(root, 'host.cjs');
const preload = path.join(root, 'utility-preload.cjs');
const loader = { '.py': 'text', '.txt': 'text', '.ttf': 'base64' };
const meta = { define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' }, banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' } };
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader, logLevel: 'silent', ...meta });
await esbuild.build({ entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: server, loader, logLevel: 'silent', ...meta });
await esbuild.build({ entryPoints: [path.resolve('src/agent/toolHostShim.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: shim, logLevel: 'silent' });
await esbuild.build({ stdin: { contents: "export * from './src/agent/toolHost'; export * from './src/agent/docToolsRun'; export { utilityDocToolsRunner } from './src/agent/docToolsUtility';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'silent', loader });
const { ToolHost, hostOpenCodeConfig, hostClaudeServers, isHostableSpec, runInProcess, utilityDocToolsRunner } = createRequire(import.meta.url)(bundle);
await copyFile(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), path.join(plugin, 'pdf.worker.mjs'));
await mkdir(path.join(plugin, 'fonts', 'Roboto'), { recursive: true });
for (const f of ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Italic.ttf', 'Roboto-MediumItalic.ttf']) await copyFile(path.resolve('node_modules/pdfmake/fonts/Roboto', f), path.join(plugin, 'fonts', 'Roboto', f));

// Fixtures (test setup only uses this Node to write them).
const make = async (command, args) => { const a = path.join(root, `${command}-args.json`); await writeFile(a, JSON.stringify(args)); execFileSync(process.execPath, [docTools, command, a]); };
await make('docx-write', { outputPath: path.join(files, 'proposal.docx'), markdown: '# Office move\n\nRiverside costs $468,000 a year.' });
await make('xlsx-write', { outputPath: path.join(files, 'budget.xlsx'), sheets: [{ name: 'Costs', rows: [['Option', 'Rent'], ['Riverside', 468000]] }] });
await make('pptx-write', { outputPath: path.join(files, 'deck.pptx'), title: 'Deck', slides: [{ title: 'Decision', bullets: ['Approve by 15 March'], notes: 'speaker note' }] });
await make('pdf-write', { outputPath: path.join(files, 'memo.pdf'), title: 'Memo', paragraphs: ['Fit-out takes ten weeks.'] });

// What an Electron utility process gives a script: process.parentPort. Starting
// doc-tools as a separate process is refused, as it would fail in Obsidian.
// Like a Windows utility process (seen live 2026-12-08): process.stdin cannot be replaced,
// and the real one has nothing behind it. Every hosted server here must work regardless.
await writeFile(preload, `
Object.defineProperty(process, 'stdin', { configurable: false, enumerable: true, get() { throw new Error('a hosted server read the real process.stdin'); } });
const { EventEmitter } = require('events');
const port = new EventEmitter();
process.on('message', (m) => port.emit('message', { data: m }));
process.parentPort = { on: (e, f) => port.on(e, f), once: (e, f) => port.once(e, f), postMessage: (m) => process.send(m) };
const cp = require('child_process');
for (const k of ['spawn', 'execFile', 'fork', 'exec', 'spawnSync', 'execFileSync']) {
  const original = cp[k];
  cp[k] = function (...a) { if (JSON.stringify(a).includes('doc-tools')) throw new Error('doc-tools was started as a separate process'); return original.apply(this, a); };
}
`);
const forks = [];
const fakeUtility = {
  fork(modulePath, args = [], options = {}) {
    const child = fork(modulePath, args, { env: { ...(options.env ?? process.env), PATH: '' }, cwd: options.cwd, execArgv: ['--require', preload], stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    forks.push(child);
    return {
      stdout: child.stdout, stderr: child.stderr,
      postMessage: (m) => child.send(m),
      kill: () => child.kill(),
      on(event, listener) { child.on(event, event === 'exit' ? (code) => listener(code ?? 0) : listener); return this; },
      once(event, listener) { child.once(event, event === 'exit' ? (code) => listener(code ?? 0) : listener); return this; },
    };
  },
};

const host = new ToolHost(fakeUtility, shim);
await host.start();
// Windows will not remove a folder a running program still uses: wait for each to exit first.
test.after(async () => {
  host.stop();
  await Promise.all(forks.map((c) => (c.exitCode !== null || c.signalCode !== null ? null : new Promise((resolve) => { c.once('exit', resolve); c.kill(); }))));
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function post(url, headers, body, extra = {}) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = request({ hostname: u.hostname, port: u.port, path: u.pathname, method: extra.method ?? 'POST', headers: { 'Content-Type': 'application/json', ...headers, ...(extra.headers ?? {}) } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('doc-tools runs in-process: returns results and errors, never exits or prints', async () => {
  const docx = await runInProcess(docTools, 'docx-read', { inputPath: path.join(files, 'proposal.docx') });
  assert.equal(docx.ok, true);
  assert.match(String(docx.text), /Riverside costs \$468,000/);
  const unknown = await runInProcess(docTools, 'no-such-command', {});
  assert.equal(unknown.ok, false);
  assert.match(String(unknown.error), /Unknown subcommand/);
  const missing = await runInProcess(docTools, 'pdf-read', { inputPath: path.join(files, 'nope.pdf') });
  assert.equal(missing.ok, false);
});

test('Obsidian window: doc-tools runs in a utility process with no Node on PATH', async () => {
  const run = utilityDocToolsRunner(fakeUtility, 60_000);
  const sheet = await run(docTools, 'xlsx-read', { inputPath: path.join(files, 'budget.xlsx') });
  assert.equal(sheet.ok, true);
  assert.deepEqual(sheet.sheets[0].rows[1], ['Riverside', '468000']);
  const pdf = await run(docTools, 'pdf-read', { inputPath: path.join(files, 'memo.pdf') });
  assert.equal(pdf.ok, true);
  assert.match(String(pdf.text), /Fit-out takes ten weeks/);
});

test('only Marginalia\'s own servers are hosted', () => {
  assert.equal(isHostableSpec({ command: 'node', args: [server] }), true);
  assert.equal(isHostableSpec({ command: '/usr/local/bin/node', args: ['/x/codex-tools.cjs', 'marginalia'] }), true);
  assert.equal(isHostableSpec({ command: 'node', args: ['/x/someone-elses-server.js'] }), false);
  assert.equal(isHostableSpec({ command: 'python', args: [server] }), false);
  const servers = hostClaudeServers({ github: { type: 'stdio', command: 'npx', args: ['github-mcp'] }, team: { type: 'stdio', command: 'node', args: ['/s/team-mcp.cjs'], timeout: 5 } }, host);
  assert.equal(servers.github.type, 'stdio');
  assert.equal(servers.team.type, 'http');
  assert.equal(servers.team.timeout, 5);
  assert.match(servers.team.url, /^http:\/\/127\.0\.0\.1:\d+\/mcp\/[0-9a-f]{24}$/);
});

test('agent reads PDF, Word, Excel and PowerPoint over the hosted tool server', async () => {
  const config = JSON.stringify({ mcp: {
    marginalia: { type: 'local', enabled: true, command: ['node', server], timeout: 3_660_000, environment: { MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0' } },
    other: { type: 'local', command: ['npx', 'something'] },
  } });
  const rewritten = JSON.parse(hostOpenCodeConfig(config, host));
  const remote = rewritten.mcp.marginalia;
  assert.equal(remote.type, 'remote');
  assert.equal(remote.oauth, false);
  assert.equal(remote.timeout, 3_660_000);
  assert.equal(rewritten.mcp.other.type, 'local');
  const { url, headers } = remote;

  // Refusals: no token, a browser page, a rebinding Host, a GET stream.
  assert.equal((await post(url, {}, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 401);
  assert.equal((await post(url, { ...headers, Origin: 'https://evil.example' }, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 403);
  assert.equal((await post(url, { ...headers, Host: `evil.example:${new URL(url).port}` }, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 403);
  assert.equal((await post(url, headers, undefined, { method: 'GET' })).status, 405);

  const init = await post(url, headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.serverInfo.name, 'marginalia-analysis');
  assert.equal((await post(url, headers, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const list = await post(url, headers, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.ok(list.body.result.tools.some((t) => t.name === 'read_file'));

  const read = async (id, file, extra = {}) => {
    const reply = await post(url, headers, { jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'read_file', arguments: { path: `Files/${file}`, ...extra } } });
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    assert.equal(reply.body.id, id);
    return JSON.parse(reply.body.result.content[0].text);
  };
  const [docx, xlsx, pptx, pdf] = await Promise.all([read(3, 'proposal.docx'), read(4, 'budget.xlsx'), read(5, 'deck.pptx'), read(6, 'memo.pdf')]);
  assert.equal(docx.ok, true, JSON.stringify(docx)); assert.match(docx.text, /Riverside costs \$468,000/);
  assert.equal(xlsx.ok, true, JSON.stringify(xlsx)); assert.match(xlsx.text, /Riverside/);
  assert.equal(pptx.ok, true, JSON.stringify(pptx)); assert.match(pptx.text, /Approve by 15 March/);
  assert.equal(pdf.ok, true, JSON.stringify(pdf)); assert.match(pdf.text, /Fit-out takes ten weeks/);

  const formulas = await read(7, 'budget.xlsx', { detail: 'formulas' });
  assert.equal(formulas.ok, true, JSON.stringify(formulas));
  assert.match(formulas.data, /468000/);
  const wrongDetail = await read(8, 'memo.pdf', { detail: 'formulas' });
  assert.equal(wrongDetail.ok, false);

  // The server stops (idle or closed); the next call starts it again and replays the handshake.
  assert.equal((await post(url, headers, undefined, { method: 'DELETE' })).status, 200);
  await new Promise((r) => setTimeout(r, 300));
  const again = await read(9, 'deck.pptx');
  assert.equal(again.ok, true);
  assert.equal(host.status().running, 1);
});

test('LibreOffice files (ODT, ODS, ODP, and .docx saved by LibreOffice) read the same way, no LibreOffice needed', async () => {
  // Real files made with LibreOffice 2026-12-01 (test/fixtures/libreoffice); Marginalia never runs LibreOffice.
  const fixtures = path.resolve('test/fixtures/libreoffice');
  const config = JSON.stringify({ mcp: { marginalia: { type: 'local', command: ['node', server], environment: { MARGINALIA_ANALYSIS_WORKSPACE: fixtures, MARGINALIA_ANALYSIS_PYTHON: '0' } } } });
  const { url, headers } = JSON.parse(hostOpenCodeConfig(config, host)).mcp.marginalia;
  await post(url, headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  const read = async (id, file, extra = {}) => {
    const reply = await post(url, headers, { jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'read_file', arguments: { path: file, ...extra } } });
    return JSON.parse(reply.body.result.content[0].text);
  };
  const [odt, ods, odp, docx] = await Promise.all([read(2, 'proposal.odt'), read(3, 'budget.ods'), read(4, 'deck.odp'), read(5, 'saved-by-libreoffice.docx')]);
  assert.equal(odt.ok, true, JSON.stringify(odt)); assert.match(odt.text, /Riverside costs \$468,000/);
  assert.equal(ods.ok, true, JSON.stringify(ods)); assert.match(ods.text, /Riverside\s+468000/);
  assert.equal(odp.ok, true, JSON.stringify(odp)); assert.match(odp.text, /Approve by 15 March/);
  assert.equal(docx.ok, true, JSON.stringify(docx)); assert.match(docx.text, /Riverside costs \$468,000/);
  const formulas = await read(6, 'budget.ods', { detail: 'formulas' });
  assert.equal(formulas.ok, true, JSON.stringify(formulas));
});

test('agent creates Word, Excel, PowerPoint and PDF files with no Node, and never overwrites an existing one', async () => {
  const config = JSON.stringify({ mcp: { marginalia: { type: 'local', command: ['node', server], environment: { MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0' } } } });
  const { url, headers } = JSON.parse(hostOpenCodeConfig(config, host)).mcp.marginalia;
  await post(url, headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  const call = async (id, name, args) => JSON.parse((await post(url, headers, { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })).body.result.content[0].text);
  const made = await Promise.all([
    call(2, 'make_document', { path: 'Out/memo.docx', markdown: '# Memo\n\nThe move starts in **March**.\n\n| Item | Cost |\n|---|---|\n| Rent | 468000 |' }),
    call(3, 'make_document', { path: 'Out/costs.xlsx', sheets: [{ name: 'Costs', rows: [['Item', 'Cost'], ['Rent', 468000]] }] }),
    call(4, 'make_document', { path: 'Out/deck.pptx', title: 'Office move', slides: [{ title: 'Ask', bullets: ['Approve by 15 March'], notes: 'say it plainly' }] }),
    call(5, 'make_document', { path: 'Out/memo.pdf', title: 'Memo', markdown: 'Fit-out takes ten weeks.' }),
  ]);
  for (const m of made) assert.equal(m.ok, true, JSON.stringify(m));
  const back = await Promise.all(made.map((m, i) => call(10 + i, 'read_file', { path: m.path })));
  assert.match(back[0].text, /The move starts in March/);
  assert.match(back[1].text, /Rent\t468000/);
  assert.match(back[2].text, /Approve by 15 March/);
  assert.match(back[3].text, /Fit-out takes ten weeks/);
  const again = await call(20, 'make_document', { path: 'Out/memo.docx', markdown: 'Second draft.' });
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.notEqual(again.path, made[0].path, 'an existing document must be kept, not overwritten');
  assert.match((await call(21, 'read_file', { path: made[0].path })).text, /The move starts in March/);
  const bad = await call(22, 'make_document', { path: 'Out/notes.txt', markdown: 'x' });
  assert.equal(bad.ok, false);
  const ro = JSON.parse(hostOpenCodeConfig(JSON.stringify({ mcp: { marginalia: { type: 'local', command: ['node', server], environment: { MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0', MARGINALIA_ANALYSIS_READ_ONLY: '1' } } } }), host)).mcp.marginalia;
  await post(ro.url, ro.headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  const refused = JSON.parse((await post(ro.url, ro.headers, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'make_document', arguments: { path: 'Out/x.docx', markdown: 'x' } } })).body.result.content[0].text);
  assert.equal(refused.ok, false);
});

test('doc_tool runs any document command with no Node, keeps files in the vault, and respects Read Only', async () => {
  const start = async (extra = {}) => {
    const { url, headers } = JSON.parse(hostOpenCodeConfig(JSON.stringify({ mcp: { marginalia: { type: 'local', command: ['node', server], environment: { MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0', ...extra } } } }), host)).mcp.marginalia;
    await post(url, headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    let id = 2;
    return async (args) => JSON.parse((await post(url, headers, { jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name: 'doc_tool', arguments: args } })).body.result.content[0].text);
  };
  const call = await start();
  const wrote = await call({ command: 'csv-write', args: { outputPath: 'Out/people.csv', rows: [['Name', 'Team'], ['Maya', 'Policy']] } });
  assert.equal(wrote.ok, true, JSON.stringify(wrote));
  const read = await call({ command: 'csv-read', args: { inputPath: 'Out/people.csv' } });
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.match(JSON.stringify(read), /Maya/);
  const rich = await call({ command: 'xlsx-read-rich', args: { inputPath: 'Files/budget.xlsx' } });
  assert.equal(rich.ok, true, JSON.stringify(rich));
  const again = await call({ command: 'csv-write', args: { outputPath: 'Out/people.csv', rows: [['Name'], ['Ana']] } });
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.match(JSON.stringify(again), /savedAsNewVersion|new version/i, 'an existing file is kept, not overwritten');
  const outside = await call({ command: 'csv-write', args: { outputPath: '/tmp/escape.csv', rows: [['x']] } });
  assert.equal(outside.ok, false);
  const ro = await start({ MARGINALIA_ANALYSIS_READ_ONLY: '1' });
  assert.equal((await ro({ command: 'csv-write', args: { outputPath: 'Out/x.csv', rows: [['x']] } })).ok, false);
  assert.equal((await ro({ command: 'csv-read', args: { inputPath: 'Out/people.csv' } })).ok, true);
});

// Seen live on Windows: a hosted server crashed while loading and every engine saw only
// "Node.js v24.x". The reason must reach the agent and Marginalia's error report.
test('a hosted server that crashes on load reports the real error to the agent and the error report', async () => {
  const crashDir = path.join(root, 'crash'); await mkdir(crashDir, { recursive: true });
  const crashing = path.join(crashDir, 'codex-tools.cjs');
  await writeFile(crashing, "const settings = undefined;\nsettings.load();\n");
  const crashes = [];
  const crashHost = new ToolHost(fakeUtility, shim, (server, reason, tail) => crashes.push({ server, reason, tail }));
  await crashHost.start();
  try {
    const hosted = crashHost.register({ command: 'node', args: [crashing, 'marginalia'] });
    const reply = await post(hosted.url, hosted.headers, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    const message = reply.body?.error?.message ?? '';
    assert.match(message, /tool server stopped \(exit code 1\): TypeError: Cannot read properties of undefined/);
    assert.doesNotMatch(message, /: Node\.js v\d/);
    assert.equal(crashes.length, 1);
    assert.equal(crashes[0].server, 'codex-tools');
    assert.match(crashes[0].tail, /TypeError/);
  } finally { crashHost.stop(); }
});
