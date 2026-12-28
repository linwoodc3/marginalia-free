<img src="assets/marginalia-logo.svg" alt="Marginalia logo" width="96" height="96">

# Marginalia

**AI for work in Obsidian.** Bring your files and the AI you choose to research, analyze, write, and review. Check sources and proposed changes before you share the result. You make the final call.

**Marginalia is about pairing people with AI.** It is built for the way humans and AI now learn and work together: you frame the question, the AI does the heavy reading and drafting, you check the basis, and you decide. It works inside the Obsidian vault you already have, and it can help you organize existing notes: it proposes a folder plan, explains it, and shows the result before anything moves. [How the pairing works](user/pairing-and-your-notes.md).

The name comes from the notes a careful reader leaves in the margin. That is how it works: one partner beside the document you are already working on, suggesting changes. You decide.

## What you can do

- **Ask about your files.** Attach, drop or paste notes, Word, Excel, PowerPoint, PDF or saved email, and ask for a summary, an answer with sources, or a check of the numbers.
- **Write and revise.** Draft a memo, report, brief or slide deck in Word, PowerPoint, Excel, PDF, a note or an interactive page. By default your original stays untouched and changes go into a new version.
- **Review.** Open a Word file and choose Review with AI. Each proposed change can be accepted or rejected on its own, with tracked changes kept.
- **Make your own skills.** Turn repeatable work into instructions you review and save as plain notes in your vault.
- **Keep work moving and choose your model.** Start another chat while an answer runs, or compare the same task on several connected models and keep the one you prefer for a skill. [See how](user/chat-and-files.md#compare-models-on-your-own-task).
- **Research.** Search open scholarly sources (OpenAlex, Crossref, PubMed, arXiv) and the Federal Register, save open-access papers, and inspect source checks for important claims. Check the key sources yourself.

## Install and start with Free

**Website:** [marginalia-plugin.com](https://marginalia-plugin.com) has the install guide, plans and prices, the help pages, and the [privacy](https://marginalia-plugin.com/privacy) and [terms](https://marginalia-plugin.com/terms) pages.

[Choose your install path](https://marginalia-plugin.com/install): add Marginalia to an existing Obsidian vault, or set up a new workspace.

**Already use Obsidian:** Add Marginalia from **Community plugins** once listed, or use the matching prebuilt ZIP. You do not need npm or Python for basic chat and documents. If you choose Claude Code, Codex or OpenCode, the Free plugin opens its official download page for you to install it.

**Starting without Obsidian:** Install [Obsidian desktop](https://obsidian.md/download) first, then use the plugin path above. Pro, Manage and Team come with installers for Mac, Windows and Linux that set up Obsidian, a vault, Marginalia and OpenCode in one step. [See the first-chat guide](user/getting-started.md).

## Free and Pro

Marginalia Free is open source (Apache-2.0). Pro, Manage and Team use separate paid files and a license key checked offline on your computer. A key alone does not add paid features to the Free download. Your files and settings remain when you switch editions.

| Feature | Free | Pro | Team |
|---|:-:|:-:|:-:|
| AI partner chat with your own AI service, a local model, or Claude Code, Codex or OpenCode | ✓ | ✓ | ✓ |
| Read Word, Excel, PowerPoint, PDF, email, CSV and images | ✓ | ✓ | ✓ |
| Create Word, Excel, PowerPoint, PDF, notes and interactive pages | ✓ | ✓ | ✓ |
| Word review with one reviewer, tracked changes kept | ✓ | ✓ | ✓ |
| Documents in a different language from replies, and bilingual documents | ✓ | ✓ | ✓ |
| Terminology control, translation review and shared terminology | ✓ | ✓ | ✓ |
| Skills, the core skill library and plugin marketplaces | ✓ | ✓ | ✓ |
| Research search (OpenAlex, Crossref, PubMed, arXiv, Federal Register, Wayback) and saving open-access papers | ✓ | ✓ | ✓ |
| Investigate a question | one round | up to 4 rounds | up to 4 rounds |
| GitHub connection | ✓ | ✓ | ✓ |
| Connected accounts: Gmail, Outlook, calendars, Drive, OneDrive, Notion and other work apps | | ✓ | ✓ |
| Several reviewers at once: merging, ledgers and response letters | | ✓ | ✓ |
| Agentic research | one round and the start of the second | to the end | to the end |
| Evidence explorer | | ✓ | ✓ |
| All design profiles and house-style templates | | ✓ | ✓ |
| Image generation and interactive movies | | ✓ | ✓ |
| Scheduled jobs | | ✓ | ✓ |
| Bundled Python analysis tools and optional R stack (separate downloads) | | ✓ | ✓ |
| Organization policy for IT: lock access, AI services and connectors | ✓ | ✓ | ✓ |
| Organization policy for IT: required Word template and writing guide | | ✓ | ✓ |
| Year Notes, manager tools, team journal and shared folders | | | ✓ |

**Get Pro, Manage or Team:** see plans and prices at [marginalia-plugin.com/pricing](https://marginalia-plugin.com/pricing). Manage is for one person who manages a team alone: it adds Year Notes, manager tools and the team journal, and shared folders stay in Team. After payment you receive a license key by email. Paste it at [marginalia-plugin.com/install](https://marginalia-plugin.com/install) to download the files for your computer.

## Privacy and security

- **Your vault remains on your computer.** Material used for a request can go to the AI service you choose; connected services process the data used through their connections.
- **Usage counts stay on your computer.** They are on by default, are counts and categories (not the text of your requests or files), are kept for 90 days, and are never sent anywhere. Turn them off under Settings → Marginalia → Usage counts. They leave your computer only if you export them or email them yourself.
- **You stay in control.** **Read only**, **Ask me first**, **Vault only**, and **Full access** set the reach of file and tool actions. Changes outside your vault require approval; you can also hide specific files and folders.
- **Keys and sign-ins are handled locally.** Marginalia uses the operating system's credential store when available; its running tools receive the credentials they need. See [credential storage and its limits](CREDENTIAL_STORAGE.md). The full privacy policy is at [marginalia-plugin.com/privacy](https://marginalia-plugin.com/privacy).
- **Runtime downloads are chosen by you.** Marginalia links to the official download pages for Claude Code, Codex and OpenCode. Obsidian handles Marginalia updates; marketplace plugin updates follow the settings you choose.

Report a security problem privately through GitHub's **Security → Report a vulnerability** on this repository, not in a public issue.

For installation or product help, email [support@marginalia-plugin.com](mailto:support@marginalia-plugin.com?subject=Marginalia%20support). For purchases, licenses, and billing, email [billing@marginalia-plugin.com](mailto:billing@marginalia-plugin.com?subject=Marginalia%20billing). Do not send API keys, license keys, or private documents.

## Build from source

```
npm install
npm run build
```

`npm test` runs the test suite. Release builds come from `MARGINALIA_EDITION=free node esbuild.config.mjs` in the release workflow.
