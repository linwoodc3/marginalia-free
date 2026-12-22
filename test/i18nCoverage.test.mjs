import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

// Every place Marginalia shows text follows the interface language: these run
// the same scripts used to make it so (scripts/i18n/) in dry-run mode, and
// fail when one of them would still change something.
const run = (script, ...args) => execFileSync(process.execPath, [`scripts/i18n/${script}`, ...args], { encoding: 'utf8' });

test('notices, pop-ups, settings, menus and tooltips never show bare English', () => {
  const out = run('wrap-literals.cjs');
  assert.match(out, /^Would wrap 0 strings/m, `English text at a display point; run node scripts/i18n/wrap-literals.cjs --write\n${out.slice(0, 2000)}`);
});

test('labels and sentences built for people go through t()', () => {
  const out = run('wrap-sentences.cjs');
  assert.match(out, /^Would wrap 0 sentences/m, `untranslated interface text; run node scripts/i18n/wrap-sentences.cjs --write\n${out.slice(0, 2000)}`);
});

test('text shown from a variable is translated where it is shown', () => {
  const out = run('wrap-dynamic.cjs');
  assert.match(out, /^Would wrap 0 shown values/m, `run node scripts/i18n/wrap-dynamic.cjs --write\n${out.slice(0, 2000)}`);
});

test('prompts for the model, offline page scripts, SQL and styles are never translated', () => {
  assert.match(run('unwrap-prompts.cjs'), /Would unwrap 0\./);
  assert.match(run('unwrap-code.cjs'), /^Would unwrap 0\./m);
});

test('the key list matches the code', () => {
  assert.match(run('keys.cjs', '--check'), /keys\.json is current/);
});

test('every priority language has every interface text, with placeholders and line breaks intact', () => {
  let out = '';
  try { out = run('locale.cjs', 'check', 'focus'); } catch (e) { out = e.stdout ?? String(e); }
  assert.doesNotMatch(out, /missing [1-9]|invalid [1-9]/, out);
});

test('no language has a broken translation, even where some text is still English', () => {
  let out = '';
  try { out = run('locale.cjs', 'check', 'all'); } catch (e) { out = e.stdout ?? String(e); }
  assert.doesNotMatch(out, /invalid [1-9]/, out);
});

test('counts use whole singular and plural sentences, never an English "s" glued on', () => {
  assert.match(run('plurals.cjs'), /Would convert 0 plurals\./);
});

test('phrases inserted into a translated sentence are translated too', () => {
  assert.match(run('wrap-fragments.cjs'), /Would wrap 0 phrases\./);
});

test('a data-marginalia-* attribute always holds a plain lookup key, never a translated value', () => {
  assert.match(run('check-lookup-keys.cjs'), /Every data-marginalia-\* attribute holds a plain lookup key\./);
});
