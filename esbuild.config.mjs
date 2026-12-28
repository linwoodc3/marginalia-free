import esbuild from 'esbuild';
import { bundleKnowledgeWork } from './scripts/bundle-knowledge-work.mjs';
import { transferSafeFile } from './scripts/transfer-safe.mjs';
import { buildHelp } from './scripts/build-help.mjs';
import { freeSourcePlugin, freeStandInPlugin } from './scripts/paid-modules.mjs';
import { buildPayload } from './scripts/self-contained-payload.mjs';
import { BUILD_RECORD, applyFontRegion, checkFontFiles, editionDefines, fontRedirectPlugin, fontSet, readEdition } from './scripts/font-editions.mjs';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] === 'watch' ? 'watch' : 'build';
// personal, free or pro (scripts/font-editions.mjs): decides the fonts and the bundled library.
const edition = readEdition(__dirname);
checkFontFiles(edition, __dirname);
console.log(`[marginalia] building the ${edition} edition`);
if (!bundleKnowledgeWork({ edition })) {
  throw new Error('Knowledge-work suite is missing. Restore knowledge-work-suite/ beside Marginalia before building.');
}
applyStylesFonts();
const editionPlugins = [fontRedirectPlugin(edition, __dirname)];
// Free carries none of the Pro and Team code (scripts/paid-modules.mjs).
if (edition === 'free') editionPlugins.push(freeStandInPlugin(__dirname), freeSourcePlugin(__dirname));
// The movie player and MP4 scenes are paid; Free does not build them.
const buildMovies = edition !== 'free';
if (edition !== 'personal') editionPlugins.push({
  name: 'no-runtime-installer-in-public-editions',
  setup(build) {
    build.onResolve({ filter: /(?:^|\/)runtimeInstall$/ }, () => ({ path: path.join(__dirname, 'src/services/runtimeInstallPublic.ts') }));
  },
});
// Free and Pro builds carry the files a store install lacks inside main.js
// (scripts/self-contained-payload.mjs, src/selfContained.ts). Personal builds
// and watch mode stay small; MARGINALIA_SELF_CONTAINED=1/0 overrides.
const selfContained = process.env.MARGINALIA_SELF_CONTAINED ? process.env.MARGINALIA_SELF_CONTAINED === '1' : mode === 'build' && edition !== 'personal';
let payload = { data: '', id: '' };
const payloadPlugin = {
  name: 'marginalia-payload',
  setup(build) {
    build.onResolve({ filter: /^marginalia-payload$/ }, (args) => ({ path: args.path, namespace: 'marginalia-payload' }));
    build.onLoad({ filter: /.*/, namespace: 'marginalia-payload' }, () => ({ contents: `export const PAYLOAD = ${JSON.stringify(payload.data)}; export const PAYLOAD_ID = ${JSON.stringify(payload.id)};`, loader: 'js' }));
  },
};
// Marginalia's own Google and Microsoft sign-in apps (src/services/signInApps.ts): from the
// git-ignored sign-in-apps.local.json or MARGINALIA_SIGN_IN_APPS. Absent: people use their own app.
const signInAppsFile = path.join(__dirname, 'sign-in-apps.local.json');
let signInApps = {};
try { signInApps = JSON.parse(process.env.MARGINALIA_SIGN_IN_APPS || (existsSync(signInAppsFile) ? readFileSync(signInAppsFile, 'utf8') : '{}')); }
catch (error) { console.warn(`sign-in apps ignored: ${error.message}`); }
// A copy of the checkout (git worktree) has no git-ignored file, so one-click sign-in silently drops out.
if (mode === 'build') console.log(`[marginalia] built-in sign-in apps: ${Object.keys(signInApps).join(', ') || 'NONE'}`);
// The Python/R installer script and its checksum-locked package lists, packed into main.js so the three Pro and Team
// files can install Marginalia's Python from Settings (src/services/analysisRuntimeInstall.ts). Not in Free.
function runtimeInstallerPayload() {
  if (edition === 'free') return '';
  const base = path.join(__dirname, 'skills/marginalia-obsidian-sync');
  try {
    const files = { 'scripts/runtimes.mjs': readFileSync(path.join(base, 'scripts/runtimes.mjs'), 'utf8') };
    for (const name of readdirSync(path.join(base, 'runtimes'))) files[`runtimes/${name}`] = readFileSync(path.join(base, 'runtimes', name), 'utf8');
    return JSON.stringify(files);
  } catch (error) { console.warn(`runtime installer not packed: ${error.message}`); return ''; }
}
const defines = { ...editionDefines(edition), __MARGINALIA_HELP__: JSON.stringify(buildHelp(__dirname)), __MARGINALIA_SIGN_IN_APPS__: JSON.stringify(signInApps), __MARGINALIA_RUNTIME_INSTALLER__: JSON.stringify(runtimeInstallerPayload()) };

const config = {
  entryPoints: [path.join(__dirname, 'src/main.ts')],
  bundle: true,
  outfile: path.join(__dirname, 'main.js'),
  platform: 'browser',
  format: 'cjs',
  target: 'es2020',
  sourcemap: mode === 'watch' ? 'inline' : false,
  minify: mode === 'build',
  // child_process/fs/os/path/url are needed by src/agent/* (spawns the
  // local `pi` agent binary as a child process) and by view.ts (real
  // filesystem file:// URLs via url.pathToFileURL) — resolved at runtime
  // via Electron's Node integration, same as obsidian/electron themselves.
  // `url` specifically must stay external, not just for consistency with
  // its siblings here: esbuild's browser-platform build otherwise resolves
  // it to a browser polyfill (there's no Node built-in named "url" in a
  // browser context) that has no pathToFileURL at all — Node-only, no
  // browser equivalent exists, since it encodes real local filesystem
  // path semantics a browser sandbox has no access to.
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', 'zlib', 'crypto', 'child_process', 'dns', 'dns/promises', 'fs', 'fs/promises', 'http', 'https', 'net', 'tls', 'os', 'path', 'string_decoder', 'url', 'util'],
  // d3.v7.min.js.txt (a plain-text copy of the vendored d3 build) is
  // inlined as a JS string via the 'text' loader and injected into every
  // HTML preview at runtime (see previewView.ts) — so charts the agent
  // generates work offline/air-gapped instead of depending on a CDN
  // <script> tag the sandboxed preview iframe can't reach.
  // The report font is embedded (b64) so saved Investigate/Debate/review
  // reports render the same offline as the analysis tools' reports.
  // The visual gallery (assets/visual-gallery.html) ships
  // inside main.js too, for the "Open the visual gallery" command.
  loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text' },
  plugins: [...editionPlugins, payloadPlugin],
  define: defines,
  logLevel: 'info',
};

// A separate, real Node-platform bundle (not the browser-platform main.js
// above) — xlsx/docx/mammoth/pptxgenjs are Node libraries through and
// through, and platform:'node' means every Node built-in they touch just
// resolves normally instead of needing to be hand-added to `external` one
// at a time (see agent/archivePreview.ts's comment on why the `tar`
// package specifically was dropped for exactly that reason). Shipped as
// its own file rather than inlined into main.js like d3.v7.min.js.txt is —
// at ~1.5MB minified, embedding it as a string in the always-loaded plugin
// bundle would cost real Obsidian startup time for a script that's only
// ever spawned as a subprocess, on demand, by the agent's own shell tool.
const docToolsConfig = {
  entryPoints: [path.join(__dirname, 'src/docTools/docTools.ts')],
  bundle: true,
  outfile: path.join(__dirname, 'doc-tools.cjs'),
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  define: { ...defines, 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  plugins: editionPlugins,
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  minify: mode === 'build',
  logLevel: 'info',
};

// pdf.js needs its worker script as a real, separate file at a resolvable
// path — bundling it into doc-tools.cjs itself breaks the worker's own
// dynamic self-location logic (verified live: "must be a file URL object,
// file URL string, or absolute path string. Received undefined" once
// esbuild flattens it into one file). Copied as a plain sibling file next
// to doc-tools.cjs instead, same distribution shape as main.js/manifest.json/
// styles.css already sitting alongside each other in the plugin folder —
// docTools.ts points `GlobalWorkerOptions.workerSrc` at it via `__dirname`,
// which reflects doc-tools.cjs's real on-disk location at runtime.
function copyPdfWorker() {
  copyFileSync(path.join(__dirname, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), path.join(__dirname, 'pdf.worker.mjs'));
}

// Same reasoning as copyPdfWorker() above, for a different resource: pdfmake
// (used for pdf-write) needs real font files on disk — a PDF embeds actual
// font program bytes, which can't be represented as bundled JS source — so
// the four Roboto .ttf files it ships get copied next to doc-tools.cjs too.
// docTools.ts resolves them the same way, via __dirname at runtime.
function copyPdfMakeFonts() {
  const destDir = path.join(__dirname, 'fonts/Roboto');
  mkdirSync(destDir, { recursive: true });
  for (const file of ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Italic.ttf', 'Roboto-MediumItalic.ttf']) {
    copyFileSync(path.join(__dirname, 'node_modules/pdfmake/fonts/Roboto', file), path.join(destDir, file));
  }
}

// sql.js (SQLite compiled to WebAssembly — see src/agent/runDatabase.ts for
// why: better-sqlite3 fails outright in Obsidian's renderer, no native addon
// resolves there) needs its .wasm binary as a real file on disk, same
// reasoning as copyPdfWorker() above — initSqlJs() loads it via a resolved
// path at runtime (runDatabase.ts resolves that path the same way the rest
// of this codebase resolves the plugin's own directory: via the vault
// adapter path, not __dirname — see agent/agentPaths.ts), not bundled as JS.
// The edition's sans font as fonts/MarginaliaSans.ttf, for charts drawn by
// Python (matplotlib) in the analysis sandbox; the report pages embed the same
// font. The old fonts/AnthropicSans.ttf name is removed so a free or pro
// folder never keeps a personal font from an earlier build.
function copyReportFont() {
  mkdirSync(path.join(__dirname, 'fonts'), { recursive: true });
  rmSync(path.join(__dirname, 'fonts/AnthropicSans.ttf'), { force: true });
  copyFileSync(path.join(__dirname, fontSet(edition).reportSans), path.join(__dirname, 'fonts/MarginaliaSans.ttf'));
}

// Rewrites the marked @font-face block in styles.css for this edition.
function applyStylesFonts() {
  const file = path.join(__dirname, 'styles.css');
  const css = readFileSync(file, 'utf8');
  const next = applyFontRegion(css, edition, __dirname);
  if (next !== css) writeFileSync(file, next);
}

function copySqlWasm() {
  copyFileSync(path.join(__dirname, 'node_modules/sql.js/dist/sql-wasm.wasm'), path.join(__dirname, 'sql-wasm.wasm'));
}

const analysisMcpConfig = {
  entryPoints: [path.join(__dirname, 'src/agent/analysisMcpServer.ts')],
  bundle: true,
  outfile: path.join(__dirname, 'marginalia-analysis-mcp.cjs'),
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { ...defines, 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  plugins: editionPlugins,
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  // src/agent/python/*.py — the Office-file tool scripts — ship as strings
  // inside this bundle and are written into the sandbox scratch dir per run.
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  minify: mode === 'build',
  logLevel: 'info',
};

// The interactive movie player (src/movie/player.tsx: React, Remotion
// Player and the shared scene components) as one browser script. It is
// built first, as text, because the analysis MCP server embeds it in every
// movie it writes (make_movie); nothing is fetched when a movie plays.
const moviePlayerConfig = {
  entryPoints: [path.join(__dirname, 'src/movie/player.tsx')],
  bundle: true,
  outfile: path.join(__dirname, 'src/movie/generated/player.js.txt'),
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  define: { ...defines, 'process.env.NODE_ENV': '"production"' },
  plugins: editionPlugins,
  logLevel: 'info',
};

// The same scene components for the MP4 renderer (video-toolkit/), with
// react and remotion left to the toolkit's own install so there is one copy
// of each at render time.
const movieCompositionsConfig = {
  entryPoints: [path.join(__dirname, 'src/movie/compositions.tsx')],
  bundle: true,
  outfile: path.join(__dirname, 'video-toolkit/src/compositions.generated.js'),
  platform: 'browser',
  format: 'esm',
  target: 'es2020',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'remotion'],
  define: defines,
  plugins: editionPlugins,
  logLevel: 'info',
};

// The tool host's launcher (src/agent/toolHostShim.ts): runs a stdio tool server
// inside an Electron utility process, Obsidian's own Node.
const toolShimConfig = { entryPoints: [path.join(__dirname, 'src/agent/toolHostShim.ts')], bundle: true, outfile: path.join(__dirname, 'marginalia-tool-shim.cjs'), platform: 'node', format: 'cjs', target: 'node20', minify: mode === 'build', logLevel: 'info' };

const researchMcpConfig = { entryPoints: [path.join(__dirname, 'src/research/mcpClient.ts')], bundle: true, outfile: path.join(__dirname, 'marginalia-research-mcp.cjs'), platform: 'node', format: 'cjs', target: 'node20', minify: mode === 'build', logLevel: 'info' };

if (mode === 'watch') {
  if (buildMovies) {
    await esbuild.build(moviePlayerConfig);
    await esbuild.build(movieCompositionsConfig);
  }
  const researchCtx = await esbuild.context(researchMcpConfig);
  await researchCtx.watch();
  const toolShimCtx = await esbuild.context(toolShimConfig);
  await toolShimCtx.watch();
  const ctx = await esbuild.context(config);
  await ctx.watch();
  const docToolsCtx = await esbuild.context(docToolsConfig);
  await docToolsCtx.watch();
  const analysisMcpCtx = await esbuild.context(analysisMcpConfig);
  await analysisMcpCtx.watch();
  copyPdfWorker();
  copyPdfMakeFonts();
  copySqlWasm();
  copyReportFont();
  console.log('[marginalia] watching for changes...');
} else {
  if (buildMovies) {
    await esbuild.build(moviePlayerConfig);
    await esbuild.build(movieCompositionsConfig);
  }
  await esbuild.build(researchMcpConfig);
  await esbuild.build(toolShimConfig);
  await esbuild.build(docToolsConfig);
  await esbuild.build(analysisMcpConfig);
  copyPdfWorker();
  copyPdfMakeFonts();
  copySqlWasm();
  copyReportFont();
  // Committed build output must pass the move preparation (prep_move[.]sh):
  // encoded runs inside library strings are escaped, with the code proven
  // unchanged (scripts/transfer-safe.mjs). Done before packing, so a
  // self-contained main.js carries the same files the folder would.
  // Only the personal edition makes that move; free and Pro are public store releases, where
  // escaped letters would read as hiding text from Obsidian's review scan.
  if (edition === 'personal') for (const file of ['doc-tools.cjs', 'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'video-toolkit/src/compositions.generated.js']) {
    await transferSafeFile(path.join(__dirname, file));
  }
  // main.js last: a self-contained build packs the files just built.
  if (selfContained) {
    payload = buildPayload(__dirname);
    console.log(`[marginalia] self-contained: ${payload.files} files, ${(payload.rawBytes / 1048576).toFixed(1)} MB packed into ${(payload.data.length / 1048576).toFixed(1)} MB of main.js`);
  }
  await esbuild.build(config);
  // Which edition this main.js is: main.js itself holds no edition word (the build folds it away,
  // see src/license/gate.ts), so the packager checks this record and main.js's hash instead.
  writeFileSync(path.join(__dirname, BUILD_RECORD), JSON.stringify({ edition, mainSha256: createHash('sha256').update(readFileSync(path.join(__dirname, 'main.js'))).digest('hex') }) + '\n');
  // A self-contained main.js is a release file, never committed: its packed block is encoded data by design.
  if (!selfContained && edition === 'personal') await transferSafeFile(path.join(__dirname, 'main.js'));
}
