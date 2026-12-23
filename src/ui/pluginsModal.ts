import { toText } from '../services/toText';
import { App, Modal, TFile, ToggleComponent, setIcon, getLanguage } from 'obsidian';
import { interfaceLanguage, normalizeLanguageSettings, type LanguageSettings } from '../services/language';
import { pluginsPanelCopy, type PluginsPanelText } from '../services/pluginsPanelCopy';
import { pluginsDetailCopy, type PluginsDetailKey } from '../services/pluginsDetailCopy';
import type { SkillInfo } from '../services/skillRegistry';
import {
  OTHER_SKILLS, buildCatalog, describeReach, setConnectorsOn, setPluginsOn, setSkillsOn,
  type CapabilityCatalog, type CatalogConnector, type CatalogInputs, type CatalogPlugin, type CatalogSkill, type ToggleSettings,
} from '../services/capabilityCatalog';
import { connectorTransport, CONNECTOR_ORIGIN_GITHUB, CONNECTOR_ORIGIN_SETTINGS } from '../services/connectors';
import { renderConnectionBadge, renderPlainBadge, vaultLogoFiles } from './connectionBadge';
import { ConnectorInspectorModal } from './connectorInspector';

import { t } from '../i18n/t';
// Kept for callers and tests that group skills without the panel.
export { groupSkillsByPlugin, pluginSkillMembership } from '../services/capabilityCatalog';

/**
 * Plugins & skills, and Connections: everything Marginalia can switch on or
 * off, each with its description and a switch. Items that are off stay
 * listed, greyed, so whatever is turned off can be turned back on here.
 * The switches write the same settings as Settings → Skills, Connectors and
 * Plugins, and apply to new conversations.
 */

/** plugins and connections are the chat panel's tabs; skills and reaching are Settings views. */
export type PanelTab = 'plugins' | 'connections' | 'skills' | 'reaching';

export interface BrowserOptions {
  tabs: PanelTab[];
  start?: PanelTab;
  /** Put the cursor in search when shown (the chat panel), not in Settings. */
  autofocus?: boolean;
  /** Show Use buttons on skills (the chat panel). */
  canUse?: boolean;
  /** Show the footer note and the manage button. */
  footer?: boolean;
  /** Close whatever holds the browser before Use or manage act. */
  requestClose?: () => void;
}

export interface PluginsPanelHooks {
  languageSettings?: LanguageSettings;
  /** Every plugin, skill and connector, on or off. */
  load(): Promise<CatalogInputs>;
  /** The live settings object the switches change. */
  settings: ToggleSettings;
  save(): Promise<void>;
  onUse(skill: SkillInfo): void;
  onManage(section: 'plugins' | 'connectors'): void;
  /** After the panel closes, so the chat can pick up changes. */
  onClosed?(): void;
  /** After a switch changes, e.g. so Settings can update a section's status. */
  onChanged?(catalog: CapabilityCatalog): void;
}

export function connectorOriginLabel(origin: string | undefined): string {
  if (origin === CONNECTOR_ORIGIN_SETTINGS) return t('Added in Settings');
  if (origin === CONNECTOR_ORIGIN_GITHUB) return t('GitHub sign-in');
  if (origin === 'opencode_config') return t('From your OpenCode setup');
  return origin ? t("From the {0} plugin", origin) : '';
}

/** The chat's Plugins panel: Plugins & skills, and Connections. */
export class PluginsModal extends Modal {
  constructor(app: App, private readonly hooks: PluginsPanelHooks, private readonly start: PanelTab = 'plugins') {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass('marginalia-panel-modal');
    new CapabilityBrowser(this.app, this.contentEl, this.hooks, {
      tabs: ['plugins', 'connections'], start: this.start, autofocus: true, canUse: true, footer: true, requestClose: () => this.close(),
    }).mount();
  }

  onClose(): void {
    this.contentEl.empty();
    this.hooks.onClosed?.();
  }
}

/**
 * The lists themselves, drawn into any element: the chat panel, or a
 * Settings section (which shows one view and no tab bar).
 */
export class CapabilityBrowser {
  private query = '';
  private openGroup: string | null = null;
  private inputs: CatalogInputs | null = null;
  private catalog: CapabilityCatalog | null = null;
  private logos: TFile[] = [];
  private busy = false;
  private tab: PanelTab;

  constructor(private readonly app: App, private readonly contentEl: HTMLElement, private readonly hooks: PluginsPanelHooks, private readonly options: BrowserOptions) {
    this.tab = options.start ?? options.tabs[0];
  }

  private t(key: PluginsPanelText): string {
    return pluginsPanelCopy(interfaceLanguage(normalizeLanguageSettings(this.hooks.languageSettings), getLanguage()), key);
  }

  private detail(key: PluginsDetailKey, values?: Record<string, string | number>): string {
    return pluginsDetailCopy(interfaceLanguage(normalizeLanguageSettings(this.hooks.languageSettings), getLanguage()), key, values);
  }

  mount(): void {
    this.contentEl.addClass('marginalia-capability-browser');
    this.contentEl.createDiv({ cls: 'marginalia-panel-empty', text: this.t('Looking for plugins, skills and connections…') });
    this.logos = vaultLogoFiles(this.app);
    void this.hooks.load().then((inputs) => {
      this.inputs = inputs;
      this.catalog = buildCatalog(inputs, this.hooks.settings);
      this.hooks.onChanged?.(this.catalog);
      this.render();
    }).catch((err) => {
      this.contentEl.empty();
      this.contentEl.createDiv({ cls: 'marginalia-panel-empty', text: `${this.t('Couldn’t list them:')} ${(err as Error).message}` });
    });
  }

  /** Change settings, save, and redraw in place. */
  private async apply(change: (settings: ToggleSettings) => void): Promise<void> {
    if (this.busy || !this.inputs) return;
    this.busy = true;
    try {
      change(this.hooks.settings);
      await this.hooks.save();
      this.catalog = buildCatalog(this.inputs, this.hooks.settings);
    } finally {
      this.busy = false;
    }
    this.hooks.onChanged?.(this.catalog);
    this.render(true);
  }

  private render(keepPlace = false): void {
    const catalog = this.catalog;
    if (!catalog) return;
    const { contentEl } = this;
    const scroll = keepPlace ? contentEl.querySelector('.marginalia-panel-list')?.scrollTop ?? 0 : 0;
    const searching = keepPlace && contentEl.ownerDocument.activeElement?.classList.contains('marginalia-panel-search');
    contentEl.empty();

    if (this.options.tabs.length > 1) {
      const tabs = contentEl.createDiv({ cls: 'marginalia-panel-tabs', attr: { role: 'tablist' } });
      const plugins = catalog.plugins.filter((plugin) => plugin.key);
      const connections = [...catalog.connectors, ...catalog.connectionSkills];
      if (this.options.tabs.includes('plugins')) this.tabButton(tabs, 'plugins', this.t('Plugins & skills'), `${plugins.filter((p) => p.on).length} ${this.t('of')} ${plugins.length} ${this.t('on')}`);
      if (this.options.tabs.includes('connections')) this.tabButton(tabs, 'connections', this.t('Connections'), `${connections.filter((c) => c.on).length} ${this.t('of')} ${connections.length} ${this.t('on')}`);
    }

    if (this.tab === 'plugins' && this.openGroup) {
      const crumbs = contentEl.createDiv({ cls: 'marginalia-panel-crumbs', attr: { 'aria-label': this.t('Where you are') } });
      const home = crumbs.createEl('button', { cls: 'marginalia-panel-crumb', text: this.t('Plugins') });
      home.onclick = () => { this.openGroup = null; this.render(); };
      crumbs.createSpan({ cls: 'marginalia-panel-crumb-sep', text: '›' });
      crumbs.createSpan({ cls: 'marginalia-panel-crumb is-current', text: t(this.openGroup) });
    }

    const placeholder = { plugins: this.t('Search plugins and skills'), skills: this.t('Search skills'), connections: this.t('Search connections'), reaching: this.t('Search skills') }[this.tab];
    const search = contentEl.createEl('input', { cls: 'marginalia-panel-search', attr: { type: 'search', placeholder, 'aria-label': t(placeholder) } });
    search.value = this.query;
    const bulk = contentEl.createDiv({ cls: 'marginalia-panel-bulk' });
    const list = contentEl.createDiv({ cls: 'marginalia-panel-list' });
    const draw = () => {
      bulk.empty();
      list.empty();
      if (this.tab === 'plugins') this.renderPlugins(bulk, list, catalog);
      else if (this.tab === 'skills') this.renderAllSkills(bulk, list, catalog);
      else this.renderConnections(bulk, list, catalog, this.tab === 'reaching');
    };
    search.oninput = () => { this.query = search.value; draw(); };
    draw();

    if (this.options.footer) {
      const footer = contentEl.createDiv({ cls: 'marginalia-panel-footer has-note' });
      footer.createSpan({ cls: 'marginalia-panel-footer-note', text: this.t('Changes apply to new conversations.') });
      const manage = footer.createEl('button', { text: this.tab === 'connections' ? this.t('Add a connector') : this.t('Add or manage plugins') });
      manage.onclick = () => { this.options.requestClose?.(); this.hooks.onManage(this.tab === 'connections' ? 'connectors' : 'plugins'); };
    }

    list.scrollTop = scroll;
    if ((this.options.autofocus && !keepPlace) || searching) window.setTimeout(() => search.focus(), 0);
  }

  private tabButton(tabs: HTMLElement, tab: PanelTab, label: string, count: string): void {
    const button = tabs.createEl('button', { cls: `marginalia-panel-tab${this.tab === tab ? ' is-active' : ''}`, attr: { role: 'tab', 'aria-selected': String(this.tab === tab) } });
    button.createSpan({ text: t(label) });
    button.createSpan({ cls: 'marginalia-panel-tab-count', text: t(count) });
    button.onclick = () => {
      if (this.tab === tab) return;
      this.tab = tab;
      this.query = '';
      this.openGroup = null;
      this.render();
    };
  }

  private bulkBar(bulk: HTMLElement, label: string, count: number, apply: (on: boolean) => void): void {
    bulk.createSpan({ text: t(label) });
    for (const on of [true, false]) {
      const button = bulk.createEl('button', { text: on ? this.t('All on') : this.t('All off') });
      button.disabled = count === 0;
      button.onclick = () => void this.apply(() => apply(on));
    }
  }

  private toggle(parent: HTMLElement, on: boolean, label: string, change: (on: boolean) => void, blockedReason?: string): void {
    const holder = parent.createDiv({ cls: 'marginalia-panel-switch' });
    const toggle = new ToggleComponent(holder).setValue(on).setDisabled(Boolean(blockedReason));
    toggle.toggleEl.setAttr('aria-label', t(label));
    if (blockedReason) toggle.setTooltip(t(blockedReason));
    toggle.onChange((value) => void this.apply(() => change(value)));
  }

  // ---------- Plugins & skills ----------

  private renderPlugins(bulk: HTMLElement, list: HTMLElement, catalog: CapabilityCatalog): void {
    const query = this.query.trim().toLowerCase();
    if (query) {
      const matches = catalog.plugins.flatMap((plugin) => plugin.skills
        .filter(({ skill }) => `${skill.name} ${skill.description} ${plugin.name}`.toLowerCase().includes(query))
        .map((entry) => ({ entry, plugin })));
      this.bulkBar(bulk, this.t('Turns shown skills on or off'), matches.length, (on) => setSkillsOn(this.hooks.settings, matches.map(({ entry }) => entry.skill.key), on));
      if (!matches.length) list.createDiv({ cls: 'marginalia-panel-empty', text: t(this.detail('noSkill')) });
      for (const { entry, plugin } of matches.slice(0, 80)) this.renderSkill(list, entry, plugin.name);
      return;
    }
    const group = this.openGroup ? catalog.plugins.find((plugin) => plugin.name === this.openGroup) : undefined;
    if (group) {
      this.bulkBar(bulk, group.key ? this.t('Turns this plugin’s skills on or off') : this.t('Turns these skills on or off'), group.skills.length,
        (on) => setSkillsOn(this.hooks.settings, group.skills.map(({ skill }) => skill.key), on));
      if (group.description) list.createEl('p', { cls: 'marginalia-panel-intro', text: t(group.description) });
      if (group.key && !group.on) {
        const banner = list.createDiv({ cls: 'marginalia-panel-banner' });
        banner.createSpan({ text: t(this.detail('pluginOff')) });
        const turnOn = banner.createEl('button', { text: t(this.detail('turnPluginOn')) });
        turnOn.onclick = () => void this.apply((settings) => setPluginsOn(settings, [group.key!], true));
      }
      if (!group.skills.length) list.createDiv({ cls: 'marginalia-panel-empty', text: t(this.detail('noPluginSkills')) });
      for (const entry of group.skills) this.renderSkill(list, entry);
      return;
    }
    const plugins = catalog.plugins.filter((plugin) => plugin.key);
    this.bulkBar(bulk, this.t('Turns every plugin on or off'), plugins.length, (on) => setPluginsOn(this.hooks.settings, plugins.map((plugin) => plugin.key!), on));
    if (!catalog.plugins.length) {
      list.createDiv({ cls: 'marginalia-panel-empty', text: t(this.detail('noPlugins')) });
      return;
    }
    for (const plugin of catalog.plugins) this.renderPlugin(list, plugin);
  }

  private renderPlugin(list: HTMLElement, plugin: CatalogPlugin): void {
    const row = list.createDiv({ cls: `marginalia-panel-row is-static has-open${plugin.on ? '' : ' is-off'}` });
    const open = row.createEl('button', { cls: 'marginalia-panel-row-open', attr: { 'aria-label': t(this.detail('openPlugin', { name: plugin.name })) } });
    renderPlainBadge(open, plugin.name === OTHER_SKILLS ? 'sparkles' : 'package');
    const text = open.createDiv({ cls: 'marginalia-panel-row-text' });
    text.createDiv({ cls: 'marginalia-panel-row-title', text: t(plugin.name) });
    if (plugin.description) text.createDiv({ cls: 'marginalia-panel-row-desc', text: t(plugin.description) });
    if (!plugin.on) text.createDiv({ cls: 'marginalia-panel-row-note is-off', text: plugin.skills.length ? t(this.detail('offSkills', { count: plugin.skills.length })) : t(this.detail('off')) });
    open.createSpan({ cls: 'marginalia-panel-row-meta', text: t(this.detail(plugin.skills.length === 1 ? 'skillOne' : 'skillMany', { count: plugin.skills.length })) });
    setIcon(open.createSpan({ cls: 'marginalia-panel-row-chevron' }), 'chevron-right');
    open.onclick = () => { this.openGroup = plugin.name; this.render(); };
    if (plugin.key) this.toggle(row, plugin.on, this.detail('useNamed', { name: plugin.name }), (on) => setPluginsOn(this.hooks.settings, [plugin.key!], on));
  }

  private renderSkill(list: HTMLElement, entry: CatalogSkill, pluginName?: string): void {
    const { skill } = entry;
    const row = list.createDiv({ cls: `marginalia-panel-row is-static${entry.on ? '' : ' is-off'}` });
    renderPlainBadge(row, 'sparkles');
    const text = row.createDiv({ cls: 'marginalia-panel-row-text' });
    text.createDiv({ cls: 'marginalia-panel-row-title', text: t(skill.name) });
    text.createDiv({ cls: 'marginalia-panel-row-desc is-full', text: skill.description || this.detail('noDescription') });
    if (entry.reach) text.createDiv({ cls: 'marginalia-panel-row-source', text: t(describeReach(entry.reach)) });
    if (pluginName) text.createDiv({ cls: 'marginalia-panel-row-meta', text: t(pluginName) });
    const pluginOff = entry.plugin && !entry.plugin.on ? this.detail('turnPluginFirst', { name: entry.plugin.name }) : undefined;
    const actions = row.createDiv({ cls: 'marginalia-panel-row-actions' });
    if (pluginOff) text.createDiv({ cls: 'marginalia-panel-row-note is-off', text: t(this.detail('offWithPlugin', { name: entry.plugin!.name })) });
    this.toggle(actions, entry.ownOn, this.detail('useNamed', { name: skill.name }), (on) => setSkillsOn(this.hooks.settings, [skill.key], on), pluginOff);
    if (!this.options.canUse) return;
    const use = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: t(this.detail('use')) });
    use.setAttr('aria-label', t(this.detail('useSkill', { name: skill.name })));
    use.disabled = !entry.on;
    if (!entry.on) use.setAttr('title', t(this.detail('turnOnToUse')));
    use.onclick = () => { this.options.requestClose?.(); this.hooks.onUse(skill); };
  }

  // ---------- Connections ----------

  /** Every skill in one list, for Settings → Skills. */
  private renderAllSkills(bulk: HTMLElement, list: HTMLElement, catalog: CapabilityCatalog): void {
    const query = this.query.trim().toLowerCase();
    const entries = catalog.plugins.flatMap((plugin) => plugin.skills.map((entry) => ({ entry, plugin })))
      .filter(({ entry, plugin }) => !query || `${entry.skill.name} ${entry.skill.description} ${plugin.name}`.toLowerCase().includes(query))
      .sort((a, b) => a.entry.skill.name.localeCompare(b.entry.skill.name));
    this.bulkBar(bulk, query ? this.t('Turns shown skills on or off') : this.detail('allSkills'), entries.length, (on) => setSkillsOn(this.hooks.settings, entries.map(({ entry }) => entry.skill.key), on));
    if (!entries.length) list.createDiv({ cls: 'marginalia-panel-empty', text: query ? t(this.detail('noSkill')) : t(this.detail('noSkillsFound')) });
    for (const { entry, plugin } of entries) this.renderSkill(list, entry, plugin.name);
  }

  private renderConnections(bulk: HTMLElement, list: HTMLElement, catalog: CapabilityCatalog, skillsOnly = false): void {
    const query = this.query.trim().toLowerCase();
    const connectors = skillsOnly ? [] : catalog.connectors.filter((c) => !query || `${c.name} ${c.origin ?? ''} ${toText(c.config.description ?? '')}`.toLowerCase().includes(query));
    const skills = (skillsOnly ? catalog.reachingSkills : catalog.connectionSkills)
      .filter((s) => !query || `${s.skill.name} ${s.skill.description} ${s.reach?.hosts.join(' ')}`.toLowerCase().includes(query));
    this.bulkBar(bulk, skillsOnly ? (query ? this.t('Turns shown skills on or off') : this.t('Turns these skills on or off')) : query ? this.detail('shownConnections') : this.detail('allConnections'), connectors.length + skills.length, (on) => {
      setConnectorsOn(this.hooks.settings, connectors.map((c) => c.name), on);
      setSkillsOn(this.hooks.settings, skills.map((s) => s.skill.key), on);
    });
    if (!connectors.length && !skills.length) {
      list.createDiv({ cls: 'marginalia-panel-empty', text: query ? t(this.detail('noConnection')) : skillsOnly ? t(this.detail('noOutsideSkills')) : t(this.detail('noConnectionsYet')) });
      return;
    }
    if (connectors.length) list.createDiv({ cls: 'marginalia-panel-heading', text: t(this.detail('connectors')) });
    for (const connector of connectors) this.renderConnector(list, connector);
    if (skills.length && !skillsOnly) list.createDiv({ cls: 'marginalia-panel-heading', text: this.t('Connections') });
    for (const entry of skills) this.renderReachingSkill(list, entry);
  }

  private renderConnector(list: HTMLElement, connector: CatalogConnector): void {
    const row = list.createDiv({ cls: `marginalia-panel-row is-static${connector.on ? '' : ' is-off'}` });
    renderConnectionBadge(row, this.app, this.logos, connector.name, connector.config);
    const text = row.createDiv({ cls: 'marginalia-panel-row-text' });
    text.createDiv({ cls: 'marginalia-panel-row-title', text: t(connector.name) });
    const description = typeof connector.config.description === 'string' ? connector.config.description : '';
    if (description) text.createDiv({ cls: 'marginalia-panel-row-desc', text: t(description) });
    const where = connectorTransport(connector.config) === 'remote' ? this.detail('online') : this.detail('local');
    text.createDiv({ cls: 'marginalia-panel-row-source', text: t([where, connectorOriginLabel(connector.origin)].filter(Boolean).join(' · ')) });
    const pluginOff = connector.plugin && !connector.plugin.on ? this.detail('turnPluginFirst', { name: connector.plugin.name }) : undefined;
    if (pluginOff) text.createDiv({ cls: 'marginalia-panel-row-note is-off', text: t(this.detail('offWithPlugin', { name: connector.plugin!.name })) });
    const actions = row.createDiv({ cls: 'marginalia-panel-row-actions' });
    this.toggle(actions, connector.ownOn, this.detail('useNamed', { name: connector.name }), (on) => setConnectorsOn(this.hooks.settings, [connector.name], on), pluginOff);
    if (connector.on) {
      const inspect = actions.createEl('button', { cls: 'marginalia-panel-row-action', text: t(this.detail('inspect')) });
      inspect.setAttr('aria-label', t(this.detail('inspectNamed', { name: connector.name })));
      inspect.onclick = () => new ConnectorInspectorModal(this.app, connector.name, connector.config, this.hooks.languageSettings).open();
    }
  }

  private renderReachingSkill(list: HTMLElement, entry: CatalogSkill): void {
    const { skill, reach } = entry;
    const row = list.createDiv({ cls: `marginalia-panel-row is-static${entry.on ? '' : ' is-off'}` });
    const viaConnector = reach?.via.find((via) => via.startsWith('the ') && via.endsWith(' connector'))?.slice(4, -10);
    renderConnectionBadge(row, this.app, this.logos, viaConnector ?? skill.name, {}, viaConnector ?? 'web');
    const text = row.createDiv({ cls: 'marginalia-panel-row-text' });
    text.createDiv({ cls: 'marginalia-panel-row-title', text: t(skill.name) });
    text.createDiv({ cls: 'marginalia-panel-row-desc', text: skill.description || this.detail('noDescription') });
    if (reach) text.createDiv({ cls: 'marginalia-panel-row-source', text: `${describeReach(reach)} · ${entry.plugin?.name ?? OTHER_SKILLS}` });
    const pluginOff = entry.plugin && !entry.plugin.on ? this.detail('turnPluginFirst', { name: entry.plugin.name }) : undefined;
    if (pluginOff) text.createDiv({ cls: 'marginalia-panel-row-note is-off', text: t(this.detail('offWithPlugin', { name: entry.plugin!.name })) });
    const actions = row.createDiv({ cls: 'marginalia-panel-row-actions' });
    this.toggle(actions, entry.ownOn, this.detail('useNamed', { name: skill.name }), (on) => setSkillsOn(this.hooks.settings, [skill.key], on), pluginOff);
  }
}
