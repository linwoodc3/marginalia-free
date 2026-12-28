# Install Marginalia and start your first chat

**Choose the install path that fits your computer, connect your AI, and send your first message.** You do not need Node, Python, or Microsoft Office for basic use.

Marginalia runs in Obsidian. A vault is the folder for your notes and files. If you already use Obsidian, add the plugin to your vault. If you are starting from nothing, use the separate full-workspace installer where one is available.

[See both install paths](https://marginalia-plugin.com/install) on the Marginalia site.

## 1. Choose an install path

**Already use Obsidian:** Open your vault. Go to **Settings → Community plugins → Browse**, search for **Marginalia**, then click **Install** and **Enable**. If Marginalia is not listed yet, use the release files below.

**Starting without Obsidian:** Install Obsidian desktop first, then use the plugin path above once Marginalia is listed. Pro and Team come with installers for Mac, Windows and Linux that set up Obsidian, a vault, Marginalia and OpenCode in one step. Marginalia does not run on mobile.

<details>
<summary>Install from the release files, step by step</summary>

1. Download `main.js`, `manifest.json`, and `styles.css` from the same numbered GitHub release. GitHub's **Code → Download ZIP** is source code, not the ready-to-use plugin.
2. Open or create a vault in Obsidian. In your file manager, open the vault's hidden `.obsidian/plugins` folder. Create `plugins` if needed. On Mac, **Cmd+Shift+.** shows hidden folders in Finder; on Windows, use File Explorer's **View → Show → Hidden items**.
3. Create `.obsidian/plugins/marginalia/` and put all three downloaded files directly inside it. Check that `.obsidian/plugins/marginalia/manifest.json` exists; an extra enclosing folder will prevent Obsidian from finding it.
4. In Obsidian, open **Settings → Community plugins** and enable **Marginalia**. Restart Obsidian if it does not appear immediately.

The prebuilt plugin does not require you to run `npm install`. Marginalia unpacks its bundled tools when it starts.
</details>

## 2. Open Marginalia

Click the **m** icon in Obsidian's left ribbon, or open the command palette (**Cmd+P** on Mac; **Ctrl+P** on Windows and Linux) and run **Marginalia: Open AI Partner**.

![A new Marginalia chat](images/chat.png)

## 3. Connect an AI service

On first open, follow the setup question. Choose the option that matches what you have: a Claude subscription, a ChatGPT subscription, an AI API key, an organization setup, a free option, or a model on this computer. A subscription and an API key are different ways to pay for AI; choose the one you actually use. Gemini CLI is also available under **Settings → Marginalia → Chat runtime** if you use a Google account. If a separate program is needed, use its **Download** link, install it from the official site, return to Marginalia, and click **Check again**. The built-in engine needs no separate program.

![The first-run AI choices](images/first-run.png)

You can reopen setup from the chat's top-right **… → Introduction**. For a direct check, open **Settings → Marginalia → Chat runtime** and use the check shown for your selected runtime. **API providers** is where you add and test a service or a model running on this computer. Do not paste an API key into chat; enter it only in the provider's settings form.

See [Choose and connect your AI](ai-setup.md) for each first-run choice and what to do if installation or sign-in fails.

## 4. Ask one small question

Type `Hello. What can you help me do with my notes?` and press **Enter** or **Send**. A reply confirms the chat connection. Then open a note or use **+ → Add files** to attach a document and ask, for example: `Summarize the three decisions in this note. Quote the passages you used.`

![The add menu beside the message box](images/add-menu.png)

## 5. Take the tour

Open the command palette (**Ctrl+P** or **Cmd+P**) and run **Take the Marginalia tour**. It copies a few sample files into a **Marginalia tour** folder and walks you through reading files, writing a Word document, and teaching Marginalia something, one step at a time. It only asks for what your plan includes. Delete the folder when you are done.

## What next?

- [Ways to work](workflows.md): pick a task and choose how much guidance you want.
- [Chat, files, and results](chat-and-files.md): give Marginalia material and save the result.
- [Free, Pro, Manage, and Team](plans-and-data.md): what each plan includes. [License keys and billing](license-and-billing.md): turn on a paid plan.
- [Accounts and connections](connections.md): mail, calendars, Drive, and work apps.
- [Privacy and security](privacy-and-security.md): what leaves your computer.
- [Troubleshooting](troubleshooting.md): the checks to make when no reply arrives.
