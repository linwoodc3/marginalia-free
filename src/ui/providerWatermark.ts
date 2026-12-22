import type { ProviderConfig } from '../types';
import { PROVIDER_CATALOG, catalogEntry, entryForHost, isLocalOrPrivateHost, localServer, makerForModel, providerHost } from './providerCatalog';

import { t } from '../i18n/t';
/** 'auto', 'marginalia', 'hidden', or any catalog id (providerCatalog.ts). */
export type WatermarkStyle = string;

/** The Watermark menu: automatic first, then Marginalia, then every mark in the catalog. */
export const WATERMARK_CHOICES: ReadonlyArray<{ id: WatermarkStyle; label: string; group: 'general' | 'maker' | 'service' | 'local' }> = [
  { id: 'auto', label: 'Match provider', group: 'general' },
  { id: 'marginalia', label: 'Marginalia', group: 'general' },
  { id: 'hidden', label: 'Hidden', group: 'general' },
  ...PROVIDER_CATALOG.map((entry) => ({ id: entry.id, label: entry.id === 'local' ? t('Local AI buddy') : entry.name, group: entry.kind })),
];

/**
 * The mark behind the chat: who made the model in use.
 * Order: the person's choice; Claude Code and Codex; the model's maker (Llama → Meta, Nemotron → NVIDIA,
 * even on a local server or a service); the official API address; a local server's own mark; a
 * service's mark; then Marginalia's.
 */
export function providerWatermark(provider?: ProviderConfig | null, model = '', style: WatermarkStyle = 'auto'): WatermarkStyle {
  if (style !== 'auto' && WATERMARK_CHOICES.some((choice) => choice.id === style)) return style;
  if (!provider) return 'marginalia';
  if (provider.runtime === 'codex' || provider.id === 'codex') return 'openai';
  if (provider.runtime === 'claude' || provider.id === 'claude') return 'anthropic';
  const maker = makerForModel(model);
  if (maker) return maker.id;
  const { host, port } = providerHost(provider);
  const byHost = entryForHost(host);
  if (byHost?.kind === 'maker') return byHost.id;
  if (isLocalOrPrivateHost(host)) return localServer(provider, port).id;
  if (byHost) return byHost.id;
  return 'marginalia';
}

export function watermarkName(style: WatermarkStyle): string | undefined {
  return catalogEntry(style)?.name;
}
