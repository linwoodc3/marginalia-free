import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const analysisBundlePath = path.resolve('.analysisRuntime.crossplatform.test.cjs');
const sessionShareBundlePath = path.resolve('.sessionShare.crossplatform.test.cjs');
const openCodeBundlePath = path.resolve('.openCodeRuntime.crossplatform.test.cjs');
const runtimeDetectorWinBundlePath = path.resolve('.runtimeDetector.win32.crossplatform.test.cjs');
const processUtilWinBundlePath = path.resolve('.processUtil.win32.crossplatform.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisRuntime.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: analysisBundlePath,
  external: ['@anthropic-ai/sandbox-runtime'],
});

await esbuild.build({
  entryPoints: [path.resolve('src/agent/processUtil.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { 'process.platform': '"win32"' },
  outfile: processUtilWinBundlePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/agent/sessionShare.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: sessionShareBundlePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/agent/openCodeRuntime.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: openCodeBundlePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/agent/runtimeDetector.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { 'process.platform': '"win32"' },
  outfile: runtimeDetectorWinBundlePath,
});

const require = createRequire(import.meta.url);
const { shellQuote, analysisPythonCommand } = require(analysisBundlePath);
const { exportSessionBundle, importSessionBundle } = require(sessionShareBundlePath);
const { quoteForCmdExe, promptNeedsFileOffload } = require(openCodeBundlePath);
const { augmentedPath, detectOpenCode, findExecutable } = require(runtimeDetectorWinBundlePath);
const { windowsTaskkillArgs, utf8LineSplitter } = require(processUtilWinBundlePath);

test.after(async () => {
  await rm(analysisBundlePath, { force: true });
  await rm(sessionShareBundlePath, { force: true });
  await rm(openCodeBundlePath, { force: true });
  await rm(runtimeDetectorWinBundlePath, { force: true });
  await rm(processUtilWinBundlePath, { force: true });
});

test('analysis command quoting uses Windows rules when targeting cmd.exe', () => {
  assert.equal(shellQuote('C:\\Users\\Jane Doe\\analysis.py', 'win32'), '"C:\\Users\\Jane Doe\\analysis.py"');
  assert.equal(shellQuote("/tmp/Jane's analysis.py", 'linux'), "'/tmp/Jane'\\''s analysis.py'");
});

test('Windows sandbox launches Python through PowerShell with literal paths', () => {
  assert.equal(analysisPythonCommand("C:\\Users\\Jane's %Work%\\python.exe", 'C:\\Vault & Research\\analysis.py', 'win32'), "& 'C:\\Users\\Jane''s %Work%\\python.exe' 'C:\\Vault & Research\\analysis.py'");
});

test('session bundles round-trip paths with spaces and shell metacharacters without OS archive tools', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-bundle-'));
  const record = {
    permissionProfile: 'readOnly', providerId: 'local', modelId: 'test',
    createdAt: '2026-10-03', updatedAt: '2026-10-03',
    transcript: [{ role: 'user', text: 'Summarize this file', attachments: [{ name: 'brief.docx', kind: 'file' }] }],
  };
  try {
    const file = await exportSessionBundle(record, path.join(root, 'Vault & Research [draft]'), 'conversation', root, false);
    assert.deepEqual(await importSessionBundle(file, root, false), record);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('OpenCode Windows shell command quoting covers cmd metacharacters without spaces', () => {
  assert.equal(quoteForCmdExe('plain'), 'plain');
  assert.equal(quoteForCmdExe('C:\\Vault&Research\\file.md'), '"C:\\Vault&Research\\file.md"');
  assert.equal(quoteForCmdExe('100% done!'), '"100^% done^!"');
  assert.equal(quoteForCmdExe('say "hello"'), '"say ""hello"""');
});

test('shell-sensitive prompts and large UTF-8 pastes are offloaded without platform-specific truncation', () => {
  const longPrompt = 'x'.repeat(6001);
  const shortPrompt = 'a short message';

  // Long prompt + shell required (Windows opencode[.]cmd shim) — this is the
  // real failure mode: cmd[.]exe's ~8191-char total command-line limit would
  // otherwise silently truncate or fail to spawn.
  assert.equal(promptNeedsFileOffload(longPrompt, true), true);
  // Long prompt but NOT shell-required (macOS/Linux, or a Windows opencode[.]exe
  // that isn't a [.]cmd shim) — real argv via CreateProcess/ARG_MAX, no cmd[.]exe
  // line-length ceiling to worry about, so no offload needed.
  assert.equal(promptNeedsFileOffload(longPrompt, false), false);
  // A message opening with "-" (a list, "---" front matter) is read by `opencode run` as an option.
  assert.equal(promptNeedsFileOffload('---\ntitle: x\n---', false), true);
  assert.equal(promptNeedsFileOffload('- one\n- two', false), true);
  assert.equal(promptNeedsFileOffload('User request:\n- one', false), false);
  for (const shell of [false, true]) {
    assert.equal(promptNeedsFileOffload('x'.repeat(200_000), shell), true);
    assert.equal(promptNeedsFileOffload('界'.repeat(6000), shell), true);
  }
  // Short prompt on the shell path — well under the limit, no offload needed
  // even though shell IS required.
  assert.equal(promptNeedsFileOffload(shortPrompt, true), false);
  for (const text of ['first line\nsecond line', 'Use 20% of %TEMP%', 'say "hello"', 'Keep it!', 'x^2']) {
    assert.equal(promptNeedsFileOffload(text, true), true);
    assert.equal(promptNeedsFileOffload(text, false), false);
  }
});

test('Windows OpenCode detection reads Path env and tries PATHEXT for extensionless overrides', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-win-detect-'));
  const shim = path.join(dir, 'opencode.cmd');
  await writeFile(shim, process.platform === 'win32' ? '@echo off\r\necho 1.2.3-test\r\n' : '#\u0021/bin/sh\nprintf "1.2.3-test\\n"\n', 'utf8');
  await chmod(shim, 0o755);

  const oldPATH = process.env.PATH;
  const oldPath = process.env.Path;
  const oldPATHEXT = process.env.PATHEXT;
  try {
    process.env.PATH = '';
    process.env.Path = dir;
    process.env.PATHEXT = '.EXE;.CMD;.BAT';

    assert.equal(findExecutable('opencode'), shim);
    assert.equal(findExecutable('opencode', path.join(dir, 'opencode')), shim);
    assert.equal(findExecutable('opencode', dir), shim, 'a folder override must find the executable inside it');
    assert.match(augmentedPath(), new RegExp(`^${escapeRegExp(dir)}(?:;|$)`));

    const detected = await detectOpenCode(path.join(dir, 'opencode'));
    assert.equal(detected.installed, true);
    assert.equal(detected.executablePath, shim);
    assert.equal(detected.version, '1.2.3-test');
  } finally {
    if (oldPATH === undefined) delete process.env.PATH;
    else process.env.PATH = oldPATH;
    if (oldPath === undefined) delete process.env.Path;
    else process.env.Path = oldPath;
    if (oldPATHEXT === undefined) delete process.env.PATHEXT;
    else process.env.PATHEXT = oldPATHEXT;
    await rm(dir, { recursive: true, force: true });
  }
});

test('Windows OpenCode detection ignores the extensionless npm shim that causes spawn ENOENT', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-win-bare-shim-'));
  const bareShim = path.join(dir, 'opencode');
  const cmdShim = path.join(dir, 'opencode.cmd');
  await writeFile(bareShim, '#\u0021/bin/sh\n# npm POSIX shim; not runnable by Windows CreateProcess\n', 'utf8');
  await writeFile(cmdShim, process.platform === 'win32' ? '@echo off\r\necho 4.0.0-cmd-test\r\n' : '#\u0021/bin/sh\nprintf "4.0.0-cmd-test\\n"\n', 'utf8');
  await chmod(bareShim, 0o755);
  await chmod(cmdShim, 0o755);
  const oldPATH = process.env.PATH;
  const oldPath = process.env.Path;
  try {
    process.env.PATH = '';
    process.env.Path = dir;
    assert.equal(findExecutable('opencode'), cmdShim);
    assert.equal(findExecutable('opencode', bareShim), cmdShim);
    const detected = await detectOpenCode();
    assert.equal(detected.installed, true);
    assert.equal(detected.executablePath, cmdShim);
    assert.equal(detected.version, '4.0.0-cmd-test');
  } finally {
    if (oldPATH === undefined) delete process.env.PATH;
    else process.env.PATH = oldPATH;
    if (oldPath === undefined) delete process.env.Path;
    else process.env.Path = oldPath;
    await rm(dir, { recursive: true, force: true });
  }
});

test('Windows OpenCode detection replaces a missing .cmd override with a sibling executable', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-win-sibling-'));
  const executable = path.join(dir, 'opencode.exe');
  if (process.platform === 'win32') await copyFile(process.execPath, executable);
  else await writeFile(executable, '#\u0021/bin/sh\nprintf "2.0.0-test\\n"\n', 'utf8');
  await chmod(executable, 0o755);
  try {
    assert.equal(findExecutable('opencode', path.join(dir, 'opencode.cmd')), executable);
    const detected = await detectOpenCode(path.join(dir, 'opencode.cmd'));
    assert.equal(detected.installed, true);
    assert.equal(detected.executablePath, executable);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Windows runtime does not claim a PowerShell-only shim is directly runnable', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-win-ps1-'));
  await writeFile(path.join(dir, 'opencode.ps1'), 'Write-Output "not directly executable"', 'utf8');
  const oldPATH = process.env.PATH;
  const oldPath = process.env.Path;
  const oldPATHEXT = process.env.PATHEXT;
  try {
    process.env.PATH = '';
    process.env.Path = dir;
    process.env.PATHEXT = '.PS1';
    assert.equal(findExecutable('opencode'), null);
  } finally {
    if (oldPATH === undefined) delete process.env.PATH;
    else process.env.PATH = oldPATH;
    if (oldPath === undefined) delete process.env.Path;
    else process.env.Path = oldPath;
    if (oldPATHEXT === undefined) delete process.env.PATHEXT;
    else process.env.PATHEXT = oldPATHEXT;
    await rm(dir, { recursive: true, force: true });
  }
});

test('Windows OpenCode detection finds the installed npm package executable when opencode.cmd is missing', async () => {
  const appData = await mkdtemp(path.join(tmpdir(), 'marginalia-opencode-win-npm-package-'));
  const packageBin = path.join(appData, 'npm', 'node_modules', 'opencode-ai', 'bin');
  const executable = path.join(packageBin, 'opencode.exe');
  await mkdir(packageBin, { recursive: true });
  if (process.platform === 'win32') await copyFile(process.execPath, executable);
  else await writeFile(executable, '#\u0021/bin/sh\nprintf "3.0.0-package-test\\n"\n', 'utf8');
  await chmod(executable, 0o755);
  const oldAPPDATA = process.env.APPDATA;
  const oldPATH = process.env.PATH;
  const oldPath = process.env.Path;
  try {
    process.env.APPDATA = appData;
    process.env.PATH = '';
    process.env.Path = '';
    assert.equal(findExecutable('opencode'), executable);
    const detected = await detectOpenCode();
    assert.equal(detected.installed, true);
    assert.equal(detected.executablePath, executable);
    assert.equal(detected.version, process.platform === 'win32' ? process.version : '3.0.0-package-test');
  } finally {
    if (oldAPPDATA === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = oldAPPDATA;
    if (oldPATH === undefined) delete process.env.PATH;
    else process.env.PATH = oldPATH;
    if (oldPath === undefined) delete process.env.Path;
    else process.env.Path = oldPath;
    await rm(appData, { recursive: true, force: true });
  }
});

test('Windows persistent-server shutdown targets the complete process tree', () => {
  assert.deepEqual(windowsTaskkillArgs(4321), ['/pid', '4321', '/T', '/F']);
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('CLI output keeps multi-byte characters intact when they straddle a chunk boundary', () => {
  const text = 'Résumé — naïve 東京 📊 done';
  const bytes = Buffer.from(`{"text":"${text}"}\r\n{"next":1}\r\n{"tail":"é`, 'utf8');
  // Every split point, so each multi-byte character gets cut mid-sequence at least once.
  for (let cut = 1; cut < bytes.length; cut++) {
    const lines = [];
    const splitter = utf8LineSplitter((line) => lines.push(line));
    splitter.push(bytes.subarray(0, cut));
    splitter.push(bytes.subarray(cut));
    assert.deepEqual(lines, [`{"text":"${text}"}`, '{"next":1}'], `split at byte ${cut}`);
    assert.equal(splitter.end(), '{"tail":"é');
  }
});
