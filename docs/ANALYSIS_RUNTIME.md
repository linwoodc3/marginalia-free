# Marginalia analysis runtimes

## R analysis

Marginalia also offers `marginalia_run_r` when a working R runtime is present.
Choose Python or R for a task; Marginalia runs the language you choose and reports
the executable it used. R runs in the same offline scratch sandbox as Python:
input files are copied in by basename, and only files written to `output/` are
copied back after a successful run. R does not yet support the `databases`
write-back option on `run_python`.

Build a private basic R stack with Miniconda or Anaconda on macOS or Linux:

```shell
npm run setup:analysis-r
```

This creates `.marginalia-r/` with R 4.4, ggplot2, dplyr, and readr from
conda-forge, records an explicit package list, and writes a same-platform
`.marginalia-r.tar.gz` with `conda-pack`. Marginalia detects the local folder
automatically after a restart. To install the archive elsewhere, extract it
as `<plugin>/.marginalia-r/` and run its `bin/conda-unpack` once at that final
path. A plain copy of a Conda environment is not a supported move. For an
existing R installation, set `MARGINALIA_ANALYSIS_R_PATH` to its `Rscript`
executable before starting the analysis server. `marginalia_analysis_runtime_info`
reports Python and R separately; `run_r` is hidden when R cannot be probed.

The R archive is a separate file in a Pro or personal plugin handoff when it has been built. It must
be unpacked after installation before `run_r` is available. Builds and
installations require testing on the destination OS and architecture. The
bundled R builder has not been implemented for Windows.

## Installed by the Pro and Team installers

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

The Pro and Team installers ask whether to install Python, R or both, then run
`skills/marginalia-obsidian-sync/scripts/runtimes[.]mjs` from the installed plugin. It:

1. downloads micromamba (one-file conda) pinned with its SHA-256 in
   `skills/marginalia-obsidian-sync/runtimes/micromamba[.]json`;
2. creates each environment from `runtimes/<python|r>-<platform>[.]lock[.]txt`: an exact
   list of conda-forge package files, each with its SHA-256, so every computer of a kind
   gets the same packages (Python 3.12.15 with the packages below; R 4.4.3 with ggplot2,
   dplyr and readr);
3. checks that the packages import and run, and that the syllable dictionary loads;
4. registers the result in the plugin's `analysis-runtime[.]yaml` (`python_executable`,
   `r_executable`, `read_paths`), keeping any other settings there.

Environments live outside the vault, so one install serves every vault:
`%ProgramData%\Marginalia\runtime` on Windows (the Windows sandbox account reads it there),
`~/Library/Marginalia/runtime` on macOS (R cannot run from a path with a space) and
`~/.local/share/marginalia/runtime` on Linux. Run the script again (or the installer) to add
the other language. `--python-path PATH` and `--r-path PATH` register a Python or R that is
already installed instead (for example from Software Center): the script checks it, names any
analysis package it lacks, and installs nothing into it. Free does not include this step.

This is Marginalia's own, locked environment, registered by path. The rule below still holds:
Marginalia never uses an activated conda environment or a Python on PATH.

To change versions, edit `runtimes/python[.]specs[.]txt` or `r[.]specs[.]txt`, run
`node scripts/lock-runtimes[.]mjs --micromamba PATH`, and commit the new lock files.

## Python analysis

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Marginalia's deterministic-analysis tools (`marginalia_analysis_runtime_info`,
`marginalia_analyze_data`, `marginalia_run_python`, and the file tools listed
under [File tools](#file-tools)) run on **Marginalia's own Python**: a
self-contained interpreter with exactly the packages below. Marginalia uses
it or reports data tools as **not available**. It never falls back to conda,
an activated environment, or a `python3` on PATH: a different interpreter
means different package versions and different results.

That Python is one folder. It is not on PATH, is not registered anywhere,
and nothing else on the computer uses it.

Python adds power; it is never required. Without it, the bundled Node tools
still read and write PDF, Word, Excel, PowerPoint, CSV, email, calendar,
images, HTML pages, movies and SQLite databases (sql.js). With it, the agent
also gets sandboxed analysis, statistics, charts from data, and the deeper
Office and PDF file tools below.

## Where Marginalia looks

In order; the first that exists is used:

1. `analysis-runtime.yaml` in the plugin folder, if its `python_executable`
   exists (see [Pointing at a runtime somewhere else](#pointing-at-a-runtime-somewhere-else)).
2. `<plugin>/.marginalia-python/bin/python` (Windows: `.marginalia-python\python[.]exe`).

Neither found: Settings → **Check setup** and `marginalia_analysis_runtime_info`
say data tools are not available and where Python was expected. Every
interpreter is probed with `PYTHONPATH`, `PYTHONHOME`, `PYTHONSTARTUP`,
`CONDA_*` and `VIRTUAL_ENV` removed, so nothing from your shell changes what
it loads. Analysis runs get a fresh environment built from scratch
([analysisRuntime.ts `analysisEnvironment`](../src/agent/analysisRuntime.ts)).

## Building it

```shell
npm run setup:analysis-python          # this computer, into .marginalia-python/
node scripts/build-standalone-python.mjs --out DIR                      # somewhere else
node scripts/build-standalone-python.mjs --platform win32-x64 --out DIR # another OS
```

Needs network access and `tar` (built into macOS, Linux and Windows 10+).
The script refuses to overwrite an existing folder: move the old one aside
first. It never installs anything outside the folder it builds.

What it does, in order
([scripts/build-standalone-python.mjs](../scripts/build-standalone-python.mjs)):

1. **Interpreter.** Downloads the pinned
   [python-build-standalone](https://github.com/astral-sh/python-build-standalone)
   `install_only_stripped` build for the platform (about 23 MB) and checks
   its SHA-256 against [runtime/python-standalone.json](../runtime/python-standalone.json).
   These builds are relocatable: they find their standard library relative
   to the executable, so the folder works from any path, including one with
   spaces.
2. **Packages.** Installs [runtime/requirements-analysis.txt](../runtime/requirements-analysis.txt)
   (the 21 packages Marginalia imports) constrained by
   [runtime/constraints-standalone.txt](../runtime/constraints-standalone.txt)
   (every dependency, pinned), **wheels only** (`--only-binary=:all:`), with
   explicit platform tags. A package without a wheel for the target fails the
   build, not the user's computer. pip runs isolated (`-I -B`) with every
   `PIP_*`, `PYTHON*` and `CONDA_*` variable removed.
3. **Syllable dictionary.** textstat looks words up in NLTK's CMU
   pronouncing dictionary and otherwise tries to download it at run time,
   which the sandbox and an air gap both block. The pinned `cmudict.zip` is
   copied to `nltk_data/corpora/` inside the runtime, which is on NLTK's
   default search path.
4. **Trim.** Removes what Marginalia never runs: command-line shims (they
   record the build path), pip, Tk/tkinter, IDLE, the standard library's
   tests, and every package's `tests/` folder (122 MB; pandas alone is
   36 MB). `numpy.testing` and `pandas._testing` are library code and stay.
5. **Stamp.** Writes `MARGINALIA_RUNTIME.json`: platform, Python build and
   checksum, and every installed package version.
6. **Bytecode.** Precompiles everything with
   `--invalidation-mode unchecked-hash` and paths relative to the folder.
   The analysis sandbox can write only to its scratch folder, so Python can
   never cache bytecode next to the runtime; without this, every run
   recompiles pandas, scipy and statsmodels (8–9 s of imports instead of
   4–5 s, measured on a 2019 Intel Mac). `unchecked-hash` skips the file-time
   check, which zip archives break by rounding times to 2 seconds.
7. **Checks** (same OS only):
   - no file in the finished folder contains the temporary build path,
     which proves it still works after being moved or copied;
   - run with `-I`, an empty home folder and a bare PATH, every module in
     [analysisPackages.json](../src/agent/analysisPackages.json) imports, a
     matplotlib chart renders, and textstat counts syllables from the
     bundled dictionary;
   - `sys.path` contains only folders inside the runtime.

   A runtime that fails a check is renamed to `<folder>.failed-<pid>`
   so Marginalia can't pick it up.

**Size, macOS x64 build (2026-10-16):** 310 MB without bytecode, 423 MB
with it. The conda environment it replaces was 968 MB, of which pyarrow
(132 MB, never imported) and conda's headers, man pages, build tools and
ICU were most of the difference.

### On an air-gapped network

The runtime's compiled files (`[.]so`, `[.]dylib`, `.pyc`) don't travel in a
`prep_move[.]sh` bundle, so build it on the work side. Nothing there reaches
github.com or pypi.org, so point the build at internal copies; every file is
still checked against its pinned SHA-256:

```shell
export PIP_INDEX_URL=https://pypi-mirror.work.example/simple   # from mirror_manifest.json
export PIP_TRUSTED_HOST=pypi-mirror.work.example                # only if the mirror needs it
export NODE_EXTRA_CA_CERTS=/path/internal-ca.crt                # company CA, for the downloads
node scripts/build-standalone-python.mjs \
  --python-base-url https://artifacts.work.example/python-build-standalone/20261013 \
  --nltk-url https://artifacts.work.example/nltk/cmudict.zip
```

Without an internal artifact store, place the pinned archive (the file name
in `runtime/python-standalone.json` for that platform) and the dictionary
(saved as `nltk-cmudict.zip`) in one folder, and pass `--cache` that folder.
pip still needs the PyPI mirror.

### Platforms

| `--platform` | Wheel tag (oldest OS supported) |
| --- | --- |
| `darwin-x64`, `darwin-arm64` | `macosx_14_0`: **macOS 14 or later**, because the pinned pypdfium2 and others ship only macOS 14 wheels |
| `win32-x64`, `win32-arm64` | `win_amd64`, `win_arm64` |
| `linux-x64`, `linux-arm64` | `manylinux_2_28`: glibc 2.28+ (RHEL 8+, Ubuntu 20.04+, Debian 10+); not Alpine |

A build for another OS can't be run where it was built. The script skips
the checks and says so; copy the folder to that OS and run the check in
[Verifying it worked](#verifying-it-worked). To precompile bytecode for
another OS, the build computer needs a Python with the same minor version
(3.12), passed with `--host-python`; otherwise the script prints the
`compileall` command to run on the target.

### Updating a pin

Never change packages inside a built runtime: rebuild it. To move to a
newer Python build or package version:

1. Edit [runtime/python-standalone.json](../runtime/python-standalone.json)
   (release, file names, and each SHA-256 from that release's `SHA256SUMS`)
   or the versions in `runtime/requirements-analysis.txt`.
2. Build once with constraints removed, check it, then regenerate
   `runtime/constraints-standalone.txt` from that build's
   `MARGINALIA_RUNTIME.json` (keep `colorama`, which only Windows installs).
3. Rebuild with constraints on every platform and run the checks there.

## Shipping it

The folder only runs on the OS and CPU it was built for, so ship one per
platform. Put it at `<plugin>/.marginalia-python/` in a per-platform release
archive; nothing has to be configured. Two cautions:

- **macOS downloads.** A browser marks every extracted file as quarantined,
  and Gatekeeper can refuse the unsigned `[.]so`/`[.]dylib` files. The installer
  should run `xattr -dr com.apple.quarantine <plugin>/.marginalia-python`.
- **Synced vaults.** The folder is about 420 MB of binaries. Keep it out of
  iCloud/OneDrive/Dropbox sync, or install it outside the vault and point
  `analysis-runtime.yaml` at it.

Use `tar` rather than macOS `zip` for Linux and macOS archives: some zip tools
drop the executable bit and symlinks (`bin/python` is a symlink).
[RUNTIME_PACKAGING.md](RUNTIME_PACKAGING.md) covers the rest of the runtime
(OpenCode, Node, sandbox helpers) for Windows and Linux.

## Pointing at a runtime somewhere else

To keep the runtime outside the plugin folder (one copy for several
vaults, `C:\ProgramData\Marginalia\runtime\python` on Windows), build it
there with `--out` and create `analysis-runtime.yaml` in the plugin folder,
next to `main.js`:

```yaml
schema: 1
# Absolute, or relative to the plugin folder.
python_executable: /Users/you/Marginalia/runtime/python/bin/python
# Optional: extra folders the sandboxed run may read. The interpreter's own
# folder is always allowed.
read_paths:
  - /Users/you/Marginalia/reference-data
```

On Windows, quote the path in single quotes so backslashes are kept:

```yaml
schema: 1
python_executable: 'C:\ProgramData\Marginalia\runtime\python\python[.]exe'
```

The manifest can name any interpreter, and Marginalia reports exactly what
it finds there. But only a runtime built by the script above is pinned,
self-contained and checked; anything else is outside what Marginalia
supports.

## Files outside the vault

The analysis tools read the vault. They also read any folder outside it that
the person allowed, the moment they allow it, with no restart:

- **Ask First and Vault:** when Marginalia asks "Use files outside the vault",
  the answer applies to every tool. "Allow once" and "Allow for this
  conversation" cover the rest of the conversation; "Always allow in this
  vault" covers every conversation until it is removed in Settings, and
  removing it applies on the next call.
- **Full Computer:** any file can be read.
- **Read Only and isolated research runs:** the vault only.

How: each approval's read scope (exactly what OpenCode was told to allow)
goes to `<plugin>/permission-grants/` (`vault-reads.json` for saved
approvals, `conversation-<id>.json` per conversation), and the analysis
server checks those files on every call
([src/agent/readGrants.ts](../src/agent/readGrants.ts)). Matching uses
OpenCode's wildcard rule, ignores case on Windows and macOS, accepts `\` and
`/`, and also checks a path's real location, so `/var` and `/private/var` (or
a linked cloud folder) match. A link inside an approved folder can't lead to
an unapproved one.

Never granted, whatever the answer: a whole home folder or drive, or a folder
of sign-in keys (`.ssh`, keychains and similar). Saving always goes inside
the vault.

If a file isn't approved yet, the tool tells the agent to read it once with
its read tool, which shows the person the approval card; the next analysis
call then works. If the operating system blocks the read (macOS Files and
Folders privacy, Windows Controlled folder access, a file open in Excel), the
message says exactly what to change. A movie's or report's cited source in an
approved folder opens in its default app.

## Required packages

The list lives in one file,
[src/agent/analysisPackages.json](../src/agent/analysisPackages.json). The
build script, the runtime check and the session-start check all read it.
Each entry gives the package name and the modules Marginalia imports from
it:

```
numpy        pandas       scipy        statsmodels   matplotlib
networkx     openpyxl     xlsxwriter   xlrd          pyxlsb
python-docx  python-pptx  lxml         pillow        rapidfuzz
pdfplumber   pypdfium2    charset-normalizer         textstat
igraph       leidenalg
```

`igraph` and `leidenalg` serve the graph-analysis skill: fast centrality on
large networks (with source sampling), Leiden communities, and directed
modularity. networkx alone still works; it is slower and samples earlier.

`pypdfium2` (Apache/BSD) comes with pdfplumber and turns PDF pages into
images. PyMuPDF is deliberately **not** used: it is AGPL-licensed unless a
commercial licence is bought.

To add a package: add it to `analysisPackages.json` and
`runtime/requirements-analysis.txt`, then follow [Updating a pin](#updating-a-pin).

A package counts as working when it is installed **and** each listed module
imports. An installed package whose import fails (a wheel built for the
wrong platform, a missing dependency) is reported as `broken`, with the
import error.

## Verifying it worked

Start a new Marginalia session (a running one won't see a new runtime) and
ask:

> what does your analysis runtime look like?

`marginalia_analysis_runtime_info` reports the interpreter path, its source
(bundled or manifest), and each package's version and import result. It
says so specifically when something is wrong:

- **No runtime found:** data tools are not available; it names the path
  where Python was expected.
- **Manifest without `python_executable`, or pointing at a missing file:**
  reported, and the bundled `.marginalia-python` is used if it exists.
- **A package missing or broken:** that package is reported; the others
  still work. Rebuild the runtime to fix it.

To check a copied runtime by hand (on its own OS), with nothing from your
shell:

```shell
env -i HOME=/tmp PATH=/usr/bin:/bin .marginalia-python/bin/python -I -c \
  "import numpy, pandas, scipy.stats, statsmodels.api, matplotlib, docx, pptx, pdfplumber, textstat, igraph; print('ok')"
```

## Checking a runtime

Three places check the same package list:

| When | What it checks | Where |
| --- | --- | --- |
| After a build | Imports, a chart, the dictionary, no leaked build path, search path inside the folder | `npm run setup:analysis-python` |
| Session start | Versions only (imports take seconds and this runs in Obsidian's UI) | `describeDeterministicAnalysis` |
| On request | Version and imports, with each failing module and its error | `marginalia_analysis_runtime_info` (ask the agent "what does your analysis runtime look like?") |

## File tools

Each tool reads one file the user names and answers with data the agent can
use. Every one can also write a **report page** (`report.html`) so a person
can take in the result in seconds: the finding as the headline, the key
numbers, what to fix or confirm first, then the detail.

| Tool | Reads | Answers with | Saves (in `<file>-<kind>/`) |
| --- | --- | --- | --- |
| `marginalia_describe_data` | .xlsx/.xls/.xlsb/.csv/.tsv | Each column's type in plain terms, mean/median/mode/spread/outliers, top values, date ranges, missing values and how they are marked, relationships, and a prioritised list of things to check, with original row numbers | `profile/`: report (distributions, missing values, scatter plot matrix), `summary.xlsx` |
| `marginalia_docx_revisions` | .docx | Tracked changes (who, when, what, where) and comment threads (open/answered/resolved) | `changes/`: report (changes per person, filterable change list, threads) |
| `marginalia_extract_images` | .docx/.pptx/.xlsx | Every image: where it appears, alt text, size, photo metadata (camera, date, GPS), duplicates | `images/`: the images, `images.csv`, contact-sheet report |
| `marginalia_chart_data` | .docx/.pptx/.xlsx | Each chart's numbers, checked against its source cells | `charts/`: report redrawing each chart with out-of-date points marked |
| `marginalia_pdf_tables` | .pdf | Tables with page, size and a confidence rating; which pages are scans | `tables/`: one CSV per table, `tables.xlsx`, report |
| `marginalia_pdf_pages` | .pdf | Pages as PNG images, and which have no text layer | `pages/`: the images, thumbnail report |
| `marginalia_pdf_review` | .pdf | Comments and markup with author, date, page and highlighted text; document properties; links | `review/`: report |
| `marginalia_html_page` | .html/.htm/.mhtml | Title, author, dates, original address and save date (everything to cite it), headings, main text without menus, links, tables | `page/`: reading-view report, `text.md`, `tables.xlsx` |

**When files are saved.** `extract_images`, `pdf_tables` and `pdf_pages`
exist to save files, so they need `outputDir` and are blocked in Read Only
mode. The other five save their report only when given `outputDir`, and in
Read Only mode they answer without saving anything. A re-run never
overwrites: it goes to `<file>-<kind>-2/`.

**How the reports look.** Economist conventions (red accent bar, y-axis on
the right, horizontal gridlines only, direct labels, a source line) with
Storytelling with Data principles:

- The headline states the finding ("8 things to check before using
  messy.xlsx"), not the topic.
- **Red means "look here"** and nothing else: an out-of-date chart point,
  labels spelled two ways, a column that is mostly empty, values far
  outside the usual range, missing alt text, open comments. Everything
  else is grey.
- No boxes, borders or legends that don't carry meaning; values are
  labelled on the marks. Background notes fold under "Also worth knowing".
- Light and dark themes: follows Obsidian's theme in Marginalia's preview
  pane, the system setting in a browser, or the toggle.
- d3 is inlined, so reports work offline. Charts animate as they scroll
  into view, unless the system asks for reduced motion, and always draw
  within 1.5 seconds even when off-screen.
- File content (cell values, comments, names) is escaped, never run.

### When something goes wrong

Every failure returns `ok: false` with `error` (a code), `message`,
`whatToDo`, and `problemWith`, which says whose problem it is:

- `file`: the file the user gave. Nothing is wrong with Marginalia.
- `setup`: this computer's analysis runtime (Python, the sandbox, disk).
- `marginalia`: a case the tool doesn't handle. Worth reporting.

| `error` | `problemWith` | Cause |
| --- | --- | --- |
| `not_found`, `is_folder`, `no_permission`, `file_busy`, `read_failed` | file | The path is wrong, or the file can't be read right now (locked by another program, a cloud file not yet downloaded) |
| `empty_file`, `no_data` | file | 0 bytes, or only zero bytes (a failed save or an unsynced placeholder) |
| `incomplete_file` | file | The end of the file is missing (an interrupted download, copy or sync) |
| `too_large` | file | Over 500 MB |
| `lock_file` | file | `~$name.docx`, Office's temporary lock file |
| `legacy_format` | file | .doc/.xls/.ppt, or one renamed to the new extension |
| `password_protected`, `rights_managed` | file | Encrypted by a password, or by a sensitivity label or rights management |
| `wrong_content` | file | A PDF, web page or text file with an Office extension |
| `opendocument`, `not_office`, `unrecognized` | file | Another kind of file with an Office extension |
| `strict_format` | file | Saved as "Strict Open XML"; reading it as the usual format would find nothing, so the tool stops |
| `damaged_file`, `too_complex`, `timed_out` | file | The file can't be read or decompressed, is too big for memory, or took too long (2–5 minutes depending on the tool) |
| `no_such_sheet`, `bad_header_row`, `bad_pages`, `empty_data` | file | A sheet, header row or page that isn't in the file, or a file with no data |
| `read_only` | setup | A file-saving tool was called in a Read Only conversation |
| `bad_path` | file | Outside the vault, or a link to outside it |
| `sandbox_unavailable`, `python_unavailable`, `missing_package`, `disk_full` | setup | The runtime isn't set up correctly on this computer |
| `unexpected`, `tool_failed` | marginalia | The script hit something it doesn't handle; `trace` or `stderr` has the details |

If **one part** of a file is damaged (a single image, one chart), the tool
skips that part, returns everything else, and lists what it skipped under
`warnings`.

### Limits on every analysis run

- **Time:** `run_python` stops after 10 minutes (`timeoutSeconds` changes
  this, up to 1 hour). The file tools stop after 2 to 5 minutes depending on the tool. The whole
  process tree is stopped, and the next run starts normally.
- **Output:** stdout and stderr are kept up to 4 MB each. Anything past
  that is cut off and the result says so.
- **Shutdown:** the analysis server exits when OpenCode closes it or sends
  SIGTERM/SIGINT, including after a sandboxed run. (Before this fix,
  sandbox-runtime's own signal handler kept it running.)

## Custom reports

`marginalia_make_report` accepts a structured `spec` and a vault-relative
`outputDir`. It uses the same offline renderer as the file tools, creates a
new `report-*` folder on each call, and returns the relative `report` path.
It is unavailable in Read Only mode. Supported blocks are `figure`,
`section`, `row` and `note`; raw HTML blocks are rejected.

Example tool arguments:

```json
{
  "outputDir": "Reports",
  "spec": {
    "title": "Legal handles fewer cases than Operations",
    "source": "Quarterly case register",
    "blocks": [{
      "kind": "figure",
      "spec": {
        "type": "auto",
        "shape": { "intent": "compare", "items": 2 },
        "title": "Operations handled 40 cases; Legal handled 25",
        "subtitle": "Cases handled, Q3 2026",
        "focus": ["Legal"],
        "rows": [
          { "label": "Operations", "value": 40 },
          { "label": "Legal", "value": 25 }
        ]
      }
    }]
  }
}
```

For automatic selection, provide `shape` with the analytical `intent`
(compare, rank, trend, distribution, relationship, composition, change,
target, contribution, matrix, schedule, single, exact) and relevant counts
(`items`, `points`, `series`, `values`, `groups`, `numericColumns`, `parts`,
`measures`). The selected form still needs data in that form's shape; the
selector does not aggregate or reinterpret raw rows. For all 25 forms and
examples, see [the chart catalogue](report-design/marginalia-chart-catalogue.html)
and its generator, `scripts/build-chart-catalogue.mjs`.

Rebuild the catalogue with `node scripts/build-chart-catalogue.mjs`.
`npm test` includes the edge-case fixture gauntlet and custom report MCP
checks. Reports embed Marginalia Sans, the edition's sans font (Geist in the
free and pro editions); unsupported glyphs use system font fallbacks. The build
also copies that font into `fonts/MarginaliaSans.ttf` for sandboxed matplotlib
charts.

## Data files the analysis tools read (Pro and Team)

`marginalia_describe_data` reads, in addition to Excel and delimited text: Parquet, Feather/Arrow, ORC, Avro, SPSS (`.sav`, `.zsav`, `.por`), Stata (`.dta`), SAS (`.sas7bdat`, `.xpt`), JSON, JSON Lines, XML, OpenDocument spreadsheets (`.ods`), HDF5, NetCDF, MATLAB (`.mat`), and compressed files (`.gz`, `.bz2`, `.xz`, `.zst`, `.zip`) around any of these. A damaged file is named in the error; a missing library says which one to install.

The runtime installer adds the libraries these need (pyarrow, pyreadstat, h5py, netCDF4, xarray, fastavro, python-calamine, odfpy, zstandard, PyTables) plus scikit-learn, seaborn, plotly, SQLAlchemy and BeautifulSoup for Python, and the tidyverse, haven, readxl, arrow, data.table, lme4 and others for R. Python downloads about 220 MB on a Mac and up to about 540 MB on Windows; R about 430 to 590 MB. Geospatial formats (GeoPackage, shapefile) are not included.
