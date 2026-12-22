import { cpSync, existsSync, readFileSync, readdirSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freeLibraryText, isPaidLibraryFile } from './paid-modules.mjs';

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Where each edition's library comes from (scripts/font-editions.mjs names the editions):
 *   personal  the personal suite (books and all) next to this folder
 *   free/pro  that edition of the safe library built by the suite's build_safe_library.py,
 *             or MARGINALIA_LIBRARY_SOURCE (for example a checkout of marginalia-library in CI)
 */
export function librarySource(edition = 'personal') {
  if (edition === 'personal') return path.join(plugin, '..', 'knowledge-work-plugin-suite');
  if (process.env.MARGINALIA_LIBRARY_SOURCE) return process.env.MARGINALIA_LIBRARY_SOURCE;
  // The public repo carries the free library in library/free (scripts/export-public.mjs),
  // so a fresh clone builds with nothing else checked out.
  const vendored = path.join(plugin, 'library', edition);
  return existsSync(path.join(vendored, 'registry.json')) ? vendored : path.join(plugin, '..', 'synced', 'knowledge-work-safe', edition);
}

const EDITION_MARK = '_EDITION';

/** The vendored library stores page scripts as .js.txt (see export-public.mjs); the bundle gets their real names back. */
function restoreScripts(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) restoreScripts(full);
    else if (entry.name.endsWith('.js.txt')) renameSync(full, full.slice(0, -'.txt'.length));
  }
}

function stripPaidLibraryGuidance(dir, root) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { stripPaidLibraryGuidance(full, root); continue; }
    if (!entry.isFile() || !/\.(?:md|txt)$/.test(entry.name)) continue;
    const rel = path.relative(root, full).split(path.sep).join('/');
    const text = readFileSync(full, 'utf8');
    const free = freeLibraryText(rel, text);
    if (free !== text) writeFileSync(full, free);
  }
}

export function bundleKnowledgeWork(options = {}) {
  // Older callers pass (source, destination) positionally.
  const opts = typeof options === 'string' ? { source: options, destination: arguments[1] } : options;
  const edition = opts.edition || 'personal';
  const source = opts.source || librarySource(edition);
  const destination = opts.destination || path.join(plugin, 'knowledge-work-suite');
  const bundledEdition = existsSync(path.join(destination, EDITION_MARK)) ? readFileSync(path.join(destination, EDITION_MARK), 'utf8').trim() : 'personal';
  if (edition !== 'personal') {
    // Free and pro never fall back to the personal suite: without their own library they stop.
    if (!existsSync(source)) {
      if (bundledEdition === edition && existsSync(path.join(destination, 'registry.json'))) return destination;
      throw new Error(`No ${edition} library at ${source}. Run the suite's scripts/build_safe_library.py, or set MARGINALIA_LIBRARY_SOURCE.`);
    }
  } else {
    // A release-managed bundle (sync_knowledge_work[.]sh stamps _SYNC_RELEASE.json) belongs to the
    // suite sync, which installs only verified releases: the build must not overwrite it, or the
    // next suite sync refuses it as "locally modified". Edit the suite source, then run that sync.
    if (bundledEdition === 'personal' && existsSync(path.join(destination, '_SYNC_RELEASE.json')) && process.env.MARGINALIA_BUNDLE_SUITE_FROM_SOURCE !== '1') return destination;
    // A standalone restored Marginalia carries its own suite; it has no sibling source.
    if (!existsSync(source)) {
      return existsSync(path.join(destination, 'registry.json')) && bundledEdition === 'personal' ? destination : null;
    }
  }
  const registry = JSON.parse(readFileSync(path.join(source, 'registry.json'), 'utf8'));
  if (!Array.isArray(registry.plugins) || !registry.plugins.length) throw new Error('Invalid knowledge-work suite registry.');
  for (const entry of registry.plugins) {
    if (typeof entry.path !== 'string' || path.isAbsolute(entry.path) || entry.path.split(/[\\/]/).includes('..') || !existsSync(path.join(source, entry.path, 'skills'))) throw new Error('Invalid suite plugin path.');
  }
  const staged = destination + '.staging';
  rmSync(staged, { recursive: true, force: true });
  try {
    cpSync(source, staged, { recursive: true, dereference: false, filter: (file) => {
      const parts = path.relative(source, file).split(path.sep);
      return !parts.some(part => ['.git', 'node_modules', '__pycache__', 'validation-artifacts', '.DS_Store'].includes(part))
        && !/\.(?:sqlite(?:3)?|db)(?:-|$)|\.pyc$/i.test(file)
        && !(edition === 'free' && isPaidLibraryFile(path.relative(source, file).split(path.sep).join('/')));
    } });
    if (edition !== 'personal') {
      writeFileSync(path.join(staged, EDITION_MARK), edition + '\n');
      restoreScripts(staged);
      if (edition === 'free') stripPaidLibraryGuidance(staged, staged);
    }
    rmSync(destination, { recursive: true, force: true });
    renameSync(staged, destination);
  } finally {
    rmSync(staged, { recursive: true, force: true });
  }
  return destination;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log('Bundled knowledge work:', bundleKnowledgeWork({ edition: (await import('./font-editions.mjs')).readEdition(plugin) }));
