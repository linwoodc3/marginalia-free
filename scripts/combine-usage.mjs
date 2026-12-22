// Combines Marginalia usage exports from many people into one dataset.
//   node scripts/combine-usage.mjs <folder-or-files...> [--min 5] [--out combined-usage]
// Writes <out>.json (rows + ready-made rates) and <out>.csv (one row per count).
// Values seen in fewer than --min exports are left out. See docs/ANALYTICS.md.
import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let min = 5;
let out = 'combined-usage';
const sources = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--min') min = Number(args[++i]);
  else if (args[i] === '--out') out = args[++i];
  else sources.push(args[i]);
}
if (sources.length === 0 || !Number.isFinite(min) || min < 1) {
  console.error('Usage: node scripts/combine-usage.mjs <folder-or-files...> [--min 5] [--out combined-usage]');
  process.exit(2);
}

const bundle = path.join(root, `.combine-usage-${process.pid}.cjs`);
await esbuild.build({ entryPoints: [path.join(root, 'src/services/analyticsAggregate.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'silent' });
const { aggregateAnalyticsExports, aggregateRowsToCsv } = createRequire(import.meta.url)(bundle);
await rm(bundle, { force: true });

const files = [];
for (const source of sources) {
  if ((await stat(source)).isDirectory()) {
    for (const name of await readdir(source)) if (name.endsWith('.json') && !name.startsWith('combined-usage')) files.push(path.join(source, name));
  } else files.push(source);
}
const inputs = await Promise.all(files.map(async (file) => ({ name: path.basename(file), text: await readFile(file, 'utf8') })));
const result = aggregateAnalyticsExports(inputs, min);
await writeFile(`${out}.json`, JSON.stringify(result, null, 2));
await writeFile(`${out}.csv`, aggregateRowsToCsv(result.rows));
console.log(`Combined ${result.contributors} export(s); ${result.duplicatesIgnored} older duplicate(s) ignored; ${result.skipped.length} file(s) skipped; ${result.suppressedRows} value(s) left out (seen in fewer than ${result.minContributors}).`);
console.log(`Wrote ${out}.json and ${out}.csv`);
