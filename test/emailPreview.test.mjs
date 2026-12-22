import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-email-test-'));
const bundle = path.join(dir, 'email.cjs');
await esbuild.build({ entryPoints: ['src/services/emailPreview.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { parseEmailPreview } = createRequire(import.meta.url)(bundle);
await rm(dir, { recursive: true, force: true });

test('decodes encoded headers, quoted-printable body and attachment metadata', async () => {
  const email = await parseEmailPreview([
    'From: Alice <alice@example.com>', 'To: Bob <bob@example.com>',
    'Subject: =?UTF-8?B?Q2Fmw6k=?=', 'Date: Mon, 05 Oct 2026 10:00:00 -0400',
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="parts"', '',
    '--parts', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
    'Hello Bob,\r\nCaf=C3=A9 meeting at noon.',
    '--parts', 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="agenda.pdf"',
    'Content-Transfer-Encoding: base64', '', 'JVBERg==', '--parts--',
  ].join('\r\n'));
  assert.equal(email.subject, 'Café');
  assert.equal(email.from, 'Alice <alice@example.com>');
  assert.equal(email.to, 'Bob <bob@example.com>');
  assert.match(email.body, /Café meeting at noon/);
  assert.doesNotMatch(email.body, /--parts|JVBERg/);
  assert.deepEqual(email.attachments, [{ name: 'agenda.pdf', mimeType: 'application/pdf' }]);
});

test('HTML-only messages become text without active markup or remote images', async () => {
  const email = await parseEmailPreview('Subject: HTML\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Hello <b>Bob</b> &amp; Alice</p><script>alert(1)</script><img src="https://tracker.example/pixel">');
  assert.match(email.body, /Hello Bob & Alice/);
  assert.doesNotMatch(email.body, /<script|<img|<p>|alert\(1\)/);
  assert.equal('html' in email, false);
});

test('missing subject and body remain explicit and group recipients are readable', async () => {
  const email = await parseEmailPreview('To: Team: Bob <bob@example.com>;\r\n\r\n');
  assert.equal(email.subject, '(No subject)');
  assert.equal(email.body, '');
  assert.match(email.to, /Team: Bob <bob@example.com>/);
});
