import { Setting } from 'obsidian';
import { EDITORIAL_PROFILES, validateCustomDesign, type CustomDesign, type EditorialChoice } from '../services/editorialDesign';
import { designPreview } from '../services/designPreview';
import { designProfileCopy, designUiCopy } from '../services/designUiCopy';
import type { Language } from '../services/language';

import { t as i18nT } from '../i18n/t';
export interface DesignChoice { profile: EditorialChoice; overrides?: CustomDesign }

const SVG = 'http://www.w3.org/2000/svg';

/** Draws one preview tile's picture: the same sample content in that design. */
export function renderDesignPreview(host: HTMLElement, choice: EditorialChoice, custom?: CustomDesign, locale: Language = 'en'): void {
  host.empty();
  const preview = designPreview(choice, custom, locale);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 240 150');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${designProfileCopy(locale, choice).label}: ${designUiCopy(locale, 'preview')}`);
  const bg = document.createElementNS(SVG, 'rect');
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: 240, height: 150, fill: preview.background })) bg.setAttribute(k, String(v));
  svg.appendChild(bg);
  for (const shape of preview.shapes) {
    const el = document.createElementNS(SVG, shape.tag);
    for (const [k, v] of Object.entries(shape.attrs)) el.setAttribute(k, String(v));
    if (shape.text) el.textContent = shape.text;
    svg.appendChild(el);
  }
  if (choice === 'choose-for-me') {
    const note = document.createElementNS(SVG, 'text');
    for (const [k, v] of Object.entries({ x: 226, y: 17, 'text-anchor': 'end', 'font-size': 9, 'font-family': i18nT('Helvetica, Arial, sans-serif'), fill: '#595959' })) note.setAttribute(k, String(v));
    note.textContent = designUiCopy(locale, 'picked');
    svg.appendChild(note);
  }
  host.appendChild(svg);
}

/**
 * The "Design" choice shared by the create and movie dialogs: five tiles
 * (Economist-inspired, Reuters-inspired, NYT-inspired, Custom, Choose for
 * me), each previewing the same sample content, with colour and font
 * controls under Custom. Remembered for next time.
 */
/** Profiles a free edition without a Pro license may pick (design_profiles is a Pro feature). */
export const FREE_DESIGN_PROFILES: readonly EditorialChoice[] = [EDITORIAL_PROFILES[0]];

export function addStyleSetting(container: HTMLElement, initial: DesignChoice, onChange: (choice: DesignChoice) => void, locale: Language = 'en', allProfiles = true, lockedHint = ''): void {
  let current: DesignChoice = { profile: initial.profile === 'clean' ? 'custom' : initial.profile, overrides: initial.profile === 'clean' ? { base: 'clean', ...(initial.overrides ?? {}) } : initial.overrides };
  const setting = new Setting(container).setName(designUiCopy(locale, 'design')).setDesc(designUiCopy(locale, 'description'));
  setting.settingEl.addClass('marginalia-design-setting');
  const wrap = container.createDiv({ cls: 'marginalia-design-picker' });
  const group = wrap.createDiv({ cls: 'marginalia-design-tiles', attr: { role: 'radiogroup', 'aria-label': designUiCopy(locale, 'design') } });
  const help = wrap.createEl('p', { cls: 'setting-item-description', text: i18nT(designProfileCopy(locale, current.profile).help) });
  help.setAttr('aria-live', 'polite');
  const customPanel = wrap.createDiv({ cls: 'marginalia-design-custom' });
  const tiles = new Map<EditorialChoice, { tile: HTMLElement; art: HTMLElement }>();

  const locked = (profile: EditorialChoice) => !allProfiles && !FREE_DESIGN_PROFILES.includes(profile);
  const select = (profile: EditorialChoice, focus = false) => {
    if (locked(profile)) { help.setText(lockedHint || designProfileCopy(locale, profile).help); return; }
    current = { profile, ...(profile === 'custom' ? { overrides: current.overrides ?? {} } : {}) };
    for (const [p, { tile }] of tiles) {
      const on = p === profile;
      tile.setAttr('aria-checked', on ? 'true' : 'false');
      tile.tabIndex = on ? 0 : -1;
      tile.toggleClass('is-selected', on);
      if (on && focus) tile.focus();
    }
    help.setText(i18nT(designProfileCopy(locale, profile).help));
    customPanel.toggle(profile === 'custom');
    onChange(current);
  };

  for (const profile of EDITORIAL_PROFILES) {
    const tile = group.createDiv({ cls: 'marginalia-design-tile', attr: { role: 'radio', 'aria-checked': 'false', 'data-profile': profile } });
    const art = tile.createDiv({ cls: 'marginalia-design-art' });
    renderDesignPreview(art, profile, profile === 'custom' ? current.overrides : undefined, locale);
    tile.createDiv({ cls: 'marginalia-design-name', text: i18nT(designProfileCopy(locale, profile).label) });
    if (locked(profile)) { tile.addClass('is-locked'); tile.setAttr('aria-disabled', 'true'); tile.setAttr('title', i18nT(lockedHint)); }
    tile.addEventListener('click', () => select(profile));
    tile.addEventListener('keydown', (e) => {
      const i = EDITORIAL_PROFILES.indexOf(profile);
      const move = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (move) { e.preventDefault(); select(EDITORIAL_PROFILES[(i + move + EDITORIAL_PROFILES.length) % EDITORIAL_PROFILES.length], true); }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); select(profile); }
    });
    tiles.set(profile, { tile, art });
  }

  // Custom: exact colours and a font; a bad value is shown, never silently replaced.
  const fields: [keyof CustomDesign, string][] = [['accent', designUiCopy(locale, 'accent')], ['background', designUiCopy(locale, 'background')], ['ink', designUiCopy(locale, 'ink')]];
  const error = customPanel.createDiv({ cls: 'marginalia-design-error', attr: { role: 'alert' } });
  const refresh = () => {
    try {
      const overrides = validateCustomDesign(current.overrides);
      error.setText('');
      renderDesignPreview(tiles.get('custom')!.art, 'custom', overrides, locale);
      onChange({ profile: 'custom', overrides });
    } catch (err) { error.setText(i18nT((err as Error).message.replace(/^overrides\./, ''))); }
  };
  for (const [key, label] of fields) {
    new Setting(customPanel).setName(i18nT(label)).addText((t) => {
      t.inputEl.setAttribute('aria-label', designUiCopy(locale, 'customColor', label));
      t.setPlaceholder('#1F4E79').setValue(String(current.overrides?.[key] ?? '')).onChange((value) => {
        const next = { ...(current.overrides ?? {}) } as Record<string, unknown>;
        if (value.trim()) next[key] = value.trim(); else delete next[key];
        current = { profile: 'custom', overrides: next };
        refresh();
      });
    });
  }
  new Setting(customPanel).setName(designUiCopy(locale, 'font')).addDropdown((d) => {
    d.selectEl.setAttribute('aria-label', designUiCopy(locale, 'font'));
    d.addOptions({ '': designUiCopy(locale, 'baseFont'), sans: designUiCopy(locale, 'sans'), serif: designUiCopy(locale, 'serif'), mono: designUiCopy(locale, 'mono') }).setValue(current.overrides?.font ?? '').onChange((value) => {
      const next = { ...(current.overrides ?? {}) };
      if (value) next.font = value as CustomDesign['font']; else delete next.font;
      current = { profile: 'custom', overrides: next };
      refresh();
    });
  });
  select(current.profile);
}
