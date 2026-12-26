import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, lstat, stat, realpath, copyFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { bundleKnowledgeWork } from './bundle-knowledge-work.mjs';
import { BUILD_RECORD, personalOnlyAsset, readEdition } from './font-editions.mjs';
import { releasePlatformProblems } from './release-platform.mjs';

// Run after npm run build. Source snapshot includes tracked working-tree
// contents, so existing uncommitted fixes survive a history-neutral import.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The edition being packaged is the one main.js was built as (MARGINALIA_EDITION, else .marginalia-edition).
// Free and Pro carry their own safe library and open fonts, never the personal ones.
const edition = readEdition(root);
const bundledSuite = bundleKnowledgeWork({ edition });
if (edition !== 'personal') {
  const mark = await readFile(path.join(root, 'knowledge-work-suite', '_EDITION'), 'utf8').then((t) => t.trim(), () => 'personal');
  if (mark !== edition) throw new Error(`The bundled knowledge-work suite is the ${mark} library, not ${edition}. Build with MARGINALIA_EDITION=${edition} first.`);
  // main.js carries no edition word, so the build's record (and main.js's hash) says which it is.
  const record = await readFile(path.join(root, BUILD_RECORD), 'utf8').then((t) => JSON.parse(t), () => ({}));
  const mainHash = createHash('sha256').update(await readFile(path.join(root, 'main.js'))).digest('hex');
  if (record.edition !== edition || record.mainSha256 !== mainHash) throw new Error(`main.js is not a ${edition} build. Run MARGINALIA_EDITION=${edition} npm run build first.`);
}
if (!bundledSuite) throw new Error('A complete release needs the bundled knowledge-work-suite; sync it into the checkout before packaging.');
// Cross-building (e.g. a linux-x64 or win32-x64 zip from this Mac): set
// MARGINALIA_PACKAGE_PLATFORM/ARCH, and point MARGINALIA_PACKAGE_PYTHON_DIR at that OS's
// build-standalone-python output and MARGINALIA_PACKAGE_VIDEO_MODULES_DIR at a node_modules
// installed with `npm ci --os=<os> --cpu=<cpu>`. The packager refuses pieces built for another OS.
// --no-python: leave Marginalia's Python out. Pro and Team installers download Python and R
// at install time instead (skills/marginalia-obsidian-sync/scripts/runtimes.mjs).
const withPython = !process.argv.includes('--no-python');
const targetPlatform = process.env.MARGINALIA_PACKAGE_PLATFORM || process.platform;
const targetArch = process.env.MARGINALIA_PACKAGE_ARCH || process.arch;
const target = `${targetPlatform}-${targetArch}`;
const pythonDir = path.resolve(process.env.MARGINALIA_PACKAGE_PYTHON_DIR || path.join(root, '.marginalia-python'));
const videoModulesDir = path.resolve(process.env.MARGINALIA_PACKAGE_VIDEO_MODULES_DIR || path.join(root, 'video-toolkit', 'node_modules'));
const redirects = [['.marginalia-python/', pythonDir], ['video-toolkit/node_modules/', videoModulesDir]];
function sourcePath(relative) {
  for (const [prefix, base] of redirects) if (relative.startsWith(prefix)) return path.join(base, relative.slice(prefix.length));
  return path.join(root, relative);
}
{
  const pythonPlatform = await readFile(path.join(pythonDir, 'MARGINALIA_RUNTIME.json'), 'utf8').then((t) => JSON.parse(t).platform, () => null);
  const nativePackages = [];
  for (const scope of ['@remotion', '@esbuild', '@rspack']) {
    for (const name of await readdir(path.join(videoModulesDir, scope)).catch(() => [])) nativePackages.push(`${scope}/${name}`);
  }
  const problems = releasePlatformProblems(target, { pythonPlatform: withPython ? pythonPlatform : target, nativePackages });
  if (problems.length) throw new Error(`Refusing to package ${target}: ${problems.join('; ')}.`);
}
const output = process.argv[2];
const pluginOnly = process.argv.includes('--plugin-only');
if (!output) throw new Error('Usage: node scripts/package-handoff.mjs OUTPUT_DIRECTORY [--plugin-only] [--no-python]');
const destination = path.resolve(output);
if (destination === root || destination.startsWith(root + path.sep)) throw new Error('Choose an output directory outside the checkout.');
await mkdir(destination, { recursive: false }); // refuse to overwrite a previous handoff
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 512 * 1024 * 1024 }); // the working-tree patch carries built main.js twice (old and new): 80+ MB
const head = git('rev-parse', 'HEAD').toString().trim();
const tracked = git('ls-files', '-z').toString().split('\0').filter(Boolean);
const additions = ['scripts/package-handoff.mjs', 'scripts/bundle-knowledge-work.mjs', 'test/bundleKnowledgeWork.test.mjs', 'docs/KNOWLEDGE_WORK_BUNDLE.md', 'docs/MVP_HANDOFF.md',
  'src/services/houseStyleForms.ts', 'src/ui/houseStyleFormModal.ts', 'test/houseStyleForms.test.mjs'];
let sourceFiles = [...new Set([...tracked, ...additions])].filter((file) => !file.startsWith('archive/')).sort();
const forbidden = /(^|\/)(?:\.env(?:\.(?!example$|sample$).*)?|data\.json|analysis-runtime\.yaml|agent-sessions|node_modules|tmp-artifacts|archive|\.marginalia-python)(?:\/|$)|\.(?:pem|p12|key)$/i;
sourceFiles = sourceFiles.filter((file) => !forbidden.test(file));
async function bytes(relative, runtime = false) {
  if (edition !== 'personal' && personalOnlyAsset(relative)) return null;
  if (forbidden.test(relative) && !(runtime && (relative.startsWith('.marginalia-python/') || relative.startsWith('video-toolkit/node_modules/')))) throw new Error(`Local configuration or data must not be packaged: ${relative}`);
  const file = sourcePath(relative);
  const resolved = await realpath(file);
  const allowed = [root, ...redirects.map(([, base]) => base)];
  if (!allowed.some((base) => resolved.startsWith(base + path.sep))) throw new Error(`Asset link leaves the checkout: ${relative}`);
  if (!(await stat(file)).isFile()) throw new Error(`Expected a regular file: ${relative}`);
  return readFile(file);
}
async function descendants(directory) {
  const result = [];
  for (const entry of await readdir(sourcePath(`${directory}/`), { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) result.push(...await descendants(relative));
    else if (entry.isFile() || entry.isSymbolicLink() && (await stat(sourcePath(relative))).isFile()) result.push(relative);
    else throw new Error(`Unsupported asset entry: ${relative}`);
  }
  return result;
}
const suiteFiles = bundledSuite ? await descendants('knowledge-work-suite') : [];
sourceFiles = [...new Set([...sourceFiles, ...suiteFiles])].sort();
const runtimeFiles = [...new Set(['main.js', 'styles.css', 'manifest.json', 'versions.json', 'doc-tools.cjs',
  'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'sql-wasm.wasm',
  ...await descendants('examples/house-style-lab/templates'),
  ...await descendants('fonts'), ...await descendants('assets'),
  // The updater skill ships with the plugin, so a release can update itself.
  // Installing Marginalia's Python and R (runtimes.mjs and its lock files) is a Pro and Team feature.
  ...(await descendants('skills')).filter((file) => !file.includes('__pycache__') && !(edition === 'free' && /^skills\/marginalia-obsidian-sync\/(runtimes\/|scripts\/runtimes\.mjs$)/.test(file))),
  // Plugins and marketplace defaults that ship with Marginalia.
  ...await descendants('plugins'), ...suiteFiles,
  // The platform's video modules come from MARGINALIA_PACKAGE_VIDEO_MODULES_DIR when the checkout has none of its own.
  ...await descendants('video-toolkit'), ...await descendants('video-toolkit/node_modules').catch(() => []), ...(withPython ? await descendants('.marginalia-python') : [])])].sort();

const inventory = { head, workingTreeChanges: git('status', '--porcelain', '--untracked-files=no').toString(), source: {}, runtime: {} };
async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function archive(files, prefix, name, section, runtime = false) {
  const zip = new JSZip();
  for (const relative of files) {
    const data = await bytes(relative, runtime);
    if (data === null) continue;
    section[relative] = createHash('sha256').update(data).digest('hex');
    const mode = (await stat(sourcePath(relative))).mode & 0o777;
    zip.file(`${prefix}/${relative}`, data, { unixPermissions: 0o100000 | mode });
  }
  if (runtime) zip.file(`${prefix}/RELEASE_MANIFEST.json`, JSON.stringify({ schema: 1, edition, platform: `${targetPlatform}-${targetArch}`, version: JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8')).version, files: section }) + '\n');
  await writeFile(path.join(destination, name), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', platform: 'UNIX' }));
  // Verify bytes from the actual generated archive, not just the inputs.
  const restored = await JSZip.loadAsync(await readFile(path.join(destination, name)));
  for (const [relative, hash] of Object.entries(section)) {
    const data = await restored.file(`${prefix}/${relative}`).async('nodebuffer');
    if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`Archive mismatch: ${relative}`);
  }
}
if (!pluginOnly) await archive(sourceFiles, 'marginalia', 'marginalia-source.zip', inventory.source);
await archive(runtimeFiles, 'marginalia', `marginalia-plugin-${targetPlatform}-${targetArch}.zip`, inventory.runtime, true);
const rArchive = path.join(root, '.marginalia-r.tar.gz');
// The local R archive is built for this computer only.
if (edition !== 'free' && target === `${process.platform}-${process.arch}` && await stat(rArchive).then(() => true, () => false)) {
  const name = `marginalia-r-${targetPlatform}-${targetArch}.tar.gz`;
  await copyFile(rArchive, path.join(destination, name));
  inventory.rRuntime = { file: name, sha256: await hashFile(path.join(destination, name)), install: 'Extract as .marginalia-r beside the plugin, then run bin/conda-unpack once.' };
}
if (!pluginOnly) {
  await writeFile(path.join(destination, 'working-tree.patch'), git('diff', 'HEAD', '--binary'));
  await writeFile(path.join(destination, 'git-history.txt'), git('log', '--date=iso-strict', '--format=%h %ad %s'));
  git('bundle', 'create', path.join(destination, 'marginalia-history.bundle'), 'HEAD');
  git('bundle', 'verify', path.join(destination, 'marginalia-history.bundle'));
}
await writeFile(path.join(destination, 'FILE_MANIFEST.json'), JSON.stringify(inventory, null, 2) + '\n');
await writeFile(path.join(destination, 'README.md'), await readFile(path.join(root, 'docs/MVP_HANDOFF.md')));
const checksums = [];
for (const name of (await readdir(destination)).sort()) {
  checksums.push(`${await hashFile(path.join(destination, name))}  ${name}`);
}
await writeFile(path.join(destination, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
console.log(`Verified ${pluginOnly ? 0 : sourceFiles.length} source files and ${runtimeFiles.length} plugin files. ${pluginOnly ? 'Release' : 'Handoff'}: ${destination}`);
