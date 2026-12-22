import { Modal, Notice, Setting, type App } from 'obsidian';
import { HOUSE_STYLE_FIELDS, suggestedHouseStyleValues, validateHouseStyleValues, type HouseStyleProduct, type HouseStyleValues } from '../services/houseStyleForms';

import { t } from '../i18n/t';
/** A short metadata form for the six Halcyon and Crownline products. */
export class HouseStyleFormModal extends Modal {
  constructor(app: App, private template: { name: string; extension: string }, private product: HouseStyleProduct,
    private profile: { authorName?: string; authoringOrg?: string },
    private create: (values: HouseStyleValues) => Promise<void>) { super(app); }

  onOpen(): void {
    this.modalEl.addClass('marginalia-house-style-form');
    this.contentEl.empty();
    this.contentEl.createEl('h2', { text: `${this.product.org} · ${this.product.label}` });
    this.contentEl.createEl('p', { text: t("Fill the {0} form. You can edit the new file afterward; the template stays unchanged.", this.template.extension.toUpperCase()) });
    const values: HouseStyleValues = {};
    const controls = new Map<string, { setValue: (value: string) => unknown }>();
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    new Setting(this.contentEl)
      .setName(t('Fill known details'))
      .setDesc(t('Uses your saved name and organization from Settings → How I work, plus today’s date. If you have not set a document name, it suggests your Word reviewer name. Check every value before creating the file.'))
      .addButton(button => button.setButtonText(t('Auto-fill known details')).onClick(() => {
        const suggestions = suggestedHouseStyleValues(this.profile, date);
        for (const [key, value] of Object.entries(suggestions)) {
          if (values[key]?.trim()) continue;
          values[key] = value;
          controls.get(key)?.setValue(value);
        }
      }));
    for (const field of HOUSE_STYLE_FIELDS) {
      const setting = new Setting(this.contentEl).setName(`${field.label}${field.required ? ' *' : ''}`);
      if (field.id === 'Circulation') setting.setDesc(t('Choose who may receive this file.'));
      if (field.id === 'SourceThread') setting.setDesc(t('Name the email thread or file you used, if any.'));
      if ('choices' in field && field.choices) {
        setting.addDropdown(dropdown => {
          dropdown.addOption('', t('Choose an option'));
          field.choices.forEach(choice => dropdown.addOption(choice, choice));
          dropdown.onChange(value => { values[field.id] = value; });
          controls.set(field.id, dropdown);
        });
      } else {
        setting.addText(text => {
          if (field.kind === 'list') text.setPlaceholder(t('Separate names with semicolons'));
          if (field.kind === 'date') text.setPlaceholder(t('YYYY-MM-DD'));
          text.onChange(value => { values[field.id] = value; });
          controls.set(field.id, text);
        });
      }
    }
    let attributionConfirmed = false;
    new Setting(this.contentEl).setName(t('I confirmed the author and organizations')).setDesc(t('Names in source material are suggestions until you verify them.'))
      .addToggle(toggle => toggle.onChange(value => { attributionConfirmed = value; }));
    new Setting(this.contentEl).addButton(button => button.setButtonText(t("Create {0} file", this.template.extension.toUpperCase())).setCta().onClick(async () => {
      const missing = validateHouseStyleValues(values);
      if (missing.length) { new Notice(t("Fill these fields first: {0}.", missing.join(', ')), 8000); return; }
      if (!attributionConfirmed) { new Notice(t('Confirm the author and organizations before creating the file.'), 8000); return; }
      button.setDisabled(true);
      try { await this.create(values); this.close(); }
      catch (error) { button.setDisabled(false); new Notice(t("Could not create the file: {0}", (error as Error).message), 8000); }
    }));
  }

  onClose(): void { this.contentEl.empty(); }
}
