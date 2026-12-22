# Marketplaces and managed plugins

Enter these commands in the AI Partner composer and press Send. Marginalia
handles them directly; no model or Claude Code installation is required.

```text
/plugin marketplace add owner/repository
/plugin marketplace list
/plugin install plugin-name@marketplace-name
/plugin list
```

The marketplace name comes from its registry. The add response gives the
name; marketplace list shows the available install IDs. Registering a
marketplace does not install every plugin in it.

Sources can be GitHub shorthand, a Git repository URL (including SSH), a
GitHub tree/blob URL with an explicit branch, a direct registry JSON URL,
or a local folder/registry file. Quote paths with spaces. Local sources
also accept `file://` URLs and `~/` paths. Private Git repositories use
your existing Git authentication. `./` paths resolve from the vault folder.
Git must be available on your PATH.

```text
/plugin marketplace add "/shared/team marketplace"
/plugin marketplace update marketplace-name
/plugin update plugin-name@marketplace-name
/plugin update
/plugin marketplace auto-update marketplace-name off
/plugin marketplace auto-update marketplace-name on
/plugin uninstall plugin-name@marketplace-name
/plugin marketplace remove marketplace-name
```

Automatic updates are on for newly registered marketplaces. Marginalia
checks at startup and before new conversations, at most once per hour.
It refreshes the registry and all installed plugins from that marketplace.
There is no background poll when Obsidian is closed. Explicit update
commands refresh immediately. Updates wait while another AI Partner pane
is running an agent turn. Start a new conversation after an explicit
install/update/removal so its MCP configuration is loaded afresh.

Marginalia routes installed bundles by package format, independently of the
model selected in AI Partner:

- Claude: `~/.claude/plugins/marginalia/installed/`.
- Codex: `~/.codex/plugins/marginalia/installed/`.

Marketplace catalogues follow their registry format. Marginalia's shared
state, lock and staging directory live in `~/.claude/plugins/marginalia/`.
These are Marginalia-owned folders; native CLI registrations and configuration
files are preserved. Both installed folders are registered in Settings →
Agent plugins; existing plugin and connector toggles apply.

On startup, earlier vault-local `managed-plugins/` installations are copied
offline into the appropriate folders. The old files remain as a backup,
and a migration receipt prevents repeated copying. Existing shared installs
are preserved; conflicting marketplace sources stop migration with an error.
An entire plugin is copied on update, so removed files disappear as well
as new and changed files being included. A failed fetch or validation
leaves the last working installation in place and reports the error.
Plugins removed from a registry are retained with an update error until
you explicitly uninstall them.

## Supported components

- Skills in `skills/`, including manifest-declared skill directories.
- Prompt commands in `commands/`, including manifest-declared paths.
  Use `/plugin-name:command-name arguments`. `$ARGUMENTS`, indexed
  `$ARGUMENTS[n]`, and `$1`, `$2`, etc. are expanded as prompt text.
- MCP connectors from `.mcp.json` and manifest-declared configurations.
  `${CLAUDE_PLUGIN_ROOT}` and `${CODEX_PLUGIN_ROOT}` resolve to the
  installed plugin directory. A configured connector still needs its
  executable/dependencies or reachable remote service. `${NAME}` environment
  placeholders become OpenCode environment substitutions; `${NAME:-default}`
  uses the environment value or the specified default.
- Marginalia role bundles in `.marginalia.json`.
- Other bundled files and scripts are copied and updated along with the
  plugin; copying does not run installation scripts or install dependencies.

Claude-specific hooks, subagent definitions and LSP definitions are retained
and updated but are **not executed** by Marginalia's OpenCode runtime.
Installation and `/plugin list` report this limitation. Prompt commands
that depend on Claude tool grants or `!` shell preprocessing are skipped
with a warning. Their files are still updated. Plugin dependencies must be
installed separately. The command format follows the
[Claude marketplace workflow](https://code.claude.com/docs/en/plugin-marketplaces);
runtime compatibility is limited to the components above.

## Supported plugin sources and failure behavior

Registries may use `.claude-plugin/marketplace.json`,
`.agents/plugins/marketplace.json`, or `.codex-plugin/marketplace.json`.
Codex's `source: local` entries and portable root `plugin.json` manifests
with `mcp.json` are supported, alongside native Claude/Codex manifests.
See the [Codex plugin format](https://developers.openai.com/plugins/build/plugins).

Registry entries may use relative plugin folders, `local`, `github`, Git `url`,
`git-subdir`, or `archive` sources. Git sources support `ref` or a full
40-character `sha`. ZIP sources can specify a subdirectory with `path`.
Registry-only URLs cannot install relative folders; use a Git repository
or local marketplace folder for those entries. `npm` and `command` source
types fail explicitly rather than executing package lifecycle scripts.

Names, duplicate registry entries, manifest names, component JSON, relative
paths, and symlinks are checked before publication. Source paths may not
escape the source tree. ZIP downloads are limited to 50 MB and expanded
contents to 100 MB. Updates are serialized and published only after all
affected plugins have staged successfully; publication failures roll back.
If rollback cannot finish, backups and the lock are retained with a recovery
message. If Obsidian crashes during publication, close it and inspect the
remaining `.stage-*` backups before removing `.lock`; automatic crash
recovery is not provided.

The feature is available in desktop Obsidian. Live Obsidian composer/UI
validation has not been performed in the automated test environment.
