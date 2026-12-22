// Code and shipped files must not name one computer's folders: a store install runs on any
// computer, any OS. Placeholders (/Users/you, C:\Users\you, /home/me) are fine.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';

const ROOTS = ['src', 'skills', 'plugins', 'scripts', 'installer', 'deploy', 'runtime', 'research-source-capture', 'dependency-profiles', 'esbuild.config.mjs', 'package.json', 'manifest.json'];
// The public-export scrubber's own deny list and its test name real paths on purpose.
const ALLOWED_FILES = new Set(['scripts/public-export.json']);
const PLACEHOLDER = /^(you|me|qa|x|linuxbrew|name|user|username|example|someone|alice|bob|ana|jane|john|\*|<[^>]+>|%[A-Z]+%|\$[A-Z_]+)$/i;
const HOME = /(?:\/Users\/|\/home\/|[A-Za-z]:[\\/]+Users[\\/]+)([A-Za-z0-9._-]+|<[^>]+>|\*)/g;
const TEXT = /\.(ts|mjs|cjs|js|json|md|py|sh|ps1|cmd|toml|ya?ml|txt|html|css)$/i;

function* files(p) {
  if (!existsSync(p)) return;
  const st = statSync(p);
  if (st.isFile()) { if (TEXT.test(p) && st.size < 5_000_000) yield p; return; }
  for (const name of readdirSync(p)) if (!['node_modules', '.git', 'dist', 'tmp'].includes(name)) yield* files(path.join(p, name));
}

test('no file names a real person\'s home folder', () => {
  const hits = [];
  for (const root of ROOTS) for (const file of files(root)) {
    if (ALLOWED_FILES.has(file.split(path.sep).join('/'))) continue;
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(HOME)) if (!PLACEHOLDER.test(m[1])) hits.push(`${file}: ${m[0]}`);
    if (/LinwoodDev|your-vault/.test(text)) hits.push(`${file}: names a personal folder`);
  }
  assert.deepEqual([...new Set(hits)], [], `Replace these with settings, arguments or placeholders:\n${[...new Set(hits)].join('\n')}`);
});
