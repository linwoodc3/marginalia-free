import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// These modules run in Node (the analysis tool server), where window, activeDocument and activeWindow
// do not exist. Obsidian's lint suggests window.* forms for plugin code; an automatic lint fix once
// turned globalThis.fetch into window.fetch here, which would have broken every scholarly search (2026-12-03).
const NODE_ONLY = ['src/agent/analysisMcpServer.ts', 'src/agent/scholarlySearch.ts', 'src/agent/mailImap.ts', 'src/agent/imageGeneration.ts'];

test('Node-only tool-server modules never use browser-window globals', () => {
  for (const file of NODE_ONLY) {
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(window|activeDocument|activeWindow)\s*\./, file);
  }
});
