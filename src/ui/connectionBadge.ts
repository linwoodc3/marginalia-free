import { App, TFile, TFolder, setIcon } from 'obsidian';
import { brandChipSvg, brandFor, connectionTileSvg, tileKindFor, userLogoFor } from './connectionTiles';

/** Where people put logos the bundled set lacks, such as outlook.svg. */
export const LOGO_FOLDER = 'Marginalia/Logos';

/** SVG files in Marginalia/Logos, read once per panel. */
export function vaultLogoFiles(app: App): TFile[] {
  const folder = app.vault.getAbstractFileByPath(LOGO_FOLDER);
  if (!(folder instanceof TFolder)) return [];
  return folder.children.filter((file): file is TFile => file instanceof TFile && file.extension.toLowerCase() === 'svg');
}

/** Appends trusted SVG text that this code built (never user files: those load as images). */
function appendSvg(parent: HTMLElement, svg: string): void {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  parent.appendChild(parent.ownerDocument.importNode(doc.documentElement, true));
}

/**
 * The picture for a connection: the person's own logo from Marginalia/Logos,
 * else a bundled brand mark, else a default tile for the kind of service.
 * A user SVG is shown as an image, so any script inside it never runs.
 */
export function renderConnectionBadge(parent: HTMLElement, app: App, logos: TFile[], name: string, config: Record<string, unknown> = {}, kindName = name): HTMLElement {
  const badge = parent.createSpan({ cls: 'marginalia-badge', attr: { 'aria-hidden': 'true' } });
  const url = typeof config.url === 'string' ? config.url : '';
  const own = userLogoFor(logos.map((file) => file.name), name, url);
  const file = own ? logos.find((candidate) => candidate.name === own) : undefined;
  if (file) {
    badge.createEl('img', { attr: { src: app.vault.getResourcePath(file), alt: '' } });
    return badge;
  }
  const brand = brandFor(name, url);
  appendSvg(badge, brand ? brandChipSvg(brand) : connectionTileSvg(name, tileKindFor(kindName, url)));
  return badge;
}

/** A plugin or skill icon in the same grey square the mockup uses. */
export function renderPlainBadge(parent: HTMLElement, icon: string): HTMLElement {
  const badge = parent.createSpan({ cls: 'marginalia-badge marginalia-plain-badge', attr: { 'aria-hidden': 'true' } });
  setIcon(badge, icon);
  return badge;
}
