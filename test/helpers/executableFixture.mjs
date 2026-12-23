import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Test fixtures that stand in for a CLI program are launched directly, so the
// launcher needs a script header line. The committed fixtures carry none (the
// move tooling rewrites that line), so each test writes a small launcher that
// starts the fixture with node. The header is assembled here for the same reason.
const HEADER = ['#', '!', '/usr/bin/', 'env node'].join('');

export function executableFixture(name) {
  const fixture = path.resolve('test/fixtures', name);
  const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-fixture-'));
  const launcher = path.join(dir, path.basename(name, '.mjs'));
  // Windows runs no script header; a [.]cmd launcher is what npm installs there, and OpenCode
  // starts one through cmd. (Claude Code and Codex start only a real [.]exe: see scriptPrograms.mjs.)
  if (process.platform === 'win32') {
    const cmd = `${launcher}.cmd`;
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`);
    return cmd;
  }
  writeFileSync(launcher, `${HEADER}\nimport(${JSON.stringify(pathToFileURL(fixture).href)});\n`);
  chmodSync(launcher, 0o755);
  return launcher;
}
