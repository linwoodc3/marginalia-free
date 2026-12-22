import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { makeOutlookFixtures } from './fixtures/makeOutlookFixtures.mjs';

const require = createRequire(import.meta.url);
const buildDir = await mkdtemp(path.join(tmpdir(), 'marginalia-catchup-build-'));
const entry = path.join(buildDir, 'entry.ts');
await writeFile(entry, [
  'src/services/emailCatchUp', 'src/services/emailFiles', 'src/services/outlookEmail', 'src/agent/viz/emailCatchUpArtifact',
].map((file) => `export * from ${JSON.stringify(path.resolve(file))};`).join('\n'));
const bundle = path.join(buildDir, 'entry.cjs');
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const E = require(bundle);
await rm(buildDir, { recursive: true, force: true });
// Outlook messages are built here, not checked in: see fixtures/makeOutlookFixtures.mjs.
const outlookDir = await mkdtemp(path.join(tmpdir(), 'marginalia-outlook-'));
const outlook = makeOutlookFixtures(outlookDir);
test.after(() => rm(outlookDir, { recursive: true, force: true }));

test('actual Outlook message preserves sender, body and distinct delivery/submit dates', async () => {
  const { email } = await E.readEmailFile(outlook.sent);
  assert.equal(email.subject, 'Sent time');
  assert.match(email.from, /xmailuser@xmailserver.test/);
  assert.match(email.body, /Test mail/);
  assert.equal(new Date(email.date).toISOString(), '2021-02-15T08:19:04.000Z');
  assert.equal(new Date(email.receivedDate).toISOString(), '2021-02-15T08:19:00.000Z');
  assert.deepEqual(email.warnings, []);
});

test('actual Outlook attachment message lists names without exposing attachment contents', async () => {
  const { email } = await E.readEmailFile(outlook.attachment);
  assert(email.attachments.some((attachment) => attachment.name === 'A.txt'));
  assert(email.attachments.every((attachment) => !('content' in attachment)));
});

test('MSG HTML-only mail is decoded as text and other Outlook item types are rejected', async () => {
  const { CFB } = require('xlsx');
  const file = CFB.utils.cfb_new();
  const add = (name, text) => CFB.utils.cfb_add(file, `__substg1.0_${name}001F`, Buffer.from(text + '\0', 'utf16le'));
  add('001A', 'IPM.Note'); add('0037', 'HTML only'); add('1013', '<p>Hello <b>reader</b></p><img src="https://tracker.example/pixel"><script>alert(1)</script>');
  const { email } = await E.parseOutlookEmail(CFB.write(file, { type: 'buffer' }));
  assert.match(email.body, /Hello reader/);
  assert.doesNotMatch(email.body, /<img|<script|alert\(1\)/);
  add('001A', 'IPM.Appointment');
  await assert.rejects(E.parseOutlookEmail(CFB.write(file, { type: 'buffer' })), /not an email/);
  await assert.rejects(E.parseOutlookEmail(Buffer.from('not a message')), /valid|Unsupported|MSG/i);
});

test('OFT mail templates use the same reader and binary source is not rendered', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'marginalia-oft-'));
  try {
    const { CFB } = require('xlsx');
    const file = CFB.utils.cfb_new();
    CFB.utils.cfb_add(file, '__substg1.0_001A001F', Buffer.from('IPM.Note\0', 'utf16le'));
    CFB.utils.cfb_add(file, '__substg1.0_1000001F', Buffer.from('Template text\0', 'utf16le'));
    const filePath = path.join(folder, 'mail.oft');
    await writeFile(filePath, CFB.write(file, { type: 'buffer' }));
    const result = await E.readEmailFile(filePath);
    assert.equal(result.email.body, 'Template text');
    assert.equal(result.sourceLabel, 'Show headers');
    assert.equal(result.source, '');
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('folder scan uses inclusive local dates, accounts for every page and retains gaps', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'marginalia-email-scan-'));
  try {
    const message = (date, body) => `Subject: Test\r\n${date ? `Date: ${date}\r\n` : ''}Content-Type: text/plain\r\n\r\n${body}`;
    await writeFile(path.join(folder, 'a.eml'), message('2026-10-05T00:30:00Z', 'Late Oct 4 in New York'));
    await writeFile(path.join(folder, 'b.eml'), message('2026-10-05T04:30:00Z', 'Oct 5, outside range'));
    await writeFile(path.join(folder, 'c.eml'), message('', 'Undated'));
    await writeFile(path.join(folder, 'd.msg'), 'Broken binary');
    await writeFile(path.join(folder, 'archive.pst'), 'Not supported');
    const args = { folderPath: folder, start: '2026-10-04', end: '2026-10-04', timezone: 'America/New_York', limit: 2 };
    const first = await E.scanEmailFolder(args);
    assert.equal(first.totalEmailFiles, 4);
    assert.equal(first.messages.length, 1);
    assert.equal(first.outsideRange, 1);
    assert.equal(first.nextOffset, 2);
    assert.equal(first.enumerationComplete, false);
    assert.match(first.traversalGaps[0].reason, /archive/i);
    const second = await E.scanEmailFolder({ ...args, offset: first.nextOffset, expectedSnapshot: first.snapshot });
    assert.equal(second.messages[0].inRange, null);
    assert.equal(second.failures.length, 1);
    assert.equal(second.nextOffset, null);
    await writeFile(path.join(folder, 'e.eml'), message('', 'New message'));
    await assert.rejects(E.scanEmailFolder({ ...args, offset: 2, expectedSnapshot: first.snapshot }), /changed/);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('long bodies are visibly truncated and invalid calendar dates are rejected', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'marginalia-long-email-'));
  try {
    await writeFile(path.join(folder, 'long.eml'), `Date: 05 Oct 2026 12:00:00 +0000\r\n\r\n${'x'.repeat(13000)}`);
    const args = { folderPath: folder, start: '2026-10-05', end: '2026-10-05', timezone: 'UTC' };
    const result = await E.scanEmailFolder(args);
    assert.equal(result.messages[0].bodyTruncated, true);
    assert.equal(result.messages[0].email.body.length, 12000);
    await assert.rejects(E.scanEmailFolder({ ...args, start: '2026-02-30' }), /valid/);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('work focus is user-supplied; date/source validation prevents guessed absence dates', () => {
  const focus = E.normalizeWorkFocus({ responsibilities: '  Review cycle ', priorities: 'Project A', people: 'Legal', unexpected: 'do not persist' });
  assert.deepEqual(focus, { responsibilities: 'Review cycle', priorities: 'Project A', people: 'Legal' });
  const request = { source: 'mailbox', location: '', start: '2026-09-01', end: '2026-10-05', timezone: 'America/New_York', useOutOfOffice: false, focus };
  assert.equal(E.validateCatchUpRequest(request), null);
  assert.match(E.catchUpPrompt(request), /do not send/);
  assert.match(E.EMAIL_CATCH_UP_GUIDANCE, /must include the interactive email-catch-up artifact/);
  assert.match(E.EMAIL_CATCH_UP_GUIDANCE, /typed requests, scheduled runs, and \/catch-up/);
  assert.doesNotMatch(E.catchUpPrompt(request), /Work level:/);
  assert.equal(Object.keys(E.EMAIL_ROLLUP_LEVELS).length, 5);
  for (const [level, priority] of Object.entries(E.EMAIL_ROLLUP_LEVELS)) {
    assert.ok(E.catchUpPrompt({ ...request, level }).includes(`Work level: ${level}. ${priority}`));
  }
  assert.match(E.catchUpPrompt({ ...request, useOutOfOffice: true, start: '' }), /ask me for the date; do not guess/);
  assert.match(E.validateCatchUpRequest({ ...request, start: '2026-02-30' }), /start/);
  assert.match(E.validateCatchUpRequest({ ...request, source: 'files', location: '' }), /folder/);
  assert.match(E.validateCatchUpRequest({ ...request, source: 'files', location: '/tmp', useOutOfOffice: true }), /start date/);
});

test('catch-up report links sources and never presents partial coverage as a clean result', () => {
  const coverage = { searched: 'Inbox, Sep 1–Oct 5', read: '20 messages', complete: true, gaps: [] };
  const item = { text: 'Reply to Legal', owner: 'Casey', due: '2026-10-06', reason: 'They asked for the revised draft.', sources: [{ href: '/tmp/legal.msg', subject: 'Draft', sender: 'Legal', date: '2026-10-05' }] };
  const full = E.emailCatchUpBuilder.build({ coverage, do_first: [item] }, {});
  assert.match(full.lead, /1 item/);
  assert.match(full.lead, /Reply to Legal \(Casey · due /);
  assert.equal(full.blocks[0].blocks[0].open, true);
  assert.equal(full.blocks[0].blocks[0].blocks[0].items[0].href, '/tmp/legal.msg');
  const partial = E.emailCatchUpBuilder.build({ coverage: { ...coverage, complete: false } }, {});
  assert.match(partial.lead, /Partial/);
  const partialWithAction = E.emailCatchUpBuilder.build({ coverage: { ...coverage, complete: false }, do_first: [item] }, {});
  assert.match(partialWithAction.lead, /^Do first: Reply to Legal/);
  assert.match(partialWithAction.lead, /catch-up is partial/);
  assert.equal(partial.clean, false);
  assert.match(E.emailCatchUpBuilder.build({ coverage }, {}).lead, /No action items/);
  assert.throws(() => E.emailCatchUpBuilder.build({ coverage, do_first: [{ ...item, sources: [] }] }, {}), /email behind/);
  assert.throws(() => E.emailCatchUpBuilder.build({ coverage, do_first: [{ ...item, sources: [{ ...item.sources[0], href: 'javascript:alert(1)' }] }] }, {}), /real email/);
});
