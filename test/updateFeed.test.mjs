import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

const bundle = path.resolve('.update-feed.test.cjs');
await esbuild.build({ entryPoints: ['src/license/updateFeed.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { verifyUpdateFeed, isNewerVersion, downloadForPlatform, UPDATE_FEED_URL } = createRequire(import.meta.url)(bundle);
test.after(() => rmSync(bundle, { force: true }));

function signedFeed(version = '1.0.1', extra = []) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mg-feed-'));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(path.join(dir, 'test-key.private.json'), JSON.stringify(privateKey.export({ format: 'jwk' })));
  const file = path.join(dir, 'marginalia-install-darwin-x64');
  writeFileSync(file, 'installer bytes');
  const out = execFileSync(process.execPath, ['scripts/release/sign-update-feed.mjs', '--version', version, '--base-url', 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/1.0.1', '--file', `darwin-x64=${file}`, '--dir', dir, '--notes', 'Fixes', ...extra], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  return { text: out, keys: { 'test-key': publicKey.export({ format: 'jwk' }).x } };
}

test('a feed signed by the release script verifies and names this computer’s download', () => {
  const { text, keys } = signedFeed();
  const feed = verifyUpdateFeed(text, keys);
  assert.equal(feed.version, '1.0.1');
  assert.equal(feed.notes, 'Fixes');
  const d = downloadForPlatform(feed, 'darwin-x64');
  assert.equal(d.url, 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/1.0.1/marginalia-install-darwin-x64');
  assert.match(d.sha256, /^[0-9a-f]{64}$/);
  assert.equal(d.bytes, 15);
  assert.equal(downloadForPlatform(feed, 'win32-x64'), undefined);
  assert.equal(UPDATE_FEED_URL, 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/latest.json');
});

test('a changed, unsigned or wrongly keyed feed is ignored', () => {
  const { text, keys } = signedFeed();
  const [prefix, body, sig] = text.trim().split('.');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  payload.downloads['darwin-x64'].url = 'https://evil.example/x';
  const tampered = `${prefix}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${sig}`;
  assert.equal(verifyUpdateFeed(tampered, keys), null);
  assert.equal(verifyUpdateFeed(`${prefix}.${body}`, keys), null);
  assert.equal(verifyUpdateFeed(text, { other: keys['test-key'] }), null);
  assert.equal(verifyUpdateFeed(text, signedFeed().keys), null, 'another key cannot vouch for it');
  assert.equal(verifyUpdateFeed('<html>Access denied</html>', keys), null);
});

test('the release script refuses Free-line versions; versions compare numerically', () => {
  assert.throws(() => signedFeed('0.4.0'), /1\.0\.0 or higher/);
  assert.equal(isNewerVersion('1.0.10', '1.0.9'), true);
  assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
  assert.equal(isNewerVersion('0.9.9', '1.0.0'), false);
  assert.equal(isNewerVersion('2.0.0', '1.99.99'), true);
  assert.equal(isNewerVersion('1.0', '0.1.0'), false);
});
