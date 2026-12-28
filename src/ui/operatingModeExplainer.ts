import { App, Modal, setIcon } from 'obsidian';
import { t as i18nT } from '../i18n/t';
import type { OperatingMode } from '../types';

const MODE_STORY = {
  work: {
    subtitle: 'An evidence-grounded human–AI partnership',
    source: 'Shared evidence', sourceDetail: 'Source documents, reports and data',
    human: ['Domain expertise', 'Experience', 'Contextual judgment', 'Intent'],
    ai: ['Evidence retrieval', 'Recall and detail', 'Cross-referencing', 'Reasoning and critique'],
    exchange: 'Reciprocal error correction',
    result: 'More defensible human judgment', resultDetail: 'Evidence-grounded conclusions · Human accountability',
    nine: [
      'What do you need from me to accomplish this task?',
      'What assumptions are you making?',
      'How do you know that?',
      'Show me exactly where the source says that.',
      'Is that a fact or your interpretation?',
      'What evidence contradicts your conclusion?',
      "What don't we know?",
      'What would change your conclusion?',
      'Am I comfortable putting my name on this?',
    ],
  },
  learning: {
    subtitle: 'An evidence-grounded path to independent understanding',
    source: 'Shared learning materials', sourceDetail: 'Your notes, readings, lectures and sources',
    human: ['Recall from memory', 'Make an attempt', 'Explain your thinking', 'Test an idea'],
    ai: ['Find relevant passages', 'Ask probing questions', 'Offer graduated hints', 'Give specific feedback'],
    exchange: 'Attempt · feedback · retry',
    result: 'More independent understanding', resultDetail: 'Explain, recall and apply it without AI',
    nine: [
      'What do I need to understand to accomplish this myself?',
      'What assumptions am I making?',
      'How can I discover or establish that myself?',
      'Can I find and interpret the supporting evidence?',
      'Can I distinguish facts from interpretations?',
      'Can I challenge my own understanding?',
      "What don't I understand yet?",
      "Can I apply what I've learned to an unfamiliar problem?",
      'Can I explain, recall and apply this without AI?',
    ],
  },
} as const;

export class OperatingModeExplainer extends Modal {
  constructor(app: App, private mode: OperatingMode) { super(app); }

  onOpen(): void {
    this.modalEl.addClass('marginalia-mode-explainer-modal');
    this.titleEl.setText(i18nT('Beyond the Prompt'));
    this.render();
  }

  private render(): void {
    this.contentEl.empty();
    const story = MODE_STORY[this.mode];
    const tabs = this.contentEl.createDiv({ cls: 'marginalia-mode-explainer-tabs', attr: { role: 'tablist' } });
    for (const [id, label] of [['work', i18nT('Work')], ['learning', i18nT('Learn')]] as const) {
      const tab = tabs.createEl('button', { cls: 'marginalia-mode-explainer-tab', text: i18nT(label), attr: { role: 'tab', 'aria-selected': String(id === this.mode) } });
      tab.toggleClass('is-active', id === this.mode);
      tab.addEventListener('click', () => { if (id !== this.mode) { this.mode = id; this.render(); } });
    }
    const root = this.contentEl.createDiv({ cls: 'marginalia-mode-explainer' });
    root.createEl('p', { cls: 'marginalia-mode-explainer-subtitle', text: i18nT(story.subtitle) });
    const graphic = root.createDiv({ cls: 'marginalia-mode-explainer-graphic' });
    const source = graphic.createDiv({ cls: 'marginalia-mode-explainer-source' });
    source.createEl('strong', { text: i18nT(story.source) });
    source.createSpan({ text: i18nT(story.sourceDetail) });
    source.createEl('small', { text: i18nT('The common reference point') });
    const roles = graphic.createDiv({ cls: 'marginalia-mode-explainer-roles' });
    for (const [role, points] of [['Human', story.human], ['AI', story.ai]] as const) {
      const card = roles.createDiv({ cls: `marginalia-mode-explainer-role is-${role.toLowerCase()}` });
      const title = card.createEl('h3');
      setIcon(title.createSpan({ cls: 'marginalia-mode-explainer-role-icon' }), role === 'Human' ? 'user-round' : 'sparkles');
      title.createSpan({ text: i18nT(role) });
      const list = card.createEl('ul');
      for (const point of points) list.createEl('li', { text: i18nT(point) });
    }
    graphic.createDiv({ cls: 'marginalia-mode-explainer-exchange', text: i18nT(story.exchange) });
    const result = graphic.createDiv({ cls: 'marginalia-mode-explainer-result' });
    result.createEl('strong', { text: i18nT(story.result) });
    result.createSpan({ text: i18nT(story.resultDetail) });
    root.createEl('h3', { cls: 'marginalia-mode-explainer-nine-title', text: i18nT('The Necessary Nine') });
    const nine = root.createEl('ol', { cls: 'marginalia-mode-explainer-nine' });
    for (const question of story.nine) nine.createEl('li', { text: i18nT(question) });
  }
}
