import { Notice, Setting, type App } from 'obsidian';
import os from 'os';
import { loadDeviceValue, saveDeviceValue } from '../services/habitsStore';
import { LINK_MAPPINGS_KEY, readLinkMappings, validateLinkMappings } from '../services/linkTarget';

import { t } from '../i18n/t';
export function renderLinkSettings(container: HTMLElement, app: App): void {
  container.createEl('p', { text: t('Connect a drive letter, network folder, or named location to its folder on this computer. For example, map Z:\\ to /Volumes/team, or location://team/ to a local team folder. These mappings stay on this device.'), cls: 'setting-item-description' });
  let draft = readLinkMappings(loadDeviceValue(app, LINK_MAPPINGS_KEY)).map(m => ({ ...m }));
  const rows = container.createDiv({ cls: 'marginalia-link-mappings' });
  const render = () => {
    rows.empty();
    draft.forEach((mapping, index) => {
      const row = new Setting(rows).setName(t("Folder mapping {0}", index + 1));
      row.addText(input => {
        input.setPlaceholder(t('Original folder or location://team/')).setValue(mapping.source).onChange(value => { mapping.source = value; });
        input.inputEl.setAttribute('aria-label', t("Original folder {0}", index + 1));
      });
      row.addText(input => {
        input.setPlaceholder(t('Folder on this computer')).setValue(mapping.destination).onChange(value => { mapping.destination = value; });
        input.inputEl.setAttribute('aria-label', t("Local folder {0}", index + 1));
      });
      row.addButton(button => button.setButtonText(t('Remove')).onClick(() => { draft.splice(index, 1); render(); }));
    });
  };
  render();
  new Setting(container).setName(t('Folder mappings'))
    .addButton(button => button.setButtonText(t('Add mapping')).onClick(() => { draft.push({ source: '', destination: '' }); render(); }))
    .addButton(button => button.setButtonText(t('Save mappings')).setCta().onClick(() => {
      const error = validateLinkMappings(draft, { platform: process.platform, home: os.homedir(), base: os.homedir() });
      if (error) { new Notice(t(error)); return; }
      saveDeviceValue(app, LINK_MAPPINGS_KEY, draft);
      const saved = readLinkMappings(loadDeviceValue(app, LINK_MAPPINGS_KEY));
      new Notice(JSON.stringify(saved) === JSON.stringify(draft) ? t('Folder mappings saved on this device.') : t('Could not save folder mappings. Your changes are still shown here.'));
    }));
}
