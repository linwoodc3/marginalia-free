import { App, Modal, TFile, getAllTags } from 'obsidian';
import { t } from './i18n/t';
import { healthHeadline, healthLabel, vaultHealth, type HealthReport } from './services/vaultHealth';
import { BACKUP_ROOT, STAGING_ROOT } from './services/noteMigrationRun';

/**
 * "Check my vault": one sentence that says what was found, then only the groups that have something.
 * It reads and changes nothing. Each group opens to a few examples; a click opens the note.
 */
export class VaultHealthModal extends Modal {
  constructor(app: App, private readonly onPlan: () => void, private readonly onMaps: () => void) { super(app); }

  onOpen(): void {
    this.titleEl.setText(t('Check my vault'));
    this.contentEl.addClass('marginalia-health');
    this.contentEl.createEl('p', { cls: 'marginalia-move-fine', text: t('Reading your notes. Nothing is changed.') });
    void this.run();
  }

  private async run(): Promise<void> {
    const files = this.app.vault.getMarkdownFiles().filter((f: TFile) => !f.path.split('/').some((s) => s.startsWith('.')) && !f.path.startsWith(STAGING_ROOT) && !f.path.startsWith(BACKUP_ROOT) && !/^Templates(\/|$)/i.test(f.path));
    const notes = [];
    for (const f of files) {
      const cache = this.app.metadataCache.getFileCache(f);
      notes.push({ path: f.path, basename: f.basename, content: await this.app.vault.cachedRead(f), tags: (cache ? getAllTags(cache) ?? [] : []).map((x) => x.replace(/^#/, '')) });
    }
    const fileNames = new Set(this.app.vault.getFiles().map((f) => f.name.toLowerCase()));
    if (!this.contentEl.isConnected) return;
    this.show(vaultHealth({ notes, fileNames }));
  }

  private show(report: HealthReport): void {
    const el = this.contentEl;
    el.empty();
    el.createEl('p', { cls: 'marginalia-health-headline', text: t(healthHeadline(report)) });
    const found = report.checks.filter((c) => c.count > 0).sort((a, b) => b.notes - a.notes);
    for (const check of found) {
      const row = el.createEl('details', { cls: 'marginalia-health-row' });
      row.createEl('summary', { text: t(healthLabel(check.id, check.count)) });
      const list = row.createEl('ul');
      for (const example of check.examples) {
        const path = example.split(/: | {2}= {2}| \(/)[0];
        const li = list.createEl('li');
        const link = li.createEl('a', { text: t(example), attr: { href: '#' } });
        link.addEventListener('click', (e) => { e.preventDefault(); void this.app.workspace.openLinkText(path, '', false); });
      }
      if (check.count > check.examples.length) list.createEl('li', { cls: 'marginalia-move-fine', text: t('…and {0} more.', check.count - check.examples.length) });
    }
    const actions = el.createDiv({ cls: 'marginalia-health-actions' });
    const plan = actions.createEl('button', { cls: 'mod-cta', text: t('Plan a reorganization') });
    plan.addEventListener('click', () => { this.close(); this.onPlan(); });
    const maps = actions.createEl('button', { text: t('Add map notes') });
    maps.addEventListener('click', () => { this.close(); this.onMaps(); });
  }
}
