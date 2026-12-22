import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { audit, auditSummary } from '../scripts/audit-localization.mjs';

test('localization audit finds visible labels and messages with source lines', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-i18n-audit-'));
  try {
    writeFileSync(path.join(dir, 'sample.tsx'), [
      "new Notice('Save failed');",
      "new Setting(root).setName('File name').setDesc('Choose a file.');",
      "root.createEl('button', { text: 'Try again', attr: { 'aria-label': 'Retry saving' } });",
      "const panel = <button title='Create report'>Create report</button>;",
      "const internal = 'not a visible message';",
    ].join('\n'));
    const rows = audit(dir);
    assert.deepEqual(rows.map((row) => row.text).sort(), [
      'Save failed', 'File name', 'Choose a file.', 'Try again', 'Retry saving',
      'Create report', 'Create report',
    ].sort());
    assert.equal(rows.find((row) => row.text === 'Save failed')?.line, 1);
    const summary = auditSummary(rows);
    assert.equal(summary.directCount, 7);
    assert.equal(summary.possibleErrorCount, 0);
    assert.equal(summary.byFile.length, 1);
    assert.equal(summary.byFile[0].direct, 7);
    assert.match(summary.byFile[0].file, /sample\.tsx$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('possible errors remain separate from confirmed UI call sites', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'marginalia-i18n-audit-'));
  try {
    writeFileSync(path.join(dir, 'sample.ts'), "throw new Error('internal details');\nnew Notice('Visible error');");
    const summary = auditSummary(audit(dir));
    assert.equal(summary.directCount, 1);
    assert.equal(summary.possibleErrorCount, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
