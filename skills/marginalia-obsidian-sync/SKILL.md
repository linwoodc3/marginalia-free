---
name: marginalia-obsidian-sync
description: Update an installed Marginalia Obsidian plugin from a downloaded GitHub release ZIP or folder, or build and sync a developer checkout, preserving settings and history. Use for "update my Marginalia", "install this Marginalia update", or a Marginalia build/sync request.
---

# Marginalia update and sync

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Ask where the user saved their new release, update the existing plugin’s runtime files,
and verify the copies. For explicit developer build/sync requests, retain the checkout workflow. This is a local file sync, not a release publication.
The instructions and helper work with any agent that can execute local commands;
no Obsidian UI automation or specific MCP connector is required.

## Tools and local paths

Use a terminal/shell execution tool (Codex: `exec_command`; Claude: Shell;
or another agent's equivalent). The helper needs only **Node.js** (and
**npm** for developer builds). It uses rsync when present (macOS, Linux) and
a plain Node copy otherwise (Windows); it opens release ZIPs itself, so no
Python, unzip or rsync is required. Every installed file is verified by
SHA-256. On this Mac, Node is `/usr/local/bin/node`; on Windows use `node`
(or the Node that ships with Marginalia's analysis runtime). Do not install
missing tools automatically.

**Inside Marginalia:** this skill ships in the plugin at
`<vault>/.obsidian/plugins/marginalia/skills/marginalia-obsidian-sync/`, the
vault is the agent's working folder, and the plugin folder is
`<vault>/.obsidian/plugins/marginalia`. On Windows, quote paths and use
backslashes or forward slashes consistently.

Where it looks, in order (no machine paths are built in):

- `--source PATH` / `--vault PATH`
- `MARGINALIA_CHECKOUT` / `MARGINALIA_VAULT`
- `~/.marginalia-sync.json` with `{"source": "...", "vault": "..."}`, kept per computer
- Source only: the checkout the script is run from
- Plugin: `<vault>/.obsidian/plugins/marginalia`

For a missing/ambiguous vault, read
`~/Library/Application Support/obsidian/obsidian.json` and match the requested
vault name to a registered path. This is an Obsidian application registry,
not a plugin setting to overwrite. Prefer it to a recursive search of the
whole home directory. If no unique match exists, ask for the vault path.

## Downloaded update workflow

A request to create this skill is not a request to update the live plugin now.
When the user says **“update my Marginalia”**, ask **“Where did you save the new Marginalia update? Give me the ZIP file or extracted folder path.”** If the current message already supplies that location, use it without asking again. Do not silently substitute the developer checkout or search the whole Downloads folder.

Use the known vault above when it has an existing Marginalia installation. If the user names another vault, use that vault. If no unique existing installation can be identified from the Obsidian registry, ask for the vault folder. Check the installed manifest and actual plugin path, including symlinks. The update request and supplied source authorize replacing that installation’s runtime files; no extra confirmation is needed for a normal update.

- **ZIP:** use the platform ZIP attached to a GitHub Release, named `marginalia-plugin-<os>-<arch>.zip`. Pass it straight to the helper: `--release --source '/path/to/download.zip'`. The helper checks paths, links, platform and file hashes, then stages the bundled plugin, Python analysis runtime, video toolkit dependencies, skills and suite. It removes the staging folder afterwards. Keep the original download. GitHub's **Code → Download ZIP** is a source snapshot and is not a verified prebuilt release. (`scripts/prepare-release.py` remains for older instructions; it needs Python.)
- **Extracted folder:** use the directory containing `manifest.json` with `id: marginalia` and the built runtime files. If the supplied folder is a container, inspect only that supplied folder for a unique package; ask when multiple packages are present.
- **Source-code-only ZIP or folder:** explain that it is not the prebuilt plugin release and ask for the plugin release asset. Build source only when the user explicitly chooses that workflow. Never execute build/install scripts from a downloaded release as part of routine release installation.

Then run the helper in release mode:

```sh
node /path/to/this-skill/scripts/sync.mjs \
  --release --source '/path/to/prebuilt-release' --vault '/path/to/vault' --dry-run
node /path/to/this-skill/scripts/sync.mjs \
  --release --source '/path/to/prebuilt-release' --vault '/path/to/vault'
```

The dry run validates required files and reports the version and destination before any plugin writes. Release mode never builds, runs downloaded scripts, or installs dependencies. A platform ZIP must have a release manifest and include the standalone Python runtime, video toolkit dependencies and bundled suite; an old unmanifested ZIP is rejected. A legacy extracted folder can still be installed with `--release --source PATH`, but may lack optional runtimes. Settings, session history, local skills, runtime overrides and unrelated files are retained. The helper backs up prior runtime files under `.obsidian/marginalia-update-backups/`, replaces shipped files, retires files recorded as previously managed when they disappear from a later release, and verifies installed files with SHA-256. It does not claim transactional installation or automatic rollback.

If the existing plugin is a symlink outside the vault, inspect its real target. Updating the existing linked installation is within the user's requested scope; pass that exact resolved target using `--linked-target '/actual/plugin/target'` in both commands. Preserve the link and copy only managed runtime files. The helper otherwise rejects unexpected out-of-vault destinations and nested managed symlinks. Do not replace source files or the symlink itself.

If the download's version is older than the installed version, stop and ask whether the user intended a downgrade; use `--allow-downgrade` only after that explicit choice. Same-version releases may still contain new builds and should be synced normally. On an incomplete release or validation error, stop before copying and report the missing files. On a copy/checksum failure, report that some runtime files may have changed and identify the backup path; repair the cause before retrying.

Tell the user the installed version, target plugin folder, preserved settings/history, checksum result, and backup location. **Files copied are not a running-app reload.** Ask them to disable/re-enable Marginalia or restart Obsidian so the new version takes effect. Perform the reload only if they explicitly request it and a working app-control capability is available; do not claim it happened otherwise.

## Developer checkout workflow


Read the project's `AGENTS.md` instructions and current build configuration
when needed. Confirm that the checkout's manifest/plugin ID is `marginalia`
and the vault has `.obsidian`. A request to sync authorizes this local update;
do not ask again when the source and named vault are known. Skill discovery
alone does not authorize a sync.

The helper is [scripts/sync.mjs](scripts/sync.mjs). Resolve its path relative
to this skill folder, including when the folder is discovered through a symlink.

```sh
node /path/to/marginalia-obsidian-sync/scripts/sync.mjs
```

That command runs `npm run build` in the default checkout, stops if the
build fails, syncs only the allowed runtime files (rsync `-a --checksum`
where available, a changed-files-only Node copy elsewhere), and verifies every installed build/asset file using
SHA-256. Paths are passed as process arguments rather than interpolated
into shell code.

For other locations:

```sh
node /path/to/marginalia-obsidian-sync/scripts/sync.mjs \
  --source '/path/to/marginalia' --vault '/path/to/vault'
```

One developer run syncs the Marginalia bundle in this order:

1. **Knowledge-work suite**: the build uses Marginalia's bundled copy, or
   refreshes it from the maintained `knowledge-work-plugin-suite/` source when
   available. Edit methods in that source and run its suite validation before
   release. The sync requires a real `knowledge-work-suite/` directory inside
   Marginalia and refuses a destination link outside the plugin. It does not
   install skills into Claude or Codex.
2. **Build** (`npm run build`) and the runtime files below.
3. **Skills**: the plugin's `skills/` from the checkout. Skills the sync
   shipped before but no longer does, and files removed from a shipped
   skill, are moved to `.obsidian/marginalia-update-backups/skills-retired-*`
   (never deleted); skills the person added are kept and listed.
   `skills/.marginalia-managed.json` records what the sync manages.
4. **Standalone Python runtime**: copies `.marginalia-python/` by default
  for developer sync and from a complete platform ZIP, including the interpreter and installed packages.
   Source files are verified after copying. `--no-python` deliberately skips it.
5. **Video toolkit**: `video-toolkit/render.mjs`, `package.json`,
   `package-lock.json`, `src/` (the regenerated compositions), and built
  `node_modules/` when present in the checkout or complete release ZIP, verified by SHA-256.
   Extra installed packages are retained. If the source lacks dependencies
   and the installed ones are missing or outdated, it says to run
   `npm --prefix "<plugin>/video-toolkit" ci` from the npm mirror. It never
   installs packages itself. The headless browser cache stays machine-specific.

Useful options:

- `--no-suite`: skip suite copying for a developer-only sync; release updates
  always require it. `--no-toolkit` and `--no-prune-skills` skip those steps.

- `--dry-run`: inspect the planned sync without building or writing.
  Requires an existing build. If build artifacts are missing, build first
  only if that work is authorized, then repeat the dry run.
- `--no-build`: sync an already verified build. Use only when the build is
  fresh; routine requests should run the build.
- `--sync-python`: include `.marginalia-python/` in a prebuilt release that
  contains it. Developer sync already includes it by default; `--no-python`
  deliberately skips it. Build it with `npm run setup:analysis-python`.
  The copy merges and never deletes, so when the installed folder is a
  different build (for example an older conda environment), move the
  installed `.marginalia-python/` out of the plugin folder first, then sync.

The standalone runtime is relocatable: it runs from any folder on the same
OS and CPU, so the same build can be copied to another Mac of that kind.
For another OS, build for that platform (docs/ANALYSIS_RUNTIME.md). This sync
neither installs packages nor replaces a user's `analysis-runtime.yaml`.

## Copy boundary

The helper copies:

- `main.js`, `styles.css`, `manifest.json`, `versions.json`
- `doc-tools.cjs`, `marginalia-analysis-mcp.cjs`, `marginalia-research-mcp.cjs`, `marginalia-tool-shim.cjs`
- `pdf.worker.mjs`, `sql-wasm.wasm`
- `fonts/` including `MarginaliaSans.ttf` (the edition's sans font) and Roboto
- `assets/`
- `.marginalia-python/` by default for developer sync, or with `--sync-python` for a release that contains it
- `skills/` (with retirement of skills no longer shipped), `plugins/`
- `video-toolkit/` own files and built `node_modules/` when present
- `knowledge-work-suite/` only when it is a folder; a link is kept and reported

Review `esbuild.config.mjs` if the distribution changes; update the helper's
allowlist when a new runtime artifact becomes required. Do not sync the whole
checkout or its root `node_modules` into the plugin directory. Never use `--delete`
for the plugin folder. Preserve `data.json`, `agent-sessions/`, `tmp/`,
`knowledge-work-suite` and other local links, user configuration, and unrelated
plugin files. When `skills/`, `plugins/` or `knowledge-work-suite/` in the plugin
folder is a link the person made, the helper keeps the link, skips that folder
and says so; `fonts/` and `assets/` may not be links. Extra destination files are retained, including in a Python sync.

For a developer sync, if the plugin directory already resolves to the source checkout through a
symlink, the build updates it in place; skip copying to itself. Unspecified out-of-vault
destination links or overlapping source/destination paths are rejected by the
helper. Inspect the actual installation rather than rewriting links or guessing.

## Verification and handoff

A successful helper exit proves build/sync and checksum verification, not
that Obsidian has reloaded the plugin or that the live UI works. On build,
copy, or checksum failure, stop, report the exact failure, and repair the
cause before retrying. An interrupted sync may have copied some files; rerun
the helper once the cause is resolved. Do not claim atomic deployment.

Optional analysis-runtime smoke checks must use imports from the current
`src/agent/analysisPackages.json`, not guessed package aliases (`fitz` and
`pymupdf` are not in the current manifest). Run them in a bounded subprocess
and print the module being checked so a slow import is diagnosable. A local
post-sync all-import check previously exceeded 60 seconds: treat a timeout
as unverified runtime behavior, independently of completed build/sync.
Do not keep waiting indefinitely or silently install packages to make it pass.

Report the checkout, vault/plugin destination, successful build, copied files
or source-link installation, checksum result, Python-sync choice, and any
verification gaps. Tell the user to disable/re-enable Marginalia in Obsidian
(or reload Obsidian) to load the updated files. Do not reload their live app
unless they requested it.
