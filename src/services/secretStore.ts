import { t } from '../i18n/t';
/**
 * Keys, tokens and passwords in data.json are sealed with the operating system's credential
 * store through Electron safeStorage: the macOS Keychain, Windows DPAPI (tied to the Windows
 * sign-in), or the Linux Secret Service (GNOME Keyring, KWallet). Only this computer, signed in
 * as this person, can open them. A data.json copied by Sync, iCloud or a backup carries only
 * sealed values.
 *
 * Every other setting stays readable. Values are sealed on save and opened on load
 * (main.ts overrides loadData and saveData), so the rest of Marginalia sees plain values in memory.
 * A value this computer can't open (sealed elsewhere, or the keychain refused) reads as empty and
 * is kept sealed, unchanged, until the person signs in again: nothing is lost by saving.
 */

export const SEALED_PREFIX = 'mgsec:v1:';
const ENCODING = 'base64' as BufferEncoding;
/** Holder for top-level settings, whose object is rebuilt on every load and save. */
const ROOT = {};

/** Every setting that holds a credential. `[]` walks an array; a missing branch is skipped. */
export const SECRET_PATHS = [
  'providers[].apiKey',
  'claudeApiKey',
  'codexApiKey',
  'githubConnection.token', 'githubConnection.refreshToken',
  'githubConnections[].token', 'githubConnections[].refreshToken',
  'connectors[].headerValue',
  'connectors[].headers[].value',
  'connectors[].env[].value',
  'connectors[].oauth.clientSecret',
  'connectors[].signIn.accessToken', 'connectors[].signIn.refreshToken',
  'microsoftAccount.signIn.accessToken', 'microsoftAccount.signIn.refreshToken',
  'mailAccounts[].password',
  'researchKeys.openalex', 'researchKeys.semanticScholar', 'researchKeys.courtListener',
  'webSearch.apiKey',
  'licenseKey',
] as const;

export interface SecretCipher {
  /** Plain name of where secrets are kept, for Settings. */
  readonly name: string;
  encrypt(plain: string): string;
  decrypt(sealed: string): string;
}

interface SafeStorage {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(sealed: Buffer): string;
  getSelectedStorageBackend?(): string;
}

/** Where safeStorage keeps the key, in words a person recognizes. */
export function storeName(platform: string, backend?: string): string {
  if (platform === 'darwin') return 'the macOS Keychain';
  if (platform === 'win32') return t('Windows’ protected storage for your account');
  if (backend === 'kwallet' || backend === 'kwallet5' || backend === 'kwallet6') return 'KWallet';
  return 'your system keyring';
}

/**
 * The operating system's store, or null when there is none that protects anything: no safeStorage
 * (very old Electron, or not running in Obsidian), or Linux with no keyring, where Electron falls
 * back to a fixed key ("basic_text") that would only pretend to protect.
 */
export function osCipher(storage?: SafeStorage | null, platform: string = process.platform): SecretCipher | null {
  const store = storage === undefined ? electronSafeStorage() : storage;
  if (!store) return null;
  try {
    if (!store.isEncryptionAvailable()) return null;
    const backend = platform === 'linux' ? store.getSelectedStorageBackend?.() : undefined;
    if (backend === 'basic_text' || backend === 'unknown') return null;
    return {
      name: storeName(platform, backend),
      encrypt: (plain) => store.encryptString(plain).toString(ENCODING),
      decrypt: (sealed) => store.decryptString(Buffer.from(sealed, ENCODING)),
    };
  } catch { return null; }
}

function electronSafeStorage(): SafeStorage | null {
  try {
    // safeStorage lives in Electron's main process; Obsidian's renderer reaches it through remote.
    const electron = require('electron') as { safeStorage?: SafeStorage; remote?: { safeStorage?: SafeStorage } };
    return electron.safeStorage ?? electron.remote?.safeStorage ?? null;
  } catch { return null; }
}

export const isSealed = (value: unknown): value is string => typeof value === 'string' && value.startsWith(SEALED_PREFIX);

type Container = Record<string, unknown> | unknown[];
/** Calls back for each existing string leaf on the path: its container, key and concrete path. */
function visit(root: unknown, pattern: string, fn: (container: Container, key: string, at: string) => void): void {
  const parts = pattern.split('.');
  const walk = (node: unknown, index: number, at: string) => {
    if (!node || typeof node !== 'object') return;
    const part = parts[index];
    const many = part.endsWith('[]');
    const key = many ? part.slice(0, -2) : part;
    const next = (node as Record<string, unknown>)[key];
    const here = at ? `${at}.${key}` : key;
    if (many) {
      if (!Array.isArray(next)) return;
      next.forEach((item, i) => {
        if (index === parts.length - 1) { if (typeof item === 'string') fn(next, String(i), `${here}.${i}`); }
        else walk(item, index + 1, `${here}.${i}`);
      });
      return;
    }
    if (index === parts.length - 1) { if (typeof next === 'string') fn(node as Container, key, here); return; }
    walk(next, index + 1, here);
  };
  walk(root, 0, '');
}

function setAt(root: unknown, at: string, value: string): void {
  const keys = at.split('.');
  let node = root as Record<string, unknown>;
  for (const key of keys.slice(0, -1)) node = node[key] as Record<string, unknown>;
  node[keys[keys.length - 1]] = value;
}

/** Sealed values this computer could not open, held by the object they belong to until replaced. */
export class SealedKeep {
  private map = new WeakMap<object, Map<string, string>>();
  set(container: object, key: string, sealed: string): void {
    let entry = this.map.get(container);
    if (!entry) { entry = new Map(); this.map.set(container, entry); }
    entry.set(key, sealed);
  }
  get(container: object, key: string): string | undefined { return this.map.get(container)?.get(key); }
  /** Is a top-level setting held sealed because this computer could not open it? */
  has(key: string): boolean { return this.map.get(ROOT)?.has(key) ?? false; }
  forget(container: object, key: string): void { this.map.get(container)?.delete(key); }
}

export interface OpenReport { opened: number; unreadable: number; plain: number }

/** Opens sealed values in place (data straight from loadData). */
export function openSecrets(data: unknown, cipher: SecretCipher | null, keep: SealedKeep): OpenReport {
  const report: OpenReport = { opened: 0, unreadable: 0, plain: 0 };
  for (const pattern of SECRET_PATHS) visit(data, pattern, (container, key) => {
    const value = (container as Record<string, unknown>)[key] as string;
    if (!isSealed(value)) { if (value) report.plain++; return; }
    try {
      if (!cipher) throw new Error('no store');
      (container as Record<string, unknown>)[key] = cipher.decrypt(value.slice(SEALED_PREFIX.length));
      report.opened++;
    } catch {
      (container as Record<string, unknown>)[key] = '';
      keep.set(container === data ? ROOT : container, key, value);
      report.unreadable++;
    }
  });
  return report;
}

/**
 * A copy of the data to save, with every credential sealed. Without a store, values stay as
 * they are (Settings says so). An empty value that couldn't be opened keeps its sealed form.
 */
export function sealSecrets<T>(data: T, cipher: SecretCipher | null, keep: SealedKeep): T {
  const copy = structuredClone(data);
  for (const pattern of SECRET_PATHS) visit(data, pattern, (container, key, at) => {
    const value = (container as Record<string, unknown>)[key] as string;
    const holder = container === (data as unknown) ? ROOT : container;
    if (!value) { const held = keep.get(holder, key); if (held) setAt(copy, at, held); return; }
    keep.forget(holder, key);
    if (!cipher || isSealed(value)) return;
    // Seal only what this computer can open again right now. A store that encrypts but cannot decrypt would
    // otherwise turn a good key into an empty one at the next load; saved unsealed, it survives.
    let sealed: string;
    try {
      sealed = cipher.encrypt(value);
      if (cipher.decrypt(sealed) !== value) return;
    } catch { return; }
    setAt(copy, at, SEALED_PREFIX + sealed);
  });
  return copy;
}

/** One line for Settings about where keys and sign-ins are kept. */
export function secretStorageStatus(cipher: SecretCipher | null): { protected: boolean; text: string } {
  return cipher
    ? { protected: true, text: t("Keys, passwords and sign-ins are locked with {0}. Only this computer, signed in as you, can open them; copies of your vault carry them locked.", cipher.name) }
    : { protected: false, text: t('This computer has no system keyring Marginalia can use, so keys, passwords and sign-ins are saved unlocked in this vault’s plugin settings. On Linux, install and unlock GNOME Keyring or KWallet, then restart Obsidian.') };
}
