import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { augmentedPath } from '../agent/runtimeDetector';
import { isPersonalEdition } from '../license/gate';

import { t } from '../i18n/t';
/**
 * Setup installs the runtimes Marginalia works through (Claude Code, Codex,
 * OpenCode) for the person, in the background, with progress shown in
 * Marginalia: no terminal, no app download. Each uses its vendor's own
 * official one-line installer, which downloads the vendor's program and puts
 * it where the vendor normally does, so a later terminal or
 * app use shares the same program and sign-in. The lightest form of each is
 * used (a single native program; no Node, no desktop app):
 *
 * - Claude Code: claude.ai/install[.]sh | install[.]ps1 (Anthropic's native installer, no prompts).
 * - Codex: chatgpt.com/codex/install[.]sh | install[.]ps1 (the address the Codex program itself
 *   names), with CODEX_NON_INTERACTIVE=1 so it never waits for an answer.
 * - OpenCode: opencode.ai/install --no-modify-path on macOS/Linux. OpenCode v1 has no Windows
 *   installer script, so on Windows the x64 baseline package is fetched from
 *   the npm registry, its sha512 checked, and bin/opencode[.]exe put in ~/.opencode/bin
 *   (the folder OpenCode's own installer uses), as Obsidian Copilot does for OpenCode.
 *
 * Installer addresses checked 2026-12-08: each answers and redirects to the vendor's own
 * download host. Marginalia's existing checks then find the program on their own.
 */
export type InstallableRuntime = 'claude' | 'codex' | 'opencode';

export const INSTALLERS: Record<InstallableRuntime, { sh: string; ps1?: string }> = {
  claude: { sh: 'https://claude.ai/install.sh', ps1: 'https://claude.ai/install.ps1' },
  codex: { sh: 'https://chatgpt.com/codex/install.sh', ps1: 'https://chatgpt.com/codex/install.ps1' },
  opencode: { sh: 'https://opencode.ai/install' },
};

const NAME: Record<InstallableRuntime, string> = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };

/** The script Marginalia runs: PowerShell 5.1 on Windows, shell elsewhere. */
export function installScript(kind: InstallableRuntime, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') {
    const lines = ["$ErrorActionPreference = 'Stop'", "$ProgressPreference = 'SilentlyContinue'",
      '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12',
      `Write-Output 'Installing ${NAME[kind]}...'`];
    if (kind === 'claude') lines.push(`irm ${INSTALLERS.claude.ps1} | iex`);
    else if (kind === 'codex') lines.push("$env:CODEX_NON_INTERACTIVE = '1'", `irm ${INSTALLERS.codex.ps1} | iex`);
    else {
      lines.push(
        "if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { throw 'OpenCode cannot be installed automatically on this Windows ARM computer. Please install it manually.' }",
        "$package = 'opencode-windows-x64-baseline'",
        '$meta = Invoke-RestMethod -UseBasicParsing -Uri "https://registry.npmjs.org/$package/latest"',
        "Write-Output \"Downloading OpenCode $($meta.version)...\"",
        '$work = Join-Path $env:TEMP ("marginalia-opencode-" + [guid]::NewGuid())',
        'New-Item -ItemType Directory -Force -Path $work | Out-Null',
        'try {',
        "$tgz = Join-Path $work 'opencode.tgz'",
        "if (-not $meta.dist.integrity -or -not $meta.dist.integrity.StartsWith('sha512-')) { throw 'OpenCode package has no SHA512 checksum.' }",
        'Invoke-WebRequest -UseBasicParsing -Uri $meta.dist.tarball -OutFile $tgz',
        // npm's integrity is sha512-<digest>; refuse anything that doesn't match.
        "$expected = ($meta.dist.integrity -replace '^sha512-', '')",
        '$hasher = [Security.Cryptography.SHA512]::Create(); $stream = [IO.File]::OpenRead($tgz)',
        'try { $actual = [Convert]::ToBase64String($hasher.ComputeHash($stream)) } finally { $stream.Close() }',
        "if ($actual -ne $expected) { throw 'The OpenCode download did not match its published checksum.' }",
        'tar -xzf $tgz -C $work',
        'if ($LASTEXITCODE -ne 0) { throw "Could not unpack OpenCode (tar exit $LASTEXITCODE)." }',
        "$candidate = Join-Path $work 'package\\bin\\opencode.exe'",
        "if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { throw 'The OpenCode package has no executable.' }",
        '& $candidate --version | Out-Null',
        'if ($LASTEXITCODE -ne 0) { throw "OpenCode could not start (exit $LASTEXITCODE)." }',
        "$dest = Join-Path $env:USERPROFILE '.opencode\\bin'",
        'New-Item -ItemType Directory -Force -Path $dest | Out-Null',
        "$target = Join-Path $dest 'opencode.exe'",
        '$staged = Join-Path $dest ("opencode-" + [guid]::NewGuid() + ".exe")',
        '$backup = Join-Path $dest ("opencode-backup-" + [guid]::NewGuid() + ".exe")',
        'Copy-Item -LiteralPath $candidate -Destination $staged',
        'try {',
        '  if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup }',
        '  Move-Item -LiteralPath $staged -Destination $target',
        '} catch {',
        '  if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target }',
        '  throw',
        '} finally {',
        '  if (Test-Path -LiteralPath $staged) { Remove-Item -Force -LiteralPath $staged }',
        '}',
        'if (Test-Path -LiteralPath $backup) { Remove-Item -Force -LiteralPath $backup }',
        '} finally { Remove-Item -Recurse -Force -LiteralPath $work }',
      );
    }
    lines.push(`Write-Output '${NAME[kind]} is installed.'`);
    return lines.join('\r\n') + '\r\n';
  }
  // pipefail: a failed download must fail the install, not feed an empty script to the shell.
  const lines = ['set -euo pipefail', `echo 'Installing ${NAME[kind]}...'`];
  if (kind === 'claude') lines.push(`curl -fsSL ${INSTALLERS.claude.sh} | bash`);
  else if (kind === 'codex') lines.push(`curl -fsSL ${INSTALLERS.codex.sh} | CODEX_NON_INTERACTIVE=1 sh`);
  else lines.push(`curl -fsSL ${INSTALLERS.opencode.sh} | bash -s -- --no-modify-path`);
  lines.push(`echo '${NAME[kind]} is installed.'`);
  return lines.join('\n') + '\n';
}

const running = new Map<InstallableRuntime, Promise<void>>();

/**
 * Runs the installer with no window and reports each line it prints. Resolves when it
 * succeeds; rejects with the installer's last lines when it fails or takes over 15 minutes.
 * A second call while one is running joins the first.
 */
export function installRuntime(kind: InstallableRuntime, onLine: (line: string) => void = () => {}): Promise<void> {
  if (!isPersonalEdition()) return Promise.reject(new Error(t('Install the runtime from its official website, then check again in Marginalia.')));
  const already = running.get(kind);
  if (already) return already;
  const job = new Promise<void>((resolve, reject) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-install-'));
    const win = process.platform === 'win32';
    const file = path.join(dir, `install-${kind}.${win ? 'ps1' : 'sh'}`);
    writeFileSync(file, installScript(kind), { mode: 0o700 });
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: augmentedPath() };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = win
      ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', t('Bypass'), '-File', file], { env, windowsHide: true })
      : spawn('/bin/bash', [file], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    const tail: string[] = [];
    let partial = '';
    const take = (chunk: Buffer) => {
      const text = partial + chunk.toString();
      const lines = text.split(/\r?\n/);
      partial = lines.pop() ?? '';
      for (const raw of lines) {
        // Strip terminal colour codes and progress-bar carriage returns.
        // eslint-disable-next-line no-control-regex -- Installer output may contain ANSI colour codes.
        const line = raw.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').split('\r').pop()!.trim();
        if (!line) continue;
        tail.push(line); if (tail.length > 6) tail.shift();
        onLine(line);
      }
    };
    child.stdout?.on('data', take);
    child.stderr?.on('data', take);
    const timer = setTimeout(() => { child.kill(); }, 15 * 60_000);
    child.once('error', (error) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); });
    child.once('close', (code) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      if (code === 0) resolve();
      else reject(new Error(`${NAME[kind]} did not install${code === null ? t(' (stopped after 15 minutes)') : t(" (exit {0})", code)}. ${tail.slice(-3).join(' ')}`.trim()));
    });
  }).finally(() => running.delete(kind));
  running.set(kind, job);
  return job;
}
