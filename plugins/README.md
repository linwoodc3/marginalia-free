# Plugins that ship with Marginalia

Anything in this folder is installed with Marginalia.

**The words, plainly:** a *skill* is saved instructions for a task someone repeats (like a recipe card). A *connector* is a link to another app, such as a calendar or database (technically, an MCP server). A *command* is a "/" shortcut typed in the chat. A *plugin* packs skills, connectors and commands together (like an app on a phone). A *marketplace* is a catalog of plugins (like an app store). A *hook* is an automatic action at a set moment; Marginalia keeps hooks up to date but does not run them.

- **A plugin folder** here (one with `.claude-plugin/plugin.json` and a `skills/` folder) loads directly. Its skills, commands and connectors are available with no marketplace and no download.
- **`marketplaces.json`** lists marketplaces Marginalia connects to the first time it runs, with automatic updates on, and the plugins to install from each:

```json
{
  "marketplaces": [
    { "source": "owner/repo", "install": ["plugin-name@marketplace-name"] }
  ]
}
```

`source` takes anything `/plugin marketplace add` accepts: `owner/repo`, a GitHub URL, a `marketplace.json` URL, or a local folder. Each source is added once; if someone removes it later, Marginalia does not add it back. People can turn this off in Settings → "Connect to the marketplaces that came with Marginalia".
