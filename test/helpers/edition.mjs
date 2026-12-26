// Which source these tests run against. The public Free repo replaces Pro and Team modules with
// stand-ins (scripts/paid-modules.mjs) and leaves paid-only files out, so tests of paid features
// skip there, and tests of the edition boundary check that the paid parts are absent.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const marker = path.resolve('src/agent/yearNotesTool.ts');

/** True when this checkout is the Free source (the public repo). */
export const FREE_SOURCE = existsSync(marker) && readFileSync(marker, 'utf8').startsWith('// marginalia-free-stand-in');

/** `{ skip: PAID_SKIP }` on a test of a Pro or Team feature. */
export const PAID_SKIP = FREE_SOURCE ? 'Pro or Team feature: the Free source leaves it out.' : false;

/** Tool names the Free analysis server leaves out. */
export const PAID_TOOLS = ['make_evidence_explorer', 'make_movie', 'team_journal', 'year_notes', 'outlook_draft', 'outlook_hold', 'shared_files', 'image_info'];
