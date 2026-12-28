import type { MarginaliaSettings, ProviderConfig } from '../types';

import { t } from '../i18n/t';
export interface ResolvedModel {
  provider: ProviderConfig;
  model: string;
}

/** Resolves the primary provider/model setting to an actual provider+model pair. */
export class ModelRegistry {
  /** A model comparison tab runs one fixed model, whatever the saved default is. */
  private override: ResolvedModel | null = null;
  constructor(private settings: MarginaliaSettings) {}

  setOverride(model: ResolvedModel | null): void {
    this.override = model;
  }

  overridden(): ResolvedModel | null {
    return this.override;
  }

  update(settings: MarginaliaSettings): void {
    this.settings = settings;
  }

  primary(): ResolvedModel | null {
    if (this.override) return this.override;
    const runtime = this.settings.agentRuntime.selectedRuntime;
    if (runtime === 'claude' || runtime === 'codex' || runtime === 'gemini') {
      const model = (runtime === 'claude' ? this.settings.agentRuntime.claudeModel : runtime === 'codex' ? this.settings.agentRuntime.codexModel : this.settings.agentRuntime.geminiModel)?.trim() || 'default';
      return { provider: { id: runtime, displayName: runtime === 'claude' ? t('Claude Code') : runtime === 'codex' ? t('Codex') : t('Gemini CLI'), baseUrl: '', apiKey: '', models: [model] }, model };
    }
    const provider = this.settings.providers.find((p) => p.id === this.settings.primaryProviderId);
    if (!provider || !this.settings.primaryModel) return null;
    return { provider, model: this.settings.primaryModel };
  }

  isConfigured(): boolean {
    return this.primary() !== null;
  }
}
