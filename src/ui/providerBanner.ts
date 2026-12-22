import type { ProviderConfig } from '../types';
import { PROVIDER_CATALOG, UNKNOWN_PROVIDER, catalogEntry, entryForHost, isLocalOrPrivateHost, localServer, makerForModel, providerHost, type ProviderEntry } from './providerCatalog';

import { t } from '../i18n/t';
/**
 * PROVIDER BANNERS: a muted spine down the chat pane's right edge naming where the model runs.
 * Entries come from providerCatalog.ts (one place for marks, wordmarks and banners).
 *   - A service (Azure OpenAI, Amazon Bedrock, OpenRouter…): its name, then the model.
 *   - A server on this computer or the organization's network: the server or provider name, then
 *     the model and the address it runs on (llama3.1:8b · localhost:11434).
 *   - A maker's own API: the maker and its model families.
 *   - Anything else: the provider's own name, then the model and address.
 */
export interface ProviderBanner {
  id: string;
  name: string;
  families?: string;
  light: string;
  dark: string;
  hosts?: string[];
  models?: RegExp;
}

/** Kept for code that lists banners; the catalog is the source. */
export const PROVIDER_BANNERS: ProviderBanner[] = [...PROVIDER_CATALOG, UNKNOWN_PROVIDER];

/** The model as people say it: no organization prefix or :latest (meta-llama/Llama-3.3-70B → Llama-3.3-70B). */
export function shortModelName(model: string): string {
  return model.split('/').pop()?.replace(/:latest$/, '') ?? model;
}

/** Banner text stays short enough to fit the pane height (44 characters): the model is shortened, the address kept whole. */
const join = (model: string | undefined, address?: string) => {
  const room = 44 - (address ? address.length + 3 : 0);
  const shown = model && model.length > room ? `${model.slice(0, Math.max(room - 1, 8))}…` : model;
  return [shown, address].filter(Boolean).join(' · ');
};

function fromEntry(entry: ProviderEntry | ProviderBanner, patch: Partial<ProviderBanner> = {}): ProviderBanner {
  return { id: entry.id, name: entry.name, families: entry.families, light: entry.light, dark: entry.dark, ...patch };
}

/** The banner for the provider actually in use; null only when no provider is set. */
export function providerBanner(provider?: ProviderConfig | null, model = ''): ProviderBanner | null {
  if (!provider) return null;
  if (provider.runtime === 'codex' || provider.id === 'codex') return fromEntry(catalogEntry('openai') as ProviderEntry);
  if (provider.runtime === 'claude' || provider.id === 'claude') return fromEntry(catalogEntry('anthropic') as ProviderEntry);
  const { host, hostPort, port } = providerHost(provider);
  // Entries added to PROVIDER_BANNERS at run time (hosts or a model pattern) are honored first.
  const extra = PROVIDER_BANNERS.slice(PROVIDER_CATALOG.length + 1).find((b) => (host && b.hosts?.some((h) => host === h || host.endsWith(`.${h}`))) || (model && b.models?.test(model)));
  if (extra && !isLocalOrPrivateHost(host)) return extra;
  if (isLocalOrPrivateHost(host)) {
    const server = localServer(provider, port);
    const own = provider.displayName?.trim();
    const name = server.id !== 'local' ? server.name : own && own !== provider.id ? own : t('Local');
    return fromEntry(server, { name, families: join(shortModelName(model), hostPort) });
  }
  const byHost = entryForHost(host);
  if (byHost?.kind === 'service') return fromEntry(byHost, { families: model ? join(shortModelName(model)) : undefined });
  if (byHost) return fromEntry(byHost);
  const maker = makerForModel(model);
  if (maker) return fromEntry(maker);
  const own = provider.displayName?.trim();
  return fromEntry(UNKNOWN_PROVIDER, { name: own && own !== provider.id ? own : host || t('Unknown'), families: join(shortModelName(model), hostPort) });
}

/** Updated in place so the color change animates; removed when no banner applies. */
export function renderProviderBanner(parent: HTMLElement, banner: ProviderBanner | null, model = ''): HTMLElement | null {
  let band = parent.querySelector<HTMLElement>(':scope > .marginalia-provider-banner');
  parent.classList.toggle('has-provider-banner', !!banner);
  if (!banner) {
    band?.remove();
    return null;
  }
  if (!band) {
    const doc = parent.ownerDocument;
    band = doc.createElement('div');
    band.className = 'marginalia-provider-banner';
    band.setAttribute('aria-hidden', 'true');
    const label = band.appendChild(doc.createElement('span'));
    label.className = 'marginalia-provider-banner-label';
    label.appendChild(doc.createElement('span')).className = 'marginalia-provider-banner-name';
    label.appendChild(doc.createElement('span')).className = 'marginalia-provider-banner-families';
    // First child, so the chat column paints over it.
    parent.prepend(band);
  }
  band.dataset.provider = banner.id;
  band.style.setProperty('--marginalia-banner-light', banner.light);
  band.style.setProperty('--marginalia-banner-dark', banner.dark);
  band.querySelector('.marginalia-provider-banner-name')!.textContent = banner.name;
  band.querySelector('.marginalia-provider-banner-families')!.textContent = banner.families ?? model;
  return band;
}
