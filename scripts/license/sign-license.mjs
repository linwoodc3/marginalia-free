// Signs Marginalia licenses by hand. Works offline.
//
// New license:
//   node scripts/license/sign-license.mjs --licensee "Ana Ruiz" [--tier pro|manage|team] [--plan monthly|yearly]
//        [--months N | --expires YYYY-MM-DD] [--seats 5] [--features image_generation,movies]
// Next period for a customer who paid (same id, tier, seats and features; starts where the last key ends):
//   node scripts/license/sign-license.mjs --renew <license id>
// Keys ending soon, to know whom to renew:
//   node scripts/license/sign-license.mjs --due [days, default 7]
//
// Common: [--kid mg-2026-12] [--dir ~/.marginalia-license]
// A new key prints as one line, MARGINALIA-1...., for the customer to paste in
// Settings → License, and is recorded in <dir>/issued.jsonl.
// --licensee is shown to the customer in Settings: use a name or organization, not an email.
import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addMonths } from './months.mjs';

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  if (!has(name)) return fallback;
  const value = args[args.indexOf(`--${name}`) + 1];
  return value === undefined || value.startsWith('--') ? fallback : value;
};
const ENCODING = 'base64url';
const PLAN_MONTHS = { monthly: 1, yearly: 12 };
const dir = path.resolve(opt('dir', path.join(os.homedir(), '.marginalia-license')).replace(/^~(?=$|\/)/, os.homedir()));
const log = path.join(dir, 'issued.jsonl');
const today = new Date().toISOString().slice(0, 10);

function records() {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/** The latest record per license id. */
function latestById() {
  const latest = new Map();
  for (const r of records()) if (!latest.has(r.id) || latest.get(r.id).expires <= r.expires) latest.set(r.id, r);
  return latest;
}

if (has('due')) {
  const days = Number(opt('due', '7'));
  const until = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const due = [...latestById().values()].filter((r) => r.expires <= until).sort((a, b) => a.expires.localeCompare(b.expires));
  if (!due.length) console.log(`No keys end in the next ${days} days.`);
  for (const r of due) console.log(`${r.expires}  ${r.plan ?? 'custom'}  ${r.tier}  ${r.licensee}  --renew ${r.id}${r.expires < today ? '  (already ended)' : ''}`);
  process.exit(0);
}

const keys = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.private.json')).sort() : [];
const kid = opt('kid', keys.length ? keys[keys.length - 1].replace(/\.private\.json$/, '') : undefined);
if (!kid || !existsSync(path.join(dir, `${kid}.private.json`))) throw new Error(`No signing key found in ${dir}. Run scripts/license/make-signing-key.mjs first.`);
const jwk = JSON.parse(readFileSync(path.join(dir, `${kid}.private.json`), 'utf8'));
delete jwk.kid;
const privateKey = createPrivateKey({ key: jwk, format: 'jwk' });

let claims;
if (has('renew')) {
  const previous = latestById().get(opt('renew'));
  if (!previous) throw new Error(`No license with id ${opt('renew')} in ${log}. See --due for ids.`);
  const months = PLAN_MONTHS[previous.plan] ?? Number(opt('months', '12'));
  // Continue the billing cycle from the last end date; if it lapsed, start today.
  const start = previous.expires >= today ? previous.expires : today;
  claims = { v: 1, kid, id: previous.id, licensee: previous.licensee, tier: previous.tier, issued: today, expires: addMonths(start, months) };
  if (previous.plan) claims.plan = previous.plan;
  if (previous.seats) claims.seats = previous.seats;
  if (previous.features) claims.features = previous.features;
} else {
  const licensee = opt('licensee');
  const tier = opt('tier', 'pro');
  const plan = opt('plan');
  if (!licensee) throw new Error('Give --licensee "Name or organization".');
  if (!['pro', 'manage', 'team'].includes(tier)) throw new Error('--tier is pro, manage or team.');
  if (plan && !PLAN_MONTHS[plan]) throw new Error('--plan is monthly or yearly.');
  const expires = opt('expires') ?? addMonths(today, Number(opt('months', String(PLAN_MONTHS[plan ?? 'yearly']))));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || expires < today) throw new Error('--expires must be a date (YYYY-MM-DD) after today.');
  claims = { v: 1, kid, id: opt('id', randomUUID()), licensee, tier, issued: today, expires };
  if (plan) claims.plan = plan;
  if (opt('seats')) claims.seats = Number(opt('seats'));
  else if (tier === 'manage') claims.seats = 1;
  if (opt('features')) claims.features = opt('features').split(',').map((s) => s.trim()).filter(Boolean);
}

const body = `MARGINALIA-1.${Buffer.from(JSON.stringify(claims), 'utf8').toString(ENCODING)}`;
const key = `${body}.${sign(null, Buffer.from(body, 'utf8'), privateKey).toString(ENCODING)}`;
const { v, ...record } = claims;
appendFileSync(log, JSON.stringify(record) + '\n', { mode: 0o600 });
console.log(key);
console.error(`\n${tierName(claims.tier)}${claims.plan ? ` (${claims.plan})` : ''} license for ${claims.licensee}, until ${claims.expires}. Recorded in ${log}.`);
if (has('email')) console.log(`\n----- Email to send (to stdout) -----\n${await keyEmail(key, claims)}`);

function tierName(tier) { return tier === 'team' ? 'Team' : tier === 'manage' ? 'Manage' : 'Pro'; }

/** A ready-to-send key email. Download links come from the live update feed, so they match the latest release. */
async function keyEmail(key, claims) {
  const plan = tierName(claims.tier);
  const labels = { 'darwin-x64': 'Mac with an Intel chip', 'darwin-arm64': 'Mac with Apple silicon (M1 or later)', 'win32-x64': 'Windows 10 or 11 (64-bit)', 'linux-x64': 'Ubuntu or Debian (64-bit)' };
  let links = '';
  try {
    const feed = (await (await fetch(opt('feed', 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/latest.json'))).text()).trim().split('.');
    const payload = JSON.parse(Buffer.from(feed[1], ENCODING).toString('utf8'));
    links = Object.entries(labels).filter(([p]) => payload.downloads?.[p]).map(([p, label]) => `   ${label}: ${payload.downloads[p].url}`).join('\n');
  } catch { /* no published release yet */ }
  if (!links) links = '   [NO RELEASE PUBLISHED YET: add the download links before sending]';
  return `Subject: Your Marginalia ${plan} license key

Hello,

Thank you for buying Marginalia ${plan}. Here is your license key:

${key}

To set it up:

1. Download Marginalia ${plan} for your computer:
${links}

2. Run the installer you downloaded.
   - New to Obsidian: it installs Obsidian, creates a vault (your notes folder) and adds Marginalia.
   - Already use Obsidian: it keeps your Obsidian and your notes. On Windows and Linux it asks which vault to use. On a Mac, to use an existing vault, open Terminal and run the installer with --vault followed by your vault's folder.
   Your computer may warn that the installer is from an unidentified developer. Choose to open it anyway.

3. In Obsidian, open Settings → Marginalia → License and paste the key.

The key is checked on your computer and works offline. It is valid until ${claims.expires}${claims.plan ? ' and renews with your subscription' : ''}. When a new version is ready, Marginalia shows a notice with a download button.

Questions about payment or your license key: email billing@marginalia-plugin.com.
Need help using Marginalia? Email support@marginalia-plugin.com.
`;
}
