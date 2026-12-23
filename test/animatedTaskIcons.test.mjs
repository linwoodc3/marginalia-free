import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const { DOMParser } = createRequire(import.meta.url)('@xmldom/xmldom');
const still = JSON.parse(await readFile('assets/icons/task-icons.json', 'utf8'));
const animated = JSON.parse(await readFile('assets/icons/task-icons-animated.json', 'utf8'));
const styles = await readFile('styles.css', 'utf8');

test('generated animated icons, portable library and styles.css block are up to date', () => {
  execFileSync(process.execPath, ['scripts/build-animated-task-icons.mjs', '--check'], { stdio: 'pipe' });
});

test('every still icon has an animated version with the same label, group and SVG frame', () => {
  assert.deepEqual(Object.keys(animated).sort(), Object.keys(still).sort());
  for (const [id, entry] of Object.entries(animated)) {
    assert.equal(entry.label, still[id].label, id);
    assert.equal(entry.group, still[id].group, id);
    assert(entry.motion?.trim(), `${id}: motion description`);
    const errors = [];
    const doc = new DOMParser({ errorHandler: { warning: e => errors.push(e), error: e => errors.push(e), fatalError: e => errors.push(e) } }).parseFromString(entry.svg, 'image/svg+xml');
    assert.deepEqual(errors, [], id);
    const svg = doc.documentElement;
    for (const attr of ['viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'])
      assert.equal(svg.getAttribute(attr), new DOMParser().parseFromString(still[id].svg, 'image/svg+xml').documentElement.getAttribute(attr), `${id}: ${attr}`);
    assert(!/<(?:script|image|foreignObject|style)|\bon\w+=|https?:\/\/(?!www.w3.org)/i.test(entry.svg), id);
  }
});

test('parts that exist only for motion are hidden when nothing moves', () => {
  for (const [id, entry] of Object.entries(animated))
    for (const [, cls] of entry.svg.matchAll(/class="([^"]*\btm-(?:leaf|ink|drip|bubble)\b[^"]*)"/g))
      assert.match(cls, /\btm-extra\b/, id);
  assert.match(styles, /^\.tm-extra\{opacity:0\}$/m);
});

test('motion runs only in a running step and stops for Reduce Motion', () => {
  const block = styles.slice(styles.indexOf('/* BEGIN animated task icons'), styles.indexOf('/* END animated task icons */'));
  assert(block.length > 0, 'generated block present');
  const live = ':is(.tm-live, .marginalia-chat-tool-disclosure-toggle.is-running .marginalia-chat-activity-icon, .marginalia-chat-tool-header.is-running .marginalia-chat-task-icon)';
  for (const line of block.split('\n').filter(l => /animation:/.test(l) && !l.startsWith('@media')))
    assert(line.startsWith(live), `ungated animation: ${line.slice(0, 80)}`);
  assert(block.includes(`@media (prefers-reduced-motion: reduce){${live} *{animation:none!important}}`));
});
