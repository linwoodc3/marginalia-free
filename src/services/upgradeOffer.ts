import { MANAGER_FEATURES, TEAM_ONLY_FEATURES, type LicenseTier, type ProFeature } from '../license/license';

/**
 * What Marginalia remembers, on this computer only, to offer the right plan at the right time:
 * how many times each paid feature was needed, and when an offer was last shown. It holds no
 * file names, no text and no conversation content, and it is never sent anywhere.
 */
export interface UpgradePromptState {
  /** Times each paid feature was needed while the plan did not include it. */
  blocked: Partial<Record<ProFeature, number>>;
  /** Number of full offers shown (the first one is the pop-up). */
  shown: number;
  /** ISO time of the last offer of any kind. */
  lastShownAt?: string;
  /** The person asked not to see the pop-up again; short hints still appear. */
  muted?: boolean;
}

export const EMPTY_UPGRADE_STATE: UpgradePromptState = { blocked: {}, shown: 0 };

/** Days between gentle reminders after the first pop-up. */
export const REMINDER_DAYS = 7;
/** Paid features tried before a reminder says one plan covers them all. */
export const REMINDER_MIN_TRIED = 3;

export function tierFor(feature: ProFeature): LicenseTier {
  if ((TEAM_ONLY_FEATURES as readonly string[]).includes(feature)) return 'team';
  if ((MANAGER_FEATURES as readonly string[]).includes(feature)) return 'manage';
  return 'pro';
}

const ORDER: LicenseTier[] = ['pro', 'manage', 'team'];

/** The lowest plan that covers every paid feature this person has needed. */
export function recommendedTier(state: UpgradePromptState): LicenseTier {
  let best = 0;
  for (const [feature, count] of Object.entries(state.blocked)) {
    if (!count) continue;
    best = Math.max(best, ORDER.indexOf(tierFor(feature as ProFeature)));
  }
  return ORDER[best];
}

export function featuresTried(state: UpgradePromptState): number {
  return Object.values(state.blocked).filter((n) => !!n).length;
}

export function recordBlocked(state: UpgradePromptState | undefined, feature: ProFeature): UpgradePromptState {
  const base = state ?? EMPTY_UPGRADE_STATE;
  return { ...base, blocked: { ...base.blocked, [feature]: (base.blocked[feature] ?? 0) + 1 } };
}

export type OfferKind = 'popup' | 'reminder' | 'hint';

/** The first time a paid feature is needed: a pop-up. After that: a short reminder at most once a week, otherwise just the plain hint. */
export function offerKind(state: UpgradePromptState, now = Date.now()): OfferKind {
  if (state.muted) return 'hint';
  if (state.shown === 0) return 'popup';
  const last = state.lastShownAt ? Date.parse(state.lastShownAt) : NaN;
  const due = !Number.isFinite(last) || now - last >= REMINDER_DAYS * 86_400_000;
  return due && featuresTried(state) >= REMINDER_MIN_TRIED ? 'reminder' : 'hint';
}

export function markShown(state: UpgradePromptState, now = Date.now()): UpgradePromptState {
  return { ...state, shown: state.shown + 1, lastShownAt: new Date(now).toISOString() };
}
