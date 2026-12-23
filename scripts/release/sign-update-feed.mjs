// Signs the paid update feed (releases/latest.json) with the offline license signing key.
//
//   node scripts/release/sign-update-feed.mjs --version 1.0.1 \
//     --base-url https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/1.0.1 \
//     --file darwin-x64=/path/marginalia-install-darwin-x64 \
//     --file win32-x64=/path/marginalia-full-install-win32-x64.zip \
//     [--notes "What changed"] [--out latest.json] [--kid mg-2026-12] [--dir ~/.marginalia-license]
//
// Each --file is hashed (SHA-256) and listed at <base-url>/<file name>. Upload the files to that
// folder first, then upload the printed feed as releases/latest.json. Marginalia Pro and Team check
// it at most once a day and show an update notice; the signature stops a changed file or link.
// For a test feed, upload to releases/test/latest.json and start Obsidian with
// MARGINALIA_UPDATE_FEED set to that URL.
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const fail = (message) => { console.error(message); process.exit(1); };

const version = opt('version');
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) fail('Give --version x.y.z (1.0.0 or higher; Pro and Team stay on 1.x+).');
if (Number(version.split('.')[0]) < 1) fail(`Paid versions are 1.0.0 or higher, not ${version}.`);
const baseUrl = (opt('base-url') ?? '').replace(/\/+$/, '');
if (!baseUrl.startsWith('https://')) fail('Give --base-url https://… (the folder the files are uploaded to).');
const files = all('file');
if (!files.length) fail('Give at least one --file platform=path.');

const sha256 = (file) => new Promise((resolve, reject) => {
  const hash = createHash('sha256');
  createReadStream(file).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
});

const downloads = {};
for (const spec of files) {
  const [platform, file] = [spec.slice(0, spec.indexOf('=')), spec.slice(spec.indexOf('=') + 1)];
  if (!/^(darwin|win32|linux)-(x64|arm64)$/.test(platform)) fail(`Unknown platform "${platform}" in --file ${spec}.`);
  if (!existsSync(file)) fail(`No file at ${file}.`);
  downloads[platform] = { url: `${baseUrl}/${encodeURIComponent(path.basename(file))}`, sha256: await sha256(file), bytes: statSync(file).size };
}

const dir = opt('dir', path.join(os.homedir(), '.marginalia-license'));
const keys = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.private.json')).sort() : [];
const kid = opt('kid', keys.length ? keys[keys.length - 1].replace(/\.private\.json$/, '') : undefined);
if (!kid || !existsSync(path.join(dir, `${kid}.private.json`))) fail(`No signing key in ${dir}.`);
const jwk = JSON.parse(readFileSync(path.join(dir, `${kid}.private.json`), 'utf8'));
delete jwk.kid;
const privateKey = createPrivateKey({ key: jwk, format: 'jwk' });

const payload = { v: 1, kid, channel: 'paid', version, published: new Date().toISOString().slice(0, 10), ...(opt('notes') ? { notes: opt('notes') } : {}), downloads };
const body = `MARGINALIA-UPDATE-1.${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
const feed = `${body}.${sign(null, Buffer.from(body, 'utf8'), privateKey).toString('base64url')}\n`;
const out = opt('out');
if (out) { writeFileSync(out, feed); console.log(`Wrote ${out} for ${version}: ${Object.keys(downloads).join(', ')}.`); }
else process.stdout.write(feed);
