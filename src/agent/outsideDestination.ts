import { createHash } from 'crypto';
import { existsSync } from 'fs';
import path from 'path';
import { nextVersionPath } from './keepOriginals';

export type OutsideDestination = 'vault_copy' | 'original';
export type DestinationScope = 'once' | 'chat' | 'project' | 'vault';
export type DestinationReply = `destination:${OutsideDestination}:${DestinationScope}`;
export interface SavedOutsideDestination {
  destination: OutsideDestination;
  scope: 'project' | 'vault';
  project?: string;
}

export function cleanOutsideDestinations(value: unknown): SavedOutsideDestination[] {
  if (!Array.isArray(value)) return [];
  const result: SavedOutsideDestination[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<SavedOutsideDestination>;
    if (entry.destination !== 'vault_copy' && entry.destination !== 'original') continue;
    if (entry.scope !== 'vault' && !(entry.scope === 'project' && typeof entry.project === 'string' && entry.project.trim())) continue;
    const clean: SavedOutsideDestination = { destination: entry.destination, scope: entry.scope, ...(entry.scope === 'project' ? { project: entry.project!.trim() } : {}) };
    const prior = result.findIndex(saved => saved.scope === clean.scope && saved.project === clean.project);
    if (prior >= 0) result.splice(prior, 1);
    result.push(clean);
  }
  return result;
}

export function preferredOutsideDestination(saved: SavedOutsideDestination[], project?: string | null): OutsideDestination | null {
  const latest = [...saved].reverse();
  return (project ? latest.find(entry => entry.scope === 'project' && entry.project === project) : undefined)?.destination ??
    latest.find(entry => entry.scope === 'vault')?.destination ?? null;
}

export function saveOutsideDestination(saved: SavedOutsideDestination[], destination: OutsideDestination, scope: 'project' | 'vault', project?: string | null): SavedOutsideDestination[] {
  if (scope === 'project' && !project) return saved;
  return cleanOutsideDestinations([...saved, { destination, scope, ...(scope === 'project' ? { project: project! } : {}) }]);
}

export function parseDestinationReply(value: string): { destination: OutsideDestination; scope: DestinationScope } | null {
  const match = /^destination:(vault_copy|original):(once|chat|project|vault)$/.exec(value);
  return match ? { destination: match[1] as OutsideDestination, scope: match[2] as DestinationScope } : null;
}

/** A new vault copy for this source; never reuses another conversation's copy. */
export function nextOutsideCopyPath(vaultRoot: string, source: string): string {
  const folder = path.join(vaultRoot, 'Marginalia', 'Outside files');
  const digest = createHash('sha256').update(path.resolve(source)).digest('hex').slice(0, 8);
  const extension = path.extname(source);
  const base = path.basename(source, extension);
  const preferred = path.join(folder, `${base} (${digest})${extension}`);
  return existsSync(preferred) ? nextVersionPath(preferred) : preferred;
}

export function nextOutsideBackupPath(vaultRoot: string, source: string): string {
  const folder = path.join(vaultRoot, 'Marginalia', 'Outside files', 'Backups');
  const digest = createHash('sha256').update(path.resolve(source)).digest('hex').slice(0, 8);
  const extension = path.extname(source);
  const base = path.basename(source, extension);
  const preferred = path.join(folder, `${base} (before agent edit ${digest})${extension}`);
  return existsSync(preferred) ? nextVersionPath(preferred) : preferred;
}

export function nextAgentBackupPath(vaultRoot: string, source: string): string {
  const folder = path.join(vaultRoot, 'Marginalia', 'Backups');
  const digest = createHash('sha256').update(path.resolve(source)).digest('hex').slice(0, 8);
  const extension = path.extname(source);
  const base = path.basename(source, extension);
  const preferred = path.join(folder, `${base} (before agent edit ${digest})${extension}`);
  return existsSync(preferred) ? nextVersionPath(preferred) : preferred;
}
