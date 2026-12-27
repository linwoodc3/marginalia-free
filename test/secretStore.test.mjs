import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Keys, tokens and passwords in data.json are sealed with the operating system's credential store.
const bundlePath = path.resolve('.secretStore.test.cjs');
await esbuild.build({ entryPoints: ['src/services/secretStore.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['electron'] });
const s = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

/** A stand-in for Electron safeStorage: reversible, and recognisably not the plain value. */
function fakeStorage({ available = true, backend } = {}) {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plain) => Buffer.from([...Buffer.from(plain, 'utf8')].map((b) => b ^ 0x5a)),
    decryptString: (sealed) => { const out = Buffer.from([...sealed].map((b) => b ^ 0x5a)).toString('utf8'); if (out.startsWith('BAD')) throw new Error('refused'); return out; },
    ...(backend ? { getSelectedStorageBackend: () => backend } : {}),
  };
}

const settings = () => ({
  providers: [{ id: 'p', apiKey: 'sk-provider' }],
  claudeApiKey: 'sk-claude',
  githubConnections: [{ host: 'github.com', token: 'ghp_x', refreshToken: '' }],
  connectors: [{ name: 'notion', headerValue: 'Bearer h', headers: [{ name: 'Authorization', value: 'Bearer y' }], env: [{ name: 'KEY', value: 'env-secret' }], oauth: { clientId: 'public-id', clientSecret: 'cs' }, signIn: { clientId: 'c', accessToken: 'at', refreshToken: 'rt', tokenEndpoint: 'https://t' } }],
  microsoftAccount: { address: 'pat@contoso.com', signIn: { accessToken: 'ms-at', refreshToken: 'ms-rt' } },
  mailAccounts: [{ id: 'work', password: 'app-pass', username: 'pat' }],
  researchKeys: { openalex: 'oa' },
  webSearch: { provider: 'brave', apiKey: 'brave-key' },
  licenseKey: 'LIC-1',
  language: 'en',
});

const PLAIN = ['sk-provider', 'sk-claude', 'ghp_x', 'Bearer h', 'Bearer y', 'env-secret', 'cs', 'at', 'rt', 'ms-at', 'ms-rt', 'app-pass', 'oa', 'brave-key', 'LIC-1'];

test('every credential is sealed on save; everything else stays readable', () => {
  const cipher = s.osCipher(fakeStorage(), 'darwin');
  const saved = s.sealSecrets(settings(), cipher, new s.SealedKeep());
  const text = JSON.stringify(saved);
  for (const value of PLAIN) assert.ok(!text.includes(`"${value}"`), `${value} saved unlocked`);
  assert.equal(saved.connectors[0].oauth.clientId, 'public-id');
  assert.equal(saved.microsoftAccount.address, 'pat@contoso.com');
  assert.equal(saved.githubConnections[0].refreshToken, '', 'empty stays empty');
  assert.match(saved.claudeApiKey, /^mgsec:v1:/);
});

test('sealed values open back to the originals on load, and the memory copy is never changed by saving', () => {
  const cipher = s.osCipher(fakeStorage(), 'win32');
  const memory = settings();
  const saved = s.sealSecrets(memory, cipher, new s.SealedKeep());
  assert.equal(memory.claudeApiKey, 'sk-claude', 'saving never touches the copy in use');
  const loaded = JSON.parse(JSON.stringify(saved));
  const report = s.openSecrets(loaded, cipher, new s.SealedKeep());
  assert.deepEqual(loaded, settings());
  assert.equal(report.opened, PLAIN.length);
  assert.equal(report.plain, 0);
});

test('older unlocked values are counted, so the plugin locks them on first start', () => {
  const report = s.openSecrets(settings(), s.osCipher(fakeStorage(), 'darwin'), new s.SealedKeep());
  assert.equal(report.plain, PLAIN.length);
});

test('a value this computer cannot open reads as empty and survives saving, top-level ones too', () => {
  const cipher = s.osCipher(fakeStorage(), 'darwin');
  const keep = new s.SealedKeep();
  const bad = s.SEALED_PREFIX + cipher.encrypt('BAD-elsewhere');
  const raw = { ...settings(), licenseKey: bad, connectors: [{ ...settings().connectors[0], signIn: { ...settings().connectors[0].signIn, accessToken: bad } }] };
  const report = s.openSecrets(raw, cipher, keep);
  assert.equal(report.unreadable, 2);
  assert.equal(raw.licenseKey, '');
  assert.equal(raw.connectors[0].signIn.accessToken, '');
  // The plugin rebuilds the top-level object: Object.assign({}, DEFAULTS, loaded).
  const memory = Object.assign({}, raw);
  const saved = s.sealSecrets(memory, cipher, keep);
  assert.equal(saved.licenseKey, bad, 'kept sealed, not erased');
  assert.equal(saved.connectors[0].signIn.accessToken, bad);
  // Signing in again replaces it.
  memory.connectors[0].signIn.accessToken = 'fresh';
  assert.notEqual(s.sealSecrets(memory, cipher, keep).connectors[0].signIn.accessToken, bad);
  // Disconnecting drops it with its sign-in.
  delete memory.connectors[0].signIn;
  assert.equal(s.sealSecrets(memory, cipher, keep).connectors[0].signIn, undefined);
});

test('no protecting store: values stay as they are, and Settings says so plainly', () => {
  assert.equal(s.osCipher(null, 'darwin'), null);
  assert.equal(s.osCipher(fakeStorage({ available: false }), 'darwin'), null);
  assert.equal(s.osCipher(fakeStorage({ backend: 'basic_text' }), 'linux'), null, 'Linux without a keyring only pretends');
  assert.equal(s.osCipher(fakeStorage({ backend: 'gnome_libsecret' }), 'linux').name, 'your system keyring');
  assert.deepEqual(s.sealSecrets(settings(), null, new s.SealedKeep()), settings());
  assert.equal(s.secretStorageStatus(null).protected, false);
  assert.match(s.secretStorageStatus(s.osCipher(fakeStorage(), 'darwin')).text, /macOS Keychain/);
});

test('guard: every credential-looking setting field is in SECRET_PATHS', async () => {
  // Field names that hold a credential. Add the path to SECRET_PATHS when you add one.
  const credential = /^(apiKey|claudeApiKey|codexApiKey|token|refreshToken|accessToken|password|clientSecret|headerValue|licenseKey|openalex|semanticScholar|courtListener)\??:/;
  const files = ['src/types.ts', 'src/services/connectors.ts', 'src/agent/mailImap.ts', 'src/agent/webTools.ts', 'src/agent/scholarlySearch.ts', 'src/services/accountConnect.ts'];
  const leaves = new Set(s.SECRET_PATHS.map((p) => p.split('.').at(-1).replace('[]', '')));
  const missing = [];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const line of source.split('\n')) {
      const field = line.trim().replace(/^readonly\s+/, '').match(credential)?.[1];
      if (field && !leaves.has(field)) missing.push(`${file}: ${field}`);
    }
    for (const m of source.matchAll(/\{ ?(openalex|semanticScholar|courtListener)\?/g)) if (!leaves.has(m[1])) missing.push(`${file}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test('a store that encrypts but cannot decrypt never turns a good license key into an empty one', () => {
  const broken = s.osCipher({ isEncryptionAvailable: () => true, encryptString: (p) => Buffer.from(p), decryptString: () => { throw new Error('refused'); } }, 'win32');
  const keep = new s.SealedKeep();
  const saved = s.sealSecrets({ licenseKey: 'MARGINALIA-1.a.b', claudeApiKey: 'sk-claude' }, broken, keep);
  assert.equal(saved.licenseKey, 'MARGINALIA-1.a.b', 'kept readable rather than sealed where it could not be opened again');
  const reloaded = JSON.parse(JSON.stringify(saved));
  s.openSecrets(reloaded, broken, keep);
  assert.equal(reloaded.licenseKey, 'MARGINALIA-1.a.b');
});

test('a sealed license key this computer cannot open is reported, kept, and restored by pasting it again', () => {
  const keep = new s.SealedKeep();
  const refused = `${s.SEALED_PREFIX}${fakeStorage().encryptString('BAD key').toString('base64')}`;
  const data = { licenseKey: refused };
  const report = s.openSecrets(data, s.osCipher(fakeStorage(), 'win32'), keep);
  assert.equal(data.licenseKey, '');
  assert.equal(report.unreadable, 1);
  assert.equal(keep.has('licenseKey'), true);
  assert.equal(s.sealSecrets(data, s.osCipher(fakeStorage(), 'win32'), keep).licenseKey, refused, 'saving does not erase it');
  data.licenseKey = 'MARGINALIA-1.new.key';
  s.sealSecrets(data, s.osCipher(fakeStorage(), 'win32'), keep);
  assert.equal(keep.has('licenseKey'), false, 'a freshly pasted key replaces the unreadable one');
});
