# Install, update, or remove Marginalia

**In short:** Install from Obsidian's **Community plugins** or from the three files attached to a GitHub release. To update a manual install, replace those three files in the existing plugin folder. Keep the folder because your settings live there. Removing Marginalia leaves your notes and the files it made in your vault.

## What you need

- **Obsidian desktop** on Mac, Windows, or Linux. Marginalia does not run on Obsidian mobile.
- **An AI service:** a Claude or ChatGPT subscription, an API key, your organization's service, a free Google Gemini key, or a model on your computer. See [Choose and connect your AI](ai-setup.md).
- **Nothing else for basic use.** You do not need Node, Python, npm, LibreOffice, or Microsoft Office.

To install for the first time, follow [Install and first chat](getting-started.md). If you already use Obsidian, the shortest path is **Settings → Community plugins → Browse → Marginalia → Install → Enable** once Marginalia is listed. If you are starting without Obsidian, the 0.3.18 full-workspace installers can set up Obsidian, a vault, Marginalia, and OpenCode on Windows x64 or Debian/Ubuntu x64. On a Mac or another Linux distribution, install Obsidian first.

## Update

| How you installed | How to update |
| --- | --- |
| Obsidian **Community plugins** | **Settings → Community plugins → Check for updates**, then **Update** beside Marginalia |
| Manual release files | Close Obsidian. Download `main.js`, `manifest.json`, and `styles.css` from the same new release. Replace those files inside `<vault>/.obsidian/plugins/marginalia/`, keeping the folder and its other contents. Open Obsidian. |

The first start after an update can take a few extra seconds while Marginalia unpacks its files. Your settings, keys, conversations, and skills stay.

<details>
<summary>Why not delete the old folder first?</summary>

`<vault>/.obsidian/plugins/marginalia/data.json` holds your settings, connections, and license key. The three release files do not include that file, so replacing them keeps it. Deleting the folder deletes it. If you already did, paste your license key again and reconnect your AI service and accounts.
</details>

<details>
<summary>Check which version you have</summary>

Open **Settings → Community plugins**. The version is shown under Marginalia. Include it when you ask for help.
</details>

## Use Marginalia on more than one computer

Install Marginalia on each computer. If your vault syncs between computers, settings sync with it, but keys and sign-ins do not: each computer asks you to sign in again. This protects your keys if a vault copy is lost.

## Remove Marginalia

1. Open **Settings → Community plugins** and turn Marginalia off, then choose **Uninstall** (or delete `<vault>/.obsidian/plugins/marginalia`).
2. Your notes stay. Files Marginalia made stay in your vault, mostly in the `Marginalia` folder. Delete that folder only if you no longer want them.

<details>
<summary>Things Marginalia may have added outside the vault</summary>

- **Scheduled jobs on this computer:** pause or delete each job in **Scheduled jobs** before removing Marginalia, so the computer's scheduler stops opening Obsidian.
- **Claude Code, Codex, or OpenCode:** if you installed one separately, or used a full-workspace installer, it stays. Remove it with that program's own instructions.
- **Saved keys:** stored in the computer's credential store (Keychain on Mac, Windows Data Protection, or the Linux keyring). They are not usable without Marginalia. Remove the entries there if you want.
- **Signed-in accounts:** to revoke access fully, remove Marginalia from your Google or Microsoft account's connected apps page.

</details>
