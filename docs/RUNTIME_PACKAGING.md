# Packaging the Marginalia runtime for Windows and Linux

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

This guide covers how to build the **runtime**, everything Marginalia needs
outside its own plugin files, as one per-platform download. You can ship it
next to the plugin or as a separate offline download (including for
air-gapped machines).

Everything here is built from a connected macOS machine. No step needs a
Windows or Linux build host, but each bundle **must be verified on its
target OS** (step 7).

---

## 1. What "the runtime" is

The plugin files (`main.js`, `styles.css`, `manifest.json`, `doc-tools.cjs`,
`marginalia-analysis-mcp.cjs`, `pdf.worker.mjs`, `sql-wasm.wasm`, `fonts/`)
are the same on every OS. The runtime is everything that is **not**:

| Piece | Why it's needed | Where the code looks for it |
| --- | --- | --- |
| **OpenCode** binary | The agent runtime the AI Partner pane drives | `PATH` + common dirs ([runtimeDetector.ts](../src/agent/runtimeDetector.ts)), or the override path in Settings |
| **Node.js ≥ 20.11** | Runs `doc-tools.cjs`, and OpenCode launches the analysis MCP as a bare `node marginalia-analysis-mcp.cjs` ([openCodeBridge.ts:110](../src/agent/openCodeBridge.ts#L110)) | `PATH` only |
| **Python 3.12 + analysis packages** | Backs `marginalia_run_python` / `marginalia_analyze_data` | `analysis-runtime.yaml` in the plugin folder, then `<plugin>/.marginalia-python/` ([analysisRuntimeDescriptor.ts](../src/agent/analysisRuntimeDescriptor.ts)) |
| **Optional R 4.4 + basic analysis packages** | Backs `marginalia_run_r` | `<plugin>/.marginalia-r/bin/Rscript` or `MARGINALIA_ANALYSIS_R_PATH`; build with `npm run setup:analysis-r`, then extract the conda-pack archive and run `conda-unpack` at its final path. The bundled builder currently supports macOS and Linux. |
| **Sandbox helpers** | `@anthropic-ai/sandbox-runtime` wraps every Python run | Windows: `srt-win[.]exe` + a one-time admin install. Linux: `bwrap` and `socat` system packages. No ripgrep: the sandbox's file scan is answered by Marginalia's own Node code (`rgCompat.ts`), and OpenCode's ripgrep tools are replaced by Marginalia's search tools |

**Python is built by `scripts/build-standalone-python.mjs`** for every
platform, macOS included (see [ANALYSIS_RUNTIME.md](ANALYSIS_RUNTIME.md#building-it)).
The result is relocatable, pinned, and the only Python Marginalia will use;
Marginalia no longer builds or falls back to conda.

---

## 2. Target layout

Build one folder per target, named
`marginalia-runtime-<os>-<arch>-<runtimeVersion>`:

```text
marginalia-runtime-windows-x64-1/
  bin/
    opencode[.]exe
    rg[.]exe
    pandoc[.]exe                 (optional)
  node/                        (portable Node; node[.]exe at the top level)
  python/                      (python-build-standalone + site-packages)
    python[.]exe
    Lib/site-packages/...
  sandbox/
    srt-win[.]exe
    installer/                 (sandbox-runtime package, for the one-time admin install)
  install[.]ps1
  RUNTIME_MANIFEST.json        (versions + sha256 of every binary)

marginalia-runtime-linux-x64-1/
  bin/
    opencode
    rg
    pandoc                     (optional)
  node/                        (portable Node; bin/node)
  python/
    bin/python3
    lib/python3.12/site-packages/...
  install[.]sh
  RUNTIME_MANIFEST.json
```

**Install locations on the user's machine** (outside the vault, so one
install serves every vault):

- Windows: `C:\ProgramData\Marginalia\runtime\`. This is deliberately
  **not** `%LOCALAPPDATA%`. The Windows sandbox runs Python as a separate
  `srt-sandbox` account, and sandbox-runtime's own docs warn that per-user
  profile installs aren't reliably readable by that account. Marginalia
  also adds the user's home folder to `denyRead`.
- Linux: `~/.local/share/marginalia/runtime/`.

The plugin finds Python through `analysis-runtime.yaml`, which the installer
writes. This already works with today's code; see
[ANALYSIS_RUNTIME.md](ANALYSIS_RUNTIME.md).

### 2b. Alternative: Python inside the plugin folder

Today's code already supports this with **no manifest and no code
change**. [localAnalysisPythonPath](../src/agent/analysisRuntimeDescriptor.ts#L114)
looks for:

- Windows: `<vault>\.obsidian\plugins\marginalia\.marginalia-python\python[.]exe`
- Linux: `<vault>/.obsidian/plugins/marginalia/.marginalia-python/bin/python`

To use it, put the contents of `python/` from step 4c in
`.marginalia-python/` instead of `runtime/python/`:

```shell
# from the plugin folder being packaged
cp -R build/cache/python/. .marginalia-python/
# then install packages exactly as in 4c, with SITE pointing inside .marginalia-python/
# Linux only: the code wants bin/python, the standalone build provides bin/python3
[ -e .marginalia-python/bin/python ] || ln -s python3 .marginalia-python/bin/python
```

Ship it as part of a **per-OS plugin archive**
(`marginalia-plugin-windows-x64.zip`, `marginalia-plugin-linux-x64.tar.gz`),
because the Python files only work on the OS they were built for. The rest
of the runtime (OpenCode, Node, `rg`, the sandbox pieces) still goes in a
machine-wide location. Those binaries aren't per-vault anyway, and on
Windows the sandbox install is machine-wide no matter what.

Trade-offs compared with the separate location in §2:

| | Plugin folder (`.marginalia-python/`) | Separate location + `analysis-runtime.yaml` |
| --- | --- | --- |
| Path known at setup | Automatic: fixed relative to the plugin | The installer writes it once per vault |
| Code changes | None | None |
| Disk use | ~250 MB copied into **every vault** | One copy per machine |
| Sync | Obsidian Sync, OneDrive, or Dropbox may try to sync thousands of `.pyd`/`[.]so` files. Exclude `.obsidian/plugins/marginalia/.marginalia-python` | Not affected |
| Windows sandbox | Python sits under the user's profile, which Marginalia puts in `denyRead`. Marginalia adds explicit `allowRead` ACEs for the interpreter folder, which *should* override that, but **test this on Windows** (step 7.4) before you rely on it | Under `C:\ProgramData`, outside the denied home folder |
| Plugin updates | Re-copying the plugin folder must keep `.marginalia-python/` (or ship it again) | The plugin and runtime update separately |

**Recommendation:** use the plugin folder if most users have one vault and
it isn't in a synced folder. It's the simplest thing to ship and needs no
setup step. Otherwise, or if the Windows sandbox test in step 7.4 fails,
use the separate location.

---

## 3. Pin versions

Create `runtime/versions.env` in the repo and source it in every step below.
That way each bundle is reproducible and recorded in `RUNTIME_MANIFEST.json`.

```shell
RUNTIME_VERSION=1
OPENCODE_VERSION=1.18.34          # npm view opencode-ai version
NODE_VERSION=22.22.2              # any LTS >= 20.11
PY_MINOR=3.12
SANDBOX_RUNTIME_VERSION=0.0.77    # must match package.json
RG_VERSION=14.1.1
```

Create `runtime/requirements-analysis.txt` with pinned versions of every
package in [src/agent/analysisPackages.json](../src/agent/analysisPackages.json)
(21 packages; every dependency is pinned in `runtime/constraints-standalone.txt`).
Leave versions unpinned and two bundles built a week apart will differ.

---

## 4. Build each piece

All commands run from the repo root on the Mac. Set the target first:

```shell
source runtime/versions.env
T=windows   # or: linux
OUT="build/marginalia-runtime-$T-x64-$RUNTIME_VERSION"
mkdir -p "$OUT/bin" "$OUT/node" "$OUT/python" build/cache && cd build/cache
```

### 4a. OpenCode

`opencode-ai` is a meta-package. The real binary is inside a per-platform
package (this is already documented in
[deploy/windows/PREPARE.md](../deploy/windows/PREPARE.md)):

```shell
# Windows: opencode-windows-x64 (needs AVX2) or opencode-windows-x64-baseline (any x64 CPU)
# Linux:   opencode-linux-x64 (glibc), -baseline (no AVX2), or -musl (Alpine)
PKG=opencode-$T-x64-baseline
npm pack "$PKG@$OPENCODE_VERSION"
mkdir -p oc && tar -xzf "$PKG-$OPENCODE_VERSION.tgz" -C oc
cp oc/package/bin/opencode* "../../$OUT/bin/"
```

Use `-baseline` unless you know every target CPU has AVX2. The non-baseline
build doesn't run slowly on an older CPU; it doesn't start at all.

### 4b. Portable Node

```shell
# Windows
curl -LO "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip"
unzip -q "node-v$NODE_VERSION-win-x64.zip" && cp -R "node-v$NODE_VERSION-win-x64/." "../../$OUT/node/"

# Linux
curl -LO "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz"
tar -xJf "node-v$NODE_VERSION-linux-x64.tar.xz" && cp -R "node-v$NODE_VERSION-linux-x64/." "../../$OUT/node/"
```

Check each download against `SHASUMS256.txt` from the same nodejs.org
folder.

### 4c. Python (python-build-standalone)

Build it with the script; it downloads the pinned build, checks its SHA-256,
installs wheels for the target platform, adds the syllable dictionary,
trims, and precompiles:

```shell
node scripts/build-standalone-python.mjs --platform $T-x64 --out "$OUT/python" \
  --host-python /path/to/python3.12   # only needed to precompile for another OS
```

Everything it does, the platform floors (macOS 14, glibc 2.28), and the
checks to run on the target are in
[ANALYSIS_RUNTIME.md](ANALYSIS_RUNTIME.md#building-it).

### 4d. ripgrep and Pandoc

```shell
# Windows
gh release download "$RG_VERSION" --repo BurntSushi/ripgrep --pattern "ripgrep-$RG_VERSION-x86_64-pc-windows-msvc.zip"
# Linux (musl build = static, runs on any distro)
gh release download "$RG_VERSION" --repo BurntSushi/ripgrep --pattern "ripgrep-$RG_VERSION-x86_64-unknown-linux-musl.tar.gz"
```

Copy `rg`/`rg[.]exe` into `$OUT/bin/`. Pandoc is optional: get the Windows
`.zip` or the Linux `amd64.tar.gz` from github.com/jgm/pandoc/releases
and copy `pandoc`/`pandoc[.]exe` into `$OUT/bin/`.

### 4e. Sandbox pieces

**Windows.** Ship `srt-win[.]exe` plus a small copy of sandbox-runtime so the
user can run the one-time install with no npm registry access:

```shell
mkdir -p "../../$OUT/sandbox/installer"
cp ../../node_modules/@anthropic-ai/sandbox-runtime/vendor/srt-win/x64/srt-win[.]exe "../../$OUT/sandbox/"
npm install --prefix "../../$OUT/sandbox/installer" --omit=dev --no-package-lock \
  "@anthropic-ai/sandbox-runtime@$SANDBOX_RUNTIME_VERSION"
```

(Its dependencies are pure JS, so installing them on the Mac is fine.)

**Linux.** `bwrap`, `socat`, and `rg` must be real system binaries.
bubblewrap needs a setuid or user-namespace setup that a tarball can't
provide. Two things to do:

1. Document the prerequisite (the installer checks for it):
   `sudo apt-get install bubblewrap socat ripgrep` (Fedora: `dnf install`).
   On air-gapped Debian/Ubuntu, pull the `.deb` files on a connected machine
   of the **same release** with `apt-get download bubblewrap socat` and ship
   them in a `debs/` subfolder.
2. Copy `apply-seccomp` **into the plugin folder**, not the runtime. It
   gets resolved relative to `marginalia-analysis-mcp.cjs`:
   ```shell
   mkdir -p vendor/seccomp/x64
   cp node_modules/@anthropic-ai/sandbox-runtime/vendor/seccomp/x64/apply-seccomp vendor/seccomp/x64/
   ```
   It's optional. Without it, sandbox-runtime only logs "seccomp not
   available - unix socket access not restricted".

### 4f. Manifest and archive

Write `RUNTIME_MANIFEST.json` listing each component, its version, its
source URL, and a `sha256` of every executable. Then archive the bundle:

```shell
cd build
zip -qr  "marginalia-runtime-windows-x64-$RUNTIME_VERSION.zip"    "marginalia-runtime-windows-x64-$RUNTIME_VERSION"
tar -czf "marginalia-runtime-linux-x64-$RUNTIME_VERSION.tar.gz"   "marginalia-runtime-linux-x64-$RUNTIME_VERSION"
shasum -a 256 marginalia-runtime-* > SHA256SUMS
```

Use `tar` for Linux. `zip` from macOS can drop the executable bit, and then
`opencode`, `node`, and `python3` won't run. If you have to use zip,
`install[.]sh` must `chmod +x` them.

---

## 5. What the installers must do

### `install[.]ps1` (Windows)

1. Copy the bundle to `C:\ProgramData\Marginalia\runtime\` (use `robocopy /MIR`).
2. Prepend `…\runtime\bin` and `…\runtime\node` to the **User** PATH. Read
   and write only the User scope, as the earlier batch installer did. Marginalia now detects these standard folders without a PATH edit. Don't use `setx PATH %PATH%`.
3. Ask for the vault path and write
   `<vault>\.obsidian\plugins\marginalia\analysis-runtime.yaml`:
   ```yaml
   schema: 1
   python_executable: C:\ProgramData\Marginalia\runtime\python\python[.]exe
   ```
4. Run the one-time sandbox install. This needs admin (one UAC prompt):
   ```powershell
   & "$rt\node\node[.]exe" "$rt\sandbox\installer\node_modules\@anthropic-ai\sandbox-runtime\dist\cli.js" windows-install
   ```
   It creates a local `srt-sandbox` account and machine-wide WFP firewall
   filters. **On managed work machines, clear this with IT first.** It's
   the one step a standard user can't do, and policy may block it.
5. Smoke test: `opencode --version`, `node -v`, and
   `python[.]exe -c "import numpy, pandas, scipy, docx, pptx"`.

### `install[.]sh` (Linux)

1. `mkdir -p ~/.local/share/marginalia && cp -a <bundle> ~/.local/share/marginalia/runtime`.
2. Symlink `runtime/bin/*` and `runtime/node/bin/node` into `~/.local/bin`.
   `runtimeDetector.ts` already searches that folder even when Obsidian
   wasn't started from a shell.
3. Write `analysis-runtime.yaml` with
   `python_executable: /home/<user>/.local/share/marginalia/runtime/python/bin/python3`.
4. Check for `bwrap` and `socat` and stop with the install command if
   either is missing.
5. On **Ubuntu 24.04+**, check
   `sysctl kernel.apparmor_restrict_unprivileged_userns`. If it's `1`,
   bubblewrap can't build its sandbox. The user (or IT) has to set it to
   `0`, or add an AppArmor profile for `bwrap`. Print this clearly; don't
   change it silently.
6. Run the same smoke test.

---

## 6. Windows runtime integration

The plugin now passes the Windows helper path, uses the sandbox SDK's
argument-array launch method with `shell: false`, and launches Python through
PowerShell with literal paths. Configure the installed runtime in the plugin:

```yaml
schema: 1
python_executable: 'C:\ProgramData\Marginalia\runtime\python\python[.]exe'
node_executable: 'C:\ProgramData\Marginalia\runtime\node\node[.]exe'
srt_win_path: 'C:\ProgramData\Marginalia\runtime\sandbox\srt-win[.]exe'
```

Single-quoted YAML preserves Windows backslashes. Optional `read_paths`
still adds interpreter read locations. `MARGINALIA_SRT_WIN_PATH` overrides
the manifest helper path. Without either, Windows checks the standard
ProgramData runtime location, then `<plugin>/sandbox/srt-win[.]exe`.
Missing helpers fail as setup problems; analysis never runs without its sandbox.

The manifest's Node executable is used by both the analysis MCP server and
the document editor runner. Windows auto-detection also searches the runtime
bin/node folders and the air-gap installer's LocalAppData bin folder.
Settings → Check document and data tools reports discovered paths and missing
components. It does not certify the sandbox account or firewall installation.

These code paths have local regression coverage. **Native Windows sandbox,
ACL, firewall and installer validation remains required** before release.


## 7. Verify on each target (don't skip)

Cross-building from a Mac proves the files exist, not that they run. On a
clean Windows VM and a clean Linux VM:

1. Extract the bundle, run the installer, restart Obsidian.
2. Settings → Marginalia → **Agent runtime** should show OpenCode as found.
3. In the AI Partner pane, ask: *"what does your analysis runtime look
   like?"* `marginalia_analysis_runtime_info` should report
   `source: manifest`, Python 3.12, and every package as `ok` (installed and
   importable). Any `missing` or `broken` entry names the module and its error.
4. Ask it to profile a small CSV. This runs `marginalia_analyze_data`
   through the sandbox for real. It's the step that catches the sandbox
   problems in §6 and the Ubuntu AppArmor problem in §5.
5. Ask it to save a matplotlib chart to `output/`. This checks the
   scratch-folder write grant and copying the result back out.

You can automate steps 1 and 3–5 later as a GitHub Actions job on
`windows-latest` and `ubuntu-latest` (the repo already runs both in
[test.yml](../.github/workflows/test.yml)). That job downloads the bundle
artifact and runs `python -c "import …"` plus a direct
`node marginalia-analysis-mcp.cjs` smoke call.

---

## 8. Shipping options

| Option | When to use it |
| --- | --- |
| **Separate runtime download** (this guide) | Default. Plugin updates stay small (~10 MB), and the runtime (~250–400 MB) changes only when OpenCode, Node, or Python changes. Version the two separately and have the plugin check `RUNTIME_MANIFEST.json`'s `runtimeVersion` against a minimum. |
| Plugin + runtime in one archive | Air-gapped one-time installs. Put the runtime archive next to `plugins/` in the existing `marginalia-airgap-install` layout, and have the installer do both. |
| Python inside the plugin folder (`.marginalia-python/`) | Single-vault users whose vault isn't synced. Ship per-OS plugin archives; see §2b for the trade-offs. |

Also note: [dist/INSTALL.md](../dist/INSTALL.md) is out of date. It still
tells users to install LibreOffice, which was removed in `66500d5`/`9eaefcd`.
Replace it once the runtime bundle exists.
