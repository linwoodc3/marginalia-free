import { execFile } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';

/**
 * The one way to run a doc-tools command (PDF, Word, Excel, PowerPoint and
 * the other formats in formatRegistry.ts), so reading works out of the box
 * with no Node.js installed:
 *
 * - In Obsidian's window, main.ts installs a runner that starts doc-tools.cjs
 *   in an Electron utility process (Obsidian's own Node; its Electron binary
 *   cannot be started as Node because the RunAsNode fuse is off).
 * - Inside the agent tool server when it runs in a utility process (the tool
 *   host, toolHost.ts), doc-tools is loaded and called in-process.
 * - Elsewhere (tests, a tool server started with a real Node) it runs
 *   doc-tools.cjs with that Node, as before.
 */
export type DocToolsRunner = (docToolsPath: string, command: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

let installed: DocToolsRunner | null = null;

/** Set by the plugin in Obsidian's window; null restores the default. */
export function setDocToolsRunner(runner: DocToolsRunner | null): void {
  installed = runner;
}

/** True once the plugin has installed its runner (Obsidian's window with utility processes). */
export function hasDocToolsRunner(): boolean {
  return installed !== null;
}

/** True inside an Electron utility process, where process.execPath is not a usable Node. */
export function inUtilityProcess(): boolean {
  return Boolean((process as unknown as { parentPort?: unknown }).parentPort);
}

/** Runs one command and returns doc-tools' JSON result ({ok: true, ...} or {ok: false, error}). */
export async function runDocToolsJson(docToolsPath: string, command: string, args: Record<string, unknown>, node: string | null = process.execPath, env?: Record<string, string>): Promise<Record<string, unknown>> {
  if (installed) return installed(docToolsPath, command, args);
  if (inUtilityProcess() || !node) return runInProcess(docToolsPath, command, args, env);
  return runWithNode(node, docToolsPath, command, args, env);
}

/** Loads doc-tools.cjs into this process and calls it; it never exits or writes to stdout when loaded. */
export async function runInProcess(docToolsPath: string, command: string, args: Record<string, unknown>, env?: Record<string, string>): Promise<Record<string, unknown>> {
  // A runtime require of the shipped file: doc-tools is a separate bundle next to this one.
  const mod = require(docToolsPath) as { runDocToolsCommand?: (c: string, a: Record<string, unknown>, e?: NodeJS.ProcessEnv) => Promise<Record<string, unknown>> };
  if (typeof mod.runDocToolsCommand !== 'function') throw new Error('This doc-tools.cjs is too old to run inside Marginalia. Build and sync Marginalia again.');
  return mod.runDocToolsCommand(command, args, env ? { ...process.env, ...env } : process.env);
}

/** The previous way: a separate Node process with an arguments file. */
export async function runWithNode(node: string, docToolsPath: string, command: string, args: Record<string, unknown>, env?: Record<string, string>): Promise<Record<string, unknown>> {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-doc-tools-'));
  try {
    const argsFile = path.join(dir, 'args.json');
    writeFileSync(argsFile, JSON.stringify(args));
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(node, [docToolsPath, command, argsFile], { maxBuffer: 256 * 1024 * 1024, timeout: 120_000, env: { ...process.env, ...(env ?? {}), ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true }, (err, out, errOut) => {
        if (err && !out.trim()) reject(new Error((errOut || err.message).trim().split(/\r?\n/).pop() ?? err.message));
        else resolve(out);
      });
    });
    return parseDocToolsOutput(stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** doc-tools prints one JSON line last; anything before it is ignored. */
export function parseDocToolsOutput(stdout: string): Record<string, unknown> {
  const line = stdout.trim().split(/\r?\n/).pop() ?? '';
  try {
    return JSON.parse(line || '{}') as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'doc-tools.cjs produced no usable output' };
  }
}
