import { toText } from '../services/toText';
import { researchProviders } from '../agent/workProviders';
import { agentTeamSettings } from '../agent/team';
import { App, Modal, Notice } from 'obsidian';
import { MARGINALIA_FOLDERS, ensureVaultFolder } from '../services/vaultLayout';
import { DEFAULT_LIMITS, type Limits } from './forum';
import type { ResearchService } from './service';
import { SOURCE_EXTENSIONS, isResearchCapable, researchLineage } from './config';
import { diffText } from '../services/textDiff';
import { researchReport } from './report';
import type { MarginaliaSettings } from '../types';
import { t as i18nT } from '../i18n/t';
import { openFileInWorkArea } from '../ui/previewPlacement';
export class ResearchModal extends Modal {
    private selected = '';
    private filter = 'report';
    private timer: ReturnType<typeof setInterval> | undefined;
    private signature = '';
    private ledger!: HTMLElement;
    private progress!: HTMLElement;
    constructor(app: App, private service: ResearchService, private settings: MarginaliaSettings, private linked?: {
        question: string;
        parentThread: string;
        branch: string;
    }, private hooks?: {
        /** Starts the run outside this window, so closing it changes nothing. */
        startInBackground: (thread: string) => void;
        saveSettings: () => Promise<void>;
        openThread?: string;
    }) { super(app); }
    onOpen(): void {
        this.modalEl.addClass('marginalia-research-modal');
        this.contentEl.createEl('h2', { text: i18nT('Agentic research') });
        this.contentEl.createEl('p', { text: i18nT('Investigate a question, test explanations and compare model challenges. Selected source snapshots are sent to the models you choose. Findings remain agent-generated until you approve them.') });
        const sessions = this.contentEl.createDiv({ cls: 'marginalia-research-row' });
        const select = sessions.createEl('select', { attr: { 'aria-label': i18nT('Research investigation') } });
        select.createEl('option', { text: i18nT('New investigation'), value: '' });
        for (const t of this.service.forum.list())
            select.createEl('option', { text: `${t.project}: ${t.question.slice(0, 70)} (${t.status})`, value: t.id });
        if (this.hooks?.openThread && this.service.forum.list().some(t => t.id === this.hooks?.openThread)) {
            this.selected = this.hooks.openThread;
            select.value = this.selected;
        }
        select.onchange = () => { this.selected = select.value; this.signature = ''; form.classList.toggle('marginalia-hidden', !!this.selected); controls.classList.toggle('marginalia-hidden', !this.selected); this.refresh(); };
        const form = this.contentEl.createDiv({ cls: 'marginalia-research-form' });
        const question = this.field(form, i18nT('Research question'), 'textarea');
        question.setAttribute('rows', '3');
        question.value = this.linked?.question ?? '';
        const project = this.field(form, i18nT('Project'), 'input');
        project.value = this.app.vault.getName();
        const sourceDetails = form.createEl('details');
        sourceDetails.open = true;
        sourceDetails.createEl('summary', { text: i18nT('Choose sources') });
        sourceDetails.createEl('p', { text: i18nT('Choose documents or data files. Word, PowerPoint, spreadsheets, email and PDFs use the existing text readers; scanned PDFs need OCR first. The investigation uses these snapshots even if the originals change.') });
        const search = sourceDetails.createEl('input', { attr: { type: 'search', placeholder: i18nT('Filter source files'), 'aria-label': i18nT('Filter source files') } });
        const sourceList = sourceDetails.createDiv({ cls: 'marginalia-research-sources' });
        const selectedSources = new Set<string>();
        const files = this.app.vault.getFiles().filter(f => SOURCE_EXTENSIONS.has(f.extension.toLowerCase()) && !f.path.split('/').some(p => p.startsWith('.'))).sort((a, b) => a.path.localeCompare(b.path));
        const renderSources = () => { sourceList.empty(); const matching = files.filter(f => f.path.toLowerCase().includes(search.value.toLowerCase())); for (const f of matching.slice(0, 150)) {
            const label = sourceList.createEl('label');
            const check = label.createEl('input', { attr: { type: 'checkbox' } });
            check.checked = selectedSources.has(f.path);
            label.createSpan({ text: i18nT(f.path) });
            check.onchange = () => check.checked ? selectedSources.add(f.path) : selectedSources.delete(f.path);
        } if (matching.length > 150)
            sourceList.createEl('p', { text: i18nT('Filter to see more files. Your selected files remain selected.') }); };
        search.oninput = renderSources;
        renderSources();
        form.createEl('h3', { text: i18nT('Research models') });
        form.createEl('p', { text: i18nT('Add Claude Code, Codex, or any configured OpenCode model. Add more than one model from a runtime if useful. Models in the same family can compare findings, but do not count as independent cross-family checks.') });
        const familyList = form.createDiv();
        const choices: {
            provider: HTMLSelectElement;
            model: HTMLInputElement;
            family: HTMLInputElement;
            row: HTMLElement;
            suggestions: HTMLElement;
        }[] = [];
        let nextModelNumber = 1;
        const providers = researchProviders(this.settings).filter(p => p.runtime || p.models.some(isResearchCapable));
        const available = (f: { providerId: string; model: string }) => providers.some(p => p.id === f.providerId && (p.runtime || p.models.includes(f.model)));
        const addFamily = (initial?: { providerId: string; model: string; family?: string }) => {
            if (choices.length >= 8)
                return;
            const modelNumber = nextModelNumber++;
            const row = familyList.createDiv({ cls: 'marginalia-research-family' });
            const provider = row.createEl('select', { attr: { 'aria-label': i18nT('Research runtime') } });
            for (const p of providers) provider.createEl('option', { text: p.runtime ? i18nT(p.displayName) : i18nT("OpenCode · {0}", p.displayName || p.id), value: p.id });
            if (initial && available(initial)) provider.value = initial.providerId;
            else if (choices.length === 0 && providers.some(p => p.id === this.settings.primaryProviderId)) provider.value = this.settings.primaryProviderId;
            const model = row.createEl('input', { attr: { 'aria-label': i18nT('Research model'), placeholder: i18nT('Model ID') } });
            const suggestions = form.createEl('datalist');
            const listId = `marginalia-research-models-${modelNumber}-${Date.now()}`;
            suggestions.id = listId;
            model.setAttribute('list', listId);
            const family = row.createEl('input', { attr: { placeholder: i18nT('Name'), 'aria-label': i18nT('Research model name') } });
            const selected = () => providers.find(p => p.id === provider.value)!;
            const suggestedName = () => `${selected().runtime || researchLineage(provider.value, model.value)}-${modelNumber}`;
            const updateModels = (keep = false) => {
                suggestions.empty();
                for (const m of selected().models.filter(isResearchCapable)) suggestions.createEl('option', { value: m });
                if (!keep) model.value = selected().models.find(isResearchCapable) || 'default';
                if (!keep) family.value = suggestedName();
            };
            updateModels();
            if (initial && available(initial)) { model.value = initial.model; family.value = initial.family || suggestedName(); }
            provider.onchange = () => updateModels();
            model.onchange = () => { if (!initial?.family) family.value = suggestedName(); };
            const entry = { provider, model, family, row, suggestions };
            choices.push(entry);
            const remove = row.createEl('button', { text: i18nT('Remove'), attr: { type: 'button' } });
            remove.onclick = () => { choices.splice(choices.indexOf(entry), 1); row.remove(); suggestions.remove(); };
        };
        if (!providers.length)
            form.createEl('p', { cls: 'marginalia-research-error', text: i18nT('No research runtimes are available. Set up Claude Code, Codex, or a provider in Settings first.') });
        // Last lineup first, then the chat's main model: never a guess from an alphabetical list.
        const remembered = (this.settings.researchFamilies ?? []).filter(available);
        if (remembered.length)
            for (const f of remembered)
                addFamily(f);
        else if (providers.length)
            addFamily(available({ providerId: this.settings.primaryProviderId, model: this.settings.primaryModel }) ? { providerId: this.settings.primaryProviderId, model: this.settings.primaryModel } : undefined);
        const add = form.createEl('button', { text: i18nT('Add a model'), attr: { type: 'button' } });
        add.onclick = () => addFamily();
        const savedTeam = agentTeamSettings(this.settings);
        const team = savedTeam ? { ...savedTeam, agents: savedTeam.agents.filter(a => !a.purpose || a.purpose === 'research') } : undefined;
        if (team?.agents.length) this.button(form, i18nT('Use research agent models'), () => {
            const valid = team.agents.filter(a => available(a));
            familyList.empty(); for (const choice of choices) choice.suggestions.remove(); choices.splice(0);
            for (const agent of valid) {
                if (choices.some(c => c.provider.value === agent.providerId && c.model.value === agent.model)) continue;
                addFamily({ providerId: agent.providerId, model: agent.model });
            }
            if (!choices.length) addFamily();
        });
        const permittedTools = [...new Set((team?.agents ?? []).flatMap(a => a.tools.filter(t => t.includes('_') && !/^(marginalia|research)_/.test(t))))];
        const selectedTools = new Set<string>();
        const toolsSection = form.createEl('details');
        toolsSection.createEl('summary', { text: i18nT('Research connectors') });
        toolsSection.createEl('p', { text: i18nT('Choose which external tools every model in this investigation may use to search and retrieve sources. Source snapshots may be sent to these connectors. Your choice is saved with this investigation. Direct browsing and further delegation remain disabled.') });
        if (!permittedTools.length) toolsSection.createEl('p', { text: i18nT('Add research agents and permitted connector tools under Settings → Agent team to offer them here. Without research tools, choose source files above.') });
        for (const tool of permittedTools) {
            const label = toolsSection.createEl('label');
            const check = label.createEl('input', { attr: { type: 'checkbox' } });
            label.createSpan({ text: i18nT(tool) });
            check.onchange = () => { if (check.checked) selectedTools.add(tool); else selectedTools.delete(tool); };
        }
        const budgetDetails = form.createEl('details');
        budgetDetails.createEl('summary', { text: i18nT('Rigor, budgets and tools') });
        const limits = { ...DEFAULT_LIMITS };
        const inputs = new Map<keyof Limits, HTMLInputElement>();
        for (const [key, label] of [['rounds', i18nT('Maximum challenge rounds')], ['concurrency', i18nT('Concurrent model tasks')], ['invocations', i18nT('Maximum model invocations')], ['minutes', i18nT('Active time budget (minutes)')], ['taskSeconds', i18nT('Task deadline (seconds)')], ['contextChars', i18nT('Context budget (characters)')], ['outputChars', i18nT('Output budget (characters)')], ['retries', i18nT('Retries per attempt')]] as [
            keyof Limits,
            string
        ][]) {
            const input = this.field(budgetDetails, label, 'input');
            input.type = 'number';
            input.value = String(limits[key]);
            inputs.set(key, input);
        }
        budgetDetails.createEl('p', { text: i18nT('These are invocation, time and character limits. They do not guarantee a token or billing cap. Two rounds without material progress may end early; uncertainty can remain.') });
        const pythonLabel = budgetDetails.createEl('label');
        const python = pythonLabel.createEl('input', { attr: { type: 'checkbox' } });
        pythonLabel.createSpan({ text: i18nT('Allow sandboxed Python tests on selected source snapshots') });
        const error = form.createEl('p', { cls: 'marginalia-research-error', attr: { role: 'alert' } });
        const start = form.createEl('button', { text: this.hooks ? i18nT('Start in background') : i18nT('Start research'), cls: 'mod-cta', attr: { type: 'button' } });
        start.onclick = async () => {
            start.disabled = true;
            error.setText(i18nT('Capturing source snapshots…'));
            try {
                for (const [key, input] of inputs)
                    (limits as unknown as Record<string, unknown>)[key] = Number(input.value);
                limits.python = python.checked;
                limits.researchTools = [...selectedTools];
                const families = choices.map(c => ({ providerId: c.provider.value, model: c.model.value.trim(), family: c.family.value.trim().toLowerCase() }));
                const t = await this.service.create(project.value.trim(), question.value.trim(), families, limits, [...selectedSources], this.linked);
                if (this.hooks) {
                    this.settings.researchFamilies = families;
                    await this.hooks.saveSettings().catch(() => undefined);
                    this.hooks.startInBackground(t.id);
                    this.close();
                    return;
                }
                this.selected = t.id;
                select.createEl('option', { text: i18nT(t.question.slice(0, 70)), value: t.id });
                select.value = t.id;
                form.classList.add('marginalia-hidden');
                controls.classList.remove('marginalia-hidden');
                this.launch();
            }
            catch (err) {
                error.setText(err instanceof Error ? i18nT(err.message) : i18nT(String(err)));
            }
            finally {
                start.disabled = false;
            }
        };
        const controls = this.contentEl.createDiv({ cls: 'marginalia-research-controls' });
        controls.classList.toggle('marginalia-hidden', !this.selected);
        if (this.selected)
            form.classList.add('marginalia-hidden');
        this.button(controls, i18nT('Pause'), () => this.service.engine.pause(this.selected));
        this.button(controls, i18nT('Resume'), () => this.hooks ? this.hooks.startInBackground(this.selected) : this.launch());
        this.button(controls, i18nT('Change available models'), () => this.changeFamilies());
        this.button(controls, i18nT('Stop'), () => this.service.engine.pause(this.selected, true));
        this.button(controls, i18nT('Export report and record'), () => void this.export());
        const filter = controls.createEl('select', { attr: { 'aria-label': i18nT('Research records') } });
        for (const [value, label] of [['report', i18nT('Findings')], ['challenge', i18nT('Challenges and responses')], ['evidence', i18nT('Evidence and sources')], ['discovery', i18nT('Discoveries and hypotheses')], ['branch', i18nT('Proposed branches')], ['gap', i18nT('Unresolved questions')], ['history', i18nT('Report versions and changes')], ['tasks', i18nT('Agent activity')], ['all', i18nT('Shared forum')]])
            filter.createEl('option', { text: i18nT(label), value });
        filter.value = this.filter;
        filter.onchange = () => { this.filter = filter.value; this.signature = ''; this.refresh(); };
        this.button(controls, i18nT('Add human challenge or note'), () => this.annotate());
        this.button(controls, i18nT('Delete investigation'), () => this.deleteInvestigation());
        this.progress = this.contentEl.createDiv({ cls: 'marginalia-research-progress', attr: { role: 'status', 'aria-live': 'polite' } });
        this.ledger = this.contentEl.createDiv({ cls: 'marginalia-research-ledger' });
        this.refresh();
        this.timer = setInterval(() => this.refresh(), 1000);
    }
    private field(parent: HTMLElement, label: string, tag: 'input'): HTMLInputElement;
    private field(parent: HTMLElement, label: string, tag: 'textarea'): HTMLTextAreaElement;
    private field(parent: HTMLElement, label: string, tag: 'input' | 'textarea'): HTMLInputElement | HTMLTextAreaElement { const row = parent.createDiv({ cls: 'marginalia-research-field' }); const id = `research-${Math.random().toString(36).slice(2)}`; row.createEl('label', { text: i18nT(label), attr: { for: id } }); return row.createEl(tag, { attr: { id } }); }
    private button(parent: HTMLElement, text: string, fn: () => void): void { const b = parent.createEl('button', { text, attr: { type: 'button' } }); b.onclick = () => { try {
        fn();
        this.signature = '';
        this.refresh();
    }
    catch (err) {
        new Notice(err instanceof Error ? i18nT(err.message) : i18nT(String(err)));
    } }; }
    private launch(): void { void this.service.engine.start(this.selected).then(() => { this.signature = ''; this.refresh(); }).catch(err => new Notice(err instanceof Error ? i18nT(err.message) : i18nT(String(err)))); this.refresh(); }
    private refresh(): void {
        if (!this.selected) {
            this.progress.setText(i18nT('Enter a question and choose the sources to investigate.'));
            this.ledger.empty();
            return;
        }
        const forum = this.service.forum, t = forum.thread(this.selected), items = forum.items(t.id), tasks = forum.tasks(t.id);
        this.progress.setText(i18nT("{0} · {1} · round {2} · {3} completed tasks\n{4}\nOutcome: {5} · Evidence assessment: {6}", t.status, t.phase, t.round, tasks.filter(t => t.status === 'done').length, this.service.activity.get(t.id) || t.stopReason || 'Ready to continue.', t.outcome, t.epistemic?.toLowerCase().replace(/_/g, ' ') ?? 'unknown'));
        const signature = JSON.stringify([items.map(i => [i.id, i.status, i.sealed]), tasks.map(t => [t.id, t.status, t.error]), this.filter]);
        if (signature === this.signature)
            return;
        this.signature = signature;
        const open = new Set(Array.from(this.ledger.querySelectorAll('details[open]')).map(e => e.getAttribute('data-id')));
        this.ledger.empty();
        if (this.filter === 'tasks') {
            for (const task of tasks) {
                const card = this.ledger.createDiv({ cls: 'marginalia-research-card' });
                card.createEl('h3', { text: `${task.family} · ${task.phase} · ${task.status}` });
                card.createEl('p', { text: i18nT("Round {0}, {1} invocation(s)", task.round, task.attempts) });
                if (task.error)
                    card.createEl('p', { text: i18nT(task.error), cls: 'marginalia-research-error' });
                const details = card.createEl('details');
                details.createEl('summary', { text: i18nT('Assigned context') });
                details.createEl('pre', { text: i18nT(task.prompt) });
            }
            return;
        }
        if (this.filter === 'history') {
            const changes = forum.changes(t.id) as {
                type: string;
                payload: unknown;
                created: string;
            }[];
            for (const e of changes.filter(e => ['round_metrics', 'workflow'].includes(e.type)))
                this.ledger.createEl('p', { text: `${e.created}: ${JSON.stringify(e.payload)}` });
            for (const f of t.families) {
                const reports = items.filter(i => i.kind === 'report' && i.author === f.family && ['research', 'revise'].includes(i.phase));
                for (let n = 1; n < reports.length; n++) {
                    const card = this.ledger.createEl('details');
                    card.createEl('summary', { text: i18nT("{0}: round {1} → {2} · {3}", f.family, reports[n - 1].round, reports[n].round, String(reports[n].data.change)) });
                    const diff = card.createEl('pre');
                    for (const op of diffText(reports[n - 1].text, reports[n].text))
                        diff.createEl(op.type === 'insert' ? 'ins' : op.type === 'delete' ? 'del' : 'span', { text: i18nT(op.text) });
                }
            }
            return;
        }
        let shown = items;
        if (this.filter === 'report')
            shown = t.families.flatMap(f => items.filter(i => i.kind === 'report' && i.author === f.family && ['research', 'revise'].includes(i.phase)).slice(-1));
        if (this.filter === 'challenge')
            shown = items.filter(i => i.kind === 'challenge');
        if (this.filter === 'evidence') {
            const seen = new Set<string>();
            shown = items.filter(i => { if (i.kind === 'source')
                return true; if (i.kind !== 'evidence')
                return false; const key = String(i.data.independenceKey); if (seen.has(key))
                return false; seen.add(key); return true; });
        }
        if (this.filter === 'discovery')
            shown = items.filter(i => i.kind === 'discovery' || i.kind === 'hypothesis');
        if (this.filter === 'branch' || this.filter === 'gap')
            shown = items.filter(i => i.kind === this.filter);
        if (!shown.length)
            this.ledger.createEl('p', { text: this.filter === 'report' ? i18nT('No findings yet. Completed submissions appear here as tasks settle.') : i18nT('No records in this section yet. The absence of a finding does not prove that none exists.') });
        for (const item of shown) {
            const card = this.ledger.createDiv({ cls: `marginalia-research-card${item.kind === 'discovery' ? ' is-discovery' : ''}` });
            card.createEl('h3', { text: `${item.kind} · ${item.author} · ${item.status}${item.sealed ? '' : ' · unsealed'}` });
            card.createEl('small', { text: i18nT("{0} · round {1}", item.created, item.round) });
            card.createEl('p', { text: i18nT(item.text) });
            if (typeof item.data.thesis === 'string' && item.data.thesis !== item.text)
                card.createEl('p', { text: i18nT(item.data.thesis) });
            if (item.kind === 'claim') card.createEl('p', { text: i18nT("Basis: {0} · Claim support (agent assessment): {1}", toText(item.data.basis ?? 'not recorded').replace(/_/g, ' '), toText(item.data.support_status ?? 'unverified').replace(/_/g, ' ')) });
            if (item.kind === 'report')
                card.createEl('p', { text: i18nT("Model assessment: {0} · {1}", String(item.data.epistemic), String(item.data.limitations)) });
            const details = card.createEl('details', { attr: { 'data-id': item.id } });
            details.open = open.has(item.id);
            details.createEl('summary', { text: item.kind === 'source' ? i18nT('Read immutable source snapshot') : i18nT('Evidence, reasoning and provenance') });
            if (item.kind === 'source') {
                details.createEl('pre', { text: i18nT(String(item.data.content)) });
                if (typeof item.data.originalPath === 'string') this.button(details, i18nT('Open current source file'), () => { const file = this.app.metadataCache.getFirstLinkpathDest(String(item.data.originalPath), ''); if (file) void openFileInWorkArea(this.app, file); else new Notice(i18nT('This file is no longer in the vault.')); });
                if (item.data.provenance === 'agent-submitted') details.createEl('p', { text: i18nT("Connector passage submitted by an agent; remote content has not been independently verified. Source: {0}. Query: {1}. Tool: {2}.", String(item.data.url), String(item.data.query), String(item.data.tool)) });
            }
            else
                details.createEl('pre', { text: i18nT(JSON.stringify(Object.fromEntries(Object.entries(item.data).filter(([key]) => key !== 'submissionDigest')), null, 2)) });
            for (const ref of item.refs) {
                const related = items.find(i => i.id === ref);
                if (related) {
                    const sub = details.createEl('details');
                    sub.createEl('summary', { text: `${related.kind}: ${related.text.slice(0, 100)}` });
                    sub.createEl('pre', { text: related.kind === 'source' ? i18nT(String(related.data.content)) : `${related.text}\n${JSON.stringify(related.data, null, 2)}` });
                }
            }
            if (item.kind === 'challenge')
                for (const reply of items.filter(i => (i.kind === 'response' && i.data.challenge === item.id) || (i.kind === 'judgment' && i.data.target === item.id))) {
                    const replyEl = card.createDiv({ cls: 'marginalia-research-reply' });
                    replyEl.createEl('strong', { text: `${reply.kind} · ${reply.author} · ${String(reply.data.decision)}` });
                    replyEl.createEl('p', { text: i18nT(reply.text) });
                    replyEl.createEl('p', { text: i18nT(String(reply.data.justification)) });
                }
            if (item.kind === 'claim') card.createEl('p', { text: i18nT("Basis: {0} · Claim support (agent assessment): {1}", toText(item.data.basis ?? 'not recorded').replace(/_/g, ' '), toText(item.data.support_status ?? 'unverified').replace(/_/g, ' ')) });
            if (item.kind === 'report')
                this.button(card, i18nT('Approve these findings'), () => { this.service.forum.setStatus(t.id, item.id, 'HUMAN_APPROVED', i18nT('Explicitly approved by the vault user. Model and source verification statuses are retained separately.')); });
            if (item.kind === 'branch')
                this.button(card, i18nT('Start linked investigation'), () => { const question = String(item.data.question); this.close(); new ResearchModal(this.app, this.service, this.settings, { question, parentThread: t.id, branch: item.id }, this.hooks && { ...this.hooks, openThread: undefined }).open(); });
        }
    }
    private annotate(): void {
        const modal = new Modal(this.app);
        modal.contentEl.createEl('h2', { text: i18nT('Human challenge or note') });
        modal.contentEl.createEl('p', { text: i18nT('Your contribution enters the ledger as unverified information. A challenge retains its original resolution criteria and can be answered in remaining research rounds.') });
        const target = modal.contentEl.createEl('select', { attr: { 'aria-label': i18nT('Finding to challenge') } });
        target.createEl('option', { text: i18nT('General note'), value: '' });
        for (const i of this.service.forum.items(this.selected).filter(i => ['claim', 'hypothesis', 'discovery'].includes(i.kind) && i.status !== 'SUPERSEDED'))
            target.createEl('option', { text: `${i.author}: ${i.text.slice(0, 100)}`, value: i.id });
        const input = modal.contentEl.createEl('textarea', { attr: { rows: '4', 'aria-label': i18nT('Human objection or note') } });
        const criteria = this.field(modal.contentEl, i18nT('What would resolve this objection?'), 'input');
        this.button(modal.contentEl, i18nT('Save contribution'), () => {
            if (!input.value.trim())
                throw new Error(i18nT('Write a specific objection or note.'));
            if (target.value && !criteria.value.trim())
                throw new Error(i18nT('State a fixed resolution standard.'));
            const item = this.service.forum.add(this.selected, target.value ? 'challenge' : 'annotation', input.value, target.value ? { target: target.value, criteria: criteria.value, severity: 'material', objectionType: 'human challenge', actionable: true, investigation: criteria.value, epistemic: 'UNVERIFIED', origin: 'human' } : { epistemic: 'UNVERIFIED', origin: 'human' }, target.value ? [target.value] : []);
            if (target.value)
                this.service.forum.setStatus(this.selected, item.id, 'OPEN', i18nT('Human challenge; criteria fixed and attribution retained.'));
            modal.close();
        });
        modal.open();
    }
    private changeFamilies(): void {
        const t = this.service.forum.thread(this.selected);
        if (this.service.engine.isRunning(t.id))
            throw new Error(i18nT('Pause before changing available families.'));
        const modal = new Modal(this.app);
        modal.contentEl.createEl('h2', { text: i18nT('Remove an unavailable model') });
        modal.contentEl.createEl('p', { text: i18nT('Completed findings stay in the ledger. Removing a model reduces review coverage. One model family cannot establish cross-family verification.') });
        const select = modal.contentEl.createEl('select', { attr: { 'aria-label': i18nT('Unavailable family') } });
        for (const f of t.families)
            select.createEl('option', { text: i18nT(f.family), value: f.family });
        this.button(modal.contentEl, i18nT('Remove selected model'), () => { this.service.forum.disableFamily(t.id, select.value, i18nT('User changed available research models.')); modal.close(); });
        modal.open();
    }
    private deleteInvestigation(): void {
        const id = this.selected;
        if (this.service.engine.isRunning(id))
            throw new Error(i18nT('Stop or pause the investigation before deleting it.'));
        const modal = new Modal(this.app);
        modal.contentEl.createEl('h2', { text: i18nT('Delete this investigation?') });
        modal.contentEl.createEl('p', { text: i18nT('This removes the forum, source snapshots and execution history from the research database. Original files and exported copies remain in your vault. This cannot be undone.') });
        this.button(modal.contentEl, i18nT('Delete research record'), () => { this.service.forum.deleteThread(id, i18nT('Explicit user deletion in research interface')); modal.close(); this.close(); new ResearchModal(this.app, this.service, this.settings, undefined, this.hooks && { ...this.hooks, openThread: undefined }).open(); });
        this.button(modal.contentEl, i18nT('Keep it'), () => modal.close());
        modal.open();
    }
    private async export(): Promise<void> { try {
        const folder = MARGINALIA_FOLDERS.research;
        await ensureVaultFolder(this.app, folder);
        const base = `${folder}/${this.selected}-${Date.now()}`;
        await this.app.vault.create(`${base}.md`, researchReport(this.service.forum, this.selected));
        await this.app.vault.create(`${base}.json`, JSON.stringify(this.service.forum.export(this.selected), null, 2));
        new Notice(i18nT("Saved report and full research record in {0}.", folder));
    }
    catch (err) {
        new Notice(i18nT("Export failed: {0}", err instanceof Error ? err.message : String(err)));
    } }
    onClose(): void { if (this.timer)
        clearInterval(this.timer); this.contentEl.empty(); }
}
