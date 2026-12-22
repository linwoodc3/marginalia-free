// Makes a new license signing key (do this once, or to rotate keys).
//
//   node scripts/license/make-signing-key.mjs [--kid mg-2026-12] [--dir ~/.marginalia-license]
//
// The private key is written to <dir>/<kid>.private.json (readable only by you).
// Keep it off this repo and back it up somewhere safe: anyone with it can make
// licenses, and without it you cannot sign renewals for this key id.
// The public half is added to src/license/publicKeys.ts, which ships in the plugin.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const now = new Date();
const kid = opt('kid', `mg-${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`);
if (!/^[a-z0-9-]{3,40}$/.test(kid)) throw new Error('Use a key id of lowercase letters, digits and dashes.');
const dir = path.resolve(opt('dir', path.join(os.homedir(), '.marginalia-license')).replace(/^~(?=$|\/)/, os.homedir()));
const file = path.join(dir, `${kid}.private.json`);
if (existsSync(file)) throw new Error(`${file} already exists. Pick another --kid; never overwrite a signing key.`);

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = privateKey.export({ format: 'jwk' });
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(file, JSON.stringify({ kid, ...jwk }, null, 2) + '\n', { mode: 0o600 });

const keysFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'license', 'publicKeys.ts');
const x = publicKey.export({ format: 'jwk' }).x;
const source = readFileSync(keysFile, 'utf8');
if (source.includes(`'${kid}'`)) throw new Error(`${kid} is already in publicKeys.ts.`);
writeFileSync(keysFile, source.replace('export const LICENSE_PUBLIC_KEYS: Record<string, string> = {\n', `export const LICENSE_PUBLIC_KEYS: Record<string, string> = {\n  '${kid}': '${x}',\n`));
console.log(`Signing key ${kid} saved to ${file} (only you can read it). Back it up.`);
console.log(`Public key added to src/license/publicKeys.ts. Rebuild Marginalia so new installs accept keys signed with ${kid}.`);
