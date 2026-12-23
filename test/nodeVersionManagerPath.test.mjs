import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import esbuild from 'esbuild';

// npm installs made under nvm/Volta/fnm (e.g. `npm install -g @openai/codex`) must be found,
// along with the `node` their script needs. HOME is set before the module computes its list.
// The macOS and Linux layout; Windows has its own (APPDATA, nvm-windows), see npmGlobalPaths.ts.
test('program search includes nvm (newest first), Volta and fnm folders', { skip: process.platform === 'win32' && 'macOS and Linux folder layout' }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nvm-path-'));
  try {
    const home = path.join(dir, 'home');
    for (const v of ['v18.20.0', 'v22.11.0', 'v9.0.0']) await mkdir(path.join(home, '.nvm', 'versions', 'node', v, 'bin'), { recursive: true });
    const bundle = path.join(dir, 'detector.cjs');
    await esbuild.build({ entryPoints: ['src/agent/runtimeDetector.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', external: ['obsidian', 'electron'], logLevel: 'silent' });
    const out = execFileSync(process.execPath, ['-e', `console.log(require(${JSON.stringify(bundle)}).augmentedPath())`], { env: { ...process.env, HOME: home, PATH: '/usr/bin' } }).toString().trim().split(path.delimiter);
    const nvm = out.filter((d) => d.includes('.nvm'));
    assert.deepEqual(nvm.map((d) => path.basename(path.dirname(d))), ['v22.11.0', 'v18.20.0', 'v9.0.0']);
    assert.ok(out.includes(path.join(home, '.volta', 'bin')));
    assert.ok(out.includes(path.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin')));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
