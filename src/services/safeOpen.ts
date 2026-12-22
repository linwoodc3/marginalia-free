import { shell } from 'electron';
import { stat } from 'fs/promises';
import { isLaunchablePath, LAUNCH_REFUSED } from './framePolicy';

/**
 * Opens a file or folder from a link with the system's default app, but never one that would run as
 * a program (framePolicy.ts isLaunchablePath). Returns '' on success or what to tell the person,
 * like shell.openPath. Use it for every path a page, a chat link or agent output can name.
 */
export async function openPathSafely(filePath: string): Promise<string> {
  let mode: number | undefined;
  try {
    const info = await stat(filePath);
    mode = info.isDirectory() ? undefined : info.mode;
  } catch { /* shell.openPath reports a missing file in its own words */ }
  if (isLaunchablePath(filePath, mode)) return LAUNCH_REFUSED;
  return shell.openPath(filePath);
}
