# Privacy and security

**In short:** Your vault stays on your computer. Each AI request goes to the model endpoint you choose: a cloud service receives the material the request needs, while a model server on your computer receives it locally. Connected accounts, web tools, sync, and exports are separate paths that can still move data. The maker of Marginalia receives none of it. **You are responsible for the security of your information while Marginalia is installed on your computer.**

## What is sent to the AI model

On every request, Marginalia sends the model endpoint you connected:

- your message and the earlier messages in that conversation;
- the text of files you attach or that Marginalia opens to answer, sometimes the whole file; PDF pages without text may be sent as images;
- results from tools: email bodies, calendar entries, cloud files, search results, and web pages it read;
- Marginalia's own instructions, the skills in use, and any work preferences or goals you saved.

| Your AI option | Who receives it |
| --- | --- |
| Claude subscription (Claude Code) | Anthropic, under your subscription terms |
| ChatGPT subscription (Codex) | OpenAI, under your subscription terms |
| API key or organization service | That provider, under its terms or your organization's contract |
| Free Google Gemini key | Google. **On the free plan, Google may use what you send to improve its products. Don't send confidential work.** |
| A downloaded model served by Ollama, LM Studio, or another server on your computer | The local server. The AI request stays on your computer if you selected its local address. Ollama also offers cloud models; those send requests to Ollama's service. |

![The free Gemini setup warns that Google may use what you send on its free plan](images/setup-free-key.png)

The provider may log, store, or review what you send, as its terms allow. Marginalia cannot control or delete what a provider keeps. Read your provider's terms before you send sensitive material.

## Other network traffic

| Traffic | What is sent |
| --- | --- |
| Connected accounts (Google, Microsoft, work apps) | Requests from your computer to that service, using your sign-in |
| Web search and page reading | The search words, or the page address |
| Scholarly and Federal Register search | The search words |
| Transcription, if you turn it on | The recording, to the speech-to-text service you chose. With a Whisper server on your computer, it stays on your computer. |
| Downloading Claude Code, Codex, or OpenCode | The Free plugin opens that program maker's page; installation happens outside Marginalia |
| Plugin marketplaces | Downloads from the marketplace you added |
| The maker of Marginalia | **Nothing from the plugin.** No usage data, files, prompts, or license checks. One exception is on the website: if you paste your license key on the paid download page to get an installer, the key goes to a download service that checks its signature and keeps no record of it. |

## What can go wrong

Be realistic about these risks before you use Marginalia with sensitive work:

- **Your computer is the security boundary.** Anyone or any program that can use your account on the computer can read your vault, your conversations, and Marginalia's settings. While Marginalia is open, that includes the keys its tools are using. Malware on your computer defeats every protection below.
- **Documents, emails, and web pages can contain hidden instructions.** Text written to steer the AI ("prompt injection") can try to make it reveal or send your information. Approval cards and access levels reduce this risk. They do not remove it.
- **Access levels are not a sandbox.** **Ask me first**, **Vault only**, private folders, and approval cards are checks inside Marginalia, not operating system protection. With **Full access**, Marginalia's agents can do much of what you can do on the computer.
- **Add-ons run with your permissions.** Plugins, skills, and connectors you install from marketplaces or other people can read data and take actions. Install only what you trust.
- **Copies spread.** A synced vault sends your conversations and files to your sync service. Exports, shared bundles, error reports, and debug logs can contain prompts and document text. Read them before sharing.
- **Keys can be exposed.** On Linux without a keyring, saved keys are not locked. A key pasted into a chat or note is sent to the AI service and saved in your vault.
- **AI answers can be wrong.** Check sources before you rely on a result or share it.

## No liability

Marginalia is provided as is, without warranty of any kind. **The creators of Marginalia accept no liability** for the loss, disclosure, or misuse of your information, or for actions taken by Marginalia, the AI services, or the accounts you connect. While Marginalia is installed on your computer, you are responsible for your information security. That includes the AI services and accounts you connect, the access you grant, the add-ons you install, what you send, and the security of your computer. See the [Terms of Service](https://marginalia-plugin.com/terms) and [Privacy statement](https://marginalia-plugin.com/privacy).

## Reduce your risk

![The access button at the bottom right of chat, with its three levels](images/access-menu.png)

- Use a model on your computer, or your organization's approved service, for confidential work.
- Keep the access level at **Ask me first** or **Vault only** unless a task needs more.
- Put sensitive folders under **Settings → Access level → Private files and folders**.
- Read each approval card before you approve it, especially anything that sends, uploads, or reads a web page.
- Connect only the accounts a task needs. Disconnect them when you're done.
- Keep keys in Settings forms, never in chat or notes.

<details>
<summary>Where keys and sign-ins are kept</summary>

Every key, token, and password is locked with the computer's credential store: Keychain on Mac, Windows Data Protection, or the Linux Secret Service. A synced vault on another computer cannot open them and asks you to sign in again. On Linux without a keyring, Settings warns that keys are not protected.

While Marginalia runs, its tools receive the keys they need in private files that its agents are blocked from reading. Those files are removed when Marginalia closes. Any program running as you could read them while Marginalia is open. Claude Code, Codex, and OpenCode receive the keys they need for the session.
</details>

<details>
<summary>Usage counts</summary>

Marginalia keeps daily counts of how you use it, such as which kind of task, access level, or AI engine. These are counts and categories, not the text of your requests or files. Counts are on by default, stay on this computer (outside the vault, so they don't sync), and are kept for 90 days. Turn them off under **Settings → Marginalia → Usage counts → Count how I use Marginalia**. Nothing is shared unless you export the counts or choose to email them.
</details>

<details>
<summary>Scheduled jobs and unattended work</summary>

A scheduled job sends its request to your AI service at the set time without you watching. Approval requests in an unattended run are refused, not approved. Keep scheduled requests narrow, and check their results.
</details>

## Report a security problem

Use GitHub's private **Security → Report a vulnerability** on the Marginalia repository, or email support. Do not post security problems in public.
