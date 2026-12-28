import { engineDownloadUrl, openSignInTerminal, renderEnginePanel } from './services/engineUpgrade';
import { forgetSignedInSite, normalizeSite, openSignInWindow } from './services/signedInBrowser';
import { browserSignIn } from './services/engineSignIn';
import { installRuntime } from './services/runtimeInstall';
import { analysisRuntimeInstallerIncluded, installAnalysisRuntime } from './services/analysisRuntimeInstall';
import { explainNetworkError, isLoopbackAddress, looksPrivateName, modelUrlProblem, networkFetch, networkSettings, splitPems, type NetworkSettings } from './agent/network';
import { searchWeb, webSearchConfigFor, WEB_SEARCH_PROVIDERS, type WebSearchProvider } from './agent/webTools';
import { journeyCopy } from './services/journeyCopy';
import { probeProviderModels } from './services/providerModelProbe';
import { renderLinkSettings } from './ui/linkSettings';
import { listSubscriptionModels } from './agent/subscriptionModels';
import { detectSubscriptionRuntime, subscriptionSignedIn } from './agent/subscriptionRuntime';
import { NoteMoveModal, UndoMoveModal } from './noteMoveModal';
import { App, PluginSettingTab, Setting, Notice, Modal, FileSystemAdapter, TFile, TFolder, ToggleComponent, getLanguage, type ButtonComponent } from 'obsidian';
import { HOW_THEY_FIT, PLAIN_TERMS, WHERE_TO_START } from './services/plainTerms';
import { MARGINALIA_FOLDERS, ensureVaultFolder } from './services/vaultLayout';
import { remote, shell, webUtils } from 'electron';
import path from 'path';
import { existsSync, readFileSync } from 'fs';
import { clearCodexApiSignIn } from './agent/subscriptionAuth';
import { TEMPLATE_FOLDER, TEMPLATE_POINTER } from './docTools/docxTemplate';
import type MarginaliaPlugin from './main';
import { settingsSelectorCopy, type SettingsSelectorText } from './services/settingsSelectorCopy';
import { pluginsDetailCopy } from './services/pluginsDetailCopy';
import { LANGUAGES, interfaceLanguage, languageMasterUi, languageUi, normalizeLanguageSettings } from './services/language';
import { coreText, type CoreText } from './services/uiCore';
import { settingsSectionCopy } from './services/settingsSectionCopy';
import { permissionNewChatNote, permissionUi } from './services/permissionUi';
import { accessSettingsCopy } from './services/accessSettingsCopy';
import { accessLocationCopy } from './services/accessLocationCopy';
import { approvalActionCopy } from './services/approvalFlowCopy';
import { localizeApprovalRisk } from './services/approvalRiskCopy';
import { wordTemplateCopy } from './services/wordTemplateCopy';
import { providerSetupCopy, type ProviderSetupKey } from './services/providerSetupCopy';
import { renderAgentTeamSettings } from './agent/teamSettings';
import { normalizeWorkFocus } from './services/emailCatchUp';
import { WORK_FORMATS } from './services/workProducts';
import { workFormatUiCopy } from './services/workFormatUiCopy';
import { runtimeStatusCopy, type RuntimeStatusKey } from './services/runtimeStatusCopy';
import {
  PERMISSION_PROFILE_ORDER,
  applyReadingFontClass,
  type PermissionProfile,
  type ProviderConfig,
  type ReadingFontId,
  type CustomPluginMarketplaceConfig,
  type GitHubConnectionConfig,
} from './types';
import { GitHubSignInError, MARGINALIA_GITHUB_CLIENT_ID, checkOrgAccess, effectiveGitHubClientId, githubHostKind, githubRestBase, githubWebBase, pollForToken, startDeviceSignIn, type DeviceCode } from './services/githubDeviceFlow';
import { obsidianHttp } from './services/obsidianHttp';
import { secretStorageStatus } from './services/secretStore';
import { connectDirect, connectGoogle, connectMicrosoft, DIRECT_SERVICES, disconnectGoogle, findDirectConnector, googleAppFor, googleConnected, microsoftItRequest } from './services/accountConnect';
import { CONNECTOR_STARTERS, addStarterConnector, findStarterConnector } from './services/connectorStarters';
import { builtInSignInApps } from './services/signInApps';
import { activePolicy, describePolicy, proOnlyPolicyParts } from './services/adminPolicy';
import { ConnectorInspectorModal } from './ui/connectorInspector';
import { githubConnectionsOf, githubConnectorPlans, githubServerPlace, migrateGitHubConnections, resolveGitHubLocalRunner, type GitHubConnectorPlan } from './services/githubConnections';
import { augmentedPath } from './agent/runtimeDetector';
import { randomUUID } from 'crypto';
import { ProviderClient } from './services/providerClient';
import { PROVIDER_PRESETS, canOfferImageGenerationProvider, presetForBaseUrl, type ProviderPreset } from './providerPresets';
import { detectOpenCode, searchedDirectoriesForDiagnostics } from './agent/runtimeDetector';
import { contextWindowFor } from './agent/contextWindow';
import { detectVaultCapabilities } from './services/vaultCapabilities';
import { autoDetectedSkillFolders } from './services/skillRegistry';
import { CapabilityBrowser, type PanelTab } from './ui/pluginsModal';
import type { CapabilityCatalog } from './services/capabilityCatalog';
import { loadCatalogInputs } from './services/catalogLoader';
import { renderConnectionBadge, vaultLogoFiles } from './ui/connectionBadge';
import { CONNECTOR_ORIGIN_GITHUB, CONNECTOR_ORIGIN_SETTINGS, connectorHeaders, describeConnectorStatus, plainConnectorError, CONNECTOR_SIGN_IN_RETURN_ADDRESS, type ConnectorCheckView, type NameValue, connectorNameFrom, connectorServerConfig, connectorTransport, adoptConnectorForSignIn, discoverAgentCapabilitiesForSettings, discoverAllAgentCapabilities, emptyConnector, gmailConnector, isGmailConnector, ownConnectorNeedsSignIn, type ConnectorConfig } from './services/connectors';
import { MARKETPLACE_CONNECTORS, MARKETPLACES } from './services/connectorCatalog';
import { JOB_STARTERS } from './services/jobStarters';
import { googleClientPage, refreshConnectorSignIn, signInConnector, SignInAppProblem } from './services/connectorSignIn';
import { MAIL_PRESETS, testMailAccount, type MailAccount } from './agent/mailImap';
import type { ResearchKeys } from './agent/scholarlySearch';
import { testVaultOnlyTempFiles } from './agent/vaultTemp';
import { analysisNodeExecutable, describeDeterministicAnalysis, readAnalysisRuntimeManifest } from './agent/analysisRuntimeDescriptor';
import { windowsSandboxExecutable } from './agent/windowsSandbox';
import { externalSearchConnector } from './agent/externalSearchMcp';
import { standingApprovalRisk } from './agent/permissionText';
import { validPrivatePath } from './agent/privatePaths';
import { EXAMPLE_IGNORED_DRIVE, ignoredDrivePath, recentIgnoredDriveChanges, recordIgnoredDriveChange, sameIgnoredDrive } from './agent/ignoredDrives';
import {
  PLUGIN_MARKETPLACES,
  customClaudeMarketplace,
  loadBuildWithClaudePlugins,
  loadClaudeCodeMarketplace,
  loadClaudeCodeMarketplaceArchive,
  loadObsidianCommunityPlugins,
  type MarketplacePlugin,
  type PluginMarketplace,
} from './services/pluginMarketplace';
import { analyticsEmailUrl, analyticsSample, buildAnalyticsExport, normalizeAnalytics, providerCategory, recordAnalyticsEvent, resetAnalytics, summarizeAnalytics } from './services/analytics';
import { aggregateAnalyticsExports, aggregateRowsToCsv, DEFAULT_MIN_CONTRIBUTORS } from './services/analyticsAggregate';
import { describeHabits, emptyHabits, forgetPreference, habitLabel, preferences, rawTotals } from './services/workHabits';
import { aboutMeForget, aboutMeRead } from './agent/aboutMe';
import { workPatterns, type WorkPattern } from './services/workPatterns';
import { MANAGEMENT_LEVEL_PLAIN } from './services/roleProfile';
import { normalizeTeamConfig } from './services/teamJournal';
import { normalizePerformanceGoals } from './services/performanceGoals';
import { ensureTeamProfile } from './services/teamStore';
import { hasProFeature, isFreeEdition, isPersonalEdition, licenseStatus, proFeatureHint } from './license/gate';
import { REMIND_DAYS, planName } from './license/license';

import { t as i18nT, tn as i18nTn } from './i18n/t';
import { openFileInWorkArea } from './ui/previewPlacement';
/** "/usr/local/bin/opencode" is macOS/Linux-shaped and actively wrong-looking on Windows — show an example in whatever format the user's own OS actually uses. */
function openCodePathPlaceholder(): string {
  return process.platform === 'win32' ? 'C:\\Users\\you\\AppData\\Roaming\\npm\\opencode.cmd' : '/usr/local/bin/opencode';
}

/** The default ports each of these actually binds to, per their own docs — not a guess. */
const LOCAL_BACKEND_PROBES: { name: string; baseUrl: string; probePath: string }[] = [
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', probePath: 'http://localhost:11434/api/tags' },
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', probePath: 'http://localhost:1234/v1/models' },
  { name: 'text-generation-webui / vLLM (common default)', baseUrl: 'http://localhost:8000/v1', probePath: 'http://localhost:8000/v1/models' },
  { name: 'llama.cpp server', baseUrl: 'http://localhost:8080/v1', probePath: 'http://localhost:8080/v1/models' },
];

/** A proxy address with any password hidden, for display. */
function redactProxy(address: string): string {
  try { const url = new URL(/^[a-z]+:\/\//i.test(address) ? address : `http://${address}`); if (url.password) url.password = '••••'; return url.href.replace(/\/$/, ''); } catch { return address; }
}

/** A model server on this computer or an internal host may run with no key. */
function keylessAddress(baseUrl: string): boolean {
  try { const host = new URL(baseUrl).hostname; return isLoopbackAddress(host) || looksPrivateName(host); } catch { return false; }
}

/** Short timeout per port — nothing listening there should fail fast, not hang the button. */
async function probeLocalBackends(): Promise<{ name: string; baseUrl: string }[]> {
  const results = await Promise.all(
    LOCAL_BACKEND_PROBES.map(async (probe) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 800);
        await fetch(probe.probePath, { signal: controller.signal });
        clearTimeout(timeout);
        return probe;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((r): r is { name: string; baseUrl: string; probePath: string } => r !== null);
}

function marketplacePluginMatches(plugin: MarketplacePlugin, query: string): boolean {
  if (!query) return true;
  return [plugin.name, plugin.id, plugin.marketplaceName, plugin.author, plugin.description, plugin.repo, plugin.category, plugin.installHint]
    .some((field) => field.toLowerCase().includes(query));
}

const client = new ProviderClient();

/** A GitHub REST call through Obsidian's request function (proxy-aware; works with Enterprise Server). */
async function githubGetJson<T>(host: string, token: string, path: string): Promise<T> {
  const response = await obsidianHttp({ url: `${githubRestBase(host)}${path}`, method: 'GET', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' } });
  if (response.status === 401) throw new Error(i18nT('GitHub didn’t accept the token. Sign in again or paste a new one.'));
  if (response.status < 200 || response.status >= 300) throw new Error(i18nT("GitHub answered with error {0}.", response.status));
  return JSON.parse(response.text) as T;
}

/** Other words people use for each Settings section, so search finds it. */
const SECTION_SEARCH_WORDS: Record<string, string> = {
  organization: 'organization policy admin it managed company rules locked',
  models: 'model provider ai service api key llm openai anthropic claude gemini ollama endpoint gateway',
  engine: 'opencode runtime install path version ready',
  access: 'permissions permission approvals approve ask first allow deny security safety saved approvals keep originals folder',
  appearance: 'font text size look theme',
  'how-i-work': 'preferences habits learning learned memory about me profile previews work focus',
  'personal-goals': 'objectives goals self-assessment performance year',
  shared: 'shared drive network folder team colleagues publish pull merge versions track changes editing lock sync',
  images: 'image generation picture illustration draw dall-e gpt-image imagen art',
  transcription: 'transcription transcribe audio recording speech voice interview whisper speech-to-text',
  license: 'license key pro team paid upgrade renew subscription',
  team: 'manager team people journal ratings records',
  skills: 'skills instructions prompts folders',
  connectors: 'mcp mcp servers integrations tools connections calendar email gmail outlook database remote local',
  plugins: 'plugins extensions packs add-ons',
  'connected-marketplaces': 'marketplace store catalog install update',
  marketplaces: 'listings browse obsidian plugins',
  github: 'github token personal access token pat repositories repos enterprise',
  usage: 'usage analytics counts statistics export',
  companions: 'companion apps optional tools evidence sources',
  troubleshooting: 'logs errors debug problems storage files diagnostics help',
  philosophy: 'why design ideas',
};

export class MarginaliaSettingTab extends PluginSettingTab {
  private selectorText(key: SettingsSelectorText): string {
    return settingsSelectorCopy(interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage()), key);
  }

  /** Provider ids currently showing raw URL/key fields. A connected provider defaults to collapsed. */
  private editingProviders = new Set<string>();
  /** Open/closed state of each section, kept across display() redraws so a change never snaps a section shut. */
  private openSections = new Map<string, boolean>();
  /** Sign in with GitHub in progress: survives redraws of the tab. */
  private githubSignIns = new Map<string, { code: DeviceCode; controller: AbortController }>();
  /** Last Check connectors result per connector, kept across redraws. */
  private connectorCheck = new Map<string, ConnectorCheckView>();
  /** The settings search, kept across redraws so changing a setting doesn't clear it. */
  private searchQuery = '';

  constructor(app: App, private plugin: MarginaliaPlugin) {
    super(app, plugin);
  }

  /** Opens one section on the next redraw (the chat's Plugins and Connections panels link here). */
  revealSection(id: string): void {
    this.searchQuery = '';
    this.openSections.set(id, true);
  }

  /** Scrolls an already drawn section into view. */
  scrollToSection(id: string): void {
    window.setTimeout(() => {
      const section = this.containerEl.querySelector<HTMLDetailsElement>(`details[data-section-id="${id}"]`);
      if (!section) return;
      section.open = true;
      section.scrollIntoView({ block: 'start' });
    }, 50);
  }

  /** Same derivation view.ts's pluginDirPath() uses — the plugin's own folder inside the vault, where assets/ ships alongside main.js/manifest.json/styles.css. */
  private pluginDirPath(): string {
    const adapter = this.app.vault.adapter;
    const base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : '';
    return path.join(base, '.obsidian', 'plugins', 'marginalia');
  }

  display(): void {
    const { containerEl } = this;
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const t = (english: CoreText) => coreText(locale, english);
    const previousScrollTop = containerEl.scrollTop;
    containerEl.empty();
    containerEl.setAttr('lang', locale);
    containerEl.setAttr('dir', locale === 'ar' ? 'rtl' : 'ltr');
    containerEl.addClass('marginalia-settings-root');
    containerEl.createEl('p', {
      text: t('To start, connect a model and check that the engine is ready. Everything after that is optional.'),
      cls: 'setting-item-description',
    });
    const search = containerEl.createEl('input', {
      cls: 'marginalia-settings-search',
      attr: { type: 'search', placeholder: t('Search settings, for example “approvals” or “MCP”'), 'aria-label': t('Search settings'), spellcheck: 'false' },
    });
    search.value = this.searchQuery;
    const searchResult = containerEl.createDiv({ cls: 'marginalia-settings-search-result setting-item-description', attr: { 'aria-live': 'polite' } });
    search.addEventListener('input', () => { this.searchQuery = search.value; this.applySearch(searchResult); });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; this.searchQuery = ''; this.applySearch(searchResult); }
    });

    const language = normalizeLanguageSettings(this.plugin.settings.language);
    const words = languageUi(locale);
    const languages = Object.entries(LANGUAGES);
    this.renderOrganizationPolicy(containerEl);
    const languageSection = this.section(containerEl, 'language', words[0], words[1], true);
    const languageChoice = (name: string, key: 'interface', options: Record<string, string>) => {
      new Setting(languageSection.body).setName(i18nT(name)).addDropdown((dropdown) => {
        dropdown.addOptions(options).setValue(language[key]).onChange(async (value) => {
          const next = normalizeLanguageSettings({ ...language, [key]: value });
          this.plugin.settings.language = next;
          await this.plugin.saveSettings();
          window.dispatchEvent(new Event('marginalia-language-changed'));
          this.display();
        });
      });
    };
    const masterWords = languageMasterUi(locale);
    languageChoice(masterWords[0], 'interface', { auto: words[3], ...Object.fromEntries(languages) });
    const overrides = languageSection.body.createEl('details');
    overrides.createEl('summary', { text: i18nT(masterWords[1]) });
    overrides.open = language.reply !== 'master' || language.document !== 'master';
    overrides.createEl('p', { text: i18nT(masterWords[3]), cls: 'setting-item-description' });
    const overrideChoice = (name: string, key: 'reply' | 'document', options: Record<string, string>) => {
      new Setting(overrides).setName(i18nT(name)).addDropdown((dropdown) => {
        dropdown.addOptions(options).setValue(language[key]).onChange(async (value) => {
          this.plugin.settings.language = normalizeLanguageSettings({ ...language, [key]: value });
          await this.plugin.saveSettings();
          window.dispatchEvent(new Event('marginalia-language-changed'));
          this.display();
        });
      });
    };
    overrideChoice(words[4], 'reply', { master: masterWords[2], match: words[5], ...Object.fromEntries(languages) });
    overrideChoice(words[6], 'document', { master: masterWords[2], source: words[7], reply: words[8], ...Object.fromEntries(languages) });
    languageSection.body.createEl('p', { text: i18nT(words[9]), cls: 'setting-item-description' });
    languageSection.body.createEl('p', { text: i18nT(words[10]), cls: 'setting-item-description' });

    // Choose the runtime first; subscription chats do not require an API provider.
    const engine = this.section(containerEl, 'engine', t('Chat runtime'), t('Choose the local program that runs your chat.'), true);
    this.renderAgentRuntime(engine.body, (ready) => {
      engine.setStatus(ready ? t('Ready') : t('Needs setup'), ready ? 'ok' : 'warn');
      if (!ready && !this.openSections.has('engine')) engine.details.open = true;
    });
    this.renderFileToolsSetup(engine.body, locale);

    const connected = this.plugin.settings.providers.filter((p) => p.models.length > 0).length;
    const models = this.section(containerEl, 'models', t('API providers'), settingsSectionCopy(locale, 'models'), !this.plugin.settings.agentRuntime.selectedRuntime || this.plugin.settings.agentRuntime.selectedRuntime === 'opencode' || this.plugin.settings.agentRuntime.selectedRuntime === 'builtin');
    models.setStatus(connected ? `${connected} connected` : t('Not connected'), connected ? 'ok' : ['claude', 'codex', 'gemini'].includes(this.plugin.settings.agentRuntime.selectedRuntime || '') ? undefined : 'warn');
    this.renderProviders(models.body);
    const network = this.section(containerEl, 'network', i18nT('Network and web search'), i18nT('Proxy, your organization’s certificates, internal servers, and the web search service. For every edition.'));
    this.renderNetworkAndWebSearch(network.body, (text, tone) => network.setStatus(text, tone));
    const research = this.section(containerEl, 'agent-team', t('Agent team'), settingsSectionCopy(locale, 'agentTeam'));
    renderAgentTeamSettings(research.body, this.plugin.settings, () => this.plugin.saveSettings(), () => this.display());

    const access = this.section(containerEl, 'access', t('Access level'), settingsSectionCopy(locale, 'access'));
    access.setStatus(permissionUi(locale, this.plugin.settings.agentPermissionProfile).label);
    this.renderAccessLevel(access.body);

    const fileLinks = this.section(containerEl, 'file-links', t('File links'), settingsSectionCopy(locale, 'fileLinks'));
    renderLinkSettings(fileLinks.body, this.app);

    const appearance = this.section(containerEl, 'appearance', t('Appearance'), settingsSectionCopy(locale, 'appearance'));
    this.renderAppearance(appearance.body, (text) => appearance.setStatus(text));
    new Setting(appearance.body)
      .setName(i18nT('Where Marginalia opens'))
      .setDesc(i18nT('Full window: the chat fills Obsidian, and previews open beside it. Sidebar: the chat sits in the left sidebar, and previews open as tabs. Takes effect the next time you open Marginalia.'))
      .addDropdown((d) => d.addOptions({ full: i18nT('Full window'), sidebar: i18nT('Sidebar') }).setValue(this.plugin.settings.chatPlacement ?? 'full').onChange(async (v) => {
        this.plugin.settings.chatPlacement = v === 'sidebar' ? 'sidebar' : 'full';
        await this.plugin.saveSettings();
      }));

    const moveNotes = this.section(containerEl, 'move-notes', i18nT('Bring your notes into Obsidian'), i18nT('Pick where your notes are now, or choose your own vault to tidy it. Nothing changes until you say so, and a checked backup is made first.'));
    new Setting(moveNotes.body).setName(i18nT('Bring my notes into Obsidian')).addButton((b) => b.setButtonText(i18nT('Bring my notes into Obsidian')).onClick(() => new NoteMoveModal(this.app, this.plugin).open()));
    new Setting(moveNotes.body).setName(i18nT('Organize my notes and folders')).addButton((b) => b.setButtonText(i18nT('Organize my notes and folders')).onClick(() => new NoteMoveModal(this.app, this.plugin, 'obsidian').open()));
    new Setting(moveNotes.body).setName(i18nT('Undo a Marginalia move')).addButton((b) => b.setButtonText(i18nT('Undo a Marginalia move')).onClick(() => new UndoMoveModal(this.app).open()));

    const howIWork = this.section(containerEl, 'how-i-work', t('How I work'), settingsSectionCopy(locale, 'howIWork'));
    howIWork.setStatus(this.plugin.habits.enabled ? i18nT('Learning') : i18nT('Off'));
    this.renderHowIWork(howIWork.body, () => this.display());
    new Setting(howIWork.body).setName(i18nT('Preferred file format')).setDesc(i18nT('Used when a file is needed and this format fits the task. Questions and advice stay in chat; you can request a specific format.')).addDropdown((d) => {
      d.addOptions(Object.fromEntries(Object.keys(WORK_FORMATS).map(key => [key, workFormatUiCopy(locale, key as keyof typeof WORK_FORMATS).label]))).setValue(this.plugin.settings.preferredWorkFormat ?? 'docx').onChange(async (value) => {
        this.plugin.settings.preferredWorkFormat = value as keyof typeof WORK_FORMATS;
        await this.plugin.saveSettings();
      });
    });
    new Setting(howIWork.body).setName(i18nT('Your name on tracked changes')).setDesc(i18nT('Shown on your edits and comments in Word documents, as Word shows a reviewer’s name. Leave blank to use this computer’s user name.')).addText((t) => {
      t.setPlaceholder(i18nT('Your name')).setValue(this.plugin.settings.reviewAuthorName ?? '').onChange(async (value) => {
        this.plugin.settings.reviewAuthorName = value.trim();
        await this.plugin.saveSettings();
      });
    });
    new Setting(howIWork.body).setName(i18nT('Your name for document forms')).setDesc(i18nT('Suggested as the lead author when you fill a Halcyon or Crownline form. You can change it for each file.')).addText((t) => {
      t.setPlaceholder(i18nT('Your name')).setValue(this.plugin.settings.documentAuthorName ?? '').onChange(async (value) => {
        this.plugin.settings.documentAuthorName = value.trim();
        await this.plugin.saveSettings();
      });
    });
    new Setting(howIWork.body).setName(i18nT('Your organization for document forms')).setDesc(i18nT('Suggested as the authoring organization. It may differ from the organization named on a template.')).addText((t) => {
      t.setPlaceholder(i18nT('Your organization')).setValue(this.plugin.settings.documentAuthoringOrg ?? '').onChange(async (value) => {
        this.plugin.settings.documentAuthoringOrg = value.trim();
        await this.plugin.saveSettings();
      });
    });

    const goals = this.section(containerEl, 'personal-goals', t('My objectives and yearly goals'), settingsSectionCopy(locale, 'goals'));
    goals.setStatus(this.plugin.performanceGoals.objectives.trim() ? i18nT('On file') : i18nT('Not set'));
    this.renderPerformanceGoals(goals.body, () => goals.setStatus(this.plugin.performanceGoals.objectives.trim() ? i18nT('On file') : i18nT('Not set')));

    const team = this.section(containerEl, 'team', t('My team'), settingsSectionCopy(locale, 'team'));
    team.setStatus(normalizeTeamConfig(this.plugin.settings.team).folder);
    this.renderTeam(team.body);

    const shared = this.section(containerEl, 'shared', t('Shared folder'), settingsSectionCopy(locale, 'shared'));
    shared.setStatus(this.plugin.settings.shared?.shareRoot ? 'On' : i18nT('Off'), this.plugin.settings.shared?.shareRoot ? 'ok' : 'neutral');
    this.renderShared(shared.body);

    const images = this.section(containerEl, 'images', t('Image generation'), settingsSectionCopy(locale, 'images'));
    images.setStatus(this.plugin.settings.imageGeneration?.model || i18nT('Off'), this.plugin.settings.imageGeneration?.model ? 'ok' : 'neutral');
    this.renderImageGeneration(images.body, (text, tone) => images.setStatus(text, tone));

    const transcription = this.section(containerEl, 'transcription', t('Transcription'), settingsSectionCopy(locale, 'transcription'));
    transcription.setStatus(this.plugin.settings.transcription?.model || i18nT('Off'), this.plugin.settings.transcription?.model ? 'ok' : 'neutral');
    this.renderTranscription(transcription.body, (text, tone) => transcription.setStatus(text, tone));

    if (!isPersonalEdition()) {
      const license = this.section(containerEl, 'license', i18nT('License'), i18nT('Compare Free, Pro, Manage and Team, or paste a license key. Keys are checked on this computer.'));
      this.renderLicense(license.body, (text, tone) => license.setStatus(text, tone));
    }

    this.renderCapabilityPrimer(containerEl);
    const skills = this.section(containerEl, 'skills', t('Skills'), settingsSectionCopy(locale, 'skills'));
    this.renderSkills(skills.body, (text) => skills.setStatus(text));

    const connectors = this.section(containerEl, 'connectors', t('Connectors'), settingsSectionCopy(locale, 'connectors'));
    this.renderConnectors(connectors.body, (text) => connectors.setStatus(text));

    const plugins = this.section(containerEl, 'plugins', t('Plugins'), settingsSectionCopy(locale, 'plugins'));
    this.renderAgentPlugins(plugins.body, (text) => plugins.setStatus(text));

    const marketplaces = this.section(containerEl, 'connected-marketplaces', t('Plugin marketplaces'), settingsSectionCopy(locale, 'marketplaces'));
    this.renderConnectedMarketplaces(marketplaces.body, (text, tone) => marketplaces.setStatus(text, tone));

    this.renderPluginMarketplaces(this.section(containerEl, 'marketplaces', t('Browse other listings'), settingsSectionCopy(locale, 'browse')).body);

    const github = this.section(containerEl, 'github', 'GitHub', settingsSectionCopy(locale, 'github'));
    const githubReady = githubConnectionsOf(this.plugin.settings).filter((c) => c.token && !c.signInExpired).length;
    github.setStatus(githubReady ? `${githubReady} connected` : i18nT('Not set'));
    this.renderGitHubConnections(github.body);

    const usage = this.section(containerEl, 'usage', t('Usage counts'), settingsSectionCopy(locale, 'usage'));
    usage.setStatus(this.plugin.settings.analytics?.enabled ? 'On' : i18nT('Off'));
    this.renderAnalytics(usage.body);

    const companions = this.section(containerEl, 'companions', t('Companion tools'), settingsSectionCopy(locale, 'companions'));
    this.renderVaultCapabilities(companions.body);
    this.renderEvidenceSources(companions.body);

    const troubleshooting = this.section(containerEl, 'troubleshooting', t('Troubleshooting'), settingsSectionCopy(locale, 'troubleshooting'));
    this.renderStorageAndLogging(troubleshooting.body);

    this.renderPhilosophy(this.section(containerEl, 'philosophy', t('Why Marginalia works this way'), settingsSectionCopy(locale, 'philosophy')).body);
    this.applySearch(searchResult);
    window.requestAnimationFrame(() => {
      containerEl.scrollTop = previousScrollTop;
    });
  }

  /**
   * One collapsible group: a heading and a one-line description that can be
   * read without opening it, plus an optional status chip on the right so a
   * closed section still shows whether it needs attention.
   */
  /**
   * Connected marketplaces, run by the same manager as /plugin in the chat:
   * connect, search, install, uninstall, update and remove, with no commands
   * to type. Changes reach new conversations.
   */
  private renderConnectedMarketplaces(containerEl: HTMLElement, setStatus: (text: string, tone?: 'ok' | 'warn' | 'neutral') => void): void {
    const addRow = containerEl.createDiv({ cls: 'marginalia-provider-links' });
    const sourceInput = addRow.createEl('input', { attr: { type: 'text', placeholder: i18nT('owner/repo, a GitHub link, a marketplace.json link, or a folder'), 'aria-label': i18nT('Marketplace to connect') } });
    sourceInput.classList.add('marginalia-marketplace-source');
    const connectBtn = addRow.createEl('button', { text: i18nT('Connect'), cls: 'mod-cta' });
    const searchInput = containerEl.createEl('input', { attr: { type: 'search', placeholder: i18nT('Search plugins in your marketplaces'), 'aria-label': i18nT('Search plugins in connected marketplaces') } });
    searchInput.classList.add('marginalia-marketplace-search');
    const filterRow = containerEl.createDiv({ cls: 'marginalia-provider-links' });
    const installedOnly = filterRow.createEl('label');
    const installedBox = installedOnly.createEl('input', { attr: { type: 'checkbox' } });
    installedOnly.createSpan({ text: i18nT(' Installed only') });
    const listEl = containerEl.createDiv({ cls: 'setting-item-description' });
    let overview: Awaited<ReturnType<typeof this.plugin.marketplaceOverview>> = [];
    let busy = false;

    const act = async (button: HTMLButtonElement | null, command: string, working: string) => {
      if (busy) return;
      busy = true;
      const label = button?.textContent ?? '';
      if (button) { button.disabled = true; button.setText(i18nT(working)); }
      try {
        const result = await this.plugin.executePluginCommand(command);
        new Notice(i18nT(result.message.split('\n')[0]), 8000);
      } catch (err) {
        new Notice(i18nT((err as Error).message), 12000);
      } finally {
        busy = false;
        if (button) { button.disabled = false; button.setText(i18nT(label)); }
        await load();
      }
    };

    const render = () => {
      listEl.empty();
      if (!overview.length) {
        listEl.setText(i18nT('No marketplace connected yet. Enter one above and click Connect.'));
        setStatus(i18nT('None connected'), 'neutral');
        return;
      }
      const installedCount = overview.reduce((n, m) => n + m.plugins.filter((p) => p.installed).length, 0);
      setStatus(`${overview.length} connected · ${installedCount} installed`, 'ok');
      const query = searchInput.value.trim().toLowerCase();
      for (const market of overview) {
        const head = listEl.createDiv({ cls: 'marginalia-provider-links' });
        head.createEl('strong', { text: i18nT(market.name) });
        head.createSpan({ text: i18nT(" · {0} plugins · updated {1}", market.plugins.length, market.updatedAt ? new Date(market.updatedAt).toLocaleDateString() : 'never') });
        const auto = head.createEl('label');
        const autoBox = auto.createEl('input', { attr: { type: 'checkbox' } });
        autoBox.checked = market.autoUpdate;
        auto.createSpan({ text: i18nT(' Keep up to date') });
        autoBox.onchange = () => void act(null, `/plugin marketplace auto-update ${market.name} ${autoBox.checked ? 'on' : 'off'}`, '');
        const updateBtn = head.createEl('button', { text: i18nT('Update now') });
        updateBtn.onclick = () => void act(updateBtn, `/plugin marketplace update ${market.name}`, 'Updating…');
        const removeBtn = head.createEl('button', { text: i18nT('Remove') });
        removeBtn.onclick = () => {
          if (window.confirm(i18nT("Remove {0} and the plugins installed from it?", market.name))) void act(removeBtn, `/plugin marketplace remove ${market.name}`, 'Removing…');
        };
        const shown = market.plugins
          .filter((p) => !installedBox.checked || p.installed)
          .filter((p) => !query || [p.name, p.description, p.category].join(' ').toLowerCase().includes(query))
          .sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name));
        const list = listEl.createEl('ul', { cls: 'marginalia-skill-list' });
        for (const p of shown.slice(0, 40)) {
          const item = list.createEl('li');
          item.createEl('strong', { text: i18nT(p.name) });
          if (p.category) item.createSpan({ text: ` · ${p.category}` });
          if (p.installed) item.createSpan({ text: i18nT(" · installed{0}", p.version ? ` ${p.version}` : '') });
          if (p.description) item.createDiv({ text: i18nT(p.description) });
          const actions = item.createDiv({ cls: 'marginalia-provider-links' });
          if (p.installed) {
            const update = actions.createEl('button', { text: i18nT('Update') });
            update.onclick = () => void act(update, `/plugin update ${p.id}`, 'Updating…');
            const remove = actions.createEl('button', { text: i18nT('Uninstall') });
            remove.onclick = () => void act(remove, `/plugin uninstall ${p.id}`, 'Removing…');
          } else {
            const install = actions.createEl('button', { text: i18nT('Install'), cls: 'mod-cta' });
            install.onclick = () => void act(install, `/plugin install ${p.id}`, 'Installing…');
          }
        }
        if (shown.length > 40) listEl.createDiv({ text: i18nT("Showing 40 of {0}. Search to narrow the list.", shown.length) });
        if (!shown.length) listEl.createDiv({ text: query || installedBox.checked ? i18nT('No plugins here match.') : i18nT('This marketplace lists no plugins.') });
      }
    };

    const load = async () => {
      try {
        overview = await this.plugin.marketplaceOverview();
      } catch (err) {
        overview = [];
        listEl.setText(i18nT((err as Error).message));
        setStatus(i18nT('Unavailable'), 'warn');
        return;
      }
      render();
    };

    connectBtn.onclick = () => {
      const source = sourceInput.value.trim();
      if (!source) {
        new Notice(i18nT('Enter a marketplace first: owner/repo, a GitHub link, a marketplace.json link or a folder.'));
        return;
      }
      void act(connectBtn, `/plugin marketplace add "${source.replace(/"/g, '')}"`, 'Connecting…').then(() => { sourceInput.value = ''; });
    };
    searchInput.oninput = render;
    installedBox.onchange = render;
    void load();
  }

  /**
   * Before Skills, Connectors and Plugins: what the words mean, how they fit
   * together, and where to start, for someone who has never met them.
   */
  private renderCapabilityPrimer(containerEl: HTMLElement): void {
    const box = containerEl.createDiv({ cls: 'marginalia-settings-primer' });
    box.createEl('p', { text: i18nT("New to skills and plugins? {0}", HOW_THEY_FIT) });
    const details = box.createEl('details');
    details.createEl('summary', { text: i18nT('What these words mean, and where to start') });
    const list = details.createEl('dl');
    for (const t of PLAIN_TERMS) {
      list.createEl('dt', { text: i18nT(t.term) });
      const dd = list.createEl('dd');
      dd.createSpan({ text: `${t.meaning} ${t.like} ` });
      dd.createEl('em', { text: i18nT(t.todo) });
    }
    details.createEl('p', { text: i18nT('Where to start:') });
    const steps = details.createEl('ol');
    for (const step of WHERE_TO_START) steps.createEl('li', { text: i18nT(step) });
  }

  /**
   * Filters to what matches every word typed: a section whose name,
   * description or other names match shows whole; otherwise only its
   * matching rows show, and the section opens. Clearing the search puts
   * every section back as you left it.
   */
  private applySearch(resultEl: HTMLElement): void {
    const words = this.searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (text: string) => { const lower = text.toLowerCase(); return words.every(word => lower.includes(word)); };
    const sections = Array.from(this.containerEl.querySelectorAll<HTMLDetailsElement>(':scope > details.marginalia-settings-section'));
    let shownSections = 0;
    let shownRows = 0;
    for (const details of sections) {
      const body = details.querySelector<HTMLElement>(':scope > .marginalia-settings-section-body');
      const children = body ? Array.from(body.children) as HTMLElement[] : [];
      if (!words.length) {
        details.removeClass('is-search-hidden');
        for (const child of children) child.removeClass('is-search-hidden');
        if (details.dataset.openBeforeSearch !== undefined) details.open = details.dataset.openBeforeSearch === 'true';
        delete details.dataset.openBeforeSearch;
        continue;
      }
      if (details.dataset.openBeforeSearch === undefined) details.dataset.openBeforeSearch = String(details.open);
      const heading = `${details.querySelector('summary')?.textContent ?? ''} ${details.dataset.keywords ?? ''}`;
      const wholeSection = matches(heading);
      let rows = 0;
      for (const child of children) {
        const show = wholeSection || matches(child.textContent ?? '');
        child.toggleClass('is-search-hidden', !show);
        if (show && !wholeSection) rows += 1;
      }
      const show = wholeSection || rows > 0;
      details.toggleClass('is-search-hidden', !show);
      if (show) {
        details.open = true;
        shownSections += 1;
        shownRows += rows;
      }
    }
    resultEl.setText(!words.length ? '' : shownSections === 0
      ? i18nT("Nothing matches “{0}”. Try another word, such as “approvals”, “email” or “token”.", this.searchQuery.trim())
      : i18nT("Showing {0} {1}{2}. Press Esc to clear.", shownSections, shownSections === 1 ? 'section' : 'sections', shownRows ? i18nT(" ({0} matching {1})", shownRows, shownRows === 1 ? 'setting' : 'settings') : ''));
  }

  /** Organization policy (services/adminPolicy.ts): shown first, only when a policy file exists. */
  private renderOrganizationPolicy(containerEl: HTMLElement): void {
    const load = this.plugin.policyLoad;
    if (!load.policy && !load.problems.length) return;
    const who = load.policy?.organization ?? 'your organization';
    const box = this.section(containerEl, 'organization', i18nT("Managed by {0}", who), i18nT('Some choices here are set by your organization and can’t be changed in Settings.'), true);
    const applied = Boolean(load.policy);
    const partial = applied && proOnlyPolicyParts(load.policy) && !hasProFeature('admin_policy');
    box.setStatus(applied ? (partial ? i18nT('Partly applied') : i18nT('Applied')) : i18nT('Not applied'), applied && !partial ? 'ok' : 'warn');
    if (load.policy) {
      if (partial) box.body.createEl('p', { cls: 'setting-item-description marginalia-pro-note', text: i18nT("{0}'s restrictions are applied. The required Word template and writing guide need Marginalia Pro. {1}", who, proFeatureHint('admin_policy')) });
      const list = box.body.createEl('ul', { cls: 'setting-item-description' });
      for (const line of describePolicy(load.policy)) list.createEl('li', { text: i18nT(line) });
    }
    for (const line of this.plugin.policyEffect.changed) box.body.createEl('p', { cls: 'setting-item-description', text: i18nT(line) });
    for (const problem of load.problems) box.body.createEl('p', { cls: 'setting-item-description mod-warning', text: i18nT(problem) });
    if (load.policy?.contact) box.body.createEl('p', { cls: 'setting-item-description', text: i18nT("To ask for a change, contact {0}.", load.policy.contact) });
    const file = box.body.createEl('p', { cls: 'setting-item-description', text: i18nT("Policy file: {0}", load.file) });
    file.addClass('marginalia-code-desc');
    new Setting(box.body).addButton((b) => b.setButtonText(i18nT('Check again')).onClick(async () => {
      this.plugin.applyAdminPolicy(true);
      await this.plugin.saveSettings();
      this.display();
    }));
  }

  private section(
    parent: HTMLElement,
    id: string,
    title: string,
    description: string,
    defaultOpen = false,
  ): { details: HTMLDetailsElement; body: HTMLElement; setStatus(text: string, tone?: 'ok' | 'warn' | 'neutral'): void } {
    const details = parent.createEl('details', { cls: 'marginalia-settings-section' });
    details.dataset.sectionId = id;
    details.dataset.keywords = SECTION_SEARCH_WORDS[id] ?? '';
    details.open = this.openSections.get(id) ?? defaultOpen;
    const summary = details.createEl('summary');
    const heading = summary.createDiv({ cls: 'marginalia-settings-section-heading' });
    heading.createEl('h3', { text: i18nT(title) });
    heading.createDiv({ cls: 'marginalia-settings-section-desc', text: i18nT(description) });
    const status = summary.createSpan({ cls: 'marginalia-settings-section-status' });
    status.hide();
    // Opening for a search match isn't your choice, so it isn't remembered.
    details.addEventListener('toggle', () => { if (!this.searchQuery.trim()) this.openSections.set(id, details.open); });
    const body = details.createDiv({ cls: 'marginalia-settings-section-body' });
    return {
      details,
      body,
      setStatus: (text, tone = 'neutral') => {
        status.setText(i18nT(text));
        status.className = `marginalia-settings-section-status is-${tone}`;
        status.toggle(!!text);
      },
    };
  }

  /**
   * The organization's Word template. Chosen once; Marginalia copies it into Marginalia/Templates/ so every
   * agent runtime finds it (doc-tools docx-write and docx-template-fill), and Word documents come out in it.
   */
  private wordTemplateSetting(containerEl: HTMLElement): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const template = (key: Parameters<typeof wordTemplateCopy>[1], values?: Record<string, string>) => wordTemplateCopy(locale, key, values);
    const adapter = this.app.vault.adapter;
    const base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : '';
    const folder = TEMPLATE_FOLDER;
    const managedPolicy = activePolicy();
    if (managedPolicy?.requiredWordTemplate || managedPolicy?.invalidWordTemplate) {
      new Setting(containerEl).setName(i18nT(template('name'))).setDesc(managedPolicy.invalidWordTemplate
        ? i18nT('The Word template path in your organization’s policy needs fixing. Ask IT for help.')
        : i18nT("Managed by your organization: {0}. Ask IT to change it.", managedPolicy.requiredWordTemplate));
      return;
    }
    let current = '';
    try { current = base ? readFileSync(path.join(base, folder, TEMPLATE_POINTER), 'utf8').trim() : ''; } catch { /* none chosen */ }
    const row = new Setting(containerEl)
      .setName(i18nT(template('name')))
      .setDesc(current
        ? i18nT(template('current', { name: current, folder }))
        : i18nT(template('chooseHelp')));
    row.addButton((b) => b.setButtonText(i18nT(template(current ? 'change' : 'choose'))).onClick(async () => {
      const picked = await this.pickFile(template('pick'), [{ name: template('name'), extensions: ['dotx', 'docx'] }]);
      if (!picked || !base) return;
      try {
        await ensureVaultFolder(this.app, folder);
        const pickedName = path.basename(picked);
        const parsedName = path.parse(pickedName);
        let name = pickedName;
        for (let n = 2; await adapter.exists(`${folder}/${name}`); n++) {
          name = `${parsedName.name} (${n})${parsedName.ext}`;
        }
        await adapter.writeBinary(`${folder}/${name}`, new Uint8Array(readFileSync(picked)).buffer);
        await adapter.write(`${folder}/${TEMPLATE_POINTER}`, `${name}\n`);
        new Notice(i18nT(template('set', { name })));
        this.display();
      } catch (err) { new Notice(i18nT(template('setFailed', { error: (err as Error).message })), 8000); }
    }));
    if (current) row.addButton((b) => b.setButtonText(i18nT(template('stop'))).onClick(async () => {
      try {
        // Keep an empty pointer so the writer does not auto-select the file that remains in this folder.
        await adapter.write(`${folder}/${TEMPLATE_POINTER}`, '');
        new Notice(i18nT(template('stopped', { name: current, folder })));
        this.display();
      } catch (err) { new Notice(i18nT(template('setFailed', { error: (err as Error).message })), 8000); }
    }));
  }

  private pickFile(title: string, filters: { name: string; extensions: string[] }[]): Promise<string | undefined> {
    if (remote?.dialog) {
      return remote.dialog.showOpenDialog({ title, filters, properties: ['openFile'] }).then((r) => (r.canceled ? undefined : r.filePaths[0]), (err: Error) => { new Notice(i18nT("Could not open the file picker: {0}", err.message)); return undefined; });
    }
    return new Promise((resolve) => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(',');
      picker.onchange = () => { const f = picker.files?.[0]; resolve(f ? (webUtils?.getPathForFile?.(f) || (f as File & { path?: string }).path) : undefined); };
      picker.click();
    });
  }

  private browseForFolder(onSelected: (folder: string) => void, currentFolder = ''): void {
    if (remote?.dialog) {
      void remote.dialog
        .showOpenDialog({ title: i18nT('Choose a folder'), ...(currentFolder ? { defaultPath: currentFolder } : {}), properties: ['openDirectory'] })
        .then((result) => {
          if (!result.canceled && result.filePaths[0]) onSelected(result.filePaths[0]);
        })
        .catch((err: Error) => new Notice(i18nT("Could not open the folder picker: {0}", err.message)));
      return;
    }
    // Fallback when Electron's remote dialog isn't exposed. A directory input
    // reports files, not the folder, so an empty folder can't be picked here.
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.setAttribute('webkitdirectory', '');
    picker.multiple = true;
    picker.hidden = true;
    document.body.appendChild(picker);
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.remove();
      if (!file) {
        new Notice(i18nT('That folder is empty, so it can’t be picked here. Type its path in the box instead.'));
        return;
      }
      const absoluteFile = webUtils.getPathForFile(file);
      const relativeParts = file.webkitRelativePath.split('/').filter(Boolean);
      const folder = relativeParts.length > 1
        ? path.resolve(absoluteFile, ...new Array<string>(relativeParts.length - 1).fill('..'))
        : path.dirname(absoluteFile);
      onSelected(folder);
    }, { once: true });
    window.addEventListener('focus', () => window.setTimeout(() => picker.remove(), 500), { once: true });
    picker.click();
  }

  /** The same lists, switches and search as the chat's Plugins panel, inside a Settings section. */
  private mountBrowser(containerEl: HTMLElement, tab: PanelTab, onChanged: (catalog: CapabilityCatalog) => void): void {
    const vaultPath = this.app.vault.adapter instanceof FileSystemAdapter ? this.app.vault.adapter.getBasePath() : undefined;
    new CapabilityBrowser(this.app, containerEl.createDiv({ cls: 'marginalia-settings-browser' }), {
      languageSettings: this.plugin.settings.language,
      load: () => loadCatalogInputs(this.plugin.settings, this.pluginDirPath(), vaultPath),
      settings: this.plugin.settings,
      save: () => this.plugin.saveSettings(),
      onUse: () => undefined,
      onManage: () => undefined,
      onChanged,
    }, { tabs: [tab] }).mount();
  }

  private renderAgentPlugins(containerEl: HTMLElement, setStatus: (text: string) => void): void {
    containerEl.createEl('p', {
      text: i18nT('Each plugin adds its skills, connectors and commands at once. Turn one off to leave it out of new conversations; nothing is deleted, and it stays listed here.'),
      cls: 'setting-item-description',
    });

    this.mountBrowser(containerEl, 'plugins', (catalog) => {
      const plugins = catalog.plugins.filter((plugin) => plugin.key);
      setStatus(plugins.length ? `${plugins.filter((plugin) => plugin.on).length} on` : i18nT('None found'));
    });

    for (const [index, folder] of this.plugin.settings.agentPluginFolders.entries()) {
      new Setting(containerEl)
        .setName(i18nT("Extra plugin folder {0}", index + 1))
        .addText((text) => text.setValue(folder).onChange(async (value) => {
          this.plugin.settings.agentPluginFolders[index] = value.trim();
          await this.plugin.saveSettings();
        }))
        .addButton((button) => button.setButtonText(i18nT('Browse…')).onClick(() => {
          this.browseForFolder((picked) => {
            this.plugin.settings.agentPluginFolders[index] = picked;
            void this.plugin.saveSettings().then(() => this.display());
          }, folder);
        }))
        .addButton((button) => button.setButtonText(i18nT('Remove')).onClick(async () => {
          this.plugin.settings.agentPluginFolders.splice(index, 1);
          await this.plugin.saveSettings();
          this.display();
        }));
    }

    const actions = new Setting(containerEl);
    actions.addButton((button) => button.setButtonText(i18nT('Add plugin folder…')).setCta().onClick(() => {
      this.browseForFolder((folder) => {
        if (!this.plugin.settings.agentPluginFolders.includes(folder)) this.plugin.settings.agentPluginFolders.push(folder);
        void this.plugin.saveSettings().then(() => this.display());
      });
    }));
    actions.addButton((button) => button.setButtonText(i18nT('Type a path')).onClick(async () => {
      this.plugin.settings.agentPluginFolders.push('');
      await this.plugin.saveSettings();
      this.display();
    }));
  }

  /**
   * The one section here that configures nothing — collapsed by default,
   * last, for the person who wants to know why the tool is shaped the way
   * it is before trusting it with real judgment calls. The README links
   * the fuller docs/PHILOSOPHY.md, but a README isn't reachable from
   * inside an installed plugin, so the actual person using this needs it
   * here too, not only on GitHub.
   */
  private renderPhilosophy(containerEl: HTMLElement): void {
    const body = containerEl.createDiv({ cls: 'setting-item-description marginalia-philosophy' });
    new Setting(body)
      .setName(i18nT('The knowledge-work loop'))
      .setDesc(i18nT('The illustrated version of this page. Opens in your browser.'))
      .addButton((b) =>
        b
          .setButtonText(i18nT('Open'))
          .setCta()
          .onClick(() => {
            const isDark = document.body.classList.contains('theme-dark');
            const file = path.join(this.pluginDirPath(), 'assets', 'philosophy', isDark ? 'dark.html' : 'light.html');
            void shell.openPath(file).then((err) => {
              if (err) new Notice(i18nT("Could not open the philosophy page: {0}", err));
            });
          }),
      );
    body.createEl('p', {
      text:
        i18nT("Knowledge work runs on the same loop coding does, it's just never named the same way. Marginalia is organized around that loop, not around a menu of named techniques (ACH, premortem, and the rest still matter, they're tools inside the loop, not the product itself):", ),
    });
    const table = body.createEl('table', { cls: 'marginalia-philosophy-loop-table' });
    const thead = table.createEl('thead');
    const headRow = thead.createEl('tr');
    headRow.createEl('th', { text: i18nT('Coding') });
    headRow.createEl('th', { text: i18nT('Knowledge work') });
    const tbody = table.createEl('tbody');
    const pairs: [string, string][] = [
      [i18nT('Write it'), i18nT('Frame it')],
      [i18nT('Run it'), i18nT('Make it')],
      [i18nT('See what broke'), i18nT('Test it')],
      [i18nT('Fix it'), i18nT('Refine it')],
      [i18nT('Run again'), i18nT('Verify it')],
      [i18nT('Ship'), i18nT('Judge / release')],
    ];
    for (const [code, kw] of pairs) {
      const row = tbody.createEl('tr');
      row.createEl('td', { text: i18nT(code) });
      row.createEl('td', { text: i18nT(kw) });
    }
    body.createEl('p', {
      text:
        i18nT("The difference that matters: TEST here isn't \"have AI criticize it.\" It can mean checking against real conformance rules, searching for disconfirming evidence, or rerunning a calculation, the same way a test suite is a real check, not a vibe.", ),
    });
    body.createEl('p', { text: i18nT('Will this make me worse at my job?') }).addClass('marginalia-philosophy-question');
    body.createEl('p', {
      text:
        i18nT("It could, not from the loop itself, but from where cognition gets handed off. Finding gaps, checking compliance, rerunning calculations, searching for disconfirming evidence: safe to automate aggressively. Deciding which assumption is load-bearing, which explanation is right, whether a conclusion is warranted, whether to publish: yours to keep making, not something this should quietly finish for you. The rule this tool tries to follow: when a task is judgment-bearing, prefer asking you to make the key move before offering a finished answer, \"which assumption would most change your conclusion if it were false?\", not \"your key assumption is X.\"", ),
    });
    body.createEl('p', {
      text:
        i18nT("The real risk isn't AI use, it's losing ownership of the feedback loop, judgment, tested, seen to fail, corrected, learned from. Hide that cycle and the learning signal goes with it. Keep it visible and it works the other way.", ),
    });
  }

  /**
   * GitHub for the agent: Sign in with GitHub (device sign-in, which passes
   * through SAML single sign-on when an organization uses it) or a pasted
   * personal access token. Either way the token becomes the agent's
   * read-only `github` connector. A sign-in in progress lives on the tab, so
   * a redraw shows it again instead of losing it.
   */
  private renderGitHubConnections(containerEl: HTMLElement): void {
    const settings = this.plugin.settings;
    migrateGitHubConnections(settings, () => randomUUID());
    const connections = settings.githubConnections!;
    const plans = githubConnectorPlans(connections, augmentedPath());
    containerEl.createEl('p', {
      cls: 'setting-item-description',
      text: i18nT('Each connection becomes a read-only connector for the agent: github.com as “github”, others as “github-” plus their name. Check connectors (under Connectors) tests them.'),
    });
    connections.forEach((connection, index) => {
      const box = containerEl.createDiv({ cls: 'marginalia-provider-box marginalia-github-connection' });
      this.renderGitHub(box, connection, plans[index]);
    });
    if (!connections.length) containerEl.createDiv({ cls: 'setting-item-description', text: i18nT('No GitHub connections yet.') });
    new Setting(containerEl)
      .setName(i18nT('Add a GitHub connection'))
      .setDesc(i18nT('For github.com, a company GitHub Enterprise server, or a ghe.com address. Add one per host or account.'))
      .addButton((b) => b.setButtonText(i18nT('+ GitHub connection')).onClick(async () => {
        const host = connections.some((c) => githubHostKind(c.host) === 'dotcom') ? '' : 'github.com';
        connections.push({ id: randomUUID(), host, token: '' });
        await this.plugin.saveSettings();
        this.display();
      }));
  }

  private renderGitHub(containerEl: HTMLElement, connection: GitHubConnectionConfig, plan: GitHubConnectorPlan): void {
    const id = connection.id!;
    // Recomputed on demand: signing in or choosing how it runs changes whether the agent can use it.
    const livePlan = () => githubConnectorPlans(this.plugin.settings.githubConnections ?? [], augmentedPath()).find((p) => p.connection === connection) ?? plan;
    const kind = () => githubHostKind(connection.host);
    const dotCom = () => kind() === 'dotcom';
    const heading = containerEl.createDiv({ cls: 'marginalia-github-heading' });
    heading.createEl('strong', { text: connection.host ? i18nT(githubWebBase(connection.host).replace(/^https?:\/\//, '')) : i18nT('New connection') });
    heading.createSpan({ cls: 'setting-item-description', text: i18nT(" — the agent sees it as “{0}”", plan.name) });

    const statusEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-github-status', attr: { 'aria-live': 'polite' } });
    const describeStatus = () => {
      if (connection.signInExpired) statusEl.setText(i18nT('Your GitHub sign-in has expired, so the agent can’t use GitHub right now. Click Sign in with GitHub.'));
      else if (!connection.token) statusEl.setText(i18nT('Not connected.'));
      else if (connection.tokenSource === 'device') statusEl.setText(i18nT("Signed in with GitHub{0}.", connection.login ? i18nT(" as @{0}", connection.login) : ''));
      else statusEl.setText(i18nT("Using a pasted token{0}.", connection.login ? i18nT(" for @{0}", connection.login) : ''));
    };
    const agentUseEl = containerEl.createDiv({ cls: 'setting-item-description' });
    const describeAgentUse = () => agentUseEl.setText(!connection.token
      ? i18nT('Sign in, or paste a token, to let the agent read your repositories here.')
      : livePlan().problem
        ? i18nT("The agent can’t use this connection yet. {0}", livePlan().problem)
        : i18nT("The agent can read repositories, issues and pull requests here in new conversations (“{0}”). It can’t change anything on GitHub. Turn it off under Connectors. The token is locked with your computer’s keychain, like other keys.", plan.name));
    const refreshText = () => { describeStatus(); describeAgentUse(); };
    refreshText();

    new Setting(containerEl)
      .setName(i18nT('Host'))
      .setDesc(i18nT('github.com, or your company’s GitHub Enterprise address, such as github.mycompany.com.'))
      .addText((t) => t.setPlaceholder('github.com').setValue(connection.host).then((text) => {
        // Redraw once typing stops, so the name, server choice and sign-in app match the new host.
        text.inputEl.addEventListener('change', () => this.display());
      }).onChange(async (v) => {
        const next = v.trim() || 'github.com';
        if (next === connection.host) return;
        // A code from one host can't finish on another.
        this.githubSignIns.get(id)?.controller.abort();
        connection.host = next;
        refreshText();
        await this.plugin.saveSettings();
      }));

    // How the agent reaches this GitHub.
    const placeRow = new Setting(containerEl).setName(i18nT('How the agent reaches it'));
    if (kind() === 'server') {
      placeRow.setDesc(i18nT('GitHub Enterprise Server has no hosted connector, so GitHub’s own server runs on this computer, as a program or in Docker.'));
    } else {
      placeRow.setDesc(i18nT('GitHub’s hosted connector needs nothing installed. Choose “On this computer” if your network blocks it.'))
        .addDropdown((d) => d.addOptions({ hosted: i18nT('GitHub’s hosted connector'), local: i18nT('On this computer') })
          .setValue(githubServerPlace(connection))
          .onChange(async (v) => { connection.serverMode = v === 'local' ? 'local' : 'hosted'; await this.plugin.saveSettings(); this.display(); }));
    }
    if (githubServerPlace(connection) === 'local') {
      new Setting(containerEl)
        .setName(i18nT('Run GitHub’s server with'))
        .setDesc(i18nT('Its program (github-mcp-server, from GitHub’s releases page; copy it in on networks without internet) or Docker. Automatic uses the program if found, otherwise Docker.'))
        .addDropdown((d) => d.addOptions({ auto: i18nT('Automatic'), program: i18nT('GitHub’s server program'), docker: i18nT('Docker') })
          .setValue(connection.localRunner ?? 'auto')
          .onChange(async (v) => { connection.localRunner = v as GitHubConnectionConfig['localRunner']; await this.plugin.saveSettings(); this.display(); }));
      if ((connection.localRunner ?? 'auto') !== 'docker') {
        new Setting(containerEl)
          .setName(i18nT('Program location (optional)'))
          .setDesc(i18nT('Only if it isn’t found automatically. The full path to github-mcp-server, or github-mcp-server.exe on Windows.'))
          .addText((t) => t.setPlaceholder(process.platform === 'win32' ? i18nT('C:\\Tools\\github-mcp-server.exe') : '/usr/local/bin/github-mcp-server').setValue(connection.programPath ?? '')
            .onChange(async (v) => { connection.programPath = v.trim() || undefined; await this.plugin.saveSettings(); })
            .then((text) => { text.inputEl.addEventListener('change', () => this.display()); }));
      }
      const runner = resolveGitHubLocalRunner(connection, augmentedPath());
      containerEl.createDiv({ cls: 'setting-item-description', text: 'problem' in runner ? i18nT(runner.problem) : i18nT("Found: {0} at {1}.", runner.kind === 'docker' ? 'Docker' : i18nT("GitHub’s server program"), runner.command) });
    }

    // Sign in with GitHub
    const signInRow = new Setting(containerEl)
      .setName(i18nT('Sign in with GitHub'))
      .setDesc(i18nT('Opens GitHub in your browser and shows a short code to enter there. If your organization uses single sign-on, GitHub takes you through it. Replaces a pasted token.'));
    const panel = containerEl.createDiv({ cls: 'marginalia-github-device' });
    const messageEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-github-message', attr: { 'aria-live': 'polite' } });

    const openInBrowser = (url: string) => {
      try {
        const shell = (window as unknown as { require?: (id: string) => { shell?: { openExternal(u: string): Promise<void> } } }).require?.('electron')?.shell;
        if (shell) { void shell.openExternal(url); return; }
      } catch { /* fall back below */ }
      window.open(url, '_blank');
    };

    const drawPanel = () => {
      panel.empty();
      const flow = this.githubSignIns.get(id);
      if (!flow) { panel.hide(); return; }
      panel.show();
      panel.createDiv({ text: i18nT('Enter this code on GitHub:') });
      const codeEl = panel.createEl('code', { cls: 'marginalia-github-code', text: i18nT(flow.code.userCode) });
      const row = panel.createDiv({ cls: 'marginalia-github-device-actions' });
      const copy = row.createEl('button', { text: i18nT('Copy code') });
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(flow.code.userCode); copy.setText(i18nT('Copied')); }
        catch { window.getSelection()?.selectAllChildren(codeEl); copy.setText(i18nT('Selected; press Ctrl+C or ⌘C')); }
      };
      row.createEl('button', { text: i18nT('Open GitHub again') }).onclick = () => openInBrowser(flow.code.verificationUri);
      row.createEl('button', { text: i18nT('Cancel') }).onclick = () => flow.controller.abort();
      const timeEl = panel.createDiv({ cls: 'setting-item-description' });
      const tick = () => {
        if (!panel.isConnected || this.githubSignIns.get(id) !== flow) return;
        const left = Math.max(0, flow.code.expiresAt - Date.now());
        timeEl.setText(i18nT("Waiting for you on {0}. The code expires in {1}:{2}.", flow.code.verificationUri, Math.floor(left / 60000), String(Math.floor((left % 60000) / 1000)).padStart(2, '0')));
        if (left > 0) window.setTimeout(tick, 1000);
      };
      tick();
    };

    const drawSignInButtons = () => {
      signInRow.controlEl.empty();
      const busy = this.githubSignIns.has(id);
      signInRow.addButton((b) => b
        .setButtonText(connection.tokenSource === 'device' && connection.token && !connection.signInExpired ? i18nT('Sign in again') : i18nT('Sign in with GitHub'))
        .setCta()
        .setDisabled(busy)
        .onClick(() => void startSignIn()));
      if (connection.tokenSource === 'device' && connection.token) {
        signInRow.addButton((b) => b.setButtonText(i18nT('Sign out')).setDisabled(busy).onClick(async () => {
          Object.assign(connection, { token: '', tokenSource: undefined, login: undefined, refreshToken: undefined, expiresAt: undefined, refreshTokenExpiresAt: undefined, signInExpired: false, tokenVerifiedAt: undefined });
          await this.plugin.saveSettings();
          messageEl.empty();
          messageEl.createSpan({ text: i18nT('Signed out of GitHub in Marginalia. To remove its access on GitHub too, open ') });
          const link = messageEl.createEl('a', { text: i18nT('Authorized apps on GitHub'), href: `${githubWebBase(connection.host)}/settings/applications` });
          link.onclick = (e) => { e.preventDefault(); openInBrowser(link.href); };
          messageEl.createSpan({ text: '.' });
          orgEl.empty();
          refreshText();
          drawSignInButtons();
        }));
      }
    };

    const startSignIn = async () => {
      if (this.githubSignIns.has(id)) return;
      const clientId = effectiveGitHubClientId(connection);
      messageEl.setText('');
      if (!clientId) {
        messageEl.setText(dotCom()
          ? i18nT('Sign in with GitHub needs a GitHub app first. Open “Sign-in app” below to add its client ID, or paste a personal access token instead.')
          : i18nT('GitHub Enterprise Server needs its own sign-in app, registered on that server. Open “Sign-in app” below to add its client ID, or paste a personal access token instead.'));
        appDetails.open = true;
        return;
      }
      const controller = new AbortController();
      const host = connection.host;
      try {
        const code = await startDeviceSignIn(obsidianHttp, host, clientId);
        this.githubSignIns.set(id, { code, controller });
        drawPanel();
        drawSignInButtons();
        openInBrowser(code.verificationUri);
        const token = await pollForToken(obsidianHttp, host, clientId, code, { signal: controller.signal });
        // Check the token works before replacing anything.
        const user = await githubGetJson<{ login: string }>(host, token.accessToken, '/user');
        Object.assign(connection, {
          token: token.accessToken, tokenSource: 'device', login: user.login,
          refreshToken: token.refreshToken, expiresAt: token.expiresAt, refreshTokenExpiresAt: token.refreshTokenExpiresAt, signInExpired: false, tokenVerifiedAt: undefined,
        });
        await this.plugin.saveSettings();
        messageEl.setText(i18nT("Signed in as @{0}. Start a new conversation to use GitHub.", user.login));
        void showOrgAccess();
      } catch (err) {
        messageEl.setText(err instanceof GitHubSignInError ? i18nT(err.message) : i18nT("GitHub sign-in failed: {0}", (err as Error).message));
      } finally {
        if (this.githubSignIns.get(id)?.controller === controller) this.githubSignIns.delete(id);
        if (panel.isConnected) { drawPanel(); drawSignInButtons(); refreshText(); }
        // Settings was redrawn while waiting: draw it again so the new page shows the result.
        else if (this.containerEl.isConnected) this.display();
      }
    };

    // Which organizations the token can read, and how to fix the ones it can't.
    const orgEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-github-orgs' });
    const showOrgAccess = async () => {
      orgEl.empty();
      if (!connection.token) return;
      try {
        const access = await checkOrgAccess(obsidianHttp, connection.host, connection.token, connection.tokenSource === 'device' ? effectiveGitHubClientId(connection) : undefined);
        const blocked = access.filter((a) => a.state !== 'ok');
        if (!access.length) return;
        if (!blocked.length) { orgEl.setText(i18nT("Organizations it can read: {0}.", access.map((a) => a.org).join(', '))); return; }
        orgEl.createDiv({ text: i18nT('Some organizations are hidden from this token:') });
        const ul = orgEl.createEl('ul');
        for (const item of blocked) {
          const li = ul.createEl('li');
          li.createSpan({ text: `${item.org}: ${item.state === 'sso'
            ? 'needs single sign-on authorization. '
            : 'an organization owner must approve this app. '}` });
          if (item.url) {
            const link = li.createEl('a', { text: item.state === 'sso' ? (connection.tokenSource === 'device' ? i18nT('Authorize on GitHub') : i18nT('Authorize the token on GitHub (Configure SSO)')) : i18nT('Request approval on GitHub'), href: item.state === 'sso' && connection.tokenSource !== 'device' && !/sso/i.test(item.url) ? `${githubWebBase(connection.host)}/settings/tokens` : item.url });
            link.onclick = (e) => { e.preventDefault(); openInBrowser(link.href); };
          }
        }
        orgEl.createDiv({ text: i18nT('After you fix it on GitHub, click Test connection.') });
      } catch (err) {
        orgEl.setText(err instanceof GitHubSignInError ? i18nT(err.message) : i18nT("Couldn’t check organizations: {0}", (err as Error).message));
      }
    };

    const appDetails = containerEl.createEl('details', { cls: 'marginalia-github-app' });
    appDetails.createEl('summary', { text: i18nT('Sign-in app (for whoever sets up GitHub)') });
    appDetails.createEl('p', { cls: 'setting-item-description', text: i18nT('Sign in with GitHub uses a GitHub app. To create one: on GitHub, open Settings → Developer settings → OAuth Apps → New OAuth App. Any homepage and callback address will do (device sign-in doesn’t use them). After creating it, tick “Enable Device Flow” and copy its Client ID here. No client secret is needed. For GitHub Enterprise Server, create the app on that server. If your organization restricts outside apps, an owner approves it once.') });
    new Setting(appDetails)
      .setName(i18nT('Client ID'))
      .setDesc(MARGINALIA_GITHUB_CLIENT_ID ? i18nT('Leave empty to use Marginalia’s own app on github.com.') : i18nT('The app’s Client ID, for example Ov23li…'))
      .addText((t) => t.setPlaceholder(i18nT('Ov23li…')).setValue(connection.clientId ?? '').onChange(async (v) => {
        connection.clientId = v.trim() || undefined;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName(i18nT('Or paste a personal access token'))
      .setDesc(i18nT('Create one on GitHub under Settings → Developer settings → Personal access tokens, with read access to repository contents. For GitHub Enterprise, create it on that host. If your organization uses single sign-on, authorize the token for it there (Configure SSO).'))
      .addText((t) => {
        t.inputEl.type = 'password';
        t.setPlaceholder(connection.tokenSource === 'device' ? i18nT('Signed in with GitHub') : i18nT('ghp_… or github_pat_…'))
          .setValue(connection.tokenSource === 'device' ? '' : connection.token)
          .onChange(async (v) => {
            const token = v.trim();
            if (!token && connection.tokenSource === 'device') return;
            Object.assign(connection, { token, tokenSource: token ? 'pat' : undefined, login: undefined, refreshToken: undefined, expiresAt: undefined, refreshTokenExpiresAt: undefined, signInExpired: false, tokenVerifiedAt: undefined });
            refreshText();
            drawSignInButtons();
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(i18nT('Test connection'))
      .setDesc(i18nT('Shows the account, a few repositories, and any organizations the token can’t read yet.'))
      .addButton((b) => b.setButtonText(i18nT('Test connection')).onClick(async () => {
        if (!connection.token) { messageEl.setText(i18nT('Sign in or paste a token first.')); return; }
        b.setButtonText(i18nT('Testing…')).setDisabled(true);
        messageEl.empty();
        try {
          const user = await githubGetJson<{ login: string; name?: string | null }>(connection.host, connection.token, '/user');
          const repos = await githubGetJson<Array<{ full_name: string; private: boolean }>>(connection.host, connection.token, '/user/repos?per_page=10&sort=updated');
          connection.login = user.login;
          await this.plugin.saveSettings();
          messageEl.createSpan({ text: i18nT("Connected as {0} (@{1}) via {2}.", user.name ?? user.login, user.login, githubRestBase(connection.host)) });
          if (repos.length) {
            const list = messageEl.createEl('ul');
            for (const repo of repos) list.createEl('li', { text: `${repo.full_name}${repo.private ? ' (private)' : ''}` });
          } else {
            messageEl.createEl('p', { text: i18nT('Connected, but this account has no visible repositories.') });
          }
          refreshText();
          await showOrgAccess();
        } catch (err) {
          messageEl.setText(i18nT("Connection failed: {0}", (err as Error).message));
        }
        b.setButtonText(i18nT('Test connection')).setDisabled(false);
      }));

    new Setting(containerEl).addButton((b) => b.setButtonText(i18nT('Remove this connection')).setWarning().onClick(async () => {
      this.githubSignIns.get(id)?.controller.abort();
      this.plugin.settings.githubConnections = (this.plugin.settings.githubConnections ?? []).filter((c) => c !== connection);
      await this.plugin.saveSettings();
      this.display();
    }));

    drawSignInButtons();
    drawPanel();
  }

  /**
   * Custom skills — the user's own playbooks (SKILL.md + frontmatter,
   * same format Claude Code uses), detected automatically and read by the
   * agent when relevant. `~/.claude/skills` and `~/.codex/skills` are
   * checked without needing to be added below; extra folders here are for
   * anything else (a vault-specific or team skill library elsewhere).
   */
  private renderSkills(containerEl: HTMLElement, setStatus: (text: string) => void): void {
    containerEl.createEl('p', {
      text:
        i18nT("Skills are SKILL.md files, the same format Claude Code uses. Turn one off to stop using it; it stays listed here. Found automatically in {0}, OpenCode’s skills and installed plugins. Skills you make in this vault are found automatically in Marginalia Skills. Add other folders below.", autoDetectedSkillFolders().join(' and ')),
      cls: 'setting-item-description',
    });

    this.mountBrowser(containerEl, 'skills', (catalog) => {
      const skills = catalog.plugins.flatMap((plugin) => plugin.skills);
      setStatus(skills.length ? `${skills.filter((entry) => entry.on).length} on` : i18nT('None found'));
    });

    for (const [i, folder] of this.plugin.settings.skillFolders.entries()) {
      new Setting(containerEl)
        .setName(i18nT("Extra skill folder {0}", i + 1))
        .addText((t) =>
          t.setValue(folder).onChange(async (v) => {
            this.plugin.settings.skillFolders[i] = v.trim();
            await this.plugin.saveSettings();
          }),
        )
        .addButton((b) =>
          b.setButtonText(i18nT('Browse…')).onClick(() => {
            this.browseForFolder((picked) => {
              this.plugin.settings.skillFolders[i] = picked;
              void this.plugin.saveSettings().then(() => this.display());
            }, folder);
          }),
        )
        .addButton((b) =>
          b.setButtonText(i18nT('Remove')).onClick(async () => {
            this.plugin.settings.skillFolders.splice(i, 1);
            await this.plugin.saveSettings();
            this.display();
          }),
        )
        .addButton((b) =>
          b.setButtonText(i18nT('Rescan')).onClick(() => this.display()),
        );
    }

    const folderActions = new Setting(containerEl);
    folderActions.addButton((button) =>
      button.setButtonText(i18nT('Add skill folder…')).setCta().onClick(() => {
        this.browseForFolder((folder) => {
          if (!this.plugin.settings.skillFolders.includes(folder)) this.plugin.settings.skillFolders.push(folder);
          void this.plugin.saveSettings().then(() => this.display());
        });
      }),
    );
    folderActions.addButton((b) =>
      b.setButtonText(i18nT('Type a path')).onClick(async () => {
        this.plugin.settings.skillFolders.push('');
        await this.plugin.saveSettings();
        this.display();
      }),
    );
  }

  private async changeIgnoredDrive(location: string, action: 'added' | 'removed'): Promise<void> {
    const beforeDrives = [...(this.plugin.settings.ignoredDrives ?? [])];
    const beforePrivate = [...(this.plugin.settings.privatePaths ?? [])];
    this.plugin.settings.ignoredDrives = action === 'added'
      ? [...beforeDrives, location] : beforeDrives.filter(item => !sameIgnoredDrive(item, location));
    this.plugin.settings.privatePaths = action === 'added'
      ? [...beforePrivate, location] : beforePrivate.filter(item => !sameIgnoredDrive(item, location));
    try {
      await this.plugin.saveSettings();
      recordIgnoredDriveChange(this.pluginDirPath(), action, location);
      this.display();
      new Notice(action === 'added' ? i18nT('Location hidden from new chats. Commands and local connectors will be unavailable in those chats.') : i18nT('Location removed from the ignored list. New chats follow your other access settings.'));
    } catch (error) {
      this.plugin.settings.ignoredDrives = beforeDrives;
      this.plugin.settings.privatePaths = beforePrivate;
      await this.plugin.saveSettings().catch(() => undefined);
      new Notice(i18nT('Could not save this change and its history. The drive setting was restored.'));
      console.error('[marginalia] ignored drive change failed', error);
    }
  }

  private confirmAllowIgnoredDrive(location: string): void {
    const modal = new Modal(this.app);
    modal.titleEl.setText(i18nT('Allow access to this drive?'));
    modal.contentEl.createEl('p', { text: i18nT("This will let new chats find and use files at {0}, subject to the access level you choose. Chats already open may still have the old setting.", location) });
    modal.contentEl.createEl('p', { text: i18nT('Type the full path to review the change.') });
    let entered = '';
    const entry = new Setting(modal.contentEl).setName(i18nT('Location path'))
      .addText(text => text.setPlaceholder(i18nT(location)).onChange(value => { entered = value.trim(); }));
    new Setting(modal.contentEl).addButton(button => button.setButtonText(i18nT('I want to allow access')).onClick(() => {
      if (!entered || !sameIgnoredDrive(entered, location)) { new Notice(i18nT('The path does not match. Enter the full path shown above.')); return; }
      entry.settingEl.remove();
      modal.contentEl.createEl('p', { text: i18nT('First confirmation complete. The change will be saved in this vault’s drive history.') });
      button.setButtonText(i18nT('Allow access to this location')).onClick(async () => {
        button.setDisabled(true);
        await this.changeIgnoredDrive(location, 'removed');
        modal.close();
      });
    }));
    modal.open();
  }

  /** Saved defaults apply to new conversations; existing sessions retain their level. */
  private renderAccessLevel(containerEl: HTMLElement): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const access = (key: Parameters<typeof accessSettingsCopy>[1]) => accessSettingsCopy(locale, key);
    const locationText = (key: Parameters<typeof accessLocationCopy>[1]) => accessLocationCopy(locale, key);
    new Setting(containerEl)
      .setName(coreText(locale, 'Access level'))
      .setDesc(i18nT(permissionNewChatNote(locale)))
      .addDropdown((d) => {
      for (const profile of PERMISSION_PROFILE_ORDER) {
        const copy = permissionUi(locale, profile);
        d.addOption(profile, `${copy.label} — ${copy.help}`);
      }
      d.setValue(this.plugin.settings.agentPermissionProfile).onChange(async (v) => {
        this.plugin.settings.agentPermissionProfile = v as PermissionProfile;
        await this.plugin.saveSettings();
        this.display();
      });
    });
    const guide = containerEl.createEl('details', { cls: 'marginalia-access-guide' });
    guide.createEl('summary', { text: i18nT(access('why')) });
    guide.createEl('p', { text: i18nT(access('levels')) });
    guide.createEl('p', { text: i18nT(access('outside')) });
    guide.createEl('p', { text: i18nT(access('services')) });
    guide.createEl('p', { text: i18nT(access('commands')) });
    // Standing approvals in plain words ("Run a command"), what each covers as code.
    const grants = this.plugin.settings.savedPermissionApprovals ?? [];
    const savedApprovals = new Setting(containerEl)
      .setName(i18nT(access('saved')))
      .setDesc(grants.length
        ? i18nT(access('savedHelp'))
        : i18nT(access('noneSaved')));
    if (grants.length > 1) {
      savedApprovals.addButton(b => b.setButtonText(i18nT(access('removeAll'))).setWarning().onClick(async () => {
        this.plugin.settings.savedPermissionApprovals = [];
        await this.plugin.saveSettings();
        this.display();
      }));
    }
    for (const grant of grants) {
      const row = new Setting(containerEl).setName(approvalActionCopy(locale, grant.permission));
      row.settingEl.addClass('marginalia-saved-approval');
      row.descEl.createDiv({ text: grant.scope === 'project' ? `${access('project')} ${grant.project}` : grant.scope === 'vault' ? i18nT(access('futureVault')) : i18nT(access('priorInactive')) });
      for (const pattern of grant.patterns) row.descEl.createEl(pattern === '*' ? 'span' : 'code', { text: pattern === '*' ? i18nT(access('everything')) : i18nT(pattern) });
      // Saved before these limits existed: kept for you to see and remove, but no longer applied.
      const risk = localizeApprovalRisk(locale, standingApprovalRisk(grant.permission, grant.patterns));
      if (risk) row.descEl.createDiv({ cls: 'mod-warning', text: `${access('notApplied')} ${risk}` });
      row
        .addButton(b => b.setButtonText(i18nT(access('remove'))).onClick(async () => {
          this.plugin.settings.savedPermissionApprovals = this.plugin.settings.savedPermissionApprovals.filter(item => item !== grant);
          await this.plugin.saveSettings();
          this.display();
        }));
    }
    for (const preference of this.plugin.settings.savedOutsideDestinations ?? []) {
      new Setting(containerEl)
        .setName(i18nT(access('outsideChanges')))
        .setDesc(`${preference.destination === 'vault_copy' ? access('vaultCopy') : access('changeOutside')} · ${preference.scope === 'project' ? `${access('futureProject')} ${preference.project}` : access('futureVault')}`)
        .addButton(button => button.setButtonText(i18nT(access('removeChoice'))).onClick(async () => {
          this.plugin.settings.savedOutsideDestinations = (this.plugin.settings.savedOutsideDestinations ?? []).filter(item => item !== preference);
          await this.plugin.saveSettings();
          this.display();
        }));
    }
    const vaultPath = (this.app.vault.adapter as FileSystemAdapter).getBasePath?.();
    if (vaultPath) {
      let driveInput = '';
      new Setting(containerEl)
        .setName(locationText('Ignored drives and network folders'))
        .setDesc(locationText('No locations are hidden by default. If you hide one, new chats cannot open or change it. Shell commands (Bash, PowerShell or cmd) and local connectors will be unavailable because they could reach hidden files. Marginalia’s guarded file search, file reading and analysis still work.'))
        .addText(text => text.setPlaceholder(process.platform === 'win32' ? i18nT('Z:\\Shared') : i18nT('/Volumes/Shared')).onChange(value => { driveInput = value.trim(); }))
        .addButton(button => button.setButtonText(locationText('Ignore this location')).onClick(async () => {
          const checked = ignoredDrivePath(driveInput, vaultPath);
          if (!checked) { new Notice(locationText('Enter a full drive or folder path that does not contain this vault.')); return; }
          if ((this.plugin.settings.privatePaths ?? []).some(item => sameIgnoredDrive(item, checked))) { new Notice(locationText('This location is already hidden.')); return; }
          await this.changeIgnoredDrive(checked, 'added');
        }));
      for (const drive of this.plugin.settings.ignoredDrives ?? []) {
        new Setting(containerEl).setName(path.basename(drive) || drive)
          .setDesc(`${drive}${sameIgnoredDrive(drive, EXAMPLE_IGNORED_DRIVE) ? (existsSync(drive) ? ' · Example default. Agents cannot open this location.' : ' · Example default; this drive was not detected.') : ''}`)
          .addButton(button => button.setButtonText(locationText('Allow access to this location')).onClick(() => this.confirmAllowIgnoredDrive(drive)));
      }
      const driveHistory = containerEl.createEl('details');
      driveHistory.createEl('summary', { text: locationText('Drive change history') });
      try {
        const changes = recentIgnoredDriveChanges(this.pluginDirPath());
        if (!changes.length) driveHistory.createEl('p', { text: locationText('No changes recorded yet.') });
        for (const change of changes) driveHistory.createEl('p', { text: `${new Date(change.at).toLocaleString(locale)} · ${change.action} · ${change.location}` });
      } catch {
        driveHistory.createEl('p', { text: locationText('The change history could not be read. Check the plugin folder in this vault.') });
      }
      let privateInput = '';
      new Setting(containerEl)
        .setName(locationText('Private files and folders'))
        .setDesc(locationText('If you hide a file or folder, new chats cannot open or change it. Shell commands (Bash, PowerShell or cmd) and local connectors will be unavailable because they could reach it. Marginalia’s guarded file search, file reading and analysis still work. Start a new chat after changing this list.'))
        .addText(t => t.setPlaceholder('/path/to/private/folder').onChange(v => { privateInput = v.trim(); }))
        .addButton(b => b.setButtonText(locationText('Hide file or folder')).onClick(async () => {
          if (!validPrivatePath(privateInput, vaultPath)) { new Notice(locationText('Enter a full file or folder path that does not contain the whole vault.')); return; }
          const paths = this.plugin.settings.privatePaths ?? [];
          if (paths.includes(path.resolve(privateInput))) { new Notice(locationText('This file or folder is already hidden.')); return; }
          this.plugin.settings.privatePaths = [...paths, path.resolve(privateInput)];
          await this.plugin.saveSettings();
          this.display();
          new Notice(locationText('Location hidden from new chats. Commands and local connectors will be unavailable in those chats.'));
        }));
      for (const privatePath of (this.plugin.settings.privatePaths ?? []).filter(item => !(this.plugin.settings.ignoredDrives ?? []).some(drive => sameIgnoredDrive(drive, item)))) {
        new Setting(containerEl).setName(path.basename(privatePath) || privatePath)
          .setDesc(i18nT(privatePath))
          .addButton(b => b.setButtonText(locationText('Allow access again')).onClick(async () => {
            this.plugin.settings.privatePaths = (this.plugin.settings.privatePaths ?? []).filter(p => p !== privatePath);
            await this.plugin.saveSettings();
            this.display();
          }));
      }
    }
    new Setting(containerEl)
      .setName(locationText('Keep originals'))
      .setDesc(locationText('When the agent changes a Word, Excel, PowerPoint, PDF, CSV, email or calendar file already in this vault, it saves a new version beside it and leaves the original untouched. For outside files, your choice on the approval card decides where the change goes. Applies to new conversations.'))
      .addToggle((t) => t.setValue(this.plugin.settings.keepOriginals !== false).onChange(async (v) => {
        this.plugin.settings.keepOriginals = v;
        await this.plugin.saveSettings();
      }));
    this.wordTemplateSetting(containerEl);
    new Setting(containerEl)
      .setName(locationText('Keep Marginalia files in one folder'))
      .setDesc(locationText('New documents, exports, research and working copies go in a "Marginalia" folder, sorted by kind. When the agent would drop a new document in the vault root, it goes to Marginalia/Documents. Files you already have are never moved.'))
      .addToggle((t) => t.setValue(this.plugin.settings.organizeFiles !== false).onChange(async (v) => {
        this.plugin.settings.organizeFiles = v;
        await this.plugin.saveSettings();
      }));
  }

  /**
   * All three fonts are already bundled offline (styles.css' @font-face
   * rules) regardless of this choice — switching just reorders which one
   * the reading surfaces (response prose/headings, header wordmark, empty-
   * state hero, onboarding brand) try first. The other two stay in the
   * fallback chain either way, so this can never leave text unrenderable.
   */
  /** Optional personal matching context, independent of learned habits and team objectives. */
  private renderPerformanceGoals(containerEl: HTMLElement, updateStatus: () => void): void {
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Add your own objectives, performance elements and standards, or yearly goals. Marginalia uses them when you ask it to find vignettes—short examples of your work and results. They are included in conversation context sent to your AI service. This does not turn on background scanning.') });
    new Setting(containerEl)
      .setName(i18nT('Period'))
      .setDesc(i18nT('Use the year or review period these goals cover. Leave blank if they are ongoing.'))
      .addText((t) => t.setPlaceholder(i18nT('FY2026 or January–December 2026')).setValue(this.plugin.performanceGoals.period).onChange((period) => {
        this.plugin.savePerformanceGoals({ ...this.plugin.performanceGoals, period });
      }));
    new Setting(containerEl)
      .setName(i18nT('Objectives and yearly goals'))
      .setDesc(i18nT('Paste them in your own words, including what success looks like. You can leave this empty and provide goals in chat instead.'))
      .addTextArea((t) => {
        t.setPlaceholder(i18nT('Improve briefing quality. Success: clear recommendations supported by checked sources.')).setValue(this.plugin.performanceGoals.objectives).onChange((objectives) => {
          this.plugin.savePerformanceGoals({ ...this.plugin.performanceGoals, objectives });
          updateStatus();
        });
        t.inputEl.rows = 6;
        t.inputEl.setAttribute('aria-label', i18nT('Your objectives and yearly goals'));
        t.inputEl.classList.add('marginalia-full-width');
      });
    new Setting(containerEl)
      .setDesc(i18nT('Candidates still need source evidence and your approval before they go into your brag sheet. Clearing these goals does not delete your saved work examples.'))
      .addButton((b) => b.setButtonText(i18nT('Clear goals')).onClick(() => {
        this.plugin.savePerformanceGoals(normalizePerformanceGoals(undefined));
        this.display();
      }));
  }

  /**
   * "How I work": previews, correctable preferences and the user's notes.
   * Learning is on by default; turning it off clears what was learned.
   */
  private renderHowIWork(containerEl: HTMLElement, refresh: () => void): void {
    const habits = this.plugin.habits;
    const workFocus = containerEl.createEl('details');
    workFocus.createEl('summary', { text: i18nT('Your work focus') });
    workFocus.createEl('p', { cls: 'setting-item-description', text: i18nT('Used for email catch-up. Saved on this device, separate from learned habits. Included in catch-up requests sent to your AI service.') });
    for (const [key, label] of [['responsibilities', i18nT('Work you own')], ['priorities', i18nT('Current priorities')], ['people', i18nT('People or teams')]] as const) {
      new Setting(workFocus).setName(i18nT(label)).addTextArea((t) => t.setValue(this.plugin.workFocus[key]).onChange((value) => this.plugin.saveWorkFocus({ ...this.plugin.workFocus, [key]: value })));
    }
    new Setting(workFocus).addButton((b) => b.setButtonText(i18nT('Clear work focus')).onClick(() => { this.plugin.saveWorkFocus(normalizeWorkFocus(undefined)); refresh(); }));
    new Setting(containerEl)
      .setName(i18nT('Show previews'))
      .setDesc(i18nT('Lists, ledgers and decision records can open beside the chat. Your answer is always in the chat too.'))
      .addDropdown((d) => {
        d.addOption('auto', this.selectorText('Open them automatically'));
        d.addOption('offer', this.selectorText('Only when I click'));
        d.setValue(this.plugin.settings.artifactPreviews ?? 'auto').onChange(async (v) => {
          this.plugin.settings.artifactPreviews = v === 'offer' ? 'offer' : 'auto';
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(i18nT('Learn from how I work'))
      .setDesc(i18nT('Notices habits such as which formats you use and which previews you open, so it can set things up the way you like. It never keeps what you write. It stays on this computer; the AI you chat with uses it to help you, and it is never shared with anyone else. Turning this off clears what was learned.'))
      .addToggle((t) => t.setValue(habits.enabled).onChange((on) => {
        if (on) {
          habits.enabled = true;
        } else {
          Object.assign(habits, emptyHabits(), { enabled: false, introShown: true });
          void this.plugin.clearAboutMe().catch((err) => new Notice(i18nT("Could not clear what Marginalia learned about you: {0}", (err as Error).message)));
        }
        this.plugin.saveHabits();
        refresh();
      }));
    if (!habits.enabled) return;

    const lately = describeHabits(habits);
    containerEl.createEl('p', { cls: 'setting-item-description marginalia-howiwork-lately', text: lately.length ? i18nT(lately.join(' ')) : i18nT('Not enough use yet to say anything. That is fine; nothing changes until a habit is clear.') });

    const prefs = preferences(habits);
    new Setting(containerEl).setName(i18nT('Your preferences')).setHeading();
    if (!prefs.length) containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('None yet. Suggestions appear in the chat at most once a week, and nothing changes unless you say yes.') });
    for (const pref of prefs) {
      new Setting(containerEl)
        .setName(i18nT(pref.text))
        .setDesc(pref.own ? i18nT('You wrote this.') : i18nT('You said yes to this.'))
        .addButton((b) => b.setButtonText(i18nT('Not right')).setTooltip(i18nT('Remove it and stop suggesting it')).onClick(() => { forgetPreference(habits, pref.id, true); this.plugin.saveHabits(); refresh(); }))
        .addButton((b) => b.setButtonText(i18nT('Forget this')).onClick(() => { forgetPreference(habits, pref.id, false); this.plugin.saveHabits(); refresh(); }));
    }

    // Agent memory (learn-me): facts about their work, in the vault's About me.sqlite.
    new Setting(containerEl).setName(i18nT('What Marginalia thinks about you')).setHeading();
    const profileEl = containerEl.createDiv({ cls: 'marginalia-work-profile' });
    const level = this.plugin.roleProfile?.management_level ?? 'unknown';
    const chapeau = profileEl.createEl('p', { cls: 'marginalia-work-profile-chapeau' });
    const aboutFile = this.plugin.aboutMeFile();
    const writeChapeau = (patterns: WorkPattern[]) => {
      const who = level === 'unknown' ? `${MANAGEMENT_LEVEL_PLAIN.unknown} You can tell it in a chat with ⚙ → Your role.` : MANAGEMENT_LEVEL_PLAIN[level];
      const main = patterns[0];
      const work = main ? i18nT(" Most of your work, it thinks, is {0}{1}.", main.name.toLowerCase(), main.confirmed ? i18nT(" (you told it so)") : i18nT(" (its guess so far)")) : '';
      chapeau.setText(i18nT("{0}{1} Marginalia uses this to fit its help to you. Only you see it, and you can remove anything in the table.", who, work));
    };
    writeChapeau([]);
    if (aboutFile) {
      void aboutMeRead(aboutFile).then((facts) => {
        const patterns = workPatterns(facts);
        writeChapeau(patterns);
        if (!facts.length) {
          profileEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Nothing else yet. As you work, Marginalia notes the kind of work you do, your hours and what you deliver, each with where it came from.') });
          return;
        }
        // One plain table: the kinds of work first, then everything else. Each row opens to say why.
        const rows = [
          ...patterns.map((p) => ({ fact: facts.find((f) => f.key === p.key)!, pattern: p })),
          ...facts.filter((f) => !f.key.startsWith('archetype/')).map((fact) => ({ fact, pattern: undefined as WorkPattern | undefined })),
        ];
        const table = profileEl.createEl('table', { cls: 'marginalia-work-profile-table' });
        const head = table.createEl('thead').createEl('tr');
        head.createEl('th', { text: i18nT('What Marginalia thinks') });
        head.createEl('th', { text: i18nT('How it knows') });
        head.createEl('th', { attr: { 'aria-label': i18nT('Remove') } });
        const body = table.createEl('tbody');
        rows.forEach(({ fact, pattern }, i) => {
          const why = `${fact.status === 'confirmed' ? i18nT('You told Marginalia.') : i18nT('Marginalia\u2019s guess.')} Source: ${fact.source}.${pattern ? i18nT(' It describes the kind of work you do, not how well you do it.') : ''}`;
          const tr = body.createEl('tr', { attr: { title: i18nT(why) } });
          const what = tr.createEl('td').createEl('details');
          what.createEl('summary', { text: pattern ? i18nT(pattern.name) : i18nT(fact.value) });
          what.createEl('p', { cls: 'setting-item-description', text: i18nT(why) });
          const how = tr.createEl('td', { text: fact.status === 'confirmed' ? i18nT('You said so') : i18nT('Its guess') });
          if (pattern) drawPatternBar(how, pattern, i);
          const forget = tr.createEl('td').createEl('button', { cls: 'marginalia-work-profile-forget', text: i18nT('Remove'), attr: { 'aria-label': i18nT("Remove: {0}", pattern ? pattern.name : fact.value) } });
          forget.onclick = async () => {
            await aboutMeForget(aboutFile, fact.key);
            refresh();
          };
        });
        if (patterns.length) profileEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Bars: longer is something you confirmed, shorter is a guess. Not a score.') });
      }).catch((err) => profileEl.createEl('p', { cls: 'setting-item-description', text: i18nT("Could not read it: {0}", (err as Error).message) }));
    }

    let note = '';
    new Setting(containerEl)
      .setName(i18nT('Tell Marginalia how you like things'))
      .setDesc(i18nT('In your own words, for example "I send everything to my boss as Word" or "keep explanations short". The AI follows these in every conversation.'))
      .addText((t) => t.setPlaceholder(i18nT('Keep explanations short')).onChange((v) => { note = v; }))
      .addButton((b) => b.setButtonText(i18nT('Add')).onClick(() => {
        const text = note.trim();
        if (!text) return;
        habits.notes.push(text.slice(0, 200));
        this.plugin.saveHabits();
        refresh();
      }));

    const numbers = containerEl.createEl('details', { cls: 'marginalia-howiwork-numbers' });
    numbers.createEl('summary', { text: i18nT('Show the numbers') });
    const totals = Object.entries(rawTotals(habits)).sort(([a], [b]) => a.localeCompare(b));
    if (!totals.length) numbers.createEl('p', { cls: 'setting-item-description', text: i18nT('Nothing counted yet.') });
    else {
      numbers.createEl('p', { cls: 'setting-item-description', text: i18nT('Counts over the last 26 weeks. Only these labels are kept: no text you wrote, no file names, no dates of individual sessions.') });
      const table = numbers.createEl('table', { cls: 'marginalia-howiwork-table' });
      for (const [key, n] of totals) {
        const row = table.createEl('tr');
        row.createEl('td', { text: i18nT(habitLabel(key)) });
        row.createEl('td', { text: i18nT(String(n)) });
      }
    }

    new Setting(containerEl)
      .setName(i18nT('Start over'))
      .setDesc(i18nT('Clears everything learned and every preference. Learning stays on.'))
      .addButton((b) => b.setButtonText(i18nT('Reset')).setWarning().onClick(() => {
        Object.assign(habits, emptyHabits(), { introShown: true });
        this.plugin.saveHabits();
        void this.plugin.clearAboutMe().catch(() => undefined);
        new Notice(i18nT('Cleared what Marginalia had learned.'));
        refresh();
      }));
  }

  /**
   * Team journal settings. The records themselves are notes in the vault
   * folder; what each category and rating level means lives in the Team
   * profile note, in the manager's own words.
   */
  private renderShared(containerEl: HTMLElement): void { containerEl.createEl('p', { text: proFeatureHint('shared_folders') }); }

  private renderLicense(containerEl: HTMLElement, setStatus: (text: string, tone?: 'ok' | 'warn' | 'neutral') => void): void {
    const status = licenseStatus();
    const endingSoon = status.state === 'valid' && (status.daysLeft ?? Infinity) <= REMIND_DAYS;
    const tone = status.state === 'valid' && !endingSoon ? 'ok' : status.state === 'none' ? 'neutral' : 'warn';
    setStatus(status.state === 'valid' || status.state === 'grace' ? i18nT(planName(status.claims?.tier)) : i18nT('Free'), tone);
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT(status.message) });
    const comparison = containerEl.createEl('details', { cls: 'marginalia-plan-comparison' });
    comparison.createEl('summary', { text: i18nT('Compare Free, Pro, Manage and Team') });
    const table = comparison.createEl('table');
    const header = table.createEl('thead').createEl('tr');
    for (const label of [i18nT('Feature'), i18nT('Free'), i18nT('Pro'), i18nT('Manage'), i18nT('Team')]) header.createEl('th', { text: i18nT(label), attr: { scope: 'col' } });
    const body = table.createEl('tbody');
    const rows: [string, string, string, string, string][] = [
      [i18nT('AI chat with your own service, local model or AI subscription'), '✓', '✓', '✓', '✓'],
      [i18nT('Read and create documents, spreadsheets, slides and PDFs'), '✓', '✓', '✓', '✓'],
      [i18nT('Review Word files with one reviewer and tracked changes'), '✓', '✓', '✓', '✓'],
      [i18nT('Bilingual documents, terminology and translation review'), '✓', '✓', '✓', '✓'],
      [i18nT('Skills, research search and GitHub'), '✓', '✓', '✓', '✓'],
      [i18nT('Investigate a question'), '1 round', i18nT('Up to 4'), i18nT('Up to 4'), i18nT('Up to 4')],
      [i18nT('Connect email, calendars, cloud files and work apps'), '—', '✓', '✓', '✓'],
      [i18nT('Review with several reviewers and explore evidence'), '—', '✓', '✓', '✓'],
      [i18nT('All design profiles and house-style templates'), '—', '✓', '✓', '✓'],
      [i18nT('Image generation and interactive movies'), '—', '✓', '✓', '✓'],
      [i18nT('Scheduled jobs, bundled Python analysis tools and optional R stack'), '—', '✓', '✓', '✓'],
      [i18nT('Year Notes, manager tools and team journal'), '—', '—', '✓', '✓'],
      [i18nT('Shared folders for a team'), '—', '—', '—', '✓'],
    ];
    for (const [feature, free, pro, manage, team] of rows) {
      const row = body.createEl('tr');
      row.createEl('th', { text: i18nT(feature), attr: { scope: 'row' } });
      for (const value of [free, pro, manage, team]) row.createEl('td', { text: i18nT(value) });
    }
    comparison.createEl('p', { cls: 'setting-item-description', text: i18nT('The Python tools and optional R stack are separate downloads. Your AI provider may charge separately.') });
    if (isFreeEdition() && status.claims && (status.state === 'valid' || status.state === 'grace')) {
      // The key is good, but Free does not carry the paid features: say where the paid files come from.
      new Setting(containerEl)
        .setName(i18nT('Get the files for your plan'))
        .setDesc(i18nT('Your key is good, but this is the Free download. The Pro, Manage and Team files are a separate download: use the link in the email with your key, or the install page. Install them over this one; your settings and chats stay.'))
        .addButton((button) => button.setButtonText(i18nT('Open the install page')).setCta().onClick(() => {
          void shell.openExternal('https://marginalia-plugin.com/install');
        }));
    }
    new Setting(containerEl)
      .setName(i18nT('Plans and payment'))
      .setDesc(i18nT('Compare every edition and see how Pro, Manage and Team payment works on the Marginalia page.'))
      .addButton((button) => button.setButtonText(i18nT('View plans')).onClick(() => {
        void shell.openExternal('https://marginalia-plugin.com/pricing');
      }));
    new Setting(containerEl)
      .setName(i18nT('Paid features you tried'))
      .setDesc(i18nT('Marginalia counts, on this computer only, which paid features you tried, to suggest the right plan. It keeps feature names and counts, never your files or conversations, and sends nothing to the maker of Marginalia.'))
      .addButton((button) => button.setButtonText(i18nT('Clear')).onClick(async () => {
        this.plugin.settings.upgradePrompts = undefined;
        await this.plugin.saveSettings();
        new Notice(i18nT('Cleared. Marginalia no longer remembers which paid features you tried.'));
      }));
    let draft = '';
    new Setting(containerEl)
      .setName(i18nT('License key'))
      .setDesc(i18nT('Starts with MARGINALIA-1.'))
      .addTextArea((area) => {
        area.setPlaceholder(i18nT('MARGINALIA-1.…')).onChange((value) => { draft = value; });
        area.inputEl.rows = 3;
        area.inputEl.addClass('marginalia-license-input');
      })
      .addButton((button) => button.setButtonText(i18nT('Use this key')).setCta().onClick(async () => {
        const previous = this.plugin.settings.licenseKey;
        this.plugin.settings.licenseKey = draft.trim();
        const result = this.plugin.applyLicense();
        if (result.state === 'invalid') {
          this.plugin.settings.licenseKey = previous;
          this.plugin.applyLicense();
          new Notice(i18nT(result.message));
          return;
        }
        await this.plugin.saveSettings();
        new Notice(i18nT(result.message));
        // Read the key back the way the next start will, so a key that did not reach the disk is said out loud now.
        const onDisk = await this.plugin.licenseKeyOnDisk().catch(() => null);
        if (!onDisk || onDisk.key.replace(/\s+/g, '') !== this.plugin.settings.licenseKey.replace(/\s+/g, '')) {
          new Notice(i18nT('The key works now, but it was not saved on this computer, so it would be gone after a restart. Close Marginalia Settings, open them again and paste the key once more. If it happens again, tell support.'), 15000);
        }
        this.display();
      }));
    if (this.plugin.licenseKeyUnreadable()) {
      containerEl.createEl('p', { cls: 'setting-item-description mod-warning', text: i18nT('A license key is saved, but this computer cannot open it. It was saved on another computer or account, or the system keychain refused. Paste the key again to turn paid features back on.') });
    }
    if (this.plugin.settings.licenseKey) {
      new Setting(containerEl)
        .setName(i18nT('Remove the key'))
        .setDesc(i18nT('Paid features turn off. Nothing you made is lost.'))
        .addButton((button) => button.setButtonText(i18nT('Remove')).onClick(async () => {
          this.plugin.settings.licenseKey = '';
          this.plugin.applyLicense();
          await this.plugin.saveSettings();
          this.display();
        }));
    }
  }

  private renderImageGeneration(containerEl: HTMLElement, setStatus: (text: string, tone?: 'ok' | 'warn' | 'neutral') => void): void {
    const providers = this.plugin.settings.providers.filter((p) => canOfferImageGenerationProvider(p) && p.apiKey !== undefined);
    const current = () => this.plugin.settings.imageGeneration ?? { providerId: '', model: '' };
    const available = (providerId: string) => providers.some((p) => p.id === providerId);
    setStatus(current().model && available(current().providerId) ? current().model : i18nT('Off'), current().model && available(current().providerId) ? 'ok' : 'neutral');
    const update = async (patch: Partial<{ providerId: string; model: string; size?: string }>) => {
      const next = { ...current(), ...patch };
      this.plugin.settings.imageGeneration = next.providerId || next.model ? next : undefined;
      setStatus(next.model && available(next.providerId) ? next.model : i18nT('Off'), next.model && available(next.providerId) ? 'ok' : 'neutral');
      await this.plugin.saveSettings();
    };
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Uses an API provider from the list above that offers an images endpoint (POST …/images/generations), such as OpenAI or an internal image server. Pictures save to Marginalia/Images. Read Only conversations cannot make them; Ask First asks each time.') });
    new Setting(containerEl).setName(i18nT('Provider')).setDesc(providers.length ? i18nT('The service that makes the picture. It is billed by that provider.') : i18nT('Add an API provider above first.'))
      .addDropdown((d) => {
        d.addOption('', this.selectorText('Off'));
        for (const p of providers) d.addOption(p.id, p.displayName || p.id);
        d.setValue(available(current().providerId) ? current().providerId : '').onChange((v) => update({ providerId: v }));
      });
    new Setting(containerEl).setName(i18nT('Image model')).setDesc(i18nT('The model name the provider uses, for example gpt-image-1.'))
      .addText((t) => t.setPlaceholder('gpt-image-1').setValue(current().model).onChange((v) => update({ model: v.trim() })));
    new Setting(containerEl).setName(i18nT('Default size'))
      .addDropdown((d) => {
        for (const size of ['auto', '1024x1024', '1536x1024', '1024x1536']) d.addOption(size, size === 'auto' ? i18nT('Provider default') : size.replace('x', ' × '));
        d.setValue(current().size ?? 'auto').onChange((v) => update({ size: v === 'auto' ? undefined : v }));
      });
  }

  private renderTranscription(containerEl: HTMLElement, setStatus: (text: string, tone?: 'ok' | 'warn' | 'neutral') => void): void {
    const providers = this.plugin.settings.providers.filter((p) => p.baseUrl && p.apiKey !== undefined);
    const current = () => this.plugin.settings.transcription ?? { providerId: '', model: '' };
    const update = async (patch: Partial<{ providerId: string; model: string; language?: string }>) => {
      const next = { ...current(), ...patch };
      this.plugin.settings.transcription = next.providerId || next.model ? next : undefined;
      setStatus(next.providerId && next.model ? next.model : i18nT('Off'), next.providerId && next.model ? 'ok' : 'neutral');
      await this.plugin.saveSettings();
    };
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Uses an API provider from the list above that offers a speech-to-text endpoint (POST …/audio/transcriptions), such as OpenAI, Groq or a Whisper server on this computer. Ask for a transcript of a recording in your vault; recordings up to 25 MB. A hosted provider receives the recording; a local server keeps it on this computer. Ask First asks each time.') });
    new Setting(containerEl).setName(i18nT('Provider')).setDesc(providers.length ? i18nT('The service that hears the recording. A hosted one bills you for it.') : i18nT('Add an API provider above first.'))
      .addDropdown((d) => {
        d.addOption('', this.selectorText('Off'));
        for (const p of providers) d.addOption(p.id, p.displayName || p.id);
        d.setValue(current().providerId).onChange((v) => update({ providerId: v }));
      });
    new Setting(containerEl).setName(i18nT('Speech-to-text model')).setDesc(i18nT('The model name the provider uses, for example whisper-1, gpt-4o-transcribe or whisper-large-v3.'))
      .addText((t) => t.setPlaceholder('whisper-1').setValue(current().model).onChange((v) => update({ model: v.trim() })));
    new Setting(containerEl).setName(i18nT('Usual language (optional)')).setDesc(i18nT('A two-letter code such as en, es or ar. Leave blank to let the model detect it.'))
      .addText((t) => t.setPlaceholder('auto').setValue(current().language ?? '').onChange((v) => update({ language: /^[a-z]{2,3}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined })));
  }

  private renderTeam(containerEl: HTMLElement): void {
    const config = normalizeTeamConfig(this.plugin.settings.team);
    const save = async (patch: Partial<typeof config>) => {
      this.plugin.settings.team = { ...normalizeTeamConfig(this.plugin.settings.team), ...patch };
      await this.plugin.saveSettings();
    };
    containerEl.createEl('p', {
      cls: 'setting-item-description',
      text: i18nT('Tell Marginalia what you noticed ("Ana got Legal and Finance to agree on the timeline"). It tidies the wording, matches the name to your team, suggests a category and date, and shows you a card: one click saves it to their Year Notes record. Your own words are kept with each note, and every rating is yours.'),
    });
    new Setting(containerEl).setName(i18nT('People notes')).setDesc(config.peopleNotesStore === 'legacy' ? i18nT('Earlier Markdown mode is selected. Change it to use the shared Year Notes record.') : i18nT('Year Notes is the shared people record. Earlier notes remain readable; new notes go to Year Notes.')).addDropdown(d => d.addOption('year-notes', this.selectorText('Year Notes')).addOption('legacy', this.selectorText('Earlier Markdown mode')).setValue(config.peopleNotesStore || 'year-notes').onChange(v => void save({peopleNotesStore: v === 'legacy' ? 'legacy' : 'year-notes'})));
    new Setting(containerEl)
      .setName(i18nT('Earlier records and team profile'))
      .setDesc(i18nT('Existing people notes and your team profile are read from this folder. They are kept in place.'))
      .addText((t) => t.setPlaceholder(i18nT('Team')).setValue(config.folder).onChange((v) => void save({ folder: v })));
    new Setting(containerEl)
      .setName(i18nT('Team list note (optional)'))
      .setDesc(i18nT('Any note that lists your team, one name per line or in a table. Used to match a first name to the right person.'))
      .addText((t) => t.setPlaceholder(i18nT('People/My team')).setValue(config.rosterNote ?? '').onChange((v) => void save({ rosterNote: v })));
    new Setting(containerEl)
      .setName(i18nT('Categories everyone is rated against'))
      .setDesc(i18nT('Three or four, separated by commas. Define what each means in the Team profile note.'))
      .addText((t) => t.setValue(config.categories.join(', ')).onChange((v) => void save({ categories: v.split(',').map((x) => x.trim()).filter(Boolean) })));
    new Setting(containerEl)
      .setName(i18nT('Rating scale'))
      .setDesc(i18nT('Lowest first, separated by commas.'))
      .addText((t) => t.setValue(config.scale.join(', ')).onChange((v) => void save({ scale: v.split(',').map((x) => x.trim()).filter(Boolean) })));
    new Setting(containerEl)
      .setName(i18nT('Rating period'))
      .addDropdown((d) => {
        d.addOption('quarter', this.selectorText('Quarter'));
        d.addOption('half', this.selectorText('Half year'));
        d.addOption('year', this.selectorText('Year'));
        d.setValue(config.period).onChange((v) => void save({ period: v as typeof config.period }));
      });
    new Setting(containerEl)
      .setName(i18nT('Fiscal year starts in'))
      .setDesc(i18nT('Records are grouped by fiscal year, named by the year it ends in (October start: Oct 2025 to Sep 2026 is FY2026). Rating periods sit inside it.'))
      .addDropdown((d) => {
        [i18nT('January'), i18nT('February'), i18nT('March'), i18nT('April'), i18nT('May'), i18nT('June'), i18nT('July'), i18nT('August'), i18nT('September'), i18nT('October'), i18nT('November'), i18nT('December')].forEach((m, i) => d.addOption(String(i + 1), m));
        d.setValue(String(config.fiscalYearStart)).onChange((v) => void save({ fiscalYearStart: Number(v) }));
      });
    new Setting(containerEl)
      .setName(i18nT('Team profile'))
      .setDesc(i18nT("Your team's role and what each category and rating level means. Marginalia checks notes and ratings against it."))
      .addButton((b) => b.setButtonText(i18nT('Open team profile')).onClick(async () => {
        const adapter = this.app.vault.adapter;
        if (!(adapter instanceof FileSystemAdapter)) return;
        const file = await ensureTeamProfile(adapter.getBasePath(), normalizeTeamConfig(this.plugin.settings.team));
        const rel = path.relative(adapter.getBasePath(), file).split(path.sep).join('/');
        window.setTimeout(() => {
          const tfile = this.app.vault.getAbstractFileByPath(rel);
          if (tfile instanceof TFile) void openFileInWorkArea(this.app, tfile);
          else new Notice(i18nT("Created {0}", rel));
        }, 300);
      }));
  }

  private renderAppearance(containerEl: HTMLElement, setStatus: (text: string) => void): void {
    new Setting(containerEl).setName(i18nT('AI at work tips')).setDesc(i18nT('Occasional, dismissible reminders about data handling, checking rules, evidence and long chats. At most two a day, at least 90 minutes apart. Paused during replies, typing and approvals.')).addToggle(toggle=>toggle.setValue(this.plugin.settings.workTips?.enabled!==false).onChange(async enabled=>{this.plugin.settings.workTips={...this.plugin.settings.workTips,enabled};await this.plugin.saveSettings();}));
    const READING_FONT_LABELS: Record<ReadingFontId, string> = {
      'roboto-slab': i18nT('Roboto Slab (default)'),
      bookerly: typeof __MARGINALIA_SERIF_LABEL__ === 'string' ? __MARGINALIA_SERIF_LABEL__ : i18nT('Literata'),
      'anthropic-sans': typeof __MARGINALIA_SANS_LABEL__ === 'string' ? __MARGINALIA_SANS_LABEL__ : i18nT('Geist'),
    };
    const READING_FONT_ORDER: ReadingFontId[] = ['roboto-slab', 'bookerly', 'anthropic-sans'];

    setStatus(READING_FONT_LABELS[this.plugin.settings.readingFont]?.replace(' (default)', '') ?? '');
    new Setting(containerEl)
      .setName(i18nT('Reading font'))
      .setDesc(i18nT('Used for answers, headings and the Marginalia name. Code and tables keep your interface font.'))
      .addDropdown((d) => {
        for (const id of READING_FONT_ORDER) d.addOption(id, READING_FONT_LABELS[id]);
        d.setValue(this.plugin.settings.readingFont).onChange(async (v) => {
          this.plugin.settings.readingFont = v as ReadingFontId;
          applyReadingFontClass(this.plugin.settings.readingFont);
          setStatus(READING_FONT_LABELS[this.plugin.settings.readingFont].replace(' (default)', ''));
          await this.plugin.saveSettings();
        });
      });
  }

  /**
   * Live-checked every time this tab opens — never a stale hardcoded list.
   * Non-blocking: everything here is informational, nothing gates
   * Marginalia's core chat/attachment/artifact features. The SAME check
   * feeds the agent's system prompt (see view.ts) so it knows upfront
   * what it can rely on instead of finding out by failing partway
   * through a docx preview or a Dataview-query suggestion.
   */
  private renderVaultCapabilities(containerEl: HTMLElement): void {
    containerEl.createEl('p', {
      text: i18nT('Checked on this computer each time Settings opens. The agent knows which are missing and works around them.'),
      cls: 'setting-item-description',
    });

    const capabilities = detectVaultCapabilities(this.app);
    const programOrder = ['node', 'git'];
    const programs = capabilities
      .filter((c) => c.kind === 'system-binary')
      .sort((a, b) => programOrder.indexOf(a.id) - programOrder.indexOf(b.id));
    const addRow = (name: string, description: string, installed: boolean, links: { text: string; url: string }[], hint: string) => {
      const setting = new Setting(containerEl).setName(i18nT(name)).setDesc(i18nT(description));
      const status = setting.controlEl.createSpan({
        cls: `marginalia-capability-status ${installed ? 'is-ok' : 'is-missing'}`,
        text: installed ? i18nT('✓ available') : i18nT('not found'),
      });
      status.setAttr('aria-label', i18nT(hint));
      if (!installed) {
        for (const link of links) setting.controlEl.createEl('a', { text: i18nT(link.text), cls: 'marginalia-text-link', href: link.url, attr: { target: '_blank', rel: 'noopener' } });
      }
      return setting;
    };

    new Setting(containerEl).setName(i18nT('Programs on this computer')).setHeading();
    for (const capability of programs) {
      addRow(capability.name, capability.benefit, capability.installed, capability.url ? [{ text: i18nT('Get it'), url: capability.url }] : [], i18nT('Detected by checking your PATH and common install locations.'));
    }

    new Setting(containerEl).setName(i18nT('Obsidian plugins')).setHeading();
    const pluginHint = i18nT('Detected via Obsidian’s list of enabled community plugins.');
    // Interchangeable plugins (five Office viewers) need only one enabled, so they share one row.
    const groups = new Map<string, typeof capabilities>();
    for (const capability of capabilities.filter((c) => c.kind === 'obsidian-plugin')) {
      if (!capability.group) {
        addRow(capability.name, capability.benefit, capability.installed, capability.url ? [{ text: i18nT('Get it'), url: capability.url }] : [], pluginHint);
        continue;
      }
      const list = groups.get(capability.group) ?? [];
      list.push(capability);
      if (list.length === 1) groups.set(capability.group, list);
    }
    for (const list of groups.values()) {
      const enabled = list.find((c) => c.installed);
      addRow(
        enabled ? i18nT("Office viewer ({0})", enabled.name) : i18nT('Office viewer'),
        `${list[0].benefit} Any one of these works: ${list.map((c) => c.name).join(', ')}.`,
        !!enabled,
        [{ text: i18nT('Get one'), url: list[0].url ?? 'https://community.obsidian.md/' }],
        pluginHint,
      );
    }
  }

  /** Where Marginalia and OpenCode keep working files, and the verbose log for reproducing a problem. */
  private renderStorageAndLogging(containerEl: HTMLElement): void {
    const storage = secretStorageStatus(this.plugin.secretCipher);
    new Setting(containerEl).setName(i18nT('Keys and sign-ins')).setDesc(i18nT(storage.text));
    const tempSetting = new Setting(containerEl)
      .setName(i18nT('Keep working files in this vault'))
      .setDesc(
        i18nT("On by default. Scratch files are written inside the vault and deleted after use, and OpenCode’s history, cache and logs stay in the vault instead of your user folders. Confirmed on macOS and Linux; Windows is a best effort. This controls where files are stored, not what the agent may access (that’s Access level).", ),
      );
    tempSetting.addToggle((t) =>
      t.setValue(this.plugin.settings.vaultOnlyTempFiles).onChange(async (v) => {
        this.plugin.settings.vaultOnlyTempFiles = v;
        await this.plugin.saveSettings();
      }),
    );

    const testResultEl = createDiv({ cls: 'setting-item-description' });
    new Setting(containerEl)
      .setName(i18nT('Test where working files go'))
      .setDesc(i18nT('Writes a test file the same way Marginalia does and confirms it landed inside the vault.'))
      .addButton((b) =>
        b.setButtonText(i18nT('Run test')).onClick(() => {
          const adapter = this.app.vault.adapter;
          if (!(adapter instanceof FileSystemAdapter)) {
            testResultEl.setText(i18nT('Vault-only temp files requires the desktop app (local filesystem vault).'));
            testResultEl.addClass('marginalia-temp-test-fail');
            return;
          }
          const result = testVaultOnlyTempFiles(adapter.getBasePath());
          testResultEl.setText(i18nT(result.message));
          testResultEl.toggleClass('marginalia-temp-test-pass', result.pass);
          testResultEl.toggleClass('marginalia-temp-test-fail', !result.pass);
        }),
      );
    containerEl.appendChild(testResultEl);

    new Setting(containerEl)
      .setName(i18nT('Debug logging'))
      .setDesc(
        i18nT("Writes every engine command, setting (API key hidden) and raw output line to the developer console (Ctrl+Shift+I, or Cmd+Option+I on Mac). Very detailed: turn it on only while reproducing a problem. Model Connect and Test calls are summarized under [Marginalia:network] without keys or message text; calls made inside OpenCode don’t appear in the Network tab.", ),
      )
      .addToggle((t) =>
        t.setValue(this.plugin.settings.debugLogging).onChange(async (v) => {
          this.plugin.settings.debugLogging = v;
          await this.plugin.saveSettings();
        }),
      );

    containerEl.createEl('p', {
      text: i18nT('To report a problem, use Save error report from the Marginalia chat menu or the command palette. It saves one note with recent errors and your setup, keys removed.'),
      cls: 'setting-item-description',
    });
  }

  private renderPluginMarketplaces(containerEl: HTMLElement): void {
    containerEl.createEl('p', {
      text:
        i18nT("Listings are for finding plugins; browsing doesn’t add anything. Marginalia uses a plugin’s skills and connectors once it’s installed. In AI Partner, enter /plugin to add a marketplace, install plugins and manage automatic updates. Built in: {0}.", PLUGIN_MARKETPLACES.map((m) => m.name).join(', ')),
      cls: 'setting-item-description',
    });

    this.plugin.settings.pluginMarketplaces ??= [];

    new Setting(containerEl)
      .setName(i18nT('Connect to the marketplaces that came with Marginalia'))
      .setDesc(i18nT('Adds the marketplaces listed in this copy of Marginalia once, with automatic updates, and installs the plugins they list. Removing one later is respected. Plugins that ship inside Marginalia load either way.'))
      .addToggle((t) => t.setValue(this.plugin.settings.useShippedMarketplaces !== false).onChange(async (v) => {
        this.plugin.settings.useShippedMarketplaces = v;
        await this.plugin.saveSettings();
      }));

    const controls = containerEl.createDiv({ cls: 'marginalia-provider-links' });
    const loadObsidianBtn = controls.createEl('button', { text: i18nT('Load Obsidian') });
    const loadClaudeBtn = controls.createEl('button', { text: i18nT('Load Claude Code') });
    const loadZipBtn = controls.createEl('button', { text: i18nT('Load marketplace ZIP') });
    const reloadCustomBtn = controls.createEl('button', { text: i18nT('Reload custom Claude marketplaces') });
    const searchInput = controls.createEl('input', {
      attr: {
        type: 'search',
        placeholder: i18nT('Search plugins and marketplace items'),
        'aria-label': i18nT('Search loaded plugin marketplaces'),
      },
    });
    searchInput.classList.add('marginalia-hidden');

    const statusEl = containerEl.createDiv({ cls: 'setting-item-description' });
    statusEl.setText(i18nT('Marketplace not loaded.'));
    const resultsEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-plugin-marketplace-results' });

    const pluginsByMarketplace = new Map<string, MarketplacePlugin[]>();
    const allPlugins = () => Array.from(pluginsByMarketplace.values()).flat();
    const renderResults = () => {
      resultsEl.empty();
      const plugins = allPlugins();
      if (plugins.length === 0) return;
      const query = searchInput.value.trim().toLowerCase();
      const filtered = plugins.filter((plugin) => marketplacePluginMatches(plugin, query)).slice(0, 30);
      if (filtered.length === 0) {
        resultsEl.setText(i18nT('No plugins match that search.'));
        return;
      }
      const list = resultsEl.createEl('ul', { cls: 'marginalia-skill-list' });
      for (const plugin of filtered) {
        const item = list.createEl('li');
        const title = item.createEl('strong', { text: i18nT(plugin.name) });
        title.createSpan({ text: ` (${plugin.id})` });
        item.createSpan({ text: ` — ${plugin.marketplaceName}` });
        if (plugin.enabled) item.createSpan({ text: i18nT(' · enabled') });
        else if (plugin.installed) item.createSpan({ text: i18nT(' · installed, disabled') });
        if (plugin.category) item.createSpan({ text: ` · ${plugin.category}` });
        if (plugin.description) item.createDiv({ text: i18nT(plugin.description) });
        const meta = [plugin.author ? `by ${plugin.author}` : '', plugin.repo].filter(Boolean).join(' · ');
        if (meta) item.createDiv({ text: i18nT(meta) });
        if (plugin.installHint) item.createDiv({ text: i18nT(plugin.installHint) });
        const open = item.createEl('a', { text: plugin.kind === 'claude-code-plugin' ? i18nT('Open source/homepage') : i18nT('Open plugin page'), cls: 'marginalia-text-link' });
        open.onclick = (evt) => {
          evt.preventDefault();
          void shell.openExternal(plugin.marketplaceUrl);
        };
      }
      if (plugins.length > filtered.length) {
        resultsEl.createDiv({ text: i18nT("Showing {0} of {1}. Type to narrow the list.", filtered.length, plugins.length) });
      }
    };

    searchInput.oninput = renderResults;
    const loadMarketplace = async (
      button: HTMLButtonElement,
      loadingLabel: string,
      loader: () => Promise<MarketplacePlugin[]>,
    ) => {
      button.setText(i18nT('Loading…'));
      button.disabled = true;
      statusEl.setText(i18nT(loadingLabel));
      resultsEl.empty();
      try {
        const loaded = await loader();
        if (loaded[0]) pluginsByMarketplace.set(loaded[0].marketplaceId, loaded);
        const plugins = allPlugins();
        const enabledCount = plugins.filter((plugin) => plugin.enabled).length;
        const installedCount = plugins.filter((plugin) => plugin.installed).length;
        const loadedNames = Array.from(new Set(plugins.map((plugin) => plugin.marketplaceName))).join(', ');
        const installedSummary = plugins.some((plugin) => plugin.kind === 'obsidian-plugin')
          ? ` ${enabledCount} enabled here; ${installedCount} installed in this vault.`
          : '';
        statusEl.setText(i18nT("Loaded {0} items from {1}.{2}", plugins.length, loadedNames, installedSummary));
        const first = loaded[0];
        if (first) {
          recordAnalyticsEvent(this.plugin, 'marketplace_loaded', {
            marketplace_kind: first.kind === 'obsidian-plugin' ? 'obsidian' : 'claude_code',
          });
        }
        searchInput.classList.remove('marginalia-hidden');
        renderResults();
      } catch (err) {
        statusEl.setText(i18nT("Could not load marketplace: {0}", (err as Error).message));
      }
      button.disabled = false;
    };

    const loadCustomMarketplace = async (button: HTMLButtonElement, marketplace: PluginMarketplace) => {
      await loadMarketplace(
        button,
        i18nT("Loading {0}…", marketplace.name),
        () => loadClaudeCodeMarketplace(marketplace),
      );
    };

    loadObsidianBtn.onclick = async () => {
      await loadMarketplace(
        loadObsidianBtn,
        i18nT('Loading Obsidian community plugin index…'),
        () => loadObsidianCommunityPlugins(this.app),
      );
      loadObsidianBtn.setText(i18nT('Reload Obsidian'));
    };

    loadClaudeBtn.onclick = async () => {
      await loadMarketplace(
        loadClaudeBtn,
        i18nT('Loading Build with Claude plugin marketplace…'),
        loadBuildWithClaudePlugins,
      );
      loadClaudeBtn.setText(i18nT('Reload Claude Code'));
    };

    loadZipBtn.onclick = () => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = '.zip,application/zip';
      picker.hidden = true;
      document.body.appendChild(picker);
      picker.onchange = async () => {
        const file = picker.files?.[0];
        picker.remove();
        if (!file) return;
        await loadMarketplace(
          loadZipBtn,
          i18nT("Reading {0}…", file.name),
          () => loadClaudeCodeMarketplaceArchive(file),
        );
        loadZipBtn.setText(i18nT('Load another ZIP'));
      };
      window.addEventListener('focus', () => window.setTimeout(() => picker.remove(), 500), { once: true });
      picker.click();
    };

    reloadCustomBtn.onclick = async () => {
      if (this.plugin.settings.pluginMarketplaces.length === 0) {
        new Notice(i18nT('Add a custom Claude Code marketplace first.'));
        return;
      }
      reloadCustomBtn.setText(i18nT('Reloading…'));
      reloadCustomBtn.disabled = true;
      for (const custom of this.plugin.settings.pluginMarketplaces) {
        if (!custom.source.trim()) continue;
        try {
          const marketplace = customClaudeMarketplace(custom.source, custom.name);
          const loaded = await loadClaudeCodeMarketplace(marketplace);
          if (loaded[0]) pluginsByMarketplace.set(loaded[0].marketplaceId, loaded);
          if (loaded[0]) recordAnalyticsEvent(this.plugin, 'marketplace_loaded', { marketplace_kind: 'claude_code' });
        } catch (err) {
          statusEl.setText(i18nT("Could not load {0}: {1}", custom.name || custom.source, (err as Error).message));
        }
      }
      const plugins = allPlugins();
      const loadedNames = Array.from(new Set(plugins.map((plugin) => plugin.marketplaceName))).join(', ');
      if (plugins.length > 0) {
        statusEl.setText(i18nT("Loaded {0} items from {1}.", plugins.length, loadedNames));
        searchInput.classList.remove('marginalia-hidden');
        renderResults();
      }
      reloadCustomBtn.setText(i18nT('Reload custom Claude marketplaces'));
      reloadCustomBtn.disabled = false;
    };

    new Setting(containerEl).setName(i18nT('Custom Claude Code marketplaces')).setHeading();
    containerEl.createEl('p', {
      text: i18nT('Enter owner/repo, a GitHub address, a link to marketplace.json, or a local marketplace folder or file. A ZIP loaded above is read for this session only; no code is installed.'),
      cls: 'setting-item-description',
    });

    for (const [i, marketplace] of this.plugin.settings.pluginMarketplaces.entries()) {
      this.renderCustomPluginMarketplace(containerEl, marketplace, i, loadCustomMarketplace);
    }

    new Setting(containerEl).addButton((b) =>
      b.setButtonText(i18nT('+ Add custom marketplace')).onClick(async () => {
        this.plugin.settings.pluginMarketplaces.push({ name: '', source: '' });
        await this.plugin.saveSettings();
        this.display();
      }),
    );
  }

  private renderCustomPluginMarketplace(
    containerEl: HTMLElement,
    marketplace: CustomPluginMarketplaceConfig,
    index: number,
    loadCustomMarketplace: (button: HTMLButtonElement, marketplace: PluginMarketplace) => Promise<void>,
  ): void {
    const row = new Setting(containerEl).setName(i18nT("Custom marketplace {0}", index + 1));
    row.addText((t) =>
      t
        .setPlaceholder(i18nT('Name, optional'))
        .setValue(marketplace.name)
        .onChange(async (v) => {
          marketplace.name = v.trim();
          await this.plugin.saveSettings();
        }),
    );
    row.addText((t) =>
      t
        .setPlaceholder(i18nT('owner/repo or https://github.com/owner/repo'))
        .setValue(marketplace.source)
        .onChange(async (v) => {
          marketplace.source = v.trim();
          await this.plugin.saveSettings();
        }),
    );
    row.addButton((b) =>
      b.setButtonText(i18nT('Load')).onClick(async () => {
        if (!marketplace.source.trim()) {
          new Notice(i18nT('Enter a marketplace source first.'));
          return;
        }
        await loadCustomMarketplace(b.buttonEl, customClaudeMarketplace(marketplace.source, marketplace.name));
        b.setButtonText(i18nT('Reload'));
      }),
    );
    row.addButton((b) =>
      b.setButtonText(i18nT('Remove')).onClick(async () => {
        this.plugin.settings.pluginMarketplaces.splice(index, 1);
        await this.plugin.saveSettings();
        this.display();
      }),
    );
  }

  private renderAnalytics(containerEl: HTMLElement): void {
    const analytics = normalizeAnalytics(this.plugin.settings);
    const summary = summarizeAnalytics(this.plugin.settings);

    containerEl.createEl('p', {
      text:
        i18nT('Counts the kinds of work, models and tools used, and how turns end. Never prompts, replies or file names. You can read an export before sharing it.'),
      cls: 'setting-item-description',
    });

    new Setting(containerEl)
      .setName(i18nT('Count how I use Marginalia'))
      .setDesc(i18nT('Daily counts, kept on this computer (not in the vault, so they don\'t sync). On by default; turn off any time. Nothing is shared unless you export or email it below.'))
      .addToggle((t) =>
        t.setValue(analytics.enabled).onChange(async (enabled) => {
          const current = normalizeAnalytics(this.plugin.settings);
          current.enabled = enabled;
          current.startedAt = enabled ? current.startedAt ?? new Date().toISOString() : null;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    const recorded = containerEl.createEl('details', { cls: 'setting-item-description' });
    recorded.createEl('summary', { text: i18nT('What is and isn’t recorded') });
    const recordedList = recorded.createEl('ul');
    for (const line of [
      i18nT('Recorded: the kind of help asked for, provider type, public model names, how each turn ended, how long it took (in ranges), and how many tool calls and file changes it made (in ranges).'),
      i18nT('Recorded: which tools, connectors (MCP servers), plugins and skills were used or available, and whether each call worked. These are their configured names.'),
      i18nT('Recorded: error causes (such as sign-in, rate limit, timeout), exports and previews by file type, Marginalia version and operating system.'),
      i18nT('Never recorded: prompts, replies, file names, paths, web addresses, note names, your name or account, tool inputs or outputs, error text.'),
      i18nT('Custom and fine-tuned model names are replaced with a general label. Unusual file types are counted as “other”.'),
      i18nT('Exports are weekly totals. When exports are combined, any value seen in fewer than five people’s exports is left out.'),
    ]) recordedList.createEl('li', { text: i18nT(line) });

    const totals = summary.totals;
    const summaryText = analytics.enabled
      ? [
          i18nTn(summary.dayCount, "Counting since {0} ({1} active day).", "Counting since {0} ({1} active days).", summary.startedAt ? new Date(summary.startedAt).toLocaleDateString() : 'today', summary.dayCount, ''),
          i18nT("Conversations: {0}.", totals.session_started ?? 0),
          i18nT("Turns: {0}.", totals.turn_completed ?? 0),
          i18nT("Tool calls: {0}.", totals.tool_used ?? 0),
          i18nT("Errors: {0}.", totals.runtime_error ?? 0),
          i18nT("Files made: {0}.", totals.artifact_created ?? 0),
        ].join(' ')
      : i18nT('Usage counts are off.');
    containerEl.createEl('p', { text: i18nT(summaryText), cls: 'setting-item-description' });

    if (analytics.enabled) {
      const sample = containerEl.createEl('details', { cls: 'setting-item-description marginalia-analytics-sample' });
      sample.createEl('summary', { text: i18nT('See a sample of what’s recorded') });
      // Built on open, from the live counts, so it shows exactly what an export would contain now.
      sample.addEventListener('toggle', () => {
        if (!sample.open || sample.querySelector('pre')) return;
        const data = buildAnalyticsExport(this.plugin.settings, { version: this.plugin.manifest.version, platform: process.platform });
        if (data.coverage.weeks === 0) {
          sample.createEl('p', { text: i18nT('Nothing recorded yet. Use Marginalia for a conversation, then look again.') });
          return;
        }
        sample.createEl('pre').createEl('code', { text: i18nT(JSON.stringify(analyticsSample(data), null, 2)) });
        sample.createEl('p', { text: i18nT('An excerpt of your real counts. “Save file only” writes the full file so you can read all of it.') });
      });
    }

    const exportFolder = MARGINALIA_FOLDERS.exports;
    const ensureFolder = (folder: string) => ensureVaultFolder(this.app, folder);

    const saveExport = async () => {
      const data = buildAnalyticsExport(this.plugin.settings, { version: this.plugin.manifest.version, platform: process.platform });
      await this.plugin.saveSettings();
      await ensureFolder(exportFolder);
      const fileName = `marginalia-usage-${data.generatedOn}-${data.exportId.slice(0, 6)}.json`;
      const filePath = `${exportFolder}/${fileName}`;
      const existing = this.app.vault.getAbstractFileByPath(filePath);
      if (existing instanceof TFile) await this.app.vault.modify(existing, JSON.stringify(data, null, 2));
      else await this.app.vault.create(filePath, JSON.stringify(data, null, 2));
      return { data, fileName, filePath };
    };

    new Setting(containerEl)
      .setName(i18nT('Send counts to'))
      .setDesc(i18nT('Email address of whoever studies AI use in your organization. Optional; you can also type it in the email.'))
      .addText((t) =>
        t
          .setPlaceholder('name@example.org')
          .setValue(analytics.shareTo ?? '')
          .onChange(async (v) => {
            const current = normalizeAnalytics(this.plugin.settings);
            if (v.trim()) current.shareTo = v.trim();
            else delete current.shareTo;
            await this.plugin.saveSettings();
          }),
      );

    const actions = new Setting(containerEl)
      .setName(i18nT('Share your counts'))
      .setDesc(
        i18nT("Email it saves a weekly summary to {0}/, shows the file so you can drag it into the message, and opens a new email. Email links can’t attach files, so attach it before you send.", exportFolder),
      );
    actions.addButton((b) =>
      b
        .setButtonText(i18nT('Email it'))
        .setCta()
        .setDisabled(!analytics.enabled)
        .onClick(async () => {
          const { data, fileName, filePath } = await saveExport();
          const adapter = this.app.vault.adapter;
          if (adapter instanceof FileSystemAdapter) shell.showItemInFolder(path.join(adapter.getBasePath(), filePath));
          await shell.openExternal(analyticsEmailUrl(normalizeAnalytics(this.plugin.settings).shareTo ?? '', data, fileName)).catch(() => {
            new Notice(i18nT('No email app opened. Attach the file from the folder that just opened to an email yourself.'), 10000);
          });
          new Notice(i18nT("Saved {0}. Attach it to the email before sending.", filePath), 8000);
        }),
    );
    actions.addButton((b) =>
      b
        .setButtonText(i18nT('Save file only'))
        .setDisabled(!analytics.enabled)
        .onClick(async () => {
          const { filePath } = await saveExport();
          new Notice(i18nT("Saved {0}. Open it to check what it contains before you share it.", filePath), 8000);
        }),
    );
    actions.addButton((b) =>
      b.setButtonText(i18nT('Reset counts')).onClick(async () => {
        resetAnalytics(this.plugin.settings);
        await this.plugin.saveSettings();
        this.display();
      }),
    );

    let combineFolder = `${exportFolder}/Team usage`;
    new Setting(containerEl)
      .setName(i18nT('Combine team exports'))
      .setDesc(
        i18nT("For whoever studies AI use: put everyone’s exported files in one vault folder, then combine them. Values seen in fewer than {0} exports are left out. Saves a JSON summary and a CSV for spreadsheets.", DEFAULT_MIN_CONTRIBUTORS),
      )
      .addText((t) => t.setPlaceholder(i18nT('Vault folder')).setValue(combineFolder).onChange((v) => { combineFolder = v.trim().replace(/\/+$/, ''); }))
      .addButton((b) =>
        b.setButtonText(i18nT('Combine')).onClick(async () => {
          const folder = this.app.vault.getAbstractFileByPath(combineFolder);
          if (!(folder instanceof TFolder)) {
            new Notice(i18nT("No folder named {0} in this vault.", combineFolder));
            return;
          }
          const files = folder.children.filter((child): child is TFile => child instanceof TFile && child.extension === 'json' && !child.name.startsWith('combined-usage-'));
          const inputs = await Promise.all(files.map(async (file) => ({ name: file.name, text: await this.app.vault.read(file) })));
          const result = aggregateAnalyticsExports(inputs);
          if (result.contributors === 0) {
            new Notice(i18nT('No Marginalia usage exports found in that folder.'));
            return;
          }
          const base = `${combineFolder}/combined-usage-${result.generatedOn}`;
          const write = async (path: string, text: string) => {
            const existing = this.app.vault.getAbstractFileByPath(path);
            if (existing instanceof TFile) await this.app.vault.modify(existing, text);
            else await this.app.vault.create(path, text);
          };
          await write(`${base}.json`, JSON.stringify(result, null, 2));
          await write(`${base}.csv`, aggregateRowsToCsv(result.rows));
          const tooFew = result.contributors < result.minContributors ? i18nT(" With fewer than {0} people, every value is left out.", result.minContributors) : '';
          new Notice(i18nTn(result.contributors, "Combined {0} export into {2}.json and .csv.{3}", "Combined {0} exports into {2}.json and .csv.{3}", result.contributors, '', base, tooFew), 10000);
        }),
      );
  }

  /** "Start with your job": what works now for a kind of professional, with one-click adds where they exist. */
  private renderJobStarters(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Start with your job')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Choose what you do to see what Marginalia can already do for you, what one click adds, and what is not connected.') });
    const panel = createDiv({ cls: 'setting-item-description marginalia-job-starter' });
    const show = (id: string) => {
      panel.empty();
      const job = JOB_STARTERS.find((j) => j.id === id);
      if (!job) return;
      panel.createEl('strong', { text: i18nT('Works now, with no setup') });
      const works = panel.createEl('ul');
      for (const line of job.builtIn) works.createEl('li', { text: i18nT(line) });
      panel.createEl('strong', { text: i18nT('One step more') });
      const adds = panel.createEl('ul');
      for (const add of job.adds) {
        const li = adds.createEl('li');
        li.createSpan({ text: `${i18nT(add.text)} ` });
        if (add.action === 'add-pubmed') {
          const entry = MARKETPLACE_CONNECTORS.find((c) => c.name === 'PubMed');
          const done = Boolean(entry && this.plugin.settings.connectors.find((item) => item.url === entry.url));
          const btn = li.createEl('button', { text: done ? i18nT('Added') : i18nT('Add PubMed') });
          btn.disabled = done;
          btn.onclick = async () => {
            if (!entry) return;
            btn.disabled = true;
            this.plugin.settings.connectors.push({ ...emptyConnector(), name: 'pubmed', url: entry.url, headers: [] });
            await this.plugin.saveSettings();
            new Notice(i18nT('{0} added. Choose Check connectors to test it.', entry.name), 8000);
            this.display();
          };
        } else if (add.action === 'courtlistener-token') {
          li.createEl('button', { text: i18nT('Get a CourtListener token') }).onclick = () => { void shell.openExternal('https://www.courtlistener.com/help/api/rest/'); };
        }
      }
      panel.createEl('strong', { text: i18nT('Not connected') });
      panel.createEl('p', { text: i18nT(job.notConnected) });
    };
    new Setting(containerEl).setName(i18nT('What do you do?'))
      .addDropdown((d) => { d.addOption('', i18nT('Choose…')); for (const job of JOB_STARTERS) d.addOption(job.id, i18nT(job.name)); d.onChange(show); });
    containerEl.appendChild(panel);
  }

  private renderConnectors(containerEl: HTMLElement, setStatus: (text: string) => void): void {
    containerEl.createEl('p', {
      text: i18nT('Includes connectors set up for OpenCode and those inside installed plugins. Turn one off to leave it out of new conversations, or add your own below. Check connectors shows whether each one works and what it offers.'),
      cls: 'setting-item-description',
    });

    this.renderAccountConnections(containerEl);
    new Setting(containerEl).setName(i18nT('Connectors from the marketplaces')).setHeading().setClass('marginalia-settings-subheading');
    const vaultPath = this.app.vault.adapter instanceof FileSystemAdapter ? this.app.vault.adapter.getBasePath() : '';
    let all: Awaited<ReturnType<typeof discoverAgentCapabilitiesForSettings>> | null = null;
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Add a connector from the Claude marketplace or the ChatGPT plugins page. Open a marketplace, copy the address of the connector’s server, and use + Online connector below. The ones listed here are ready to add.') });
    const marketRow = new Setting(containerEl).setName(i18nT('Browse the marketplaces'));
    for (const market of MARKETPLACES) marketRow.addButton((b) => b.setButtonText(i18nT(market.name)).onClick(() => void shell.openExternal(market.url)));
    this.renderJobStarters(containerEl);
    for (const entry of MARKETPLACE_CONNECTORS) {
      const present = () => this.plugin.settings.connectors.find((item) => item.url === entry.url);
      const row = new Setting(containerEl).setName(i18nT(entry.name)).setDesc(i18nT(entry.note));
      row.addButton((b) => b.setButtonText(present() ? i18nT('Added') : i18nT('Add')).setDisabled(Boolean(present())).onClick(async () => {
        b.setDisabled(true);
        try {
          const connector = { ...emptyConnector(), name: entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), url: entry.url, headers: [] };
          this.plugin.settings.connectors.push(connector);
          await this.plugin.saveSettings();
          if (entry.signIn === 'sign-in') {
            new Notice(i18nT('Finish signing in to {0} in your browser.', entry.name));
            await signInConnector(connector, (url) => shell.openExternal(url), obsidianHttp);
            await this.plugin.saveSettings();
          }
          new Notice(i18nT('{0} added. Choose Check connectors to test it.', entry.name), 8000);
          this.display();
        } catch (error) {
          new Notice(i18nT('Could not add {0}: {1}', entry.name, plainConnectorError((error as Error).message)), 12000);
          b.setDisabled(false);
          this.display();
        }
      }));
    }
    this.renderMailAccounts(containerEl);
    this.renderResearchKeys(containerEl);
    const checkRow = new Setting(containerEl).setName(i18nT('Check connectors')).setDesc(i18nT('Starts each connector that is turned on, the same way a conversation does, and reports what works. Takes up to a minute.'));
    const summaryEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-connector-summary', attr: { 'aria-live': 'polite' } });
    const listEl = containerEl.createDiv({ cls: 'setting-item-description marginalia-skill-browser' });
    let busy = false;

    const describe = (name: string, row: HTMLElement) => {
      const actions = row.querySelector<HTMLElement>('.marginalia-connector-actions');
      const statusEl = row.querySelector<HTMLElement>('.marginalia-connector-status');
      const toolsEl = row.querySelector<HTMLElement>('.marginalia-connector-tools');
      if (!actions || !statusEl || !toolsEl) return;
      actions.empty();
      toolsEl.empty();
      const result = this.connectorCheck.get(name);
      const config = all?.mcpServers[name];
      const browserSignIn = config?.type === 'remote' && !Object.keys((config.headers ?? {})).length;
      const button = (text: string, onClick: () => void) => {
        const b = actions.createEl('button', { text });
        b.disabled = busy;
        b.onclick = onClick;
      };
      // Inspect works without a check first: it opens the connector directly.
      if (config && !this.plugin.settings.disabledConnectorNames.includes(name)) {
        button(pluginsDetailCopy(interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage()), 'inspect'), () => new ConnectorInspectorModal(this.app, name, config, this.plugin.settings.language).open());
      }
      if (!result) { statusEl.setText(''); statusEl.className = 'marginalia-connector-status'; return; }
      statusEl.className = `marginalia-connector-status is-${result.tone}`;
      statusEl.setText(i18nT(result.label));
      if (result.detail) toolsEl.createDiv({ text: i18nT(result.detail) });
      if (result.tools && result.tools.length) {
        const details = toolsEl.createEl('details');
        details.createEl('summary', { text: `${result.tools.length} ${result.tools.length === 1 ? 'tool' : 'tools'}` });
        details.createEl('p', { text: i18nT(result.tools.join(', ')) });
      }
      // Connectors added here sign in through Marginalia, so OpenCode, Claude Code and Codex share one token.
      const own = this.plugin.settings.connectors.find((item) => item.transport === 'remote' && connectorNameFrom(item.name) === name);
      if (ownConnectorNeedsSignIn(own) && result.status !== 'needs_auth') {
        statusEl.className = 'marginalia-connector-status is-warn';
        statusEl.setText(i18nT('Needs you to sign in'));
        toolsEl.empty();
        toolsEl.createDiv({ text: i18nT('Click Sign in. Your browser opens so you can sign in to the service; Marginalia never sees your password.') });
      }
      if (result.status === 'needs_auth' || ownConnectorNeedsSignIn(own) || (own?.signIn?.expired && result.status === 'failed')) {
        // Marginalia's own sign-in (a browser pop-up) for every remote connector, so all agent engines share it.
        button(i18nT('Sign in'), () => void (async () => {
          const target = own ?? adoptConnectorForSignIn(this.plugin.settings.connectors, name, config);
          if (target && await signInOwn(target, name, !own)) return;
          if (!own) await run({ signIn: name });
        })());
      }
      if (result.status === 'connected' && own?.signIn?.accessToken) button(i18nT('Sign out'), () => void (async () => { delete own.signIn; await this.plugin.saveSettings(); await refresh(); await run(); })());
      else if (result.status === 'connected' && browserSignIn) button(i18nT('Sign out'), () => void run({ signOut: name }));
    };

    /** True when signed in. An adopted connector that can't sign in this way is removed again, so OpenCode's own sign-in can take over. */
    const signInOwn = async (connector: ConnectorConfig, name: string, adopted = false): Promise<boolean> => {
      if (busy) return false;
      busy = true;
      summaryEl.setText(i18nT("Finish signing in to {0} in your browser. This page updates when you are done (up to 5 minutes).", name));
      try {
        await signInConnector(connector, (url) => shell.openExternal(url), obsidianHttp);
        await this.plugin.saveSettings();
      } catch (err) {
        if (adopted) this.plugin.settings.connectors = this.plugin.settings.connectors.filter((c) => c !== connector);
        if (err instanceof SignInAppProblem) this.showSignInAppProblem(name, err);
        summaryEl.setText(i18nT("Sign-in to {0} didn’t finish. {1}", name, err instanceof SignInAppProblem ? err.message : plainConnectorError((err as Error).message)));
        busy = false;
        return false;
      }
      busy = false;
      await refresh();
      await run();
      return true;
    };

    const run = async (action: { signIn?: string; signOut?: string } = {}) => {
      if (busy || !all) return;
      if (!vaultPath) { summaryEl.setText(i18nT('Checking needs the desktop app.')); return; }
      const disabled = new Set(this.plugin.settings.disabledConnectorNames);
      const enabled = Object.fromEntries(Object.entries(all.mcpServers).filter(([name]) => !disabled.has(name)));
      if (!Object.keys(enabled).length) { summaryEl.setText(i18nT('No connectors are turned on.')); return; }
      busy = true;
      checkButton?.setDisabled(true);
      summaryEl.setText(action.signIn
        ? i18nT("Finish signing in to {0} in your browser. This page updates when you are done (up to 5 minutes).", action.signIn)
        : action.signOut ? i18nT("Signing out of {0}…", action.signOut) : i18nT('Checking connectors…'));
      listEl.querySelectorAll('button').forEach((b) => { (b).disabled = true; });
      try {
        const { statuses } = await this.plugin.openCodeRuntime.checkConnectors({ vaultPath, vaultOnlyTempFiles: this.plugin.settings.vaultOnlyTempFiles, mcp: enabled, ...action });
        await Promise.all(Object.keys(enabled).map(async (name) => {
          this.connectorCheck.set(name, await describeConnectorStatus(statuses[name], enabled[name]));
        }));
        const counts = [...this.connectorCheck.entries()].filter(([name]) => name in enabled).map(([, r]) => r.tone);
        const working = counts.filter((t) => t === 'ok').length;
        const needs = counts.length - working;
        summaryEl.setText(i18nT("{0} of {1} working{2}. Checked {3}.", working, counts.length, needs ? i18nTn(needs, ", {0} needs attention", ", {0} need attention", needs) : '', new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
      } catch (err) {
        summaryEl.setText(action.signIn
          ? i18nT("Sign-in to {0} didn’t finish. {1}", action.signIn, plainConnectorError((err as Error).message))
          : i18nT("Could not check connectors: {0}", (err as Error).message));
      } finally {
        busy = false;
        checkButton?.setDisabled(false);
        for (const name of disabled) this.connectorCheck.set(name, { status: 'disabled', tone: 'neutral', label: i18nT('Turned off') });
        listEl.querySelectorAll<HTMLElement>('li[data-connector]').forEach((row) => describe(row.dataset.connector ?? '', row));
      }
    };
    let checkButton: import('obsidian').ButtonComponent | null = null;
    checkRow.addButton((b) => { checkButton = b; b.setButtonText(i18nT('Check connectors')).setCta().onClick(() => void run()); });

    const refresh = async () => {
      listEl.setText(i18nT('Looking for connectors…'));
      all = await discoverAllAgentCapabilities(this.plugin.settings);
      const disabled = new Set(this.plugin.settings.disabledConnectorNames);
      const offPluginKeys = new Set(this.plugin.settings.ignoredAgentPluginKeys);
      const offPluginNames = new Set(all.installedPlugins.filter((plugin) => offPluginKeys.has(plugin.key)).map((plugin) => plugin.name));
      const names = Object.keys(all.mcpServers).sort();
      listEl.empty();
      setStatus(names.length ? `${names.filter((name) => !disabled.has(name)).length} on` : i18nT('None yet'));
      if (names.length === 0) {
        listEl.setText(i18nT('No connectors yet. Marginalia’s own file and data tools are always available.'));
        return;
      }
      const bulk = listEl.createDiv({ cls: 'marginalia-panel-bulk' });
      bulk.createSpan({ text: i18nTn(names.length, "{0} connector found. Turns every connector on or off", "{0} connectors found. Turns every connector on or off", names.length, '') });
      for (const on of [true, false]) {
        const button = bulk.createEl('button', { text: on ? i18nT('All on') : i18nT('All off') });
        button.onclick = async () => {
          button.disabled = true;
          for (const name of names) {
            if (on) disabled.delete(name);
            else disabled.add(name);
            this.connectorCheck.delete(name);
          }
          this.plugin.settings.disabledConnectorNames = [...disabled];
          await this.plugin.saveSettings();
          await refresh();
        };
      }
      const logos = vaultLogoFiles(this.app);
      const ul = listEl.createEl('ul', { cls: 'marginalia-skill-list marginalia-connector-list' });
      for (const name of names) {
        const origin = all.mcpServerSources[name];
        const from = origin === CONNECTOR_ORIGIN_SETTINGS ? i18nT('Added here') : origin === CONNECTOR_ORIGIN_GITHUB ? i18nT('Your token in Settings → GitHub') : origin === 'opencode_config' ? i18nT('From your OpenCode setup') : i18nT("From the {0} plugin", origin);
        const pluginOff = offPluginNames.has(origin);
        const li = ul.createEl('li', { cls: disabled.has(name) || pluginOff ? 'is-off' : '', attr: { 'data-connector': name } });
        const head = li.createDiv({ cls: 'marginalia-connector-head' });
        renderConnectionBadge(head, this.app, logos, name, all.mcpServers[name]);
        const text = head.createDiv({ cls: 'marginalia-connector-text' });
        text.createDiv({ cls: 'marginalia-panel-row-title', text: i18nT(name) });
        const description = typeof all.mcpServers[name].description === 'string' ? all.mcpServers[name].description : '';
        if (description) text.createDiv({ cls: 'marginalia-panel-row-desc', text: i18nT(description) });
        text.createDiv({ cls: 'marginalia-panel-row-source', text: `${connectorTransport(all.mcpServers[name]) === 'remote' ? i18nT('Online') : i18nT('Runs on this computer')} · ${from}` });
        if (pluginOff) text.createDiv({ cls: 'marginalia-panel-row-note is-off', text: i18nT("Off while its plugin, {0}, is off.", origin) });
        head.createSpan({ cls: 'marginalia-connector-status' });
        head.createDiv({ cls: 'marginalia-connector-actions' });
        const toggle = new ToggleComponent(head.createDiv({ cls: 'marginalia-panel-switch' })).setValue(!disabled.has(name)).setDisabled(pluginOff);
        toggle.toggleEl.setAttr('aria-label', i18nT("Use {0}", name));
        if (pluginOff) toggle.setTooltip(i18nT("Turn on {0} first.", origin));
        toggle.onChange((on) => {
          if (on) disabled.delete(name);
          else disabled.add(name);
          li.toggleClass('is-off', !on);
          this.plugin.settings.disabledConnectorNames = [...disabled];
          this.connectorCheck.delete(name);
          describe(name, li);
          void this.plugin.saveSettings();
        });
        li.createDiv({ cls: 'marginalia-connector-tools' });
        describe(name, li);
      }
    };
    void refresh();

    new Setting(containerEl).setName(i18nT('Skills that reach outside services')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Found from each skill’s own files: network calls, web search, or connector tools. Logos come with Marginalia; add your own as SVG files in Marginalia/Logos, named for the service (outlook.svg).') });
    this.mountBrowser(containerEl, 'reaching', () => undefined);

    for (const connector of this.plugin.settings.connectors) {
      const box = containerEl.createDiv({ cls: `marginalia-provider-box${isGmailConnector(connector) || connectorNameFrom(connector.name) === 'gmail' ? ' marginalia-gmail-connector' : ''}`, attr: { 'data-connector-name': connector.name } });
      const save = async () => {
        await this.plugin.saveSettings();
        void refresh();
      };
      new Setting(box)
        .setName(i18nT('Name'))
        .setDesc(i18nT('Short and unique. The agent sees its tools as name_tool.'))
        .addText((t) => t.setPlaceholder(i18nT('for example: team-wiki')).setValue(connector.name).onChange(async (v) => {
          connector.name = connectorNameFrom(v) === 'marginalia' ? '' : v;
          await save();
        }));
      new Setting(box)
        .setName(i18nT('Runs'))
        .addDropdown((d) => d
          .addOptions({ remote: i18nT('Online (web address)'), local: i18nT('On this computer (command)') })
          .setValue(connector.transport)
          .onChange(async (v) => {
            connector.transport = v as ConnectorConfig['transport'];
            await this.plugin.saveSettings();
            this.display();
          }));
      if (connector.transport === 'remote') {
        new Setting(box)
          .setName(i18nT('Web address'))
          .setDesc(i18nT('The web address the connector’s maker gives you (sometimes called its MCP URL).'))
          .addText((t) => t.setPlaceholder('https://…/mcp').setValue(connector.url).onChange(async (v) => { connector.url = v.trim(); await save(); }));
        this.renderConnectorSignInApp(box, connector, save);
        this.renderNameValueList(box, {
          title: i18nT('Sign-in headers'),
          description: i18nT('If the maker gives you a key or token, add it here, for example Authorization with “Bearer abc123”. Leave this empty if the service signs you in through your browser; then use Check connectors and Sign in.'),
          namePlaceholder: 'Authorization',
          addLabel: '+ Header',
          pairs: connectorHeaders(connector),
          onChange: async (pairs) => { connector.headers = pairs; await save(); },
        });
      } else {
        new Setting(box)
          .setName(i18nT('Command'))
          .setDesc(i18nT('The line its maker tells you to run to start it. Copy it exactly from their instructions.'))
          .addText((t) => t.setPlaceholder(i18nT('npx -y @scope/mcp-server')).setValue(connector.command).onChange(async (v) => { connector.command = v; await save(); }));
        this.renderNameValueList(box, {
          title: i18nT('Settings it needs (optional)'),
          description: i18nT('Keys or options its maker says to set, such as API_KEY. Only this connector receives them.'),
          namePlaceholder: 'API_KEY',
          addLabel: '+ Setting',
          pairs: connector.env ?? [],
          onChange: async (pairs) => { connector.env = pairs; await save(); },
        });
      }
      const status = isGmailConnector(connector) && (!connector.oauth?.clientId.trim() || !connector.oauth?.clientSecret?.trim())
        ? i18nT('Add the Google sign-in app’s client ID and secret before checking Gmail.')
        : connector.signIn?.expired ? i18nT('Your sign-in expired. Use Check connectors above, then Sign in.')
        : connector.signIn?.accessToken ? i18nT('Signed in. Every chat engine uses this sign-in. Use Check connectors above to test it.')
        : connectorServerConfig(connector) ? i18nT('Ready for new conversations. Use Check connectors above to test it.') : i18nT('Not used until the name and address or command are filled in.');
      new Setting(box).setDesc(i18nT(status)).addButton((b) => b.setButtonText(i18nT('Remove')).onClick(async () => {
        this.plugin.settings.connectors = this.plugin.settings.connectors.filter((item) => item !== connector);
        await this.plugin.saveSettings();
        this.display();
      }));
    }

    const add = async (transport: ConnectorConfig['transport']) => {
      this.plugin.settings.connectors.push({ ...emptyConnector(), transport, ...(transport === 'remote' ? { headers: [] } : { env: [] }) });
      await this.plugin.saveSettings();
      this.display();
    };
    new Setting(containerEl)
      .setName(i18nT('Add connector'))
      .addButton((b) => b.setButtonText(i18nT('+ Online connector')).onClick(() => void add('remote')))
      .addButton((b) => b.setButtonText(i18nT('+ Connector on this computer')).onClick(() => void add('local')));
  }

  /**
   * The simple path for people who don't code: one Connect button per account, a browser
   * sign-in, done (services/accountConnect.ts). Advanced setup stays further down.
   */
  /** Google refused the sign-in app before any sign-in: say why, with one click to the app's page. */
  private showSignInAppProblem(label: string, problem: SignInAppProblem): void {
    const message = document.createDocumentFragment();
    message.createDiv({ text: i18nT("{0} didn’t connect. {1}", label, problem.message) });
    const row = message.createDiv({ cls: 'marginalia-notice-actions' });
    const notice = new Notice(message, 0);
    const open = row.createEl('button', { text: i18nT('Open my Google sign-in app'), cls: 'mod-cta' });
    open.onclick = (event) => { event.stopPropagation(); void shell.openExternal(googleClientPage(problem.clientId)); };
    if (problem.code === 'redirect_uri_mismatch') {
      const copy = row.createEl('button', { text: i18nT('Copy return address') });
      copy.onclick = (event) => { event.stopPropagation(); void navigator.clipboard.writeText(CONNECTOR_SIGN_IN_RETURN_ADDRESS).then(() => { copy.setText(i18nT('Copied')); }); };
    }
    const close = row.createEl('button', { text: i18nT('Close') });
    close.onclick = () => notice.hide();
  }

  private renderAccountConnections(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Connect your accounts')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Choose Connect, sign in in your browser, then come back here. Every conversation can then use that account. Your access level still controls what Marginalia may change.') });
    const storage = secretStorageStatus(this.plugin.secretCipher);
    containerEl.createEl('p', { cls: `setting-item-description${storage.protected ? '' : ' marginalia-pro-note'}`, text: i18nT(storage.text) });
    const settings = this.plugin.settings;
    const apps = builtInSignInApps();
    const open = (url: string) => shell.openExternal(url);
    const attempt = async (button: ButtonComponent, label: string, work: () => Promise<string>) => {
      if (activePolicy()?.connectors === 'none') { new Notice(i18nT('Your organization turned off connectors in Marginalia. Ask your IT team if you need one.'), 10000); return; }
      button.setDisabled(true).setButtonText(i18nT('Finish in your browser…'));
      try {
        const done = await work();
        await this.plugin.saveSettings();
        new Notice(i18nT(done), 8000);
        this.display();
      } catch (error) {
        if (error instanceof SignInAppProblem) this.showSignInAppProblem(label, error);
        else new Notice(i18nT("{0} didn’t connect. {1}", label, plainConnectorError((error as Error).message)), 15000);
        button.setDisabled(false).setButtonText(i18nT('Connect'));
      }
    };

    // Google: Gmail, Calendar and Drive with one sign-in.
    const googleApp = googleAppFor(settings.connectors, apps.google);
    const google = new Setting(containerEl).setName(i18nT('Google')).setDesc(googleConnected(settings.connectors) ? i18nT('Connected: Gmail, Google Calendar and Google Drive.') : i18nT('Gmail, Google Calendar and Google Drive.'));
    if (googleConnected(settings.connectors)) {
      google.addButton((b) => b.setButtonText(i18nT('Disconnect')).onClick(async () => { disconnectGoogle(settings.connectors); await this.plugin.saveSettings(); this.display(); }));
    } else if (googleApp) {
      google.addButton((b) => b.setButtonText(i18nT('Connect')).setCta().onClick(() => void attempt(b, i18nT('Google'), async () => {
        await connectGoogle(settings.connectors, googleApp, open, obsidianHttp);
        return i18nT('Google signed in. Choose Check connectors to verify Gmail, Calendar and Drive.');
      })));
    } else {
      google.setDesc(i18nT('Gmail, Google Calendar and Google Drive. This copy of Marginalia needs a one-time Google setup first.'));
      google.addButton((b) => b.setButtonText(i18nT('Set up Google')).onClick(async () => {
        if (!settings.connectors.some(isGmailConnector)) { settings.connectors.push(gmailConnector()); await this.plugin.saveSettings(); this.display(); }
        const box = this.containerEl.querySelector<HTMLElement>('.marginalia-gmail-connector');
        box?.scrollIntoView({ block: 'center' });
        const app = box?.querySelector<HTMLDetailsElement>('.marginalia-connector-app');
        if (app) app.open = true;
      }));
    }

    // Microsoft: one sign-in for Outlook, Calendar, OneDrive, OneNote and To Do; work accounts add SharePoint, Teams and Planner.
    const msApp = apps.microsoft ?? (settings.microsoftClientId?.trim() ? { clientId: settings.microsoftClientId.trim() } : undefined);
    const account = settings.microsoftAccount;
    const workReach = i18nT('Outlook mail (read, and save drafts you send yourself), Calendar (read, and add holds), OneDrive, SharePoint, Teams chats, OneNote, Planner and To Do');
    const personalReach = i18nT('Outlook mail (read, and save drafts you send yourself), Calendar (read, and add holds), OneDrive, OneNote and To Do');
    const microsoft = new Setting(containerEl).setName(i18nT('Microsoft')).setDesc(i18nT("Work or school (Microsoft 365): {0}. Personal (outlook.com): {1}. Nothing is ever sent for you.", workReach, personalReach));
    const connectAs = (button: ButtonComponent, kind: 'work' | 'personal', itApproved = false) => void attempt(button, i18nT('Microsoft'), async () => {
      if (!msApp) throw new Error(i18nT('No Microsoft sign-in app.'));
      settings.microsoftAccount = await connectMicrosoft(msApp, open, obsidianHttp, { kind, itApproved });
      return i18nT("Connected as {0}. New conversations can use {1}.", settings.microsoftAccount.address, kind === 'work' ? workReach : personalReach);
    });
    if (account?.signIn?.accessToken) {
      const legacy = !account.kind;
      microsoft.setDesc(legacy
        ? i18nT("Connected as {0}, read-only: Outlook, Calendar and OneDrive. Connect again to add drafts, calendar holds, SharePoint, Teams, OneNote and tasks.", account.address)
        : i18nT("Connected as {0}: {1}.{2}", account.address, account.kind === 'work' ? workReach : personalReach, account.itApproved ? i18nT(" Teams channels and meeting transcripts are on.") : ''));
      if (legacy && msApp) microsoft.addButton((b) => b.setButtonText(i18nT('Connect again')).setCta().onClick(() => connectAs(b, 'work')));
      microsoft.addButton((b) => b.setButtonText(i18nT('Disconnect')).onClick(async () => { delete settings.microsoftAccount; await this.plugin.saveSettings(); this.display(); }));
      if (account.kind === 'work' && msApp) {
        // Teams channel messages and meeting transcripts need an administrator's approval.
        const it = new Setting(containerEl).setName(i18nT('Teams channels and meeting transcripts'))
          .setDesc(account.itApproved ? i18nT('On. Marginalia can read channels and transcripts you can already see.') : i18nT('Off. Your IT team approves this once. Click Turn on: if they already did, it turns on; if not, Marginalia writes the email asking them.'));
        if (!account.itApproved) {
          it.addButton((b) => b.setButtonText(i18nT('Turn on')).onClick(async () => {
            b.setDisabled(true).setButtonText(i18nT('Finish in your browser…'));
            try {
              // Already approved: this just works. Not yet: Microsoft shows its own "request approval" page.
              settings.microsoftAccount = await connectMicrosoft(msApp, open, obsidianHttp, { kind: 'work', itApproved: true });
              await this.plugin.saveSettings();
              new Notice(i18nT('Teams channels and meeting transcripts are on for new conversations.'), 8000);
              this.display();
            } catch {
              // Microsoft refused: open an email to IT, already written. The person adds IT's address and sends it.
              const body = microsoftItRequest(msApp.clientId, account.tenantId);
              await shell.openExternal(`mailto:?subject=${encodeURIComponent(i18nT('Please approve Marginalia for Teams channels and meeting transcripts'))}&body=${encodeURIComponent(body)}`);
              new Notice(i18nT('Your organization has to approve this first. An email to your IT team is open in your mail app, ready to send.'), 12000);
              b.setDisabled(false).setButtonText(i18nT('Turn on'));
            }
          }));
        }
      }
    } else if (msApp) {
      if (account?.signIn?.expired) microsoft.setDesc(i18nT("Your sign-in for {0} expired. Connect again to keep using Microsoft.", account.address));
      microsoft.addButton((b) => b.setButtonText(i18nT('Work or school')).setCta().onClick(() => connectAs(b, 'work', account?.itApproved === true)));
      microsoft.addButton((b) => b.setButtonText(i18nT('Personal')).onClick(() => connectAs(b, 'personal')));
      microsoft.descEl.createDiv({ text: i18nT('If Microsoft says an admin must approve Marginalia, send your IT team the page it shows.') });
    } else {
      microsoft.setDesc(i18nT('Outlook, Calendar, OneDrive, SharePoint, Teams, OneNote and tasks. This copy of Marginalia doesn’t include its Microsoft sign-in yet; an advanced option is below.'));
    }
    if (!apps.microsoft) {
      const advanced = containerEl.createEl('details', { cls: 'marginalia-provider-box' });
      advanced.createEl('summary', { text: i18nT('Advanced: use your own Microsoft app') });
      advanced.createEl('p', { cls: 'setting-item-description', text: i18nT("In Microsoft Entra, register an app for \"Accounts in any organizational directory and personal Microsoft accounts\". Add {0} as a Mobile and desktop redirect URI in the app manifest: the portal form does not accept an http://127.0.0.1 address. Paste the Application (client) ID here; no client secret is needed.", CONNECTOR_SIGN_IN_RETURN_ADDRESS) });
      new Setting(advanced).addButton((b) => b.setButtonText(i18nT('Microsoft setup guide')).onClick(() => { void shell.openExternal('https://learn.microsoft.com/en-us/entra/identity-platform/reply-url#prefer-127001-over-localhost'); }));
      new Setting(advanced).setName(i18nT('Application (client) ID')).addText((t) => t.setPlaceholder('00000000-0000-0000-0000-000000000000').setValue(settings.microsoftClientId ?? '').onChange(async (v) => { settings.microsoftClientId = v.trim() || undefined; await this.plugin.saveSettings(); }))
        .addButton((b) => b.setButtonText(i18nT('Done')).onClick(() => this.display()));
    }

    // Other mail: the app-password form below.
    new Setting(containerEl).setName(i18nT('Other email')).setDesc(i18nT('iCloud, Yahoo, Fastmail, AOL, Proton Mail or your school’s or firm’s mail, with an app password.')).addButton((b) => b.setButtonText(i18nT('Add')).onClick(() => {
      const form = Array.from(this.containerEl.querySelectorAll<HTMLDetailsElement>('details.marginalia-provider-box')).find((d) => d.querySelector('summary')?.textContent === i18nT('Add a mailbox'));
      if (form) { form.open = true; form.scrollIntoView({ block: 'center' }); form.querySelector<HTMLInputElement>('input')?.focus(); }
    }));

    // Services whose own servers let Marginalia register itself: one sign-in, no third party.
    const direct = containerEl.createEl('details', { cls: 'marginalia-connection-group' });
    direct.open = true;
    direct.createEl('summary', { text: i18nT("Work apps ({0})", DIRECT_SERVICES.length) });
    for (const service of DIRECT_SERVICES) {
      const saved = findDirectConnector(settings.connectors, service);
      const row = new Setting(direct).setName(i18nT(service.name)).setDesc(saved?.signIn?.accessToken ? i18nT("Connected. {0}.", service.what) : saved?.signIn?.expired ? i18nT('Sign-in expired. Connect again.') : `${service.what}.`);
      if (saved?.signIn?.accessToken) {
        row.addButton((b) => b.setButtonText(i18nT('Disconnect')).onClick(async () => { delete saved.signIn; await this.plugin.saveSettings(); this.display(); }));
      } else {
        row.addButton((b) => b.setButtonText(i18nT('Connect')).onClick(() => void attempt(b, service.name, async () => {
          const connector = await connectDirect(settings.connectors, service, open, obsidianHttp);
          settings.disabledConnectorNames = settings.disabledConnectorNames.filter((n) => n !== connectorNameFrom(connector.name));
          return `${service.name} connected. New conversations can use it.`;
        })));
      }
    }
    const starters = containerEl.createEl('details', { cls: 'marginalia-connection-group' });
    starters.open = true;
    starters.createEl('summary', { text: i18nT('Research, legal and civic connectors ({0})', CONNECTOR_STARTERS.length) });
    starters.createEl('p', { cls: 'setting-item-description', text: i18nT('These presets add the maker’s MCP address or local command to Marginalia. They work with any chat engine you use here, including local models. Check connectors to test one and sign in when needed. Review each maker’s access and terms before connecting work data.') });
    for (const starter of CONNECTOR_STARTERS) {
      const saved = findStarterConnector(settings.connectors, starter);
      const row = new Setting(starters).setName(i18nT(starter.name)).setDesc(i18nT(`${starter.description} ${starter.setup}`));
      row.addButton((b) => b.setButtonText(i18nT('Setup guide')).onClick(() => { void shell.openExternal(starter.guide); }));
      if (starter.requiresAccount && saved && !saved.signIn?.accessToken) row.addButton((b) => b.setButtonText(i18nT('Sign in')).onClick(() => void attempt(b, starter.name, async () => {
        await signInConnector(saved, open, obsidianHttp);
        return `${starter.name} signed in. Choose Check connectors to verify its tools.`;
      })));
      row.addButton((b) => b.setButtonText(saved ? i18nT('Edit') : i18nT('Add')).onClick(async () => {
        if (activePolicy()?.connectors === 'none') { new Notice(i18nT('Your organization turned off connectors in Marginalia. Ask your IT team if you need one.'), 10000); return; }
        const connector = addStarterConnector(settings.connectors, starter);
        settings.disabledConnectorNames = settings.disabledConnectorNames.filter((name) => name !== connectorNameFrom(connector.name));
        await this.plugin.saveSettings();
        this.display();
        this.containerEl.querySelector<HTMLElement>(`.marginalia-provider-box[data-connector-name="${connector.name}"]`)?.scrollIntoView({ block: 'center' });
        new Notice(starter.keyName ? i18nT('Add your {0} value below, then choose Check connectors.', starter.keyName) : i18nT('Added. Choose Check connectors to test it and sign in if needed.'), 10000);
      }));
    }
  }

  /**
   * Built-in read-only email with an app password (agent/mailImap.ts). Mail goes straight from
   * the mail server to this computer. Test signs in from here before the tools ever use it.
   */
  private renderMailAccounts(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Email with an app password')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Read your mail with no third party in between: Gmail, iCloud, Yahoo, Fastmail, AOL, Zoho, GMX, Proton Mail (through Proton Mail Bridge) or your school’s or firm’s mail server. Make an app password in your mail account’s security settings and paste it here. Marginalia only reads: it never sends, moves, deletes or marks mail as read. Outlook and Microsoft 365 don’t allow app passwords; connect Outlook Mail in the list above instead.') });
    const listEl = containerEl.createDiv();
    const draw = () => {
      listEl.empty();
      const accounts = this.plugin.settings.mailAccounts ?? [];
      for (const account of accounts) {
        const preset = MAIL_PRESETS[account.provider ?? 'other'] ?? MAIL_PRESETS.other;
        const row = new Setting(listEl).setName(i18nT(account.address)).setDesc(`${preset.label} · ${account.host}:${account.port}`);
        row.addButton((b) => b.setButtonText(i18nT('Test')).onClick(async () => {
          b.setDisabled(true); row.setDesc(i18nT('Signing in…'));
          const result = await testMailAccount(account);
          row.setDesc(result.ok ? i18nT("Working: signed in and found {0} folders.", result.folders) : i18nT("Not working: {0}", result.error));
          b.setDisabled(false);
        }));
        row.addButton((b) => b.setButtonText(i18nT('Remove')).onClick(async () => {
          this.plugin.settings.mailAccounts = accounts.filter((a) => a !== account);
          await this.plugin.saveSettings();
          draw();
        }));
      }
      if (!accounts.length) listEl.createEl('p', { cls: 'setting-item-description', text: i18nT('No mailbox added yet.') });
    };
    draw();
    const form = containerEl.createEl('details', { cls: 'marginalia-provider-box' });
    form.createEl('summary', { text: i18nT('Add a mailbox') });
    const draft: MailAccount = { id: '', address: '', host: MAIL_PRESETS.gmail.host, port: 993, security: 'tls', username: '', password: '', provider: 'gmail' };
    let hostSetting: Setting | null = null;
    const guideRow = new Setting(form).setName(i18nT('Mail service')).addDropdown((d) => {
      for (const [id, preset] of Object.entries(MAIL_PRESETS)) d.addOption(id, preset.label);
      d.setValue('gmail').onChange((id) => {
        const preset = MAIL_PRESETS[id];
        Object.assign(draft, { provider: id, host: preset.host, port: preset.port, security: preset.security });
        hostSetting?.settingEl.toggleClass('marginalia-hidden', id !== 'other');
        drawGuide();
      });
    });
    const drawGuide = () => {
      guideRow.setDesc(draft.provider === 'proton' ? i18nT('Install and sign in to Proton Mail Bridge first; use the password Bridge shows.') : draft.provider === 'other' ? i18nT('Your mail server’s IMAP address, from your IT team or mail provider.') : i18nT('Turn on two-step sign-in in that account, then make an app password.'));
      guideRow.controlEl.querySelector('.marginalia-mail-guide')?.remove();
      const guide = MAIL_PRESETS[draft.provider ?? 'other']?.guide;
      if (guide) guideRow.addButton((b) => { b.setButtonText(i18nT('How to make an app password')).onClick(() => { void shell.openExternal(guide); }); b.buttonEl.addClass('marginalia-mail-guide'); });
    };
    drawGuide();
    new Setting(form).setName(i18nT('Email address')).addText((t) => t.setPlaceholder('you@example.com').onChange((v) => { draft.address = v.trim(); }));
    new Setting(form).setName(i18nT('App password')).setDesc(i18nT('Kept in Marginalia’s settings on this computer; agents cannot read it.')).addText((t) => { t.inputEl.type = 'password'; t.onChange((v) => { draft.password = v.replace(/\s+/g, ''); }); });
    hostSetting = new Setting(form).setName(i18nT('Mail server (IMAP)')).setDesc(i18nT('Address and port, e.g. imap.example.edu:993. Port 143 uses STARTTLS.')).addText((t) => t.setPlaceholder('imap.example.edu:993').onChange((v) => {
      const [host, port] = v.trim().split(':');
      draft.host = host ?? '';
      draft.port = Number(port) || 993;
      draft.security = draft.port === 143 || draft.port === 1143 ? 'starttls' : 'tls';
    }));
    hostSetting.settingEl.addClass('marginalia-hidden');
    const status = form.createEl('p', { cls: 'setting-item-description', attr: { 'aria-live': 'polite' } });
    new Setting(form).addButton((b) => b.setButtonText(i18nT('Test and add')).setCta().onClick(async () => {
      if (!draft.address || !draft.password || !draft.host) { status.setText(i18nT('Fill in the address, app password and mail server.')); return; }
      const accounts = this.plugin.settings.mailAccounts ?? [];
      const account: MailAccount = { ...draft, username: draft.address, id: uniqueMailId(draft.address, accounts) };
      b.setDisabled(true); status.setText(i18nT('Signing in…'));
      const result = await testMailAccount(account);
      b.setDisabled(false);
      if (!result.ok) { status.setText(i18nT("Couldn’t sign in: {0}", result.error)); return; }
      this.plugin.settings.mailAccounts = [...accounts, account];
      await this.plugin.saveSettings();
      status.setText(i18nT("Added. Found {0} folders. New conversations can read this mailbox.", result.folders));
      draw();
    }));
  }

  /**
   * Proxy, certificates and web search (agent/network.ts, agent/webTools.ts). Detection runs on
   * its own at startup; this shows what was found and lets the person override it.
   */
  private renderNetworkAndWebSearch(containerEl: HTMLElement, setStatus: (text: string, tone?: 'ok' | 'warn') => void): void {
    const settings = () => networkSettings(this.plugin.settings.network);
    const save = async (patch: Partial<NetworkSettings>) => {
      this.plugin.settings.network = { ...settings(), ...patch };
      await this.plugin.saveSettings();
    };
    const found = containerEl.createDiv({ cls: 'setting-item-description marginalia-network-found' });
    const describe = () => {
      found.empty();
      const d = this.plugin.networkDetection;
      const s = settings();
      if (!d) { found.setText(i18nT('Checking this computer’s proxy and certificates…')); return; }
      const proxy = s.proxyMode === 'manual' ? i18nT("Proxy: {0} (entered by you).", s.proxyUrl ? redactProxy(s.proxyUrl) : i18nT("none entered"))
        : s.proxyMode === 'off' ? i18nT('Proxy: off.')
        : d.proxy.url ? i18nT("Proxy: {0}, found in {1}.", redactProxy(d.proxy.url), d.proxy.source) : i18nT('Proxy: none found. Most home and office networks need none.');
      found.createEl('p', { text: i18nT(proxy) });
      if (d.proxy.pacUrl && s.proxyMode === 'system') found.createEl('p', { text: i18nT("Your computer uses an automatic proxy file ({0}). Marginalia can’t read those files. If web requests fail, ask IT for the proxy address and enter it below.", d.proxy.pacUrl) });
      const certs = d.certificates.certificates;
      if (!s.useSystemCertificates) found.createEl('p', { text: i18nT('Organization certificates: not read (turned off below).') });
      else if (certs.length) {
        const names = [...new Set(certs.map((c) => c.subject))].slice(0, 5).join(', ');
        found.createEl('p', { text: i18nT("Organization certificates: {0} found and trusted ({1}{2}).", certs.length, names, certs.length > 5 ? ', …' : '') });
      } else found.createEl('p', { text: i18nT('Organization certificates: none needed. This computer trusts only the usual public certificates.') });
      for (const problem of d.certificates.problems) found.createEl('p', { text: i18nT(problem) });
      setStatus(certs.length || d.proxy.url || s.proxyMode === 'manual' ? i18nT('Organization network') : i18nT('Ready'), 'ok');
    };
    describe();
    if (!this.plugin.networkDetection) void this.plugin.publishNetworkConfig().then(describe);

    new Setting(containerEl).setName(i18nT('Read this computer again')).setDesc(i18nT('Run this after IT installs a certificate or changes the proxy.'))
      .addButton((b) => b.setButtonText(i18nT('Detect again')).onClick(async () => {
        b.setDisabled(true); b.setButtonText(i18nT('Detecting…'));
        await this.plugin.publishNetworkConfig(true);
        b.setDisabled(false); b.setButtonText(i18nT('Detect again'));
        describe();
      }));

    new Setting(containerEl).setName(i18nT('Proxy'))
      .setDesc(i18nT('Most people leave this on “Use this computer’s proxy”.'))
      .addDropdown((d) => d.addOptions({ system: i18nT('Use this computer’s proxy'), manual: i18nT('Use this proxy'), off: i18nT('No proxy') }).setValue(settings().proxyMode).onChange(async (v) => {
        await save({ proxyMode: v === 'manual' || v === 'off' ? v : 'system' });
        this.display();
      }));
    if (settings().proxyMode === 'manual') {
      new Setting(containerEl).setName(i18nT('Proxy address')).setDesc(i18nT('Such as http://proxy.example.org:8080. If it needs a sign-in: http://name:password@proxy.example.org:8080.'))
        .addText((t) => { t.inputEl.type = 'password'; t.setPlaceholder('http://proxy:8080').setValue(settings().proxyUrl).onChange((v) => save({ proxyUrl: v.trim() })); });
    }
    if (settings().proxyMode !== 'off') {
      new Setting(containerEl).setName(i18nT('Skip the proxy for')).setDesc(i18nT('Addresses reached directly, separated by commas, such as .corp, intranet.example.org, 10.0.0.0/8. This computer is always skipped.'))
        .addText((t) => t.setPlaceholder('.corp, 10.0.0.0/8').setValue(settings().noProxy).onChange((v) => save({ noProxy: v.trim() })));
    }

    new Setting(containerEl).setName(i18nT('Trust this computer’s certificates'))
      .setDesc(i18nT('Many organizations check secure traffic with their own certificate. With this on, Marginalia finds that certificate on this computer and trusts it, for models, web search and every tool. If a site still fails, Marginalia reads the certificates again and retries.'))
      .addToggle((t) => t.setValue(settings().useSystemCertificates).onChange(async (v) => { await save({ useSystemCertificates: v }); await this.plugin.publishNetworkConfig(v); describe(); }));

    const fileSetting = new Setting(containerEl).setName(i18nT('Extra certificate file'))
      .setDesc(settings().extraCertificateFile ? i18nT(settings().extraCertificateFile) : i18nT('Optional. A .pem or .crt file from IT, if detection doesn’t find your organization’s certificate.'));
    const picker = containerEl.createEl('input', { type: 'file', attr: { accept: '.pem,.crt,.cer', style: 'display:none' } });
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const chosen = webUtils.getPathForFile(file);
      let count = 0;
      try { count = splitPems(readFileSync(chosen, 'utf8')).length; } catch { /* reported below */ }
      if (!count) { new Notice(i18nT('That file has no certificates Marginalia can read. Use a PEM file (text that starts with -----BEGIN CERTIFICATE-----).')); return; }
      await save({ extraCertificateFile: chosen });
      await this.plugin.publishNetworkConfig();
      new Notice(i18nTn(count, "Trusting {0} certificate from {2}.", "Trusting {0} certificates from {2}.", count, '', path.basename(chosen)));
      this.display();
    };
    fileSetting.addButton((b) => b.setButtonText(i18nT('Choose file')).onClick(() => picker.click()));
    if (settings().extraCertificateFile) fileSetting.addButton((b) => b.setButtonText(i18nT('Remove')).onClick(async () => { await save({ extraCertificateFile: '' }); this.display(); }));

    new Setting(containerEl).setName(i18nT('Allow your organization’s private network'))
      .setDesc(i18nT('Lets Marginalia use plain-HTTP model servers on internal addresses (10.x, 192.168.x, .corp, one-word names) and lets agents read internal web pages. Leave it off unless you use internal servers. Pages on this computer are never fetched by agents.'))
      .addToggle((t) => t.setValue(settings().allowPrivateNetworkHttp).onChange((v) => save({ allowPrivateNetworkHttp: v })));

    const testStatus = createDiv({ cls: 'setting-item-description' });
    let testAddress = '';
    new Setting(containerEl).setName(i18nT('Test an address')).setDesc(i18nT('Checks that Marginalia can reach a site or model server with these settings.'))
      .addText((t) => t.setPlaceholder('https://example.org').onChange((v) => { testAddress = v.trim(); }))
      .addButton((b) => b.setButtonText(i18nT('Test')).onClick(async () => {
        let url: URL;
        try { url = new URL(testAddress); } catch { testStatus.setText(i18nT('Enter a full address, starting with https://.')); return; }
        b.setDisabled(true); testStatus.setText(i18nT('Testing…'));
        await this.plugin.publishNetworkConfig();
        try {
          const problem = url.protocol === 'http:' ? modelUrlProblem(url) : undefined;
          if (problem) { testStatus.setText(i18nT(problem)); return; }
          const response = await networkFetch(url, { timeoutMs: 15_000, maxBytes: 64 * 1024 });
          testStatus.setText(i18nT("Reached {0}: it answered HTTP {1}.", url.host, response.status));
        } catch (error) {
          testStatus.setText(i18nT("Couldn’t reach {0}. {1}", url.host, explainNetworkError(error)));
        } finally { b.setDisabled(false); }
      }));
    containerEl.appendChild(testStatus);

    // Web search
    new Setting(containerEl).setName(i18nT('Web search')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Gives every chat a web_search tool, whatever model you use. Reading a page (web_fetch) needs no service. Claude Code and Codex chats can also use their own web search.') });
    const web = () => (this.plugin.settings.webSearch ??= { provider: 'duckduckgo' });
    const provider = web().provider;
    new Setting(containerEl).setName(i18nT('Search service'))
      .addDropdown((d) => d.addOptions({ off: i18nT('Off'), duckduckgo: WEB_SEARCH_PROVIDERS.duckduckgo.name, searxng: WEB_SEARCH_PROVIDERS.searxng.name, brave: WEB_SEARCH_PROVIDERS.brave.name, tavily: WEB_SEARCH_PROVIDERS.tavily.name }).setValue(provider).onChange(async (v) => {
        web().provider = (['duckduckgo', 'searxng', 'brave', 'tavily'].includes(v) ? v : 'off') as WebSearchProvider;
        await this.plugin.saveSettings();
        this.display();
      }));
    if (provider !== 'off') {
      const info = WEB_SEARCH_PROVIDERS[provider];
      containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT(info.help) });
      if (info.needsUrl) new Setting(containerEl).setName(i18nT('Server address')).setDesc(i18nT('Such as http://localhost:8888 or https://search.example.org.'))
        .addText((t) => t.setPlaceholder('https://search.example.org').setValue(web().url ?? '').onChange(async (v) => { web().url = v.trim(); await this.plugin.saveSettings(); }));
      if (info.needsKey) {
        const keyRow = new Setting(containerEl).setName(i18nT('Key')).setDesc(i18nT('Saved on this computer only. Agents never see it.'))
          .addText((t) => { t.inputEl.type = 'password'; t.setValue(web().apiKey ?? '').onChange(async (v) => { web().apiKey = v.trim(); await this.plugin.saveSettings(); }); });
        if (info.keyPage) keyRow.addButton((b) => b.setButtonText(i18nT('Get a key')).onClick(() => { void shell.openExternal(info.keyPage as string); }));
      }
      const searchStatus = createDiv({ cls: 'setting-item-description' });
      new Setting(containerEl).setName(i18nT('Try a search')).addButton((b) => b.setButtonText(i18nT('Search for “weather”')).onClick(async () => {
        const config = webSearchConfigFor(web());
        if (!config) { searchStatus.setText(info.needsUrl ? i18nT('Enter the server address first.') : i18nT('Enter the key first.')); return; }
        b.setDisabled(true); searchStatus.setText(i18nT('Searching…'));
        await this.plugin.publishNetworkConfig();
        try {
          const results = await searchWeb(config, 'weather', 3);
          searchStatus.setText(results.length ? i18nT("Works. First result: {0} ({1})", results[0].title, results[0].url) : i18nT('The service answered with no results. Check its settings.'));
        } catch (error) { searchStatus.setText(i18nT("Didn’t work: {0}", explainNetworkError(error))); }
        finally { b.setDisabled(false); }
      }));
      containerEl.appendChild(searchStatus);
    }
    this.renderSignedInSites(containerEl);
  }

  /**
   * Sites the person signs in to in Marginalia's own browser session, so
   * browser_read can use pages they have access to as evidence (services/signedInBrowser.ts).
   */
  private renderSignedInSites(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Signed-in sites')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Let chats read pages you can open with your own sign-in, such as a journal, news site, intranet or work app, and cite them as evidence. You sign in once in a Marginalia window; your everyday browser is not used. Chats can read only the sites listed here, and only page text reaches the AI, never your password or cookies. What a chat reads goes to your AI service, so add only sites your organization lets you use that way.') });
    const sites = () => (this.plugin.settings.signedInSites ??= []);
    const status = createDiv({ cls: 'setting-item-description' });
    for (const site of sites()) {
      new Setting(containerEl).setName(i18nT(new URL(site.origin).hostname)).setDesc(i18nT("{0} · added {1}", site.origin, site.added.slice(0, 10)))
        .addButton((b) => b.setButtonText(i18nT('Sign in again')).onClick(async () => {
          status.setText(i18nT("Sign in to {0} in the window that opened, then close it.", new URL(site.origin).hostname));
          try { await openSignInWindow(site.origin); status.setText(i18nT("Done. Chats can now read {0} with your sign-in.", new URL(site.origin).hostname)); }
          catch (error) { status.setText(i18nT((error as Error).message)); }
        }))
        .addButton((b) => b.setButtonText(i18nT('Remove')).setWarning().onClick(async () => {
          this.plugin.settings.signedInSites = sites().filter((s) => s.origin !== site.origin);
          await forgetSignedInSite(site.origin).catch(() => undefined);
          await this.plugin.saveSettings();
          new Notice(i18nT("Removed {0} and signed Marginalia out of it.", new URL(site.origin).hostname));
          this.display();
        }));
    }
    let typed = '';
    new Setting(containerEl).setName(i18nT('Add a site')).setDesc(i18nT('Enter the site’s address, then sign in in the window that opens. Close the window when you are signed in.'))
      .addText((t) => t.setPlaceholder('https://www.jstor.org').onChange((v) => { typed = v; }))
      .addButton((b) => b.setButtonText(i18nT('Add and sign in')).setCta().onClick(async () => {
        let origin: string;
        try { origin = normalizeSite(typed); } catch (error) { status.setText(i18nT((error as Error).message)); return; }
        if (!sites().some((s) => s.origin === origin)) {
          sites().push({ origin, added: new Date().toISOString() });
          await this.plugin.saveSettings();
        }
        status.setText(i18nT("Sign in to {0} in the window that opened, then close it.", new URL(origin).hostname));
        try { await openSignInWindow(origin); new Notice(i18nT("Chats can now read {0} with your sign-in.", new URL(origin).hostname)); }
        catch (error) { status.setText(i18nT((error as Error).message)); return; }
        this.display();
      }));
    if (sites().length) {
      new Setting(containerEl).setName(i18nT('Sign out of every site')).setDesc(i18nT('Clears Marginalia’s browser session. The list stays; sign in again to use a site.'))
        .addButton((b) => b.setButtonText(i18nT('Sign out of all')).onClick(async () => {
          try { await forgetSignedInSite(); new Notice(i18nT('Marginalia is signed out of every site.')); } catch (error) { status.setText(i18nT((error as Error).message)); }
        }));
    }
    containerEl.appendChild(status);
  }

  /** Optional free keys that lift rate limits or open extra sources (agent/scholarlySearch.ts). */
  private renderResearchKeys(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Research sources')).setHeading().setClass('marginalia-settings-subheading');
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Built in, no sign-in: research papers from OpenAlex, Crossref, PubMed and arXiv (and saving open-access PDFs), Federal Register documents, and saved copies of web pages from the Wayback Machine. Free keys below raise limits or add sources; all are optional.') });
    const keys = () => (this.plugin.settings.researchKeys ??= {});
    const field = (name: string, desc: string, key: keyof ResearchKeys, link: string) => new Setting(containerEl).setName(i18nT(name)).setDesc(i18nT(desc))
      .addText((t) => { t.inputEl.type = 'password'; t.setPlaceholder(i18nT('Optional')).setValue(keys()[key] ?? '').onChange(async (v) => { keys()[key] = v.trim() || undefined; await this.plugin.saveSettings(); }); })
      .addButton((b) => b.setButtonText(i18nT('Get a key')).onClick(() => { void shell.openExternal(link); }));
    field(i18nT('OpenAlex key'), i18nT('Without one, OpenAlex shares a small daily allowance with everyone on your network.'), 'openalex', 'https://openalex.org/settings/api');
    field(i18nT('Semantic Scholar key'), i18nT('Adds Semantic Scholar, which limits requests without a key.'), 'semanticScholar', 'https://www.semanticscholar.org/product/api#api-key-form');
    field(i18nT('CourtListener token'), i18nT('Adds US court opinions (Free Law Project).'), 'courtListener', 'https://www.courtlistener.com/help/api/rest/');
  }

  /**
   * For services whose browser sign-in needs an app registered with them in
   * advance (they don't allow apps to register themselves). The return
   * address is OpenCode's fixed local one, which must be registered in that app.
   */
  private renderConnectorSignInApp(containerEl: HTMLElement, connector: ConnectorConfig, save: () => Promise<void>): void {
    const details = containerEl.createEl('details', { cls: 'marginalia-connector-app' });
    const gmail = isGmailConnector(connector);
    details.open = gmail || Boolean(connector.oauth?.clientId);
    details.createEl('summary', { text: gmail ? i18nT('Google sign-in app') : i18nT('Sign-in app (only if the service asks for one)') });
    details.createEl('p', { cls: 'setting-item-description', text: gmail
      ? i18nT('Set up a personal Google Cloud sign-in app: choose Desktop app and keep “Use this client for an AI-powered agent” selected (Gmail refuses tokens without it). A Desktop app needs no return address. Paste its client ID and secret here, then connect. (A Web application app also works if you add the return address below under Authorized redirect URIs.)')
      : i18nT('Most services sign you in with no setup. If Check connectors says the service needs a registered app, create one in the service’s developer settings, register the return address below, and copy its client ID here. Not needed when you use Sign-in headers.') });
    if (gmail) new Setting(details).addButton((b) => b.setButtonText(i18nT('Google setup guide')).onClick(() => { void shell.openExternal('https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server'); }));
    const returnRow = new Setting(details).setName(gmail ? i18nT('Return address (Web application apps only)') : i18nT('Return address')).setDesc(i18nT(CONNECTOR_SIGN_IN_RETURN_ADDRESS));
    returnRow.descEl.addClass('marginalia-code-desc');
    returnRow.addButton((b) => b.setButtonText(i18nT('Copy')).onClick(async () => {
      try { await navigator.clipboard.writeText(CONNECTOR_SIGN_IN_RETURN_ADDRESS); b.setButtonText(i18nT('Copied')); }
      catch { window.getSelection()?.selectAllChildren(returnRow.descEl); b.setButtonText(i18nT('Selected')); }
    }));
    const update = async (patch: Partial<NonNullable<ConnectorConfig['oauth']>>) => {
      const next = { clientId: '', ...connector.oauth, ...patch };
      connector.oauth = next.clientId || next.clientSecret || next.scope ? next : undefined;
      await save();
    };
    new Setting(details).setName(i18nT('Client ID')).addText((t) => t.setPlaceholder(i18nT('From the app you registered')).setValue(connector.oauth?.clientId ?? '').onChange((v) => update({ clientId: v.trim() })));
    new Setting(details).setName(gmail ? i18nT('Client secret') : i18nT('Client secret (optional)')).setDesc(gmail ? i18nT('From the same Google sign-in app as the client ID.') : i18nT('Only if the service gives you one and requires it.')).addText((t) => {
      t.inputEl.type = 'password';
      t.setPlaceholder(i18nT('Value')).setValue(connector.oauth?.clientSecret ?? '').onChange((v) => update({ clientSecret: v.trim() || undefined }));
    });
    new Setting(details).setName(gmail ? i18nT('Gmail access') : i18nT('Permissions to ask for (optional)')).setDesc(gmail ? i18nT('Starts with read-only access so Marginalia can search and read mail without changing it.') : i18nT('The scope text from the service’s instructions, such as “read:user repo”. Leave empty for its default.')).addText((t) => t.setPlaceholder('scope').setValue(connector.oauth?.scope ?? '').onChange((v) => update({ scope: v.trim() || undefined })));
  }

  /** Name/value rows (headers or settings); values are hidden like passwords because they are usually keys. */
  private renderNameValueList(containerEl: HTMLElement, options: {
    title: string; description: string; namePlaceholder: string; addLabel: string;
    pairs: NameValue[]; onChange: (pairs: NameValue[]) => Promise<void>;
  }): void {
    const pairs = options.pairs.map((pair) => ({ ...pair }));
    const wrap = containerEl.createDiv();
    const draw = () => {
      wrap.empty();
      const head = new Setting(wrap).setName(i18nT(options.title)).setDesc(i18nT(options.description));
      head.addButton((b) => b.setButtonText(i18nT(options.addLabel)).onClick(() => { pairs.push({ name: '', value: '' }); draw(); }));
      pairs.forEach((pair, index) => {
        new Setting(wrap)
          .setClass('marginalia-name-value-row')
          .addText((t) => t.setPlaceholder(i18nT(options.namePlaceholder)).setValue(pair.name).onChange(async (v) => { pair.name = v.trim(); await options.onChange(pairs); }))
          .addText((t) => {
            t.inputEl.type = 'password';
            t.setPlaceholder(i18nT('Value')).setValue(pair.value).onChange(async (v) => { pair.value = v; await options.onChange(pairs); });
          })
          .addExtraButton((b) => b.setIcon('x').setTooltip(i18nT('Remove')).onClick(async () => { pairs.splice(index, 1); await options.onChange(pairs); draw(); }));
      });
    };
    draw();
  }

  /**
   * Aspirational — no real MCP connector wired yet (see
   * agent/externalSearchMcp.ts). Shown disabled rather than omitted, so the
   * capability is discoverable now instead of a surprise once it exists;
   * same "not found" status-span styling renderVaultCapabilities already
   * uses, so this doesn't introduce a second visual language for the same
   * idea.
   */
  private renderEvidenceSources(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(i18nT('Evidence sources')).setHeading();
    containerEl.createEl('p', {
      text: i18nT('Where reviews such as Challenge assumptions can search for evidence beyond the files in the conversation.'),
      cls: 'setting-item-description',
    });

    const setting = new Setting(containerEl)
      .setName(i18nT(externalSearchConnector.label))
      .setDesc(i18nT('Not available yet. Until then, reviews check only the material in the conversation and say so.'));
    setting.controlEl.createSpan({ cls: 'marginalia-capability-status is-missing', text: i18nT('not configured') });
    setting.addToggle((t) => {
      t.setValue(false);
      t.setDisabled(true);
    });
  }

  /**
   * Detection only — no in-app installer. Obsidian/Electron does not
   * inherit the user's interactive shell PATH, so "not found" here does not
   * necessarily mean OpenCode truly isn't installed; the path-override
   * field covers that case.
   */
  private renderAgentRuntime(containerEl: HTMLElement, onStatus: (ready: boolean) => void): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const t = (english: CoreText) => coreText(locale, english);
    const r = (key: RuntimeStatusKey, value = '') => runtimeStatusCopy(locale, key, value);
    const selected = this.plugin.settings.agentRuntime.selectedRuntime || 'opencode';
    new Setting(containerEl)
      .setName(t('Chat runtime'))
      .setDesc(t('Changing runtimes starts a new chat. Earlier conversations stay in History.'))
      .addDropdown(d => d.addOptions({ builtin: i18nT('Marginalia — built in, nothing to install'), opencode: i18nT('OpenCode — API providers'), claude: i18nT('Claude Code — CLI sign-in'), codex: i18nT('Codex — CLI sign-in'), gemini: i18nT('Gemini CLI — Google sign-in') }).setValue(selected).onChange(async value => {
        try { await this.plugin.changeChatRuntime(value as 'opencode' | 'claude' | 'codex' | 'gemini' | 'builtin'); this.display(); }
        catch (error) { d.setValue(this.plugin.settings.agentRuntime.selectedRuntime || 'opencode'); new Notice(i18nT((error as Error).message)); }
      }));
    if (selected === 'builtin') {
      // Nothing to detect or install: chat is ready once an AI service is connected below.
      containerEl.createDiv({ cls: 'setting-item-description', text: journeyCopy(locale, 'builtinNothing') });
      renderEnginePanel(containerEl, {
        locale, statuses: () => this.plugin.engineStatuses(), openUrl: (url) => { void shell.openExternal(url); }, openApp: (appPath) => { void shell.openPath(appPath); },
        use: async (kind) => { try { await this.plugin.changeChatRuntime(kind); this.display(); } catch (error) { new Notice(i18nT((error as Error).message)); } },
      });
      onStatus(true);
      return;
    }
    if (selected === 'gemini') { this.renderGeminiRuntime(containerEl, onStatus); return; }
    if (selected !== 'opencode') {
      this.renderSubscriptionRuntime(containerEl, selected, onStatus);
      return;
    }
    const statusEl = containerEl.createDiv({ cls: 'setting-item-description' });
    statusEl.setText(i18nT(r('checking')));
    const searchedEl = containerEl.createEl('details', { cls: 'setting-item-description' });
    searchedEl.classList.add('marginalia-hidden');
    searchedEl.createEl('summary', { text: i18nT(r('searched')) });
    const searchedList = searchedEl.createEl('ul');

    const refreshStatus = async () => {
      const status = await detectOpenCode(this.plugin.settings.agentRuntime.opencodePathOverride, { fresh: true });
      onStatus(status.installed && !!status.executablePath);
      if (status.installed && status.executablePath) {
        statusEl.setText(i18nT(r('installed', `${status.executablePath}${status.version ? ` (${status.version})` : ''}`)));
        searchedEl.classList.add('marginalia-hidden');
      } else if (status.executablePath && status.error) {
        statusEl.setText(i18nT(r('foundFailed', `${status.executablePath}: ${status.error}`)));
        searchedEl.classList.add('marginalia-hidden');
      } else {
        statusEl.setText(t('OpenCode was not found. Download it from the official site, install it, then check again. If it is already installed, enter its location below.'));
        // Every directory actually probed, platform-specific — so "not
        // found" is checkable rather than a dead end (e.g. it turns out to
        // be installed to a company-mandated custom path this list doesn't
        // cover, which the path-override field below then fixes).
        searchedList.empty();
        for (const dir of searchedDirectoriesForDiagnostics()) searchedList.createEl('li', { text: i18nT(dir) });
        searchedEl.classList.remove('marginalia-hidden');
      }
    };
    void refreshStatus();
    const openCodeAction = isPersonalEdition() ? journeyCopy(locale, 'installEngine', 'OpenCode') : i18nT('Download OpenCode');
    new Setting(containerEl).setName(i18nT(openCodeAction))
      .addButton((button) => button.setButtonText(i18nT(openCodeAction)).onClick(async () => {
        if (!isPersonalEdition()) { await shell.openExternal(engineDownloadUrl('opencode')); return; }
        button.setDisabled(true);
        try {
          const found = await detectOpenCode(this.plugin.settings.agentRuntime.opencodePathOverride, { fresh: true });
          if (!found.installed) await installRuntime('opencode', (line) => statusEl.setText(i18nT(line)));
          await refreshStatus();
          this.plugin.scheduleConnectionCheck('manual');
        } catch (error) {
          new Notice(i18nT("OpenCode installation did not finish: {0}", (error as Error).message));
        } finally { button.setDisabled(false); }
      }));

    // Proves OpenCode and the provider talk, before anyone types. Reruns by itself when either changes.
    const connection = new Setting(containerEl).setName(i18nT(r('connection')));
    const connectionSteps = containerEl.createEl('ul', { cls: 'setting-item-description marginalia-connection-steps' });
    const renderConnection = () => {
      const state = this.plugin.connectionState();
      const result = this.plugin.connectionCheck;
      const when = result ? new Date(result.at).toLocaleString(locale) : '';
      connection.setDesc(this.plugin.connectionCheckRunning ? i18nT(r('checkingConnection')) : state.state === 'ready' ? i18nT(r('ready', when)) : `${state.message}${when ? ` (${when})` : ''}`);
      connectionSteps.empty();
      if (!result || this.plugin.connectionCheckRunning) return;
      for (const step of result.steps) connectionSteps.createEl('li', { text: `${step.ok ? '✓' : '✗'} ${step.label}${step.ms != null ? ` (${(step.ms / 1000).toFixed(1)} s)` : ''}: ${step.detail}` });
    };
    connection.addButton((b) => b.setButtonText(t('Check again')).onClick(() => { void refreshStatus(); this.plugin.scheduleConnectionCheck('manual'); }));
    const unsubscribe = this.plugin.onConnectionChange(() => { if (!connectionSteps.isConnected) { unsubscribe(); return; } renderConnection(); });
    renderConnection();

    const runtime = this.plugin.settings.agentRuntime;
    const chosen = runtime.openCodeExecutionModeChosen || runtime.openCodeExecutionMode === 'persistentServer';
    new Setting(containerEl)
      .setName(i18nT('Response startup'))
      .setDesc(i18nT('Automatic keeps OpenCode running for each conversation, so replies start sooner, and switches to starting it per message if the connection check finds that does not work here. Applies to new conversations.'))
      .addDropdown((d) =>
        d
          .addOption('auto', this.selectorText('Automatic (recommended)'))
          .addOption('persistentServer', this.selectorText('Faster — keep it running'))
          .addOption('perTurn', this.selectorText('Standard — start for each message'))
          .setValue(chosen ? runtime.openCodeExecutionMode ?? 'perTurn' : 'auto')
          .onChange(async (value) => {
            if (value === 'auto') {
              runtime.openCodeExecutionModeChosen = false;
              runtime.openCodeExecutionMode = 'perTurn';
            } else {
              runtime.openCodeExecutionModeChosen = true;
              runtime.openCodeExecutionMode = value as 'perTurn' | 'persistentServer';
            }
            await this.plugin.saveSettings();
            new Notice(i18nT('Response startup applies to the next conversation.'));
          }),
      );

    // The window for the primary model: lets OpenCode condense a long conversation before it overflows.
    const primary = this.plugin.settings.providers.find((p) => p.id === this.plugin.settings.primaryProviderId);
    const primaryModel = this.plugin.settings.primaryModel;
    if (primary && primaryModel) {
      const set = primary.contextWindows?.[primaryModel];
      const detected = contextWindowFor({}, primaryModel);
      new Setting(containerEl)
        .setName(i18nT('Context window'))
        .setDesc(i18nT("How many tokens {0} can take at once. Long conversations are condensed before they reach it, so a chat can keep going. {1} Leave blank to use what the provider or OpenCode reports.", primaryModel, set ? i18nT("Set here or reported by the provider.") : detected ? i18nT("Found in OpenCode's model list: {0}.", detected.toLocaleString()) : i18nT("Not known yet: conversations are condensed only after the provider reports one is too long.")))
        .addText((text) => text
          .setPlaceholder(detected ? i18nT(String(detected)) : 'e.g. 128000')
          .setValue(set ? String(set) : '')
          .onChange(async (value) => {
            const n = Number(value.replace(/[,\s_]/g, ''));
            const windows = { ...(primary.contextWindows ?? {}) };
            if (value.trim() && Number.isFinite(n) && n >= 1024) windows[primaryModel] = Math.floor(n);
            else if (!value.trim()) delete windows[primaryModel];
            else return;
            primary.contextWindows = windows;
            await this.plugin.saveSettings();
          }));
    }

    let pathInput: { setValue(v: string): unknown } | null = null;
    new Setting(containerEl)
      .setName(i18nT('OpenCode location'))
      .setDesc(i18nT('Leave blank unless OpenCode wasn’t found. Paste the full path to the program, or click Use detected path. Spaces and quotes are fine.'))
      .addText((t) => {
        pathInput = t;
        t.setPlaceholder(i18nT(openCodePathPlaceholder()))
          .setValue(this.plugin.settings.agentRuntime.opencodePathOverride)
          .onChange(async (v) => {
            this.plugin.settings.agentRuntime.opencodePathOverride = v.trim();
            await this.plugin.saveSettings();
          });
      })
      .addButton((b) =>
        b
          .setButtonText(i18nT('Use detected path'))
          .setTooltip(i18nT('Fill this field with the exact path Marginalia already found — correctly formatted for your OS, no typing required.'))
          .onClick(async () => {
            const status = await detectOpenCode(undefined, { fresh: true }); // no override — this is "what did auto-detect actually find"
            if (!status.installed || !status.executablePath) {
              new Notice(i18nT('Nothing auto-detected yet — install OpenCode first, or type a path in manually.'));
              return;
            }
            this.plugin.settings.agentRuntime.opencodePathOverride = status.executablePath;
            await this.plugin.saveSettings();
            pathInput?.setValue(status.executablePath);
            await refreshStatus();
          }),
      )
      .addButton((b) =>
        b.setButtonText(i18nT('Check again')).onClick(async () => {
          b.setButtonText(i18nT('Testing…'));
          b.setDisabled(true);
          const status = await detectOpenCode(this.plugin.settings.agentRuntime.opencodePathOverride, { fresh: true });
          await refreshStatus();
          new Notice(
            status.installed
              ? i18nT("opencode found: {0} ({1})", status.executablePath, status.version ?? 'version unknown')
              : i18nT("opencode not found or failed to run{0}.", status.error ? `: ${status.error}` : ''),
            8000,
          );
          b.setButtonText(i18nT('Check again'));
          b.setDisabled(false);
        }),
      );
  }

  private renderSubscriptionRuntime(containerEl: HTMLElement, kind: 'claude' | 'codex', onStatus: (ready: boolean) => void): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const downloadLabel = isPersonalEdition()
      ? journeyCopy(locale, 'installEngine', kind === 'claude' ? i18nT('Claude Code') : i18nT('Codex'))
      : i18nT('Download {0}', kind === 'claude' ? 'Claude Code' : 'Codex');
    const officialUrl = engineDownloadUrl(kind);
    const runtime = this.plugin.settings.agentRuntime;
    const pathKey = kind === 'claude' ? 'claudePathOverride' : 'codexPathOverride';
    const modelKey = kind === 'claude' ? 'claudeModel' : 'codexModel';
    const effortKey = kind === 'claude' ? 'claudeEffort' : 'codexEffort';
    const keyKey = kind === 'claude' ? 'claudeApiKey' : 'codexApiKey';
    containerEl.createEl('p', { cls: 'setting-item-description', text: kind === 'claude'
      ? i18nT('Sign in opens Claude Code’s own login. It opens a browser and may ask you to finish in the terminal. Or add an API key below. Marginalia uses your access level and approval cards for files, tools and connectors.')
      : i18nT('Use Sign in below to connect your ChatGPT account in a browser. Or add an API key below. Marginalia uses your access level and approval cards for files, tools and connectors.') });
    const status = containerEl.createDiv({ cls: 'setting-item-description', text: i18nT('Checking the program…') });
    new Setting(containerEl).setName(i18nT(downloadLabel))
      .addButton((button) => button.setButtonText(i18nT(downloadLabel)).onClick(async () => {
        if (!isPersonalEdition()) { await shell.openExternal(officialUrl); return; }
        button.setDisabled(true);
        try {
          let found = await detectSubscriptionRuntime(kind, runtime[pathKey] || '');
          if (!found.installed) {
            await installRuntime(kind, (line) => status.setText(i18nT(line)));
            found = await detectSubscriptionRuntime(kind, runtime[pathKey] || '');
          }
          if (!found.installed || !found.executablePath) throw new Error(`${downloadLabel} was not found after installation.`);
          if (!await subscriptionSignedIn(kind, found.executablePath)) {
            await browserSignIn(kind, found.executablePath, { status, openUrl: (url) => shell.openExternal(url) });
          }
          await check();
          await loadModels();
        } catch (error) {
          new Notice(i18nT("{0} did not finish: {1}", downloadLabel, (error as Error).message));
          void shell.openExternal(officialUrl);
        } finally { button.setDisabled(false); }
      }));
    let foundPath = '';
    let signInRow!: HTMLElement;
    let checkNumber = 0;
    const check = async () => {
      const n = ++checkNumber;
      const found = await detectSubscriptionRuntime(kind, runtime[pathKey] || '');
      if (n !== checkNumber) return;
      foundPath = found.installed ? found.executablePath || '' : '';
      onStatus(found.installed);
      const signedIn = foundPath ? await subscriptionSignedIn(kind, foundPath) : false;
      if (n !== checkNumber) return;
      signInRow.toggle(Boolean(foundPath && !signedIn));
      status.setText(foundPath ? signedIn ? i18nT("{0} signed in. Ready to use.", kind === 'claude' ? 'Claude' : 'ChatGPT') : i18nT("{0} installed. Select Sign in.", kind === 'claude' ? 'Claude Code' : 'Codex') : found.error || i18nT('Program not found.'));
    };
    const signInSetting = new Setting(containerEl).setName(i18nT('Sign in')).setDesc(i18nT("Connect your {0} account using {1}.", kind === 'claude' ? 'Claude' : 'ChatGPT', kind === 'claude' ? 'Claude Code' : 'Codex')).addButton(b => {
      b.setButtonText(i18nT('Sign in'));
      b.onClick(() => {
        if (!foundPath) return;
        void browserSignIn(kind, foundPath, { status, button: b, openUrl: (url) => shell.openExternal(url) }).then(() => check());
      });
    });
    signInRow = signInSetting.settingEl;
    signInRow.hide();
    new Setting(containerEl).setName(i18nT('Program location')).setDesc(i18nT('Leave blank to detect it. Claude Code can also be detected inside the VS Code extension.')).addText(t => t.setValue(runtime[pathKey] || '').onChange(async value => { runtime[pathKey] = value.trim(); await this.plugin.saveSettings(); await check(); await loadModels(); }));
    new Setting(containerEl).setName(i18nT('API key (optional)'))
      .setDesc(kind === 'claude'
        ? i18nT('Leave blank to use Claude Code’s own sign-in. To use an Anthropic API key instead (a secret code from your Anthropic Console account), paste it here. Usage is billed to that key. Applies to new chats.')
        : i18nT('Leave blank to use Codex’s own sign-in. To use an OpenAI API key instead (a secret code from your OpenAI account), paste it here. Usage is billed to that key, and your own Codex sign-in on this computer is not changed. Applies to new chats.'))
      .addText(t => {
        t.inputEl.type = 'password';
        t.inputEl.autocomplete = 'off';
        t.setPlaceholder(kind === 'claude' ? i18nT('sk-ant-…') : i18nT('sk-…')).setValue(runtime[keyKey] || '').onChange(async value => {
          runtime[keyKey] = value.trim();
          if (kind === 'codex' && !runtime[keyKey]) { try { clearCodexApiSignIn(this.pluginDirPath()); } catch { /* nothing saved yet */ } }
          await this.plugin.saveSettings();
        });
      });
    let modelSelect!: HTMLSelectElement;
    let customModelInput!: HTMLInputElement;
    let refreshButton!: HTMLButtonElement;
    let loadNumber = 0;
    const modelSetting = new Setting(containerEl).setName(i18nT('Model')).setDesc(i18nT('Choose a subscription model. Applies to new chats; use the chat model menu to change an existing conversation.'));
    modelSetting.addDropdown(d => {
      modelSelect = d.selectEl;
      d.addOption('', this.selectorText('CLI default model'));
      if (runtime[modelKey]) d.addOption(runtime[modelKey], runtime[modelKey]);
      d.setValue(runtime[modelKey] || '').onChange(async value => { runtime[modelKey] = value; if (customModelInput) customModelInput.value = value; await this.plugin.saveSettings(); });
    });
    const modelStatus = containerEl.createDiv({cls:'setting-item-description', text:i18nT('Loading subscription models…')});
    const loadModels = async () => {
      const n = ++loadNumber;
      refreshButton.disabled = true;
      modelStatus.setText(i18nT('Loading subscription models…'));
      try {
        const models = await listSubscriptionModels(kind, runtime[pathKey] || '', { apiKey: runtime[keyKey], pluginDir: this.pluginDirPath() });
        if (n !== loadNumber || !modelSelect.isConnected) return;
        const selected = runtime[modelKey] || '';
        modelSelect.replaceChildren();
        modelSelect.createEl('option', {text:this.selectorText('CLI default model'), value:''});
        for (const model of models) modelSelect.createEl('option', {text:i18nT(model.label), value:model.id});
        if (selected && !models.some(m => m.id === selected)) modelSelect.createEl('option', {text:i18nT(selected), value:selected});
        modelSelect.value = selected;
        modelStatus.setText(kind === 'codex' ? i18nT('Models loaded from your ChatGPT-signed-in Codex CLI.') : i18nT('Claude model aliases. Access depends on your plan.'));
      } catch (error) {
        if (n === loadNumber) modelStatus.setText(i18nT("Could not load models: {0} Use Refresh models to try again.", (error as Error).message));
      } finally { if (n === loadNumber) refreshButton.disabled = false; }
    };
    modelSetting.addButton(b => { refreshButton = b.buttonEl; b.setButtonText(i18nT('Refresh models')).onClick(() => void loadModels()); });
    new Setting(containerEl).setName(i18nT('Custom model')).setDesc(i18nT('Optional. Enter an exact model name if it is missing from the menu. Leave blank for the CLI default.')).addText(t => { customModelInput = t.inputEl; t.setValue(runtime[modelKey] || '').onChange(async value => {
      runtime[modelKey] = value.trim();
      if (runtime[modelKey] && !Array.from(modelSelect.options).some(o => o.value === runtime[modelKey])) modelSelect.createEl('option', {text:i18nT(runtime[modelKey]), value:runtime[modelKey]});
      modelSelect.value = runtime[modelKey];
      await this.plugin.saveSettings();
    }); });
    void loadModels();
    new Setting(containerEl).setName(i18nT('Reasoning effort')).setDesc(i18nT('Applies to the next message. Availability depends on the model.')).addDropdown(d => {
      d.addOption('', this.selectorText('CLI default'));
      for (const value of kind === 'claude' ? ['low', 'medium', 'high', 'max'] : ['minimal', 'low', 'medium', 'high', 'xhigh']) d.addOption(value, value);
      d.setValue(runtime[effortKey] || '').onChange(async value => { runtime[effortKey] = value; await this.plugin.saveSettings(); });
    });
    new Setting(containerEl).setName(i18nT('Check program')).addButton(b => b.setButtonText(i18nT('Check again')).onClick(() => void check()));
    new Setting(containerEl).setName(i18nT('Test chat and tools')).setDesc(i18nT('Uses a short subscription request to check the model and Marginalia’s analysis server.')).addButton(b => b.setButtonText(i18nT('Test connection')).onClick(() => this.plugin.scheduleConnectionCheck('manual')));
    void check();
  }

  private renderGeminiRuntime(containerEl: HTMLElement, onStatus: (ready: boolean) => void): void {
    const runtime = this.plugin.settings.agentRuntime;
    const status = containerEl.createDiv({ cls: 'setting-item-description', text: i18nT('Checking Gemini CLI…') });
    containerEl.createEl('p', { cls: 'setting-item-description', text: i18nT('Gemini CLI uses its own Google sign-in. Chat messages go to Google’s Gemini service. File and connector actions use Marginalia’s approval cards and access settings.') });
    new Setting(containerEl).setName(i18nT('Download Gemini CLI')).addButton(button => button.setButtonText(i18nT('Open official download')).onClick(() => void shell.openExternal('https://geminicli.com/docs/get-started/installation/')));
    let executable = '';
    const check = async () => {
      const found = await detectSubscriptionRuntime('gemini', runtime.geminiPathOverride || '');
      executable = found.installed ? found.executablePath || '' : '';
      onStatus(Boolean(executable));
      status.setText(executable ? i18nT('Gemini CLI found at {0}. Sign in with Google, then test the connection.', executable) : found.error || i18nT('Gemini CLI was not found. Install it, or enter its program location below.'));
    };
    new Setting(containerEl).setName(i18nT('Sign in with Google')).setDesc(i18nT('Opens Gemini CLI in a terminal. Complete sign-in there; Marginalia never asks for your password.')).addButton(button => button.setButtonText(i18nT('Sign in')).onClick(async () => {
      if (!executable) await check();
      if (!executable) return;
      if (!openSignInTerminal(executable, [])) new Notice(i18nT('Open a terminal and run gemini to sign in with Google.'));
    }));
    new Setting(containerEl).setName(i18nT('Program location')).setDesc(i18nT('Leave blank to detect gemini on your PATH.')).addText(input => input.setValue(runtime.geminiPathOverride || '').onChange(async value => {
      runtime.geminiPathOverride = value.trim(); await this.plugin.saveSettings(); await check();
    }));
    new Setting(containerEl).setName(i18nT('Model')).setDesc(i18nT('Leave blank for Gemini CLI’s default. You can also change the model in the chat menu.')).addText(input => input.setValue(runtime.geminiModel || '').onChange(async value => {
      runtime.geminiModel = value.trim(); await this.plugin.saveSettings();
    }));
    new Setting(containerEl).setName(i18nT('Check program')).addButton(button => button.setButtonText(i18nT('Check again')).onClick(() => void check()));
    new Setting(containerEl).setName(i18nT('Test chat and tools')).setDesc(i18nT('Sends a short request through Gemini CLI and checks Marginalia’s analysis tools.')).addButton(button => button.setButtonText(i18nT('Test connection')).onClick(() => this.plugin.scheduleConnectionCheck('manual')));
    void check();
  }

  private renderProviders(containerEl: HTMLElement): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const p = (key: ProviderSetupKey, value = '') => providerSetupCopy(locale, key, value);
    containerEl.createEl('p', {
      text: i18nT(p('intro')),
      cls: 'setting-item-description',
    });

    for (const provider of this.plugin.settings.providers) {
      const connected = provider.models.length > 0;
      const editing = this.editingProviders.has(provider.id) || !connected;

      const box = containerEl.createDiv({ cls: 'marginalia-provider-box' });

      if (editing) {
        this.renderProviderSetup(box, provider, connected);
      } else {
        this.renderProviderConnected(box, provider);
      }
    }

    const addProvider = async (preset?: ProviderPreset) => {
      const id = `provider-${Date.now()}`;
      this.plugin.settings.providers.push(preset
        ? { id, displayName: preset.displayName, baseUrl: preset.baseUrl, apiKey: '', models: [], apiType: preset.apiType ?? 'openai-completions' }
        : { id, displayName: '', baseUrl: '', apiKey: '', models: [] });
      this.editingProviders.add(id);
      recordAnalyticsEvent(this.plugin, 'provider_added', {
        provider_category: preset ? providerCategory(preset.apiType, preset.baseUrl) : 'custom',
        provider_setup: preset ? 'preset' : 'custom',
      });
      await this.plugin.saveSettings();
      this.display();
    };
    const addRow = new Setting(containerEl)
      .setName(i18nT(p('add')))
      .setDesc(i18nT(p('addHelp')));
    addRow.settingEl.addClass('marginalia-provider-quick-add');
    for (const preset of PROVIDER_PRESETS.filter((x) => !x.local)) {
      addRow.addButton((b) => b.setButtonText(`+ ${preset.displayName}`).onClick(() => void addProvider(preset)));
    }
    addRow.addButton((b) => b.setButtonText(`+ ${p('custom')}`).onClick(() => void addProvider()));
    // Models on this computer: no key, no account, no internet.
    const localRow = new Setting(containerEl)
      .setName(i18nT('Add a model on this computer'))
      .setDesc(i18nT('No key and no account. Works with no internet. Start the program first, then add it here and list its models.'));
    localRow.settingEl.addClass('marginalia-provider-quick-add');
    for (const preset of PROVIDER_PRESETS.filter((x) => x.local)) {
      localRow.addButton((b) => b.setButtonText(`+ ${preset.displayName}`).onClick(() => void addProvider(preset)));
    }

    this.renderLocalBackendHelper(containerEl);
  }

  private renderFileToolsSetup(containerEl: HTMLElement, locale: ReturnType<typeof interfaceLanguage>): void {
    const body = containerEl;
    const t = (english: CoreText) => coreText(locale, english);
    const r = (key: RuntimeStatusKey, value = '') => runtimeStatusCopy(locale, key, value);
    // Created detached and placed under the button, so the result appears where the user clicked.
    const status = createDiv({ cls: 'setting-item-description' });
    new Setting(body)
      .setName(t('Document and data tools'))
      .setDesc(t('Word, Excel, PowerPoint and PDF files open and save with no extra install. For code-based analysis, install the Marginalia Python runtime or the optional R stack.'))
      .addButton((button) => button.setButtonText(t('Check setup')).onClick(() => {
      try {
        const pluginDir = this.pluginDirPath();
        const node = analysisNodeExecutable(pluginDir);
        const descriptor = describeDeterministicAnalysis(pluginDir);
        const lines = [node ? r('nodeFound', node) : r('nodeMissing'),
          descriptor.runtimeAvailable ? r('pythonFound', descriptor.pythonPath) : r('pythonMissing', descriptor.manifestError ?? descriptor.pythonPath)];
        if (process.platform === 'win32') {
          const helper = readAnalysisRuntimeManifest(pluginDir)?.srtWinPath ?? windowsSandboxExecutable(pluginDir);
          lines.push(helper ? r('windowsHelper', helper) : r('windowsHelperMissing'));
        }
        status.setText(i18nT(lines.join(' ')));
      } catch (err) { status.setText(i18nT(r('setupFailed', (err as Error).message))); }
    }));
    body.appendChild(status);
    // The Pro and Team files carry the installer for Marginalia's own Python (services/analysisRuntimeInstall.ts).
    if (hasProFeature('python_full') && analysisRuntimeInstallerIncluded()) {
      new Setting(body)
        .setName(i18nT('Install Marginalia Python'))
        .setDesc(i18nT('Downloads Marginalia’s own Python for data analysis. About 1 GB, a few minutes, and an internet connection. Pro, Manage and Team.'))
        .addButton((button) => button.setButtonText(i18nT('Install Python')).setCta().onClick(async () => {
          button.setDisabled(true);
          status.setText(i18nT('Starting the Python install…'));
          try {
            await installAnalysisRuntime(this.pluginDirPath(), (line) => status.setText(i18nT(line)));
            // Confirm Marginalia can find and run what the installer registered, instead of reporting success unchecked.
            const found = describeDeterministicAnalysis(this.pluginDirPath());
            if (!found.runtimeAvailable) throw new Error(found.manifestError ?? i18nT("Marginalia could not run the Python at {0}.", found.pythonPath));
            status.setText(i18nT(r('pythonFound', `${found.pythonPath}${found.pythonVersion ? ` (${found.pythonVersion})` : ''}`)));
            new Notice(i18nT('Marginalia Python is installed.'));
          } catch (err) {
            status.setText(i18nT('The Python install did not finish: {0}', (err as Error).message));
          } finally { button.setDisabled(false); }
        }));
    }
    if (hasProFeature('python_full') && analysisRuntimeInstallerIncluded()) {
      new Setting(body)
        .setName(i18nT('Install R (optional)'))
        .setDesc(i18nT('For R code: ggplot2, dplyr, readr and more. About 1 GB, a few minutes, and an internet connection. Pro, Manage and Team.'))
        .addButton((button) => button.setButtonText(i18nT('Install R')).onClick(async () => {
          button.setDisabled(true);
          status.setText(i18nT('Starting the R install…'));
          try {
            await installAnalysisRuntime(this.pluginDirPath(), (line) => status.setText(i18nT(line)), { r: true });
            const found = describeDeterministicAnalysis(this.pluginDirPath());
            if (!found.rAvailable) throw new Error(found.manifestError ?? i18nT("Marginalia could not run the R at {0}.", found.rPath));
            status.setText(i18nT("R is installed: {0}", found.rPath));
            new Notice(i18nT('Marginalia R is installed.'));
          } catch (err) {
            status.setText(i18nT('The R install did not finish: {0}', (err as Error).message));
          } finally { button.setDisabled(false); }
        }));
    }
    new Setting(body)
      .setName(t('Download Node.js'))
      .setDesc(t('Choose the installer for your computer on the official Node.js site. Restart Obsidian after installation.'))
      .addButton((button) => button.setButtonText(t('Download Node.js')).onClick(() => { void shell.openExternal('https://nodejs.org/en/download'); }));
  }

  /**
   * "Base URL" above assumes the user already knows their computational
   * backend's address — not true for someone running a local model server
   * (Ollama, LM Studio, vLLM, text-generation-webui, llama.cpp) they set up
   * separately, possibly in a conda/venv environment they'd need to go
   * find again. This checks the common local ports directly (cheap,
   * instant, no guessing) and gives real commands for the cases a live
   * check can't answer: is something installed but not running, and what
   * to install if nothing is there at all.
   */
  private renderLocalBackendHelper(containerEl: HTMLElement): void {
    const details = containerEl.createEl('details', { cls: 'marginalia-local-backend-helper' });
    details.createEl('summary', { text: i18nT('Running a model on this computer? Find its address') });

    const body = details.createDiv();
    body.createEl('p', {
      text: i18nT('If you already have a local model server running, this checks the ports it usually listens on:'),
      cls: 'setting-item-description',
    });

    const resultEl = body.createDiv({ cls: 'setting-item-description' });
    const checkBtn = body.createEl('button', { text: i18nT('Check common local endpoints') });
    checkBtn.onclick = async () => {
      checkBtn.setText(i18nT('Checking…'));
      checkBtn.disabled = true;
      const found = await probeLocalBackends();
      resultEl.empty();
      if (found.length === 0) {
        resultEl.setText(i18nT("Nothing responded on the common ports. Either it's not running, or it's on a port not listed here — see the commands below."));
      } else {
        resultEl.setText(i18nT('Found:'));
        const list = resultEl.createEl('ul');
        for (const f of found) list.createEl('li', { text: `${f.name} — ${f.baseUrl}` });
      }
      checkBtn.setText(i18nT('Check common local endpoints'));
      checkBtn.disabled = false;
    };

    body.createEl('p', {
      text: i18nT("If nothing was found, check whether something's installed but just not running, or install one:"),
      cls: 'setting-item-description',
    });
    const commandList = body.createEl('ul', { cls: 'setting-item-description marginalia-command-list' });
    const commands: [string, string][] = [
      ['conda env list', i18nT('See which conda environments exist — a backend installed in one only runs while that environment is active.')],
      [process.platform === 'win32' ? 'python -m pip freeze | Select-String "vllm|ollama|llama-cpp|text-generation"' : 'python3 -m pip freeze | grep -iE "vllm|ollama|llama-cpp|text-generation"', i18nT('Check the active environment for a known local-serving package (PowerShell on Windows).')],
      ['ollama --version', i18nT("Check whether Ollama specifically is installed (its own command, not pip — it's a separate binary).")],
      [
        process.platform === 'win32' ? 'winget install Ollama.Ollama' : process.platform === 'darwin' ? 'brew install ollama' : 'curl -fsSL https://ollama.com/install.sh | sh',
        i18nT('Install Ollama if nothing above found anything — simplest option, and it serves an OpenAI-compatible endpoint at http://localhost:11434/v1 once running.'),
      ],
    ];
    for (const [cmd, desc] of commands) {
      const item = commandList.createEl('li');
      item.createEl('code', { text: i18nT(cmd) });
      item.createSpan({ text: ` — ${desc}` });
    }
  }

  /** Raw setup fields — shown before a provider is connected, or when the user explicitly clicks Edit. */
  private renderProviderSetup(box: HTMLElement, provider: ProviderConfig, connected: boolean): void {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin.settings.language), getLanguage());
    const p = (key: ProviderSetupKey, value = '') => providerSetupCopy(locale, key, value);
    new Setting(box)
      .setName(i18nT(p('name')))
      .addText((t) => t.setPlaceholder(i18nT(p('nameExample'))).setValue(provider.displayName).onChange(async (v) => {
        provider.displayName = v;
        await this.plugin.saveSettings();
      }));

    new Setting(box)
      .setName(i18nT(p('address')))
      .setDesc(i18nT(p('addressHelp')))
      .addText((t) => t.setPlaceholder('https://…/v1').setValue(provider.baseUrl).onChange(async (v) => {
        provider.baseUrl = v.trim();
        await this.plugin.saveSettings();
      }));

    const preset = presetForBaseUrl(provider.baseUrl);
    if (preset?.addressHelp) box.createEl('p', { cls: 'setting-item-description', text: i18nT(preset.addressHelp) });
    const keyDesc = createFragment((frag) => {
      if (preset?.local) {
        frag.appendText(i18nT('Not needed for a model on this computer. Leave it empty. '));
        frag.createEl('a', { text: i18nT("Get {0}", preset.displayName), href: preset.keyPageUrl });
      } else if (preset) {
        frag.appendText(`${p('keyHelp', preset.displayName)} `);
        frag.createEl('a', { text: i18nT(p('getKey', preset.displayName)), href: preset.keyPageUrl });
      } else {
        frag.appendText(p('localKeyHelp'));
      }
    });
    new Setting(box)
      .setName(i18nT(p('apiKey')))
      .setDesc(keyDesc)
      .addText((t) => {
        t.inputEl.type = 'password';
        t.setValue(provider.apiKey).onChange(async (v) => {
          provider.apiKey = v.trim();
          await this.plugin.saveSettings();
        });
      });

    new Setting(box)
      .setName(i18nT('Agent protocol (advanced)'))
      .setDesc(
        i18nT('Match the API address: OpenAI-compatible for most gateways and local servers; Anthropic native for https://api.anthropic.com/v1; Google Gemini native for https://generativelanguage.googleapis.com/v1beta.'),
      )
      .addDropdown((d) =>
        d
          .addOptions({
            'openai-completions': i18nT('OpenAI-compatible (default)'),
            'anthropic-messages': i18nT('Anthropic native'),
            'google-generative-ai': i18nT('Google Gemini native'),
            'openai-responses': i18nT('OpenAI Responses API'),
          })
          .setValue(provider.apiType ?? 'openai-completions')
          .onChange(async (v) => {
            provider.apiType = v as ProviderConfig['apiType'];
            await this.plugin.saveSettings();
          }),
      );

    const connectRow = new Setting(box).addButton((b) =>
      b
        .setButtonText(connected ? i18nT(p('reconnect')) : i18nT(p('connect')))
        .setCta()
        .onClick(async () => {
          // A key is optional for a server on this computer or the organization's network (Ollama, LM Studio, vLLM).
          if (!provider.baseUrl || (!provider.apiKey && !keylessAddress(provider.baseUrl))) {
            new Notice(i18nT(p('missing')));
            return;
          }
          if (!provider.displayName.trim()) {
            provider.displayName = provider.baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
          }
          b.setButtonText(i18nT(p('connecting')));
          b.setDisabled(true);
          try {
            // Upgrade older OpenAI presets on reconnect; custom endpoints
            // retain their configured transport.
            if (presetForBaseUrl(provider.baseUrl)?.displayName === 'OpenAI'
              && (!provider.apiType || provider.apiType === 'openai-completions')) {
              provider.apiType = 'openai-responses';
            }
            const { ids, excludedCount, contexts } = await client.listModels(provider);
            provider.models = ids;
            // Sizes the provider reports fill gaps; a size the person set stays.
            provider.contextWindows = Object.fromEntries(Object.entries({ ...contexts, ...(provider.contextWindows ?? {}) }).filter(([id]) => ids.includes(id)));
            this.pruneModelAliases(provider);
            await this.plugin.saveSettings();
            const preferred = this.plugin.settings.primaryProviderId === provider.id ? this.plugin.settings.primaryModel : undefined;
            const result = await probeProviderModels(ids, model => client.testConnection(provider, model), preferred);
            this.editingProviders.delete(provider.id);
            if (result.model) {
              if (!this.plugin.settings.primaryProviderId || !this.plugin.settings.primaryModel) {
                this.plugin.settings.primaryProviderId = provider.id;
                this.plugin.settings.primaryModel = result.model;
                await this.plugin.saveSettings();
              }
            }
            const excludedNote =
              excludedCount > 0 ? i18nT(" ({0} excluded — no text/chat support: embeddings, image/video/audio generation, or Live-only)", excludedCount) : '';
            new Notice(
              result.model
                ? i18nTn(ids.length, "Connected — {0} model available{2}. {3} passed the chat test.{4}", "Connected — {0} models available{2}. {3} passed the chat test.{4}", ids.length, '', excludedNote, result.model, result.failures.length ? i18nTn(result.failures.length, " {0} other model test failed; the provider and model list are still available.", " {0} other model tests failed; the provider and model list are still available.", result.failures.length, '') : '')
                : i18nT("Loaded {0} models{1}. The {2} tested models did not reply: {3}. The provider is saved; choose another model and use Test.", ids.length, excludedNote, result.failures.length, result.failures.map(f => `${f.model}: ${f.message}`).join('; ')),
              8000,
            );
            this.display();
            return;
          } catch (err) {
            new Notice(i18nT(p('failed', (err as Error).message)), 10000);
          }
          b.setButtonText(connected ? i18nT(p('reconnect')) : i18nT(p('connect')));
          b.setDisabled(false);
        }),
    );
    if (connected) {
      connectRow.addButton((b) =>
        b.setButtonText(i18nT(p('cancel'))).onClick(() => {
          this.editingProviders.delete(provider.id);
          this.display();
        }),
      );
    }

    const manualDetails = box.createEl('details', { cls: 'marginalia-manual-models' });
    manualDetails.createEl('summary', { text: i18nT("Endpoint doesn't support model listing?") });
    const manualBody = manualDetails.createDiv();
    new Setting(manualBody)
      .setName(i18nT('Model id(s) — manual'))
      .setDesc(i18nT('Comma-separated. Only needed as a fallback.'))
      .addText((t) => t.setValue(provider.models.join(', ')).onChange(async (v) => {
        provider.models = v.split(',').map((s) => s.trim()).filter(Boolean);
        this.pruneModelAliases(provider);
        await this.plugin.saveSettings();
      }));
    new Setting(manualBody).addButton((button) => button.setButtonText(i18nT('Test and use first model')).onClick(async () => {
      const model = provider.models[0];
      if (!model || !provider.baseUrl.trim()) { new Notice(i18nT('Enter the API address and a model ID first.')); return; }
      button.setDisabled(true).setButtonText(i18nT('Testing…'));
      try {
        const result = await client.testConnection(provider, model);
        if (!result.ok) { new Notice(i18nT("Model test failed: {0}", result.message), 8000); return; }
        this.plugin.settings.primaryProviderId = provider.id;
        this.plugin.settings.primaryModel = model;
        this.editingProviders.delete(provider.id);
        await this.plugin.saveSettings();
        new Notice(i18nT("Ready to chat with {0}.", model));
        this.display();
      } finally { button.setDisabled(false).setButtonText(i18nT('Test and use first model')); }
    }));

    this.renderRemoveLink(box, provider);
  }

  /** Compact connected view: one status line, inline Primary picker, no raw fields in sight. */
  private renderProviderConnected(box: HTMLElement, provider: ProviderConfig): void {
    const isPrimary = this.plugin.settings.primaryProviderId === provider.id;
    const host = provider.baseUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');

    const header = box.createDiv({ cls: 'marginalia-provider-header' });
    header.createEl('span', { cls: 'marginalia-provider-name', text: provider.displayName || i18nT('Provider') });
    if (isPrimary) header.createEl('span', { cls: 'marginalia-chip marginalia-chip-primary', text: i18nT('Primary') });

    box.createEl('div', {
      cls: 'setting-item-description',
      text: i18nTn(provider.models.length, "{0} model available · {2}", "{0} models available · {2}", provider.models.length, '', host),
    });

    const row = new Setting(box).setName(i18nT('Model'));
    let selectedModel = isPrimary && this.plugin.settings.primaryModel ? this.plugin.settings.primaryModel : provider.models[0];
    row.addDropdown((d) => {
      const opts: Record<string, string> = {};
      for (const m of provider.models) opts[m] = m;
      d.addOptions(opts).setValue(selectedModel).onChange(async (v) => {
        selectedModel = v;
        if (isPrimary) {
          this.plugin.settings.primaryModel = v;
          await this.plugin.saveSettings();
          new Notice(i18nT('Default model updated. New conversations will use it.'));
        }
      });
    });
    row.addButton((b) =>
      b
        .setButtonText(isPrimary ? i18nT('Primary ✓') : i18nT('Set as Primary'))
        .setCta()
        .setDisabled(isPrimary)
        .onClick(async () => {
          this.plugin.settings.primaryProviderId = provider.id;
          this.plugin.settings.primaryModel = selectedModel;
          await this.plugin.saveSettings();
          this.display();
        }),
    );

    const links = box.createDiv({ cls: 'marginalia-provider-links' });
    const testLink = links.createEl('a', { text: i18nT('Test'), cls: 'marginalia-text-link' });
    testLink.onclick = async () => {
      const result = await client.testConnection(provider, selectedModel);
      new Notice(result.ok ? `${selectedModel} replied: ${result.message}` : i18nT("{0} test failed: {1}. Other models remain available.", selectedModel, result.message), 8000);
    };
    const editLink = links.createEl('a', { text: i18nT('Edit connection'), cls: 'marginalia-text-link' });
    editLink.onclick = () => {
      this.editingProviders.add(provider.id);
      this.display();
    };
    this.renderRemoveLink(links, provider, true);
    this.renderModelReporting(box, provider);
  }

  private renderModelReporting(box: HTMLElement, provider: ProviderConfig): void {
    const details = box.createEl('details', { cls: 'marginalia-manual-models' });
    details.createEl('summary', { text: i18nT('Model reporting labels') });
    const body = details.createDiv();
    body.createEl('p', {
      text:
        i18nT('Optional. Use this when custom/local model ids should roll up together in analytics. These labels only affect local anonymous reports, not which model runs.'),
      cls: 'setting-item-description',
    });
    provider.modelAliases ??= {};
    for (const model of provider.models) {
      const alias = provider.modelAliases[model] ?? {};
      provider.modelAliases[model] = alias;
      const row = new Setting(body).setName(i18nT(model));
      row.addText((t) =>
        t
          .setPlaceholder(i18nT('Family, e.g. llama_3_1 or company_reasoner'))
          .setValue(alias.family ?? '')
          .onChange(async (v) => {
            alias.family = v.trim() || undefined;
            await this.plugin.saveSettings();
          }),
      );
      row.addText((t) =>
        t
          .setPlaceholder(i18nT('Tier, e.g. fast_small, balanced, large'))
          .setValue(alias.tier ?? '')
          .onChange(async (v) => {
            alias.tier = v.trim() || undefined;
            await this.plugin.saveSettings();
          }),
      );
    }
  }

  private pruneModelAliases(provider: ProviderConfig): void {
    if (!provider.modelAliases) return;
    const current = new Set(provider.models);
    for (const model of Object.keys(provider.modelAliases)) {
      if (!current.has(model)) delete provider.modelAliases[model];
    }
  }

  private renderRemoveLink(container: HTMLElement, provider: ProviderConfig, inline = false): void {
    const link = container.createEl('a', { text: i18nT('Remove'), cls: 'marginalia-text-link marginalia-text-link-danger' });
    if (!inline) link.classList.add('marginalia-inline-block');
    link.onclick = async () => {
      this.plugin.settings.providers = this.plugin.settings.providers.filter((p) => p.id !== provider.id);
      if (this.plugin.settings.primaryProviderId === provider.id) {
        this.plugin.settings.primaryProviderId = '';
        this.plugin.settings.primaryModel = '';
      }
      await this.plugin.saveSettings();
      this.display();
    };
  }
}

/**
 * One short animated bar (d3) under a kind of work in its own settings row,
 * sized by a fixed rule (workPatterns.ts). It fills its row's width, so it
 * never runs outside the panel.
 */
function drawPatternBar(el: HTMLElement, pattern: WorkPattern, index: number): void {
  const bar = el.createDiv({ cls: 'marginalia-work-pattern-bar', attr: { 'aria-hidden': 'true' } });
  const fill = bar.createDiv({ cls: pattern.confirmed ? 'marginalia-work-pattern-fill' : 'marginalia-work-pattern-fill is-reading' });
  // Values only; the look and the motion (and reduced motion) live in styles.css.
  fill.style.setProperty('--marginalia-pattern-stage', String(pattern.stage / 3));
  fill.style.setProperty('--marginalia-pattern-delay', `${index * 80}ms`);
  window.requestAnimationFrame(() => fill.addClass('is-drawn'));
}

/** A short, stable name the agent uses for a mailbox: the address, made unique. */
export function uniqueMailId(address: string, accounts: { id: string }[]): string {
  const base = address.toLowerCase().replace(/[^a-z0-9@._-]+/g, '') || 'mail';
  let id = base;
  for (let n = 2; accounts.some((a) => a.id === id); n++) id = `${base}-${n}`;
  return id;
}
