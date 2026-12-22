import type { App } from 'obsidian';
import { createHash } from 'crypto';
import { rm, writeFile } from 'fs/promises';
import { writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { habitsSummary, normalizeHabits, type HabitsState, type OfferContext } from './workHabits';

/**
 * Where "Learn from how I work" lives: this device only, never in the
 * vault. Settings live in the vault's data.json, which Obsidian Sync,
 * iCloud or a shared team vault would copy to other devices or people;
 * habits must not travel that way. Obsidian 1.8.7+ offers per-vault
 * localStorage; older versions get a vault-named localStorage key.
 */
const KEY = 'marginalia-work-habits';

type LocalStorageApp = App & { loadLocalStorage?: (key: string) => unknown; saveLocalStorage?: (key: string, data: unknown) => void };

function fallbackKey(app: App): string {
  return `${KEY}:${app.vault.getName()}`;
}

/** Usage counts (Settings → Usage counts) are device data too. */
export const USAGE_COUNTS_KEY = 'marginalia-usage-counts';

/** Reads a per-device value (Obsidian's per-vault localStorage, or a vault-named key on older versions). */
export function loadDeviceValue(app: App, key: string): unknown {
  const a = app as LocalStorageApp;
  try {
    if (typeof a.loadLocalStorage === 'function') return a.loadLocalStorage(key);
    const raw = window.localStorage.getItem(`${key}:${app.vault.getName()}`);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export function saveDeviceValue(app: App, key: string, value: unknown): void {
  const a = app as LocalStorageApp;
  try {
    if (typeof a.saveLocalStorage === 'function') a.saveLocalStorage(key, value);
    else window.localStorage.setItem(`${key}:${app.vault.getName()}`, JSON.stringify(value));
  } catch (err) {
    console.warn(`[Marginalia] could not save ${key}:`, err);
  }
}

export function loadHabits(app: App): HabitsState {
  const a = app as LocalStorageApp;
  try {
    if (typeof a.loadLocalStorage === 'function') return normalizeHabits(a.loadLocalStorage(KEY));
    const raw = window.localStorage.getItem(fallbackKey(app));
    return normalizeHabits(raw ? JSON.parse(raw) : undefined);
  } catch {
    return normalizeHabits(undefined);
  }
}

export function saveHabits(app: App, state: HabitsState): void {
  const a = app as LocalStorageApp;
  try {
    if (typeof a.saveLocalStorage === 'function') a.saveLocalStorage(KEY, state);
    else window.localStorage.setItem(fallbackKey(app), JSON.stringify(state));
  } catch (err) {
    console.warn('[Marginalia] could not save work habits:', err);
  }
  writeLearningState(app, state);
}

/** Per-vault file in the OS temp folder (never the vault) holding the summary the agent may read. */
export function workHabitsFilePath(vaultName: string): string {
  return path.join(os.tmpdir(), `marginalia-work-habits-${createHash('sha1').update(vaultName).digest('hex').slice(0, 10)}.json`);
}

/** The live tool server reads this on every save, so switching learning off takes effect without restarting a chat. */
export function writeLearningState(app: App, state: HabitsState): void {
  try {
    writeFileSync(`${workHabitsFilePath(app.vault.getName())}.enabled`, state.enabled ? '1' : '0', { mode: 0o600 });
  } catch (err) {
    console.warn('[Marginalia] could not update the learning switch:', err);
  }
}

/** Refreshes that file before each message; removes it when learning is off. */
export async function writeWorkHabitsSummary(state: HabitsState, ctx: OfferContext): Promise<void> {
  const file = process.env.MARGINALIA_WORK_HABITS_FILE;
  if (!file) return;
  try {
    if (!state.enabled) await rm(file, { force: true });
    else await writeFile(file, JSON.stringify(habitsSummary(state, ctx)), 'utf8');
  } catch (err) {
    console.warn('[Marginalia] could not write the work-habits summary:', err);
  }
}
