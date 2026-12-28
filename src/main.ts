import { NUDGE_SNOOZE_DAYS, nudgeDue, type EngineStatus, type FullEngine } from './services/engineUpgrade';
import * as tls from 'tls';
import os from 'os';
import { sweepNotice, sweepScratch, type SweepResult } from './services/scratchSweep';
import { detectSystemCertificates, detectSystemProxy, networkEnvironment, networkNotice, networkSettings, snapshotNetworkEnv, splitPems, NETWORK_ENV, type CertificateDetection, type NetworkConfig, type ProxyDetection } from './agent/network';
import { webSearchConfigFor, WEB_CONFIG_ENV, BROWSER_CONFIG_ENV, USER_AGENT_ENV } from './agent/webTools';
import { SignedInBrowserGateway } from './services/signedInBrowser';
import { DEFAULT_CHAT_PLACEMENT, keepChatGroupClear, moveChatToMainArea, newWorkAreaLeaf, openChatLeaf } from './ui/previewPlacement';
import { unpackSelfContained } from './selfContained';
import { BuiltinRuntime } from './agent/builtinRuntime';
import { utilityProcessApi } from './agent/electronUtility';
import { utilityDocToolsRunner } from './agent/docToolsUtility';
import { setDocToolsRunner } from './agent/docToolsRun';
import { ToolHost, setActiveToolHost } from './agent/toolHost';
import { WorkTipSchedule } from './services/aiWorkTips';
import { showWorkTip } from './services/aiWorkTipNotice';
import { ManagerStartModal } from './managerStart';
import { buildManagerRequest, buildManagerLookbackRequest, type ManagerIntent } from './services/managerStart';
import { YearNotesModal } from './yearNotesView';
import { YearNotesPrivateModal } from './yearNotesPrivate';
import { checkSubscriptionConnection } from './agent/subscriptionConnectionCheck';
import { SubscriptionRuntime, detectSubscriptionRuntime, geminiSignedIn, subscriptionSignedIn } from './agent/subscriptionRuntime';
import { GeminiRuntime } from './agent/geminiRuntime';
import { RuntimeRouter } from './agent/runtimeRouter';
import { syncVaultGrants } from './agent/readGrants';
import { cleanStandingApprovals } from './agent/permissionText';
import { loadedHiddenLocations } from './agent/ignoredDrives';
import { cleanOutsideDestinations } from './agent/outsideDestination';
import { DEFAULT_VISUAL_STYLE, isVisualStyle } from './services/visualStyles';
import { isEditorialChoice, profileForStyle } from './services/editorialDesign';
import { randomUUID } from 'crypto';
import { cleanScheduledJobs, isJobDue, jobsAllowedToRun, jobNeedsRenewal, parseJobTime, type JobFrequency, type ScheduledJob } from './services/scheduledJobs';
import { systemJobFilePresent } from './services/systemScheduledJobs';
import { shell } from 'electron';
import { FileSystemAdapter, Notice, Platform, Plugin, TFile, TFolder, View, WorkspaceLeaf, addIcon, apiVersion, getLanguage, requestUrl } from 'obsidian';
import { browserUserAgent } from './services/browserIdentity';
import { MARGINALIA_ICON, MARGINALIA_ICON_SVG } from './ui/brandMark';
import { reapLeftoverServers, setServerRegistryFile } from './agent/serverRegistry';
import { adoptConnectorForSignIn, plainConnectorError, setBuiltInPluginFolders, setBundledPluginRoots, setGitHubTokenRefresher, setHostedTokenRefresher } from './services/connectors';
import { refreshConnectorSignIn, signInConnector } from './services/connectorSignIn';
import { marginaliaBundledPluginRoots, setSkillEntitlement } from './services/skillRegistry';
import { renewGitHubSignIn, verifyGitHubToken } from './services/githubDeviceFlow';
import { githubConnectionsOf, migrateGitHubConnections } from './services/githubConnections';
import { obsidianHttp } from './services/obsidianHttp';
import { openSecrets, osCipher, SealedKeep, sealSecrets, type OpenReport } from './services/secretStore';
import { applyShippedMarketplaces, readShippedMarketplaces } from './services/shippedMarketplaces';
import path from 'path';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import { createResearchService, type ResearchService } from './research/service';
import { ResearchView, VIEW_TYPE_MARGINALIA_RESEARCH } from './research/researchView';
import { FREE_RESEARCH_LIMIT_REASON } from './research/engine';
import { checkPaidUpdate, checksPaidUpdates } from './services/paidUpdates';
import { ErrorLog } from './services/errorLog';
import { offerUpgrade } from './ui/upgradeOfferModal';
import { DEFAULT_SETTINGS, applyReadingFontClass, type MarginaliaSettings, type AnalyticsDayBucket } from './types';
import { interfaceLanguage, migrateLanguageSettings, normalizeLanguageSettings } from './services/language';
import { relabel, setUiLanguage, t as i18nT, translateShown } from './i18n/t';
import type { Language } from './services/language';
import { journeyCopy } from './services/journeyCopy';
import { folderFor, newBlankOfficeFile, officeFileFromTemplate, OFFICE_KINDS } from './services/blankOfficeFiles';
import { WORK_FORMATS } from './services/workProducts';
import { MarginaliaSettingTab } from './settings';
import { MarginaliaView, VIEW_TYPE_MARGINALIA } from './view';
import { MarginaliaPreviewView, VIEW_TYPE_MARGINALIA_PREVIEW, openMarginaliaPreview } from './previewView';
import { MarginaliaDocxEditorView, VIEW_TYPE_MARGINALIA_DOCX } from './docxEditorView';
import { SpreadsheetEditorView, VIEW_TYPE_MARGINALIA_SPREADSHEET } from './spreadsheetEditorView';
import { PresentationEditorView, VIEW_TYPE_MARGINALIA_PRESENTATION } from './presentationEditorView';
import { PiRuntime } from './agent/piRuntime';
import { OpenCodeRuntime } from './agent/openCodeRuntime';
import type { AgentRuntime } from './agent/types';
import { connectionFingerprint, effectiveExecutionMode, runConnectionCheck, type ConnectionCheckResult } from './agent/connectionCheck';
import { detectOpenCode } from './agent/runtimeDetector';
import { resolveAgentPaths } from './agent/agentPaths';
import { ProviderClient } from './services/providerClient';
import { requirePrimaryModel } from './skills/validate';
import { normalizeAnalytics } from './services/analytics';
import { runDebate } from './skills/debate';
import { DebateInputModal } from './skills/debateInputModal';
import { runInvestigate } from './skills/investigate';
import { InvestigateInputModal } from './skills/investigateInputModal';
import { runRegroundCitations } from './skills/regroundCitations';
import { runSummarizeCorpus } from './skills/summarizeCorpus';
import { emptyHabits, type HabitsState } from './services/workHabits';
import { ABOUT_ME_FILE, aboutMeClear } from './agent/aboutMe';
import { setSqlWasmPath } from './agent/vaultDatabase';
import { normalizeTeamConfig } from './services/teamJournal';
import { addToRoster, DEFAULT_ROSTER_NOTE } from './services/teamStore';
import { SharedFilesController } from './ui/sharedFiles';
import { IMAGE_CONFIG_ENV } from './agent/imageGeneration';
import { canOfferImageGenerationProvider } from './providerPresets';
import { TRANSCRIPTION_CONFIG_ENV } from './agent/audioTranscription';
import { MAIL_CONFIG_ENV } from './agent/mailImap';
import { MICROSOFT_CONFIG_ENV } from './agent/microsoftGraph';
import { microsoftToolConfig } from './services/accountConnect';
import { RESEARCH_KEYS_ENV } from './agent/scholarlySearch';
import { applyLicense, hasProFeature } from './license/gate';
import { MapFolderModal, NoteMoveModal, UndoMoveModal } from './noteMoveModal';
import { VaultHealthModal } from './vaultHealthModal';
import { tourInstructions, writeTourSamples } from './agent/tour';
import { activePolicy, applyPolicy, loadPolicy, organizationPolicyFor, MANAGED_WORD_TEMPLATE_ENV, MARKETPLACES_BLOCKED, setActivePolicy, type PolicyEffect, type PolicyLoad } from './services/adminPolicy';
import type { LicenseStatus } from './license/license';
import { SHARED_CONFIG_ENV } from './agent/sharedFilesTool';
import visualGallery from '../assets/visual-gallery.html';
import { loadDeviceValue, loadHabits, saveDeviceValue, saveHabits, USAGE_COUNTS_KEY, workHabitsFilePath, writeLearningState } from './services/habitsStore';

import { CorpusSummarizeInputModal } from './skills/summarizeCorpusInputModal';
import { normalizeWorkFocus, WORK_FOCUS_KEY, type WorkFocus } from './services/emailCatchUp';
import { normalizeIdentity, OWNER_IDENTITY_KEY, syncSuiteProfile, type OwnerIdentity } from './services/ownerIdentity';
import { normalizeRoleProfile, ROLE_PROFILE_KEY, ROLE_SURVEY_DEFERRED_KEY, type RoleProfile } from './services/roleProfile';
import { normalizePerformanceGoals, PERFORMANCE_GOALS_KEY, type PerformanceGoals } from './services/performanceGoals';
import { ManagedPluginManager, managedPluginStorage, type ManagedPluginCommandResult, type MarketplaceOverview } from './services/managedPlugins';

/** This device's last connection check (services/habitsStore device values). */
const CONNECTION_CHECK_KEY = 'marginalia-connection-check';

/** Per device: which organization network settings the person was already told about. */
const NETWORK_NOTICE_KEY = 'marginalia-network-notice';
/** Per device: what the last unload cleared, reported at the next start. */
const SCRATCH_SWEEP_KEY = 'marginalia-scratch-sweep';

/** Hand-off files holding keys for agent tools (each private to agents, protectedPaths.ts). */
const TOOL_KEY_FILES = ['image-provider.json', 'transcription-provider.json', 'mail-accounts.json', 'microsoft-account.json', 'research-keys.json', 'web-search.json', 'signed-in-browser.json'];

export default class MarginaliaPlugin extends Plugin {
  /** Reads pages the person is signed in to, for the browser_read tool (services/signedInBrowser.ts). */
  private signedInGateway: SignedInBrowserGateway | null = null;
  activeScheduledJobId: string | null = null;
  private ribbonEl: HTMLElement | null = null;
  managedPlugins: ManagedPluginManager | null = null;
  private managedPluginError: string | null = null;
  private pluginOperations = 0;
  get pluginOperationActive(): boolean { return this.pluginOperations > 0; }

  async refreshManagedPlugins(requester?: MarginaliaView): Promise<void> {
    if (activePolicy()?.allowMarketplaces === false) return;
    if (!this.managedPlugins || this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).some((leaf) => leaf.view !== requester && leaf.view instanceof MarginaliaView && leaf.view.isAgentBusy())) return;
    this.pluginOperations += 1;
    try { for (const warning of await this.managedPlugins.refreshDue()) new Notice(i18nT(warning), 12000); }
    finally { this.pluginOperations -= 1; }
  }

  /** Adds the marketplaces this copy of Marginalia ships with, once each. */
  private async connectShippedMarketplaces(pluginDir: string): Promise<void> {
    if (!this.managedPlugins || this.settings.useShippedMarketplaces === false) return;
    const entries = readShippedMarketplaces(pluginDir).filter((entry) => !(this.settings.appliedShippedMarketplaces ?? []).includes(entry.source));
    if (!entries.length) return;
    try {
      const { applied, messages } = await applyShippedMarketplaces(entries, this.settings.appliedShippedMarketplaces ?? [], (command) => this.executePluginCommand(command));
      this.settings.appliedShippedMarketplaces = applied;
      await this.saveSettings();
      if (messages.length) new Notice(i18nT("Marketplaces that came with Marginalia:\n{0}", messages.join('\n')), 12000);
    } catch (err) {
      console.warn('[Marginalia] Could not connect shipped marketplaces', err);
    }
  }

  async marketplaceOverview(): Promise<MarketplaceOverview[]> {
    if (!this.managedPlugins) throw new Error(this.managedPluginError ?? i18nT('Plugin marketplaces need the desktop app.'));
    return this.managedPlugins.overview();
  }

  async executePluginCommand(text: string): Promise<ManagedPluginCommandResult> {
    if (activePolicy()?.allowMarketplaces === false && /\b(marketplace\s+(add|update|auto-update)|install|update|skills)\b/i.test(text)) throw new Error(MARKETPLACES_BLOCKED);
    if (!this.managedPlugins) throw new Error(this.managedPluginError ?? i18nT('Managed plugins require a desktop vault.'));
    if (this.pluginOperationActive) throw new Error(i18nT('A plugin update is already running. Try again when it finishes.'));
    if (this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).some((leaf) => leaf.view instanceof MarginaliaView && leaf.view.isAgentBusy())) throw new Error(i18nT('Wait for active conversations to finish before managing plugins.'));
    this.pluginOperations += 1;
    try { return await this.managedPlugins.execute(text); }
    finally { this.pluginOperations -= 1; }
  }
  settings: MarginaliaSettings = DEFAULT_SETTINGS;
  /** The operating system's credential store (services/secretStore.ts); null when this computer has none. */
  readonly secretCipher = osCipher();
  private sealedKeep = new SealedKeep();
  private lastSecretReport: OpenReport = { opened: 0, unreadable: 0, plain: 0 };

  /** Every read of data.json opens the sealed keys, tokens and passwords. */
  async loadData(): Promise<unknown> {
    const raw: unknown = await super.loadData();
    this.lastSecretReport = raw ? openSecrets(raw, this.secretCipher, this.sealedKeep) : { opened: 0, unreadable: 0, plain: 0 };
    return raw;
  }

  /** Every write of data.json seals them first, so no saved copy holds them readable. */
  async saveData(data: unknown): Promise<void> {
    await super.saveData(sealSecrets(data, this.secretCipher, this.sealedKeep));
  }
  /** Lets the chat open Settings at one section (Plugins, Connectors). */
  settingTab: MarginaliaSettingTab | null = null;
  /**
   * Shared across every AI Partner leaf so an agent session survives a pane
   * close/reopen. `agentRuntime` is the one the view actually talks to —
   * typed as the plain `AgentRuntime` interface so swapping which adapter
   * backs it (as happened here: Pi -> OpenCode, after Pi's OpenAI-compat
   * request shape turned out to fail against this user's Gemini endpoint)
   * never touches view.ts. `piRuntime` is kept instantiated (not used by
   * the view) so switching back is a one-line change here, not a rebuild.
   */
  piRuntime = new PiRuntime(() => this.settings.agentRuntime.piPathOverride, () => this.settings.debugLogging);
  openCodeRuntime = new OpenCodeRuntime(
    () => this.settings.agentRuntime.opencodePathOverride,
    () => this.settings.debugLogging,
    () => this.effectiveExecutionMode(),
  );

  /** The connection check's result on this device (not synced: it depends on this machine's OpenCode). */
  private cliConnectionCheck: { runtime: string; state: 'checking' | 'ready' | 'failed'; message: string } | null = null;
  connectionCheck: ConnectionCheckResult | null = null;
  connectionCheckRunning = false;
  private connectionCheckTimer: number | null = null;
  private connectionCheckRerun = false;
  private connectionInputsKey = '';
  private connectionListeners = new Set<() => void>();

  /** See connectionCheck.ts effectiveExecutionMode. */
  effectiveExecutionMode(): 'perTurn' | 'persistentServer' {
    return effectiveExecutionMode(this.settings.agentRuntime, this.connectionCheck);
  }

  /** Called whenever the check starts or finishes; returns an unsubscribe function. */
  onConnectionChange(listener: () => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  private notifyConnection(): void {
    for (const listener of this.connectionListeners) {
      try { listener(); } catch (err) { console.warn('[Marginalia] connection listener failed', err); }
    }
  }

  /** Claude Code or Codex: whether its own account sign-in (or an API key) is in place. Null until checked. */
  private subscriptionSignIn: { runtime: string; signedIn: boolean } | null = null;

  /** A quick local check, no model call: a person who never signed in is guided to sign in instead of meeting an error in chat. */
  async refreshSubscriptionSignIn(): Promise<void> {
    const kind = this.agentRuntime.id;
    if (kind !== 'claude' && kind !== 'codex' && kind !== 'gemini') return;
    let signedIn = kind === 'gemini' ? false : Boolean((kind === 'claude' ? this.settings.agentRuntime.claudeApiKey : this.settings.agentRuntime.codexApiKey)?.trim());
    if (!signedIn) {
      try {
        const status = await this.agentRuntime.detect();
        // Not installed is reported by the engine check itself; only a missing sign-in is decided here.
        signedIn = !status.installed || !status.executablePath ? true : kind === 'gemini' ? await geminiSignedIn(status.executablePath) : await subscriptionSignedIn(kind, status.executablePath);
      } catch { signedIn = true; }
    }
    if (this.agentRuntime.id !== kind) return;
    const changed = this.subscriptionSignIn?.runtime !== kind || this.subscriptionSignIn.signedIn !== signedIn;
    this.subscriptionSignIn = { runtime: kind, signedIn };
    if (changed) this.notifyConnection();
  }

  /** What chat should say: nothing set up yet, checking, ready, or the failure in plain words. */
  connectionState(): { state: 'not-set-up' | 'checking' | 'ready' | 'failed'; message: string } {
    if (this.agentRuntime.id === 'builtin') {
      const locale = interfaceLanguage(normalizeLanguageSettings(this.settings.language), getLanguage());
      let primary: { provider: import('./types').ProviderConfig; model: string };
      try { primary = requirePrimaryModel(this.settings); } catch {
        return { state: 'not-set-up', message: journeyCopy(locale, 'chooseProvider') };
      }
      if (!primary.provider.apiKey?.trim()) return { state: 'not-set-up', message: journeyCopy(locale, 'providerHelp') };
      return this.cliConnectionCheck?.runtime === 'builtin' ? this.cliConnectionCheck : { state: 'checking', message: journeyCopy(locale, 'checkingConnection') };
    }
    if ((this.agentRuntime.id === 'claude' || this.agentRuntime.id === 'codex' || this.agentRuntime.id === 'gemini') && this.subscriptionSignIn?.runtime === this.agentRuntime.id && !this.subscriptionSignIn.signedIn) {
      return { state: 'not-set-up', message: this.agentRuntime.id === 'gemini' ? i18nT('Sign in with Google using Gemini CLI in Settings, then test the connection.') : i18nT('Connect your {0} account using {1}.', this.agentRuntime.id === 'claude' ? 'Claude' : 'ChatGPT', this.agentRuntime.name) };
    }
    if (this.agentRuntime.id !== 'opencode' && this.cliConnectionCheck?.runtime === this.agentRuntime.id) return this.cliConnectionCheck;
    if (this.agentRuntime.id !== 'opencode') return { state: 'ready', message: `${this.agentRuntime.name}: uses its own CLI sign-in. Shared Marginalia tools, guards and approval cards.` };
    let model: string;
    try { model = requirePrimaryModel(this.settings).model; } catch {
      return { state: 'not-set-up', message: i18nT('Choose a provider and model in Settings → Marginalia to start chatting.') };
    }
    if (this.connectionCheckRunning) return { state: 'checking', message: i18nT("Checking the connection to {0}…", model) };
    if (!this.connectionCheck) return { state: 'checking', message: i18nT("Checking the connection to {0}…", model) };
    return this.connectionCheck.ok ? { state: 'ready', message: this.connectionCheck.summary } : { state: 'failed', message: this.connectionCheck.summary };
  }

  /** The settings that decide whether chat can work; a change to any of them reruns the check. */
  private connectionInputs(): string {
    const runtime = this.settings.agentRuntime;
    const provider = this.settings.providers.find((p) => p.id === this.settings.primaryProviderId);
    return JSON.stringify([runtime.selectedRuntime, runtime.claudePathOverride, runtime.claudeModel, runtime.claudeEffort, runtime.codexPathOverride, runtime.codexModel, runtime.codexEffort, runtime.geminiPathOverride, runtime.geminiModel, !!runtime.claudeApiKey?.trim(), runtime.claudeApiKey?.trim().length ?? 0, !!runtime.codexApiKey?.trim(), runtime.codexApiKey?.trim().length ?? 0, runtime.opencodePathOverride, this.settings.primaryProviderId, this.settings.primaryModel, provider?.baseUrl, provider?.apiType, provider?.apiKey ? provider.apiKey.length : 0, provider?.models.includes(this.settings.primaryModel ?? ''), provider?.contextWindows?.[this.settings.primaryModel ?? '']]);
  }

  /** Runs the check soon (debounced), or right away when the person asks. */
  scheduleConnectionCheck(reason: 'startup' | 'settings' | 'manual'): void {
    if (this.settings.agentRuntime.selectedRuntime === 'claude' || this.settings.agentRuntime.selectedRuntime === 'codex' || this.settings.agentRuntime.selectedRuntime === 'gemini') {
      if (this.connectionCheckTimer !== null) window.clearTimeout(this.connectionCheckTimer);
      this.connectionCheckTimer = null;
      if (reason === 'manual' && ['claude','codex','gemini'].includes(this.agentRuntime.id)) void this.runConnectionCheckNow();
      else if (reason !== 'manual') this.cliConnectionCheck = null;
      void this.refreshSubscriptionSignIn();
      this.notifyConnection(); return;
    }
    if (this.connectionCheckTimer !== null) window.clearTimeout(this.connectionCheckTimer);
    if (this.agentRuntime.id === 'builtin' && reason !== 'manual') this.cliConnectionCheck = null;
    this.connectionCheckTimer = window.setTimeout(() => {
      this.connectionCheckTimer = null;
      void this.runConnectionCheckNow(reason === 'manual');
    }, reason === 'manual' ? 0 : reason === 'startup' ? 4000 : 1500);
  }

  async runConnectionCheckNow(force = false): Promise<void> {
    if (this.agentRuntime.id === 'builtin') {
      const locale = interfaceLanguage(normalizeLanguageSettings(this.settings.language), getLanguage());
      let primary: { provider: import('./types').ProviderConfig; model: string };
      try { primary = requirePrimaryModel(this.settings); } catch { this.notifyConnection(); return; }
      if (!primary.provider.apiKey?.trim()) { this.notifyConnection(); return; }
      this.cliConnectionCheck = { runtime: 'builtin', state: 'checking', message: journeyCopy(locale, 'checkingConnection') };
      this.notifyConnection();
      const result = await new ProviderClient().testConnection(primary.provider, primary.model);
      this.cliConnectionCheck = { runtime: 'builtin', state: result.ok ? 'ready' : 'failed', message: result.ok ? journeyCopy(locale, 'connected') : result.message };
      this.notifyConnection();
      return;
    }
    if (this.agentRuntime.id === 'claude' || this.agentRuntime.id === 'codex' || this.agentRuntime.id === 'gemini') {
      const kind = this.agentRuntime.id;
      const runtime = kind === 'claude' ? this.claudeRuntime : kind === 'codex' ? this.codexRuntime : this.geminiRuntime;
      if (this.cliConnectionCheck?.state === 'checking') return;
      this.cliConnectionCheck = { runtime: kind, state: 'checking', message: i18nT("Checking {0} chat and Marginalia tools…", runtime.name) };
      this.notifyConnection();
      try {
        const paths = resolveAgentPaths(this.app);
        const model = (kind === 'claude' ? this.settings.agentRuntime.claudeModel : kind === 'codex' ? this.settings.agentRuntime.codexModel : this.settings.agentRuntime.geminiModel)?.trim() || 'default';
        const result = await checkSubscriptionConnection(runtime, {
          marginaliaSessionId: `${kind}-check-${randomUUID()}`, provider: { id: kind, displayName: runtime.name, models: [model], apiKey: '', baseUrl: '' }, model,
          vaultPath: paths.vaultPath, sessionDir: paths.sessionDir, analysisMcpServerPath: paths.analysisMcpServerPath,
          permissionProfile: 'readOnly', vaultOnlyTempFiles: this.settings.vaultOnlyTempFiles,
        });
        this.cliConnectionCheck = { runtime: kind, ...result };
      } catch (error) { this.cliConnectionCheck = { runtime: kind, state: 'failed', message: (error as Error).message }; }
      this.notifyConnection();
      return;
    }
    if (this.agentRuntime.id !== 'opencode') return;
    if (this.connectionCheckRunning) { this.connectionCheckRerun = true; return; }
    let primary: { provider: import('./types').ProviderConfig; model: string };
    try { primary = requirePrimaryModel(this.settings); } catch { this.notifyConnection(); return; }
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const status = await detectOpenCode(this.settings.agentRuntime.opencodePathOverride).catch(() => null);
    const fingerprint = connectionFingerprint({ opencodePath: status?.executablePath ?? '', opencodeVersion: status?.version ?? null, provider: primary.provider, model: primary.model, pluginVersion: this.manifest.version });
    const previous = this.connectionCheck;
    const fresh = previous && previous.fingerprint === fingerprint && previous.ok && Date.now() - Date.parse(previous.at) < 7 * 86_400_000;
    if (fresh && !force) { this.notifyConnection(); return; }
    this.connectionCheckRunning = true;
    if (!previous || previous.fingerprint !== fingerprint) this.connectionCheck = null;
    this.notifyConnection();
    try {
      const paths = resolveAgentPaths(this.app);
      const client = new ProviderClient();
      this.connectionCheck = await runConnectionCheck(this.openCodeRuntime, {
        provider: primary.provider, model: primary.model, vaultPath: paths.vaultPath, sessionDir: paths.sessionDir,
        analysisMcpServerPath: paths.analysisMcpServerPath, vaultOnlyTempFiles: this.settings.vaultOnlyTempFiles, pluginVersion: this.manifest.version,
      }, () => client.testConnection(primary.provider, primary.model));
      saveDeviceValue(this.app, CONNECTION_CHECK_KEY, this.connectionCheck);
      if (this.settings.debugLogging) console.debug('[Marginalia] connection check', this.connectionCheck);
    } catch (err) {
      console.warn('[Marginalia] connection check could not run', err);
    } finally {
      this.connectionCheckRunning = false;
      this.notifyConnection();
      if (this.connectionCheckRerun) { this.connectionCheckRerun = false; this.scheduleConnectionCheck('settings'); }
    }
  }
  claudeRuntime = new SubscriptionRuntime('claude', () => ({ path: this.settings.agentRuntime.claudePathOverride || '', model: this.settings.agentRuntime.claudeModel || 'default', effort: this.settings.agentRuntime.claudeEffort || '', apiKey: this.settings.agentRuntime.claudeApiKey || '' }));
  codexRuntime = new SubscriptionRuntime('codex', () => ({ path: this.settings.agentRuntime.codexPathOverride || '', model: this.settings.agentRuntime.codexModel || 'default', effort: this.settings.agentRuntime.codexEffort || '', apiKey: this.settings.agentRuntime.codexApiKey || '' }));
  geminiRuntime = new GeminiRuntime(() => ({ path: this.settings.agentRuntime.geminiPathOverride || '', model: this.settings.agentRuntime.geminiModel || 'default' }));
  /** Nothing to download: talks to the connected AI service directly (agent/builtinRuntime.ts). */
  builtinRuntime = new BuiltinRuntime();
  agentRuntime: AgentRuntime = new RuntimeRouter(() => this.settings.agentRuntime.selectedRuntime === 'claude' ? this.claudeRuntime : this.settings.agentRuntime.selectedRuntime === 'codex' ? this.codexRuntime : this.settings.agentRuntime.selectedRuntime === 'gemini' ? this.geminiRuntime : this.settings.agentRuntime.selectedRuntime === 'builtin' ? this.builtinRuntime : this.openCodeRuntime);

  /**
   * First run only: use the engine this computer already has, so nobody downloads one they
   * don't need. Claude Code or Codex (the person's own plan), then OpenCode, else the built-in
   * engine, which needs only an AI service key. Never overrides a choice the person made.
   */
  private async autoPickRuntime(): Promise<void> {
    const runtime = this.settings.agentRuntime;
    if (this.settings.onboardingCompleted || runtime.runtimeAutoPicked) return;
    let pick: 'opencode' | 'claude' | 'codex' | 'gemini' | 'builtin' = 'builtin';
    for (const [kind, engine] of [['claude', this.claudeRuntime], ['codex', this.codexRuntime]] as const) {
      try {
        const status = await engine.detect();
        if (status.installed && status.executablePath && await subscriptionSignedIn(kind, status.executablePath)) { pick = kind; break; }
      } catch { /* not usable: try the next */ }
    }
    if (pick === 'builtin') {
      try {
        const status = await this.geminiRuntime.detect();
        if (status.installed && status.executablePath && await geminiSignedIn(status.executablePath)) pick = 'gemini';
      } catch { /* try OpenCode next */ }
    }
    if (pick === 'builtin') {
      try { if ((await this.openCodeRuntime.detect()).installed) pick = 'opencode'; } catch { /* built in is always available */ }
    }
    runtime.selectedRuntime = pick;
    runtime.runtimeAutoPicked = true;
    await this.saveSettings();
    this.notifyConnection();
  }

  /** Which full engines this computer has, and whether Claude Code / Codex are signed in (services/engineUpgrade.ts). Never cached: it runs when the person says they installed one. */
  async engineStatuses(): Promise<EngineStatus[]> {
    const runtime = this.settings.agentRuntime;
    const one = async (kind: FullEngine): Promise<EngineStatus> => {
      try {
        const found = kind === 'claude' ? await detectSubscriptionRuntime('claude', runtime.claudePathOverride || '') : kind === 'codex' ? await detectSubscriptionRuntime('codex', runtime.codexPathOverride || '') : kind === 'gemini' ? await detectSubscriptionRuntime('gemini', runtime.geminiPathOverride || '') : await detectOpenCode(runtime.opencodePathOverride, { fresh: true });
        const signedIn = kind !== 'opencode' && found.installed && found.executablePath ? kind === 'gemini' ? await geminiSignedIn(found.executablePath) : await subscriptionSignedIn(kind, found.executablePath) : false;
        return { kind, installed: found.installed, executablePath: found.executablePath, signedIn };
      } catch {
        return { kind, installed: false, executablePath: null, signedIn: false };
      }
    };
    return Promise.all((['claude', 'codex', 'gemini', 'opencode'] as const).map(one));
  }

  /** The chat banner nudges toward a full engine while built-in was picked for the person, not by them. */
  shouldNudgeEngine(): boolean {
    const runtime = this.settings.agentRuntime;
    return runtime.selectedRuntime === 'builtin' && !runtime.runtimeChosenByPerson && nudgeDue(runtime.engineNudgeSnoozedUntil);
  }

  async snoozeEngineNudge(): Promise<void> {
    this.settings.agentRuntime.engineNudgeSnoozedUntil = Date.now() + NUDGE_SNOOZE_DAYS * 86_400_000;
    await this.saveSettings();
    this.notifyConnection();
  }

  async changeChatRuntime(kind: 'opencode' | 'claude' | 'codex' | 'gemini' | 'builtin'): Promise<void> {
    if (kind === (this.settings.agentRuntime.selectedRuntime || 'opencode')) {
      if (!this.settings.agentRuntime.runtimeAutoPicked) {
        this.settings.agentRuntime.runtimeAutoPicked = true;
        await this.saveSettings();
      }
      return;
    }
    const views = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).map(leaf => leaf.view).filter((view): view is MarginaliaView => view instanceof MarginaliaView);
    if (views.some(view => view.isAgentBusy())) throw new Error(i18nT('Wait for active replies to finish before changing the runtime.'));
    this.settings.agentRuntime.selectedRuntime = kind;
    this.settings.agentRuntime.runtimeAutoPicked = true;
    this.settings.agentRuntime.runtimeChosenByPerson = true;
    await this.saveSettings();
    for (const view of views) await view.resetForRuntime();
    this.notifyConnection();
  }
  /** Local log of failed tool calls and agent errors, for "Save error report" (services/errorLog.ts). */
  errorLog = new ErrorLog(() => {
    const adapter = this.app.vault.adapter;
    const base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : '';
    return path.join(base, this.manifest.dir ?? '.obsidian/plugins/marginalia', 'error-log.json');
  });
  /** At most one standalone skill run (reground/summarize-corpus) is tracked as cancellable at a time — enough for "Cancel active skill run" to mean something concrete without a multi-run queue UI this doesn't need yet. */
  activeSkillRun: { cancel: () => void; label: string } | null = null;
  /** "Learn from how I work": kept on this device, not in data.json (services/habitsStore.ts). */
  habits: HabitsState = emptyHabits();
  workFocus: WorkFocus = normalizeWorkFocus(undefined);
  performanceGoals: PerformanceGoals = normalizePerformanceGoals(undefined);

  /** Their role, confirmed by them; null until they answer the role questions. Kept on this device (services/roleProfile.ts). */
  roleProfile: RoleProfile | null = null;
  /** They chose "Not now" on the role questions, so they aren't asked again on every pane open. */
  roleSurveyDeferred = false;

  /** Their own addresses for lanes, confirmed on a daily page; on this device and in the suite profile (services/ownerIdentity.ts). */
  ownerIdentity: OwnerIdentity | null = null;

  async saveOwnerIdentity(value: unknown): Promise<OwnerIdentity | null> {
    this.ownerIdentity = normalizeIdentity(value);
    saveDeviceValue(this.app, OWNER_IDENTITY_KEY, this.ownerIdentity);
    if (this.ownerIdentity) await syncSuiteProfile(this.ownerIdentity).catch(() => false);
    return this.ownerIdentity;
  }

  saveRoleProfile(profile: RoleProfile): void {
    this.roleProfile = normalizeRoleProfile(profile);
    saveDeviceValue(this.app, ROLE_PROFILE_KEY, this.roleProfile);
  }

  deferRoleSurvey(): void {
    this.roleSurveyDeferred = true;
    saveDeviceValue(this.app, ROLE_SURVEY_DEFERRED_KEY, true);
  }

  saveWorkFocus(focus: WorkFocus): void {
    this.workFocus = normalizeWorkFocus(focus);
    saveDeviceValue(this.app, WORK_FOCUS_KEY, this.workFocus);
  }

  savePerformanceGoals(goals: PerformanceGoals): void {
    this.performanceGoals = normalizePerformanceGoals(goals);
    saveDeviceValue(this.app, PERFORMANCE_GOALS_KEY, this.performanceGoals);
  }

  saveHabits(): void {
    saveHabits(this.app, this.habits);
    process.env.MARGINALIA_LEARNING = this.habits.enabled ? '1' : '0';
  }

  /** What Marginalia has learned about the person (agent memory, learn-me): a SQLite file in the vault. */
  aboutMeFile(): string | null {
    const adapter = this.app.vault.adapter;
    return adapter instanceof FileSystemAdapter ? path.join(adapter.getBasePath(), ABOUT_ME_FILE) : null;
  }

  async clearAboutMe(): Promise<number> {
    const file = this.aboutMeFile();
    return file ? (await aboutMeClear(file)).cleared : 0;
  }

  private toolHost: ToolHost | null = null;

  /**
   * Document reading and Marginalia's agent tools on Obsidian's own Node
   * (Electron utility processes), so PDF, Word, Excel and PowerPoint work with
   * no Node.js installed. Without utility processes (very old Obsidian) the
   * installed-Node path stays as before.
   */
  private async startBuiltInNode(pluginDir: string): Promise<void> {
    const api = utilityProcessApi();
    if (!api) return;
    setDocToolsRunner(utilityDocToolsRunner(api));
    const host = new ToolHost(api, path.join(pluginDir, 'marginalia-tool-shim.cjs'), (server, reason, stderrTail) => {
      console.warn(`[Marginalia] tool server ${server} stopped:\n${stderrTail}`);
      this.errorLog.record({ kind: 'runtime_error', tool: server, message: `${reason}\n\nLast lines it printed:\n${stderrTail}` });
    });
    try {
      if (!existsSync(path.join(pluginDir, 'marginalia-tool-shim.cjs'))) throw new Error('marginalia-tool-shim.cjs is missing; build and sync Marginalia.');
      await host.start();
      this.toolHost = host;
      setActiveToolHost(host);
    } catch (err) {
      console.warn('[Marginalia] The built-in tool host did not start; agent tools will need Node.js.', err);
    }
  }

  async onload(): Promise<void> {
    await this.loadSettings();
    // Notices, pop-ups and settings rows read the interface language through t();
    // registered before any view so it updates before views redraw.
    const syncUiLanguage = () => {
      const next = interfaceLanguage(normalizeLanguageSettings(this.settings.language), getLanguage());
      const previous = setUiLanguage(next);
      if (previous !== next) this.relabelInterface(previous, next);
    };
    syncUiLanguage();
    window.addEventListener('marginalia-language-changed', syncUiLanguage);
    this.register(() => window.removeEventListener('marginalia-language-changed', syncUiLanguage));
    this.applyLicense();
    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      // Stop OpenCode servers a previous session left running, before starting any new one.
      setServerRegistryFile(path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'opencode-servers.json'));
      setSqlWasmPath(path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'sql-wasm.wasm'));
      // A store install has only main.js, manifest.json and styles.css: unpack the rest first.
      try {
        const unpacked = await unpackSelfContained(path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia'));
        if (unpacked.unpacked) console.debug(`[Marginalia] Set up ${unpacked.files} bundled files.`);
      } catch (err) {
        console.error('[Marginalia] Could not set up bundled files', err);
        new Notice(i18nT("Marginalia could not finish setting up its files: {0}. Reinstall Marginalia from Community plugins.", (err as Error).message), 15000);
      }
      await this.startBuiltInNode(path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia'));
      await this.autoPickRuntime().catch((err) => console.warn('[Marginalia] Could not pick an engine automatically', err));
      try {
        const stopped = reapLeftoverServers();
        if (stopped) console.debug(`[Marginalia] Stopped ${stopped} OpenCode server(s) left by an earlier session.`);
      } catch (err) {
        console.warn('[Marginalia] Could not check for leftover OpenCode servers', err);
      }
      // Closing the window ends Marginalia before async cleanup can finish.
      this.registerDomEvent(window, 'beforeunload', () => this.openCodeRuntime.stopAllNow());
      if (hasProFeature('shared_folders')) this.startSharedFiles(adapter.getBasePath(), path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia'));
      this.sharedFilesChecked = true;
      const legacyRoot = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'managed-plugins');
      const storage = managedPluginStorage();
      this.managedPlugins = new ManagedPluginManager(storage.claude, {
        cwd: adapter.getBasePath(),
        storage,
        // Obsidian's HTTP transport works across origins in its Electron renderer.
        download: async (url) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            const response = await Promise.race([
              requestUrl({ url, throw: false }),
              new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(i18nT('Marketplace download timed out.'))), 30000); }),
            ]);
            if (response.status < 200 || response.status >= 300) throw new Error(i18nT("Marketplace download returned HTTP {0}.", response.status));
            return new Uint8Array(response.arrayBuffer);
          } finally { if (timer) clearTimeout(timer); }
        },
      });
      try {
        await this.managedPlugins.migrateLegacy(legacyRoot);
        const folders = this.settings.agentPluginFolders ?? [];
        const nextFolders = [...this.managedPlugins.installedRoots, ...folders.filter((dir) => dir !== path.join(legacyRoot, 'installed') && !this.managedPlugins!.installedRoots.includes(dir))];
        if (JSON.stringify(nextFolders) !== JSON.stringify(folders)) {
          this.settings.agentPluginFolders = nextFolders;
          await this.saveSettings();
        }
      } catch (err) {
        this.managedPlugins = null;
        this.managedPluginError = i18nT("Plugin storage migration failed; existing folders were retained. {0}", (err as Error).message);
        new Notice(i18nT(this.managedPluginError), 12000);
      }
      void this.refreshManagedPlugins().catch((err) => new Notice(i18nT("Plugin updates failed: {0}", (err as Error).message), 12000));
      // Plugins that ship inside Marginalia, and plugins built in the vault with the plugin coach.
      const pluginDir = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia');
      setBuiltInPluginFolders([path.join(pluginDir, 'plugins'), path.join(adapter.getBasePath(), i18nT('Marginalia'), i18nT('Plugins'))]);
      setBundledPluginRoots(marginaliaBundledPluginRoots(pluginDir));
      // An expiring GitHub sign-in is renewed before each conversation gathers its connectors. One renewal at a time.
      let renewing: Promise<void> | null = null;
      setGitHubTokenRefresher(() => {
        renewing ??= (async () => {
          let changed = false;
          // Each connection on its own: one host being offline doesn't stop the others.
          for (const connection of githubConnectionsOf(this.settings)) {
            changed = (await renewGitHubSignIn(connection, obsidianHttp).catch(() => false)) || changed;
            changed = (await verifyGitHubToken(connection, obsidianHttp)) || changed;
          }
          if (changed) await this.saveSettings();
        })().finally(() => { renewing = null; });
        return renewing;
      });
      let renewingHosted: Promise<void> | null = null;
      setHostedTokenRefresher(() => {
        renewingHosted ??= (async () => {
          let changed = false;
          for (const connector of this.settings.connectors) {
            if (!connector.signIn?.accessToken) continue;
            changed = (await refreshConnectorSignIn(connector, obsidianHttp)) || changed;
          }
          // The Microsoft account renews the same way; saving republishes it for the tools.
          if (this.settings.microsoftAccount?.signIn?.accessToken) changed = (await refreshConnectorSignIn(this.settings.microsoftAccount, obsidianHttp)) || changed;
          if (changed) await this.saveSettings();
        })().finally(() => { renewingHosted = null; });
        return renewingHosted;
      });
      void this.connectShippedMarketplaces(pluginDir);
      // Stay current while Obsidian is open, not only when a conversation starts.
      this.registerInterval(window.setInterval(() => void this.refreshManagedPlugins().catch(() => undefined), 60 * 60 * 1000));
    }
    this.habits = loadHabits(this.app);
    writeLearningState(this.app, this.habits);
    this.workFocus = normalizeWorkFocus(loadDeviceValue(this.app, WORK_FOCUS_KEY));
    this.performanceGoals = normalizePerformanceGoals(loadDeviceValue(this.app, PERFORMANCE_GOALS_KEY));
    this.roleProfile = normalizeRoleProfile(loadDeviceValue(this.app, ROLE_PROFILE_KEY));
    this.ownerIdentity = normalizeIdentity(loadDeviceValue(this.app, OWNER_IDENTITY_KEY));
    this.roleSurveyDeferred = loadDeviceValue(this.app, ROLE_SURVEY_DEFERRED_KEY) === true;
    // The work-habits summary the agent can read (marginalia_work_habits)
    // lives in this computer's temp folder, never in the vault.
    process.env.MARGINALIA_WORK_HABITS_FILE = workHabitsFilePath(this.app.vault.getName());
    process.env.MARGINALIA_LEARNING = this.habits.enabled ? '1' : '0';
    applyReadingFontClass(this.settings.readingFont);

    this.registerView(VIEW_TYPE_MARGINALIA, (leaf) => new MarginaliaView(leaf, this));
    this.registerObsidianProtocolHandler('marginalia-job', (params) => {
      const allJobs = this.settings.scheduledJobs ?? [];
      const job = jobsAllowedToRun(allJobs, hasProFeature('scheduled_jobs')).find((entry) => entry.id === params.job);
      const vaultPath = (this.app.vault.adapter as FileSystemAdapter).getBasePath();
      if (params.vault !== this.app.vault.getName() || !job?.enabled || !job.systemSchedule || !job.triggerKey || params.key !== job.triggerKey || !systemJobFilePresent(job, this.app.vault.getName(), vaultPath)) return;
      this.app.workspace.onLayoutReady(() => {
        void this.activateView().then(() => {
          const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
          if (view instanceof MarginaliaView) {
            if (jobNeedsRenewal(job, new Date())) new Notice(i18nT("Scheduled job “{0}” has stopped until you renew it. Open Scheduled jobs and choose Renew or Test run.", job.name), 15000);
            else if (!isJobDue(job, new Date())) new Notice(i18nT("Computer schedule reached Marginalia for “{0}”. Use Run now to test the request.", job.name));
            view.checkScheduledJobs(job.id);
          }
        }).catch((error) => new Notice(i18nT("Could not open scheduled job: {0}", (error as Error).message), 10000));
      });
    });
    this.registerObsidianProtocolHandler('marginalia-schedule', (params) => {
      if (params.vault && params.vault !== this.app.vault.getName()) return;
      const frequency = params.frequency as JobFrequency;
      const time = params.time;
      if (!['daily', 'weekdays', 'weekly'].includes(frequency) || !parseJobTime(time ?? '') || !params.prompt?.trim()) {
        new Notice(i18nT('This schedule link needs a request, frequency, and valid time.'), 10000); return;
      }
      const weekday = Number(params.weekday ?? 1);
      if (frequency === 'weekly' && (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)) { new Notice(i18nT('This schedule link needs a valid weekday.')); return; }
      const draft: ScheduledJob = {
        id: `job-${randomUUID().replace(/-/g, '')}`, name: (params.name || i18nT('Scheduled request')).slice(0, 120),
        prompt: params.prompt.slice(0, 4000), frequency, time, weekday, enabled: true,
        systemSchedule: true, triggerKey: randomUUID().replace(/-/g, ''), createdAt: Date.now(),
      };
      this.app.workspace.onLayoutReady(() => {
        void this.activateView().then(() => {
          const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
          if (view instanceof MarginaliaView) view.openScheduledJobs(draft);
        }).catch((error) => new Notice(i18nT("Could not open the schedule: {0}", (error as Error).message), 10000));
      });
    });
    this.registerView(VIEW_TYPE_MARGINALIA_PREVIEW, (leaf) => new MarginaliaPreviewView(leaf, this));
    this.registerView(VIEW_TYPE_MARGINALIA_DOCX, (leaf) => new MarginaliaDocxEditorView(leaf, this));
    // A research tab restored with the layout is filled when it opens.
    this.registerView(VIEW_TYPE_MARGINALIA_RESEARCH, (leaf) => new ResearchView(leaf, (view) => { if (!this.researchOpening) this.openResearch(undefined, view); }));
    // Makes this the view Obsidian opens automatically for any .docx in the
    // vault — clicking one in the file explorer, or a wikilink/path to one
    // anywhere in a note, now opens the editor instead of doing nothing
    // (Obsidian has no built-in handler for this extension).
    this.registerExtensions(['docx'], VIEW_TYPE_MARGINALIA_DOCX);

    this.registerView(VIEW_TYPE_MARGINALIA_SPREADSHEET, (leaf) => new SpreadsheetEditorView(leaf, this));
    // Same reasoning as .docx above — makes the live editor the default
    // click target for .xlsx/.xls instead of the read-only preview panel
    // (still reachable via right-click "Open in preview panel", see
    // view.ts's openSpreadsheetPreview, which is unchanged by this).
    this.registerExtensions(['xlsx', 'xls'], VIEW_TYPE_MARGINALIA_SPREADSHEET);
    this.registerView(VIEW_TYPE_MARGINALIA_PRESENTATION, (leaf) => new PresentationEditorView(leaf, this));
    this.registerExtensions(['pptx'], VIEW_TYPE_MARGINALIA_PRESENTATION);

    addIcon(MARGINALIA_ICON, MARGINALIA_ICON_SVG);
    this.ribbonEl = this.addRibbonIcon(MARGINALIA_ICON, i18nT('Open Marginalia'), () => {
      void this.activateView();
    });

    this.addCommand({
      id: 'check-for-updates', name: i18nT('Check for Marginalia updates'),
      callback: () => { void this.checkForPaidUpdate(true); },
    });
    if (checksPaidUpdates()) {
      this.app.workspace.onLayoutReady(() => { window.setTimeout(() => { void this.checkForPaidUpdate(false); }, 20_000); });
      this.registerInterval(window.setInterval(() => { void this.checkForPaidUpdate(false); }, 6 * 3_600_000));
    }

    this.addCommand({
      id: 'bring-notes-into-obsidian', name: i18nT('Bring my notes into Obsidian'),
      callback: () => { new NoteMoveModal(this.app, this).open(); },
    });
    this.addCommand({
      id: 'organize-my-vault', name: i18nT('Organize my notes and folders'),
      callback: () => { new NoteMoveModal(this.app, this, 'obsidian').open(); },
    });
    this.addCommand({
      id: 'check-my-vault', name: i18nT('Check my vault'),
      callback: () => { new VaultHealthModal(this.app, () => new NoteMoveModal(this.app, this, 'obsidian').open(), () => new MapFolderModal(this.app).open()).open(); },
    });
    this.addCommand({
      id: 'map-a-folder', name: i18nT('Add a Base and Graph map to a folder'),
      callback: () => { new MapFolderModal(this.app).open(); },
    });
    this.addCommand({
      id: 'undo-note-move', name: i18nT('Undo a Marginalia move'),
      callback: () => { new UndoMoveModal(this.app).open(); },
    });

    this.addCommand({
      id: 'compare-models', name: i18nT('Compare models on one task'),
      callback: async () => {
        await this.activateView();
        const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).map((leaf) => leaf.view).find((v): v is MarginaliaView => v instanceof MarginaliaView);
        await view?.openModelComparison();
      },
    });

    this.addCommand({
      id: 'take-the-tour', name: i18nT('Take the Marginalia tour'),
      callback: () => { void this.startTour(); },
    });

    this.addCommand({
      id: 'open-year-notes', name: i18nT('Manager start'),
      callback: () => this.openManagerStart(),
    });

    this.addCommand({
      id: 'open-private-year-notes', name: i18nT('Open private Year Notes'),
      callback: () => {
        if (!hasProFeature('year_notes')) { offerUpgrade(this, 'year_notes'); return; }
        try {
          const modal = new YearNotesPrivateModal(this.app, this.manifest.id);
          this.register(() => modal.close());
          modal.open();
        }
        catch { new Notice(i18nT('Private notes need a desktop vault.')); }
      },
    });

    this.addCommand({
      id: 'open-visual-gallery',
      name: i18nT('Open the visual gallery'),
      callback: () => {
        // Chart patterns with "use when" and the Storytelling with Data rule
        // each follows: the reference Marginalia's own figures mimic.
        void openMarginaliaPreview(this.app, { kind: 'html', html: visualGallery, title: 'Visual gallery' });
      },
    });

    // New Word, Excel and PowerPoint files: blank, or a copy of a template in Marginalia/Templates.
    // The command palette puts them in Marginalia/Documents; the file menu puts them in the folder clicked.
    this.addCommand({ id: 'new-word-draft', name: i18nT('New Word document'), callback: () => newBlankOfficeFile(this, 'docx') });
    this.addCommand({ id: 'new-excel-workbook', name: i18nT('New Excel workbook'), callback: () => newBlankOfficeFile(this, 'xlsx') });
    this.addCommand({ id: 'new-powerpoint-presentation', name: i18nT('New PowerPoint presentation'), callback: () => newBlankOfficeFile(this, 'pptx') });
    this.addCommand({ id: 'new-office-file-from-template', name: i18nT('New file from a template'), callback: () => officeFileFromTemplate(this) });
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (!(file instanceof TFile) && !(file instanceof TFolder)) return;
      const folder = folderFor(file);
      for (const kind of ['docx', 'xlsx', 'pptx'] as const) {
        menu.addItem(item => item.setSection('new').setTitle(i18nT("New {0}", OFFICE_KINDS[kind].label)).setIcon(kind === 'docx' ? 'file-text' : kind === 'xlsx' ? 'sheet' : 'presentation').onClick(() => newBlankOfficeFile(this, kind, folder)));
      }
      menu.addItem(item => item.setSection('new').setTitle(i18nT('New file from a template')).setIcon('copy-plus').onClick(() => officeFileFromTemplate(this, folder)));
    }));

    this.addCommand({
      id: 'open-ai-partner',
      name: i18nT('Open AI Partner'),
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: 'reground-citations',
      name: i18nT('Reground citations in current note'),
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!(file instanceof TFile) || file.extension !== 'md') return false;
        if (checking) return true;
        new Notice(i18nT("Checking citations in \"{0}\"…", file.basename));
        runRegroundCitations(this.app, this.settings, file).catch((err: unknown) => {
          new Notice(i18nT("Reground citations failed: {0}", err instanceof Error ? err.message : String(err)), 8000);
        });
        return true;
      },
    });

    this.addCommand({
      id: 'summarize-corpus',
      name: i18nT('Summarize a folder of documents'),
      callback: () => {
        new CorpusSummarizeInputModal(this.app, ({ folderPath, question }) => {
          // Sticky (timeout 0) — this can run for minutes across up to 25+1
          // model calls; a notice that silently times out after a few
          // seconds would look like nothing is happening, exactly the kind
          // of "is this even working" moment that erodes trust in a long
          // op with no other visible progress surface.
          const notice = new Notice(i18nT("Summarizing \"{0}\"…", folderPath), 0);
          runSummarizeCorpus(this.app, this, folderPath, question, {
            onProgress: (message) => notice.setMessage(message),
            onHandle: (handle) => {
              this.activeSkillRun = { cancel: handle.cancel, label: i18nT("Summarize corpus: {0}", folderPath) };
            },
          })
            .catch((err: unknown) => {
              notice.setMessage(i18nT("Summarize corpus failed: {0}", err instanceof Error ? err.message : String(err)));
            })
            .finally(() => {
              this.activeSkillRun = null;
              setTimeout(() => notice.hide(), 4000);
            });
        }).open();
      },
    });

    this.addCommand({
      id: 'investigate',
      name: i18nT('Investigate a question'),
      callback: () => {
        new InvestigateInputModal(this.app, (question) => {
          const notice = new Notice(i18nT("Investigating \"{0}\"…", question), 0);
          runInvestigate(this.app, this.settings, question, {
            onProgress: (message) => notice.setMessage(message),
            onHandle: (handle) => {
              this.activeSkillRun = { cancel: handle.cancel, label: i18nT("Investigate: {0}", question) };
            },
          })
            .catch((err: unknown) => {
              notice.setMessage(i18nT("Investigate failed: {0}", err instanceof Error ? err.message : String(err)));
            })
            .finally(() => {
              this.activeSkillRun = null;
              setTimeout(() => notice.hide(), 4000);
            });
        }).open();
      },
    });

    this.addCommand({
      id: 'debate',
      name: i18nT('Debate (primary + challenger + adjudicator)'),
      callback: () => {
        new DebateInputModal(this.app, this.settings, ({ task, evidenceContext, roles }) => {
          // Remembered for next time — "agent roles belong to the plugin,
          // model assignment belongs to configuration" means this choice
          // should persist, not be re-picked every run.
          this.settings.modelRoles = roles;
          void this.saveSettings();

          const notice = new Notice(i18nT("Debating \"{0}\"…", task), 0);
          runDebate(this.app, this.settings, task, evidenceContext, roles, {
            onProgress: (message) => notice.setMessage(message),
            onHandle: (handle) => {
              this.activeSkillRun = { cancel: handle.cancel, label: i18nT("Debate: {0}", task) };
            },
          })
            .catch((err: unknown) => {
              notice.setMessage(i18nT("Debate failed: {0}", err instanceof Error ? err.message : String(err)));
            })
            .finally(() => {
              this.activeSkillRun = null;
              setTimeout(() => notice.hide(), 4000);
            });
        }).open();
      },
    });

    this.addCommand({
      id: 'save-error-report',
      name: i18nT('Save error report'),
      callback: async () => {
        await this.activateView();
        const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
        if (view instanceof MarginaliaView) await view.saveErrorReport();
      },
    });

    for (const [task, label] of [['report', i18nT('Create a productivity report')], ['document', i18nT('Create a document')], ['skill', i18nT('Make a reusable skill')]] as const) {
      this.addCommand({
        id: `create-${task}`,
        name: label,
        callback: async () => {
          await this.activateView();
          const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
          if (view instanceof MarginaliaView) view.openWorkProduct(task);
        },
      });
    }

    this.addCommand({
      id: 'so-what-practice',
      name: i18nT('Practice the so what'),
      callback: async () => {
        await this.activateView();
        const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
        if (view instanceof MarginaliaView) view.openSoWhatPractice();
      },
    });

    this.addCommand({
      id: 'email-catch-up',
      name: i18nT('Catch up on email'),
      callback: async () => {
        await this.activateView();
        const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
        if (view instanceof MarginaliaView) view.openEmailCatchUp();
      },
    });

    this.addCommand({
      id: 'cancel-skill-run',
      name: i18nT('Cancel active skill run'),
      checkCallback: (checking) => {
        if (!this.activeSkillRun) return false;
        if (checking) return true;
        new Notice(i18nT("Cancelling: {0}", this.activeSkillRun.label));
        this.activeSkillRun.cancel();
        return true;
      },
    });

    this.addCommand({
      id: 'agentic-research',
      name: i18nT('Agentic research'),
      callback: () => this.openResearch(),
    });
    this.settingTab = new MarginaliaSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);
    this.startWorkTips();
    // As soon as OpenCode and a provider are set up, prove they talk before anyone types.
    this.app.workspace.onLayoutReady(() => this.scheduleConnectionCheck('startup'));
    // Clear scratch files earlier sessions left behind (a reload, a crash, a closed Obsidian), then say so.
    this.app.workspace.onLayoutReady(() => window.setTimeout(() => this.clearLeftoverScratch(), 5000));
    // Full-window layout: a chat an older layout left in the sidebar moves to the main area, before any reply runs.
    this.app.workspace.onLayoutReady(() => {
      if ((this.settings.chatPlacement ?? DEFAULT_CHAT_PLACEMENT) === 'full') void moveChatToMainArea(this.app, VIEW_TYPE_MARGINALIA);
      // The chat stays in view: a document or page opened into the chat's own tab group by
      // anything outside Marginalia (a link, the quick switcher, a new tab) moves beside it.
      let moving = false;
      let queued = false;
      const keepClear = async () => {
        if (moving) { queued = true; return; }
        if ((this.settings.chatPlacement ?? DEFAULT_CHAT_PLACEMENT) !== 'full') return;
        moving = true;
        try { await keepChatGroupClear(this.app, VIEW_TYPE_MARGINALIA); }
        catch (error) { console.warn('Marginalia: could not move a tab beside the chat', error); }
        finally { moving = false; }
        if (queued) { queued = false; void keepClear(); }
      };
      // One chat pane: extra chat tabs an older layout restored (nothing is running yet at startup)
      // close, keeping the one in view. Their conversations stay in the list.
      // Runs after the restored tabs have loaded; each chat checks it is idle and out of sight.
      window.setTimeout(() => {
        void keepClear().then(() => {
          for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)) {
            if (this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).length < 2) break;
            const view = leaf.view as { retireIfHidden?: () => boolean };
            if (typeof view.retireIfHidden === 'function') view.retireIfHidden();
            else if ((leaf as WorkspaceLeaf & { isDeferred?: boolean }).isDeferred) leaf.detach();
          }
        });
      }, 1500);
      // Preview content is not kept between sessions, so tabs restored from the saved layout would open blank.
      for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA_PREVIEW)) {
        if (!(leaf.view instanceof MarginaliaPreviewView && leaf.view.hasContent())) leaf.detach();
      }
      this.registerEvent(this.app.workspace.on('layout-change', () => void keepClear()));
      void keepClear();
    });
  }

  private startWorkTips(): void {
    const schedule=new WorkTipSchedule(Date.now());
    let lastActivityAt=Date.now(),lastInputAt=Date.now();
    this.registerDomEvent(document,'pointerdown',()=>{lastActivityAt=Date.now();});
    this.registerDomEvent(document,'wheel',()=>{lastActivityAt=Date.now();},{passive:true});
    this.registerDomEvent(document,'keydown',()=>{lastActivityAt=Date.now();lastInputAt=lastActivityAt;});
    const workActivity=(event:Event)=>{lastActivityAt=Date.now();if((event as CustomEvent<{typing?:boolean}>).detail?.typing)lastInputAt=lastActivityAt;};
    window.addEventListener('marginalia:work-activity',workActivity);
    this.register(()=>window.removeEventListener('marginalia:work-activity',workActivity));
    this.registerInterval(window.setInterval(()=>{
      const views=this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).map(leaf=>leaf.view).filter((view):view is MarginaliaView=>view instanceof MarginaliaView);
      const active=this.app.workspace.getActiveViewOfType(View);
      const context={active:document.visibilityState==='visible'&&document.hasFocus()&&!!active?.getViewType().startsWith('marginalia'),busy:!!this.activeSkillRun||views.some(view=>view.isAgentBusy()),obstructed:views.some(view=>view.hasPendingApprovals())||!!document.querySelector('.modal-container, .notice'),lastActivityAt,lastInputAt,chat:(active instanceof MarginaliaView?active:views[0])?.workTipContext()};
      const preferences=this.settings.workTips??{enabled:true},now=Date.now(),tip=schedule.poll(now,context,preferences);
      if(!tip)return;
      const notice=showWorkTip(tip,()=>{this.settings.workTips={...this.settings.workTips,enabled:false};void this.saveSettings().catch(error=>console.warn('Could not save work-tip preference',error));});
      this.register(()=>notice.hide());
      this.settings.workTips=schedule.shown(now,tip,preferences,context);
      void this.saveSettings().catch(error=>console.warn('Could not save work-tip timing',error));
    },30_000));
  }

  /** Pro and Team update notice; at most one look a day unless asked (services/paidUpdates.ts). */
  async checkForPaidUpdate(manual: boolean): Promise<void> {
    await checkPaidUpdate({ settings: this.settings, save: () => this.saveSettings(), installedVersion: this.manifest.version, manual });
  }

  private researchServicePromise?: Promise<ResearchService>;
  private researchStatusEl?: HTMLElement;
  private researchWatched = new Set<string>();
  private researchLastThread?: string;

  private researchOpening = false;

  /** Opens research in its tab beside the chat (one tab, reused), like a Word document. */
  private openResearch(openThread?: string, target?: ResearchView): void {
    // Free opens it too: the engine runs one round and the start of the second (FREE_RESEARCH_LIMIT_REASON).
    this.researchServicePromise ??= createResearchService(this.app, this.settings);
    void (async () => {
      const service = await this.researchServicePromise!;
      let view = target;
      if (!view) {
        let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA_RESEARCH)[0];
        if (!leaf) {
          leaf = newWorkAreaLeaf(this.app, VIEW_TYPE_MARGINALIA);
          this.researchOpening = true;
          try { await leaf.setViewState({ type: VIEW_TYPE_MARGINALIA_RESEARCH, active: true }); }
          finally { this.researchOpening = false; }
        }
        await this.app.workspace.revealLeaf(leaf);
        view = leaf.view instanceof ResearchView ? leaf.view : undefined;
      }
      view?.show(service, this.settings, {
        startInBackground: (thread) => this.startResearchInBackground(service, thread),
        saveSettings: () => this.saveSettings(),
        showForum: (topic) => { const chat = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).map(l => l.view).find((v): v is MarginaliaView => v instanceof MarginaliaView); if (chat) void chat.showConversationForum('preview', topic); else new Notice(i18nT('Open the chat, then choose More → Show research forum.')); },
        openThread,
      });
    })().catch(err => {
      this.researchServicePromise = undefined;
      new Notice(i18nT("Research could not open: {0}", err instanceof Error ? err.message : String(err)));
    });
  }

  /** Research runs inside the plugin, not the window; the status bar shows it and says when it ends. */
  private startResearchInBackground(service: ResearchService, thread: string): void {
    void service.engine.start(thread).catch(err => new Notice(i18nT("Research stopped: {0}", err instanceof Error ? err.message : String(err))));
    this.researchLastThread = thread;
    new Notice(i18nT('Research is running in the background. Click "Research" in the status bar to watch it.'));
    if (!this.researchStatusEl) {
      this.researchStatusEl = this.addStatusBarItem();
      this.researchStatusEl.addClass('mod-clickable');
      this.researchStatusEl.onclick = () => this.openResearch(this.researchLastThread);
      this.registerInterval(window.setInterval(() => this.updateResearchStatus(service), 3000));
    }
    this.updateResearchStatus(service);
  }

  private updateResearchStatus(service: ResearchService): void {
    const running = new Set(service.engine.runningThreads());
    for (const id of running) this.researchWatched.add(id);
    for (const id of [...this.researchWatched]) {
      if (running.has(id)) continue;
      this.researchWatched.delete(id);
      const t = service.forum.thread(id);
      this.researchLastThread = id;
      const outcome = t.outcome.toLowerCase().replace(/_/g, ' ');
      if (t.status === 'paused' && t.stopReason === FREE_RESEARCH_LIMIT_REASON) { new Notice(i18nT('Research paused after one round and the start of the second.'), 8000); offerUpgrade(this, 'research_deep'); continue; }
      new Notice(i18nT("Research {0}: {1} ({2}). Click \"Research\" in the status bar to read it.", t.status === 'failed' ? i18nT("stopped with a problem") : 'finished', t.question.slice(0, 60), outcome), 10000);
    }
    const el = this.researchStatusEl;
    if (!el) return;
    if (running.size) {
      const t = service.forum.thread([...running][0]);
      el.setText(running.size > 1 ? i18nT("Research: {0} running", running.size) : i18nT("Research: round {0}, {1}", t.round, t.phase));
    } else {
      el.setText(this.researchLastThread ? i18nT('Research: done') : '');
    }
    el.setAttr('aria-label', i18nT('Open agentic research'));
  }

  /** The plugin's scratch folder (agent/vaultTemp.ts vaultTempRoot), without creating it. */
  private scratchFolder(): string | undefined {
    const adapter = this.app.vault.adapter;
    return adapter instanceof FileSystemAdapter ? path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'tmp') : undefined;
  }

  /** At startup: anything Marginalia left over 2 hours ago, plus what the last unload cleared, in one notice. */
  private clearLeftoverScratch(): void {
    try {
      const now = sweepScratch({ pluginTmp: this.scratchFolder(), osTmp: os.tmpdir() });
      const before = loadDeviceValue(this.app, SCRATCH_SWEEP_KEY) as SweepResult | undefined;
      saveDeviceValue(this.app, SCRATCH_SWEEP_KEY, null);
      const total: SweepResult = { removed: now.removed + (before?.removed ?? 0), bytes: now.bytes + (before?.bytes ?? 0), failed: now.failed + (before?.failed ?? 0) };
      const text = sweepNotice(total);
      if (text) new Notice(i18nT(text), 8000);
    } catch (err) { console.warn('[marginalia] could not clear leftover scratch files', err); }
  }

  onunload(): void {
    delete process.env[MANAGED_WORD_TEMPLATE_ENV];
    setActivePolicy(null);
    void this.sharedFiles?.dispose();
    void this.researchServicePromise?.then(service => service.dispose()).catch(err => console.warn('Research shutdown failed', err));
    // Views are torn down by Obsidian automatically. The one thing that
    // isn't: any live agent child process a session spawned — kill it here
    // so disabling/reloading the plugin never leaves an orphan. Both
    // runtimes are disposed regardless of which one is currently active.
    this.claudeRuntime.stopAllNow();
    this.codexRuntime.stopAllNow();
    void this.claudeRuntime.disposeAll();
    void this.codexRuntime.disposeAll();
    void this.piRuntime.disposeAll();
    // Synchronous first: when Obsidian quits, the async dispose below may never finish.
    this.openCodeRuntime.stopAllNow();
    void this.openCodeRuntime.disposeAll();
    this.builtinRuntime.stopAllNow();
    // Every runtime is stopped: this session's scratch folder can go now (a reload would otherwise
    // leave it for two hours). Shared system-temp items keep the age rule. Reported at next start.
    try {
      const own = sweepScratch({ pluginTmp: this.scratchFolder(), minAgeMs: 0 });
      const shared = sweepScratch({ osTmp: os.tmpdir() });
      const cleared: SweepResult = { removed: own.removed + shared.removed, bytes: own.bytes + shared.bytes, failed: own.failed + shared.failed };
      if (cleared.removed) saveDeviceValue(this.app, SCRATCH_SWEEP_KEY, cleared);
    } catch { /* never block unloading */ }
    void this.signedInGateway?.close();
    this.signedInGateway = null;
    // Every runtime is stopped, so no tool needs its key file any more.
    this.removeToolKeyFiles();
    // After the runtimes: their hosted tool servers stop with the host.
    this.toolHost?.stop();
    setActiveToolHost(null);
    setDocToolsRunner(null);
    document.body.classList.remove(
      'marginalia-reading-font-roboto-slab',
      'marginalia-reading-font-bookerly',
      'marginalia-reading-font-anthropic-sans',
    );
  }

  /** Copies the sample files into the vault and opens a chat that walks a new person through them. */
  async startTour(): Promise<void> {
    try {
      await writeTourSamples(this.app);
    } catch (error) {
      new Notice(i18nT('Could not copy the tour sample files: {0}', error instanceof Error ? error.message : String(error)), 10000);
      return;
    }
    await this.activateView();
    const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA).map((leaf) => leaf.view).find((v): v is MarginaliaView => v instanceof MarginaliaView);
    if (!view) { new Notice(i18nT('Open Marginalia first, then run the tour again.'), 8000); return; }
    view.sendManagerRequest(tourInstructions(), i18nT('Take the Marginalia tour'));
  }

  openManagerStart(): void {
    if (!hasProFeature('manager_tools')) { offerUpgrade(this, 'manager_tools'); return; }
    const modal = new ManagerStartModal(this.app, {
      pinned: !!this.settings.managerShortcutPinned,
      onPinChange: async (pinned: boolean) => {
        const previous = this.settings.managerShortcutPinned;
        this.settings.managerShortcutPinned = pinned;
        try { await this.saveSettings(); }
        catch (error) { this.settings.managerShortcutPinned = previous; throw error; }
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)) {
          leaf.view.containerEl.querySelectorAll<HTMLElement>('.marginalia-manager-shortcut').forEach(button => { button.hidden = !pinned; });
        }
      },
      onToday: (person?: string) => this.startManagerTask('today', person),
      onOneOnOne: (person?: string) => this.startManagerTask('one-on-one', person),
      onCapture: (person?: string) => this.openPeopleRecord(person, true),
      onReview: (person?: string) => this.startManagerTask('review', person),
      onLookback: (person?: string) => this.startManagerTask('lookback', person),
    });
    this.register(() => modal.close()); modal.open();
  }

  /** A person the manager saved a note about joins their team list (Settings, Team list note), creating it when unset. */
  async addPersonToTeam(name: string): Promise<void> {
    if (!hasProFeature('manager_tools')) return;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter) || /^(team|project|award):/i.test(name)) return;
    const config = normalizeTeamConfig(this.settings.team);
    const added = await addToRoster(adapter.getBasePath(), config, name);
    if (!added) return;
    if (!config.rosterNote) { this.settings.team = {...config, rosterNote: DEFAULT_ROSTER_NOTE}; await this.saveSettings(); }
    new Notice(i18nT("Added {0} to your team list ({1}).", name.trim(), added));
  }

  openPeopleRecord(person?: string, captureOnly = false): void {
    if (!hasProFeature('year_notes')) { offerUpgrade(this, 'year_notes'); return; }
    const modal = new YearNotesModal(this.app, this.manifest.id, {subject: person, captureOnly, teamConfig: this.settings.team, onPersonSaved: (name: string) => {void this.addPersonToTeam(name).catch(error => new Notice(i18nT((error as Error).message)));}, onLookback: (subject?: string) => {void this.startManagerTask('lookback', subject).catch(error => new Notice(i18nT((error as Error).message)));}});
    this.register(() => modal.close()); modal.open();
  }

  private async startManagerTask(intent: ManagerIntent | 'lookback', person?: string): Promise<void> {
    if (!hasProFeature('manager_tools')) { offerUpgrade(this, 'manager_tools'); return; }
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const request = intent === 'lookback' ? buildManagerLookbackRequest({today, person}) : buildManagerRequest(intent, {today, person});
    await this.activateView();
    const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0]?.view;
    if (!(view instanceof MarginaliaView)) throw new Error(i18nT('Open a Marginalia chat, then choose the manager task again.'));
    view.sendManagerRequest(request.instructions, request.shown);
  }

  /** Moves text already on screen to the new interface language without a restart. */
  private relabelInterface(from: Language, to: Language): void {
    const viewTypes = new Set([VIEW_TYPE_MARGINALIA, VIEW_TYPE_MARGINALIA_PREVIEW, VIEW_TYPE_MARGINALIA_DOCX, VIEW_TYPE_MARGINALIA_SPREADSHEET, VIEW_TYPE_MARGINALIA_PRESENTATION]);
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!viewTypes.has(leaf.view.getViewType())) return;
      relabel(leaf.view.containerEl, from, to);
      (leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.();
    });
    document.querySelectorAll<HTMLElement>('.modal-container').forEach((modal) => { if (modal.querySelector('[class*="marginalia"]')) relabel(modal, from, to); });
    if (this.ribbonEl) relabel(this.ribbonEl, from, to);
    const commands = (this.app as unknown as { commands?: { commands?: Record<string, { name: string }> } }).commands?.commands ?? {};
    for (const [id, command] of Object.entries(commands)) {
      if (!id.startsWith(`${this.manifest.id}:`)) continue;
      const split = command.name.indexOf(': ');
      const prefix = split >= 0 ? command.name.slice(0, split + 2) : '';
      const next = translateShown(command.name.slice(prefix.length), from, to);
      if (next !== null) command.name = prefix + next;
    }
  }

  async activateView(): Promise<void> {
    await openChatLeaf(this.app, VIEW_TYPE_MARGINALIA, this.settings.chatPlacement ?? DEFAULT_CHAT_PLACEMENT);
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<MarginaliaSettings> | null);
    this.settings.language = migrateLanguageSettings(this.settings.language);
    // The third-party connector hub was removed; drop a connector saved for it, with its sign-in.
    if (Array.isArray(this.settings.connectors)) this.settings.connectors = this.settings.connectors.filter((connector) => !/^https?:\/\/mcp\.pipedream\.(net|com)\b/i.test(connector.url ?? ''));
    if (this.settings.team?.peopleNotesStore === undefined) {
      this.settings.team = {...this.settings.team, peopleNotesStore: 'year-notes'};
      await this.saveData(this.settings);
    }
    this.settings.agentRuntime = { ...DEFAULT_SETTINGS.agentRuntime, ...this.settings.agentRuntime };
    const vaultPath = (this.app.vault.adapter as FileSystemAdapter).getBasePath?.();
    const hidden = vaultPath ? loadedHiddenLocations(this.settings.privatePaths, this.settings.ignoredDrives, vaultPath) : { privatePaths: [], ignoredDrives: [] };
    this.settings.privatePaths = hidden.privatePaths;
    this.settings.ignoredDrives = hidden.ignoredDrives;
    if (vaultPath) {
      const initializeIgnoredDrives = !this.settings.ignoredDrivesInitialized;
      if (initializeIgnoredDrives) this.settings.ignoredDrivesInitialized = true;
      if (initializeIgnoredDrives) await this.saveData(this.settings);
    }
    this.settings.savedOutsideDestinations = cleanOutsideDestinations(this.settings.savedOutsideDestinations);
    if (!Object.prototype.hasOwnProperty.call(WORK_FORMATS, this.settings.preferredWorkFormat ?? '')) this.settings.preferredWorkFormat = 'docx';
    if (!isVisualStyle(this.settings.preferredVisualStyle)) this.settings.preferredVisualStyle = DEFAULT_VISUAL_STYLE;
    // The Design picker's choice; an install from before it starts from its saved style.
    if (!this.settings.preferredDesign || !isEditorialChoice(this.settings.preferredDesign.profile)) this.settings.preferredDesign = { profile: profileForStyle(this.settings.preferredVisualStyle) };
    // Usage counts live on this device, not in data.json (which Sync,
    // iCloud or a shared vault would copy). Counts already in data.json
    // from older versions are kept and move to the device on next save.
    const savedCheck = loadDeviceValue(this.app, CONNECTION_CHECK_KEY) as ConnectionCheckResult | null;
    if (savedCheck && typeof savedCheck === 'object' && Array.isArray(savedCheck.steps)) this.connectionCheck = savedCheck;
    this.connectionInputsKey = this.connectionInputs();
    const deviceBuckets = loadDeviceValue(this.app, USAGE_COUNTS_KEY) as AnalyticsDayBucket[] | null;
    if (Array.isArray(deviceBuckets) && this.settings.analytics) this.settings.analytics.buckets = deviceBuckets;
    else if (Array.isArray(deviceBuckets)) this.settings.analytics = { enabled: true, startedAt: null, buckets: deviceBuckets };
    normalizeAnalytics(this.settings);
    // One GitHub connection became a list; the old one moves in unchanged.
    if (migrateGitHubConnections(this.settings, () => randomUUID())) await this.saveData(this.settings).catch(() => undefined);
    // Older Claude runs saved a tool's whole input as an "Always allow" rule; those never match again and only grow data.json.
    // Each job's own approvals are cleaned the same way; jobs saved before renewal existed get their 30 days from now.
    const jobs = cleanScheduledJobs(this.settings.scheduledJobs);
    if (JSON.stringify(jobs) !== JSON.stringify(this.settings.scheduledJobs ?? [])) {
      this.settings.scheduledJobs = jobs;
      await this.saveData(this.settings).catch(() => undefined);
    }
    const approvals = cleanStandingApprovals(this.settings.savedPermissionApprovals);
    if (JSON.stringify(approvals) !== JSON.stringify(this.settings.savedPermissionApprovals ?? [])) {
      this.settings.savedPermissionApprovals = approvals;
      await this.saveData(this.settings).catch(() => undefined);
    }
    // Keys saved unlocked by an older version: lock them now.
    if (this.lastSecretReport.plain && this.secretCipher) await this.saveData(this.settings).catch(() => undefined);
    if (this.lastSecretReport.unreadable) {
      const n = this.lastSecretReport.unreadable;
      new Notice(i18nT("{0} saved {1} locked on another computer, or this computer’s keychain didn’t open {2}. Sign in again, or enter {3} again, in Marginalia Settings.", n, n === 1 ? i18nT("key or sign-in was") : i18nT("keys or sign-ins were"), n === 1 ? 'it' : 'them', n === 1 ? 'it' : 'them'), 15000);
    }
    this.publishTeamConfig();
    this.publishImageConfig();
    this.publishTranscriptionConfig();
    this.publishPrivateToolConfigs();
    this.publishWebSearchConfig();
    this.publishBrowserConfig();
    void this.startSignedInBrowser();
    void this.publishNetworkConfig();
    this.publishSharedConfig();
    this.publishReadGrants();
  }

  /** The files agent tools read keys from exist only while Marginalia runs: removed on close, written again on start. */
  private removeToolKeyFiles(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const dir = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia');
    for (const name of TOOL_KEY_FILES) {
      try { const file = path.join(dir, name); if (existsSync(file)) unlinkSync(file); } catch { /* never block unloading */ }
    }
  }

  /**
   * Saved "Always allow in this vault" read approvals, for the analysis
   * tools (readGrants.ts). Rewritten on every save, so adding or removing
   * one in Settings applies on the analysis tools' next call.
   */
  publishReadGrants(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    try {
      syncVaultGrants(path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia'), this.settings.savedPermissionApprovals ?? []);
    } catch (err) {
      console.warn('[marginalia] could not share saved folder approvals with the analysis tools', err);
    }
  }

  /** Shared drive folder: status line, notices, leases and the Shared files window (ui/sharedFiles.ts). */
  sharedFiles?: SharedFilesController;
  private sharedFilesStarted = false;
  /** Set once onload has run the shared-folder start check, so a key pasted later can start it without a restart. */
  private sharedFilesChecked = false;
  private startSharedFiles(vaultRoot: string, pluginDir: string): void {
    if (this.sharedFilesStarted) return;
    this.sharedFilesStarted = true;
    const controller = new SharedFilesController(this.app, () => this.settings.shared, pluginDir, vaultRoot, this.addStatusBarItem());
    this.sharedFiles = controller;
    const refresh = (notify: boolean) => void controller.refreshActive(notify);
    this.registerEvent(this.app.workspace.on('file-open', () => refresh(true)));
    this.registerDomEvent(window, 'focus', () => refresh(true));
    let pending: number | undefined;
    this.registerEvent(this.app.vault.on('modify', (file) => {
      if (file.path !== this.app.workspace.getActiveFile()?.path) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(() => refresh(false), 1500);
    }));
    // Shared drives send no change events; check the open file every minute (this also renews its lease).
    this.registerInterval(window.setInterval(() => refresh(true), 60_000));
    this.app.workspace.onLayoutReady(() => refresh(true));
    this.addCommand({ id: 'shared-files', name: i18nT('Shared files: check the shared folder'), callback: () => { if (!hasProFeature('shared_folders')) { offerUpgrade(this, 'shared_folders'); return; } controller.openAll(); } });
    for (const [id, name, action] of [['shared-publish', i18nT('Shared files: publish this file'), 'publish'], ['shared-get', i18nT('Shared files: get the latest shared version'), 'get'], ['shared-merge', i18nT('Shared files: merge the shared changes into this file'), 'merge'], ['shared-keep-both', i18nT('Shared files: keep both versions of this file'), 'keepBoth']] as const) {
      this.addCommand({
        id, name,
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveFile();
          const rel = file ? controller.shared()?.relFromVault(file.path) : null;
          if (!rel || !hasProFeature('shared_folders')) return false;
          if (!checking) void controller.run(rel, action);
          return true;
        },
      });
    }
  }

  /**
   * The image model for generate_image, in a private file inside the plugin
   * folder (agents cannot read it); the tool server gets only its path.
   */
  /** The shared folder for the read-only shared_files tool (agent/sharedFilesTool.ts); paths only, no secrets. */
  publishSharedConfig(): void {
    const adapter = this.app.vault.adapter;
    const shared = this.settings.shared;
    if (!hasProFeature('shared_folders') || !(adapter instanceof FileSystemAdapter) || !shared?.shareRoot || !shared.vaultFolder) { delete process.env[SHARED_CONFIG_ENV]; return; }
    process.env[SHARED_CONFIG_ENV] = JSON.stringify({ ...shared, stateDir: path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia') });
  }

  /** Checks the saved license key offline and tells the tool servers which paid features are on. */
  applyLicense(): LicenseStatus {
    const { status, lastSeen } = applyLicense(this.settings.licenseKey, this.settings.licenseLastSeen);
    if (lastSeen !== this.settings.licenseLastSeen) {
      this.settings.licenseLastSeen = lastSeen;
      void this.saveData(this.settings);
    }
    // Skills that need a Pro or Manage/Team key appear only with that key.
    setSkillEntitlement({ pro: hasProFeature('research_deep'), manager: hasProFeature('manager_tools') });
    // The organization policy is a Pro feature: a license change turns it on or off.
    this.applyAdminPolicy();
    // A Team key pasted while Obsidian is open turns shared folders on now, not at the next restart.
    if (this.sharedFilesChecked && hasProFeature('shared_folders') && !this.sharedFilesStarted) {
      const adapter = this.app.vault.adapter;
      if (adapter instanceof FileSystemAdapter) this.startSharedFiles(adapter.getBasePath(), path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia'));
    }
    return status;
  }

  /** What the organization policy file says and did (services/adminPolicy.ts); Settings shows it. */
  policyLoad: PolicyLoad = { policy: null, file: '', problems: [] };
  policyEffect: PolicyEffect = { changed: [] };

  /**
   * Reads the organization policy and applies it to settings in place. Its restrictions apply in every
   * edition, so installing Free can't get around IT's locks; the required Word template and writing
   * guide shape work output and need Pro (organizationPolicyFor in services/adminPolicy.ts).
   */
  applyAdminPolicy(reload = true): void {
    if (reload) this.policyLoad = loadPolicy();
    const policy = organizationPolicyFor(this.policyLoad.policy, hasProFeature('admin_policy'));
    setActivePolicy(policy);
    if (policy?.invalidWordTemplate) process.env[MANAGED_WORD_TEMPLATE_ENV] = '<invalid policy path>';
    else if (policy?.requiredWordTemplate) process.env[MANAGED_WORD_TEMPLATE_ENV] = policy.requiredWordTemplate;
    else delete process.env[MANAGED_WORD_TEMPLATE_ENV];
    this.policyEffect = applyPolicy(this.settings, policy);
  }

  publishImageConfig(): void {
    const adapter = this.app.vault.adapter;
    const image = this.settings.imageGeneration;
    const provider = image?.providerId ? this.settings.providers.find((p) => p.id === image.providerId) : undefined;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const file = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'image-provider.json');
    try {
      if (!image?.model || !provider || !canOfferImageGenerationProvider(provider)) {
        delete process.env[IMAGE_CONFIG_ENV];
        if (existsSync(file)) unlinkSync(file);
        return;
      }
      writeFileSync(file, JSON.stringify({ baseUrl: provider.baseUrl, apiKey: provider.apiKey, model: image.model, ...(image.size ? { size: image.size } : {}) }), { mode: 0o600 });
      process.env[IMAGE_CONFIG_ENV] = file;
    } catch (err) {
      console.warn('[marginalia] could not save the image generation setting for the tools', err);
    }
  }

  /** The speech-to-text model for transcribe_audio, in a private file like the image one (agent/audioTranscription.ts). */
  publishTranscriptionConfig(): void {
    const adapter = this.app.vault.adapter;
    const choice = this.settings.transcription;
    const provider = choice?.providerId ? this.settings.providers.find((p) => p.id === choice.providerId) : undefined;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const file = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'transcription-provider.json');
    try {
      if (!choice?.model || !provider?.baseUrl) {
        delete process.env[TRANSCRIPTION_CONFIG_ENV];
        if (existsSync(file)) unlinkSync(file);
        return;
      }
      writeFileSync(file, JSON.stringify({ baseUrl: provider.baseUrl, apiKey: provider.apiKey, model: choice.model, ...(choice.language ? { language: choice.language } : {}) }), { mode: 0o600 });
      process.env[TRANSCRIPTION_CONFIG_ENV] = file;
    } catch (err) {
      console.warn('[marginalia] could not save the transcription setting for the tools', err);
    }
  }

  /**
   * Mail app passwords and research keys for the tool server, each in a private file in the
   * plugin folder (agents cannot read it: protectedPaths.ts PRIVATE_PLUGIN_FILES). Only the
   * file path reaches the tool server's environment; the secrets never enter a prompt or argument.
   */
  publishPrivateToolConfigs(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const dir = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia');
    const publish = (env: string, name: string, content: object | null) => {
      const file = path.join(dir, name);
      try {
        if (!content) { delete process.env[env]; if (existsSync(file)) unlinkSync(file); return; }
        writeFileSync(file, JSON.stringify(content), { mode: 0o600 });
        process.env[env] = file;
      } catch (err) { console.warn(`[marginalia] could not save ${name} for the tools`, err); }
    };
    // Built-in email is part of connectors, a Pro feature in the free edition.
    const accounts = (this.settings.mailAccounts ?? []).filter((a) => a.host && a.username && a.password);
    publish(MAIL_CONFIG_ENV, 'mail-accounts.json', accounts.length ? { accounts } : null);
    publish(MICROSOFT_CONFIG_ENV, 'microsoft-account.json', microsoftToolConfig(this.settings.microsoftAccount));
    const keys = this.settings.researchKeys ?? {};
    publish(RESEARCH_KEYS_ENV, 'research-keys.json', Object.values(keys).some((v) => typeof v === 'string' && v.trim()) ? keys : null);
  }

  /** The environment before Marginalia set any proxy or certificate variable, so turning a setting off restores it. */
  private readonly originalNetworkEnv = snapshotNetworkEnv();
  /** The last trust-store and proxy reading; refreshed by Detect again in Settings. */
  networkDetection?: { proxy: ProxyDetection; certificates: CertificateDetection; at: number };
  private networkPublish?: Promise<void>;

  /**
   * Proxy and certificates for every Node request: the built-in engine and the tool server
   * read MARGINALIA_NETWORK (network.ts); OpenCode, Claude Code, Codex and Python inherit the
   * standard variables (HTTPS_PROXY, NODE_EXTRA_CA_CERTS, SSL_CERT_FILE and others).
   * The trust store is read in the background, so startup never waits on it.
   */
  publishNetworkConfig(redetect = false): Promise<void> {
    const run = async () => {
      const adapter = this.app.vault.adapter;
      const settings = networkSettings(this.settings.network);
      const needsDetection = settings.useSystemCertificates || settings.proxyMode === 'system';
      if (needsDetection && (redetect || !this.networkDetection)) {
        const [proxy, certificates] = await Promise.all([
          detectSystemProxy(this.originalNetworkEnv),
          settings.useSystemCertificates ? detectSystemCertificates(process.platform, this.originalNetworkEnv) : Promise.resolve({ certificates: [], sources: [], problems: [] }),
        ]);
        this.networkDetection = { proxy, certificates, at: Date.now() };
      }
      const extra: string[] = [];
      if (settings.useSystemCertificates) extra.push(...(this.networkDetection?.certificates.certificates ?? []).map((c) => c.pem));
      if (settings.extraCertificateFile.trim()) {
        try { extra.push(...splitPems(readFileSync(settings.extraCertificateFile.trim(), 'utf8'))); }
        catch (err) { console.warn('[marginalia] could not read the certificate file chosen in Settings', err); }
      }
      let extraCaFile: string | undefined;
      let bundleFile: string | undefined;
      if (adapter instanceof FileSystemAdapter) {
        const dir = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia');
        const extraPath = path.join(dir, 'ca-extra.pem');
        const bundlePath = path.join(dir, 'ca-bundle.pem');
        try {
          if (extra.length) {
            writeFileSync(extraPath, extra.join(''));
            writeFileSync(bundlePath, [...tls.rootCertificates.map((c) => `${c.trim()}\n`), ...extra].join(''));
            extraCaFile = extraPath;
            bundleFile = bundlePath;
          } else {
            for (const file of [extraPath, bundlePath]) if (existsSync(file)) unlinkSync(file);
          }
        } catch (err) { console.warn('[marginalia] could not save the certificate files', err); }
      }
      const proxy = settings.proxyMode === 'manual' ? settings.proxyUrl.trim() || undefined
        : settings.proxyMode === 'system' ? this.networkDetection?.proxy.url : undefined;
      const noProxy = [settings.noProxy.trim(), settings.proxyMode === 'system' ? this.networkDetection?.proxy.noProxy : undefined].filter(Boolean).join(',') || undefined;
      const env = networkEnvironment(this.originalNetworkEnv, { proxy, proxyOff: settings.proxyMode === 'off', noProxy, extraCaFile, bundleFile });
      for (const [name, value] of Object.entries(env)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
      const config: NetworkConfig = { proxy, noProxy: env.NO_PROXY, caFile: extraCaFile, allowPrivateHttp: settings.allowPrivateNetworkHttp, autoTrust: settings.useSystemCertificates };
      process.env[NETWORK_ENV] = JSON.stringify(config);
      // Say so when Marginalia starts using the organization's proxy or certificates: once, and again only if they change.
      const notice = networkNotice(settings.proxyMode === 'system' ? proxy : undefined, settings.useSystemCertificates ? this.networkDetection?.certificates.certificates ?? [] : []);
      if (notice && loadDeviceValue(this.app, NETWORK_NOTICE_KEY) !== notice.signature) {
        new Notice(i18nT(notice.text), 15000);
        saveDeviceValue(this.app, NETWORK_NOTICE_KEY, notice.signature);
      }
    };
    // One at a time, so a quick second save never interleaves with a slow first reading.
    const next = (this.networkPublish ?? Promise.resolve()).then(run).catch((err) => console.warn('[marginalia] could not apply the network settings', err));
    this.networkPublish = next;
    return next;
  }

  /** The web search service for the web_search tool, in a private file (the key never enters a prompt). */
  /** Connectors already offered a sign-in this session, so the pop-up shows once each. */
  private signInOffered = new Set<string>();

  /**
   * Claude Code, Codex and the built-in engine can't use a connector that still waits on a browser
   * sign-in only OpenCode holds. Offer Marginalia's own sign-in as a pop-up with one button, once
   * per connector per session; after it, every agent engine shares that sign-in.
   */
  offerConnectorSignIns(servers: Record<string, Record<string, unknown>>, runtimeId: string): void {
    if (runtimeId === 'opencode') return;
    for (const [name, config] of Object.entries(servers)) {
      if (config.type !== 'remote' || this.signInOffered.has(name)) continue;
      const headers = (config.headers ?? {}) as Record<string, unknown>;
      if (Object.keys(headers).length) continue;
      this.signInOffered.add(name);
      const message = document.createDocumentFragment();
      message.createSpan({ text: i18nT("{0} needs you to sign in before this agent can use it. ", name) });
      const button = message.createEl('button', { text: i18nT("Sign in to {0}", name), cls: 'mod-cta' });
      const notice = new Notice(message, 0);
      // It stays until answered, but not past this copy of the plugin: a reload or update offers it once again instead of stacking a copy.
      this.register(() => notice.hide());
      button.onclick = (event) => {
        event.stopPropagation();
        notice.hide();
        void (async () => {
          const before = this.settings.connectors.length;
          const connector = adoptConnectorForSignIn(this.settings.connectors, name, config);
          if (!connector) return;
          const owned = this.settings.connectors.length === before;
          new Notice(i18nT("Finish signing in to {0} in your browser.", name), 8000);
          try {
            await signInConnector(connector, (url: string) => shell.openExternal(url), obsidianHttp);
            await this.saveSettings();
            new Notice(i18nT("Signed in to {0}. Start a new conversation to use it.", name), 8000);
          } catch (error) {
            if (!owned) this.settings.connectors = this.settings.connectors.filter((c) => c !== connector);
            new Notice(i18nT("Sign-in to {0} didn’t finish. {1}", name, plainConnectorError((error as Error).message)), 12000);
          }
        })();
      };
    }
  }

  publishWebSearchConfig(): void {
    // Page reading and search carry this computer's own browser identity (Obsidian's), not an unnamed program's.
    const agent = browserUserAgent({ isMacOS: Platform.isMacOS, isWin: Platform.isWin, obsidianVersion: apiVersion, chromeVersion: process.versions.chrome, electronVersion: process.versions.electron });
    if (agent) process.env[USER_AGENT_ENV] = agent;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const file = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'web-search.json');
    const config = webSearchConfigFor(this.settings.webSearch);
    try {
      if (!config) { delete process.env[WEB_CONFIG_ENV]; if (existsSync(file)) unlinkSync(file); return; }
      writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
      process.env[WEB_CONFIG_ENV] = file;
    } catch (err) { console.warn('[marginalia] could not save the web search setting for the tools', err); }
  }

  /** Starts the local reader for signed-in sites. Desktop Obsidian only; without it browser_read is simply not offered. */
  private async startSignedInBrowser(): Promise<void> {
    if (this.signedInGateway) return;
    const gateway = new SignedInBrowserGateway(() => (this.settings.signedInSites ?? []).map((s) => s.origin));
    try { await gateway.start(); } catch (err) { console.warn('[marginalia] the signed-in page reader did not start', err); return; }
    this.signedInGateway = gateway;
    this.publishBrowserConfig();
  }

  /** Tells tool servers where the signed-in reader is and which sites the person added (signed-in-browser.json, private to agents). */
  publishBrowserConfig(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    const file = path.join(adapter.getBasePath(), this.manifest.dir ?? '.obsidian/plugins/marginalia', 'signed-in-browser.json');
    const sites = (this.settings.signedInSites ?? []).map((s) => s.origin);
    try {
      if (!this.signedInGateway?.url || !sites.length) { delete process.env[BROWSER_CONFIG_ENV]; if (existsSync(file)) unlinkSync(file); return; }
      writeFileSync(file, JSON.stringify({ url: this.signedInGateway.url, token: this.signedInGateway.bearer, sites }), { mode: 0o600 });
      process.env[BROWSER_CONFIG_ENV] = file;
    } catch (err) { console.warn('[marginalia] could not save the signed-in sites for the tools', err); }
  }

  /** The analysis server's read-only team_journal tool reads the team folder named here. */
  publishTeamConfig(): void {
    process.env.MARGINALIA_TEAM_CONFIG = JSON.stringify(normalizeTeamConfig(this.settings.team));
  }

  async saveSettings(): Promise<void> {
    // Whatever happens while the tool servers are told about the new settings, the settings themselves
    // are written: a step that throws must never leave a license key or a sign-in only in memory.
    const failures: unknown[] = [];
    const attempt = (step: () => unknown) => { try { void step(); } catch (error) { failures.push(error); } };
    // Nothing in Settings can loosen the organization policy: re-apply it before anything is used or saved.
    attempt(() => this.applyAdminPolicy(false));
    // OpenCode, provider or model changed: check the connection again, in the background.
    attempt(() => {
      const inputs = this.connectionInputs();
      if (inputs !== this.connectionInputsKey) { this.connectionInputsKey = inputs; this.scheduleConnectionCheck('settings'); }
    });
    attempt(() => this.publishTeamConfig());
    attempt(() => this.publishImageConfig());
    attempt(() => this.publishTranscriptionConfig());
    attempt(() => this.publishPrivateToolConfigs());
    attempt(() => this.publishWebSearchConfig());
    attempt(() => this.publishBrowserConfig());
    attempt(() => this.publishNetworkConfig().catch((error) => console.error('Marginalia: network settings were not applied', error)));
    attempt(() => this.publishSharedConfig());
    attempt(() => this.publishReadGrants());
    const analytics = this.settings.analytics;
    attempt(() => { if (analytics) saveDeviceValue(this.app, USAGE_COUNTS_KEY, analytics.buckets); });
    await this.saveData(analytics ? { ...this.settings, analytics: { ...analytics, buckets: [] } } : this.settings);
    for (const error of failures) console.error('Marginalia: a setting could not be applied, but your settings were saved', error);
  }

  /** The license key as the saved file gives it back: what a reload would see. */
  async licenseKeyOnDisk(): Promise<{ key: string; unreadable: boolean }> {
    const saved = (await this.loadData()) as { licenseKey?: string } | null;
    return { key: (saved?.licenseKey ?? '').trim(), unreadable: this.sealedKeep.has('licenseKey') };
  }

  /** True when a license key is saved but this computer cannot open it (sealed elsewhere or the keychain refused). */
  licenseKeyUnreadable(): boolean { return !this.settings.licenseKey && this.sealedKeep.has('licenseKey'); }
}
