import { toText } from '../services/toText';
import { researchProviders } from '../agent/workProviders';
import { agentTeamSettings } from '../agent/team';
import { App, FileSystemAdapter, FuzzySuggestModal, Modal, Notice, TFolder } from 'obsidian';
import { remote, shell } from 'electron';
import { readdirSync } from 'fs';
import * as path from 'path';
import { MARGINALIA_FOLDERS, ensureVaultFolder } from '../services/vaultLayout';
import { DEFAULT_LIMITS, type Limits } from './forum';
import type { ResearchService } from './service';
import { SOURCE_EXTENSIONS, isResearchCapable, researchLineage } from './config';
import { MODEL_NAMES_AS_OF, describeModel, familyName, modelOptionLabel, modelTier, suggestLineup } from './modelInfo';
import { listSubscriptionModels } from '../agent/subscriptionModels';
import { resolveAgentPaths } from '../agent/agentPaths';
import { diffText } from '../services/textDiff';
import { researchReport } from './report';
import type { MarginaliaSettings } from '../types';
import { t as i18nT } from '../i18n/t';
import { hasProFeature, isFreeEdition } from '../license/gate';
import { openFileInWorkArea } from '../ui/previewPlacement';
import { ACTIVE_PROJECT_KEY, listProjects, projectFolder } from '../services/projects';
import { loadDeviceValue } from '../services/habitsStore';
import { NewProjectModal } from '../ui/projectModal';
/** The service accepts one to this many source files. */
const MAX_RESEARCH_SOURCES = 100;
/** Supported files in a folder on this computer, skipping hidden entries and links; stops at the source limit. */
function supportedFilesIn(root: string): string[] {
    const found: string[] = [], queue = [root];
    let visited = 0;
    while (queue.length && found.length < MAX_RESEARCH_SOURCES && visited < 20000) {
        const dir = queue.shift() as string;
        let entries;
        try { entries = readdirSync(dir, { withFileTypes: true }); }
        catch { continue; }
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            visited++;
            if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) queue.push(full);
            else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name).slice(1).toLowerCase())) found.push(full);
            if (found.length >= MAX_RESEARCH_SOURCES) break;
        }
    }
    return found;
}
class VaultFolderPicker extends FuzzySuggestModal<TFolder> {
    constructor(app: App, private pick: (folder: TFolder) => void) { super(app); this.setPlaceholder(i18nT('Choose a vault folder')); }
    getItems(): TFolder[] { return this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && !f.path.split('/').some(p => p.startsWith('.'))); }
    getItemText(folder: TFolder): string { return folder.isRoot() ? i18nT('Whole vault') : folder.path; }
    onChooseItem(folder: TFolder): void { this.pick(folder); }
}
export type ResearchLink = { question: string; parentThread: string; branch: string };
export type ResearchHooks = {
    /** Starts the run outside this window, so closing it changes nothing. */
    startInBackground: (thread: string) => void;
    saveSettings: () => Promise<void>;
    /** Opens one forum topic in the preview pane. */
    showForum?: (topic: string) => void;
    openThread?: string;
};
/** Where research is drawn: a pane in the work area, or a pop-up window. */
interface ResearchHost {
    close(): void;
    /** Draws research again in the same place: a new or linked investigation, or one thread. */
    reopen(linked?: ResearchLink, openThread?: string): void;
}
class ResearchPanel {
    contentEl!: HTMLElement;
    private host!: ResearchHost;
    private selected = '';
    private filter = 'report';
    private timer: ReturnType<typeof setInterval> | undefined;
    private signature = '';
    private ledger!: HTMLElement;
    private progress!: HTMLElement;
    constructor(private app: App, private service: ResearchService, private settings: MarginaliaSettings, private linked?: ResearchLink, private hooks?: ResearchHooks) { }
    mount(contentEl: HTMLElement, host: ResearchHost): void {
        this.contentEl = contentEl;
        this.host = host;
        this.onOpen();
    }
    private onOpen(): void {
        this.contentEl.addClass('marginalia-research');
        this.contentEl.createEl('h2', { text: i18nT('Agentic research') });
        this.contentEl.createEl('p', { cls: 'marginalia-research-lede', text: i18nT('Ask a question. Several AI models read your files, challenge each other’s findings, and hand you a report you can check. Your chosen files are sent to the models you pick.') });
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
        const stepCard = (parent: HTMLElement, number: string, title: string, hint: string): HTMLElement => {
            const card = parent.createDiv({ cls: 'marginalia-research-step' });
            const head = card.createDiv({ cls: 'marginalia-research-step-head' });
            head.createSpan({ cls: 'marginalia-research-step-number', text: i18nT(number) });
            const titles = head.createDiv();
            titles.createEl('h3', { text: i18nT(title) });
            if (hint) titles.createEl('p', { cls: 'marginalia-research-step-hint', text: i18nT(hint) });
            return card;
        };
        const past = this.service.forum.list();
        const refillRow = form.createDiv({ cls: 'marginalia-research-refill' });
        const refillSelect = refillRow.createEl('select', { attr: { 'aria-label': i18nT('Start from a previous investigation') } });
        refillSelect.createEl('option', { text: i18nT('Start from a previous investigation…'), value: '' });
        for (const t of past) refillSelect.createEl('option', { text: `${t.project}: ${t.question.slice(0, 70)}`, value: t.id });
        refillRow.toggleClass('marginalia-hidden', !past.length);
        const step1 = stepCard(form, '1', i18nT('What do you want to find out?'), i18nT('Ask it the way you would ask a colleague. Name the people, place and time you care about.'));
        const question = this.field(step1, '', 'textarea');
        question.setAttribute('rows', '4');
        question.setAttribute('aria-label', i18nT('Research question'));
        question.setAttribute('placeholder', i18nT('Example: How did the city respond the last time residents criticized the budget, and what did the record show?'));
        question.value = this.linked?.question ?? '';
        const projectRow = step1.createDiv({ cls: 'marginalia-research-project-row' });
        projectRow.createSpan({ cls: 'marginalia-research-project-label', text: i18nT('Project') });
        const project = projectRow.createEl('select', { attr: { 'aria-label': i18nT('Project') } });
        const NEW_PROJECT = '__new__';
        const fillProjects = (pick?: string) => {
            project.empty();
            project.createEl('option', { text: i18nT(this.app.vault.getName()), value: this.app.vault.getName() });
            for (const name of listProjects(this.app)) project.createEl('option', { text: i18nT(name), value: name });
            project.createEl('option', { text: i18nT('+ New project…'), value: NEW_PROJECT });
            if (pick) project.value = pick;
        };
        const activeProject = loadDeviceValue(this.app, ACTIVE_PROJECT_KEY);
        fillProjects(typeof activeProject === 'string' && listProjects(this.app).includes(activeProject) ? activeProject : undefined);
        let lastProject = project.value;
        project.onchange = () => {
            if (project.value !== NEW_PROJECT) { lastProject = project.value; return; }
            project.value = lastProject;
            new NewProjectModal(this.app, (name) => { fillProjects(name); lastProject = name; }).open();
        };
        const useProjectFiles = projectRow.createEl('button', { text: i18nT('+ Use this project’s files'), attr: { type: 'button', title: i18nT('Add every document in the project folder as a source') } });
        useProjectFiles.onclick = (e) => {
            e.preventDefault();
            const folder = this.app.vault.getAbstractFileByPath(projectFolder(project.value));
            if (folder instanceof TFolder) addVaultFolder(folder);
            else new Notice(i18nT('This project has no folder yet. Use Browse to pick files.'));
        };
        const step2 = stepCard(form, '2', i18nT('What should it read?'), i18nT('Add the documents, notes and data files to start from. The models can read them in pieces, so large files are fine.'));
        const sourceSummary = step2.createDiv({ cls: 'marginalia-research-count' });
        const sourceDetails = step2.createDiv({ cls: 'marginalia-research-sourcebox' });
        const kinds = sourceDetails.createEl('details', { cls: 'marginalia-research-quiet' });
        kinds.createEl('summary', { text: i18nT('What kinds of files work?') });
        kinds.createEl('p', { cls: 'marginalia-research-source-hint', text: i18nT('Word, PowerPoint, Excel, email, PDF, web pages, notes and data files all work. Scanned PDFs need text recognition first. The research keeps its own copy of each file, so later edits do not change it.') });
        const selectedSources = new Set<string>();
        const files = this.app.vault.getFiles().filter(f => SOURCE_EXTENSIONS.has(f.extension.toLowerCase()) && !f.path.split('/').some(p => p.startsWith('.'))).sort((a, b) => a.path.localeCompare(b.path));
        const actions = sourceDetails.createDiv({ cls: 'marginalia-research-source-actions' });
        const chosenList = sourceDetails.createDiv({ cls: 'marginalia-research-chosen' });
        const pickDetails = sourceDetails.createEl('details', { cls: 'marginalia-research-pick' });
        pickDetails.createEl('summary', { text: i18nT('Or tick individual files from this vault') });
        const search = pickDetails.createEl('input', { attr: { type: 'search', placeholder: i18nT('Filter source files'), 'aria-label': i18nT('Filter source files') } });
        const sourceList = pickDetails.createDiv({ cls: 'marginalia-research-sources' });
        const renderChosen = () => {
            chosenList.empty();
            sourceSummary.setText(selectedSources.size ? i18nT('Choose sources ({0} selected)', String(selectedSources.size)) : '');
            if (!selectedSources.size) { chosenList.createEl('p', { cls: 'marginalia-research-source-hint', text: i18nT('No sources selected yet.') }); return; }
            for (const source of selectedSources) {
                const row = chosenList.createDiv({ cls: 'marginalia-research-chosen-row' });
                row.createSpan({ text: path.isAbsolute(source) ? i18nT('{0} (on this computer)', source) : i18nT(source) });
                const remove = row.createEl('button', { text: '×', attr: { 'aria-label': i18nT('Remove {0}', source), title: i18nT('Remove') } });
                remove.onclick = (e) => { e.preventDefault(); selectedSources.delete(source); renderChosen(); renderSources(); };
            }
        };
        const renderSources = () => { sourceList.empty(); const matching = files.filter(f => f.path.toLowerCase().includes(search.value.toLowerCase())); for (const f of matching.slice(0, 150)) {
            const label = sourceList.createEl('label');
            const check = label.createEl('input', { attr: { type: 'checkbox' } });
            check.checked = selectedSources.has(f.path);
            label.createSpan({ text: i18nT(f.path) });
            check.onchange = () => { if (check.checked) { if (!addSources([f.path])) check.checked = false; } else { selectedSources.delete(f.path); renderChosen(); } };
        } if (matching.length > 150)
            sourceList.createEl('p', { text: i18nT('Filter to see more files. Your selected files remain selected.') }); };
        /** Adds paths up to the 100-source limit; returns false when nothing could be added. */
        const addSources = (paths: string[]): boolean => {
            let added = 0, left = 0;
            for (const p of paths) {
                if (selectedSources.has(p)) continue;
                if (selectedSources.size >= MAX_RESEARCH_SOURCES) { left++; continue; }
                selectedSources.add(p); added++;
            }
            if (left) new Notice(i18nT('An investigation can use up to {0} sources. {1} were not added.', String(MAX_RESEARCH_SOURCES), String(left)));
            else if (!added && paths.length) new Notice(i18nT('Those sources are already selected.'));
            renderChosen(); renderSources();
            return added > 0;
        };
        const vaultBase = this.app.vault.adapter instanceof FileSystemAdapter ? this.app.vault.adapter.getBasePath() : '';
        /** A computer file inside this vault is kept as a vault source. */
        const toSourcePath = (full: string): string => {
            const rel = vaultBase ? path.relative(vaultBase, full) : '';
            return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : full;
        };
        const addVaultFolder = (folder: TFolder) => {
            const prefix = folder.isRoot() ? '' : `${folder.path}/`;
            const inside = files.filter(f => f.path.startsWith(prefix)).map(f => f.path);
            if (!inside.length) { new Notice(i18nT('{0} has no supported documents or data files.', folder.isRoot() ? this.app.vault.getName() : folder.path)); return; }
            addSources(inside);
        };
        const addFromComputer = async (folder: boolean) => {
            if (!remote?.dialog) { new Notice(i18nT('This computer’s file picker is not available here. Tick files in this vault instead.')); return; }
            try {
                const result = await remote.dialog.showOpenDialog(folder
                    ? { title: i18nT('Choose a folder'), properties: ['openDirectory'] }
                    : { title: i18nT('Choose documents'), properties: ['openFile', 'multiSelections'], filters: [{ name: i18nT('Supported documents and data files'), extensions: [...SOURCE_EXTENSIONS] }] });
                if (result.canceled || !result.filePaths.length) return;
                const chosen = folder ? supportedFilesIn(result.filePaths[0]) : result.filePaths.filter(p => SOURCE_EXTENSIONS.has(path.extname(p).slice(1).toLowerCase()));
                if (!chosen.length) { new Notice(folder ? i18nT('{0} has no supported documents or data files.', result.filePaths[0]) : i18nT('Choose documents or data files.')); return; }
                addSources(chosen.map(toSourcePath));
            }
            catch (err) { new Notice(i18nT('Could not open the picker: {0}', (err as Error).message)); }
        };
        const actionButton = (text: string, onClick: () => void) => { const b = actions.createEl('button', { text }); b.onclick = (e) => { e.preventDefault(); onClick(); }; };
        actionButton(i18nT('Browse this vault…'), () => new VaultFolderPicker(this.app, addVaultFolder).open());
        actionButton(i18nT('+ Add files…'), () => void addFromComputer(false));
        actionButton(i18nT('Browse a folder on this computer…'), () => void addFromComputer(true));
        search.oninput = renderSources;
        renderChosen();
        renderSources();
        if (!hasProFeature('research_deep'))
            form.createEl('p', { cls: 'marginalia-pro-note', text: isFreeEdition()
                ? i18nT('Marginalia Free runs one full round and starts the second, then pauses. To continue with responses, verification and further rounds, install the Pro files and add a Pro key.')
                : i18nT('Without a Pro key, research runs one full round and starts the second, then pauses. Paste a Pro license key in Settings → License to continue with responses, verification and further rounds.') });
        const step3 = stepCard(form, '3', i18nT('Which AI models should do the research?'), i18nT('Use two or more from different companies so they check each other’s work. Not sure? Press Suggest models for me.'));
        const familyList = step3.createDiv({ cls: 'marginalia-research-families' });
        const familyWarning = step3.createEl('p', { cls: 'marginalia-research-model-warning' });
        const modelNotes = step3.createEl('details', { cls: 'marginalia-research-quiet' });
        modelNotes.createEl('summary', { text: i18nT('About these model names') });
        modelNotes.createEl('p', { cls: 'marginalia-research-model-info', text: i18nT('Model descriptions follow each maker’s own model list as of {0}. Names describe a model’s place in its maker’s line-up, not a ranking across makers.', MODEL_NAMES_AS_OF) });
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
        // Models to offer per runtime. Claude Code's aliases are fixed; Codex's list comes from the
        // signed-in Codex app once, and falls back to the configured model if that fails.
        const OTHER = '__other__';
        const codexModels: string[] = [];
        const refreshers: (() => void)[] = [];
        let codexLoading: Promise<void> | undefined;
        const modelsFor = (providerId: string): string[] => {
            const p = providers.find(x => x.id === providerId);
            if (!p) return [];
            const configured = p.models.filter(m => isResearchCapable(m) && m !== 'default');
            const listed = providerId === 'marginalia-claude-cli' ? ['opus', 'sonnet', 'haiku', 'claude-fable-5-2'] : providerId === 'marginalia-codex-cli' ? codexModels : [];
            const all = [...new Set([...listed, ...configured])];
            return p.runtime ? [...all, 'default'] : all;
        };
        const loadCodexModels = () => {
            if (codexLoading || !providers.some(p => p.id === 'marginalia-codex-cli')) return;
            const runtime = this.settings.agentRuntime;
            codexLoading = listSubscriptionModels('codex', runtime?.codexPathOverride ?? '', { apiKey: runtime?.codexApiKey, pluginDir: resolveAgentPaths(this.app).pluginDir })
                .then(list => { codexModels.push(...list.map(m => m.id).filter(isResearchCapable)); refreshers.forEach(r => r()); })
                .catch(() => { /* Keep the configured model; Codex may not be signed in. */ });
        };
        const updateWarning = () => {
            const seen = new Map<string, number>();
            for (const c of choices) {
                const lineage = researchLineage(c.provider.value, c.model.value.trim());
                if (lineage !== 'unknown') seen.set(lineage, (seen.get(lineage) ?? 0) + 1);
            }
            const repeated = [...seen.entries()].filter(([, n]) => n > 1).map(([f]) => familyName('', f));
            familyWarning.setText(repeated.length
                ? i18nT('More than one {0} model: they can compare findings but are not an independent check. Add a model from another family for that.', repeated.join(', '))
                : choices.length === 1 ? i18nT('Tip: add a model from a different family so findings are checked independently.') : '');
        };
        const addFamily = (initial?: { providerId: string; model: string; family?: string }) => {
            if (choices.length >= 8)
                return;
            const modelNumber = nextModelNumber++;
            const row = familyList.createDiv({ cls: 'marginalia-research-family' });
            const provider = row.createEl('select', { attr: { 'aria-label': i18nT('Research runtime') } });
            for (const p of providers) provider.createEl('option', { text: p.runtime ? i18nT(p.displayName) : i18nT("OpenCode · {0}", p.displayName || p.id), value: p.id });
            if (initial && available(initial)) provider.value = initial.providerId;
            else if (choices.length === 0 && providers.some(p => p.id === this.settings.primaryProviderId)) provider.value = this.settings.primaryProviderId;
            const modelCell = row.createDiv({ cls: 'marginalia-research-model-cell' });
            const picker = modelCell.createEl('select', { attr: { 'aria-label': i18nT('Research model') } });
            const model = modelCell.createEl('input', { attr: { 'aria-label': i18nT('Other model ID'), placeholder: i18nT('Model ID') } });
            const suggestions = step3.createEl('datalist');
            const listId = `marginalia-research-models-${modelNumber}-${Date.now()}`;
            suggestions.id = listId;
            model.setAttribute('list', listId);
            const family = row.createEl('input', { attr: { placeholder: i18nT('Name'), 'aria-label': i18nT('Research model name') } });
            const info = row.createEl('p', { cls: 'marginalia-research-model-info' });
            const selected = () => providers.find(p => p.id === provider.value)!;
            const suggestedName = () => `${selected().runtime || researchLineage(provider.value, model.value)}-${modelNumber}`;
            let nameEdited = Boolean(initial?.family);
            const showModel = () => {
                const other = picker.value === OTHER;
                model.toggleClass('marginalia-hidden', !other);
                if (!other) model.value = picker.value;
                info.setText(model.value.trim() ? i18nT(describeModel(provider.value, model.value.trim())) : i18nT('Type the model ID your provider uses.'));
                if (!nameEdited) family.value = suggestedName();
                updateWarning();
            };
            // Rebuild the dropdown, keeping the current model (listed or typed).
            const fillPicker = (want: string) => {
                picker.empty();
                const options = modelsFor(provider.value);
                for (const m of options) picker.createEl('option', { text: i18nT(modelOptionLabel(m)), value: m });
                picker.createEl('option', { text: i18nT('Other model ID…'), value: OTHER });
                suggestions.empty();
                for (const m of selected().models.filter(isResearchCapable)) suggestions.createEl('option', { value: m });
                picker.value = options.includes(want) ? want : want ? OTHER : (options[0] ?? OTHER);
                if (picker.value === OTHER) model.value = want;
                showModel();
            };
            const preferred = () => modelsFor(provider.value).find(m => modelTier(m) === 'balanced') ?? selected().models.find(isResearchCapable) ?? modelsFor(provider.value)[0] ?? '';
            fillPicker(initial && available(initial) ? initial.model : preferred());
            if (initial?.family) family.value = initial.family;
            if (provider.value === 'marginalia-codex-cli') loadCodexModels();
            const refresh = () => { if (provider.value === 'marginalia-codex-cli') fillPicker(model.value.trim()); };
            refreshers.push(refresh);
            provider.onchange = () => { if (provider.value === 'marginalia-codex-cli') loadCodexModels(); fillPicker(preferred()); };
            picker.onchange = showModel;
            model.oninput = showModel;
            family.oninput = () => { nameEdited = true; };
            const entry = { provider, model, family, row, suggestions };
            choices.push(entry);
            const remove = row.createEl('button', { text: i18nT('Remove'), attr: { type: 'button' } });
            remove.onclick = () => { choices.splice(choices.indexOf(entry), 1); refreshers.splice(refreshers.indexOf(refresh), 1); row.remove(); suggestions.remove(); updateWarning(); };
            updateWarning();
        };
        if (!providers.length)
            step3.createEl('p', { cls: 'marginalia-research-error', text: i18nT('No research runtimes are available. Set up Claude Code, Codex, or a provider in Settings first.') });
        // Last lineup first, then the chat's main model: never a guess from an alphabetical list.
        const remembered = (this.settings.researchFamilies ?? []).filter(available);
        if (remembered.length)
            for (const f of remembered)
                addFamily(f);
        else if (providers.length)
            addFamily(available({ providerId: this.settings.primaryProviderId, model: this.settings.primaryModel }) ? { providerId: this.settings.primaryProviderId, model: this.settings.primaryModel } : undefined);
        const add = step3.createEl('button', { text: i18nT('+ Add another model'), attr: { type: 'button' } });
        add.onclick = () => addFamily();
        if (providers.length) this.button(step3, i18nT('Suggest models for me'), () => {
            const lineup = suggestLineup(providers.map(p => ({ id: p.id, models: modelsFor(p.id).filter(m => m !== 'default') })));
            if (!lineup.length) { new Notice(i18nT('No models to suggest yet. Add a provider in Settings.')); return; }
            familyList.empty(); for (const choice of choices) choice.suggestions.remove(); choices.splice(0); refreshers.splice(0);
            for (const pick of lineup) addFamily(pick);
            if (lineup.length === 1) new Notice(i18nT('Only one model family is set up, so findings will not be checked by an independent family. Add another provider in Settings for that.'));
        });
        const savedTeam = agentTeamSettings(this.settings);
        const team = savedTeam ? { ...savedTeam, agents: savedTeam.agents.filter(a => !a.purpose || a.purpose === 'research') } : undefined;
        if (team?.agents.length) this.button(step3, i18nT('Use research agent models'), () => {
            const valid = team.agents.filter(a => available(a));
            familyList.empty(); for (const choice of choices) choice.suggestions.remove(); choices.splice(0); refreshers.splice(0);
            for (const agent of valid) {
                if (choices.some(c => c.provider.value === agent.providerId && c.model.value === agent.model)) continue;
                addFamily({ providerId: agent.providerId, model: agent.model });
            }
            if (!choices.length) addFamily();
        });
        const permittedTools = [...new Set((team?.agents ?? []).flatMap(a => a.tools.filter(t => t.includes('_') && !/^(marginalia|research)_/.test(t))))];
        const selectedTools = new Set<string>();
        const step4 = form.createEl('details', { cls: 'marginalia-research-step marginalia-research-advanced' });
        step4.createEl('summary', { text: i18nT('Advanced options (optional)') });
        const toolsSection = step4.createEl('details');
        toolsSection.createEl('summary', { text: i18nT('Research connectors') });
        toolsSection.createEl('p', { text: i18nT('Choose which external tools every model in this investigation may use to search and retrieve sources. Source snapshots may be sent to these connectors. Your choice is saved with this investigation. Direct browsing and further delegation remain disabled.') });
        if (!permittedTools.length) toolsSection.createEl('p', { text: i18nT('Add research agents and permitted connector tools under Settings → Agent team to offer them here. Without research tools, choose source files above.') });
        for (const tool of permittedTools) {
            const label = toolsSection.createEl('label');
            const check = label.createEl('input', { attr: { type: 'checkbox' } });
            label.createSpan({ text: i18nT(tool) });
            check.onchange = () => { if (check.checked) selectedTools.add(tool); else selectedTools.delete(tool); };
        }
        const budgetDetails = step4.createEl('details');
        budgetDetails.createEl('summary', { text: i18nT('How long and how thorough') });
        const limits = { ...DEFAULT_LIMITS };
        const inputs = new Map<keyof Limits, HTMLInputElement>();
        for (const [key, label] of [['rounds', i18nT('Rounds of challenge and response')], ['concurrency', i18nT('Concurrent model tasks')], ['invocations', i18nT('Maximum model invocations')], ['minutes', i18nT('Active time budget (minutes)')], ['taskSeconds', i18nT('Task deadline (seconds)')], ['contextChars', i18nT('Context budget (characters)')], ['outputChars', i18nT('Output budget (characters)')], ['retries', i18nT('Retries per attempt')]] as [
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
        refillSelect.onchange = () => {
            const old = past.find(t => t.id === refillSelect.value);
            if (!old) return;
            question.value = old.question;
            fillProjects(old.project);
            if (project.value !== old.project) fillProjects();
            lastProject = project.value;
            selectedSources.clear();
            const paths = this.service.forum.items(old.id).filter(i => i.kind === 'source' && i.author === 'human').map(i => (typeof i.data.originalPath === 'string' ? i.data.originalPath : '')).filter(Boolean);
            addSources(paths.filter(p => path.isAbsolute(p) || this.app.vault.getAbstractFileByPath(p)));
            const missing = paths.length - selectedSources.size;
            familyList.empty(); for (const choice of choices) choice.suggestions.remove(); choices.splice(0); refreshers.splice(0);
            for (const f of old.families) if (available(f)) addFamily({ providerId: f.providerId, model: f.model, family: f.family });
            if (!choices.length) addFamily();
            renderChosen(); renderSources();
            new Notice(missing > 0 ? i18nT('Filled in from the earlier investigation. {0} of its files could not be found.', String(missing)) : i18nT('Filled in from the earlier investigation. Change anything you like, then start.'));
        };
        const error = form.createEl('p', { cls: 'marginalia-research-error', attr: { role: 'alert' } });
        const start = form.createEl('button', { text: this.hooks ? i18nT('Start research') : i18nT('Start research'), cls: 'mod-cta marginalia-research-start', attr: { type: 'button' } });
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
                    this.host.reopen(undefined, t.id);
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
        this.button(controls, i18nT('Open in the agent forum'), () => { const id = this.selected; void this.service.copyToForum(id).then(() => { if (this.hooks?.showForum) this.hooks.showForum(this.service.forumTopic(id)); else new Notice(i18nT('Open the chat, then choose More → Show research forum.')); }).catch(err => new Notice(i18nT('Could not open the forum: {0}', err instanceof Error ? err.message : String(err)))); });
        this.button(controls, i18nT('Export report and record'), () => void this.export());
        const filter = controls.createEl('select', { attr: { 'aria-label': i18nT('Research records') } });
        for (const [value, label] of [['report', i18nT('Findings')], ['challenge', i18nT('Challenges and responses')], ['evidence', i18nT('Evidence and sources')], ['discovery', i18nT('Discoveries and hypotheses')], ['branch', i18nT('Proposed branches')], ['gap', i18nT('Unresolved questions')], ['history', i18nT('Report versions and changes')], ['tasks', i18nT('Agent activity')], ['all', i18nT('Shared forum')]])
            filter.createEl('option', { text: i18nT(label), value });
        filter.value = this.filter;
        filter.onchange = () => { this.filter = filter.value; this.signature = ''; this.refresh(); };
        this.button(controls, i18nT('Add human challenge or note'), () => this.annotate());
        this.button(controls, i18nT('Start a new one from this'), () => { const id = this.selected; select.value = ''; this.selected = ''; form.classList.remove('marginalia-hidden'); controls.classList.add('marginalia-hidden'); refillSelect.value = id; refillSelect.onchange?.(new Event('change')); });
        const del = controls.createEl('button', { text: i18nT('Delete investigation'), cls: 'mod-warning', attr: { type: 'button' } });
        del.onclick = () => { try { this.deleteInvestigation(); } catch (err) { new Notice(err instanceof Error ? i18nT(err.message) : i18nT(String(err))); } };
        this.progress = this.contentEl.createDiv({ cls: 'marginalia-research-progress', attr: { role: 'status', 'aria-live': 'polite' } });
        this.ledger = this.contentEl.createDiv({ cls: 'marginalia-research-ledger' });
        this.refresh();
        this.timer = setInterval(() => this.refresh(), 1000);
    }
    private field(parent: HTMLElement, label: string, tag: 'input'): HTMLInputElement;
    private field(parent: HTMLElement, label: string, tag: 'textarea'): HTMLTextAreaElement;
    private field(parent: HTMLElement, label: string, tag: 'input' | 'textarea'): HTMLInputElement | HTMLTextAreaElement { const row = parent.createDiv({ cls: 'marginalia-research-field' }); const id = `research-${Math.random().toString(36).slice(2)}`; if (label) row.createEl('label', { text: i18nT(label), attr: { for: id } }); return row.createEl(tag, { attr: { id } }); }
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
                if (typeof item.data.originalPath === 'string' && path.isAbsolute(item.data.originalPath)) { const original = item.data.originalPath; this.button(details, i18nT('Open current source file'), () => { void shell.openPath(original).then(error => { if (error) new Notice(i18nT('Could not open {0}: {1}', original, error)); }); }); }
                else if (typeof item.data.originalPath === 'string') this.button(details, i18nT('Open current source file'), () => { const file = this.app.metadataCache.getFirstLinkpathDest(String(item.data.originalPath), ''); if (file) void openFileInWorkArea(this.app, file); else new Notice(i18nT('This file is no longer in the vault.')); });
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
                this.button(card, i18nT('Start linked investigation'), () => { this.host.reopen({ question: String(item.data.question), parentThread: t.id, branch: item.id }); });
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
        this.button(modal.contentEl, i18nT('Delete research record'), () => { this.service.forum.deleteThread(id, i18nT('Explicit user deletion in research interface')); modal.close(); this.host.reopen(); });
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
    dispose(): void { if (this.timer)
        clearInterval(this.timer); this.contentEl.empty(); }
}
/**
 * Draws agentic research into `el`. Starting a run, a linked investigation or a deletion
 * draws it again in the same place. Returns the function that stops it.
 */
export function mountResearch(el: HTMLElement, app: App, service: ResearchService, settings: MarginaliaSettings, hooks?: ResearchHooks, close: () => void = () => undefined, linked?: ResearchLink): () => void {
    let panel: ResearchPanel | undefined;
    const draw = (link?: ResearchLink, openThread?: string) => {
        panel?.dispose();
        el.empty();
        panel = new ResearchPanel(app, service, settings, link, hooks && { ...hooks, openThread });
        panel.mount(el, { close, reopen: draw });
    };
    draw(linked, hooks?.openThread);
    return () => panel?.dispose();
}
/** Research in a pop-up window, for hosts without a work area (the browser check script). */
export class ResearchModal extends Modal {
    private stop?: () => void;
    constructor(app: App, private service: ResearchService, private settings: MarginaliaSettings, private linked?: ResearchLink, private hooks?: ResearchHooks) { super(app); }
    onOpen(): void {
        this.modalEl.addClass('marginalia-research-modal');
        this.stop = mountResearch(this.contentEl, this.app, this.service, this.settings, this.hooks, () => this.close(), this.linked);
    }
    onClose(): void { this.stop?.(); }
}
