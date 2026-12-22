import { realpathSync } from 'fs';
import path from 'path';

/** Resolve existing ancestors too, so a link cannot hide a private location. */
export function realPathWithMissingTail(value: string): string {
  const tail: string[] = [];
  let current = path.resolve(value);
  for (;;) {
    try { return path.join(realpathSync(current), ...tail.reverse()); }
    catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(value);
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

const normalized = (value: string): string => {
  const resolved = path.resolve(value);
  return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved;
};

function inside(root: string, candidate: string): boolean {
  const relative = path.relative(normalized(root), normalized(candidate));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

/** A private path blocks itself and descendants, both by its typed path and its real target. */
export function isPrivatePath(candidate: string, privatePaths: readonly string[]): boolean {
  const realCandidate = realPathWithMissingTail(candidate);
  return privatePaths.some(blocked => {
    const realBlocked = realPathWithMissingTail(blocked);
    return inside(blocked, candidate) || inside(realBlocked, realCandidate) ||
      inside(blocked, realCandidate) || inside(realBlocked, candidate);
  });
}

export function privatePathRefusal(candidate: string, privatePaths: readonly string[]): string | null {
  return isPrivatePath(candidate, privatePaths)
    ? 'This location is hidden in Marginalia Settings. To allow access, check Ignored drives and network folders or Private files and folders, then start a new chat. An approval card cannot override this setting.'
    : null;
}

/** Reject a block that would hide the whole vault or an ancestor of it. */
export function validPrivatePath(candidate: string, vaultPath: string): boolean {
  if (!path.isAbsolute(candidate) || !candidate.trim()) return false;
  const realCandidate = realPathWithMissingTail(candidate);
  const realVault = realPathWithMissingTail(vaultPath);
  return !inside(candidate, vaultPath) && !inside(realCandidate, realVault);
}
