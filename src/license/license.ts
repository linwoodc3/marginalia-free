import { createPublicKey, verify } from 'crypto';

import { t, tn } from '../i18n/t';
/**
 * Marginalia licenses: signed by hand (scripts/license/sign-license.mjs) with an
 * Ed25519 key that never leaves the owner's computer, and checked here offline
 * with the public key built into the plugin. Nothing phones home, so a license
 * works on air-gapped networks, and the only limit on a key is its own end date.
 *
 * A key is one line: MARGINALIA-1.<claims>.<signature>, both parts b64url,
 * the signature covering "MARGINALIA-1.<claims>".
 */

export const LICENSE_PREFIX = 'MARGINALIA-1';
/** Days a key keeps working after its end date, with a reminder: a week for monthly keys, two for the rest. */
export const GRACE_DAYS = 14;
export const MONTHLY_GRACE_DAYS = 7;
/** Settings starts reminding this many days before the end date. */
export const REMIND_DAYS = 7;

/** Pro: every Pro tool. Manage: Pro plus the manager tools, for one person who manages a team. Team: Manage plus shared folders, for a group. */
export type LicenseTier = 'pro' | 'manage' | 'team';

export const PRO_FEATURES = [
  'doc_review_multi', // more than one reviewer, merging, review workbench, ledgers, response letters
  'research_deep', // Investigate past one round, agentic research past round one (Free pauses after starting round two), evidence explorer
  'design_profiles', // every design profile and house-style templates
  'movies',
  'python_full', // the bundled Python analysis runtime
  'connector_actions', // connectors that write to your account: draft mail in Outlook, hold calendar time. Reading through a connector is Free (decided 2026-12-25)
  'scheduled_jobs', // more than FREE_SCHEDULED_JOBS enabled jobs; the first few are Free (decided 2026-12-25)
  'admin_policy', // the organization policy's required Word template and writing guide; its restrictions apply in every edition (2026-12-22)
] as const;
/** Enabled scheduled jobs a Free install may keep; Pro lifts the limit. */
export const FREE_SCHEDULED_JOBS = 3;
// Free in every edition (decided 2026-12-25): connectors that read (mail, calendar, files, chat, and MCP servers you add), and image generation with your own key.
// Free in every edition (decided 2026-12-05): documents in a different language from replies,
// bilingual documents, terminology control, translation review and shared terminology.

/** In Manage and Team. */
export const MANAGER_FEATURES = [
  'year_notes',
  'manager_tools',
  'team_journal',
] as const;

/** In Team only: what a group shares. */
export const TEAM_ONLY_FEATURES = [
  'shared_folders',
] as const;

export type ProFeature = (typeof PRO_FEATURES)[number] | (typeof MANAGER_FEATURES)[number] | (typeof TEAM_ONLY_FEATURES)[number];

export const TIER_FEATURES: Record<LicenseTier, readonly ProFeature[]> = {
  pro: PRO_FEATURES,
  manage: [...PRO_FEATURES, ...MANAGER_FEATURES],
  team: [...PRO_FEATURES, ...MANAGER_FEATURES, ...TEAM_ONLY_FEATURES],
};

export interface LicenseClaims {
  v: 1;
  /** Signing key id, so keys can be rotated. */
  kid: string;
  /** License id, for your records. */
  id: string;
  /** Who it is for, as shown in Settings (a name or organization, not an email). */
  licensee: string;
  tier: LicenseTier;
  /** YYYY-MM-DD. */
  issued: string;
  /** YYYY-MM-DD, the last day it works (before grace). */
  expires: string;
  /** How it is sold; a monthly key gets a shorter grace period. */
  plan?: 'monthly' | 'yearly';
  seats?: number;
  /** When present, only these features (a subset of the tier's). */
  features?: ProFeature[];
}

export type LicenseState = 'none' | 'valid' | 'grace' | 'expired' | 'invalid';

export interface LicenseStatus {
  state: LicenseState;
  features: ReadonlySet<ProFeature>;
  claims?: LicenseClaims;
  /** Days until the end date (negative after it). */
  daysLeft?: number;
  /** One plain sentence for Settings. */
  message: string;
}

export const NO_LICENSE: LicenseStatus = { state: 'none', features: new Set(), message: 'No license. Free features are on.' };

const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ENCODING = 'base64url' as BufferEncoding;

function invalid(message: string): LicenseStatus {
  return { state: 'invalid', features: new Set(), message };
}

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
}

function today(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export interface CheckOptions {
  /** Current time; defaults to Date.now(). */
  now?: number;
  /** Public keys by kid, as Ed25519 JWK "x" values. */
  publicKeys: Record<string, string>;
  /** The latest date this computer has seen (YYYY-MM-DD), so turning the clock back does not extend a key. */
  lastSeen?: string;
}

/** Checks a pasted key offline. Never throws. */
/** The plan's name as people see it: Team, Manage or Pro. */
export function planName(tier: LicenseTier | undefined): string {
  return tier === 'team' ? t('Team') : tier === 'manage' ? t('Manage') : t('Pro');
}

export function checkLicense(text: string | undefined, options: CheckOptions): LicenseStatus {
  const key = (text ?? '').replace(/\s+/g, '');
  if (!key) return NO_LICENSE;
  const parts = key.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) return invalid(t('This is not a Marginalia license key. Copy the whole key, starting with MARGINALIA-1.'));
  let claims: LicenseClaims;
  try {
    claims = JSON.parse(Buffer.from(parts[1], ENCODING).toString('utf8')) as LicenseClaims;
  } catch {
    return invalid(t('This license key is damaged. Copy it again, or ask for a new one.'));
  }
  const x = typeof claims?.kid === 'string' ? options.publicKeys[claims.kid] : undefined;
  if (!x) return invalid(t('This license key was signed with a key this version of Marginalia does not know. Update Marginalia, or ask for a new key.'));
  let signed = false;
  try {
    const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
    signed = verify(null, Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'), publicKey, Buffer.from(parts[2], ENCODING));
  } catch {
    signed = false;
  }
  if (!signed) return invalid(t('This license key does not check out. Copy it again exactly, or ask for a new one.'));
  if (claims.v !== 1 || !TIER_FEATURES[claims.tier] || !DATE.test(claims.issued) || !DATE.test(claims.expires) || typeof claims.licensee !== 'string') {
    return invalid(t('This license key has details this version of Marginalia cannot read. Update Marginalia.'));
  }
  const tierFeatures = TIER_FEATURES[claims.tier];
  const features = new Set<ProFeature>(Array.isArray(claims.features) ? claims.features.filter((f) => tierFeatures.includes(f)) : tierFeatures);
  // Use whichever is later: the clock, or the latest date this computer has seen.
  const clockDay = dayNumber(today(options.now ?? Date.now()));
  const seenDay = options.lastSeen && DATE.test(options.lastSeen) ? dayNumber(options.lastSeen) : clockDay;
  const day = Math.max(clockDay, seenDay);
  const daysLeft = dayNumber(claims.expires) - day;
  const who = claims.licensee.trim() || 'you';
  const name = planName(claims.tier);
  if (day < dayNumber(claims.issued) - 1) return invalid(t('This license key starts on a later date. Check your computer’s date.'));
  const grace = claims.plan === 'monthly' ? MONTHLY_GRACE_DAYS : GRACE_DAYS;
  if (daysLeft >= 0) {
    const soon = daysLeft <= REMIND_DAYS ? tn(daysLeft, " It ends in {0} day; paste your renewal key when you get it.", " It ends in {0} days; paste your renewal key when you get it.", daysLeft, '') : '';
    return { state: 'valid', features, claims, daysLeft, message: t("Marginalia {0} for {1}, until {2}.{3}", name, who, claims.expires, soon) };
  }
  if (daysLeft >= -grace) {
    const left = grace + daysLeft;
    return { state: 'grace', features, claims, daysLeft, message: tn(left, "Your Marginalia {0} license ended on {1}. {2} features keep working for {3} more day; ask for a renewal key.", "Your Marginalia {0} license ended on {1}. {2} features keep working for {3} more days; ask for a renewal key.", name, claims.expires, name, left, '') };
  }
  return { state: 'expired', features: new Set(), claims, daysLeft, message: t("Your Marginalia {0} license ended on {1}. Free features are on, and nothing you made is lost. Paste a renewal key to turn {2} back on.", name, claims.expires, name) };
}

/** The date to remember as "latest seen" after a check. */
export function nextLastSeen(previous: string | undefined, now = Date.now()): string {
  const current = today(now);
  return previous && DATE.test(previous) && previous > current ? previous : current;
}

/** Environment variable that carries the licensed features to Marginalia's tool servers. */
export const LICENSE_FEATURES_ENV = 'MARGINALIA_LICENSE_FEATURES';

/** The signed key itself, handed to tool servers so they can check it rather than trust a feature list. */
export const LICENSE_KEY_ENV = 'MARGINALIA_LICENSE_KEY';
export const LICENSE_LAST_SEEN_ENV = 'MARGINALIA_LICENSE_LAST_SEEN';

/**
 * In a Free or Pro tool server: verify the signed key here. A feature list (LICENSE_FEATURES_ENV)
 * that someone edits, or a patched main.js that sets it to "*", unlocks nothing; no key means no feature.
 */
export function featureFromSignedKey(feature: ProFeature, publicKeys: Record<string, string>, env: NodeJS.ProcessEnv = process.env, now = Date.now()): boolean {
  return checkLicense(env[LICENSE_KEY_ENV], { publicKeys, lastSeen: env[LICENSE_LAST_SEEN_ENV], now }).features.has(feature);
}

/** In a tool server: is this feature licensed? Not launched by Marginalia (tests, development) means yes. */
export function featureFromEnv(feature: ProFeature, env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env[LICENSE_FEATURES_ENV];
  if (value === undefined) return true;
  if (value === '*') return true;
  return value.split(',').includes(feature);
}
