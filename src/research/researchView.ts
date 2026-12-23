import { ItemView, type WorkspaceLeaf } from 'obsidian';
import { t as i18nT } from '../i18n/t';
import { addHeaderExpandToggle, type ExpandToggle } from '../ui/expandPane';
import type { MarginaliaSettings } from '../types';
import type { ResearchService } from './service';
import { mountResearch, type ResearchHooks } from './researchModal';

export const VIEW_TYPE_MARGINALIA_RESEARCH = 'marginalia-research';

/**
 * Agentic research as a tab in the work area beside the chat, like a Word document,
 * with the same expand button. The plugin fills it (`show`); a tab restored from an
 * earlier session asks the plugin to fill it on open.
 */
export class ResearchView extends ItemView {
  private expandToggle: ExpandToggle | null = null;
  private stop?: () => void;

  constructor(leaf: WorkspaceLeaf, private fill: (view: ResearchView) => void) { super(leaf); }

  getViewType(): string { return VIEW_TYPE_MARGINALIA_RESEARCH; }
  getDisplayText(): string { return i18nT('Agentic research'); }
  getIcon(): string { return 'microscope'; }

  protected async onOpen(): Promise<void> {
    this.containerEl.addClass('marginalia-research-view');
    this.expandToggle?.dispose();
    this.expandToggle = addHeaderExpandToggle(this.containerEl, i18nT('Research'));
    if (!this.stop) this.fill(this);
  }

  /** Draws research here, replacing what was shown; `hooks.openThread` opens one investigation. */
  show(service: ResearchService, settings: MarginaliaSettings, hooks: ResearchHooks): void {
    this.stop?.();
    this.stop = mountResearch(this.contentEl, this.app, service, settings, hooks, () => this.leaf.detach());
  }

  protected async onClose(): Promise<void> {
    this.stop?.();
    this.stop = undefined;
    this.expandToggle?.dispose();
    this.expandToggle = null;
  }
}
