// A tool server crash must name its cause, not Node's closing version line (seen live on Windows).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { mkdtemp } from 'node:fs/promises';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-crash-reason-'));
const out = path.join(dir, 'toolHost.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/toolHost.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent', external: ['electron', 'obsidian'] });
const { crashReason } = await import(pathToFileURL(out).href);

test('a Node crash names the error and where it happened, not the Node version', () => {
  const stderr = [
    'C:\\Users\\me\\Desktop\\Vault\\.obsidian\\plugins\\marginalia\\marginalia-analysis-mcp.cjs:12',
    '  const x = y.z;', '            ^', '',
    "TypeError: Cannot read properties of undefined (reading 'z')",
    '    at Object.<anonymous> (C:\\Users\\me\\marginalia-analysis-mcp.cjs:12:13)',
    '    at Module._compile (node:internal/modules/cjs/loader:1554:14)', '',
    'Node.js v24.22.1', '',
  ].join('\r\n');
  const reason = crashReason(stderr);
  assert.match(reason, /^TypeError: Cannot read properties of undefined \(reading 'z'\)/);
  assert.match(reason, /marginalia-analysis-mcp\.cjs:12:13/);
  assert.doesNotMatch(reason, /Node\.js v24/);
});

test('coded errors and plain messages are kept', () => {
  assert.match(crashReason("Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'x'\n    at a (b:1:1)\nNode.js v24.1.0"), /^Error \[ERR_MODULE_NOT_FOUND\]: Cannot find module 'x' \(at a \(b:1:1\)\)/);
  assert.equal(crashReason('[marginalia-analysis-mcp] vault folder missing\n'), '[marginalia-analysis-mcp] vault folder missing');
  assert.equal(crashReason(''), undefined);
});
