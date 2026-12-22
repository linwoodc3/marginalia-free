import { toText } from './toText';
import { FileSystemAdapter } from 'obsidian';
import { spawn } from 'child_process';
import { writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import type MarginaliaPlugin from '../main';
import { augmentedPath, quoteForCmdExe, requiresShellToSpawn } from '../agent/runtimeDetector';
import { cleanupVaultTemp, scratchMkdtemp } from '../agent/vaultTemp';
import { analysisNodeExecutable } from '../agent/analysisRuntimeDescriptor';
import { hasDocToolsRunner, runDocToolsJson } from '../agent/docToolsRun';

import { t } from '../i18n/t';
export function readDocxPreview(plugin: MarginaliaPlugin, inputPath: string): Promise<{ html: string; warnings: string[] }> {
  return runDocToolsForPlugin(plugin, 'docx-to-html', { inputPath });
}

export function runDocToolsForPlugin<T>(plugin: MarginaliaPlugin, subcommand: string, args: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const adapter = plugin.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      reject(new Error(t('Document preview and editing require the desktop app with a local filesystem vault.')));
      return;
    }
    const vaultPath = adapter.getBasePath();
    // Obsidian's own Node (an Electron utility process): no Node.js install needed.
    if (hasDocToolsRunner()) {
      runDocToolsJson(path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'doc-tools.cjs'), subcommand, args).then((parsed) => {
        if (parsed.ok) resolve(parsed as unknown as T);
        else reject(new Error(toText(parsed.error || 'doc-tools.cjs failed')));
      }, reject);
      return;
    }
    const node = analysisNodeExecutable(path.join(vaultPath, '.obsidian', 'plugins', 'marginalia'));
    if (!node) {
      reject(new Error(t('Node.js was not found. Install Node.js 20 or later to preview and edit document files.')));
      return;
    }
    const scriptPath = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'doc-tools.cjs');
    const scratchDir = scratchMkdtemp(vaultPath, plugin.settings.vaultOnlyTempFiles, 'marginalia-doc-tools-args-', os.tmpdir());
    const argsPath = path.join(scratchDir, 'args.json');
    writeFileSync(argsPath, JSON.stringify(args), 'utf8');
    const env = { ...process.env, PATH: augmentedPath(), Path: augmentedPath() };
    const child = requiresShellToSpawn(node)
      ? spawn([node, scriptPath, subcommand, argsPath].map(quoteForCmdExe).join(' '), { env, shell: true, windowsHide: true })
      : spawn(node, [scriptPath, subcommand, argsPath], { env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    // setEncoding decodes across chunk boundaries; per-chunk toString() would
    // garble any multi-byte character split between two chunks.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (stdout += chunk));
    child.stderr.on('data', (chunk: string) => (stderr += chunk));
    child.on('error', (err) => {
      cleanupVaultTemp(scratchDir);
      reject(err);
    });
    // 'close', not 'exit': 'exit' can fire before stdout has drained, and a
    // large result (a 400 KB workbook reads back as ~1 MB of JSON) then
    // parses as truncated output.
    child.on('close', () => {
      cleanupVaultTemp(scratchDir);
      try {
        const parsed = JSON.parse(stdout.trim().split('\n').pop() ?? '{}') as { ok: boolean; error?: string } & T;
        if (parsed.ok) resolve(parsed);
        else reject(new Error(parsed.error || stderr.trim() || 'doc-tools.cjs failed'));
      } catch {
        reject(new Error(stderr.trim() || 'doc-tools.cjs produced no usable output'));
      }
    });
  });
}
