import { App, Modal } from 'obsidian';
import {
  buildRoleProfile,
  deriveRole,
  emptyFacts,
  managementLayers,
  managementLevel,
  nextQuestion,
  readJobDescription,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  ROLE_ORDER,
  roleBasis,
  roleLabel,
  settleFacts,
  type Role,
  type RoleFacts,
  type RoleProfile,
  type RoleQuestion,
  type RoleQuestionId,
} from './services/roleProfile';

import { t } from './i18n/t';
/**
 * Asks about the job, not the title: one open question first, then only
 * the yes/no questions the answer left open, then the result to confirm or
 * change. `onSave` gets the confirmed profile; closing without confirming
 * saves nothing.
 */
export class RoleSurveyModal extends Modal {
  private facts: RoleFacts = emptyFacts();
  private asked = new Set<RoleQuestionId>();
  private conflicts: RoleQuestionId[] = [];
  private root!: HTMLElement;

  constructor(
    app: App,
    private current: RoleProfile | null,
    private onSave: (profile: RoleProfile) => void,
    private onNotNow: () => void = () => undefined,
  ) { super(app); }

  onOpen(): void {
    this.modalEl.addClass('marginalia-onboarding-modal', 'marginalia-role-survey-modal');
    this.root = this.contentEl.createDiv({ cls: 'marginalia-onboarding marginalia-role-survey' });
    this.describe();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private screen(title: string, desc?: string): HTMLElement {
    this.root.empty();
    const el = this.root.createDiv({ cls: 'marginalia-onboarding-connect marginalia-onboarding-fade-in' });
    el.createDiv({ cls: 'marginalia-onboarding-connect-title', text: t(title) });
    if (desc) el.createDiv({ cls: 'marginalia-onboarding-step-desc marginalia-role-survey-desc', text: t(desc) });
    return el;
  }

  private describe(): void {
    const el = this.screen(
      t('Tell me about your work'),
      t('So I can fit tasks and help to your job. A sentence or two is enough: does anyone report to you, and what fills most of your week?'),
    );
    const input = el.createEl('textarea', {
      cls: 'marginalia-role-survey-input',
      attr: { rows: '4', 'aria-label': t('Your work'), placeholder: t('For example: I lead a team of five analysts and spend most of my time on budget reviews.') },
    });
    const actions = el.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const go = actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('Continue') });
    go.onclick = () => {
      const text = input.value.trim();
      if (!text) { this.ask(); return; }
      const read = readJobDescription(text);
      this.facts = read.facts;
      this.conflicts = read.conflicts;
      this.ask();
    };
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Ask me questions instead') }).onclick = () => this.ask();
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Not now') }).onclick = () => { this.onNotNow(); this.close(); };
    window.setTimeout(() => input.focus(), 0);
  }

  private ask(): void {
    const q = nextQuestion(this.facts, this.asked);
    if (!q) { this.result(); return; }
    if (q.id === 'primary_work') this.askWork(q);
    else if (q.choices) this.askChoice(q);
    else this.askYesNo(q);
  }

  /** Pick one, or "Not sure", which leaves it open rather than guessing. */
  private askChoice(q: RoleQuestion): void {
    const el = this.screen(q.text, q.help);
    const actions = el.createDiv({ cls: 'marginalia-role-survey-choices' });
    const answer = (value: string | null) => {
      this.asked.add(q.id);
      this.facts = settleFacts({ ...this.facts, [q.id]: value });
      this.ask();
    };
    let first: HTMLButtonElement | null = null;
    for (const choice of q.choices ?? []) {
      const b = actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t(choice.label) });
      b.onclick = () => answer(choice.value);
      first ??= b;
    }
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Not sure') }).onclick = () => answer(null);
    window.setTimeout(() => first?.focus(), 0);
  }

  private askYesNo(q: RoleQuestion): void {
    const checking = this.conflicts.includes(q.id);
    const el = this.screen(q.text, checking ? t("Your answer could be read either way, so I'm checking. {0}", q.help) : q.help);
    const actions = el.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const answer = (value: boolean) => {
      this.asked.add(q.id);
      this.facts = settleFacts({ ...this.facts, [q.id]: value });
      this.ask();
    };
    const yes = actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('Yes') });
    yes.onclick = () => answer(true);
    actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('No') }).onclick = () => answer(false);
    window.setTimeout(() => yes.focus(), 0);
  }

  private askWork(q: RoleQuestion): void {
    const el = this.screen(q.text, q.help);
    const input = el.createEl('input', { cls: 'marginalia-role-survey-input', attr: { type: 'text', 'aria-label': t(q.text) } });
    const actions = el.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const done = () => {
      this.asked.add(q.id);
      this.facts = { ...this.facts, primary_work: input.value.trim() };
      this.ask();
    };
    actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('Continue') }).onclick = done;
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Skip') }).onclick = () => { input.value = ''; done(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    window.setTimeout(() => input.focus(), 0);
  }

  private result(): void {
    const role = deriveRole(this.facts);
    const el = this.screen(t("You're set up as: {0}", roleLabel({ derived_role: role, management_layers: managementLayers(this.facts) ?? undefined, management_level: managementLevel(this.facts) })));
    const basis = roleBasis(this.facts);
    if (basis.length) {
      const list = el.createEl('ul', { cls: 'marginalia-role-survey-basis' });
      for (const line of basis) list.createEl('li', { text: t(line) });
    }
    el.createDiv({
      cls: 'marginalia-onboarding-step-desc marginalia-role-survey-desc',
      text: t('I\'ll adjust the tasks and help I give you based on what you just told me. You can change it any time: ⚙ → Your role.'),
    });
    const actions = el.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const ok = actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('Looks right') });
    ok.onclick = () => this.save();
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Choose a different role') }).onclick = () => this.pick(role);
    window.setTimeout(() => ok.focus(), 0);
  }

  private pick(suggested: Role): void {
    const el = this.screen(t('Which fits your job best?'));
    const list = el.createDiv({ cls: 'marginalia-role-survey-options' });
    let chosen: Role = this.current?.derived_role ?? suggested;
    for (const role of ROLE_ORDER) {
      const label = list.createEl('label', { cls: 'marginalia-role-survey-option' });
      const radio = label.createEl('input', { attr: { type: 'radio', name: 'marginalia-role' } });
      radio.checked = role === chosen;
      radio.onchange = () => { chosen = role; };
      const text = label.createDiv();
      text.createDiv({ cls: 'marginalia-role-survey-option-title', text: t(ROLE_LABEL[role]) });
      text.createDiv({ cls: 'marginalia-onboarding-step-desc', text: t(ROLE_DESCRIPTION[role]) });
    }
    const actions = el.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    actions.createEl('button', { cls: 'marginalia-onboarding-done', text: t('Save') }).onclick = () => this.save(chosen);
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: t('Back') }).onclick = () => this.result();
  }

  private save(override?: Role): void {
    const facts = { ...this.facts, primary_work: this.facts.primary_work || this.current?.primary_work || '' };
    this.onSave(buildRoleProfile(facts, override));
    this.close();
  }
}
