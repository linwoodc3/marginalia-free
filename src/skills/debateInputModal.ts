import { App, Modal } from 'obsidian';
import type { MarginaliaSettings, ModelRoleAssignment, ModelRolesConfig } from '../types';

import { t } from '../i18n/t';
export interface DebateInput {
  task: string;
  evidenceContext: string;
  roles: ModelRolesConfig;
}

function defaultAssignment(settings: MarginaliaSettings): ModelRoleAssignment {
  return { providerId: settings.primaryProviderId, model: settings.primaryModel };
}

/** Three role pickers (primary/challenger/adjudicator), each provider+model — defaults to the saved modelRoles if there is one, otherwise the primary provider/model for all three (the "only one model available" fallback from the adversarial-workflow design: still runs as independent sessions, just without real cross-model diversity until the user configures more providers). */
export class DebateInputModal extends Modal {
  private task = '';
  private evidenceContext = '';
  private roles: ModelRolesConfig;

  constructor(
    app: App,
    private settings: MarginaliaSettings,
    private onSubmit: (input: DebateInput) => void,
  ) {
    super(app);
    const fallback = defaultAssignment(settings);
    this.roles = settings.modelRoles ?? { primary: { ...fallback }, challenger: { ...fallback }, adjudicator: { ...fallback } };
  }

  onOpen(): void {
    this.contentEl.createEl('h2', { text: t('Debate (adversarial workflow)') });
    this.contentEl.createEl('p', {
      text: t('Primary and challenger answer independently with the same evidence, then an adjudicator compares them. If all three roles use the same model, they still run as fully separate sessions — just without true cross-model diversity.'),
    });

    this.contentEl.createEl('label', { text: t('Task / question') });
    const taskInput = this.contentEl.createEl('textarea', { attr: { rows: '3', placeholder: t('What should be evaluated or answered?') } });
    taskInput.addEventListener('input', () => (this.task = taskInput.value));

    this.contentEl.createEl('label', { text: t('Evidence (optional — given to both primary and challenger independently)') });
    const evidenceInput = this.contentEl.createEl('textarea', { attr: { rows: '4', placeholder: t('Paste source material, a draft, or leave blank.') } });
    evidenceInput.addEventListener('input', () => (this.evidenceContext = evidenceInput.value));

    (['primary', 'challenger', 'adjudicator'] as const).forEach((role) => this.renderRoleRow(role));

    const submitBtn = this.contentEl.createEl('button', { text: t('Run'), cls: 'mod-cta' });
    submitBtn.addEventListener('click', () => {
      if (!this.task.trim()) return;
      this.close();
      this.onSubmit({ task: this.task.trim(), evidenceContext: this.evidenceContext.trim(), roles: this.roles });
    });
  }

  private renderRoleRow(role: 'primary' | 'challenger' | 'adjudicator'): void {
    const row = this.contentEl.createDiv({ cls: 'marginalia-role-row' });
    row.createEl('label', { text: t({ primary: t('Primary'), challenger: t('Challenger'), adjudicator: t('Adjudicator') }[role]) });

    const providerSelect = row.createEl('select');
    for (const p of this.settings.providers) providerSelect.createEl('option', { text: p.displayName || p.id, value: p.id });
    providerSelect.value = this.roles[role].providerId;

    const modelSelect = row.createEl('select');
    const populateModels = () => {
      modelSelect.empty();
      const provider = this.settings.providers.find((p) => p.id === providerSelect.value);
      for (const m of provider?.models ?? []) modelSelect.createEl('option', { text: t(m), value: m });
      if (provider?.models.includes(this.roles[role].model)) modelSelect.value = this.roles[role].model;
    };
    populateModels();

    providerSelect.addEventListener('change', () => {
      this.roles[role] = { providerId: providerSelect.value, model: modelSelect.value };
      populateModels();
      this.roles[role] = { providerId: providerSelect.value, model: modelSelect.value };
    });
    modelSelect.addEventListener('change', () => {
      this.roles[role] = { providerId: providerSelect.value, model: modelSelect.value };
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
