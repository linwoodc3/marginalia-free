import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// The buttons Marginalia adds to a page's own rows, run in a real browser
// against the page viz.ts renders. A stub host stands in for the
// obligations file (pageActionHost.ts is tested in coreTaskPages.test.mjs).
const dir = await mkdtemp(path.join(tmpdir(), 'page-actions-'));
await esbuild.build({ entryPoints: [path.resolve('src/services/pageActions.ts')], outfile: path.join(dir, 'actions.js'), bundle: true, platform: 'browser', format: 'iife', globalName: 'PageActions', logLevel: 'silent' });
await writeFile(path.join(dir, 'entry.ts'), `export { buildVersion } from ${JSON.stringify(path.resolve('src/services/artifactPreview.ts'))};`);
await esbuild.build({ entryPoints: [path.join(dir, 'entry.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'a.cjs'), loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent', external: ['obsidian', 'electron'] });
const A = createRequire(import.meta.url)(path.join(dir, 'a.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const html = A.buildVersion({ value: { artifact: 'meeting-close', basis: { read: ['Notes'] }, data: { today: '2026-10-05', meeting: 'Budget review',
  actions: [{ text: 'Update plan', owner: 'me', due: '2026-10-01', record_id: 'ob-1', updated_at: 't0', source: 'Notes' }, { text: 'Book room', owner: 'Sam' }, { text: 'Send the vendor quote', owner: 'Priya Shah', due: '2026-10-01', email: 'priya@example.org' }],
  follow_up: { to: 'dana@example.org', subject: 'Follow-up', body: 'Thanks all.' } } } }).version.html;

// The stub keeps one record and records every call, so the test sees what the page asked for.
const STUB = `window.calls = []; window.rec = { id: 'ob-1', status: 'committed', due: '2026-10-01', owner: 'me', updated_at: 't0' };
window.host = {
  lookup: async (rows) => new Map(rows.some((r) => r.r === 'ob-1') ? [['ob-1', window.rec]] : []),
  act: async (row, action, value, seen) => {
    window.calls.push([row.t, action, value ?? null, seen ? seen.updated_at : null]);
    if (action === 'move' && value === '2000-01-01') { const e = new Error('Changed in your list since this page showed it.'); e.record = { ...window.rec, due: '2026-10-30' }; throw e; }
    const record = action === 'complete' ? { ...window.rec, status: 'completed', updated_at: 't1' } : action === 'track' ? { id: 'trk-x', status: 'committed', owner: 'Sam', updated_at: 't1' } : { ...window.rec, due: value, updated_at: 't1' };
    return { record, note: action === 'complete' ? 'Marked done in your list.' : 'Saved.', undo: async () => ({ record: window.rec, note: 'Undone.' }) };
  },
  copy: async (t) => { window.copied = t; },
  openMail: (to, s, b) => { window.mailed = [to, s, b]; },
};`;

test('rows get verbs, show the result, undo, and conflicts never overwrite', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    await page.addScriptTag({ content: STUB });
    await page.addScriptTag({ content: await readFile(path.join(dir, 'actions.js'), 'utf8') });
    const counts = await page.evaluate(() => window.PageActions.wirePageActions(document, window.host));
    assert.deepEqual(counts, { rows: 3, drafts: 1 });
    const tracked = page.locator('tr[data-kw]').nth(0), untracked = page.locator('tr[data-kw]').nth(1);
    await tracked.getByRole('button', { name: 'Done' }).waitFor();
    assert.deepEqual(await tracked.locator('.mv-act-ctl button').allTextContents(), ['Done', 'Move date', 'Hand off']);
    assert.deepEqual(await untracked.locator('.mv-act-ctl button').allTextContents(), ['Done', 'Add to my list']);

    await tracked.getByRole('button', { name: 'Done' }).click();
    await tracked.getByText('Marked done in your list.').waitFor();
    assert.equal(await tracked.evaluate((el) => el.classList.contains('mv-done-now')), true);
    assert.equal(await tracked.evaluate((el) => el.classList.contains('alert')), false, 'a done row no longer claims to be overdue');
    await tracked.getByRole('button', { name: 'Undo' }).click();
    await tracked.getByRole('button', { name: 'Done' }).waitFor();
    assert.equal(await tracked.evaluate((el) => el.classList.contains('alert')), true, 'undo brings the overdue alert back');

    await tracked.getByRole('button', { name: 'Move date' }).click();
    await tracked.locator('input[type=date]').fill('2000-01-01');
    await tracked.getByRole('button', { name: 'Save' }).click();
    await tracked.getByText('Changed in your list since this page showed it.').waitFor();
    // After a conflict the row acts on what the list says now, never on the stale copy.
    await tracked.getByRole('button', { name: 'Hand off' }).click();
    await tracked.locator('input[type=text]').fill('Sam');
    await tracked.getByRole('button', { name: 'Save' }).click();
    await tracked.getByText('Saved.').waitFor();
    // After handing it off, the next step is to ask them, in a message the person sends.
    await tracked.getByRole('button', { name: 'Ask Sam' }).click();
    assert.deepEqual((await page.evaluate(() => window.mailed)).slice(1, 2), ['Can you take this: Update plan']);

    const late = page.locator('tr[data-kw]').nth(2);
    assert.deepEqual(await late.locator('.mv-act-ctl button').allTextContents(), ['Done', 'Add to my list', 'Remind Priya']);
    await late.getByRole('button', { name: 'Remind Priya' }).click();
    const remind = await page.evaluate(() => window.mailed);
    assert.equal(remind[0], 'priya@example.org');
    assert.match(remind[2], /^Hi Priya,\n\nChecking on “Send the vendor quote”, due Oct 1\. Is it still on track\?/);

    await untracked.getByRole('button', { name: 'Add to my list' }).click();
    await untracked.getByText('Saved.').waitFor();

    const calls = await page.evaluate(() => window.calls);
    assert.deepEqual(calls.map((c) => c.slice(0, 3)), [['Update plan', 'complete', null], ['Update plan', 'move', '2000-01-01'], ['Update plan', 'reassign', 'Sam'], ['Book room', 'track', null]]);
    assert.equal(calls[0][3], 't0', 'the first click names the record version it saw');

    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    assert.equal(await page.evaluate(() => window.copied), 'Thanks all.');
    await page.getByRole('button', { name: 'Open in email' }).click();
    assert.deepEqual(await page.evaluate(() => window.mailed), ['dana@example.org', 'Follow-up', 'Thanks all.']);
    assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-kw-live')), true);
  } finally {
    await browser.close();
  }
});

test('a saved copy of the page has no buttons that pretend to work', () => {
  assert.doesNotMatch(html, /<button[^>]*mv-kwb/);
  assert.match(html, /class="mv-act-ctl"><\/div>/);
});


// Hold time, Open and Ask Marginalia: behind one More button, so a row stays short. Each hands the row to the host; nothing happens on its own.
test('More holds time, opens the row\'s file, and asks Marginalia about the row', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const tracker = A.buildVersion({ value: { artifact: 'production-tracker', basis: { read: ['Tracker'] }, data: { today: '2026-10-30', items: [
    { title: 'Water security paper', owner: 'Lee', stage: 'waiting_on_me', what_i_owe: 'Review', due: '2026-10-31', link: '/vault/Papers/Lee.docx' },
    { title: 'Survey paper', owner: 'Smith', stage: 'blocked', waiting_on: 'IRB approval' },
  ] } } }).version.html;
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(tracker);
    await page.addScriptTag({ content: STUB + `window.host.holdTime = (row) => { window.held = row; }; window.host.openLink = (href) => { window.opened = href; }; window.host.ask = (prompt) => { window.asked = prompt; };` });
    await page.addScriptTag({ content: await readFile(path.join(dir, 'actions.js'), 'utf8') });
    await page.evaluate(() => window.PageActions.wirePageActions(document, window.host));
    const lee = page.locator('tr[data-kw]').filter({ hasText: 'Water security' }).first();
    const smith = page.locator('tr[data-kw]').filter({ hasText: 'Survey paper' }).first();
    await lee.getByRole('button', { name: 'More' }).click();
    assert.deepEqual(await lee.locator('.mv-kw-more button').allTextContents(), ['Hold time', 'Open', 'Ask Marginalia']);
    await lee.getByRole('button', { name: 'Hold time' }).click();
    assert.equal(await page.evaluate(() => window.held.d), '2026-10-31');
    await lee.getByRole('button', { name: 'Open' }).click();
    assert.equal(await page.evaluate(() => window.opened), '/vault/Papers/Lee.docx');
    await lee.getByRole('button', { name: 'Ask Marginalia' }).click();
    assert.match(await page.evaluate(() => window.asked), /Review: Water security paper.*Lee.*Oct 31/);
    await smith.getByRole('button', { name: 'More' }).click();
    assert.deepEqual(await smith.locator('.mv-kw-more button').allTextContents(), ['Ask Marginalia'], 'no due date, no file: only what applies');
  } finally { await browser.close(); }
});

// End of day: what the person waits on offers Remind with no date, and tomorrow's step holds time on its planned day.
test('end-of-day rows: Remind on what they wait on, Hold time on tomorrow', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const eod = A.buildVersion({ value: { artifact: 'end-of-day-rollup', basis: { read: ['Mailbox'] }, data: { today: '2026-10-29', date: '2026-10-29',
    tomorrow: [{ text: 'GA validation plan', source: 'Plan email' }],
    waiting_on: [{ text: 'ATLAS-477 retention change', who: 'Omar Haddad', email: 'omar@example.org', since: '2026-10-28', source: 'Ticket' }] } } }).version.html;
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(eod);
    await page.addScriptTag({ content: STUB + `window.host.holdTime = (row) => { window.held = row; };` });
    await page.addScriptTag({ content: await readFile(path.join(dir, 'actions.js'), 'utf8') });
    await page.evaluate(() => window.PageActions.wirePageActions(document, window.host));
    // Waiting on others is folded; the person opens it.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const omar = page.locator('tr[data-kw]').filter({ hasText: 'ATLAS-477' }).first();
    await omar.getByRole('button', { name: 'Remind Omar' }).click();
    const [to, subject] = await page.evaluate(() => window.mailed);
    assert.equal(to, 'omar@example.org');
    assert.match(subject, /^Checking on: ATLAS-477/);
    const plan = page.locator('tr[data-kw]').filter({ hasText: 'GA validation plan' }).first();
    await plan.getByRole('button', { name: 'More' }).click();
    await plan.getByRole('button', { name: 'Hold time' }).click();
    assert.equal(await page.evaluate(() => window.held.p), '2026-10-30');
  } finally { await browser.close(); }
});

test('daily page buttons work through the host: a kept rule, an added row, a request in chat, a file in its default app', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const casesFile = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/daily_plan_cases.json');
  if (!existsSync(casesFile)) return t.skip('needs the knowledge-work suite source next to this checkout');
  const cases = JSON.parse(await readFile(casesFile, 'utf8'));
  const gm = A.buildVersion({ value: { artifact: 'morning-rollup', basis: { read: ['Fixture'] }, data: { ...cases.cases[0].data, person: cases.person } } }).version.html;
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(gm);
    await page.addScriptTag({ content: `window.calls = []; window.host = { lookup: async (rows) => new Map(rows.filter((r) => /vendor-risk/.test(r.t)).map((r) => ['trk-' + r.k.replace(/^t-/, ''), { id: 'trk-v', status: 'committed', owner: '', updated_at: 't0' }])), act: async (row, action) => { window.calls.push(['act', row.t, action]); return { record: { id: 'trk-1', status: 'committed', owner: '', updated_at: 't1' }, note: 'Added to your list.' }; }, copy: async () => {}, openMail: () => {}, openLink: (h) => window.calls.push(['open', h]), ask: (p) => window.calls.push(['ask', p]), saveRule: async (r) => { window.calls.push(['rule', r.kind, r.value, r.effect]); return 'Saved: yours.'; }, saveChoice: async (k, v) => { window.calls.push(['choice', k, v]); return 'Not this time. It will not be offered again.'; }, saveIdentity: async (e) => { window.calls.push(['identity', e.join()]); return 'Saved.'; } };` });
    await page.addScriptTag({ content: await readFile(path.join(dir, 'actions.js'), 'utf8') });
    await page.evaluate(() => window.PageActions.wirePageActions(document, window.host));
    await page.getByRole('button', { name: 'Mine: add to due outs' }).click();
    await page.getByText(/Saved: yours\. Added to your list\./).waitFor();
    await page.getByRole('button', { name: 'Not this time' }).click();
    await page.locator('#vendor a.mv-row-open').click();
    const calls = await page.evaluate(() => window.calls);
    assert.deepEqual(calls.slice(0, 2), [['rule', 'list', 'analysts.lists.agency.gov', 'mine'], ['act', 'Lee asked the list who keeps the vendor contacts sheet current', 'track']]);
    assert.ok(calls.some((c) => c[0] === 'choice' && c[1] === 'declined' && c[2] === 'brief'));
    await page.getByRole('button', { name: 'Yes, that is me' }).click();
    await page.getByText('Saved.', { exact: true }).waitFor();
    assert.ok((await page.evaluate(() => window.calls)).some((c) => c[0] === 'identity' && c[1] === 'pat.lee@agency.gov'));
    assert.ok(calls.some((c) => c[0] === 'open' && c[1] === 'file:///Vendor%20risk%20v1.docx'), 'the file opens in its default app, not in the page');
    // Done sits at the front of the row; Move date and Hand off under More.
    await page.locator('#vendor .mv-row-done button').waitFor();
    assert.equal(await page.locator('#vendor .mv-row-done button').textContent(), 'Done');
    assert.deepEqual(await page.locator('#vendor .mv-act-ctl button').allTextContents(), ['Move date', 'Hand off', 'Ask Marginalia'], 'one More menu, its offers flat');
  } finally { await browser.close(); }
});
