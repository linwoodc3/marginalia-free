import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Shared cases kept in the knowledge-work suite, checked out beside this repo on the
// developer's computer. CI has only this repo, so tests that compare against them skip there.
export const SUITE = path.resolve('../knowledge-work-plugin-suite');
export const SUITE_MISSING = 'needs the knowledge-work suite checked out beside this repo (../knowledge-work-plugin-suite)';

/** The parsed cases file, or null when the suite is not checked out here. */
export async function suiteCases(rel) {
  try {
    return JSON.parse(await readFile(path.join(SUITE, rel), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
