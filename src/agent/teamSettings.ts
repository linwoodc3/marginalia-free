import { workProviders } from './workProviders';
import { Setting } from 'obsidian';
import { randomUUID } from 'crypto';
import type { MarginaliaSettings } from '../types';
import { isResearchCapable } from '../research/config';
import { AGENT_PURPOSES, resolveAgentTeam, modelFamily, validateAgentTools, type AgentTeamSettings, type AgentPurpose } from './team';

import { t as i18nT } from '../i18n/t';
export function renderAgentTeamSettings(container: HTMLElement, settings: MarginaliaSettings, save: () => Promise<void>, redraw: () => void): void {
    const team: AgentTeamSettings = settings.agentTeam ??= settings.researchTeam ? { ...settings.researchTeam, agents: settings.researchTeam.agents.map(a => ({ ...a, purpose: a.purpose ?? 'research', tools: [...a.tools] })) } : { enabled: false, decision: 'automatic', selection: 'automatic', agents: [] };
    container.createEl('p', { text: i18nT('Choose automatic reviewers or assign models, roles and tools yourself. The coordinator decides when a specialist or disinterested judge would help. Reopen existing conversations to load team changes.') });
    container.createEl('p', { text: i18nT('Assignments, results and judge assessments are saved in the shared Agent forum. The forum and ordinary delegation work without Python; some computational tools still require it.') });
    new Setting(container).setName(i18nT('Automatic team')).setDesc(i18nT('Build a team from your configured providers. Try smaller models first and use different families and providers. No model calls are made until the team runs.')).addButton(b => b.setButtonText(i18nT('Generate team')).onClick(async () => {
        team.enabled = true;
        team.decision = 'automatic';
        team.selection = 'automatic';
        team.mixPreference = 'providers';
        await save(); redraw();
    }));
    new Setting(container).setName(i18nT('Use agent team')).setDesc(i18nT('Allow the coordinator to delegate work. Automatic mode chooses configured models for review checks. Additional provider calls may incur charges.')).addToggle(t => { t.toggleEl.setAttribute('aria-label', i18nT('Use agent team')); t.setValue(team.enabled).onChange(async v => { team.enabled = v; await save(); }); });
    new Setting(container).setName(i18nT('When agents may run')).setDesc(i18nT('Unattended debate and corpus tasks cannot show approvals; “Ask me” prevents delegation there.')).addDropdown(d => { d.selectEl.setAttribute('aria-label', i18nT('When agents may run')); d.addOptions({ automatic: i18nT('Let the coordinator decide'), ask: i18nT('Ask me before delegating') }).setValue(team.decision).onChange(async v => { team.decision = v === 'ask' ? 'ask' : 'automatic'; await save(); }); });
    new Setting(container).setName(i18nT('Model assignments')).setDesc(i18nT('Prefer different families, even within one provider; otherwise use a different model. Versions of the same family count together. You control the preference.')).addDropdown(d => {
        d.selectEl.setAttribute('aria-label', i18nT('Model assignments'));
        d.addOptions({ automatic: i18nT('Automatic model mix'), manual: i18nT('Choose agents myself') }).setValue(team.selection ?? 'manual').onChange(async v => { team.selection = v === 'automatic' ? 'automatic' : 'manual'; await save(); redraw(); });
    });
    if (team.selection === 'automatic') {
        new Setting(container).setName(i18nT('Review model preference')).setDesc(i18nT('A preference for automatic assignments. You can also switch to manual assignments at any time.')).addDropdown(d => {
            d.selectEl.setAttribute('aria-label', i18nT('Review model preference'));
            d.addOptions({ providers: i18nT('Different families and providers'), families: i18nT('Different families, then different models'), models: i18nT('Different models'), any: i18nT('Any available model') }).setValue(team.mixPreference ?? 'families').onChange(async v => { team.mixPreference = v as 'families' | 'providers' | 'models' | 'any'; await save(); redraw(); });
        });
        container.createEl('p', { text: i18nT('Before first use, one selected reviewer gets a short reply test. The result is reused until the configuration changes or Marginalia restarts; this checks one model reply, not every model or tool. Reviewers check supplied work without rewriting it, with up to 10 turns per assignment. Chat and workflows using agent teams share this setting. The different-families-and-providers setting requires both; the other preferences can use one provider. If no alternative model is available, work continues without an automatic reviewer. Model diversity does not guarantee an independent judgment. Manual assignments are preserved when you switch modes.') });
        const preview = resolveAgentTeam({ ...settings, agentTeam: { ...team, enabled: true } }, {});
        const families = new Set<string>();
        const providers = new Set<string>();
        const lineup = preview?.agents.filter(a => {
            if (a.provider.runtime) return false;
            const family = modelFamily(a.provider, a.model);
            if (family === 'unknown' || families.has(family) || (team.mixPreference === 'providers' && providers.has(a.providerId))) return false;
            families.add(family); providers.add(a.providerId); return true;
        }).slice(0, 8) ?? [];
        container.createEl('p', { text: i18nT('Smaller models are tried first, based on model names rather than live pricing. The final reviewers depend on the model leading each chat. Listed models have not been connection-tested.') });
        if (lineup.length) {
            const list = container.createEl('ul');
            for (const agent of lineup) list.createEl('li', { text: `${agent.model} · ${agent.provider.displayName || agent.providerId} · ${modelFamily(agent.provider, agent.model)}` });
        }
        if (lineup.length < 2) container.createEl('p', { text: i18nT('The configured models do not yet provide a full mix. Add a model from another family and provider in Providers. A chat can only delegate a cross-family check when a different family is available.') });
        return;
    }
    const help = container.createEl('details');
    help.createEl('summary', { text: i18nT('Tools, permissions and limits') });
    help.createEl('p', { text: i18nT('Choose the tools each specialist may use. File tools include read, glob, grep, list and edit. bash runs commands; skill loads enabled skills. Built-in analysis tools use names such as marginalia_analyze_data. Add MCP connector tools under Settings → Connectors and use Inspect to find exact names. Specialists remain limited by the conversation’s access level and approval requirements.') });
    help.createEl('p', { text: i18nT('Read Only still blocks specialists from changing working files. Marginalia saves its own coordination log. Agentic research keeps its own model lineup.') });
    help.createEl('p', { text: i18nT('Turn limits apply to each assignment. They do not cap the number of assignments, tokens or charges across a workflow.') });
    for (const agent of team.agents) {
        const box = container.createEl('details');
        box.open = true;
        const summary = box.createEl('summary', { text: agent.name || i18nT('Agent') });
        new Setting(box).setName(i18nT('Agent name')).addText(t => { t.inputEl.setAttribute('aria-label', i18nT('Agent name')); t.setValue(agent.name).onChange(async v => { agent.name = v; summary.setText(v || i18nT('Agent')); await save(); }); });
        new Setting(box).setName(i18nT('Work type')).addDropdown(d => { d.selectEl.setAttribute('aria-label', i18nT('Work type')); d.addOptions(AGENT_PURPOSES).setValue(agent.purpose ?? 'research').onChange(async v => { agent.purpose = v as AgentPurpose; await save(); }); });
        new Setting(box).setName(i18nT('Instructions')).setDesc(i18nT('Describe the tasks this specialist should handle, when to use it and what it should return.')).addTextArea(t => { t.inputEl.setAttribute('aria-label', i18nT('Instructions')); t.inputEl.rows = 3; t.inputEl.maxLength = 12000; t.setValue(agent.instructions).onChange(async v => { agent.instructions = v; await save(); }); });
        new Setting(box).setName(i18nT('Provider')).addDropdown(d => {
            d.selectEl.setAttribute('aria-label', i18nT('Provider')); d.addOption('', i18nT('Choose a provider'));
            for (const p of workProviders(settings)) d.addOption(p.id, p.displayName || p.id);
            if (agent.providerId && !workProviders(settings).some(p => p.id === agent.providerId)) d.addOption(agent.providerId, i18nT("{0} (unavailable)", agent.providerId));
            d.setValue(agent.providerId).onChange(async v => { agent.providerId = v; agent.model = ''; await save(); redraw(); });
        });
        new Setting(box).setName(i18nT('Model')).addDropdown(d => {
            d.selectEl.setAttribute('aria-label', i18nT('Model')); d.addOption('', i18nT('Choose a model'));
            const models = workProviders(settings).find(p => p.id === agent.providerId)?.models.filter(isResearchCapable) ?? [];
            for (const m of models) d.addOption(m, m === 'default' && workProviders(settings).find(p => p.id === agent.providerId)?.runtime ? i18nT('CLI default model') : m);
            if (agent.model && !models.includes(agent.model)) d.addOption(agent.model, i18nT("{0} (unavailable)", agent.model));
            d.setValue(agent.model).onChange(async v => { agent.model = v; await save(); });
        });
        const error = box.createEl('p', { attr: { role: 'alert' } });
        new Setting(box).setName(i18nT('Permitted tools')).setDesc(i18nT('Exact names separated by commas, such as read, edit, library_search. Leave blank to work only with supplied context. Tools that change files or remote data need an explicit grant here.')).addTextArea(t => {
            t.inputEl.setAttribute('aria-label', i18nT('Permitted tools')); t.setValue(agent.tools.join(', ')).onChange(async v => {
                const tools = [...new Set(v.split(/[\s,]+/).filter(Boolean))];
                try { validateAgentTools(tools); error.setText(''); agent.tools = tools; await save(); }
                catch (e) { error.setText(i18nT("{0} The last valid list is still saved.", (e as Error).message)); }
            });
        });
        new Setting(box).setName(i18nT('Maximum turns per assignment')).setDesc(i18nT('Limits how many model turns this agent can take for one delegated task.')).addDropdown(d => {
            d.selectEl.setAttribute('aria-label', i18nT('Maximum turns per assignment'));
            for (const n of [...new Set([5, 10, 20, 40, 100, agent.steps])]) d.addOption(String(n), String(n));
            d.setValue(String(agent.steps)).onChange(async v => { agent.steps = Number(v); await save(); });
        });
        new Setting(box).addButton(b => b.setButtonText(i18nT('Remove agent')).onClick(async () => { team.agents = team.agents.filter(a => a.id !== agent.id); await save(); redraw(); }));
    }
    new Setting(container).addButton(b => b.setButtonText(i18nT('Add agent')).setDisabled(team.agents.length >= 8).onClick(async () => {
        team.agents.push({ id: `agent-${randomUUID()}`, name: 'Specialist', purpose: 'custom', instructions: 'Handle a bounded assignment in your specialist role. Return the work product, what you checked and any unresolved limitations.', providerId: '', model: '', tools: [], steps: 20 });
        await save(); redraw();
    }));
}
