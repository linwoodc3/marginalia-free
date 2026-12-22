# Test a GitHub marketplace in Marginalia

Use the desktop Obsidian app. These instructions exercise Marginalia's managed plugin installer, rather than the read-only listings browser.

## Prepare a small repository

Commit this layout to your GitHub repository's default branch:

```text
.claude-plugin/marketplace.json
plugins/test-tools/.claude-plugin/plugin.json
plugins/test-tools/skills/marketplace-check/SKILL.md
plugins/test-tools/commands/check.md
```

`.claude-plugin/marketplace.json`:

```json
{
  "name": "my-market",
  "plugins": [{ "name": "test-tools", "source": "./plugins/test-tools" }]
}
```

`plugins/test-tools/.claude-plugin/plugin.json`:

```json
{ "name": "test-tools", "version": "1.0.0", "description": "Marketplace smoke test" }
```

`plugins/test-tools/skills/marketplace-check/SKILL.md`:

```markdown
---
name: marketplace-check
description: Use when the user asks to check marketplace installation.
---
When asked to check marketplace installation, include MARKETPLACE-CHECK-V1 in your reply.
```

`plugins/test-tools/commands/check.md`:

```markdown
---
description: Check the installed marketplace plugin
---
Reply with MARKETPLACE-COMMAND-V1 and then address: $ARGUMENTS
```

Existing skills can go into this plugin's `skills/` directory, one folder per skill. A repository containing only loose skills needs a plugin wrapper and marketplace registry for this installation path. A marketplace can list multiple plugins.

## Connect and install

In Marginalia's AI Partner chat, run these separately, replacing `OWNER/REPO`:

```text
/plugin marketplace add OWNER/REPO
/plugin marketplace list
/plugin install test-tools@my-market
/plugin list
```

Alternatively, open Marginalia settings → Plugin marketplaces, enter `OWNER/REPO`, click Connect, and install the plugin there. “Browse other listings” only browses; it does not install.

Public GitHub repositories can download as ZIP files if Git is unavailable. For private repositories, install Git and authenticate it on the computer running Obsidian. Do not put tokens in chat or marketplace files.

## Verify behavior and updates

1. Start a new conversation after installation. Ask “Check marketplace installation.” Expect `MARKETPLACE-CHECK-V1` in the response.
2. Run `/test-tools:check hello`. Expect `MARKETPLACE-COMMAND-V1` and a response addressing `hello`.
3. Change both markers to V2 in GitHub and commit to the default branch. Run `/plugin update test-tools@my-market`, then start a new conversation and repeat both checks. Expect V2. A version-number change alone does not demonstrate that instructions refreshed.
4. Restart Obsidian and run `/plugin list`. The installation should persist.
5. Run `/plugin uninstall test-tools@my-market`. In a new conversation the command should be absent. Do not use the model's recollection of a marker as proof of removal.
6. Remove the test catalog with `/plugin marketplace remove my-market` when finished.

Automatic updates are enabled for newly connected marketplaces. For repeatable testing, use explicit updates; you can disable automatic updates with `/plugin marketplace auto-update my-market off` and enable them again with `on`.

## Compatibility boundaries

Skills, prompt commands, and MCP connector definitions are discovered from installed plugins. Connectors still require their own runtime, credentials, and configuration; installation alone does not prove a connector works. Hooks, helper agents, and LSP settings are kept with the package but are not executed. This is not an installer for arbitrary Obsidian community plugins.

For marketplace files with relative plugin paths, connect the repository (`OWNER/REPO`) rather than a raw JSON URL. A registry-only URL has no repository folder against which to resolve those paths.

## Repository checks

From the Marginalia repository, run:

```sh
node --test test/managedPlugins.test.mjs test/marketplaceNoGit.test.mjs test/pluginMarketplace.test.mjs test/pluginCommands.test.mjs
npm run typecheck
```

The automated checks use fixtures; the steps above verify your actual GitHub repository and running Obsidian installation.

## Install just one skill

After connecting a marketplace, list a plugin's skill folder names:

```text
/plugin skills example-skills@anthropic-agent-skills
/plugin install example-skills@anthropic-agent-skills --skill internal-comms
```

Start a new conversation to use the skill. The installer includes the selected skill folder and its supporting files. Resources outside that folder and other plugin components are not included; skills depending on those may need the whole plugin.

The installed skill gets a separate ID, shown by `/plugin list`:

```text
/plugin update example-skills--skill--internal-comms@anthropic-agent-skills
/plugin uninstall example-skills--skill--internal-comms@anthropic-agent-skills
```

Automatic marketplace updates also refresh individual skills. Whole plugins can still be installed with the existing command. Individual selection currently uses chat commands; the Settings install button installs the whole plugin.
