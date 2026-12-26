import { App, Modal, Notice, Setting, setIcon } from 'obsidian';
import { randomBytes } from 'crypto';
import {
  describeSchedule, jobAfterEdit, jobNeedsRenewal, jobRenewalDue, nextScheduledAt, parseJobTime, renewJob, WEEKDAY_NAMES,
  type JobFrequency, type ScheduledJob,
} from '../services/scheduledJobs';

import { t as i18nT } from '../i18n/t';
/**
 * Scheduled jobs: the list (on/off, run now, edit, delete) and one form for
 * a new or changed job. Saving goes through `save`, which writes settings.
 */
export class ScheduledJobsModal extends Modal {
  private editing: ScheduledJob | null = null;
  private committing = false;

  constructor(
    app: App,
    private jobs: ScheduledJob[],
    private readonly projects: string[],
    private readonly save: (jobs: ScheduledJob[]) => Promise<void>,
    private readonly runNow: (job: ScheduledJob) => void,
    private readonly testSystem: (job: ScheduledJob) => Promise<void>,
    private readonly systemInstalled: (job: ScheduledJob) => boolean,
    /** Sends the job now with the person watching, so they see and save the approvals it needs. */
    private readonly testRun: (job: ScheduledJob) => void,
    /** A permission name in plain words, such as "Read files outside the vault". */
    private readonly describeApproval: (permission: string) => string,
    draft?: ScheduledJob,
  ) {
    super(app);
    this.editing = draft ?? null;
  }

  onOpen(): void {
    this.modalEl.addClass('marginalia-panel-modal');
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async commit(jobs: ScheduledJob[]): Promise<boolean> {
    if (this.committing) return false;
    this.committing = true;
    try { await this.save(jobs); this.jobs = jobs; return true; }
    catch (error) { new Notice(i18nT("Could not save the schedule: {0}", (error as Error).message), 10000); return false; }
    finally { this.committing = false; }
  }

  private render(): void {
    if (this.editing) this.renderForm(this.editing);
    else this.renderList();
  }

  private renderList(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.titleEl.setText(i18nT('Scheduled jobs'));
    contentEl.createEl('p', {
      cls: 'marginalia-panel-intro',
      text: i18nT('Schedule a new chat. On this computer, the system schedule can open Obsidian at the set time while you are signed in. A missed run happens once when you next open Marginalia.'),
    });
    const list = contentEl.createDiv({ cls: 'marginalia-panel-list' });
    if (!this.jobs.length) list.createDiv({ cls: 'marginalia-panel-empty', text: i18nT('No scheduled jobs yet. For example: “Every weekday at 08:00, catch me up on email.”') });
    for (const job of this.jobs) {
      const row = list.createDiv({ cls: `marginalia-panel-row is-static${job.enabled ? '' : ' is-muted'}` });
      setIcon(row.createSpan({ cls: 'marginalia-panel-row-icon' }), 'calendar-clock');
      const text = row.createDiv({ cls: 'marginalia-panel-row-text' });
      text.createDiv({ cls: 'marginalia-panel-row-title', text: i18nT(job.name) });
      const waiting = job.enabled && jobNeedsRenewal(job, new Date());
      const next = job.enabled && !waiting ? nextScheduledAt(job, new Date()) : null;
      text.createDiv({
        cls: 'marginalia-panel-row-desc',
        text: i18nT([describeSchedule(job), job.project ? `in ${job.project}` : '', job.systemSchedule ? (this.systemInstalled(job) ? 'On this computer' : 'Set up on this computer') : 'When Marginalia is open', job.enabled ? (next ? `next ${next.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '') : 'Paused'].filter(Boolean).join(' · ')),
      });
      const approvals = job.approvals?.length ?? 0;
      text.createDiv({
        cls: `marginalia-panel-row-desc${waiting ? ' mod-warning' : ''}`,
        text: waiting
          ? i18nT('Stopped: renew it to keep it running.')
          : i18nT([approvals === 1 ? i18nT('1 approval saved') : i18nT("{0} approvals saved", approvals),
            i18nT("Runs until {0}", new Date(jobRenewalDue(job)).toLocaleDateString())].join(' · ')),
      });
      const actions = row.createDiv({ cls: 'marginalia-panel-row-actions' });
      const toggle = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: job.enabled ? i18nT('Pause') : i18nT('Resume') });
      toggle.onclick = async () => {
        // Resuming starts fresh: runs missed while paused are skipped.
        if (await this.commit(this.jobs.map((j) => (j.id === job.id ? { ...j, enabled: !j.enabled, lastRunAt: j.enabled ? j.lastRunAt : Date.now() } : j)))) this.render();
      };
      if (waiting) {
        const renew = actions.createEl('button', { cls: 'marginalia-panel-row-action mod-cta', text: i18nT('Renew') });
        renew.setAttr('title', i18nT('Keep this job and its saved approvals running for another 30 days.'));
        renew.onclick = async () => { if (await this.commit(this.jobs.map((j) => (j.id === job.id ? renewJob(j) : j)))) this.render(); };
      }
      const test = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: i18nT('Test run') });
      test.setAttr('title', i18nT('Run it now and see each approval it needs. Approvals you save are used when it runs on schedule. Also renews it for 30 days.'));
      test.onclick = () => { this.close(); this.testRun(job); };
      const run = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: i18nT('Run now') });
      run.onclick = () => { this.close(); this.runNow(job); };
      if (job.enabled && job.systemSchedule && !this.systemInstalled(job)) {
        const setup = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: i18nT('Set up on this computer') });
        setup.onclick = async () => { setup.disabled = true; if (await this.commit(this.jobs)) this.render(); else setup.disabled = false; };
      }
      if (job.enabled && job.systemSchedule && this.systemInstalled(job)) {
        const testSchedule = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: i18nT('Test computer schedule') });
        testSchedule.onclick = async () => {
          testSchedule.disabled = true;
          try { await this.testSystem(job); new Notice(i18nT('The computer task was started. Marginalia will confirm when its link arrives.')); }
          catch (error) { new Notice(i18nT("Could not start the computer task: {0}", (error as Error).message), 10000); }
          finally { testSchedule.disabled = false; }
        };
      }
      const edit = actions.createEl('button', { cls: 'marginalia-panel-row-action', attr: { 'aria-label': i18nT("Change {0}", job.name), title: i18nT('Change') } });
      setIcon(edit, 'pencil');
      edit.onclick = () => { this.editing = job; this.render(); };
      const remove = actions.createEl('button', { cls: 'marginalia-panel-row-action', attr: { 'aria-label': i18nT("Delete {0}", job.name), title: i18nT('Delete') } });
      setIcon(remove, 'trash-2');
      remove.onclick = async () => {
        if (remove.dataset.confirm !== '1') {
          remove.dataset.confirm = '1';
          remove.empty();
          remove.setText(i18nT('Delete?'));
          return;
        }
        if (await this.commit(this.jobs.filter((j) => j.id !== job.id))) this.render();
      };
    }
    const footer = contentEl.createDiv({ cls: 'marginalia-panel-footer' });
    const add = footer.createEl('button', { text: i18nT('New scheduled job'), cls: 'mod-cta' });
    add.onclick = () => {
      this.editing = { id: `job-${randomBytes(12).toString('hex')}`, name: '', prompt: '', frequency: 'weekdays', time: '08:00', weekday: 1, enabled: true, systemSchedule: true, triggerKey: randomBytes(24).toString('hex'), createdAt: Date.now() };
      this.render();
    };
  }

  private renderForm(job: ScheduledJob): void {
    const { contentEl } = this;
    contentEl.empty();
    const isNew = !this.jobs.some((j) => j.id === job.id);
    this.titleEl.setText(isNew ? i18nT('New scheduled job') : i18nT("Change “{0}”", job.name));
    const draft: ScheduledJob = { ...job };

    new Setting(contentEl).setName(i18nT('Name')).addText((t) => t
      .setPlaceholder(i18nT('Morning email catch-up')).setValue(draft.name).onChange((v) => { draft.name = v; }));
    new Setting(contentEl).setName(i18nT('What should Marginalia do?')).setDesc(i18nT('Sent as the first message of a new chat.')).addTextArea((t) => {
      t.setPlaceholder(i18nT('Catch me up on email since yesterday and list what needs a reply.')).setValue(draft.prompt).onChange((v) => { draft.prompt = v; });
      t.inputEl.rows = 4;
    });
    let weeklyRow: Setting | null = null;
    new Setting(contentEl).setName(i18nT('How often')).addDropdown((d) => {
      d.addOptions({ daily: i18nT('Every day'), weekdays: i18nT('Every weekday'), weekly: i18nT('Once a week') }).setValue(draft.frequency)
        .onChange((v) => { draft.frequency = v as JobFrequency; weeklyRow?.settingEl.toggle(draft.frequency === 'weekly'); });
    });
    weeklyRow = new Setting(contentEl).setName(i18nT('Day')).addDropdown((d) => {
      WEEKDAY_NAMES.forEach((name, index) => d.addOption(String(index), name));
      d.setValue(String(draft.weekday ?? 1)).onChange((v) => { draft.weekday = Number(v); });
    });
    weeklyRow.settingEl.toggle(draft.frequency === 'weekly');
    new Setting(contentEl).setName(i18nT('Time')).addText((t) => {
      t.inputEl.type = 'time';
      t.setValue(draft.time).onChange((v) => { draft.time = v; });
    });
    new Setting(contentEl).setName(i18nT('Use this computer’s schedule'))
      .setDesc(i18nT('Opens Obsidian at the set time if this computer is on and you are signed in. You can test the request with Run now.'))
      .addToggle((toggle) => toggle.setValue(Boolean(draft.systemSchedule)).onChange((value) => {
        draft.systemSchedule = value;
        if (value && !draft.triggerKey) draft.triggerKey = randomBytes(24).toString('hex');
      }));
    if (this.projects.length) {
      new Setting(contentEl).setName(i18nT('Project')).setDesc(i18nT('Optional. The chat opens in this project.')).addDropdown((d) => {
        d.addOption('', i18nT('No project'));
        for (const name of this.projects) d.addOption(name, name);
        d.setValue(draft.project ?? '').onChange((v) => { draft.project = v || undefined; });
      });
    }
    this.renderApprovals(contentEl, draft);
    const save = async (): Promise<ScheduledJob | null> => {
      draft.name = draft.name.trim();
      if (!draft.name || !draft.prompt.trim()) { new Notice(i18nT('Give the job a name and say what it should do.')); return null; }
      if (!parseJobTime(draft.time)) { new Notice(i18nT('Choose a time, such as 08:00.')); return null; }
      // A changed schedule counts from now, so it doesn't fire at once for a time already past today.
      const changedWhen = !isNew && (draft.time !== job.time || draft.frequency !== job.frequency || draft.weekday !== job.weekday);
      // A changed request or project may point somewhere else: its saved approvals are cleared.
      const saved = jobAfterEdit(job, changedWhen ? { ...draft, lastRunAt: Date.now() } : draft);
      if (!await this.commit(isNew ? [...this.jobs, saved] : this.jobs.map((j) => (j.id === job.id ? saved : j)))) return null;
      if ((job.approvals?.length ?? 0) > 0 && !(saved.approvals?.length)) new Notice(i18nT('The request changed, so its saved approvals were cleared. Use Test run to approve what it needs now.'), 10000);
      return saved;
    };
    new Setting(contentEl)
      .addButton((b) => b.setButtonText(i18nT('Back')).onClick(() => { this.editing = null; this.render(); }))
      .addButton((b) => b.setButtonText(i18nT('Save and test run'))
        .setTooltip(i18nT('Saves, then runs it now so you can see and save the approvals it needs.'))
        .onClick(async () => { const saved = await save(); if (!saved) return; this.editing = null; this.close(); this.testRun(saved); }))
      .addButton((b) => b.setButtonText(i18nT('Save')).setCta().onClick(async () => {
        if (!await save()) return;
        this.editing = null;
        this.render();
      }));
  }

  /** What the job may do without asking, saved from its test runs; each can be removed here. */
  private renderApprovals(contentEl: HTMLElement, draft: ScheduledJob): void {
    const heading = new Setting(contentEl).setName(i18nT('Allowed without asking')).setHeading();
    const box = contentEl.createDiv();
    const draw = () => {
      box.empty();
      const grants = draft.approvals ?? [];
      heading.setDesc(grants.length
        ? i18nT('Saved from this job’s runs. Used only when this job runs. Cleared if you change the request or project.')
        : i18nT('Nothing yet. Use Save and test run: each approval the job needs will show, and you can save it to the job.'));
      for (const grant of grants) {
        const row = new Setting(box).setName(i18nT(this.describeApproval(grant.permission)));
        row.settingEl.addClass('marginalia-saved-approval');
        for (const pattern of grant.patterns) row.descEl.createEl('code', { text: i18nT(pattern) });
        row.addButton((b) => b.setButtonText(i18nT('Remove')).onClick(() => {
          draft.approvals = (draft.approvals ?? []).filter((item) => item !== grant);
          draw();
        }));
      }
    };
    draw();
  }
}
