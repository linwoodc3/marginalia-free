import { hasProFeature, proFeatureHint } from '../license/gate';
import { App, Modal, Notice, Setting, getLanguage } from 'obsidian';
import { WORK_FORMATS, workProductPrompt, workProductRequestLine, skillDraftPrompt, type DashboardOrientation, type WorkFormat, type WorkTask } from '../services/workProducts';
import { workFormatUiCopy } from '../services/workFormatUiCopy';
import { renderWorkStarterArt, type WorkStarterArt } from './workStarterArt';
import { addStyleSetting } from './styleSetting';
import type { DesignChoice } from './styleSetting';
import { designUiCopy } from '../services/designUiCopy';
import { DEFAULT_LANGUAGE_SETTINGS, interfaceLanguage, type LanguageSettings } from '../services/language';
import { journeyCopy, type JourneyKey } from '../services/journeyCopy';
import { coreText } from '../services/uiCore';
import { templateStartCopy } from '../services/templateStartCopy';

import { t as i18nT } from '../i18n/t';
/** Formats that "Start blank" can open as an empty file. */
export const BLANK_FORMATS = ['docx', 'xlsx', 'pptx', 'md'] as const;
export type BlankFormat = typeof BLANK_FORMATS[number];
const isBlankFormat = (format: WorkFormat): format is BlankFormat => (BLANK_FORMATS as readonly string[]).includes(format);

/** Prepares a request; sending remains the user's decision in the composer. */
export class WorkProductModal extends Modal {
  constructor(app: App, private task: WorkTask | 'skill', private preferredFormat: WorkFormat,
    private onUse: (request: { shown: string; instructions: string }, format?: WorkFormat, style?: DesignChoice) => Promise<void>,
    private preferredStyle: DesignChoice = { profile: 'choose-for-me' },
    /** Opens an empty file of that format, no AI; offered for the formats in BLANK_FORMATS. */
    private onBlank?: (format: BlankFormat) => void,
    private languageSettings: LanguageSettings = DEFAULT_LANGUAGE_SETTINGS,
    private onTemplate?: (format: Exclude<BlankFormat, 'md'>) => void) { super(app); }

  onOpen(): void {
    const locale = interfaceLanguage(this.languageSettings, getLanguage());
    const t = (key: JourneyKey, value = '') => journeyCopy(locale, key, value);
    this.modalEl.setAttr('lang', locale);
    this.modalEl.setAttr('dir', locale === 'ar' ? 'rtl' : 'ltr');
    this.contentEl.addClass('marginalia-work-product-modal');
    const isSkill = this.task === 'skill';
    const isChart = this.task === 'chart';
    const isDashboard = this.task === 'dashboard';
    const artHost = isSkill ? null : this.contentEl.createDiv({ cls: 'marginalia-work-art-header' });
    const heading = this.contentEl.createEl('h2');
    let blankButton: HTMLButtonElement | null = null;
    let templateButton: HTMLButtonElement | null = null;
    const renderFormat = (format: WorkFormat) => {
      if (blankButton) blankButton.toggle(isBlankFormat(format));
      if (templateButton) templateButton.toggle(format === 'docx' || format === 'xlsx' || format === 'pptx');
      const art: WorkStarterArt = isDashboard ? 'dashboard' : isChart ? 'chart' : format === 'pptx' ? 'slides' : format === 'xlsx' || format === 'csv' ? 'sheet' : format === 'html' || format === 'svg' ? 'chart' : 'word';
      if (artHost) { artHost.empty(); renderWorkStarterArt(artHost, art, { autoplay: true }); }
      heading.setText(isSkill ? i18nT('Make a reusable skill') : isDashboard ? i18nT('Create a dashboard') : isChart ? i18nT('Create a chart') : this.task === 'report' ? i18nT('Create a productivity report') : format === 'pptx' ? i18nT('Create a presentation') : format === 'xlsx' || format === 'csv' ? i18nT('Create a spreadsheet') : t('documentHeading'));
    };
    renderFormat(this.preferredFormat);
    this.contentEl.createEl('p', { text: isSkill
      ? i18nT('Describe work you want to repeat. Marginalia drafts the instructions for you to review before saving.')
      : isDashboard ? i18nT('Describe what you want to keep an eye on. Attach the spreadsheet, CSV or reports in chat; they will stay with this request.')
      : isChart ? i18nT('Describe what you want to show. Attach a spreadsheet, CSV or source data in chat; they will stay with this request.') : t('documentIntro') });
    let details = '', period = '', audience = '', style = this.preferredStyle;
    let format = isDashboard || (isChart && this.preferredFormat !== 'svg') ? 'html' as WorkFormat : this.preferredFormat;
    const request = new Setting(this.contentEl).setName(isSkill ? i18nT('What should the skill do?') : t('documentQuestion'));
    request.addTextArea((t) => {
      t.setPlaceholder(isSkill ? i18nT('Review a briefing using our style guide, then list the changes to make.') : isDashboard ? i18nT('Weekly claims by region from the attached spreadsheet: totals, change from last week, and which region is off track.') : isChart ? i18nT('Compare monthly spending by team using the attached spreadsheet.') : this.task === 'report' ? i18nT('Weekly update: what we delivered, what needs help, and next week’s priorities.') : journeyCopy(locale, 'documentExample'));
      t.inputEl.rows = 4;
      t.inputEl.setAttribute('aria-label', isSkill ? i18nT('What should the skill do?') : journeyCopy(locale, 'documentQuestion'));
      t.onChange((value) => details = value);
      window.setTimeout(() => { if (t.inputEl.isConnected) t.inputEl.focus(); }, 0);
    });
    // Start blank, right under the request box: opens an empty file at once and skips the rest (no prompt, no AI).
    if (this.onBlank && this.task === 'document') {
      blankButton = this.contentEl.createEl('button', { cls: 'marginalia-start-blank', text: t('startBlank'), attr: { type: 'button', title: t('blankHelp') } });
      blankButton.toggle(isBlankFormat(format));
      blankButton.onclick = () => {
        if (!isBlankFormat(format)) return;
        this.close();
        this.onBlank?.(format);
      };
    }
    if (this.onTemplate && this.task === 'document') {
      templateButton = this.contentEl.createEl('button', { cls: 'marginalia-start-blank', text: templateStartCopy(locale, 'label'), attr: { type: 'button', title: templateStartCopy(locale, 'help') } });
      templateButton.toggle(format === 'docx' || format === 'xlsx' || format === 'pptx');
      templateButton.onclick = () => {
        if (format !== 'docx' && format !== 'xlsx' && format !== 'pptx') return;
        this.close();
        this.onTemplate?.(format);
      };
    }
    if (this.task === 'report') {
      new Setting(this.contentEl).setName(i18nT('Reporting period')).addText((t) => t.setPlaceholder(i18nT('For example, October 5–9')).onChange((value) => period = value));
      new Setting(this.contentEl).setName(i18nT('Who is it for?')).addText((t) => t.setPlaceholder(i18nT('For example, my manager or project team')).onChange((value) => audience = value));
    }
    let orientation: DashboardOrientation = 'landscape';
    if (isDashboard) new Setting(this.contentEl).setName(i18nT('Layout')).setDesc(i18nT('Landscape for a wide screen; portrait for a printed page or a phone.')).addDropdown((d) => {
      d.selectEl.setAttribute('aria-label', i18nT('Layout'));
      d.addOptions({ landscape: i18nT('Landscape (wide screen)'), portrait: i18nT('Portrait (page or phone)') }).setValue(orientation).onChange((value) => orientation = value as DashboardOrientation);
    });
    // Document cards already choose a format. Keep design and format available without
    // making the person inspect them before describing what they need.
    const options = this.task === 'document' ? this.contentEl.createEl('details', { cls: 'marginalia-document-options' }) : this.contentEl;
    if (options !== this.contentEl) options.createEl('summary', { text: `${t('fileFormat')} · ${designUiCopy(locale, 'design')}` });
    if (!isSkill) addStyleSetting(options, style, (value) => style = value, locale, hasProFeature('design_profiles'), proFeatureHint('design_profiles'));
    if (!isSkill && !isDashboard) {
      let help: HTMLElement;
      new Setting(options).setName(isChart ? i18nT('File format') : t('fileFormat')).setDesc(isChart ? i18nT('Interactive HTML for exploring data, or SVG for a scalable graphic.') : t('formatHelp')).addDropdown((d) => {
        d.selectEl.setAttribute('aria-label', isChart ? i18nT('File format') : t('fileFormat'));
        const formatOptions = Object.fromEntries((isChart ? ['html', 'svg'] : Object.keys(WORK_FORMATS)).map((key) => [key, workFormatUiCopy(locale, key as WorkFormat).label]));
        d.addOptions(formatOptions).setValue(format).onChange((value) => {
          format = value as WorkFormat;
          renderFormat(format);
          help.setText(format === 'docx' && this.task === 'document' ? t('wordHelp') : i18nT(workFormatUiCopy(locale, format).help));
        });
      });
      help = options.createEl('p', { cls: 'setting-item-description', text: format === 'docx' && this.task === 'document' ? t('wordHelp') : i18nT(workFormatUiCopy(locale, format).help) });
      help.setAttr('aria-live', 'polite');
    }
    new Setting(this.contentEl).addButton((b) => b.setButtonText(coreText(locale, 'Cancel')).onClick(() => this.close()))
      .addButton((b) => b.setButtonText(coreText(locale, 'Use in chat')).setCta().onClick(async () => {
        try {
          if (this.task === 'document' && !details.trim()) throw new Error(t('documentMissing'));
          const instructions = isSkill ? skillDraftPrompt(details) : workProductPrompt(this.task as WorkTask, details, format, period, audience, style, orientation);
          const shown = isSkill ? i18nT("Make a reusable skill: {0}", details.trim()) : this.task === 'document' && format === 'docx' ? t('documentRequest', details.trim()) : workProductRequestLine(this.task as WorkTask, details, format, period, audience, style);
          b.setDisabled(true);
          await this.onUse({ shown, instructions }, isSkill ? undefined : format, isSkill ? undefined : style);
          this.close();
        } catch (err) { b.setDisabled(false); new Notice(i18nT((err as Error).message)); }
      }));
  }
  onClose(): void { this.contentEl.empty(); }
}
