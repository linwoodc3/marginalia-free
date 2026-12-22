import { existsSync } from 'fs';
import path from 'path';

/** Absolute helper paths only: never execute a binary discovered in an input folder. */
export function windowsSandboxExecutable(pluginDir: string): string | null {
  const override = process.env.MARGINALIA_SRT_WIN_PATH?.trim().replace(/^"(.*)"$/, '$1');
  if (override) return path.isAbsolute(override) && existsSync(override) ? override : null;
  const candidates = [
    path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Marginalia', 'runtime', 'sandbox', 'srt-win.exe'),
    path.join(pluginDir, 'sandbox', 'srt-win.exe'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

export function windowsSandboxConfig(pluginDir: string): { windows?: { srtWin: { path: string } } } {
  if (process.platform !== 'win32') return {};
  const executable = windowsSandboxExecutable(pluginDir);
  if (!executable) throw new Error('Windows analysis needs srt-win.exe. Install the Marginalia analysis runtime, or set srt_win_path in analysis-runtime.yaml. Its one-time sandbox installation must also be completed.');
  return { windows: { srtWin: { path: executable } } };
}
