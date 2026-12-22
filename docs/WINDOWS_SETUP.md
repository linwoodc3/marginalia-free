# Setting up Marginalia, the knowledge-work suite and the Python runtime on Windows

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Written 2026-10-06 for the work network. Follow the steps in order. Each step
ends with a check; don't move on until the check passes.

You carry three folders from Google Drive (`coding_dir/move_ready/`):

| Folder | What it is | Ends up at |
| --- | --- | --- |
| `marginalia-move-ready-20261006-v2` | Marginalia source (renamed to `.txt`) | built, then `<vault>\.obsidian\plugins\marginalia\` |
| `knowledge-work-suite-move-ready-20261006-v2` | The 7-plugin suite (renamed to `.txt`) | `<vault>\.obsidian\plugins\marginalia\knowledge-work-suite\` (and optionally `%USERPROFILE%\.claude\knowledge-work-suite\`) |
| `marginalia-python-runtime-move-ready-20261006-v2` | Instructions and pinned package lists for the Python runtime. **No binaries.** | `C:\ProgramData\Marginalia\runtime\python\` once built |

What you need on the Windows machine before starting:

- Obsidian, and a vault.
- Node.js 20 or later (`node -v`). The installer refuses older versions.
- Any Python 3 to run `undo_prep_move.py` (standard library only). If there
  is none yet, do step 2 first and use that Python.
- An npm mirror (for `npm ci`), and a conda or pip mirror for step 2. If a
  mirror is missing, step 2 route B and step 3's offline note cover it.
- Admin rights once, for the sandbox install in step 6. On a managed machine
  this is an IT request.

Paths below use `C:\Work\` as the unpack folder and `C:\Vault` as the vault.
Use your own; paths with spaces are fine if you keep the quotes.

---

## 1. Restore the three folders

Download each folder from Drive into `C:\Work\`, then in PowerShell:

```powershell
cd C:\Work
python marginalia-move-ready-20261006-v2\undo_prep_move.py marginalia-move-ready-20261006-v2
python knowledge-work-suite-move-ready-20261006-v2\undo_prep_move.py knowledge-work-suite-move-ready-20261006-v2
python marginalia-python-runtime-move-ready-20261006-v2\undo_prep_move.py marginalia-python-runtime-move-ready-20261006-v2
```

`undo_prep_move.py` restores file names and binary bytes and checks every
file's SHA-256 against `TRANSFER_SHA256SUMS.txt`.

**Check:** each run ends without a checksum error. If one fails, download
that folder again; don't fix files by hand.

---

## 2. Build the Python analysis runtime

Basic chat and the document editors work without Python. Python backs data
analysis (`marginalia_analyze_data`, `marginalia_run_python`, the file
tools). Target: Python 3.12 with the 21 packages in
`runtime\requirements-analysis.txt`, at
`C:\ProgramData\Marginalia\runtime\python\`.

Use `C:\ProgramData`, not your user profile. The sandbox runs Python as a
separate `srt-sandbox` account, and Marginalia denies that account reads of
your home folder.

The files you need are in the restored
`marginalia-python-runtime-move-ready-20261006-v2\marginalia-python-runtime\`:

| File | Use |
| --- | --- |
| `runtime\requirements-analysis.txt` | The 21 packages, pinned to the working Mac environment |
| `runtime\requirements-analysis-win64.lock.txt` | All 48 packages including dependencies, resolved for Windows x64 + Python 3.12 |
| `runtime\requirements-analysis-win64.sha256.txt` | SHA-256 of each Windows wheel, to check a downloaded set |
| `src\agent\analysisPackages.json` | The list Marginalia itself checks |

All 48 Windows wheels were confirmed available on PyPI on 2026-10-06 with
`pip download --platform win_amd64 --python-version 3.12 --only-binary=:all:`.

Pick one route.

### Route A: the work network has a conda or pip mirror

With conda (Anaconda/Miniconda already installed):

```powershell
conda create --yes --prefix C:\ProgramData\Marginalia\runtime\python python=3.12
C:\ProgramData\Marginalia\runtime\python\python[.]exe -m pip install -r C:\Work\...\runtime\requirements-analysis.txt
```

Without conda, starting from any Python 3.12 the mirror can install
(python.org installer, "Install for all users", target
`C:\ProgramData\Marginalia\runtime\python`):

```powershell
C:\ProgramData\Marginalia\runtime\python\python[.]exe -m pip install -r C:\Work\...\runtime\requirements-analysis.txt
```

Point pip at the mirror with `%APPDATA%\pip\pip.ini`:

```ini
[global]
index-url = https://<your-pip-mirror>/simple
cert = C:\certs\work-ca-bundle.pem
```

Don't use a `python -m venv` here. A venv depends on its base Python
staying at the same path and isn't readable by the sandbox account if the
base sits under your profile.

### Route B: no mirror (build the pieces on a connected machine)

This needs an approved transfer for binaries. The Drive bundles carry text
only, so these files go by a separate route.

On the connected machine:

```shell
# 1. Relocatable Python for Windows (Astral's python-build-standalone, install_only build)
#    Download cpython-3.12.*-x86_64-pc-windows-msvc-install_only.tar.gz from
#    https://github.com/astral-sh/python-build-standalone/releases
# 2. The Windows wheels (works from a Mac)
python3 -m pip download -d winwheels \
  --platform win_amd64 --python-version 3.12 --implementation cp --abi cp312 \
  --only-binary=:all: -r runtime/requirements-analysis.txt
# 3. Check them against the recorded hashes
(cd winwheels && shasum -a 256 -c ../runtime/requirements-analysis-win64.sha256.txt)
```

Carry the `.tar.gz` and the `winwheels` folder across. On Windows:

```powershell
mkdir C:\ProgramData\Marginalia\runtime
tar -xzf cpython-3.12.*-install_only.tar.gz -C C:\ProgramData\Marginalia\runtime   # creates ...\runtime\python\
C:\ProgramData\Marginalia\runtime\python\python[.]exe -m pip install --no-index --find-links C:\Work\winwheels -r C:\Work\...\runtime\requirements-analysis-win64.lock.txt
```

`tar` ships with Windows 10 and 11.

### Route C: IT already provides an approved Python 3.10+

Install the same packages into a copy that lives under `C:\ProgramData`,
then use its `python[.]exe` in step 7. 3.12 is the verified version.

### Check (all routes)

```powershell
C:\ProgramData\Marginalia\runtime\python\python[.]exe -c "import numpy, pandas, scipy, statsmodels.api, matplotlib.pyplot, networkx, igraph, leidenalg, openpyxl, xlsxwriter, xlrd, pyxlsb, docx, pptx, lxml.etree, PIL.Image, rapidfuzz, pdfplumber, pypdfium2, charset_normalizer, textstat; print('ok')"
```

It must print `ok`. A failed import names the package to reinstall.

---

## 3. Build Marginalia from the restored source

```powershell
cd C:\Work\marginalia-move-ready-20261006-v2\marginalia
npm config set registry https://<your-npm-mirror>/
npm ci
npm run build
npm test            # optional; about 3 minutes
```

`npm run build` creates `main.js`, `doc-tools.cjs`,
`marginalia-analysis-mcp.cjs`, `pdf.worker.mjs`, `sql-wasm.wasm` and
`fonts\`. These aren't in the bundle because they are build output.

`npm ci` also installs `@anthropic-ai/sandbox-runtime`, which contains the
Windows sandbox helper at
`node_modules\@anthropic-ai\sandbox-runtime\vendor\srt-win\x64\srt-win[.]exe`.

**Check:** `dir main.js, sql-wasm.wasm, marginalia-analysis-mcp.cjs` lists
all three. On 2026-10-06 the same source passed typecheck and 333 of 333
tests on macOS.

No npm mirror: run `npm ci && npm run build` on a connected machine from
the same commit and carry the built files listed above across by an
approved binary route.

### Shorter route: the setup script

After the build passes, `setup-marginalia[.]cmd` (beside
`deploy\windows\setup-marginalia[.]ps1` in the restored source) can replace
steps 4 to 6 and step 8. It installs into one vault, keeps settings and
conversations, checks every copied file, turns Marginalia on, and, if
Node.js rejects your network's certificate, saves the certificates Windows
trusts to a file and sets `NODE_EXTRA_CA_CERTS`.

If the restored `deploy\windows` folder has `make_windows_setup.py` but not
the two setup files, rebuild them first (they are carried inside that Python
file because the move does not allow Windows script types):

```powershell
python deploy\windows\make_windows_setup.py
```

It prints "All files match their recorded SHA-256." when both files are exact.

Double-click `setup-marginalia[.]cmd`. When it asks for the Marginalia ZIP,
paste the path of the built folder instead (the folder from step 3 that
contains `main.js`). The move tooling never carries `[.]bat` files, so the
launcher is a `[.]cmd` file; it works the same way.

On this network the script cannot download OpenCode unless npm points at
the mirror, so either set the mirror first (`npm config set registry …`)
or put `opencode[.]exe` in `%LOCALAPPDATA%\Marginalia\bin` as in step 4. The
sandbox install (step 6) and Python settings (step 7) are still separate.

---

## 4. Assemble the install folder

```text
C:\Work\marginalia-airgap-install\
  install-marginalia[.]ps1
  plugins\
    marginalia\
      main.js  styles.css  manifest.json  versions.json
      doc-tools.cjs  marginalia-analysis-mcp.cjs  pdf.worker.mjs  sql-wasm.wasm
      fonts\  assets\
      knowledge-work-suite\        (step 5)
  vendor\
    opencode[.]exe                   (required)
    pandoc[.]exe                     (optional: Share -> Export as Word)
```

```powershell
$src = 'C:\Work\marginalia-move-ready-20261006-v2\marginalia'
$pkg = 'C:\Work\marginalia-airgap-install'
New-Item -ItemType Directory -Force "$pkg\plugins\marginalia", "$pkg\vendor" | Out-Null
Copy-Item "$src\deploy\windows\install-marginalia[.]ps1" $pkg
foreach ($f in 'main.js','styles.css','manifest.json','versions.json','doc-tools.cjs','marginalia-analysis-mcp.cjs','pdf.worker.mjs','sql-wasm.wasm') {
  Copy-Item "$src\$f" "$pkg\plugins\marginalia\" }
Copy-Item "$src\fonts", "$src\assets" "$pkg\plugins\marginalia\" -Recurse
```

**Get `opencode[.]exe`.** From the npm mirror:

```powershell
npm pack opencode-windows-x64-baseline@1.18.34
tar -xzf opencode-windows-x64-baseline-1.18.34.tgz
Copy-Item package\bin\opencode[.]exe C:\Work\marginalia-airgap-install\vendor\
```

`-baseline` runs on any x64 CPU. The non-baseline build is faster but won't
start on a CPU without AVX2. 1.18.34 is the version pinned in
`docs\RUNTIME_PACKAGING.md`; the Mac currently runs 1.18.31.

Without an npm mirror, run the same `npm pack` on a connected machine
(it works from a Mac) and carry `opencode[.]exe` across.

---

## 5. Add the knowledge-work suite

Marginalia loads the suite's skills from
`<plugin folder>\knowledge-work-suite\`. On the Mac this is a symlink.
On Windows, copy it:

```powershell
Copy-Item 'C:\Work\knowledge-work-suite-move-ready-20261006-v2\knowledge-work-suite' `
  'C:\Work\marginalia-airgap-install\plugins\marginalia\knowledge-work-suite' -Recurse
python 'C:\Work\marginalia-airgap-install\plugins\marginalia\knowledge-work-suite\scripts\validate_suite.py'
```

Marginalia reads `knowledge-work-suite\registry.json` and offers each
listed plugin's `skills\`. Nothing else needs configuring.

If you also use Claude Code on this machine, install the suite there as
well; see the suite's `MOVING.md` §2. Copy it to
`%USERPROFILE%\.claude\knowledge-work-suite` and run
`claude plugin marketplace add` on that path. Its hooks need Node on PATH.

---

## 6. Run the installer, then the one-time sandbox install

```powershell
powershell[.]exe -NoProfile -ExecutionPolicy Bypass -File C:\Work\marginalia-airgap-install\install-marginalia[.]ps1
```

This runs the installer without changing PowerShell's script policy.

It asks for the vault path, checks Node 20+, checks `opencode[.]exe` runs,
copies the plugins (keeping existing settings and conversations) and puts
tools in `%LOCALAPPDATA%\Marginalia\bin`. Marginalia searches that folder
itself; no PATH change is needed.

**Sandbox (admin, once per machine).** Every Python run goes through the
sandbox; without it, analysis stops with a setup error. Copy the helper
into the runtime folder and run the install from an elevated PowerShell:

```powershell
$rt = 'C:\ProgramData\Marginalia\runtime'
New-Item -ItemType Directory -Force "$rt\sandbox" | Out-Null
$sr = 'C:\Work\marginalia-move-ready-20261006-v2\marginalia\node_modules\@anthropic-ai\sandbox-runtime'
Copy-Item "$sr\vendor\srt-win\x64\srt-win[.]exe" "$rt\sandbox\"
node "$sr\dist\cli.js" windows-install
```

This creates a local `srt-sandbox` account and machine-wide Windows
Filtering Platform rules that block that account's network access. It is
idempotent. **Clear it with IT first on a managed machine.** Windows
support in sandbox-runtime is alpha. To remove it later:
`node "$sr\dist\cli.js" windows-uninstall`.

---

## 7. Point Marginalia at Python, Node and the sandbox helper

Create `C:\Vault\.obsidian\plugins\marginalia\analysis-runtime.yaml`:

```yaml
schema: 1
python_executable: 'C:\ProgramData\Marginalia\runtime\python\python[.]exe'
node_executable: 'C:\Program Files\nodejs\node[.]exe'
srt_win_path: 'C:\ProgramData\Marginalia\runtime\sandbox\srt-win[.]exe'
```

Keep the single quotes; they preserve the backslashes. Use the real path
from `(Get-Command node).Source` for `node_executable`. The installer never
overwrites this file.

---

## 8. Corporate TLS proxy (certificates)

If the network inspects TLS, OpenCode's calls to the model service fail
with `self-signed certificate in certificate chain` or
`unable to get local issuer certificate`. Marginalia passes its own
environment to OpenCode, so set the CA bundle as a user environment
variable and restart Obsidian:

```powershell
[Environment]::SetEnvironmentVariable('NODE_EXTRA_CA_CERTS', 'C:\certs\work-ca-bundle.pem', 'User')
```

The bundle must be PEM text. The same file serves `pip.ini` (step 2) and
npm (`npm config set cafile C:\certs\work-ca-bundle.pem`).

This workaround hasn't been tested on the work network yet. Record the
exact error if it still fails.

---

## 9. Connect a model and check everything

1. Restart Obsidian. Settings → Community plugins → enable Marginalia.
2. Settings → Marginalia → **Agent runtime** shows OpenCode found.
3. Add the work network's model service (API address and key), choose it
   as Primary, use **Test runtime**, then send a short message.
4. Ask: *"what does your analysis runtime look like?"* Expect
   `source: manifest`, Python 3.12, and every package `ok`.
5. Ask it to profile a small CSV. This is the first real sandboxed run.
6. Ask it to save a matplotlib chart to `output/`.
7. Open the Skills menu and confirm the suite's skills are listed
   (for example `frame-work`, `numbers-check`).

The full Windows acceptance list (paths with spaces and Unicode, stop and
resend, Office round trips, exports, denied reads) is in
`docs\WINDOWS_READINESS_REVIEW.md`, "Windows acceptance before release".

---

## When something fails

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Installer: "Marginalia package is incomplete: missing …" | Step 3 build output not copied | Rerun `npm run build`, recopy step 4's file list |
| Installer: "no vendor\opencode[.]exe" | Step 4 skipped | Add `opencode[.]exe` to `vendor\` |
| OpenCode not found in Settings | Installer not run, or Obsidian not restarted | Rerun the installer; restart Obsidian |
| Certificate error on first message | TLS inspection | Step 8 |
| `sandbox_unavailable` | Sandbox install not done, or wrong `srt_win_path` | Step 6, then step 7's path |
| `python_unavailable` | Wrong `python_executable`, or a session started before the YAML existed | Fix the path; start a new conversation |
| `missing_package` or `broken` | Package missing or wrong platform wheel | Rerun step 2's install, then step 2's check |
| Analysis can't read Python files | Python under your user profile | Move it to `C:\ProgramData\Marginalia\runtime\python` |
| No suite skills listed | Suite not under the plugin folder | Step 5 |

## What was and wasn't verified

Verified on macOS on 2026-10-06: typecheck clean, 333 of 333 tests pass,
the build succeeds, and all Windows wheels for the pinned packages exist.
The Windows code paths (`[.]cmd` quoting, UNC paths, `srt-win` launch,
`taskkill` cleanup, UTF-8 decoding) have regression tests.

Not verified, because it needs a Windows machine: a native install, the
sandbox account and firewall rules, a real model call through the work
proxy, and Office round trips in Word, Excel and PowerPoint. Run step 9 and
the acceptance list before relying on it.
