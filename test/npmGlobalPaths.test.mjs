import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'npm-paths-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const bundle = path.join(dir, 'paths.cjs');
await esbuild.build({ entryPoints: ['src/agent/npmGlobalPaths.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { npmGlobalBinDirs, npmrcPrefix, npmCodexExecutables } = createRequire(import.meta.url)(bundle);

test('.npmrc prefix expands ~, $HOME, ${VAR} and %VAR%', () => {
  assert.equal(npmrcPrefix('registry=x\nprefix=~/.npm-global\n', '/home/u', {}), '/home/u/.npm-global');
  assert.equal(npmrcPrefix('prefix = "${HOME}/npm"', '/home/u', {}), '/home/u/npm');
  assert.equal(npmrcPrefix('prefix=$NPMDIR/g', '/home/u', { NPMDIR: '/opt/n' }), '/opt/n/g');
  assert.equal(npmrcPrefix('prefix=%APPDATA%\\npm-custom', 'C:\\Users\\u', { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }), 'C:\\Users\\u\\AppData\\Roaming\\npm-custom');
  assert.equal(npmrcPrefix('registry=x', '/home/u', {}), '');
});

test('Windows: npm default, custom prefix, nvm-windows, Volta, fnm, Scoop, pnpm, Yarn, Bun', () => {
  const home = 'C:\\Users\\u';
  const dirs = npmGlobalBinDirs({
    platform: 'win32', home,
    env: { APPDATA: `${home}\\AppData\\Roaming`, LOCALAPPDATA: `${home}\\AppData\\Local`, ProgramFiles: 'C:\\Program Files', NVM_HOME: `${home}\\AppData\\Roaming\\nvm`, NVM_SYMLINK: 'C:\\nvm4w\\nodejs', NPM_CONFIG_PREFIX: 'D:\\npm' },
    listDir: (d) => d.endsWith('\\nvm') ? ['v18.20.0', 'v22.11.0', 'settings.txt'] : [],
    readText: () => 'prefix=%APPDATA%\\npm-rc',
  });
  for (const want of ['D:\\npm', `${home}\\AppData\\Roaming\\npm-rc`, `${home}\\AppData\\Roaming\\npm`, 'C:\\Program Files\\nodejs', 'C:\\nvm4w\\nodejs',
    `${home}\\AppData\\Local\\Volta\\bin`, `${home}\\AppData\\Roaming\\fnm\\aliases\\default`, `${home}\\scoop\\persist\\nodejs\\bin`,
    `${home}\\AppData\\Local\\pnpm`, `${home}\\AppData\\Local\\Yarn\\bin`, `${home}\\.bun\\bin`]) assert.ok(dirs.includes(want), want);
  assert.deepEqual(dirs.filter((d) => d.includes('\\nvm\\v')), [`${home}\\AppData\\Roaming\\nvm\\v22.11.0`, `${home}\\AppData\\Roaming\\nvm\\v18.20.0`]);
  assert.ok(dirs.indexOf('D:\\npm') < dirs.indexOf(`${home}\\AppData\\Roaming\\npm`), 'user prefix first');
});

test('macOS/Linux: Homebrew, /usr/local, custom prefixes, nvm, n, Volta, fnm, asdf, mise, nodenv, pnpm, Yarn, Bun', () => {
  const home = '/home/u';
  const dirs = npmGlobalBinDirs({
    platform: 'linux', home, env: { N_PREFIX: '/opt/n' },
    listDir: (d) => d === '/home/u/.nvm/versions/node' ? ['v20.1.0', 'v22.11.0'] : [],
    readText: () => 'prefix=~/.npm-custom',
  });
  for (const want of ['/home/u/.npm-custom/bin', '/opt/homebrew/bin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin', '/home/u/.npm-global/bin', '/home/u/.npm-packages/bin',
    '/home/u/.nvm/versions/node/v22.11.0/bin', '/opt/n/bin', '/home/u/.volta/bin', '/home/u/.local/share/fnm/aliases/default/bin', '/home/u/Library/Application Support/fnm/aliases/default/bin',
    '/home/u/.asdf/shims', '/home/u/.local/share/mise/shims', '/home/u/.nodenv/shims', '/home/u/Library/pnpm', '/home/u/.local/share/pnpm', '/home/u/.yarn/bin', '/home/u/.bun/bin']) assert.ok(dirs.includes(want), want);
  assert.ok(dirs.indexOf('/home/u/.nvm/versions/node/v22.11.0/bin') < dirs.indexOf('/home/u/.nvm/versions/node/v20.1.0/bin'), 'newest nvm first');
});

test('npm Codex native program paths follow @openai/codex 0.174.0 layout', () => {
  assert.ok(npmCodexExecutables('C:\\Users\\u\\AppData\\Roaming\\npm', 'win32', 'x64').includes('C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\node_modules\\@openai\\codex-win32-x64\\vendor\\x86_64-pc-windows-msvc\\bin\\codex.exe'));
  assert.ok(npmCodexExecutables('/usr/local/bin', 'linux', 'x64').includes('/usr/local/lib/node_modules/@openai/codex/node_modules/@openai/codex-linux-x64/vendor/x86_64-unknown-linux-musl/bin/codex'));
  assert.ok(npmCodexExecutables('/opt/homebrew/bin', 'darwin', 'arm64').includes('/opt/homebrew/lib/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex'));
  assert.deepEqual(npmCodexExecutables('/x', 'freebsd', 'x64'), []);
});

test('Codex is found through the npm package when npm\'s Node script cannot run', { skip: process.platform === 'win32' }, async () => {
  const home = path.join(dir, 'home'), prefix = path.join(home, '.npm-global');
  const triple = { 'darwin-x64': 'x86_64-apple-darwin', 'darwin-arm64': 'aarch64-apple-darwin', 'linux-x64': 'x86_64-unknown-linux-musl', 'linux-arm64': 'aarch64-unknown-linux-musl' }[`${process.platform}-${process.arch}`];
  const pkg = `codex-${process.platform}-${process.arch}`;
  const nativeDir = path.join(prefix, 'lib', 'node_modules', '@openai', 'codex', 'node_modules', '@openai', pkg, 'vendor', triple, 'bin');
  await mkdir(nativeDir, { recursive: true }); await mkdir(path.join(prefix, 'bin'), { recursive: true });
  // npm's shim fails like it does under Node 10; the native program answers.
  await writeFile(path.join(prefix, 'bin', 'codex'), '#\u0021/bin/sh\necho "SyntaxError: Cannot use import statement outside a module" >&2\nexit 1\n', { mode: 0o755 });
  await writeFile(path.join(nativeDir, 'codex'), '#\u0021/bin/sh\necho "codex-cli 0.174.0"\n', { mode: 0o755 });
  const runtimeBundle = path.join(dir, 'runtime.cjs');
  await esbuild.build({ entryPoints: ['src/agent/subscriptionRuntime.ts'], outfile: runtimeBundle, bundle: true, platform: 'node', format: 'cjs', external: ['obsidian', 'electron'], logLevel: 'silent' });
  const out = execFileSync(process.execPath, ['-e', `require(${JSON.stringify(runtimeBundle)}).detectSubscriptionRuntime('codex').then(s=>console.log(JSON.stringify(s)))`],
    { env: { HOME: home, PATH: '/usr/bin:/bin' } }).toString();
  const status = JSON.parse(out);
  assert.equal(status.installed, true, out);
  assert.equal(status.executablePath, path.join(nativeDir, 'codex'));
});
