import { spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { parse } from 'yaml';
import { augmentedPath } from './runtimeDetector';

export const ANALYSIS_R_PATH_ENV = 'MARGINALIA_ANALYSIS_R_PATH';
export interface RRuntime { executablePath: string; readPaths: string[] }
let rExecutableForTests = '';

export function configureRRuntimeForTests(executablePath: string): void {
  rExecutableForTests = executablePath;
}

/** The R that the installer registered in analysis-runtime.yaml beside the tool server, if any. */
function registeredR(pluginDir: string): string {
  try {
    const value = (parse(readFileSync(path.join(pluginDir, 'analysis-runtime.yaml'), 'utf8')) as Record<string, unknown> | null)?.r_executable;
    return typeof value === 'string' && value.trim() ? path.resolve(pluginDir, value.trim()) : '';
  } catch { return ''; }
}

function candidates(explicit: string): string[] {
  const name = process.platform === 'win32' ? 'Rscript.exe' : 'Rscript';
  const pluginDir = process.argv[1] ? path.dirname(process.argv[1]) : '';
  const local = pluginDir ? path.join(pluginDir, '.marginalia-r', 'bin', name) : '';
  return [...new Set([explicit, rExecutableForTests, process.env[ANALYSIS_R_PATH_ENV], pluginDir ? registeredR(pluginDir) : '', local].filter((value): value is string => !!value))];
}

function probe(executablePath: string): RRuntime | null {
  if (!existsSync(executablePath)) return null;
  const result = spawnSync(executablePath, ['--vanilla', '-e', 'cat(R.home(), "\\n", paste(.libPaths(), collapse="\\n"), sep="")'], {
    encoding: 'utf8', windowsHide: true, timeout: 8000,
    env: { PATH: augmentedPath(), HOME: os.tmpdir(), R_ENVIRON_USER: path.join(os.tmpdir(), 'marginalia-no-renviron'), R_PROFILE_USER: path.join(os.tmpdir(), 'marginalia-no-rprofile') },
  });
  if (result.error || result.status !== 0) return null;
  const roots = result.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (!roots.length) return null;
  const prefix = path.dirname(path.dirname(path.resolve(executablePath)));
  return { executablePath: path.resolve(executablePath), readPaths: [...new Set([prefix, path.dirname(executablePath), ...roots].map((p) => path.resolve(p)))] };
}

export function resolveRRuntime(explicit = ''): RRuntime {
  for (const candidate of candidates(explicit)) {
    const runtime = probe(candidate);
    if (runtime) return runtime;
  }
  throw new Error('R analysis is unavailable. Build the private R bundle with `npm run setup:analysis-r`, or register Rscript with MARGINALIA_ANALYSIS_R_PATH.');
}

export function describeRRuntime(explicit = ''): { available: boolean; executablePath: string | null; version: string | null; packages: Record<string, string | null> } {
  try {
    const runtime = resolveRRuntime(explicit);
    const code = 'cat(R.version.string,"\\n"); for (name in c("ggplot2","dplyr","readr")) cat(name,"\\t",tryCatch(as.character(packageVersion(name)),error=function(e) ""),"\\n",sep="")';
    const result = spawnSync(runtime.executablePath, ['--vanilla', '-e', code], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
    const lines = result.status === 0 ? result.stdout.trim().split(/\r?\n/) : [];
    const packages = Object.fromEntries(lines.slice(1).map((line) => { const [name, version] = line.split('\t'); return [name, version || null]; }));
    return { available: true, executablePath: runtime.executablePath, version: lines[0] || null, packages };
  } catch {
    return { available: false, executablePath: null, version: null, packages: {} };
  }
}
