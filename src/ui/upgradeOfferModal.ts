import { App, Modal, Notice, Setting } from 'obsidian';
import { shell } from 'electron';
import type MarginaliaPlugin from '../main';
import { isFreeEdition, proFeatureHint } from '../license/gate';
import { planName, type ProFeature } from '../license/license';
import { EMPTY_UPGRADE_STATE, featuresTried, markShown, offerKind, recommendedTier, recordBlocked, type UpgradePromptState } from '../services/upgradeOffer';
import { t } from '../i18n/t';

const PLANS_URL = 'https://marginalia-plugin.com/pricing';
const INSTALL_URL = 'https://marginalia-plugin.com/install';

class UpgradeModal extends Modal {
  private muteIt = false;
  constructor(app: App, private plan: string, private hint: string, private tried: number, private onClose2: (muted: boolean) => void) { super(app); }
  onOpen(): void {
    this.modalEl.addClass('marginalia-upgrade-modal');
    this.titleEl.setText(t("{0} would unlock this", this.plan));
    const body = this.contentEl;
    body.createEl('p', { text: t(this.hint) });
    if (this.tried >= 2) body.createEl('p', { text: t("You have reached {0} paid features on this computer. {1} covers all of them.", this.tried, this.plan) });
    body.createEl('p', { cls: 'setting-item-description', text: t('To suggest the right plan, Marginalia counts, on this computer only, which paid features you tried. It stores feature names and counts, never your files or conversations, and sends nothing to the maker of Marginalia. You can clear it in Settings → License.') });
    new Setting(body).setName(t("Don't show this window again")).addToggle((toggle) => toggle.onChange((value) => { this.muteIt = value; }));
    new Setting(body)
      .addButton((button) => button.setButtonText(isFreeEdition() ? t('Open the install page') : t("See {0}", this.plan)).setCta().onClick(() => { void shell.openExternal(isFreeEdition() ? INSTALL_URL : PLANS_URL); this.close(); }))
      .addButton((button) => button.setButtonText(t('Not now')).onClick(() => this.close()));
  }
  onClose(): void { this.contentEl.empty(); this.onClose2(this.muteIt); }
}

/**
 * Where a paid feature is needed and the plan does not include it: a pop-up the first time,
 * then a short reminder at most once a week (and only after several paid features were tried),
 * otherwise just the plain hint. Everything it remembers stays in this vault's settings.
 */
export function offerUpgrade(plugin: MarginaliaPlugin, feature: ProFeature): void {
  const state: UpgradePromptState = recordBlocked(plugin.settings.upgradePrompts ?? EMPTY_UPGRADE_STATE, feature);
  const kind = offerKind(state);
  const plan = planName(recommendedTier(state));
  const hint = proFeatureHint(feature);
  const save = (next: UpgradePromptState) => { plugin.settings.upgradePrompts = next; void plugin.saveSettings(); };
  if (kind === 'popup') {
    const shown = markShown(state);
    save(shown);
    new UpgradeModal(plugin.app, plan, hint, featuresTried(state), (muted) => { if (muted) save({ ...shown, muted: true }); }).open();
    return;
  }
  if (kind === 'reminder') {
    save(markShown(state));
    new Notice(`${hint} ${t("{0} covers the {1} paid features you have tried. See Settings → License.", plan, featuresTried(state))}`, 12000);
    return;
  }
  save(state);
  new Notice(t(hint), 10000);
}
