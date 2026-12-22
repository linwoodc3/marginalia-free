import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
const bundlePath = path.resolve('.summarySources.test.cjs');
await esbuild.build({ entryPoints: ['src/services/summarySources.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundlePath, external: ['obsidian'] });
const m = createRequire(import.meta.url)(bundlePath);
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-drive-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(dir, { recursive: true, force: true }); });
const tools = [
  { name: 'list_files', inputSchema: { properties: { q: { type: 'string' }, page_token: { type: 'string' } }, required: ['q'] } },
  { name: 'export_file', inputSchema: { properties: { file_id: { type: 'string' }, mime_type: { type: 'string' } }, required: ['file_id', 'mime_type'] } },
];
test('calls only supported schemas, refuses unknown required fields and unsafe tools', () => {
  assert.equal(m.driveToolCall([{ ...tools[0], annotations: { readOnlyHint: false } }], 'list', ''), null);
  assert.equal(m.driveToolCall([{ ...tools[0], inputSchema: { ...tools[0].inputSchema, required: ['q', 'accountId'] } }], 'list', ''), null);
  assert.equal(m.driveToolCall([{ name: 'delete_file', inputSchema: tools[1].inputSchema }], 'read', 'x'), null);
  assert.deepEqual(m.driveToolCall(tools, 'read', 'x'), { name: 'export_file', arguments: { file_id: 'x', mime_type: 'text/plain' } });
  assert.match(m.driveToolCall(tools, 'list', "a'b").arguments.q, /a\\'b/);
  assert.equal(m.driveToolCall(tools, 'list', '', 'next', 'root').arguments.page_token, 'next');
});
test('keeps stable IDs and rejects an unreadable file listing', () => {
  assert.equal(m.parseDriveFiles({ files: [{ id: 'a', name: 'Doc', mimeType: 'text/plain' }] }, 'drive')[0].id, 'a');
  assert.throws(() => m.parseDriveFiles('unstructured text', 'drive'), /structured file list/);
  assert.throws(() => m.parseDriveFiles({files:[{name:'Missing ID'}]}, 'drive'), /coverage cannot be verified/);
});
test('cancellation stops before connector access and missing connectors remain explicit failures', async () => {
  const source = { connectorName: 'missing', id: 'doc', name: 'Report' };
  const controller = new AbortController(); controller.abort();
  await assert.rejects(m.readDriveSummarySources({}, [source], { signal: controller.signal }), /cancelled/);
  const result = await m.readDriveSummarySources({}, [source]);
  assert.equal(result.documents.length, 0);
  assert.match(result.failures[0].reason, /no longer configured/);
});
test('real MCP session paginates folders, exports documents, and reports an unreadable source', async () => {
  const server = path.join(dir, 'server.cjs');
  await writeFile(server, `const readline = require('node:readline');
const tools = ${JSON.stringify(tools)};
readline.createInterface({ input: process.stdin }).on('line', line => {
 const r = JSON.parse(line); if (r.id === undefined) return;
 let result = {};
 if (r.method === 'initialize') result = { protocolVersion:'2025-06-18', capabilities:{} };
 if (r.method === 'tools/list') result = { tools };
 if (r.method === 'tools/call') {
   const a = r.params.arguments;
   if (r.params.name === 'list_files') result = { structuredContent: a.page_token ? { files: [{ id:'bad', name:'Unreadable' }] } : { files:[{id:'doc',name:'Report'}], nextPageToken:'p2' } };
   else result = a.file_id === 'bad' ? { isError:true,content:[{type:'text',text:'Denied'}] } : {content:[{type:'text',text:'A grounded report about the project.'}]};
 }
 process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:r.id,result})+'\\n');
});`);
  const config = { type: 'local', command: [process.execPath, server] };
  const browser = new m.DriveSummaryBrowser('drive', config);
  try { assert.equal((await browser.search('')).hasMore, true); assert.equal((await browser.search('', true)).files[0].id, 'bad'); }
  finally { await browser.close(); }
  const result = await m.readDriveSummarySources({ drive: config }, [{connectorName:'drive', id:'root',name:'My Drive', mimeType:'application/vnd.google-apps.folder'}]);
  assert.equal(result.documents.length, 1);
  assert.equal(result.documents[0].text, 'A grounded report about the project.');
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].label, 'Unreadable');
});
