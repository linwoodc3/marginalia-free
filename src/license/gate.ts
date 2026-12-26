import { LICENSE_FEATURES_ENV, LICENSE_KEY_ENV, LICENSE_LAST_SEEN_ENV, MANAGER_FEATURES, NO_LICENSE, TEAM_ONLY_FEATURES, checkLicense, nextLastSeen, type LicenseStatus, type ProFeature } from './license';
import { LICENSE_PUBLIC_KEYS } from './publicKeys';

import { t } from '../i18n/t';
/**
 * The license in force for this Obsidian session. The owner's personal
 * edition has every feature; free and pro builds follow the pasted key.
 */

let current: LicenseStatus = NO_LICENSE;

/**
 * Written so the build settles it: in a Free or Pro build this becomes `false` and every
 * personal-only branch is dropped, so there is no edition word in main.js to edit.
 * Guard test: test/licenseBypass.test.mjs.
 */
export function isPersonalEdition(): boolean {
  return typeof __MARGINALIA_EDITION__ !== 'undefined' && __MARGINALIA_EDITION__ === 'personal';
}

/** The Free download has no Pro or Team code, so a key cannot turn anything on in it. */
export function isFreeEdition(): boolean {
  return typeof __MARGINALIA_EDITION__ !== 'undefined' && __MARGINALIA_EDITION__ === 'free';
}

/** Checks the saved key, remembers it for this session and tells the tool servers. Returns the date to save as last seen. */
export function applyLicense(key: string | undefined, lastSeen: string | undefined, now = Date.now()): { status: LicenseStatus; lastSeen: string } {
  current = checkLicense(key, { publicKeys: LICENSE_PUBLIC_KEYS, lastSeen, now });
  if (isFreeEdition() && current.features.size) current = { ...current, features: new Set(), message: t('Your key is good. This is the Free download, which does not include Pro or Team. Install the Pro files that came with your key.') };
  process.env[LICENSE_FEATURES_ENV] = isPersonalEdition() ? '*' : [...current.features].join(',');
  // Free and Pro tool servers verify this signed key themselves (featureFromSignedKey).
  process.env[LICENSE_KEY_ENV] = (key ?? '').trim();
  process.env[LICENSE_LAST_SEEN_ENV] = lastSeen ?? '';
  return { status: current, lastSeen: nextLastSeen(lastSeen, now) };
}

export function licenseStatus(): LicenseStatus {
  return current;
}

/** Use this before every paid feature. */
export function hasProFeature(feature: ProFeature): boolean {
  return isPersonalEdition() || current.features.has(feature);
}

/** The words to show where a paid feature would be. */
export function proFeatureHint(feature: ProFeature): string {
  const team = (TEAM_ONLY_FEATURES as readonly string[]).includes(feature);
  const manager = (MANAGER_FEATURES as readonly string[]).includes(feature);
  if (isFreeEdition()) return team
    ? t('This is the Free download. Install the Team files and add a Team key to use this feature.')
    : manager ? t('This is the Free download. Install the Manage or Team files and add a Manage or Team key to use this feature.')
    : t('This is the Free download. Install the Pro files and add a Pro key to use this feature.');
  return team ? t('This is part of Marginalia Team. Paste a Team license key in Settings → License to turn it on.')
    : manager ? t('This is part of Marginalia Manage and Team. Paste a Manage or Team license key in Settings → License to turn it on.')
    : t('This is part of Marginalia Pro. Paste a Pro license key in Settings → License to turn it on.');
}
