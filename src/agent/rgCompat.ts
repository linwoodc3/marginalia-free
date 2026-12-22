import { promises as fs } from 'fs';
import path from 'path';
import { globMatches, globToRegExp } from './nativeSearch';

/**
 * A Node stand-in for the one ripgrep command the Python sandbox
 * (@anthropic-ai/sandbox-runtime, Linux) runs before each analysis: list the
 * files under a folder that match dangerous-file globs, so it can deny them.
 * Marginalia relies only on what it ships (Node), never on OS tools, so the
 * sandbox calls this instead of `rg` on every machine:
 *
 *   node marginalia-analysis-mcp.cjs --marginalia-rg --files --hidden
 *     --max-depth N (--iglob G)... -g '!**\/node_modules/**' <folder>
 *
 * It prints matching paths and exits 0, or exits 1 when nothing matches (as
 * rg does). Unlike rg it does not skip .gitignored files, so it finds at
 * least as much; for a deny list, more is the safe direction. Any argument
 * it does not understand is an error (exit 2), never silently ignored.
 */

export const RG_COMPAT_FLAG = '--marginalia-rg';
/** Hard stops so a huge folder cannot outlast the sandbox's 10-second limit. */
const MAX_ENTRIES = 200_000;
const TIME_LIMIT_MS = 8_000;

export interface RgCompatArgs { target: string; maxDepth: number; hidden: boolean; include: string[]; exclude: string[] }

export function parseRgCompatArgs(args: string[]): RgCompatArgs {
  const parsed: RgCompatArgs = { target: '', maxDepth: Infinity, hidden: false, include: [], exclude: [] };
  let files = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === RG_COMPAT_FLAG) continue;
    if (a === '--files') files = true;
    else if (a === '--hidden') parsed.hidden = true;
    else if (a === '--max-depth') {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 0) throw new Error(`--max-depth needs a whole number, got ${JSON.stringify(args[i])}`);
      parsed.maxDepth = n;
    } else if (a === '--iglob' || a === '-g' || a === '--glob') {
      const g = args[++i];
      if (typeof g !== 'string') throw new Error(`${a} needs a pattern`);
      // Glob case: --iglob ignores case; -g follows ripgrep (case-sensitive), but a deny list errs toward matching.
      (g.startsWith('!') ? parsed.exclude : parsed.include).push(g.replace(/^!/, ''));
    } else if (a.startsWith('-')) throw new Error(`Unsupported argument ${a}`);
    else if (!parsed.target) parsed.target = a;
    else throw new Error(`More than one folder given: ${a}`);
  }
  if (!files) throw new Error('Only --files listing is supported.');
  if (!parsed.target) throw new Error('No folder given.');
  return parsed;
}

/** Paths as ripgrep prints them: the folder as given, joined with the path below it. */
export async function rgCompatList(args: string[]): Promise<{ lines: string[]; code: number }> {
  const opts = parseRgCompatArgs(args);
  const include = opts.include.map((g) => globToRegExp(g, false));
  const exclude = opts.exclude.map((g) => globToRegExp(g, false));
  const started = Date.now();
  const lines: string[] = [];
  let seen = 0;
  // Breadth-first with explicit depth: depth 1 is the files directly in the folder, as --max-depth counts.
  let level: { dir: string; rel: string }[] = [{ dir: opts.target, rel: '' }];
  for (let depth = 1; level.length && depth <= opts.maxDepth; depth++) {
    const next: { dir: string; rel: string }[] = [];
    for (const { dir, rel } of level) {
      let entries;
      try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (++seen > MAX_ENTRIES || Date.now() - started > TIME_LIMIT_MS) return { lines, code: lines.length ? 0 : 1 };
        if (!opts.hidden && entry.name.startsWith('.')) continue;
        const relPath = rel ? `${rel}/${entry.name}` : entry.name;
        // Directories excluded by a pattern are not entered; symlinks are not followed, as ripgrep's default.
        if (exclude.some((g) => globMatches(g, relPath) || globMatches(g, `${relPath}/x`))) continue;
        if (entry.isDirectory()) { next.push({ dir: path.join(dir, entry.name), rel: relPath }); continue; }
        if (!entry.isFile() && !entry.isSymbolicLink()) continue;
        if (include.length && !include.some((g) => globMatches(g, relPath))) continue;
        lines.push(path.join(opts.target, ...relPath.split('/')));
      }
    }
    level = next;
  }
  return { lines, code: lines.length ? 0 : 1 };
}

/** Command-line entry: prints the list and returns ripgrep's exit code. */
export async function runRgCompat(args: string[]): Promise<number> {
  let out = '';
  let code: number;
  try {
    const result = await rgCompatList(args);
    out = result.lines.length ? `${result.lines.join('\n')}\n` : '';
    code = result.code;
  } catch (err) {
    process.stderr.write(`marginalia file listing: ${(err as Error).message}\n`);
    return 2;
  }
  // Wait for the pipe to take everything: exiting first can cut the list short.
  await new Promise<void>((resolve) => (out ? process.stdout.write(out, () => resolve()) : resolve()));
  return code;
}

/**
 * The sandbox's ripgrep setting: this listing, run by the same Node that runs
 * the tool server. In Obsidian's tool host (an Electron utility process)
 * process.execPath is Obsidian's helper, which cannot run scripts, so the
 * installed Node the host passed along is used instead.
 */
export function sandboxRipgrepConfig(serverScript: string): { command: string; args: string[] } {
  const inUtility = Boolean((process as unknown as { parentPort?: unknown }).parentPort);
  const command = inUtility ? (process.env.MARGINALIA_NODE_EXECUTABLE || 'node') : process.execPath;
  return { command, args: [serverScript, RG_COMPAT_FLAG] };
}
