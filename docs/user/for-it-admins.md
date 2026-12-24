# For IT and administrators

**In short:** Marginalia is a desktop Obsidian plugin that runs on each person's computer. It has no Marginalia server. Licenses are checked offline. A `policy.json` file can set access, AI services, connectors, hidden folders, marketplaces and image generation for everyone on a computer, in every plan, including Free. Requiring a Word template and a writing guide needs a Pro or Team license.

## What to approve

| Item | Detail |
| --- | --- |
| Where it runs | Obsidian desktop on macOS, Windows, or Linux |
| Network traffic | Only to the AI service, accounts, and search services that a person or policy sets up |
| Maker's servers | None at run time. License checks are offline. |
| Credentials | Operating system credential store (Keychain, Windows Data Protection, Linux Secret Service) |
| Microsoft sign-in | Delegated Graph permissions; mail and calendar write access is used only to save drafts and add holds to the person's own calendar. Teams channel messages and meeting transcripts need administrator consent. |
| Google sign-in | Read-only Gmail and Drive; calendar events for holds on the person's own calendar |

## Lock settings with a policy

Put `policy.json` in a folder ordinary accounts cannot change:

| System | Path |
| --- | --- |
| macOS | `/Library/Application Support/Marginalia/policy.json` |
| Windows | `C:\ProgramData\Marginalia\policy.json` |
| Linux | `/etc/marginalia/policy.json` |

```json
{
  "organization": "Contoso",
  "contact": "it-help@contoso.com",
  "maxAccessLevel": "askFirst",
  "allowedEngines": ["builtin", "opencode"],
  "allowedProviderHosts": ["llm.contoso.internal"],
  "connectors": "listed",
  "allowedConnectors": ["gmail"],
  "blockedFolders": ["C:\\HR"],
  "allowMarketplaces": false,
  "allowImageGeneration": false,
  "requiredWordTemplate": "C:\\ProgramData\\Marginalia\\templates\\memo.dotx",
  "requiredStyleGuide": "C:\\ProgramData\\Marginalia\\writing-guide.md"
}
```

People see **Managed by Contoso** in Settings and cannot loosen these settings. Every setting is optional.

<details>
<summary>Every policy setting</summary>

| Setting | Effect |
| --- | --- |
| `organization`, `contact` | Shown in Settings with who to ask for a change |
| `maxAccessLevel` | Widest access allowed: `readOnly`, `askFirst`, `vault`, or `fullComputer` |
| `allowedEngines` | `builtin`, `opencode`, `claude` (Claude Code), `codex` |
| `allowedProviderHosts` | AI service addresses allowed; a domain also allows its subdomains; `localhost` allows a local model |
| `connectors`, `allowedConnectors` | `none`, `any`, or `listed` |
| `blockedFolders` | Full paths always hidden from Marginalia |
| `allowMarketplaces` | `false` blocks adding, installing, and updating marketplace plugins |
| `allowImageGeneration` | `false` turns image generation off |
| `requiredWordTemplate` | Full path to a `.dotx` or `.docx` file for newly generated Word documents. Marginalia will not substitute another template if this file is missing or the content cannot be placed in it. Blank Word creation, other Word templates, and the in-app rich Word editor are unavailable while this rule is set; people can ask Marginalia to create a document from content. |
| `requiredStyleGuide` | Full path to a UTF-8 text or Markdown file, up to 64 KiB. Marginalia includes it in the agent's writing instructions. If it cannot read the file, it tells the agent to stop drafting and ask IT to fix it. Review generated text for compliance; this is guidance, not a mechanical style validator. |

Marginalia reads the file at start and when someone chooses **Check again** in Settings. Start a new conversation after changing a writing rule so its agent gets the new instructions. Set `MARGINALIA_POLICY_FILE` to use another path. A file that cannot be read applies the strictest settings until it is fixed. Blocked settings are set aside, not deleted.

Keep the template and guide in an IT-managed location readable by each account. These writing rules govern Marginalia's generated documents and agent instructions; they do not control files created in other applications or with unrelated tools.
An invalid required file path blocks the affected writing flow until IT fixes the policy entry.
</details>

<details>
<summary>Policy without a license</summary>

Applying a policy needs a Pro or Team license on that computer. Without one, Settings shows the policy as **Not applied**.
</details>

## Deploy on many computers

1. Copy the `marginalia` folder from the release ZIP into each vault's `.obsidian/plugins/` folder, or have people install it from Community plugins.
2. Place `policy.json`.
3. Give people the AI service address and the key or sign-in they should use.
4. For Pro or Team, give each person the license key. It works offline.

See [Your own models and networks](own-models-and-network.md) for proxies, certificates, and closed networks.

## Windows setup without administrator rights

The Pro and Team Windows setup installs everything for the signed-in person's account, with no administrator approval, except one step: the analysis sandbox that Python and R run in. That step creates a separate local Windows account, so it needs an administrator once per computer.

| Program | What setup does when it is missing |
| --- | --- |
| Node.js | Offers Software Center if your Configuration Manager lists it there, a copy that is already installed, an installer file or link you supply, or its own per-user download (the nodejs.org ZIP, checked against nodejs.org's published checksums) |
| Obsidian | The same choices; its own download installs for the person's account |
| Python and R | Marginalia's own (downloaded from fixed, checksum-locked package lists into `C:\ProgramData\Marginalia\runtime`), one from Software Center, or one already installed. Setup checks an existing one and names any analysis package it lacks; it installs nothing into it. |
| Analysis sandbox | Already installed: setup uses it. Otherwise the person can approve it, install it from Software Center if you offer it there, or skip it. Setup saves the administrator step as the PowerShell script `install-sandbox` in `%LOCALAPPDATA%\Marginalia`, for you to run once. |

To answer without questions, pass `-NodePath`, `-NodeInstaller`, `-ObsidianPath`, `-ObsidianInstaller`, `-PythonPath` or `-RPath` to the setup script. `-NoSoftwareCenter` turns off the Software Center lookup. A Python or R inside a person's user folder may not be readable by the sandbox account; install one for all users instead.

## Microsoft and Google sign-in approval

Your tenant may require administrator approval before people can connect a Microsoft work account. The sign-in page shows the permissions requested. Approve the app in Microsoft Entra, or block it, as your rules require. Teams channel messages and meeting transcripts are requested only when you have approved them.
