/**
 * Decides which of two copies of the same skill or plugin is newer, from the
 * metadata the copies declare about themselves. Used when the same skill or
 * plugin is reachable from more than one place (Marginalia's bundled suite,
 * ~/.claude/plugins, ~/.codex/plugins, ~/.claude/skills, ...) so the agent
 * sees one copy and it is the current one rather than whichever folder
 * happened to be scanned first.
 */
export interface ReleaseStamp {
  /** ISO calendar date (YYYY-MM-DD) the content last changed. */
  updated?: string;
  /** Dotted numeric version, e.g. 1.5.1. Pre-release/build suffixes are ignored. */
  version?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The YYYY-MM-DD form of a frontmatter/manifest date, or undefined when it is not a real calendar date. YAML may already have parsed it into a Date. */
export function normalizeReleaseDate(value: unknown): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return undefined;
  const date = value.trim().slice(0, 10);
  return ISO_DATE.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ? date : undefined;
}

export function normalizeReleaseVersion(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return undefined;
  const version = value.trim().replace(/^v/i, '').split(/[-+]/)[0];
  return /^\d+(\.\d+)*$/.test(version) ? version : undefined;
}

function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/**
 * True only when `candidate` is provably newer than `current`: a later
 * `updated` date when both have one, otherwise a higher version when both
 * have one. Anything unprovable returns false, so the caller keeps its
 * existing priority order (first folder wins) instead of guessing.
 */
export function isNewerRelease(candidate: ReleaseStamp, current: ReleaseStamp): boolean {
  if (candidate.updated && current.updated && candidate.updated !== current.updated) {
    return candidate.updated > current.updated;
  }
  if (candidate.version && current.version) return compareVersions(candidate.version, current.version) > 0;
  return false;
}
