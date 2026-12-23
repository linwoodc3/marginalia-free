# Organization policy (for IT teams)

An organization policy sets Marginalia choices for everyone on a computer. People see them in **Settings → Marginalia → Managed by …** and cannot loosen them. The policy's restrictions apply in every plan, including Free, so installing another edition does not get around them. The required Word template and writing guide need a Marginalia Pro or Team license on that computer; without one, Settings shows the policy as **Partly applied**.

## Where the file goes

Put `policy.json` in a folder ordinary accounts cannot change:

| System | Path |
|---|---|
| macOS | `/Library/Application Support/Marginalia/policy.json` |
| Windows | `C:\ProgramData\Marginalia\policy.json` |
| Linux | `/etc/marginalia/policy.json` |

Marginalia reads it when it starts and when someone chooses **Check again** in Settings. A management tool can point elsewhere with the `MARGINALIA_POLICY_FILE` environment variable.

## Example

```json
{
  "organization": "Contoso",
  "contact": "it-help@contoso.com",
  "maxAccessLevel": "askFirst",
  "allowedEngines": ["builtin", "opencode"],
  "allowedProviderHosts": ["api.anthropic.com", "llm.contoso.internal"],
  "connectors": "listed",
  "allowedConnectors": ["gmail", "mcp.notion.com"],
  "blockedFolders": ["/Volumes/Legal", "C:\\HR"],
  "allowMarketplaces": false,
  "allowImageGeneration": false
}
```

Every setting is optional. Leave one out and that choice stays with the person.

| Setting | What it does |
|---|---|
| `organization`, `contact` | Shown in Settings: "Managed by Contoso", and who to ask for a change. |
| `maxAccessLevel` | The widest access level allowed: `readOnly`, `askFirst`, `vault` or `fullComputer`. A wider choice is lowered to this one. |
| `allowedEngines` | Chat engines allowed: `builtin`, `opencode`, `claude` (Claude Code), `codex`. |
| `allowedProviderHosts` | AI services allowed, by address. `anthropic.com` also allows its subdomains; `localhost` allows a model on the same computer. |
| `connectors`, `allowedConnectors` | `none`, `any`, or `listed` (only connectors whose name or address is listed). |
| `blockedFolders` | Full paths always hidden from Marginalia and its agents, added to everyone's blocked folders. |
| `allowMarketplaces` | `false` stops adding, installing and updating plugins from marketplaces. |
| `allowImageGeneration` | `false` turns image generation off. |

## What people keep

Nothing a policy blocks is deleted. Blocked AI services and image settings are set aside and come back if the policy later allows them. A file that cannot be read applies the strictest settings (Read only, built-in engine, no connectors, no marketplaces) until it is fixed, and Settings says why.
