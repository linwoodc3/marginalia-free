/**
 * One d3, everywhere: assets/vendor/d3.v7.min.js.txt is the canonical copy
 * (the build embeds it in main.js and doc-tools.cjs). Every other vendored
 * copy (here and in the suite's editable source) is refreshed from it so
 * they can never drift. test/d3Vendor.test.mjs
 * fails if a copy differs; run this to fix it.
 *
 *   node scripts/sync-d3-vendor.mjs [--check]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CANONICAL = 'assets/vendor/d3.v7.min.js.txt';
// The suite's copies live in its editable source (../knowledge-work-plugin-suite);
// marginalia/knowledge-work-suite is regenerated from it on every build.
const SUITE = '../knowledge-work-plugin-suite';
export const COPIES = [
  'assets/vendor/d3.v7.min.js',
  `${SUITE}/review-coordination/templates/vendor/d3.v7.min.js`,
  `${SUITE}/core-skills/skills/storytelling-with-data/assets/swd-gallery/vendor/d3.v7.min.js`,
].filter((rel) => rel.startsWith('docs/') || existsSync(path.join(root, SUITE)));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = readFileSync(path.join(root, CANONICAL));
  const check = process.argv.includes('--check');
  let differ = 0;
  for (const rel of COPIES) {
    const file = path.join(root, rel);
    const same = existsSync(file) && readFileSync(file).equals(source);
    if (same) continue;
    differ++;
    if (check) console.log(`differs: ${rel}`);
    else { writeFileSync(file, source); console.log(`updated: ${rel}`); }
  }
  console.log(differ ? `${differ} cop${differ === 1 ? 'y' : 'ies'} ${check ? 'differ' : 'updated'}.` : 'All d3 copies match the canonical one.');
  process.exit(check && differ ? 1 : 0);
}
