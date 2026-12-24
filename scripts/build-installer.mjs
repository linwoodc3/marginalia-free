// Builds the one-file Marginalia installer with `bun build --compile`.
//   bun scripts/build-installer.mjs --plugin-zip PATH --opencode PATH --out FILE
// --plugin-zip: marginalia-plugin-darwin-x64.zip or -darwin-arm64.zip from scripts/package-handoff.mjs;
//               the installer is built for that ZIP's Mac (Intel or Apple silicon)
// --opencode:   OpenCode's binary for the same Mac (on Intel, the -baseline build runs on every Intel Mac)
// The updater scripts are taken from inside the plugin ZIP, so the installer runs
// exactly the updater that release ships. Obsidian is not embedded; see installer/install.ts.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZipEntries, readZipEntry } from '../skills/marginalia-obsidian-sync/scripts/release-zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, a, i, all) => (a.startsWith('--') ? [...pairs, [a.slice(2), all[i + 1]]] : pairs), []));
for (const key of ['plugin-zip', 'opencode', 'out']) if (!args[key]) throw new Error('Usage: bun scripts/build-installer.mjs --plugin-zip PATH --opencode PATH --out FILE');
const zipPath = path.resolve(args['plugin-zip']);
const out = path.resolve(args.out);

const zip = await fs.readFile(zipPath);
const entries = readZipEntries(zip);
const pick = (suffix) => {
  const entry = entries.find((e) => e.name.endsWith(suffix));
  if (!entry) throw new Error(`The plugin ZIP has no ${suffix}.`);
  return readZipEntry(zip, entry);
};
const manifest = JSON.parse(pick('/RELEASE_MANIFEST.json').toString('utf8'));
const MACS = { 'darwin-x64': { bun: 'bun-darwin-x64', machO: /Mach-O 64-bit executable x86_64/, kind: 'Intel Mac' }, 'darwin-arm64': { bun: 'bun-darwin-arm64', machO: /Mach-O 64-bit executable arm64/, kind: 'Apple silicon Mac' } };
const mac = MACS[manifest.platform];
if (!mac) throw new Error(`The plugin ZIP is for ${manifest.platform}; this installer is for darwin-x64 or darwin-arm64.`);
const opencodeType = spawnSync('file', ['-b', path.resolve(args.opencode)], { encoding: 'utf8' }).stdout;
if (!mac.machO.test(opencodeType)) throw new Error(`--opencode is not an ${mac.kind} executable: ${opencodeType.trim()}`);

const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-installer-build-'));
try {
  await fs.copyFile(zipPath, path.join(stage, 'marginalia-plugin.zip'));
  await fs.copyFile(path.resolve(args.opencode), path.join(stage, 'opencode.bin'));
  await fs.writeFile(path.join(stage, 'sync.mjs'), pick('/skills/marginalia-obsidian-sync/scripts/sync.mjs'));
  await fs.writeFile(path.join(stage, 'release-zip.mjs'), pick('/skills/marginalia-obsidian-sync/scripts/release-zip.mjs'));
  await fs.copyFile(path.join(root, 'installer/install.ts'), path.join(stage, 'install.ts'));
  const build = spawnSync('bun', ['build', '--compile', `--target=${mac.bun}`, '--define', `MARGINALIA_PLATFORM=${JSON.stringify(manifest.platform)}`, '--asset-naming=[name].[ext]',
    'install.ts', '--outfile', out], { cwd: stage, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('bun build --compile failed.');
} finally {
  await fs.rm(stage, { recursive: true, force: true });
}
const hash = createHash('sha256').update(await fs.readFile(out)).digest('hex');
await fs.writeFile(`${out}.sha256`, `${hash}  ${path.basename(out)}\n`);
console.log(`Built ${out}\nMarginalia ${manifest.version} (${manifest.platform}), SHA-256 ${hash}`);
