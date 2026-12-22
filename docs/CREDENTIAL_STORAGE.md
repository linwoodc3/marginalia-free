# Where Marginalia keeps keys and sign-ins

Every key, token and password Marginalia saves is locked with the operating system's credential store before it reaches the vault's plugin settings (`data.json`):

| Computer | Store |
| --- | --- |
| macOS | Keychain |
| Windows | Data Protection (DPAPI), tied to the Windows sign-in |
| Linux | Secret Service (GNOME Keyring or KWallet) |

Marginalia reaches the store through Electron `safeStorage`. Only this computer, signed in as this person, can open the values. A `data.json` copied by Obsidian Sync, iCloud, Git or a backup carries them locked. Every other setting stays readable.

## What is locked

`src/services/secretStore.ts` `SECRET_PATHS`: provider keys, Claude and Codex keys, GitHub tokens, connector headers and environment values, connector sign-in tokens and app secrets, the Microsoft account tokens, mailbox app passwords, research and web search keys, and the license key. A guard test (`test/secretStore.test.mjs`) fails when a new credential field is added without a path.

## How it behaves

- **First start after updating:** keys saved unlocked by an older version are locked at once.
- **Another computer:** a vault synced elsewhere can't open them. Marginalia says how many need signing in again, and leaves them locked, unchanged, until then. Saving never erases them.
- **No store:** Linux without a keyring (Electron's fixed-key fallback) gets no false protection. Values stay unlocked, and Settings says so in Connect your accounts and in Storage.
- **Agent tools:** the tool server is a separate program and needs some keys, so Marginalia writes them to private files (`image-provider.json`, `mail-accounts.json`, `microsoft-account.json`, `research-keys.json`, `web-search.json`; owner-only, and agents are refused if they try to read them). These files exist only while Marginalia runs: they are removed when it closes and written again when it starts.

## Limits

- The tool key files above are unlocked while Marginalia runs. Any program running as the same user could read them during that time, as with any desktop credential in use.
- Engines Marginalia starts (OpenCode, Claude Code, Codex) receive provider keys for the session in their own configuration or environment.
- Backups of `data.json` made by hand before this change still hold unlocked values.
- Developer scripts that read `data.json` outside Obsidian (`scripts/validate-research-live.mjs`, `scripts/eval-discovery-live.mjs`) can't open locked keys; pass keys to them directly.
