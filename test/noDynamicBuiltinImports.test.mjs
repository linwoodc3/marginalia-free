import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builtinModules } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// main.js is a browser-platform bundle running in Obsidian's renderer. esbuild
// turns a static import of an external Node built-in into require(), which
// works, but leaves `await import('fs/promises')` as a real ESM import, which
// fails at runtime with "Failed to resolve module specifier".
const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
const root = path.resolve(import.meta.dirname, '../src');

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(name) ? [file] : [];
  });
}

test('src never dynamically imports a Node built-in', () => {
  const offenders = [];
  for (const file of sourceFiles(root)) {
    // docTools is bundled separately for platform:node, where dynamic import is fine.
    if (file.includes(`${path.sep}docTools${path.sep}`)) continue;
    for (const match of readFileSync(file, 'utf8').matchAll(/(?:\bawait\s+|\breturn\s+|=>\s*)import\(\s*['"]([^'"]+)['"]\s*\)|\bimport\(\s*['"]([^'"]+)['"]\s*\)\s*\.then\b/g)) {
      const name = match[1] || match[2];
      // Type-only `import('fs').Dirent` annotations never run, so only runtime imports count.
      if (builtins.has(name)) offenders.push(`${path.relative(root, file)}: import('${name}')`);
    }
  }
  assert.deepEqual(offenders, [], 'Use a static import instead; the renderer cannot resolve dynamic built-in imports.');
});
