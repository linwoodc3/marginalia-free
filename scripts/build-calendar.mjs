// Builds the shared calendar (src/agent/viz/calendar.ts) for the browser and
// puts the same bytes everywhere a calendar is drawn outside Marginalia's pages:
//   docs/report-design/vendor/calendar-views.js            (reference copy)
//   assets/visual-gallery.html            (inlined between markers)
//   ../knowledge-work-plugin-suite/knowledge-work/assets/calendar-views.js  (kw_render.py)
//   ../knowledge-work-plugin-suite/writing-deliverables/assets/visual-gallery.html
// The job jar (jobJar.ts) is built the same way to vendor/job-jar.js and the suite's assets/job-jar.js.
// Run after any change to calendar.ts or jobJar.ts:  npm run calendar
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suite = path.resolve(root, '../knowledge-work-plugin-suite');
const out = await build({
  entryPoints: [path.join(root, 'src/agent/viz/calendarBrowser.ts')],
  bundle: true, format: 'iife', globalName: 'KWCalendar', platform: 'browser', target: 'es2019', minify: true, write: false, legalComments: 'none',
});
const js = `/* KWCalendar: Marginalia's shared calendar views (day, work week, week, 2 weeks, month, quarter, year). Built from marginalia/src/agent/viz/calendar.ts by scripts/build-calendar.mjs; do not edit. */\n${out.outputFiles[0].text.trim()}\n`;

// The job jar (src/agent/viz/jobJar.ts) ships the same way, for kw_render.py's jar block.
const jarOut = await build({
  entryPoints: [path.join(root, 'src/agent/viz/jobJarBrowser.ts')],
  bundle: true, format: 'iife', globalName: 'KWJobJar', platform: 'browser', target: 'es2019', minify: true, write: false, legalComments: 'none',
});
const jarJs = `/* KWJobJar: Marginalia's shared job jar (goals, interactive layers). Built from marginalia/src/agent/viz/jobJar.ts by scripts/build-calendar.mjs; do not edit. */\n${jarOut.outputFiles[0].text.trim()}\n`;

const START = '<!-- calendar-views:start -->';
const END = '<!-- calendar-views:end -->';
const written = [];
const put = (file, text) => { writeFileSync(file, text); written.push(path.relative(root, file)); };
put(path.join(root, 'docs/report-design/vendor/calendar-views.js'), js);
if (existsSync(path.join(suite, 'knowledge-work/assets'))) put(path.join(suite, 'knowledge-work/assets/calendar-views.js'), js);
put(path.join(root, 'docs/report-design/vendor/job-jar.js'), jarJs);
if (existsSync(path.join(suite, 'knowledge-work/assets'))) put(path.join(suite, 'knowledge-work/assets/job-jar.js'), jarJs);
for (const gallery of [path.join(root, 'assets/visual-gallery.html'), path.join(suite, 'writing-deliverables/assets/visual-gallery.html')]) {
  if (!existsSync(gallery)) continue;
  const html = readFileSync(gallery, 'utf8');
  const a = html.indexOf(START);
  const b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${gallery}: missing ${START} … ${END} markers`);
  put(gallery, `${html.slice(0, a + START.length)}\n<script>\n${js}</script>\n${html.slice(b)}`);
}
console.log(`calendar-views.js (${(js.length / 1024).toFixed(1)} KB) → ${written.join(', ')}`);
