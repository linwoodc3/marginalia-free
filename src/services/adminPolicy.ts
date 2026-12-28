import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { PERMISSION_PROFILE_ORDER, type MarginaliaSettings, type PermissionProfile, type ProviderConfig } from '../types';

import { t } from '../i18n/t';
/**
 * Organization policy: settings an organization's IT team sets once for everyone on a computer,
 * which a person cannot loosen in Settings. Restrictions apply in every edition; the required Word
 * template and writing guide are the Pro feature "admin_policy" (organizationPolicyFor).
 *
 * IT writes policy.json to a system folder that ordinary accounts cannot change:
 *   macOS    /Library/Application Support/Marginalia/policy.json
 *   Windows  %ProgramData%\Marginalia\policy.json
 *   Linux    /etc/marginalia/policy.json
 * MARGINALIA_POLICY_FILE points elsewhere (tests, or IT tools that manage their own path).
 *
 * Nothing a policy blocks is deleted: blocked AI services and image settings are held aside and come
 * back when the policy allows them again. Every field is optional; a missing field leaves that
 * choice to the person.
 */
export type EngineId = 'builtin' | 'opencode' | 'claude' | 'codex' | 'gemini';
export const ENGINE_IDS: EngineId[] = ['builtin', 'opencode', 'claude', 'codex', 'gemini'];

export interface AdminPolicy {
  /** Shown in Settings: "Managed by Contoso". */
  organization?: string;
  /** Who to ask for a change: an email address, a web page or a team name. */
  contact?: string;
  /** The widest access level anyone may choose. */
  maxAccessLevel?: PermissionProfile;
  /** Chat engines allowed. */
  allowedEngines?: EngineId[];
  /** AI services allowed, by address: "api.anthropic.com" also allows its subdomains; "localhost" allows a model on this computer. */
  allowedProviderHosts?: string[];
  /** Connectors: none, only those listed (by name or address), or any. */
  connectors?: 'none' | 'listed' | 'any';
  allowedConnectors?: string[];
  /** Folders always hidden from Marginalia and its agents, added to everyone's blocked folders. */
  blockedFolders?: string[];
  /** Plugin marketplaces: adding, installing and updating plugins. */
  allowMarketplaces?: boolean;
  allowImageGeneration?: boolean;
  /** Absolute path to the Word template used for newly generated Word documents. */
  requiredWordTemplate?: string;
  /** Absolute path to a UTF-8 writing guide included in agent instructions. */
  requiredStyleGuide?: string;
  /** Internal parse markers: malformed required files must not silently become optional. */
  invalidWordTemplate?: boolean;
  invalidStyleGuide?: boolean;
}

export const MANAGED_WORD_TEMPLATE_ENV = 'MARGINALIA_MANAGED_WORD_TEMPLATE';

export interface PolicyLoad { policy: AdminPolicy | null; file: string; problems: string[] }

export function policyFile(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  if (env.MARGINALIA_POLICY_FILE) return env.MARGINALIA_POLICY_FILE;
  if (platform === 'win32') return path.win32.join(env.ProgramData || 'C:\\ProgramData', t('Marginalia'), 'policy.json');
  if (platform === 'darwin') return '/Library/Application Support/Marginalia/policy.json';
  return '/etc/marginalia/policy.json';
}

const strings = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : undefined);

/** Reads and checks a policy. Unknown fields and wrong types are reported, never guessed. */
export function parsePolicy(raw: unknown): { policy: AdminPolicy; problems: string[] } {
  const problems: string[] = [];
  const policy: AdminPolicy = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { policy, problems: [t('The policy file must hold one JSON object.')] };
  const r = raw as Record<string, unknown>;
  const known = new Set(['organization', 'contact', 'maxAccessLevel', 'allowedEngines', 'allowedProviderHosts', 'connectors', 'allowedConnectors', 'blockedFolders', 'allowMarketplaces', 'allowImageGeneration', 'requiredWordTemplate', 'requiredStyleGuide']);
  for (const key of Object.keys(r)) if (!known.has(key) && !key.startsWith('_')) problems.push(t("Unknown setting \"{0}\" was ignored.", key));
  if (typeof r.organization === 'string' && r.organization.trim()) policy.organization = r.organization.trim().slice(0, 120);
  if (typeof r.contact === 'string' && r.contact.trim()) policy.contact = r.contact.trim().slice(0, 200);
  if (r.maxAccessLevel !== undefined) {
    if (PERMISSION_PROFILE_ORDER.includes(r.maxAccessLevel as PermissionProfile)) policy.maxAccessLevel = r.maxAccessLevel as PermissionProfile;
    else problems.push(`maxAccessLevel must be one of ${PERMISSION_PROFILE_ORDER.join(', ')}.`);
  }
  if (r.allowedEngines !== undefined) {
    const engines = strings(r.allowedEngines) ?? [];
    const bad = engines.filter((e) => !ENGINE_IDS.includes(e as EngineId));
    if (bad.length) problems.push(t("Unknown engines ignored: {0}. Use {1}.", bad.join(', '), ENGINE_IDS.join(', ')));
    policy.allowedEngines = engines.filter((e): e is EngineId => ENGINE_IDS.includes(e as EngineId));
    if (!policy.allowedEngines.length) { problems.push('allowedEngines lists no known engine, so the built-in engine stays allowed.'); policy.allowedEngines = ['builtin']; }
  }
  if (r.allowedProviderHosts !== undefined) policy.allowedProviderHosts = (strings(r.allowedProviderHosts) ?? []).map((h) => h.toLowerCase());
  if (r.connectors !== undefined) {
    if (r.connectors === 'none' || r.connectors === 'listed' || r.connectors === 'any') policy.connectors = r.connectors;
    else problems.push('connectors must be "none", "listed" or "any".');
  }
  if (r.allowedConnectors !== undefined) policy.allowedConnectors = (strings(r.allowedConnectors) ?? []).map((c) => c.toLowerCase());
  if (r.blockedFolders !== undefined) {
    const folders = strings(r.blockedFolders) ?? [];
    const relative = folders.filter((f) => !path.isAbsolute(f) && !path.win32.isAbsolute(f));
    if (relative.length) problems.push(`blockedFolders must be full paths; ignored: ${relative.join(', ')}.`);
    policy.blockedFolders = folders.filter((f) => path.isAbsolute(f) || path.win32.isAbsolute(f));
  }
  for (const key of ['requiredWordTemplate', 'requiredStyleGuide'] as const) {
    if (r[key] === undefined) continue;
    const value = r[key];
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed || !(path.isAbsolute(trimmed) || path.win32.isAbsolute(trimmed))) {
      problems.push(`${key} must be a full path.`);
      if (key === 'requiredWordTemplate') policy.invalidWordTemplate = true;
      else policy.invalidStyleGuide = true;
    } else if (key === 'requiredWordTemplate' && !/\.(dotx|docx)$/i.test(trimmed)) {
      problems.push('requiredWordTemplate must name a .dotx or .docx file.');
      policy.invalidWordTemplate = true;
    } else {
      policy[key] = trimmed;
    }
  }
  for (const key of ['allowMarketplaces', 'allowImageGeneration'] as const) {
    if (r[key] === undefined) continue;
    if (typeof r[key] === 'boolean') policy[key] = r[key];
    else problems.push(`${key} must be true or false.`);
  }
  return { policy, problems };
}

export function loadPolicy(file = policyFile()): PolicyLoad {
  if (!existsSync(file)) return { policy: null, file, problems: [] };
  try {
    const { policy, problems } = parsePolicy(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as unknown);
    return { policy, file, problems };
  } catch (error) {
    // A broken file must not open everything up: apply the strictest reading until IT fixes it.
    return { policy: { organization: 'your organization', maxAccessLevel: 'readOnly', allowedEngines: ['builtin'], allowedProviderHosts: [], connectors: 'none', allowMarketplaces: false, allowImageGeneration: false }, file, problems: [t("The policy file could not be read ({0}), so Marginalia applies its strictest settings until it is fixed.", (error as Error).message)] };
  }
}

/** The policy Marginalia is applying now (null: none, or no Pro license). Connectors and plugin commands read it. */
let active: AdminPolicy | null = null;
/**
 * The part of a policy this edition applies. Restrictions (access, engines, AI services, connectors,
 * hidden folders, marketplaces, images) apply everywhere; the required Word template and writing
 * guide are the Pro feature "admin_policy".
 */
export function organizationPolicyFor(policy: AdminPolicy | null, pro: boolean): AdminPolicy | null {
  if (!policy || pro) return policy;
  const { requiredWordTemplate: _template, requiredStyleGuide: _guide, invalidWordTemplate: _badTemplate, invalidStyleGuide: _badGuide, ...restrictions } = policy;
  return restrictions;
}
/** Policy parts that need Pro and are present in this policy. */
export function proOnlyPolicyParts(policy: AdminPolicy | null): boolean {
  return Boolean(policy && (policy.requiredWordTemplate || policy.requiredStyleGuide || policy.invalidWordTemplate || policy.invalidStyleGuide));
}
export function setActivePolicy(policy: AdminPolicy | null): void { active = policy; }
export function activePolicy(): AdminPolicy | null { return active; }

const hostOf = (url: string): string => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };
export function hostAllowed(host: string, allowed: string[]): boolean {
  const h = host.toLowerCase();
  return allowed.some((a) => h === a || h.endsWith(`.${a}`) || (a === 'localhost' && (h === '127.0.0.1' || h === '::1' || h === '[::1]')));
}

/** An AI service the policy allows. CLI engines (Claude Code, Codex) are governed by allowedEngines instead. */
export function providerAllowed(provider: ProviderConfig, policy: AdminPolicy | null): boolean {
  if (!policy) return true;
  if (provider.runtime) return !policy.allowedEngines || policy.allowedEngines.includes(provider.runtime);
  if (!policy.allowedProviderHosts) return true;
  return hostAllowed(hostOf(provider.baseUrl), policy.allowedProviderHosts);
}

export function connectorAllowed(name: string, config: Record<string, unknown> | undefined, policy: AdminPolicy | null): boolean {
  if (!policy?.connectors || policy.connectors === 'any') return true;
  if (policy.connectors === 'none') return false;
  const allowed = policy.allowedConnectors ?? [];
  const url = typeof config?.url === 'string' ? config.url : '';
  return allowed.includes(name.toLowerCase()) || (url !== '' && hostAllowed(hostOf(url), allowed));
}

/** What the policy changed in this person's settings, in words for Settings. */
export interface PolicyEffect { changed: string[] }

type HeldSettings = MarginaliaSettings & { policyHeldProviders?: ProviderConfig[]; policyHeldImageGeneration?: MarginaliaSettings['imageGeneration'] };

/**
 * Applies a policy to settings in place (and gives held-aside choices back when the policy no longer
 * blocks them). Runs when settings load and before every save, so nothing in Settings can loosen it.
 */
export function applyPolicy(settings: MarginaliaSettings, policy: AdminPolicy | null): PolicyEffect {
  const s = settings as HeldSettings;
  const changed: string[] = [];
  // Give back anything held aside that is now allowed.
  const held = s.policyHeldProviders ?? [];
  const back = held.filter((p) => providerAllowed(p, policy) && !s.providers.some((q) => q.id === p.id));
  if (back.length) s.providers = [...s.providers, ...back];
  s.policyHeldProviders = held.filter((p) => !providerAllowed(p, policy));
  if (!s.policyHeldProviders.length) delete s.policyHeldProviders;
  if (s.policyHeldImageGeneration && policy?.allowImageGeneration !== false) { s.imageGeneration = s.policyHeldImageGeneration; delete s.policyHeldImageGeneration; }
  if (!policy) return { changed };

  const blocked = s.providers.filter((p) => !providerAllowed(p, policy));
  if (blocked.length) {
    s.policyHeldProviders = [...(s.policyHeldProviders ?? []), ...blocked];
    s.providers = s.providers.filter((p) => providerAllowed(p, policy));
    changed.push(t("AI services not allowed here: {0}.", blocked.map((p) => p.displayName || p.id).join(', ')));
  }
  if (!s.providers.some((p) => p.id === s.primaryProviderId)) {
    s.primaryProviderId = s.providers[0]?.id ?? '';
    s.primaryModel = s.providers[0]?.models[0] ?? '';
  }
  if (policy.maxAccessLevel) {
    const max = PERMISSION_PROFILE_ORDER.indexOf(policy.maxAccessLevel);
    if (PERMISSION_PROFILE_ORDER.indexOf(s.agentPermissionProfile) > max) {
      s.agentPermissionProfile = policy.maxAccessLevel;
      changed.push(t('Access level lowered to what your organization allows.'));
    }
  }
  if (policy.allowedEngines) {
    const engine = s.agentRuntime.selectedRuntime ?? 'opencode';
    if (!policy.allowedEngines.includes(engine)) {
      s.agentRuntime = { ...s.agentRuntime, selectedRuntime: policy.allowedEngines[0] };
      changed.push(t('Chat engine switched to one your organization allows.'));
    }
  }
  for (const folder of policy.blockedFolders ?? []) {
    if (!s.privatePaths.includes(folder)) s.privatePaths = [...s.privatePaths, folder];
    if (!s.ignoredDrives.includes(folder)) s.ignoredDrives = [...s.ignoredDrives, folder];
  }
  if (policy.allowImageGeneration === false && s.imageGeneration) {
    s.policyHeldImageGeneration = s.imageGeneration;
    delete s.imageGeneration;
    changed.push(t('Image generation is off.'));
  }
  return { changed };
}

/** Plain lines for Settings: what this policy decides. */
export function describePolicy(policy: AdminPolicy): string[] {
  const lines: string[] = [];
  const LABEL: Record<PermissionProfile, string> = { readOnly: t('Read only'), askFirst: t('Ask me first'), vault: t('Vault only'), fullComputer: t('Full access') };
  const ENGINE: Record<EngineId, string> = { builtin: 'built in', opencode: 'OpenCode', claude: t('Claude Code'), codex: t('Codex'), gemini: t('Gemini CLI') };
  if (policy.maxAccessLevel) lines.push(t("Widest access level: {0}.", LABEL[policy.maxAccessLevel]));
  if (policy.allowedEngines) lines.push(t("Chat engines: {0}.", policy.allowedEngines.map((e) => ENGINE[e]).join(', ')));
  if (policy.allowedProviderHosts) lines.push(policy.allowedProviderHosts.length ? t("AI services: {0}.", policy.allowedProviderHosts.join(', ')) : t('AI services: none by address (only the allowed chat engines).'));
  if (policy.connectors === 'none') lines.push(t('Connectors: none.'));
  if (policy.connectors === 'listed') lines.push(t("Connectors: only {0}.", (policy.allowedConnectors ?? []).join(', ') || 'none listed'));
  if (policy.blockedFolders?.length) lines.push(t("Always hidden: {0}.", policy.blockedFolders.join(', ')));
  if (policy.allowMarketplaces === false) lines.push(t('Plugin marketplaces: off.'));
  if (policy.allowImageGeneration === false) lines.push(t('Image generation: off.'));
  if (policy.requiredWordTemplate) lines.push(t("New Word documents use: {0}.", policy.requiredWordTemplate));
  if (policy.invalidWordTemplate) lines.push(t('New Word documents: blocked until IT fixes the template path.'));
  if (policy.requiredStyleGuide) lines.push(t("Writing guide: {0}.", policy.requiredStyleGuide));
  if (policy.invalidStyleGuide) lines.push(t('Writing guide: its path needs to be fixed by IT.'));
  return lines.length ? lines : [t('This policy sets nothing yet.')];
}

/** The guide is instruction text from an IT-managed file. Missing or oversized files block writing requests in the prompt. */
export function managedWritingGuidance(policy: AdminPolicy | null): string {
  if (policy?.invalidStyleGuide) return 'The organization writing guide path is invalid. Do not draft, revise, or approve writing until IT fixes the policy file. Explain the problem to the person.';
  if (!policy?.requiredStyleGuide) return '';
  try {
    const file = policy.requiredStyleGuide;
    const bytes = readFileSync(file);
    if (!bytes.length || bytes.length > 65536) throw new Error('it must contain 1 to 65,536 bytes');
    const guide = bytes.toString('utf8');
    if (guide.includes('\uFFFD')) throw new Error('it must be UTF-8 text');
    return `Your organization requires the writing guide at ${file}. Apply it when drafting or reviewing user-facing writing. If it conflicts with the person's request, explain the conflict and ask the person to contact their IT team; do not silently ignore the guide.

${guide}`;
  } catch (error) {
    return `The organization's required writing guide at ${policy.requiredStyleGuide} could not be read (${(error as Error).message}). Do not draft, revise, or approve writing until the IT team fixes it. Explain the problem to the person.`;
  }
}

export const MARKETPLACES_BLOCKED = 'Your organization turned off plugin marketplaces in Marginalia. Ask your IT team if you need a plugin.';
