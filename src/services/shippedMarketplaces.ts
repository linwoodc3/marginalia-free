import { readFileSync } from 'fs';
import path from 'path';

import { t } from '../i18n/t';
/**
 * Marketplaces Marginalia comes connected to. An organization lists them in
 * `plugins/marketplaces.json` inside the plugin folder before distributing:
 *
 *   { "marketplaces": [ { "source": "owner/repo", "install": ["plugin@marketplace"] } ] }
 *
 * Each source is added once, through the same managed-plugin commands a person
 * would type, with automatic updates on. A marketplace the person later
 * removes is not added back. Plugins shipped as folders under `plugins/` load
 * directly and need no marketplace.
 */
export interface ShippedMarketplace {
  source: string;
  install: string[];
}

export function readShippedMarketplaces(pluginDir: string): ShippedMarketplace[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(pluginDir, 'plugins', 'marketplaces.json'), 'utf8'));
  } catch {
    return [];
  }
  const list = (raw as { marketplaces?: unknown })?.marketplaces;
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    const source = (entry as { source?: unknown })?.source;
    if (typeof source !== 'string' || !source.trim()) return [];
    const install = (entry as { install?: unknown }).install;
    return [{ source: source.trim(), install: Array.isArray(install) ? install.filter((id): id is string => typeof id === 'string' && /^[^@\s]+@[^@\s]+$/.test(id)) : [] }];
  });
}

/** Adds each not-yet-applied marketplace and its listed plugins. Returns the sources now applied and what happened. */
export async function applyShippedMarketplaces(
  entries: ShippedMarketplace[],
  alreadyApplied: string[],
  run: (command: string) => Promise<{ message: string }>,
): Promise<{ applied: string[]; messages: string[] }> {
  const applied = [...alreadyApplied];
  const messages: string[] = [];
  for (const entry of entries) {
    if (applied.includes(entry.source)) continue;
    try {
      await run(`/plugin marketplace add "${entry.source}"`);
    } catch (err) {
      // Added earlier by hand: still counts as applied.
      if (!/already added/i.test((err as Error).message)) {
        messages.push(t("Could not connect to {0}: {1}", entry.source, (err as Error).message));
        continue;
      }
    }
    applied.push(entry.source);
    messages.push(t("Connected to {0}.", entry.source));
    for (const id of entry.install) {
      try {
        await run(`/plugin install ${id}`);
        messages.push(t("Installed {0}.", id));
      } catch (err) {
        messages.push(t("Could not install {0}: {1}", id, (err as Error).message));
      }
    }
  }
  return { applied, messages };
}
