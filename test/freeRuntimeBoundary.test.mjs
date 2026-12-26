import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
import { freeSourcePlugin, freeStandInPlugin } from '../scripts/paid-modules.mjs';

const root = path.resolve(import.meta.dirname, '..');

test('Free tool server exposes useful tools and no Pro or Team tools', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-free-tools-'));
  const outfile = path.join(dir, 'server.cjs');
  let child;
  try {
    await esbuild.build({
      entryPoints: [path.join(root, 'src/agent/analysisMcpServer.ts')],
      bundle: true, outfile, platform: 'node', format: 'cjs', target: 'node20',
      logLevel: 'silent', plugins: [freeStandInPlugin(root), freeSourcePlugin(root)],
      external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', 'react', 'react/jsx-runtime', 'react-dom', 'remotion', '@remotion/*'],
      loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text' },
      define: { __MARGINALIA_EDITION__: '"free"', __MARGINALIA_HELP__: '{}', __MARGINALIA_SIGN_IN_APPS__: '{}', 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
      banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
    });
    child = spawn(process.execPath, [outfile], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: dir, MARGINALIA_ANALYSIS_PYTHON: '0' }, stdio: ['pipe', 'pipe', 'pipe'] });
    const listed = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Free tool server did not answer')), 10_000);
      child.stdout.on('data', (data) => {
        output += data;
        const newline = output.indexOf('\n');
        if (newline < 0) return;
        clearTimeout(timer);
        try { resolve(JSON.parse(output.slice(0, newline)).result.tools); }
        catch (error) { reject(error); }
      });
      child.once('error', reject);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n');
    });
    const names = listed.map((tool) => tool.name);
    for (const name of ['read_file', 'doc_tool', 'scholar_search', 'web_fetch', 'make_report']) assert.ok(names.includes(name), `${name} should be in Free`);
    for (const name of ['make_evidence_explorer', 'team_journal', 'year_notes', 'make_movie', 'outlook_draft', 'outlook_hold', 'shared_files']) assert.ok(!names.includes(name), `${name} is paid`);
    // Free since 2026-12-25: reading through connectors, image generation, and the first scheduled jobs.
    for (const name of ['schedule_draft']) assert.ok(names.includes(name), `${name} should be in Free`);
  } finally {
    child?.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
