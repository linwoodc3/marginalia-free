# Windows and Linux full installers

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

These are install packages for a new computer. Each package contains a verified
Pro-capable Marginalia release ZIP. Without a key, Marginalia runs with Free
features. The installer can save a Pro or Team key in the new vault; Marginalia
checks it offline when the vault opens. No key is included in an installer.

Build from the matching `win32-x64` and `linux-x64` Pro release ZIPs:

```sh
python3 scripts/build-full-installers.py \
  --windows /path/to/marginalia-plugin-win32-x64.zip \
  --linux /path/to/marginalia-plugin-linux-x64.zip \
  --out /path/to/output
```

The builder rejects a mismatched platform or edition and checks every file
against `RELEASE_MANIFEST.json`. It emits two ZIPs and SHA-256 files. Keep a
release's installer ZIP and checksum together. The Linux build also requires
the pinned `@anthropic-ai/sandbox-runtime` package installed in this checkout
for its native `apply-seccomp` helper.

## What setup does

**Windows x64:** Extract the installer and double-click
`setup-marginalia[.]cmd`. Setup installs Node.js and Obsidian if missing, creates
or uses a vault, checks and installs Marginalia, then offers a private key
prompt. It installs OpenCode, Claude Code, and Codex. For a package with the
bundled Python runtime, it requests administrator approval for the one-time
Windows sandbox install, puts Python under `C:\ProgramData\Marginalia\runtime`,
and writes the vault's `analysis-runtime.yaml`.

**Debian/Ubuntu x86-64:** Extract the installer, open a terminal in that folder and run `install[.]sh` with the Bourne-Again shell (the default Ubuntu terminal shell).
The script's source is `installer/linux/setup-linux`; the build renames it in the package.
Setup installs the system packages used by the Python sandbox, checks or
installs Node.js and Obsidian, creates or uses a vault, checks and installs
Marginalia, and offers the same private key prompt. It installs OpenCode,
Claude Code, and Codex through their official installers. It checks the
bundled Python packages and registers the vault with Obsidian.

Both paths need an internet connection for missing applications and chat
runtimes. The user still chooses and connects an AI account or model inside
Marginalia. The Windows sandbox setup needs administrator approval. Linux
currently supports Debian and Ubuntu with `apt` on x86-64.

## Release gate

The archive build and static checks do not prove a fresh-machine install.
Before publishing, run each ZIP on a clean machine of its target OS: Free
without a key, Pro with a valid key, Team with a valid key, a real answer on
each available chat runtime, a Python analysis task, and a rerun that keeps
settings and conversations. Record the OS version, installer hash, result,
and any steps that needed manual repair. Do not change the public install
guide's platform availability claim until these runs pass.
