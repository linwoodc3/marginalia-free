import { Notice, requestUrl } from 'obsidian';
import { LICENSE_PUBLIC_KEYS } from '../license/publicKeys';
import { UPDATE_FEED_URL, downloadForPlatform, isNewerVersion, verifyUpdateFeed } from '../license/updateFeed';
import { isFreeEdition, isPersonalEdition } from '../license/gate';
import type { MarginaliaSettings } from '../types';
import { t } from '../i18n/t';

/**
 * Update notice for Pro and Team (license/updateFeed.ts). Free updates through Obsidian's Community
 * plugins and the personal build is the developer's own, so neither checks. Looks at most once a day,
 * and tells the person once per new version; "Check for Marginalia updates" always looks.
 */
const DAY = 86_400_000;
const FEED_BASE = 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/';

export interface PaidUpdateContext {
  settings: MarginaliaSettings;
  save: () => Promise<void>;
  installedVersion: string;
  manual?: boolean;
  now?: number;
}

export function checksPaidUpdates(): boolean {
  return !isFreeEdition() && !isPersonalEdition();
}

/** The feed to read: the live one, or a test feed in the same bucket (settings.updateFeedUrl, for release testing). */
export function updateFeedUrl(settings: MarginaliaSettings): string {
  const test = settings.updateFeedUrl?.trim();
  return test && test.startsWith(FEED_BASE) ? test : UPDATE_FEED_URL;
}

export async function checkPaidUpdate(ctx: PaidUpdateContext): Promise<void> {
  const { settings, manual = false, now = Date.now() } = ctx;
  if (!checksPaidUpdates()) {
    if (manual) new Notice(isFreeEdition() ? t('Marginalia Free updates through Obsidian: Settings → Community plugins → Check for updates.') : t('This build does not check for updates.'), 10000);
    return;
  }
  const last = Date.parse(settings.paidUpdateCheckedAt ?? '');
  if (!manual && Number.isFinite(last) && now - last < DAY) return;
  let text = '';
  try {
    const response = await requestUrl({ url: updateFeedUrl(settings), throw: false });
    if (response.status !== 200) throw new Error(String(response.status));
    text = response.text;
  } catch {
    if (manual) new Notice(t('Could not check for updates. Check your internet connection and try again.'), 10000);
    return;
  }
  const feed = verifyUpdateFeed(text, LICENSE_PUBLIC_KEYS);
  if (!feed) {
    if (manual) new Notice(t('The update information could not be verified, so it was ignored. Email support if this keeps happening.'), 10000);
    return;
  }
  settings.paidUpdateCheckedAt = new Date(now).toISOString();
  const newer = isNewerVersion(feed.version, ctx.installedVersion);
  if (!newer) {
    await ctx.save();
    if (manual) new Notice(t('You have the latest version of Marginalia ({0}).', ctx.installedVersion), 8000);
    return;
  }
  if (!manual && settings.paidUpdateNotified === feed.version) { await ctx.save(); return; }
  settings.paidUpdateNotified = feed.version;
  await ctx.save();
  showUpdateNotice(feed.version, ctx.installedVersion, feed.notes, downloadForPlatform(feed)?.url);
}

function showUpdateNotice(version: string, installed: string, notes: string | undefined, url: string | undefined): void {
  const body = createFragment((f) => {
    f.createEl('strong', { text: t('Marginalia {0} is available', version) });
    f.createEl('div', { text: t('You have {0}.', installed) });
    if (notes) f.createEl('div', { text: t(notes) });
    if (url) {
      f.createEl('div', { text: t('Download it, then run the installer again, or ask Marginalia: "update my Marginalia" and give it the downloaded file. Your settings and conversations are kept.') });
      const button = f.createEl('button', { text: t('Download'), cls: 'mod-cta' });
      button.addEventListener('click', () => { window.open(url); });
    } else {
      f.createEl('div', { text: t('There is no download for this computer yet. Email support for a copy.') });
    }
  });
  new Notice(body, 0);
}
