# Preparing the Marginalia air-gap install zip

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Do this once, on a machine WITH internet access, before transferring anything
to the air-gapped Windows machine.

## 1. Zip layout

Build this folder structure, then zip the whole `marginalia-airgap-install`
folder:

```
marginalia-airgap-install/
  install-marginalia[.]ps1        (the installer from this folder)
  plugins/
    marginalia/                 complete runtime files — see below
    pdf-plus/                   (or whichever other Obsidian plugins you want)
    <other-plugin-id>/
  vendor/
    opencode[.]exe                 (see step 2 — required)
    pandoc[.]exe                   (optional — only Share -> Export as Word needs it)
```

Each folder under `plugins/` must be named with that plugin's real ID (the
same name Obsidian's plugins folder uses), since the installer copies each
one straight into `<vault>/.obsidian/plugins/<name>/`.

## 2. Getting vendor/opencode[.]exe — verified, not guessed

`opencode-ai` (the npm package) is a thin meta-package. Its postinstall
script picks ONE platform+CPU-specific package and copies that package's own
`bin/opencode[.]exe` out — confirmed by reading opencode-ai's actual
`package.json` and `postinstall.mjs`. The real binary lives inside that
platform package, not inside `opencode-ai` itself:

- `opencode-windows-x64` — modern CPUs (AVX2)
- `opencode-windows-x64-baseline` — older CPUs without AVX2
- `opencode-windows-arm64` — ARM64 Windows (no baseline variant)

Since npm's own postinstall step needs registry access (which the air-gapped
machine won't have), do this part on the connected machine instead — verified
live, this works from any OS, including macOS/Linux, since `npm pack` only
downloads a tarball, it doesn't need to execute on the target platform:

```
npm pack opencode-windows-x64@<version>
tar -xzf opencode-windows-x64-<version>.tgz
# verified: the real binary is at package/bin/opencode[.]exe
cp package/bin/opencode[.]exe vendor/opencode[.]exe
```

Replace `<version>` with the opencode-ai version you're targeting (`npm view
opencode-ai version` on the connected machine). If you don't know whether the
target Windows machine's CPU supports AVX2 (most machines from the last
~10 years do), use the `-baseline` package instead — it's slower but works
everywhere; the AVX2 build simply fails to run at all on a CPU that lacks it.

## 3. Pandoc (optional)

Only needed for Marginalia's Share -> Export as Word action. Get a portable
`pandoc[.]exe` from pandoc.org's Windows release and drop it in `vendor/` — no
special extraction needed, it ships as a plain [.]exe.

## 4. Include every plugin runtime file

Run `npm run build` in the checkout, then package `main.js`, `styles.css`,
`manifest.json`, `versions.json`, `doc-tools.cjs`, `marginalia-analysis-mcp.cjs`,
`pdf.worker.mjs`, `sql-wasm.wasm`, `fonts/`, and `assets/` under
`plugins/marginalia/`. Do not package `data.json`, conversation history,
scratch folders, node_modules, or the Mac Python environment.

The installer requires Node.js 20 or later. It validates plugin IDs,
checks OpenCode runs, preserves existing settings and conversations, and
installs tools under `%LOCALAPPDATA%\Marginalia\bin`. Marginalia searches
that folder directly; no PATH edit is needed. The installer does not open
public API-key pages. Obtain the API address and key for the model service
available on the target network, then enter them in Marginalia Settings.

Data analysis is a separate runtime install. Package Windows Python and
`srt-win[.]exe` following [RUNTIME_PACKAGING.md](../../docs/RUNTIME_PACKAGING.md),
complete the one-time sandbox installation, and set `python_executable`,
`node_executable`, and `srt_win_path` in `analysis-runtime.yaml`. Basic chat
and JavaScript document tools do not require Python.

## 5. Transfer

Zip the whole `marginalia-airgap-install` folder and carry it across
whatever your approved transfer path is. On the target machine: extract
anywhere, open PowerShell in that folder and run
`powershell[.]exe -NoProfile -ExecutionPolicy Bypass -File .\install-marginalia[.]ps1`,
then follow the prompts. (This runs the installer without changing
PowerShell's script policy.)

### Optional: checksum the zip for basic tamper-evidence

This is NOT a signature — it only proves the file wasn't corrupted or
altered in transit (a bit flip on a USB drive, a botched copy), not who
produced it. Skip it if that's not a concern for how you're moving the
file; add it if you want a cheap way to notice the zip changed between
"built it" and "installed it."

On the machine where you built the zip:

```
shasum -a 256 marginalia-airgap-install.zip > marginalia-airgap-install.zip.sha256
```

Carry both files across together. On the target Windows machine, before
running the installer:

```
certutil -hashfile marginalia-airgap-install.zip SHA256
```

Compare the output against the `.sha256` file by eye — if they don't
match, don't run the installer; re-transfer the zip instead.
