import { renderSetupQuestion, type SetupHooks } from './services/setupQuestion';
import { renderEnginePanel, type EnginePanelHooks } from './services/engineUpgrade';
import { App, Modal, Notice, getLanguage, setIcon } from 'obsidian';
import { shell } from 'electron';
import { detectOpenCode } from './agent/runtimeDetector';
import { DEFAULT_LANGUAGE_SETTINGS, interfaceLanguage, type LanguageSettings } from './services/language';
import { journeyCopy, onboardingReady, type JourneyKey } from './services/journeyCopy';
import { accountName, browserSignIn, type AccountEngine } from './services/engineSignIn';
import { subscriptionSignedIn } from './agent/subscriptionRuntime';
import { permissionUi } from './services/permissionUi';
import { coreText } from './services/uiCore';
import type { PermissionProfile } from './types';

import { t } from './i18n/t';
/**
 * One beat of the animated tour: a user line gets typed in, then (after an
 * optional second "thinking" pause) an assistant response pops in beside
 * it — the same rhythm as the real chat pane, not a static screenshot.
 * `follow` is the one case (the visualization scene) where the user
 * refines what just came back, showing the iterate-in-place loop that's
 * the actual pitch: work happens beside the file, not pasted somewhere
 * else and brought back.
 */
interface ChecklistItem {
  status: 'warn' | 'ok';
  text: string;
}

interface ChartSpec {
  values: number[];
  highlight?: number[];
}

/**
 * `visual` is what makes each response read as a real output instead of a
 * caption describing one — an actual small chart, a real-looking
 * pass/fail checklist, cited-source pills — not a placeholder icon. Kept
 * as plain data (not markup) so the renderer stays the one place that
 * decides how a report/chart/skill/image result actually looks.
 */
interface DiffSpec {
  before: string;
  after: string;
}

interface DocumentSpec {
  name: string;
  pages: number;
}

interface TourScene {
  userText: string;
  responseLabel: string;
  responseBody: string;
  responseKind: 'report' | 'chart' | 'skill' | 'image' | 'edit' | 'document';
  /** report: cited file pills; body's matching substring gets bolded. */
  sources?: string[];
  emphasize?: string;
  chart?: ChartSpec;
  checklist?: ChecklistItem[];
  diff?: DiffSpec;
  document?: DocumentSpec;
  /** Simulated pasted-image/file chip shown above the user's typed line. */
  attachment?: string;
  /** Obsidian icon id for the attachment chip — 'image' for a paste, 'file-text' for a referenced file/page. Defaults to 'image'. */
  attachmentIcon?: string;
  follow?: { userText: string; responseBody: string; chart?: ChartSpec };
}

/** Flattened view of a scene (or its follow-up half) that renderResponseCard actually draws from — see responsePayload(). */
interface ResponsePayload {
  label: string;
  body: string;
  kind: TourScene['responseKind'];
  sources?: string[];
  emphasize?: string;
  chart?: ChartSpec;
  checklist?: ChecklistItem[];
  diff?: DiffSpec;
  document?: DocumentSpec;
}

const TOUR_SCENES: TourScene[] = [
  {
    userText: 'Create a two-page briefing for tomorrow’s meeting from these notes.',
    attachment: 'Meeting notes · 4 files',
    attachmentIcon: 'files',
    responseLabel: 'Document created',
    responseBody: 'Your meeting brief is saved and ready to revise in Marginalia.',
    responseKind: 'document',
    document: { name: 'Tomorrow meeting brief.docx', pages: 2 },
  },
  {
    userText: 'Does Q3-financials.xlsx support the claim that churn is improving?',
    responseLabel: 'Checked against Q3-financials.xlsx and support-tickets.csv',
    responseBody:
      'Churn improved 4%, but only after excluding two enterprise cancellations logged in the ticket file. Directionally true — the certainty in the draft is overstated.',
    responseKind: 'report',
    sources: ['Q3-financials.xlsx', 'support-tickets.csv'],
    emphasize: '4%',
  },
  {
    userText: 'Q3-report.md, page 3 — tighten this paragraph with the real number.',
    attachment: 'Q3-report.md · p.3',
    attachmentIcon: 'file-text',
    responseLabel: 'Agent edited · Q3-report.md',
    responseBody: 'Edited directly in your file. Open View diff to check exactly what changed.',
    responseKind: 'edit',
    diff: {
      before: 'Churn has been improving steadily across the business.',
      after: 'Churn improved 4% this quarter, though the figure excludes two enterprise cancellations.',
    },
  },
  {
    userText: 'Help me think of a visualization that goes with this analysis.',
    responseLabel: 'Drafted from the same file',
    responseBody: 'A quarterly churn chart, right beside your draft — no exporting the numbers anywhere else.',
    responseKind: 'chart',
    chart: { values: [38, 52, 46, 61, 34] },
    follow: {
      userText: 'Great — make the decline more visible, and label the two outliers.',
      responseBody: 'Updated in place. The two excluded cancellations are called out directly on the chart.',
      chart: { values: [38, 52, 46, 61, 34], highlight: [2, 4] },
    },
  },
  {
    userText: "Use my organization's style guide to review this section.",
    responseLabel: 'Skill used: acme-style-guide.md',
    responseBody: '3 issues found:',
    responseKind: 'skill',
    checklist: [
      { status: 'warn', text: 'Passive voice — ¶2' },
      { status: 'warn', text: 'Missing citation — ¶4' },
      { status: 'warn', text: 'Banned term "leverage" — ¶6' },
    ],
  },
  {
    userText: 'What does this chart show, and can you make one like it for our deck?',
    attachment: 'Pasted screenshot.png',
    responseLabel: 'Read the pasted image',
    responseBody: 'Regional revenue by quarter — restyled to match your deck.',
    responseKind: 'image',
    chart: { values: [50, 35, 66, 42, 58] },
  },
];

/** A scripted tour: it never reads or changes the user's files. */
export class OnboardingModal extends Modal {
  private timers: number[] = [];
  /** Bumped on every tour restart/interrupt — an in-flight animation checks this after each await and bails out instead of racing a newer one (Previous/Next clicked mid-typing, or the modal closed). */
  private tourGeneration = 0;

  constructor(
    app: App,
    private onDone: () => void,
    private hasProvider: boolean,
    private opencodePathOverride: string,
    private openSettings: () => void,
    private runtime?: {
      name: string; detect: () => Promise<{installed:boolean; executablePath?: string | null}>; builtin?: boolean;
      /** Claude Code or Codex: their own account sign-in, checked here so a new person can sign in without opening Settings. */
      account?: { kind: AccountEngine; usesApiKey: boolean };
    },
    private languageSettings: LanguageSettings = DEFAULT_LANGUAGE_SETTINGS,
    /** Built in only: the recommendation to add a full engine (services/engineUpgrade.ts). */
    private engineHooks?: Omit<EnginePanelHooks, 'locale'>,
    /** Nothing connected yet: ask one plain question instead (services/setupQuestion.ts). */
    private setupHooks?: Omit<SetupHooks, 'locale' | 'openSettings' | 'onReady'>,
    /** The access level, shown during setup so a new person knows what Marginalia can and cannot do, and can change it. */
    private access?: { current: PermissionProfile; choices: PermissionProfile[]; choose: (level: PermissionProfile) => Promise<void> },
  ) { super(app); }

  private disposeQuestion: (() => void) | null = null;

  private text(key: JourneyKey, runtime = ''): string {
    return journeyCopy(interfaceLanguage(this.languageSettings, getLanguage()), key, runtime);
  }

  onOpen(): void {
    const locale = interfaceLanguage(this.languageSettings, getLanguage());
    this.modalEl.setAttr('lang', locale);
    this.modalEl.setAttr('dir', locale === 'ar' ? 'rtl' : 'ltr');
    this.modalEl.addClass('marginalia-onboarding-modal');
    const root = this.contentEl.createDiv({ cls: 'marginalia-onboarding' });
    this.brand(root);
    if (this.runtime?.builtin && !this.hasProvider && this.setupHooks) this.question(root);
    else this.setup(root);
  }

  private brand(root: HTMLElement): void {
    root.createDiv({ cls: 'marginalia-onboarding-brand', text: 'marginalia' });
    root.createDiv({
      cls: 'marginalia-onboarding-tagline',
      text: this.text('tagline'),
    });
  }

  private setup(root: HTMLElement): void {
    // Built in: nothing to install, and the person connects an AI service like OpenCode.
    const builtin = this.runtime?.builtin === true;
    const signIn = Boolean(this.runtime) && !builtin;
    const screen = root.createDiv({ cls: 'marginalia-onboarding-connect marginalia-onboarding-fade-in' });
    screen.createDiv({ cls: 'marginalia-onboarding-connect-title', text: this.text('getReady') });
    const engine = screen.createDiv({ cls: 'marginalia-onboarding-step' });
    engine.createDiv({ cls: 'marginalia-onboarding-step-number', text: '1' });
    const first = engine.createDiv({ cls: 'marginalia-onboarding-step-body' });
    first.createDiv({ cls: 'marginalia-onboarding-step-title', text: builtin ? this.text('builtinEngine') : signIn ? this.text('checkRuntime', this.runtime!.name) : this.text('runEngine') });
    first.createDiv({ cls: 'marginalia-onboarding-step-desc', text: builtin ? this.text('builtinNothing') : signIn ? this.text('runtimeSignIn', this.runtime!.name) : this.text('openCodeLocal') });
    const engineStatus = first.createDiv({ cls: 'marginalia-onboarding-step-status', text: this.text('checking') });
    const command = first.createDiv({ cls: 'marginalia-onboarding-step-cmd' });
    command.hide();
    command.createEl('button', { cls: 'marginalia-onboarding-copy-btn', text: this.text('downloadOpenCode') }).onclick = () => {
      void shell.openExternal('https://opencode.ai/docs/').catch(() => new Notice(this.text('downloadFailed')));
    };
    const recheck = command.createEl('button', { cls: 'marginalia-onboarding-copy-btn', text: this.text('checkAgain') });

    if (builtin && this.engineHooks) renderEnginePanel(screen, { ...this.engineHooks, locale: interfaceLanguage(this.languageSettings, getLanguage()) });
    const service = screen.createDiv({ cls: 'marginalia-onboarding-step' });
    service.createDiv({ cls: 'marginalia-onboarding-step-number', text: '2' });
    const second = service.createDiv({ cls: 'marginalia-onboarding-step-body' });
    second.createDiv({ cls: 'marginalia-onboarding-step-title', text: signIn ? this.text('useAccount') : this.text('connectService') });
    second.createDiv({
      cls: 'marginalia-onboarding-step-desc',
      text: signIn ? this.text('accountHelp') : this.text('providerHelp'),
    });
    const providerStatus = second.createDiv({
      cls: 'marginalia-onboarding-step-status', text: signIn ? this.text('checkSignIn') : this.hasProvider ? `✓ ${this.text('connected')}` : this.text('notConnected'),
    });
    providerStatus.toggleClass('is-done', this.hasProvider && !signIn);
    const signInButton = second.createEl('button', { cls: 'marginalia-onboarding-copy-btn mod-cta', text: t('Sign in') });
    signInButton.hide();

    if (this.access) this.accessStep(screen, this.access);

    const actions = screen.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const primary = actions.createEl('button', { cls: 'marginalia-onboarding-done', text: this.text('checking') });
    primary.disabled = true;
    const example = actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: this.text('seeExample') });
    example.onclick = () => this.tour(root);
    const refresh = async () => {
      engineStatus.setText(this.text('checking'));
      try {
        const result = this.runtime ? await this.runtime.detect() : await detectOpenCode(this.opencodePathOverride, { fresh: true });
        if (!this.contentEl.contains(engineStatus)) return;
        engineStatus.setText(result.installed ? `✓ ${this.text('installed')}` : this.text('notInstalled'));
        engineStatus.toggleClass('is-done', result.installed);
        command.toggle(!result.installed && !this.runtime);
        // An installed engine is not enough: with no sign-in, every chat fails. Show the sign-in here.
        const account = this.runtime?.account;
        let signedIn = true;
        signInButton.hide();
        if (signIn && account && result.installed) {
          const executable = result.executablePath ?? '';
          signedIn = account.usesApiKey || (executable ? await subscriptionSignedIn(account.kind, executable) : false);
          if (!this.contentEl.contains(engineStatus)) return;
          providerStatus.setText(signedIn ? `✓ ${t('{0} signed in. Ready to use.', accountName(account.kind))}` : t('{0} installed. Select Sign in.', this.runtime!.name));
          providerStatus.toggleClass('is-done', signedIn);
          signInButton.toggle(!signedIn && Boolean(executable));
          signInButton.onclick = () => void browserSignIn(account.kind, executable, { status: providerStatus, button: signInButton, openUrl: (url) => shell.openExternal(url) }).then(() => refresh());
        }
        const ready = onboardingReady(result.installed, signIn, this.hasProvider) && signedIn;
        primary.disabled = false;
        primary.setText(ready ? this.text('seeHow') : this.text('openSettings'));
        primary.onclick = ready ? () => this.tour(root) : () => { this.openSettings(); this.finish(); };
        example.toggle(!ready);
      } catch {
        if (!this.contentEl.contains(engineStatus)) return;
        engineStatus.setText(this.text('checkFailed', this.runtime?.name || 'OpenCode'));
        primary.disabled = false;
        primary.setText(this.text('openSettings'));
        primary.onclick = () => { this.openSettings(); this.finish(); };
      }
    };
    recheck.onclick = () => void refresh();
    void refresh();
  }

  /** Step 3: what the current access level lets Marginalia do, with the other levels one click away. */
  private accessStep(screen: HTMLElement, access: NonNullable<OnboardingModal['access']>): void {
    const locale = interfaceLanguage(this.languageSettings, getLanguage());
    const step = screen.createDiv({ cls: 'marginalia-onboarding-step' });
    step.createDiv({ cls: 'marginalia-onboarding-step-number', text: '3' });
    const body = step.createDiv({ cls: 'marginalia-onboarding-step-body' });
    body.createDiv({ cls: 'marginalia-onboarding-step-title', text: coreText(locale, 'Access level') });
    const help = body.createDiv({ cls: 'marginalia-onboarding-step-desc' });
    const row = body.createDiv({ cls: 'marginalia-onboarding-step-cmd marginalia-onboarding-access' });
    body.createDiv({ cls: 'marginalia-onboarding-step-status', text: t('Start with Vault only. If a task needs files outside this vault or needs to run programs, choose Ask me first. You can change this any time with the access button under the chat box.') });
    let current = access.current;
    const buttons = new Map<PermissionProfile, HTMLButtonElement>();
    const show = () => {
      const copy = permissionUi(locale, current);
      help.setText(`${copy.label}: ${copy.help}`);
      for (const [level, button] of buttons) { button.toggleClass('mod-cta', level === current); button.setAttr('aria-pressed', String(level === current)); }
    };
    for (const level of access.choices) {
      const button = row.createEl('button', { cls: 'marginalia-onboarding-copy-btn', text: t(permissionUi(locale, level).label) });
      buttons.set(level, button);
      button.onclick = () => void access.choose(level).then(() => { current = level; show(); });
    }
    show();
  }

  /** One plain question for a person with nothing connected yet. */
  private question(root: HTMLElement): void {
    const screen = root.createDiv({ cls: 'marginalia-onboarding-connect marginalia-onboarding-fade-in' });
    const actions = root.createDiv({ cls: 'marginalia-onboarding-connect-cta' });
    const { dispose } = renderSetupQuestion(screen, {
      ...this.setupHooks!, locale: interfaceLanguage(this.languageSettings, getLanguage()),
      openSettings: () => { this.openSettings(); this.finish(); },
      onReady: () => {
        actions.empty();
        actions.createEl('button', { cls: 'marginalia-onboarding-done', text: this.text('seeHow') }).onclick = () => this.tour(root);
      },
    });
    this.disposeQuestion = dispose;
    actions.createEl('button', { cls: 'marginalia-onboarding-skip', text: this.text('seeExample') }).onclick = () => this.tour(root);
  }

  private tour(root: HTMLElement): void {
    this.clearTimers();
    this.tourGeneration++;
    const generation = this.tourGeneration;
    root.empty();
    this.brand(root);
    const stage = root.createDiv({ cls: 'marginalia-onboarding-stage' });
    stage.setAttr('aria-live', 'polite');
    const dots = root.createDiv({ cls: 'marginalia-onboarding-dots' });
    const indicators = TOUR_SCENES.map(() => dots.createSpan({ cls: 'marginalia-onboarding-dot' }));
    const navigation = root.createDiv({ cls: 'marginalia-onboarding-navigation' });
    const previous = navigation.createEl('button', { cls: 'marginalia-onboarding-skip', text: this.text('previous') });
    const next = navigation.createEl('button', { cls: 'marginalia-onboarding-skip', text: this.text('next') });
    const footer = root.createDiv({ cls: 'marginalia-onboarding-footer' });
    footer.createEl('button', { cls: 'marginalia-onboarding-skip', text: this.text('skipTour') }).onclick = () => this.finish();
    footer.createEl('button', { cls: 'marginalia-onboarding-done', text: this.text('startWorking') }).onclick = () => this.finish();

    const reduced = window.matchMedia(t('(prefers-reduced-motion: reduce)')).matches;
    let current = 0;

    // Manual paging renders the scene's END state instantly — a reader
    // paging through with Previous/Next wants the content, not to sit
    // through the typing animation again. Autoplay (below) is the only
    // path that actually types.
    const showStatic = (index: number) => {
      this.tourGeneration++;
      current = index;
      stage.empty();
      indicators.forEach((dot, i) => dot.toggleClass('is-active', i === index));
      previous.disabled = index === 0;
      next.disabled = index === TOUR_SCENES.length - 1;
      const scene = TOUR_SCENES[index];
      const card = this.renderResponseCard(stage, this.responsePayload(scene), true);
      card.before(this.renderStaticUserLine(scene.userText, scene.attachment, scene.attachmentIcon));
      if (scene.follow) {
        stage.appendChild(this.renderStaticUserLine(scene.follow.userText));
        this.renderResponseCard(stage, this.responsePayload(scene, true), true);
      }
    };
    previous.onclick = () => showStatic(Math.max(0, current - 1));
    next.onclick = () => showStatic(Math.min(TOUR_SCENES.length - 1, current + 1));

    if (reduced) {
      showStatic(0);
      return;
    }

    // Autoplay: types each scene in, holds, then loops back to the start —
    // runs until Skip/Start working closes the modal (finish() bumps
    // tourGeneration via clearTimers' caller, which is what actually stops
    // this loop; a stale generation just quietly stops rescheduling itself).
    const playLoop = async () => {
      let index = 0;
      while (true) {
        if (generation !== this.tourGeneration) return;
        current = index;
        indicators.forEach((dot, i) => dot.toggleClass('is-active', i === index));
        previous.disabled = index === 0;
        next.disabled = index === TOUR_SCENES.length - 1;
        const ok = await this.playScene(stage, TOUR_SCENES[index], generation);
        if (!ok) return;
        index++;
        if (index >= TOUR_SCENES.length) {
          const ok2 = await this.playClosing(stage, generation);
          if (!ok2) return;
          index = 0;
        }
      }
    };
    void playLoop();
  }

  /** Types the user line, pauses on a thinking indicator, then pops in the response — and the follow-up refinement, for the one scene that has it. Returns false if a newer tour/generation superseded this one mid-flight, so the caller stops instead of rendering stale content. */
  private async playScene(stage: HTMLElement, scene: TourScene, generation: number): Promise<boolean> {
    stage.empty();
    const userLine = this.renderUserLineShell(stage, scene.attachment, scene.attachmentIcon);
    const userText = userLine.createDiv({ cls: 'marginalia-onboarding-chat-user' });
    if (!(await this.typeInto(userText, scene.userText, generation))) return false;

    if (!(await this.thinking(stage, generation))) return false;

    this.renderResponseCard(stage, this.responsePayload(scene), false);
    if (!(await this.sleep(scene.follow ? 1400 : 2200, generation))) return false;

    if (scene.follow) {
      const followLine = this.renderUserLineShell(stage);
      const followText = followLine.createDiv({ cls: 'marginalia-onboarding-chat-user' });
      if (!(await this.typeInto(followText, scene.follow.userText, generation))) return false;
      if (!(await this.thinking(stage, generation))) return false;
      this.renderResponseCard(stage, this.responsePayload(scene, true), false);
      if (!(await this.sleep(2200, generation))) return false;
    }
    return true;
  }

  /** Collapses a scene (or its follow-up half) into the flat shape renderResponseCard needs — the follow-up reuses the scene's label/kind/sources but swaps in its own body and chart. */
  private responsePayload(scene: TourScene, useFollow = false): ResponsePayload {
    return {
      label: scene.responseLabel,
      body: useFollow && scene.follow ? scene.follow.responseBody : scene.responseBody,
      kind: scene.responseKind,
      sources: scene.sources,
      emphasize: scene.emphasize,
      chart: useFollow && scene.follow ? scene.follow.chart : scene.chart,
      checklist: scene.checklist,
      diff: scene.diff,
      document: scene.document,
    };
  }

  /** "You" speaker tag + optional pasted-image/file chip, shared by the typed (autoplay) and static (manual paging) user lines — the labeling this scene needs was invisible before: nothing said who was talking. */
  private renderUserLineShell(stage: HTMLElement, attachment?: string, attachmentIcon = 'image'): HTMLElement {
    const line = stage.createDiv({ cls: 'marginalia-onboarding-chat-line marginalia-onboarding-rise-in' });
    line.createDiv({ cls: 'marginalia-onboarding-speaker marginalia-onboarding-speaker-user', text: t('You') });
    if (attachment) {
      const chip = line.createDiv({ cls: 'marginalia-onboarding-image-chip' });
      setIcon(chip.createSpan(), attachmentIcon);
      chip.createSpan({ text: t(attachment) });
    }
    return line;
  }

  /**
   * The closing beat between loops — "marginalia" resolves in letter by
   * letter, each one flashing a brief accent-colored glow before settling
   * to normal text color (a deliberate, unhurried one-pass shimmer
   * sweeping left to right — slower than the rest of the tour on purpose,
   * since this is the one moment meant to land as a signature rather than
   * just move the scene along), then the tagline fades in underneath.
   */
  private async playClosing(stage: HTMLElement, generation: number): Promise<boolean> {
    stage.empty();
    const closing = stage.createDiv({ cls: 'marginalia-onboarding-closing' });
    const brand = closing.createDiv({ cls: 'marginalia-onboarding-closing-brand' });
    const word = 'marginalia';
    const letterDelayMs = 85;
    [...word].forEach((letter, i) => {
      const span = brand.createSpan({ cls: 'marginalia-onboarding-closing-letter', text: t(letter) });
      span.style.animationDelay = `${i * letterDelayMs}ms`;
    });
    if (!(await this.sleep(word.length * letterDelayMs + 620, generation))) return false;

    const tagline = closing.createDiv({ cls: 'marginalia-onboarding-closing-tagline marginalia-onboarding-fade-in' });
    tagline.setText(t('Your AI partner, working right beside your files.'));
    if (!(await this.sleep(2000, generation))) return false;
    return true;
  }

  private renderStaticUserLine(text: string, attachment?: string, attachmentIcon = 'image'): HTMLElement {
    const line = document.createElement('div');
    line.className = 'marginalia-onboarding-chat-line';
    line.createDiv({ cls: 'marginalia-onboarding-speaker marginalia-onboarding-speaker-user', text: t('You') });
    if (attachment) {
      const chip = line.createDiv({ cls: 'marginalia-onboarding-image-chip' });
      setIcon(chip.createSpan(), attachmentIcon);
      chip.createSpan({ text: t(attachment) });
    }
    line.createDiv({ cls: 'marginalia-onboarding-chat-user', text });
    return line;
  }

  /**
   * `instant` skips the pop-in animation (manual paging). Every card leads
   * with a "Marginalia" speaker tag, then a real small version of the
   * actual output kind — cited-source pills and a bolded finding for a
   * report, a genuine little bar chart (SVG, not a screenshot) for a
   * chart/image result, a pass/fail checklist for a skill run — so the
   * tour reads as "here's what you'd actually get," not a caption
   * describing one.
   */
  private renderResponseCard(stage: HTMLElement, payload: ResponsePayload, instant: boolean): HTMLElement {
    const card = document.createElement('div');
    card.className = `marginalia-onboarding-example marginalia-onboarding-response-card${instant ? '' : ' marginalia-onboarding-pop-in'}`;
    card.createDiv({ cls: 'marginalia-onboarding-speaker marginalia-onboarding-speaker-assistant', text: t('Marginalia') });
    card.createDiv({ cls: 'marginalia-onboarding-example-label', text: t(payload.label) });

    if (payload.sources?.length) {
      const pills = card.createDiv({ cls: 'marginalia-onboarding-source-pills' });
      for (const source of payload.sources) pills.createSpan({ cls: 'marginalia-onboarding-source-pill', text: t(source) });
    }

    card.appendChild(this.renderEmphasizedBody(payload.body, payload.emphasize));

    if (payload.chart) this.renderChart(card, payload.chart, payload.kind === 'image');
    if (payload.checklist?.length) this.renderChecklist(card, payload.checklist);
    if (payload.diff) this.renderDiff(card, payload.diff);
    if (payload.document) this.renderDocumentArtifact(card, payload.document);

    stage.appendChild(card);
    return card;
  }

  private renderDocumentArtifact(container: HTMLElement, document: DocumentSpec): void {
    const artifact = container.createDiv({ cls: 'marginalia-onboarding-document-artifact' });
    const icon = artifact.createDiv({ cls: 'marginalia-onboarding-document-icon' });
    setIcon(icon, 'file-text');
    const details = artifact.createDiv({ cls: 'marginalia-onboarding-document-details' });
    details.createDiv({ cls: 'marginalia-onboarding-document-name', text: t(document.name) });
    details.createDiv({ cls: 'marginalia-onboarding-document-meta', text: t("{0} pages · Saved in Marginalia Exports", document.pages) });
    artifact.createEl('button', { cls: 'marginalia-onboarding-diff-btn is-accept', text: t('Edit in Marginalia') });
    const processor = container.createDiv({ cls: 'marginalia-onboarding-word-processor' });
    const toolbar = processor.createDiv({ cls: 'marginalia-onboarding-word-toolbar' });
    for (const tool of ['B', 'I', 'U']) toolbar.createSpan({ text: t(tool) });
    const page = processor.createDiv({ cls: 'marginalia-onboarding-word-page' });
    page.createDiv({ cls: 'marginalia-onboarding-word-title', text: t('Meeting brief') });
    page.createDiv({ cls: 'marginalia-onboarding-word-line is-long' });
    page.createDiv({ cls: 'marginalia-onboarding-word-line' });
    page.createDiv({ cls: 'marginalia-onboarding-word-line is-short' });
  }

  /**
   * What an edit actually looks like in the real chat pane: the agent
   * edits the file directly (no separate approval step per edit — Plan
   * Mode, shown nowhere in this tour, is the actual coarser "approve
   * before any edits happen" control), then a file card appears with a
   * "View diff" button opening the vault's own git history. The
   * before/after lines here are illustrative of what that diff would
   * show, not a claim that Marginalia renders a line-diff widget itself.
   */
  private renderDiff(container: HTMLElement, diff: DiffSpec): void {
    const block = container.createDiv({ cls: 'marginalia-onboarding-diff' });
    const removed = block.createDiv({ cls: 'marginalia-onboarding-diff-line is-removed' });
    removed.createSpan({ cls: 'marginalia-onboarding-diff-marker', text: '−' });
    removed.createSpan({ cls: 'marginalia-onboarding-diff-text', text: t(diff.before) });
    const added = block.createDiv({ cls: 'marginalia-onboarding-diff-line is-added' });
    added.createSpan({ cls: 'marginalia-onboarding-diff-marker', text: '+' });
    added.createSpan({ cls: 'marginalia-onboarding-diff-text', text: t(diff.after) });
    const actions = container.createDiv({ cls: 'marginalia-onboarding-diff-actions' });
    actions.createEl('button', { cls: 'marginalia-onboarding-diff-btn is-accept', text: t('View diff') });
  }

  /** Wraps `emphasize` (a literal substring, e.g. "4%") in <strong> within the body text — the one concrete number/finding a reader's eye should land on, same as a real answer would bold its key point. */
  private renderEmphasizedBody(body: string, emphasize?: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'marginalia-onboarding-example-body';
    if (!emphasize) {
      el.setText(t(body));
      return el;
    }
    const at = body.indexOf(emphasize);
    if (at === -1) {
      el.setText(t(body));
      return el;
    }
    el.appendText(body.slice(0, at));
    el.createEl('strong', { text: t(emphasize) });
    el.appendText(body.slice(at + emphasize.length));
    return el;
  }

  /**
   * A genuine small bar chart (real inline SVG, not a placeholder), styled
   * plainly enough to read as "the actual output," not decoration.
   * `asImage` wraps it in a bordered frame with a filename caption for the
   * two scenes where the output IS an image (the deck-ready chart), vs.
   * the inline analysis chart that's just part of the response.
   */
  private renderChart(container: HTMLElement, spec: ChartSpec, asImage: boolean): void {
    const frame = asImage ? container.createDiv({ cls: 'marginalia-onboarding-image-frame' }) : container;
    const width = 220;
    const height = 72;
    const barWidth = width / spec.values.length;
    const max = Math.max(...spec.values, 1);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('class', 'marginalia-onboarding-chart-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('Example chart'));
    spec.values.forEach((v, i) => {
      const barHeight = (v / max) * (height - 6);
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(i * barWidth + barWidth * 0.18));
      rect.setAttribute('y', String(height - barHeight));
      rect.setAttribute('width', String(barWidth * 0.64));
      rect.setAttribute('height', String(barHeight));
      rect.setAttribute('rx', '2');
      rect.setAttribute('class', spec.highlight?.includes(i) ? 'marginalia-onboarding-chart-bar is-highlight' : 'marginalia-onboarding-chart-bar');
      svg.appendChild(rect);
      if (spec.highlight?.includes(i)) {
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', String(i * barWidth + barWidth * 0.5));
        dot.setAttribute('cy', String(height - barHeight - 6));
        dot.setAttribute('r', '2.5');
        dot.setAttribute('class', 'marginalia-onboarding-chart-dot');
        svg.appendChild(dot);
      }
    });
    frame.appendChild(svg);
    if (asImage) frame.createDiv({ cls: 'marginalia-onboarding-image-caption', text: 'chart-for-deck.png' });
  }

  /** A real pass/fail-style checklist — the actual shape a review skill's output takes, not a paragraph describing that a review happened. */
  private renderChecklist(container: HTMLElement, items: ChecklistItem[]): void {
    const list = container.createDiv({ cls: 'marginalia-onboarding-checklist' });
    for (const item of items) {
      const row = list.createDiv({ cls: 'marginalia-onboarding-checklist-row' });
      const iconEl = row.createSpan({ cls: `marginalia-onboarding-checklist-icon is-${item.status}` });
      setIcon(iconEl, item.status === 'ok' ? 'check' : 'triangle-alert');
      row.createSpan({ text: t(item.text) });
    }
  }

  /** Thinking dots between the user line finishing and the response popping in — the same beat as the real chat pane's "..." while nothing has streamed back yet. */
  private async thinking(stage: HTMLElement, generation: number): Promise<boolean> {
    const dots = stage.createDiv({ cls: 'marginalia-onboarding-typing-dots marginalia-onboarding-rise-in' });
    for (let i = 0; i < 3; i++) dots.createSpan({ cls: 'marginalia-onboarding-typing-dot' });
    const ok = await this.sleep(650, generation);
    dots.remove();
    return ok;
  }

  /** Reveals `text` into `el` one character at a time with a blinking cursor, honoring reduced-motion by setting it instantly instead. Returns false if superseded mid-type. */
  private async typeInto(el: HTMLElement, text: string, generation: number): Promise<boolean> {
    if (window.matchMedia(t('(prefers-reduced-motion: reduce)')).matches) {
      el.setText(t(text));
      return generation === this.tourGeneration;
    }
    const textSpan = el.createSpan();
    el.createSpan({ cls: 'marginalia-onboarding-typing-cursor', text: '▍' });
    for (let i = 1; i <= text.length; i++) {
      if (generation !== this.tourGeneration) return false;
      textSpan.setText(t(text.slice(0, i)));
      await this.sleep(22, generation);
    }
    return generation === this.tourGeneration;
  }

  /** setTimeout wrapped as a cancellable await — tracked in this.timers so onClose/clearTimers kills it immediately, and resolves false (instead of throwing) when a newer generation has already superseded the caller, so every `await this.sleep(...)` call site can just check its return value instead of try/catching a cancellation. */
  private sleep(ms: number, generation: number): Promise<boolean> {
    return new Promise((resolve) => {
      const id = window.setTimeout(() => resolve(generation === this.tourGeneration), ms);
      this.timers.push(id);
    });
  }

  private clearTimers(): void {
    this.tourGeneration++;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
  }

  private finish(): void {
    this.clearTimers();
    this.close();
    this.onDone();
  }

  onClose(): void {
    this.disposeQuestion?.();
    this.clearTimers();
    this.contentEl.empty();
  }
}
