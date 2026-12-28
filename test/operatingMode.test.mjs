import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const directory = await mkdtemp(path.join(tmpdir(), 'marginalia-operating-mode-'));
try {
  const output = path.join(directory, 'operatingMode.cjs');
  await build({ entryPoints: ['src/services/operatingMode.ts'], outfile: output, bundle: true, platform: 'node', format: 'cjs' });
  const { asksToSkipLearning, operatingModeGuidance } = await import(output);

  test('learning mode guides practice and work mode completes tasks', () => {
    assert.match(operatingModeGuidance('learning'), /active recall/i);
    assert.match(operatingModeGuidance('learning'), /do not supply a completed answer/i);
    assert.match(operatingModeGuidance('work'), /complete the task/i);
    assert.doesNotMatch(operatingModeGuidance('work'), /do not supply a completed answer/i);
  });

  test('a confirmed direct answer applies to one learning turn', () => {
    assert.match(operatingModeGuidance('learning', true), /confirmed/i);
    assert.match(operatingModeGuidance('learning', true), /next turn/i);
  });

  test('answer seeking gets a warning without interrupting normal study requests', () => {
    for (const request of ['Just give me the answer', 'Answer only', 'Write my essay', 'Solve this problem for me', 'Skip the hints']) {
      assert.equal(asksToSkipLearning(request), true, request);
    }
    for (const request of ['Give me a hint', 'Quiz me on this chapter', 'Explain why my answer is wrong', 'Organize my lecture notes']) {
      assert.equal(asksToSkipLearning(request), false, request);
    }
  });
} finally {
  await rm(directory, { recursive: true, force: true });
}
