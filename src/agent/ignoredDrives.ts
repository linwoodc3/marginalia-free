import path from 'path';
import { appendFileSync, mkdirSync, readFileSync } from 'fs';
import { validPrivatePath } from './privatePaths';

/** A harmless example until someone mounts a drive at this path. */
export const EXAMPLE_IGNORED_DRIVE = process.platform === 'win32' ? 'Z:\\Chips' : '/Volumes/Chips';

export function ignoredDrivePath(input: string, vaultPath: string): string | null {
  const value = input.trim();
  if (!path.isAbsolute(value) || !validPrivatePath(value, vaultPath)) return null;
  return path.resolve(value);
}

export function sameIgnoredDrive(a: string, b: string): boolean {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? left.toLowerCase() === right.toLowerCase() : left === right;
}

export function cleanIgnoredDrives(values: unknown, vaultPath: string): string[] {
  if (!Array.isArray(values)) return [];
  const result: string[] = [];
  for (const value of values) {
    const checked = typeof value === 'string' ? ignoredDrivePath(value, vaultPath) : null;
    if (checked && !result.some(existing => sameIgnoredDrive(existing, checked))) result.push(checked);
  }
  return result;
}

/** Load saved hidden locations without creating any defaults. */
export function loadedHiddenLocations(privateValues: unknown, ignoredValues: unknown, vaultPath: string): { privatePaths: string[]; ignoredDrives: string[] } {
  const privatePaths = Array.isArray(privateValues)
    ? [...new Set(privateValues.filter((value): value is string => typeof value === 'string' && validPrivatePath(value, vaultPath)))]
    : [];
  const ignoredDrives = cleanIgnoredDrives(ignoredValues, vaultPath);
  for (const drive of ignoredDrives) if (!privatePaths.some(existing => sameIgnoredDrive(existing, drive))) privatePaths.push(drive);
  return { privatePaths, ignoredDrives };
}

export type IgnoredDriveChange = { at: string; action: 'default added' | 'added' | 'removed'; location: string };

function changeFile(pluginDir: string): string { return path.join(pluginDir, 'ignored-drive-changes.jsonl'); }

/** Stored in the protected plugin folder within this vault, separate from agent-readable notes. */
export function recordIgnoredDriveChange(pluginDir: string, action: IgnoredDriveChange['action'], location: string): void {
  mkdirSync(pluginDir, { recursive: true });
  appendFileSync(changeFile(pluginDir), JSON.stringify({ at: new Date().toISOString(), action, location }) + '\n', { mode: 0o600 });
}

export function recentIgnoredDriveChanges(pluginDir: string): IgnoredDriveChange[] {
  let content: string;
  try { content = readFileSync(changeFile(pluginDir), 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
  return content.split('\n').filter(Boolean).slice(-20).reverse().flatMap(line => {
    try {
      const item = JSON.parse(line) as IgnoredDriveChange;
      return typeof item.at === 'string' && typeof item.location === 'string' && ['default added', 'added', 'removed'].includes(item.action) ? [item] : [];
    } catch { return []; }
  });
}
