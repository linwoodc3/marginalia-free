import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundleKnowledgeWork } from '../scripts/bundle-knowledge-work.mjs';

test('suite is independently copied, refreshes stale files and works without sibling source', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kw-bundle-'));
  try {
    const source = path.join(root, 'source'), destination = path.join(root, 'bundled');
    mkdirSync(path.join(source, 'productivity/skills/team-journal'), { recursive: true });
    writeFileSync(path.join(source, 'registry.json'), JSON.stringify({ plugins: [{ path: 'productivity' }] }));
    writeFileSync(path.join(source, 'productivity/skills/team-journal/SKILL.md'), 'version 1');
    writeFileSync(path.join(source, 'private.sqlite'), 'private state');
    bundleKnowledgeWork(source, destination);
    assert.equal(readFileSync(path.join(destination, 'productivity/skills/team-journal/SKILL.md'), 'utf8'), 'version 1');
    assert.equal(existsSync(path.join(destination, 'private.sqlite')), false);
    writeFileSync(path.join(destination, 'obsolete.txt'), 'stale');
    writeFileSync(path.join(source, 'productivity/skills/team-journal/SKILL.md'), 'version 2');
    bundleKnowledgeWork(source, destination);
    assert.equal(existsSync(path.join(destination, 'obsolete.txt')), false);
    assert.equal(readFileSync(path.join(destination, 'productivity/skills/team-journal/SKILL.md'), 'utf8'), 'version 2');
    assert.equal(bundleKnowledgeWork(path.join(root, 'missing'), destination), destination);
    assert.equal(bundleKnowledgeWork(path.join(root, 'missing'), path.join(root, 'absent')), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a release-managed bundle (stamped by the suite sync) is never overwritten by the build', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kw-bundle-managed-'));
  try {
    const source = path.join(root, 'source'), destination = path.join(root, 'bundled');
    mkdirSync(path.join(source, 'productivity/skills/team-journal'), { recursive: true });
    writeFileSync(path.join(source, 'registry.json'), JSON.stringify({ plugins: [{ path: 'productivity' }] }));
    writeFileSync(path.join(source, 'productivity/skills/team-journal/SKILL.md'), 'working copy');
    mkdirSync(path.join(destination, 'productivity/skills/team-journal'), { recursive: true });
    writeFileSync(path.join(destination, '_SYNC_RELEASE.json'), JSON.stringify({ release: '1.9.1-dev-x' }));
    writeFileSync(path.join(destination, 'productivity/skills/team-journal/SKILL.md'), 'verified release');
    assert.equal(bundleKnowledgeWork(source, destination), destination);
    assert.equal(readFileSync(path.join(destination, 'productivity/skills/team-journal/SKILL.md'), 'utf8'), 'verified release');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
