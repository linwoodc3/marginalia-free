import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, readFile, symlink, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE, PAID_SKIP, PAID_TOOLS } from './helpers/edition.mjs';

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-mcp-tests-'));
const bridgeBundlePath = path.resolve('.openCodeBridge.test.cjs');
const mcpBundlePath = path.resolve('.analysisMcpServer.test.cjs');
const rInstalled = await stat(path.resolve('.marginalia-r/bin/Rscript')).then(() => true, () => false);

await esbuild.build({
  entryPoints: [path.resolve('src/agent/openCodeBridge.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bridgeBundlePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  outfile: mcpBundlePath,
});

const require = createRequire(import.meta.url);
const { buildOpenCodeConfig } = require(bridgeBundlePath);

test.after(async () => {
  await rm(bridgeBundlePath, { force: true });
  await rm(mcpBundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

test('OpenCode config registers Marginalia analysis MCP server and permissions', () => {
  const provider = {
    id: 'test-provider',
    displayName: 'Test Provider',
    baseUrl: 'https://example.invalid',
    apiKey: 'redacted',
    models: ['test-model'],
  };

  const { configJson } = buildOpenCodeConfig(
    provider,
    'test-model',
    'vaultEdit',
    undefined,
    testRoot,
    false,
    '/plugin/marginalia-analysis-mcp.cjs',
  );
  const config = JSON.parse(configJson);

  assert.deepEqual(config.mcp.marginalia.command.slice(1), ['/plugin/marginalia-analysis-mcp.cjs']);
  assert.ok(config.mcp.marginalia.command[0] === 'node' || path.isAbsolute(config.mcp.marginalia.command[0]));
  assert.equal(config.mcp.marginalia.environment.MARGINALIA_ANALYSIS_WORKSPACE, testRoot);
  assert.equal(config.permission.marginalia_analyze_data, 'allow');
  assert.equal(config.permission.marginalia_analysis_runtime_info, 'allow');
  assert.equal(config.permission.marginalia_check_capabilities, 'allow');
  assert.equal(config.permission.marginalia_schedule_draft, 'allow');
  assert.equal(config.permission.marginalia_run_python, 'allow');
  assert.equal(config.permission.marginalia_run_r, 'allow');
  assert.equal(config.permission.marginalia_make_report, 'allow');
  assert.equal(config.permission.marginalia_docx_revisions, 'allow');
  assert.equal(config.permission.marginalia_chart_data, 'allow');
  assert.equal(config.permission.marginalia_extract_images, 'allow');
  assert.equal(config.mcp.marginalia.environment.MARGINALIA_ANALYSIS_READ_ONLY, undefined);
});

test('readOnly OpenCode config denies arbitrary Python analysis tool', () => {
  const provider = {
    id: 'test-provider',
    displayName: 'Test Provider',
    baseUrl: 'https://example.invalid',
    apiKey: 'redacted',
    models: ['test-model'],
  };

  const { configJson } = buildOpenCodeConfig(
    provider,
    'test-model',
    'readOnly',
    undefined,
    testRoot,
    false,
    '/plugin/marginalia-analysis-mcp.cjs',
  );
  const config = JSON.parse(configJson);

  assert.equal(config.permission.marginalia_analyze_data, 'allow');
  assert.equal(config.permission.marginalia_analysis_runtime_info, 'allow');
  assert.equal(config.permission.marginalia_check_capabilities, 'allow');
  assert.equal(config.permission.marginalia_run_python, 'deny');
  assert.equal(config.permission.marginalia_run_r, 'deny');
  assert.equal(config.permission.marginalia_make_report, 'deny');
  // Read-only Office tools stay available; extracting images writes files, so it does not.
  assert.equal(config.permission.marginalia_docx_revisions, 'allow');
  assert.equal(config.permission.marginalia_chart_data, 'allow');
  assert.equal(config.permission.marginalia_extract_images, 'deny');
  assert.equal(config.permission.marginalia_pdf_tables, 'deny');
  assert.equal(config.permission.marginalia_pdf_pages, 'deny');
  for (const tool of ['describe_data', 'pdf_review', 'html_page']) assert.equal(config.permission[`marginalia_${tool}`], 'allow');
  // The server also skips optional report files in Read Only mode.
  assert.equal(config.mcp.marginalia.environment.MARGINALIA_ANALYSIS_READ_ONLY, '1');
});

test('OpenCode config denies external skills for Marginalia-native document formats', () => {
  const provider = {
    id: 'test-provider',
    displayName: 'Test Provider',
    baseUrl: 'https://example.invalid',
    apiKey: 'redacted',
    models: ['test-model'],
  };
  const { configJson } = buildOpenCodeConfig(provider, 'test-model', 'vaultEdit', undefined, testRoot, false, undefined);
  const config = JSON.parse(configJson);
  assert.deepEqual(config.permission.skill, {
    '*': 'allow',
    docx: 'deny',
    xlsx: 'deny',
    pptx: 'deny',
    pdf: 'deny',
    '*:docx': 'deny',
    '*:xlsx': 'deny',
    '*:pptx': 'deny',
    '*:pdf': 'deny',
  });
  for (const command of ['*soffice*', '*libreoffice*', '*LibreOffice*', '*openoffice*', '*unoconv*']) {
    assert.equal(config.permission.bash[command], 'deny', `${command} must be blocked independently of skill routing`);
  }
});

test('OpenCode config does not register analysis MCP server when runtime is unavailable', () => {
  const provider = {
    id: 'test-provider',
    displayName: 'Test Provider',
    baseUrl: 'https://example.invalid',
    apiKey: 'redacted',
    models: ['test-model'],
  };

  const { configJson } = buildOpenCodeConfig(provider, 'test-model', 'vaultEdit', undefined, testRoot, false, undefined);
  const config = JSON.parse(configJson);

  assert.equal(config.mcp, undefined);
});

test('OpenCode config carries configured plugins and MCP servers while reserving the Marginalia server name', () => {
  const provider = {
    id: 'test-provider',
    displayName: 'Test Provider',
    baseUrl: 'https://example.invalid',
    apiKey: 'redacted',
    models: ['test-model'],
  };
  const external = {
    research: { type: 'remote', url: 'https://mcp.example.test', enabled: true },
    marginalia: { type: 'remote', url: 'https://must-not-win.example.test', enabled: true },
  };

  const { configJson } = buildOpenCodeConfig(
    provider,
    'test-model',
    'vaultEdit',
    undefined,
    testRoot,
    false,
    '/plugin/marginalia-analysis-mcp.cjs',
    external,
    ['@example/opencode-plugin'],
  );
  const config = JSON.parse(configJson);

  assert.equal(config.mcp.research.url, 'https://mcp.example.test');
  assert.deepEqual(config.mcp.marginalia.command.slice(1), ['/plugin/marginalia-analysis-mcp.cjs']);
  assert.ok(config.mcp.marginalia.command[0] === 'node' || path.isAbsolute(config.mcp.marginalia.command[0]));
  assert.equal(config.plugin[0], '@example/opencode-plugin');
  assert.equal(config.plugin.length, 6);
  assert.match(config.plugin[1], /^file:.*\/shell-guard\.mjs$/);
  assert.match(config.plugin[2], /^file:.*\/keep-originals\.mjs$/);
  assert.match(config.plugin[3], /^file:.*\/organize-files\.mjs$/);
  // Last: the file guard sees the path keep-originals chose; then every marginalia_* call is tagged with its session.
  assert.match(config.plugin[4], /^file:.*\/protected-files\.mjs$/);
  assert.match(config.plugin[5], /^file:.*\/session-tag\.mjs$/);
  assert.equal(config.mcp.marginalia.environment.MARGINALIA_SESSION_TAGGED, '1');
});

// MCP stdio is newline-delimited JSON, which is what OpenCode sends. A server
// that only spoke Content-Length never answered, and OpenCode dropped it.
test('analysis MCP server answers newline-delimited JSON-RPC (MCP stdio)', async () => {
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  try {
    const lines = [];
    let buffer = '';
    const gotTwo = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no newline replies; got: ${buffer}`)), 15_000);
      child.stdout.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let nl;
        while ((nl = buffer.indexOf('\n')) !== -1) {
          lines.push(JSON.parse(buffer.slice(0, nl)));
          buffer = buffer.slice(nl + 1);
        }
        if (lines.length >= 2) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const write = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    write({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
    write({ jsonrpc: '2.0', method: 'notifications/initialized' });
    write({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    await gotTwo;
    assert.equal(lines[0].result.serverInfo.name, 'marginalia-analysis');
    assert.ok(lines[1].result.tools.some((tool) => tool.name === 'run_python'));
  } finally {
    child.kill();
  }
});

test('analysis MCP server handshakes and lists its analysis and Office tools', async () => {
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const client = new McpTestClient(child);
  try {
    const init = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'marginalia-test', version: '0.0.0' },
    });
    assert.equal(init.serverInfo.name, 'marginalia-analysis');

    const listed = await client.request('tools/list', {});
    if (!FREE_SOURCE) {
      const draft = await client.request('tools/call', { name: 'schedule_draft', arguments: { name: 'Morning update', prompt: 'Check the calendar and news.', frequency: 'weekdays', time: '08:30' } });
      assert.equal(draft.isError, undefined);
      const proposal = JSON.parse(draft.content[0].text);
      assert.equal(new URL(proposal.review_url).hostname, 'marginalia-schedule');
      assert.match(proposal.message, /review.*save/i);
      const invalidDraft = await client.request('tools/call', { name: 'schedule_draft', arguments: { name: 'Morning update', prompt: 'News', frequency: 'daily', time: '28:30' } });
      assert.equal(invalidDraft.isError, true);
    }
    const capabilities = await client.request('tools/call', {name:'check_capabilities',arguments:{packages:['not-installed-fixture']}});
    assert.notEqual(capabilities.isError,true);
    assert.equal(JSON.parse(capabilities.content[0].text).imports[0].locations[0].status,'not_resolved');
    const missingRead = {name:'read_file',arguments:{path:'missing-preflight-fixture.txt'}};
    for(let i=0;i<2;i++)assert.equal(JSON.parse((await client.request('tools/call',missingRead)).content[0].text).ok,false);
    const stopped=await client.request('tools/call',missingRead);assert.match(stopped.content[0].text,/not run again/);
    await client.request('tools/call',{name:'check_capabilities',arguments:{}});
    const fresh=await client.request('tools/call',missingRead);assert.match(fresh.content[0].text,/Not found/);assert(!fresh.content[0].text.includes('not run again'));
    assert.deepEqual(
      listed.tools.map((tool) => tool.name).sort(),
      [
        'about_me_forget',
        'about_me_read',
        'about_me_save',
        'analysis_runtime_info',
        'analyze_data',
        'chart_data',
        'chart_patterns',
        'chat_day',
        'check_capabilities',
        'check_sources',
        'describe_data',
        'doc_tool',
        'docx_revisions',
        'extract_images',
        'find_files',
        'forum_check_source',
        'forum_post',
        'forum_read',
        'forum_update',
        'forum_verify',
        'forum_view',
        'html_page',
        'image_info',
        'legal_search',
        'list_folder',
        'make_document',
        'make_evidence_explorer',
        'make_movie',
        'make_report',
        'paper_download',
        'pdf_pages',
        'pdf_review',
        'pdf_tables',
        'query_database',
        'read_file',
        'run_python',
        ...(rInstalled ? ['run_r'] : []),
        'schedule_draft',
        'scholar_lookup',
        'scholar_search',
        'search_text',
        'team_journal',
        'update_my_list',
        'web_archive',
        'web_fetch',
        'work_habits',
        'year_notes',
      ].filter((name) => !FREE_SOURCE || !PAID_TOOLS.includes(name)),
    );
  } finally {
    child.kill('SIGTERM');
  }
});

test('run_r computes from a copied CSV and saves its output', { skip: !rInstalled }, async () => {
  const input = path.join(testRoot, 'r-values.csv');
  await writeFile(input, 'value\n1\n2\n3\n');
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = new McpTestClient(child);
  try {
    await client.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'r-test', version: '0.0.0' } });
    const info = JSON.parse((await client.request('tools/call', { name: 'analysis_runtime_info', arguments: {} })).content[0].text);
    assert.equal(info.r.available, true);
    assert.match(info.r.executablePath, /Rscript$/);
    assert.equal(typeof info.r.packages.ggplot2, 'string');
    const reply = await client.request('tools/call', { name: 'run_r', arguments: {
      inputFiles: ['r-values.csv'], outputDir: 'r-result',
      script: 'values <- read.csv("r-values.csv")\nwriteLines(as.character(mean(values$value)), "output/mean.txt")',
    } });
    assert.notEqual(reply.isError, true, reply.content?.[0]?.text);
    assert.equal((await readFile(path.join(testRoot, 'r-result', 'mean.txt'), 'utf8')).trim(), '2');
  } finally {
    child.kill();
  }
});

test('run_r refuses Read Only mode before starting a script', { skip: !rInstalled }, async () => {
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot, MARGINALIA_ANALYSIS_READ_ONLY: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = new McpTestClient(child);
  try {
    const reply = await client.request('tools/call', { name: 'run_r', arguments: { inputFiles: [], script: 'stop("should not run")', outputDir: 'r-result' } });
    assert.equal(reply.isError, true);
    assert.equal(JSON.parse(reply.content[0].text).error, 'read_only');
  } finally {
    child.kill();
  }
});

test('without Python the server still runs: Python tools are hidden, the forum and About me work, learning off saves nothing', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-nopython-'));
  for (const learning of ['1', '0']) {
    const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: root, MARGINALIA_ANALYSIS_PYTHON: '0', MARGINALIA_LEARNING: learning }, stdio: ['pipe', 'pipe', 'pipe'] });
    const client = new McpTestClient(child);
    const call = async (name, args = {}) => client.request('tools/call', { name, arguments: args });
    try {
      const names = (await client.request('tools/list', {})).tools.map((t) => t.name);
      for (const hidden of ['run_python', 'analyze_data', 'describe_data', 'docx_revisions', 'pdf_tables']) assert.ok(!names.includes(hidden), hidden);
      for (const kept of ['about_me_read', 'about_me_save', 'about_me_forget', 'forum_read', 'forum_post', 'team_journal', 'work_habits', 'make_report', 'query_database', 'year_notes'].filter((name) => !FREE_SOURCE || !PAID_TOOLS.includes(name))) assert.ok(names.includes(kept), kept);
      assert.equal((await call('run_python', { code: 'print(1)' })).isError, true);
      const saved = await call('about_me_save', { key: 'core_work', category: 'core_work', value: 'Budget analysis and briefings', status: 'confirmed', source: 'they said so, Oct 14' });
      const read = JSON.parse((await call('about_me_read')).content[0].text);
      if (learning === '1') {
        assert.equal(saved.isError, undefined);
        assert.equal(read.facts[0].value, 'Budget analysis and briefings');
        const forgot = JSON.parse((await call('about_me_forget', { key: 'core_work' })).content[0].text);
        assert.equal(forgot.forgotten, true);
      } else {
        assert.equal(saved.isError, true);
        assert.match(saved.content[0].text, /Learning is turned off/);
        assert.deepEqual(read.facts, []);
      }
      const posted = await call('forum_post', { topic: 'No Python', purpose: 'check', kind: 'note', title: 'Note for this test', author: 'tester', body: 'Works on Node alone.' });
      assert.equal(posted.isError, undefined);
    } finally {
      child.kill('SIGTERM');
    }
  }
  await rm(root, { recursive: true, force: true });
});

test('a running tool server honors learning being turned off and on again', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-learning-switch-'));
  const summary = path.join(root, 'habits.json');
  await writeFile(`${summary}.enabled`, '1');
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: root, MARGINALIA_WORK_HABITS_FILE: summary, MARGINALIA_LEARNING: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = new McpTestClient(child);
  const save = (key) => client.request('tools/call', { name: 'about_me_save', arguments: { key, category: 'core_work', value: key, status: 'confirmed', source: 'test' } });
  try {
    assert.equal((await save('before')).isError, undefined);
    await writeFile(`${summary}.enabled`, '0');
    assert.equal((await save('blocked')).isError, true);
    const hidden = JSON.parse((await client.request('tools/call', { name: 'work_habits', arguments: {} })).content[0].text);
    assert.equal(hidden.ok, false);
    await writeFile(`${summary}.enabled`, '1');
    assert.equal((await save('after')).isError, undefined);
    const read = JSON.parse((await client.request('tools/call', { name: 'about_me_read', arguments: {} })).content[0].text);
    assert.deepEqual(read.facts.map((fact) => fact.key), ['after', 'before']);
  } finally {
    child.kill('SIGTERM');
    await rm(root, { recursive: true, force: true });
  }
});

test('work_habits returns only the summary file Marginalia wrote, and says plainly when there is none', async () => {
  const file = path.join(testRoot, 'habits-summary.json');
  await writeFile(file, JSON.stringify({ weeks_of_use: 4, tasks: { analyze_data: 3.2 } }));
  await writeFile(`${file}.enabled`, '1');
  for (const [env, expectOk] of [[{ MARGINALIA_WORK_HABITS_FILE: file }, true], [{ MARGINALIA_WORK_HABITS_FILE: path.join(testRoot, 'missing.json') }, false], [{}, false]]) {
    const { MARGINALIA_WORK_HABITS_FILE: _drop, ...base } = process.env;
    const child = spawn(process.execPath, [mcpBundlePath], { env: { ...base, MARGINALIA_ANALYSIS_WORKSPACE: testRoot, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    const client = new McpTestClient(child);
    try {
      await client.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'marginalia-test', version: '0.0.0' } });
      const result = await client.request('tools/call', { name: 'work_habits', arguments: {} });
      const payload = JSON.parse(result.content[0].text);
      assert.equal(payload.ok, expectOk);
      if (expectOk) assert.deepEqual(payload.tasks, { analyze_data: 3.2 });
      else assert.match(payload.reason, /not available|No habits recorded|Learning is turned off/);
    } finally {
      child.kill('SIGTERM');
    }
  }
});

test('make_report draws a stacked figure sent as categories + series, and refuses a figure with nothing to draw', async () => {
  const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot }, stdio: ['pipe', 'pipe', 'pipe'] });
  const client = new McpTestClient(child);
  const call = async (blocks) => client.request('tools/call', { name: 'make_report', arguments: { outputDir: 'reports', spec: { title: 'Shares', source: 'Test data', blocks } } });
  try {
    // 2026-12-18: this shape was saved and shown as "No parts to show.".
    const drawn = await call([{ kind: 'section', heading: 'Trend', blocks: [{ kind: 'figure', spec: { type: 'stacked', categories: ['2017', '2026'], series: [{ name: 'US dollar', values: [84.61, 81.18] }, { name: 'Chinese yuan', values: [2.1, 8.84] }] } }] }]);
    assert.equal(drawn.isError, undefined, drawn.content[0].text);
    const html = await readFile(path.join(testRoot, JSON.parse(drawn.content[0].text).report), 'utf8');
    assert.match(html, /"keys":\["US dollar","Chinese yuan"\]/);
    assert.match(html, /"label":"2026","US dollar":81\.18,"Chinese yuan":8\.84/);

    const refused = await call([{ kind: 'figure', spec: { type: 'line', x: ['2026'], series: [{ name: 'A', values: [1] }] } }]);
    assert.equal(refused.isError, true);
    const problem = JSON.parse(refused.content[0].text);
    assert.match(problem.message, /^spec\.blocks\[0\]\.spec: line draws nothing: x has fewer than 2 points\. It needs x \[at least 2 points\]/);

    const unknown = await call([{ kind: 'figure', spec: { type: 'pie', rows: [{ label: 'A', value: 1 }] } }]);
    assert.equal(unknown.isError, true);
    assert.match(JSON.parse(unknown.content[0].text).message, /spec\.blocks\[0\]\.spec\.type: unknown figure type "pie"\. Use one of: hbar, /);

    const tools = await client.request('tools/list', {});
    const spec = tools.tools.find((tool) => tool.name === 'make_report').inputSchema.properties.spec.properties.blocks.items.properties.spec;
    assert.match(spec.description, /stacked: keys \[part names\] and rows/);
  } finally {
    child.kill('SIGTERM');
  }
});

test('make_report writes offline reports, preserves earlier output and enforces paths and Read Only', async () => {
  const spec = { title: 'Cases by team', source: 'Test data', blocks: [{ kind: 'figure', spec: { type: 'auto', shape: { intent: 'compare', items: 2 }, title: '<script>unsafe</script>', rows: [{ label: 'Ops', value: 5 }] } }] };
  for (const readOnly of [false, true]) {
    const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot, MARGINALIA_ANALYSIS_READ_ONLY: readOnly ? '1' : '0' }, stdio: ['pipe', 'pipe', 'pipe'] });
    const client = new McpTestClient(child);
    const call = async (args) => client.request('tools/call', { name: 'make_report', arguments: args });
    try {
      const first = await call({ spec, outputDir: 'reports' });
      if (readOnly) { assert.equal(first.isError, true); continue; }
      assert.equal(first.isError, undefined);
      const saved = JSON.parse(first.content[0].text);
      const html = await readFile(path.join(testRoot, saved.report), 'utf8');
      assert.match(html, /&lt;script&gt;unsafe/);
      assert.match(html, /Marginalia Sans/);
      const second = JSON.parse((await call({ spec, outputDir: 'reports' })).content[0].text);
      assert.notEqual(saved.report, second.report);
      const tools = await client.request('tools/list', {});
      const reportTool = tools.tools.find((tool) => tool.name === 'make_report');
      assert.deepEqual(reportTool.inputSchema.properties.spec.required, ['title', 'source', 'blocks']);
      assert.ok(reportTool.inputSchema.properties.spec.properties.blocks.items.properties.kind.enum.includes('table'));
      const review = await call({ outputDir: 'reports', spec: {
        title: 'Review decisions remain open', source: 'Reviewer A, returned draft, paragraph 4',
        blocks: [{ kind: 'section', heading: 'Unresolved decisions', blocks: [
          { type: 'note', text: 'Author approval is pending; no edits applied.' },
          { kind: 'table', columns: [{ key: 'reviewer', label: 'Reviewer' }, { key: 'comment', label: 'Exact comment' }, { key: 'status', label: 'Disposition' }],
            rows: [{ reviewer: 'Reviewer A', comment: '<script>source text</script>', status: 'Unresolved' }] },
        ] }],
      } });
      assert.equal(review.isError, undefined);
      const reviewHtml = await readFile(path.join(testRoot, JSON.parse(review.content[0].text).report), 'utf8');
      assert.match(reviewHtml, /Author approval is pending/);
      assert.match(reviewHtml, /Reviewer A/);
      assert.match(reviewHtml, /Unresolved/);
      assert.ok(!reviewHtml.includes('<script>source text</script>'));
      // Linked files must be real (sourceCheck.ts), so the draft the report links to exists.
      await mkdir(path.join(testRoot, '01_author'), { recursive: true });
      await writeFile(path.join(testRoot, '01_author', 'draft.docx'), 'draft');
      const issues = await call({ outputDir: 'reports', spec: {
        title: 'Two decisions remain open', subtitle: '<b>8 of 8</b> reviewers', source: 'Returned reviews',
        blocks: [{ kind: 'section', heading: 'Core tensions', blocks: [
          { kind: 'issue', heading: 'Overstating defensive stability', tags: ['Reviewer A'], status: 'Pending decision', alert: true, open: true,
            excerpt: { text: 'the defense will not collapse', where: 'Paragraph 2' }, explanation: 'Three games cannot support a season claim.',
            quotes: [{ text: 'That converts three games into certainty.', cite: 'Reviewer A', ref: 'C-013', where: 'notes.docx', href: 'javascript:alert(1)' }],
            resolution: { text: 'Say the defense has shown early stability.' }, decision: 'Pending author decision' },
          { kind: 'links', items: [{ label: 'Draft', href: '01_author/draft.docx' }] },
          { kind: 'details', summary: 'Show the full review matrix', blocks: [{ kind: 'table', columns: [{ key: 'id', label: 'ID' }], rows: [{ id: 'C-013' }] }] },
        ] }],
      } });
      assert.equal(issues.isError, undefined);
      const issuesHtml = await readFile(path.join(testRoot, JSON.parse(issues.content[0].text).report), 'utf8');
      assert.match(issuesHtml, /class="mv-issue alert" open/);
      assert.match(issuesHtml, /C-013 · notes\.docx/);
      assert.match(issuesHtml, /Proposed resolution/);
      assert.match(issuesHtml, /href="01_author\/draft\.docx"/);
      assert.ok(!issuesHtml.includes('javascript:alert'), 'unsafe quote links render as text');
      assert.match(issuesHtml, /&lt;b&gt;8 of 8/, 'agent subtitles are escaped');
      const noCite = JSON.parse((await call({ outputDir: 'reports', spec: { title: 'x', source: 'y', blocks: [{ kind: 'issue', heading: 'h', quotes: [{ text: 'q' }] }] } })).content[0].text);
      assert.equal(noCite.error, 'invalid_report');
      assert.match(noCite.message, /quotes\[0\]\.cite/);
      const bad = JSON.parse((await call({ spec: { ...spec, blocks: [{ kind: 'section', heading: 'Review', blocks: [{ kind: 'markdown', text: 'Findings' }] }] }, outputDir: 'reports' })).content[0].text);
      assert.equal(bad.error, 'invalid_report');
      assert.match(bad.message, /spec.blocks\[0\].blocks\[0\]/);
      assert.match(bad.message, /kind.*note/);
      assert.match(bad.whatToDo, /retry make_report/);
      assert.equal((await call({ spec, outputDir: '../escape' })).isError, true);
      if (process.platform !== 'win32') {
        const outside = await mkdtemp(path.join(tmpdir(), 'marginalia-report-outside-'));
        try {
          await symlink(outside, path.join(testRoot, 'report-link'));
          assert.equal((await call({ spec, outputDir: 'report-link/new-folder' })).isError, true);
          await assert.rejects(stat(path.join(outside, 'new-folder')), { code: 'ENOENT' });
        } finally { await rm(outside, { recursive: true, force: true }); }
      }
      assert.equal((await call({ spec: { ...spec, blocks: [{ kind: 'html', html: '<script>alert(1)</script>' }] }, outputDir: 'reports' })).isError, true);
    } finally { child.kill('SIGTERM'); }
  }
});

class McpTestClient {
  constructor(child) {
    this.child = child;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.stderr = '';
    child.stdout.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
    child.stderr.on('data', (chunk) => {
      this.stderr += chunk.toString('utf8');
    });
    child.on('exit', (code, signal) => {
      for (const [id, pending] of this.pending) {
        clearTimeout(pending.timeout);
        this.pending.delete(id);
        pending.reject(new Error(`MCP server exited code=${code} signal=${signal}: ${this.stderr}`));
      }
    });
  }

  request(method, params) {
    const id = this.nextId++;
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    this.child.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request timed out: ${method}: ${this.stderr}`));
      // File tools launch Python; concurrent full-suite load can exceed
      // three seconds even for a tiny input. Keep a bounded process deadline.
      // 15 s still timed out once under a loaded full run (2026-12-03, passes in ~3 s alone).
      }, 45_000);
      this.pending.set(id, { resolve, reject, timeout });
    });
  }

  drain() {
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const header = this.buffer.subarray(0, headerEnd).toString('utf8');
      const match = header.match(/content-length:\s*(\d+)/i);
      if (!match) return;
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + length;
      if (this.buffer.length < bodyEnd) return;
      const message = JSON.parse(this.buffer.subarray(bodyStart, bodyEnd).toString('utf8'));
      this.buffer = this.buffer.subarray(bodyEnd);
      const pending = this.pending.get(message.id);
      if (!pending) continue;
      clearTimeout(pending.timeout);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
  }
}

// Full Computer can already read any file, so the tools read outside the
// vault too (otherwise the agent copies files into the vault root to get
// around the check). Saving outside the vault stays refused in every mode.
test('Full Computer lets the file tools read outside the vault, but never save there', async () => {
  const outside = await mkdtemp(path.join(tmpdir(), 'marginalia-read-anywhere-'));
  const csv = path.join(outside, 'launches.csv');
  await writeFile(csv, 'year,count\n2023,91\n2024,62\n');
  const pathRefused = (result) => /bad_path|outside this vault/.test(result.content[0].text);
  try {
    for (const readAnywhere of [false, true]) {
      const child = spawn(process.execPath, [mcpBundlePath], {
        env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot, MARGINALIA_ANALYSIS_READ_ANYWHERE: readAnywhere ? '1' : '0' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const client = new McpTestClient(child);
      try {
        const read = await client.request('tools/call', { name: 'describe_data', arguments: { inputFile: csv } });
        assert.equal(pathRefused(read), !readAnywhere, readAnywhere ? 'outside input allowed' : 'outside input refused');
        const save = await client.request('tools/call', { name: 'describe_data', arguments: { inputFile: csv, outputDir: outside } });
        assert.equal(pathRefused(save), true, 'saving outside the vault is always refused');
        const listed = await client.request('tools/list', {});
        const describe = listed.tools.find((t) => t.name === 'describe_data');
        assert.equal(/anywhere on this computer/.test(describe.inputSchema.properties.inputFile.description), readAnywhere);
      } finally {
        child.kill('SIGTERM');
      }
    }
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test('a folder the person approves works for the analysis tools on the next call, and stops when the approval is removed', async () => {
  const outside = await mkdtemp(path.join(tmpdir(), 'marginalia-approved-'));
  const approved = path.join(outside, 'approved');
  const other = path.join(outside, 'not-approved');
  await mkdir(approved, { recursive: true });
  await mkdir(other, { recursive: true });
  const csv = path.join(approved, 'register.csv');
  const secret = path.join(other, 'secret.csv');
  await writeFile(csv, 'id,priority\nC-001,Major\nC-002,Minor\n');
  await writeFile(secret, 'id\n1\n');
  await symlink(secret, path.join(approved, 'link-to-secret.csv'));
  const grants = path.join(outside, 'grants');
  await mkdir(grants);
  const conversationFile = path.join(grants, 'conversation-test.json');
  const vaultFile = path.join(grants, 'vault-reads.json');
  const grant = (file, patterns) => writeFile(file, JSON.stringify({ schema: 1, patterns }));
  const text = (result) => result.content[0].text;
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot, MARGINALIA_ANALYSIS_READ_GRANTS: JSON.stringify([vaultFile, conversationFile]) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = new McpTestClient(child);
  const describe = (inputFile, extra = {}) => client.request('tools/call', { name: 'describe_data', arguments: { inputFile, ...extra } });
  try {
    // Not approved yet: refused, with the way to get access.
    assert.match(text(await describe(csv)), /hasn't been approved for reading in this conversation.*read it once with your read tool/s);
    // Approved for this conversation after the server started: works on the next call.
    await grant(conversationFile, [`${approved}/*`]);
    assert.doesNotMatch(text(await describe(csv)), /outside this vault|hasn't been approved/, 'approved file is read');
    assert.match(text(await describe(secret)), /hasn't been approved/, 'a sibling folder stays closed');
    assert.match(text(await describe(path.join(approved, 'link-to-secret.csv'))), /link to a location that hasn't been approved/, 'a link cannot leave the approved folder');
    assert.match(text(await describe(csv, { outputDir: approved })), /bad_path|outside this vault/, 'saving outside the vault is still refused');
    // Removed: closed again on the next call.
    await grant(conversationFile, []);
    assert.match(text(await describe(csv)), /hasn't been approved/);
    // A saved vault-wide approval works the same way.
    await grant(vaultFile, [`${approved}/*`]);
    assert.doesNotMatch(text(await describe(csv)), /hasn't been approved/);
  } finally {
    child.kill('SIGTERM');
    await rm(outside, { recursive: true, force: true });
  }
});

test('reports, movies and check_sources refuse sources that are not real', async () => {
  const vault = await mkdtemp(path.join(testRoot, 'sources-vault-'));
  await writeFile(path.join(vault, 'register.csv'), 'comment_id,outlet,priority\nC-013,Washington Post,Critical\n');
  const seen = path.join(vault, 'seen.json');
  await writeFile(seen, JSON.stringify({ urls: ['https://example.org/opened'] }));
  const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_SEEN_URLS_FILE: seen }, stdio: ['pipe', 'pipe', 'pipe'] });
  const client = new McpTestClient(child);
  const call = async (name, args) => JSON.parse((await client.request('tools/call', { name, arguments: args })).content[0].text);
  try {
    const checked = await call('check_sources', { items: [
      { id: 'e1', basis: 'evidence', claim: 'One critical comment', source: 'register.csv', quote: 'C-013,Washington Post,Critical' },
      { id: 'e2', basis: 'evidence', source: 'https://example.org/opened' },
      { id: 'e3', basis: 'evidence', source: 'https://example.org/invented' },
      { id: 'i1', basis: 'inference', from: ['e1'] },
      { id: 'g1', basis: 'general_knowledge' },
    ] });
    assert.deepEqual(checked.results.map((r) => r.status), ['verified', 'web_seen', 'web_not_seen', 'inference_ok', 'general_knowledge']);
    assert.equal(checked.ok, false);
    const four = await call('check_sources', {items:[
      {id:'m',basis:'model_knowledge',claim:'Training-based background'},
      {id:'a',basis:'assumption',claim:'Complete corpus',rationale:'Provisional scope',sensitivity:'Missing records could reverse the finding'},
    ]});
    assert.equal(four.ok,true);assert.deepEqual(four.results.map(r=>r.basis),['model_knowledge','assumption']);
    assert.equal(four.results[1].sensitivity,'Missing records could reverse the finding');
    assert.equal(four.results[0].support_status,'unverified');
    assert.doesNotMatch(four.summary,/claims check out/);


    const spec = (sources, links) => ({ title: 'Review', source: 'Register', blocks: [{ kind: 'note', text: 'One critical comment.' }, ...(links ? [{ kind: 'links', items: links }] : [])], sources });
    const refused = await call('make_report', { outputDir: 'Reports', spec: spec([{ basis: 'evidence', claim: 'Reuters raised C-099', source: 'register.csv', quote: 'C-099' }]) });
    assert.equal(refused.error, 'unreal_sources');
    const badLink = await call('make_report', { outputDir: 'Reports', spec: spec(undefined, [{ label: 'Made-up page', href: 'https://example.org/invented' }]) });
    assert.equal(badLink.error, 'unreal_sources', 'a linked page no tool opened is refused');
    const made = await call('make_report', { outputDir: 'Reports', spec: spec([{ id: 'e1', basis: 'evidence', claim: 'The Post raised the critical comment', source: 'register.csv', quote: 'C-013,Washington Post,Critical' }, { basis: 'general_knowledge', claim: 'Critical comments go first' }, { id:'a1', basis:'assumption', claim:'Complete register', rationale:'Only supplied register', sensitivity:'Missing items can reverse the finding' }], [{ label: 'Register', href: 'register.csv' }]) });
    assert.equal(made.ok, true);
    const html = await readFile(path.join(vault, made.report), 'utf8');
    assert.match(html, /Where this comes from/);
    assert.match(html, /Assumption, not an established fact/);
    assert.match(html, /Missing items can reverse the finding/);
    assert.match(html, /From register\.csv \(quote checked\)/);

    // Movies and the evidence explorer are Pro: the Free source has neither.
    let explorer;
    if (!FREE_SOURCE) {
      const movie = await call('make_movie', { project: 'Marginalia/Movies/sources', spec: { title: 'Review', sources: [{ id: 's1', label: 'Register', path: 'missing.csv', quote: 'C-013' }], scenes: [{ id: 'a', type: 'title', duration: 3, headline: 'One critical comment', alt: 'Headline', citations: ['s1'] }] } });
      assert.equal(movie.ok, false);
      assert.match(JSON.stringify(movie.checks), /Source not found: missing\.csv/);

      const consistency = (quote) => ({ id: 'x', question: 'Who raised what?', coverage: { kind: 'user_supplied', sources_in_scope: 2, sources_processed: 2 },
        sources: [{ id: 'reg', label: 'Register', path: 'register.csv' }, { id: 'reg2', label: 'Register again', path: 'register.csv' }],
        conflicts: [{ issue_id: 'C1', claim_a: 'Post was critical', source_a: { source_id: 'reg', quote: 'C-013,Washington Post,Critical' }, claim_b: 'Someone else', source_b: { source_id: 'reg2', quote }, classification: 'unresolved', why: 'Test.', significance: 'low', confidence: 'low', resolution_needed: '' }] });
      const refusedExplorer = await call('make_evidence_explorer', { title: 'Register check', question: 'Who?', output: 'Marginalia/Evidence', consistency: consistency('C-099,Invented,Critical') });
      assert.equal(refusedExplorer.ok, false);
      assert.match(JSON.stringify(refusedExplorer.problems), /C1 side B/);
      explorer = await call('make_evidence_explorer', { title: 'Register check', question: 'Who?', output: 'Marginalia/Evidence', consistency: consistency('C-013') });
      assert.equal(explorer.ok, true, JSON.stringify(explorer));
      assert.equal(explorer.quotesChecked, 2);
      assert.equal(explorer.caveats.independentVoices, 2);
      assert.equal(explorer.caveats.labelCounts.Contested, 2);
      assert.ok(explorer.caveats.topWarnings.length > 0);
      assert.match(await readFile(path.join(vault, explorer.path), 'utf8'), /name="marginalia-evidence"/);
      assert.match(explorer.show, /```marginalia-evidence/);
    }

    // A report the reader can act on: one next step, live steps, warnings beside the citation.
    const actionable = (extra) => ({ title: 'The Post raised the one critical comment', source: 'Register', lead: 'One comment is critical.', next: { text: 'Reply to C-013', why: 'It is the only critical comment.' },
      ...(explorer ? { evidence: explorer.path } : {}),
      sources: [{ id: 'reg', basis: 'evidence', claim: 'The Post was critical', source: 'register.csv', quote: 'C-013,Washington Post,Critical', caveats: [{ label: 'Single register', why: 'Only one register was supplied.', quote: 'C-013' }] }],
      blocks: [
        { kind: 'section', heading: 'What was found', blocks: [{ kind: 'issue', heading: 'Critical comment', quotes: [{ text: 'C-013,Washington Post,Critical', cite: 'Register', source: 'reg' }] }] },
        { kind: 'section', heading: 'Checks that would change this', blocks: [{ kind: 'actions', items: [{ text: 'Confirm the register is complete', why: 'A missing row could add a second critical comment.', due: '2026-11-02' }] }] },
        { kind: 'section', heading: 'Sources', blocks: [{ kind: 'links', items: [{ label: 'Register', href: 'register.csv', source: 'reg' }] }] },
      ], ...extra });
    const acted = await call('make_report', { outputDir: 'Reports', spec: actionable() });
    assert.equal(acted.ok, true, JSON.stringify(acted));
    const page = await readFile(path.join(vault, acted.report), 'utf8');
    assert.match(page, /id="do-next"[^>]*data-kw=/, 'the next step is a live row');
    assert.match(page, /<nav class="mv-toc" aria-label="On this page">/);
    assert.match(page, /href="#s-checks-that-would-change-this"/);
    if (explorer) {
      assert.match(page, /class="mv-caveat" href="#src-reg"[^>]*>Contested</, 'computed warning beside the citation, unchanged');
      const beside = page.match(/<figcaption>[\s\S]*?<\/figcaption>/)[0];
      assert.ok((beside.match(/class="mv-caveat[ "]/g) ?? []).length <= 3, 'at most two warnings and a +N beside a citation');
    }
    assert.match(page, /<li id="src-reg">[\s\S]*?mv-caveat judged">Single register</, 'judgment warning kept in the source entry');
    assert.match(page, /<li id="src-reg">/);
    if (explorer) assert.match(page, /Another source disagrees with it\./, 'plain meaning in the source entry');
    assert.match(page, /data-local-done=/);
    assert.match(page, /Copy as checklist/);
    assert.match(page, /\[ \] Confirm the register is complete \(Nov 2(, 2026)?\)\n    Why: A missing row/);
    const badQuote = await call('make_report', { outputDir: 'Reports', spec: actionable({ sources: [{ id: 'reg', basis: 'evidence', source: 'register.csv', quote: 'C-013', caveats: [{ label: 'Spin', why: 'Invented.', quote: 'not in the file' }] }] }) });
    assert.equal(badQuote.error, 'unreal_sources', 'a warning quote must be in its source');
    const noWhy = await call('make_report', { outputDir: 'Reports', spec: actionable({ sources: [{ id: 'reg', basis: 'evidence', source: 'register.csv', quote: 'C-013', caveats: [{ label: 'Biased' }] }] }) });
    assert.match(noWhy.message ?? JSON.stringify(noWhy), /specific why/);
    const unknownCite = await call('make_report', { outputDir: 'Reports', spec: actionable({ blocks: [{ kind: 'links', items: [{ label: 'Register', href: 'register.csv', source: 'nope' }] }] }) });
    assert.match(JSON.stringify(unknownCite), /not an id in spec\.sources/);
    const tooMany = await call('make_report', { outputDir: 'Reports', spec: actionable({ blocks: [{ kind: 'actions', items: Array.from({ length: 8 }, (_, i) => ({ text: `Step ${i}` })) }] }) });
    assert.match(JSON.stringify(tooMany), /more than a reader can act on/);
  } finally {
    child.kill('SIGTERM');
  }
});

test('Ask First passes approved folders to analysis tools; Full Computer reads anywhere', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'https://example.invalid', apiKey: 'x', models: ['m'] };
  const env = (profile, research, conversation) => JSON.parse(buildOpenCodeConfig(provider, 'm', profile, undefined, testRoot, false, '/plugin/marginalia-analysis-mcp.cjs', {}, [], [], undefined, research, true, true, undefined, conversation).configJson).mcp.marginalia.environment.MARGINALIA_ANALYSIS_READ_GRANTS;
  for (const profile of ['askFirst']) {
    assert.deepEqual(JSON.parse(env(profile, undefined, '/plugin/permission-grants/conversation-c1.json')), [path.join('/plugin', 'permission-grants', 'vault-reads.json'), '/plugin/permission-grants/conversation-c1.json'], profile);
  }
  assert.equal(env('fullComputer', undefined, '/plugin/permission-grants/conversation-c1.json'), undefined);
  assert.equal(env('vault', undefined, '/plugin/permission-grants/conversation-c1.json'), undefined);
  assert.equal(env('readOnly'), undefined);
  assert.equal(env('askFirst', { python: true, privateRoots: [] }), undefined);
});

test('only Full Computer conversations let the analysis tools read outside the vault', () => {
  const provider = { id: 'p', displayName: 'P', baseUrl: 'https://example.invalid', apiKey: 'x', models: ['m'] };
  for (const [profile, expected] of [['readOnly', undefined], ['vault', undefined], ['fullComputer', '1']]) {
    const { configJson } = buildOpenCodeConfig(provider, 'm', profile, undefined, testRoot, false, '/plugin/marginalia-analysis-mcp.cjs');
    assert.equal(JSON.parse(configJson).mcp.marginalia.environment.MARGINALIA_ANALYSIS_READ_ANYWHERE, expected, profile);
  }
});

test('query_database and the agent forum work over MCP, and Read Only refuses forum writes', async () => {
  const { spawn: spawnChild, execFileSync } = await import('node:child_process');
  const vault = await mkdtemp(path.join(testRoot, 'forum-vault-'));
  execFileSync('python3', ['-c', 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute("create table t(x)"); c.execute("insert into t values (7)"); c.commit()', path.join(vault, 'data.sqlite')]);
  const call = async (env, name, args) => {
    const child = spawnChild(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n');
    for (let i = 0; i < 200 && !out.includes('\n'); i++) await new Promise((r) => setTimeout(r, 25));
    child.kill('SIGTERM');
    const message = JSON.parse(out.split('\n')[0]);
    if (message.error) return { isError: true, body: message.error };
    const result = message.result;
    return { isError: !!result.isError, body: JSON.parse(result.content[0].text) };
  };
  const q = await call({}, 'query_database', { database: 'data.sqlite', sql: 'select x from t' });
  assert.deepEqual(q.body.rows, [[7]]);
  const posted = await call({}, 'forum_post', { topic: 'Plan', kind: 'task', title: 'Task for this test', author: 'planner', body: 'Do it' });
  assert.equal(posted.isError, false, JSON.stringify(posted.body));
  const read = await call({ MARGINALIA_ANALYSIS_READ_ONLY: '1' }, 'forum_read', { openItems: true });
  assert.equal(read.body.items[0].body, 'Do it');
  const refused = await call({ MARGINALIA_ANALYSIS_READ_ONLY: '1' }, 'forum_post', { topic: 'Plan', kind: 'note', title: 'Note for this test', author: 'a', body: 'b' });
  assert.equal(refused.isError, true);
  assert.equal(refused.body.error, 'read_only');
  // Identity comes from the host: what the agent claims about itself is ignored.
  const host = { MARGINALIA_MODEL: 'prov/real-model', MARGINALIA_CONVERSATION_ID: 'conv_9' };
  const spoof = await call(host, 'forum_post', { topic: 'Audit job', kind: 'note', title: 'Note: starting the audit', author: 'auditor', body: 'Start.', model: 'prov/fake', origin: 'marginalia-host', conversation: 'conv_other' });
  assert.deepEqual([spoof.body.post.model, spoof.body.post.origin], ['prov/real-model', 'marginalia-agent'], 'claimed identity is ignored');
  const real = await call(host, 'forum_post', { topic: 'Audit job', kind: 'note', title: 'Note: starting the audit', author: 'auditor', body: 'Start.' });
  assert.equal(real.isError, false, JSON.stringify(real.body));
  assert.deepEqual([real.body.post.model, real.body.post.origin, real.body.post.title], ['prov/real-model', 'marginalia-agent', 'Note: starting the audit']);
  const untitled = await call(host, 'forum_post', { topic: 'Audit job', kind: 'note', author: 'auditor', body: 'No title.' });
  assert.equal(untitled.isError, true);
  const view = await call(host, 'forum_view', {});
  assert.deepEqual(view.body.topics, ['Audit job']);
  assert.equal(view.body.posts, 2);
  assert.equal(view.body.dbBrowser, 'not requested');
  assert.match(view.body.show, /```marginalia-forum/);
  const verified = await call({ MARGINALIA_ANALYSIS_READ_ONLY: '1' }, 'forum_verify', {});
  assert.equal(verified.body.ok, true, JSON.stringify(verified.body));
  const outside = await call({}, 'query_database', { database: '../elsewhere.sqlite' });
  assert.equal(outside.isError, true);
  assert.match(outside.body.message, /outside this vault/);
});

test('make_report draws data tables with focus and totals, matrices, and serves the SWD patterns and house rules', async () => {
  const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: testRoot }, stdio: ['pipe', 'pipe', 'pipe'] });
  const client = new McpTestClient(child);
  const call = (name, args) => client.request('tools/call', { name, arguments: args });
  try {
    const all = JSON.parse((await call('chart_patterns', {})).content[0].text);
    assert.ok(all.houseRules.length >= 5);
    assert.ok(all.patterns.length >= 24);
    for (const p of all.patterns) {
      assert.ok(p.useWhen && p.swdRule && p.draw, p.id);
      if (p.draw === 'figure') assert.ok(p.chartType, `${p.id} names the figure type`);
    }
    const slope = JSON.parse((await call('chart_patterns', { pattern: 'Slopegraph' })).content[0].text);
    assert.deepEqual(slope.patterns.map((p) => [p.id, p.chartType]), [['slope', 'slope']]);
    assert.equal((await call('chart_patterns', { pattern: 'pie' })).isError, true);

    const made = await call('make_report', { outputDir: 'reports', spec: {
      title: 'Option B meets every requirement', source: 'Vendor responses',
      blocks: [
        { kind: 'table', columns: [{ key: 'team', label: 'Team' }, { key: 'cases', label: 'Cases' }], rows: [{ team: 'Ops', cases: 5 }, { team: 'Legal', cases: 9 }], focusRow: 'Legal', foot: { team: 'Total', cases: 14 }, barColumn: 'cases' },
        { kind: 'matrix', corner: 'Option', columns: [{ key: 'cost', label: 'Cost' }, { key: 'fit', label: 'Fit' }, { key: 'risk', label: 'Risk' }],
          rows: [{ label: 'Option A', cost: '●', fit: '○', risk: 'Supplier has no audit history' }, { label: 'Option B', focus: true, cells: ['●', '●', { text: 3, focus: true }] }],
          legend: [{ symbol: '●', meaning: 'meets' }, { symbol: '○', meaning: 'does not meet' }] },
      ],
    } });
    assert.equal(made.isError, undefined, made.content?.[0]?.text);
    const html = await readFile(path.join(testRoot, JSON.parse(made.content[0].text).report), 'utf8');
    assert.match(html, /"focusRow":"Legal"/);
    assert.match(html, /"foot":\{"team":"Total","cases":14\}/);
    assert.match(html, /"barColumn":"cases"/);
    assert.match(html, /<th scope="col">Option<\/th><th scope="col">Cost<\/th>/);
    assert.match(html, /<tr class="lead"><th scope="row">Option B<\/th>/);
    assert.match(html, /<td class="num focus">3<\/td>/);
    assert.match(html, /<td class="mv-celltext">Supplier has no audit history<\/td>/);
    assert.match(html, /● meets · ○ does not meet/);

    const bad = await call('make_report', { outputDir: 'reports', spec: { title: 't', source: 's', blocks: [{ kind: 'matrix', columns: ['A'], rows: [{ cells: ['x'] }] }] } });
    assert.equal(bad.isError, true);
    assert.match(bad.content[0].text, /label/);
    const badBar = await call('make_report', { outputDir: 'reports', spec: { title: 't', source: 's', blocks: [{ kind: 'table', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }], barColumn: 'b' }] } });
    assert.equal(badBar.isError, true);
  } finally {
    child.kill('SIGTERM');
  }
});

test('skills are a short list with search, and guides load on demand, over MCP', async () => {
  const { spawn: spawnChild } = await import('node:child_process');
  const work = await mkdtemp(path.join(testRoot, 'guides-'));
  const skillDir = path.join(work, 'skills', 'brief');
  await mkdir(skillDir, { recursive: true });
  await writeFile(path.join(skillDir, 'SKILL.md'), '---\nname: brief\ndescription: Write a one-page brief.\n---\nStart with the decision needed.');
  const skills = [
    { name: 'brief', description: 'Write a one-page decision brief for a leader. Use when someone needs a short memo that leads with the decision.', location: path.join(skillDir, 'SKILL.md') },
    { name: 'meeting-prep', description: 'Prepare for a meeting with agenda, asks and unknowns. Use before any important meeting.', location: path.join(work, 'nope', 'SKILL.md') },
  ];
  await writeFile(path.join(work, 'skills.json'), JSON.stringify({ skills, blockedDirs: [] }));
  await writeFile(path.join(work, 'guides.json'), JSON.stringify([{ name: 'previews', when: 'before making a preview page.', text: 'PREVIEW RULES: chat is the default.' }]));
  const env = { MARGINALIA_ANALYSIS_WORKSPACE: work, MARGINALIA_SKILLS_FILE: path.join(work, 'skills.json'), MARGINALIA_GUIDES_FILE: path.join(work, 'guides.json') };
  const request = async (method, params) => {
    const child = spawnChild(process.execPath, [mcpBundlePath], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n');
    for (let i = 0; i < 200 && !out.includes('\n'); i++) await new Promise((r) => setTimeout(r, 25));
    child.kill('SIGTERM');
    return JSON.parse(out.split('\n')[0]).result;
  };
  const tools = (await request('tools/list', {})).tools;
  const loadSkill = tools.find((t) => t.name === 'load_skill');
  assert.match(loadSkill.description, /- brief: Write a one-page decision brief for a leader\./);
  assert.doesNotMatch(loadSkill.description, /leads with the decision/, 'the list carries a short hint, not the full description');
  assert.match(tools.find((t) => t.name === 'load_guide').description, /- previews: before making a preview page\./);
  const searched = JSON.parse((await request('tools/call', { name: 'load_skill', arguments: { query: 'memo for a leader' } })).content[0].text);
  assert.equal(searched.skills[0].name, 'brief');
  assert.match(searched.skills[0].description, /leads with the decision/);
  const loaded = (await request('tools/call', { name: 'load_skill', arguments: { name: 'brief' } })).content[0].text;
  assert.match(loaded, /Start with the decision needed/);
  assert.match(loaded, /Marginalia artifact guide for brief/, 'the skill brings its own artifact guide');
  const guide = (await request('tools/call', { name: 'load_guide', arguments: { name: 'previews' } })).content[0].text;
  assert.match(guide, /PREVIEW RULES/);
});

test('a thousand skills cost about as much as fifty: groups and search instead of a full list', async () => {
  const { spawn: spawnChild } = await import('node:child_process');
  const work = await mkdtemp(path.join(testRoot, 'many-skills-'));
  const make = (n) => Array.from({ length: n }, (_, i) => ({ name: `plugin-${i % 8}:skill-${i}`, description: `Help with task number ${i}, such as drafting, reviewing or checking a document carefully with sources. Use when the request matches.`, location: `/s/${i}/SKILL.md` }));
  const listSize = async (skills, query) => {
    await writeFile(path.join(work, 'skills.json'), JSON.stringify({ skills, blockedDirs: [] }));
    const child = spawnChild(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: work, MARGINALIA_SKILLS_FILE: path.join(work, 'skills.json') }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    const ask = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    ask(1, 'tools/list', {});
    if (query) ask(2, 'tools/call', { name: 'load_skill', arguments: { query } });
    const want = query ? 2 : 1;
    for (let i = 0; i < 1200 && out.split('\n').filter(Boolean).length < want; i++) await new Promise((r) => setTimeout(r, 25));
    child.kill('SIGTERM');
    const [list, search] = out.split('\n').filter(Boolean).map((l) => JSON.parse(l).result);
    return { size: JSON.stringify(list.tools.find((t) => t.name === 'load_skill')).length, description: list.tools.find((t) => t.name === 'load_skill').description, search };
  };
  const fifty = await listSize(make(50));
  const thousand = await listSize(make(1000), 'task number 777');
  assert.match(fifty.description, /- plugin-0:skill-0: Help with task number 0/);
  assert.match(thousand.description, /1000 skills are turned on, too many to list/);
  assert.match(thousand.description, /plugin-0 \(125\)/);
  assert.ok(thousand.size < fifty.size, `1,000 skills: ${thousand.size} characters; 50 skills: ${fifty.size}`);
  const found = JSON.parse(thousand.search.content[0].text);
  assert.equal(found.skills[0].name, 'plugin-1:skill-777');
});

test('without a license that includes it, generate_image refuses and makes nothing', { skip: PAID_SKIP }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-license-'));
  const child = spawn(process.execPath, [mcpBundlePath], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: root, MARGINALIA_ANALYSIS_PYTHON: '0', MARGINALIA_LICENSE_FEATURES: 'movies' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const client = new McpTestClient(child);
  try {
    const result = await client.request('tools/call', { name: 'generate_image', arguments: { prompt: 'A lighthouse' } });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Marginalia Pro/);
  } finally {
    child.kill('SIGTERM');
    await rm(root, { recursive: true, force: true });
  }
});
