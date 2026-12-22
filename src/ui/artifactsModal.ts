import { App, Modal, setIcon, TFile, getLanguage } from 'obsidian';
import path from 'path';
import { interfaceLanguage, normalizeLanguageSettings, type LanguageSettings, type Language } from '../services/language';
import { workspacePanelCopy } from '../services/workspacePanelCopy';
import { MARGINALIA_FOLDERS } from '../services/vaultLayout';
import { PROJECT_INSTRUCTIONS_FILE } from '../services/projects';

import { t as i18nT } from '../i18n/t';
/**
 * Artifacts: what Marginalia made. "This chat" lists the files this
 * conversation wrote or edited; "All" lists everything saved under the
 * Marginalia folder, newest first. Opening one uses the chat's own opener.
 */

export interface ArtifactEntry {
  absolutePath: string;
  name: string;
  where: string;
  modified?: number;
}

/** Working files that are not results: scratch, backups, plugin sources, project notes. */
const SKIPPED_FOLDERS = [MARGINALIA_FOLDERS.scratch, MARGINALIA_FOLDERS.outsideBackups, MARGINALIA_FOLDERS.plugins];

export function vaultArtifacts(app: App, vaultPath: string, limit = 300): ArtifactEntry[] {
  const prefix = `${MARGINALIA_FOLDERS.root}/`;
  return app.vault.getFiles()
    .filter((file: TFile) => file.path.startsWith(prefix)
      && !SKIPPED_FOLDERS.some((folder) => file.path.startsWith(`${folder}/`))
      && file.name !== PROJECT_INSTRUCTIONS_FILE
      && !file.path.split('/').some((part) => part.startsWith('.')))
    .sort((a, b) => b.stat.mtime - a.stat.mtime)
    .slice(0, limit)
    .map((file) => ({
      absolutePath: path.join(vaultPath, file.path),
      name: file.name,
      where: file.parent?.path.replace(prefix, '') || MARGINALIA_FOLDERS.root,
      modified: file.stat.mtime,
    }));
}

function when(ms: number | undefined, locale: Language): string {
  if (!ms) return '';
  const minutes = Math.round((Date.now() - ms) / 60000);
  const t = (key: Parameters<typeof workspacePanelCopy>[1]) => workspacePanelCopy(locale, key);
  if (minutes < 1) return t('just now');
  if (minutes < 60) return locale === 'en' ? `${minutes} ${t('min ago')}` : locale === 'ja' || locale === 'zh-CN' ? `${minutes}${t('min ago')}` : `${new Intl.NumberFormat(locale).format(minutes)} ${t('min ago')}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return locale === 'ja' || locale === 'zh-CN' ? `${hours}${t('h ago')}` : `${new Intl.NumberFormat(locale).format(hours)} ${t('h ago')}`;
  return new Date(ms).toLocaleDateString(locale);
}

const ICONS: Record<string, string> = {
  docx: 'file-text', doc: 'file-text', md: 'file-text', txt: 'file-text', pdf: 'file-text',
  xlsx: 'file-spreadsheet', xls: 'file-spreadsheet', csv: 'table', tsv: 'table',
  pptx: 'presentation', html: 'layout-dashboard', htm: 'layout-dashboard',
  png: 'image', jpg: 'image', jpeg: 'image', svg: 'image', gif: 'image', mp4: 'clapperboard', eml: 'mail',
};

export class ArtifactsModal extends Modal {
  private shown: 'chat' | 'all';
  private query = '';

  constructor(
    app: App,
    private readonly chatFiles: ArtifactEntry[],
    private readonly allFiles: ArtifactEntry[],
    private readonly onOpenFile: (absolutePath: string) => void,
    private readonly languageSettings?: LanguageSettings,
  ) {
    super(app);
    this.shown = chatFiles.length ? 'chat' : 'all';
  }

  onOpen(): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.languageSettings), getLanguage());
    const t = (key: Parameters<typeof workspacePanelCopy>[1]) => workspacePanelCopy(locale, key);
    this.modalEl.addClass('marginalia-panel-modal');
    this.titleEl.setText(t('Artifacts'));
    const { contentEl } = this;
    const tabs = contentEl.createDiv({ cls: 'marginalia-panel-tabs', attr: { role: 'tablist' } });
    const search = contentEl.createEl('input', {
      cls: 'marginalia-panel-search',
      attr: { type: 'search', placeholder: t('Search by name or folder'), 'aria-label': t('Search artifacts') },
    });
    const list = contentEl.createDiv({ cls: 'marginalia-panel-list' });
    const tab = (scope: 'chat' | 'all', label: string) => {
      const button = tabs.createEl('button', { cls: 'marginalia-panel-tab', text: i18nT(label), attr: { role: 'tab' } });
      const sync = () => {
        button.toggleClass('is-active', this.shown === scope);
        button.setAttr('aria-selected', String(this.shown === scope));
      };
      button.onclick = () => {
        this.shown = scope;
        tabs.querySelectorAll('button').forEach((b) => { b.removeClass('is-active'); b.setAttr('aria-selected', 'false'); });
        sync();
        this.renderList(list);
      };
      sync();
    };
    tab('chat', `${t('This chat')} (${this.chatFiles.length})`);
    tab('all', t('All'));
    search.oninput = () => { this.query = search.value; this.renderList(list); };
    this.renderList(list);
    window.setTimeout(() => search.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private renderList(list: HTMLElement): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.languageSettings), getLanguage());
    const t = (key: Parameters<typeof workspacePanelCopy>[1]) => workspacePanelCopy(locale, key);
    list.empty();
    const query = this.query.trim().toLowerCase();
    const source = this.shown === 'chat' ? this.chatFiles : this.allFiles;
    const files = query ? source.filter((f) => `${f.name} ${f.where}`.toLowerCase().includes(query)) : source;
    if (!files.length) {
      list.createDiv({
        cls: 'marginalia-panel-empty',
        text: query ? t('Nothing matches that.') : this.shown === 'chat' ? t('This chat hasn’t made any files yet.') : t('Nothing saved in the Marginalia folder yet.'),
      });
      return;
    }
    for (const file of files) {
      const row = list.createEl('button', { cls: 'marginalia-panel-row' });
      const ext = path.extname(file.name).slice(1).toLowerCase();
      setIcon(row.createSpan({ cls: 'marginalia-panel-row-icon' }), ICONS[ext] ?? 'file');
      const text = row.createDiv({ cls: 'marginalia-panel-row-text' });
      text.createDiv({ cls: 'marginalia-panel-row-title', text: i18nT(file.name) });
      text.createDiv({ cls: 'marginalia-panel-row-desc', text: i18nT([file.where, when(file.modified, locale)].filter(Boolean).join(' · ')) });
      row.setAttr('title', i18nT(file.absolutePath));
      row.onclick = () => { this.close(); this.onOpenFile(file.absolutePath); };
    }
  }
}
