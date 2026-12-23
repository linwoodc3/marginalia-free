# Troubleshooting

**In short:** Most problems are one of three things: the AI service isn't connected, an account needs signing in again, or a setting changed and you need a **new chat**. Check those first, then find your problem below. If you are stuck, save an error report and email support.

## Marginalia does not appear in Obsidian

Open **Settings → Community plugins** and make sure Marginalia is enabled. For a manual ZIP install, check that `manifest.json` is directly in `<vault>/.obsidian/plugins/marginalia/`, then restart Obsidian. A source-code ZIP or an extra folder level will not install as a plugin.

## Chat opens but no answer arrives

Open **Settings → Marginalia → Chat runtime**. Check the selected program, sign-in state, and **Test connection**. If Marginalia says a program is missing, click **Download**, install it from the official page that opens, then click **Check again**. If it is already installed, set **Program location** to the executable's full path and click **Check again**. If you use the built-in engine, check **API providers** for a connected service and model. A paid Claude or ChatGPT subscription is not the same as an API key.

## Using an AI option other than Claude Code or Codex

I have only tested Marginalia with Claude Code and Codex. If you use OpenCode, built-in chat, an API provider, or a local model, run **Test connection** under **Settings → Marginalia → Chat runtime**, then try a small request with one file in a new chat. A successful test shows that your setup can answer; it does not check every tool. If it fails, [save an error report](#save-a-useful-error-report) and tell me which runtime and model you chose.

A paid Claude or ChatGPT subscription pays Anthropic or OpenAI for the AI used through Claude Code or Codex. A Marginalia Pro or Team plan pays for Marginalia's added tools. They are separate payments. Other AI providers may charge for API use too.

## A connected account is unavailable in chat

Open **Settings → Marginalia → Connectors → Check connectors**. If sign-in expired, reconnect. Start a new conversation after changing the connection. If your organization blocks permission, ask its administrator about the requested service access. See [Accounts and connections](connections.md).

## A scheduled job does not run

Open **Scheduled jobs** from the **…** below the message box. Check that the job is enabled and says **On this computer** if you chose the computer schedule. **Run now** tests the request; **Test computer schedule** tests the operating-system handoff. Stay signed in to a desktop session. Sleep and power-off prevent an on-time run. On Linux, Obsidian must have a registered `obsidian://` link handler. See [Scheduled jobs](scheduled-jobs.md).

## A file is missing or in the wrong place

Look under **Artifacts** for files Marginalia made. Check **Settings → Marginalia → Access level** for **Keep originals** and storage choices, and **Troubleshooting → Test where working files go**. State the desired folder and filename in the next request.

## Paid features stay off after adding a key

Check the message under **Settings → Marginalia → License**. It should name your plan and end date. Start a **new chat** so the new tools load. If the key ended, Marginalia returns to Free after the grace period; paste your renewal key. See [License keys and billing](license-and-billing.md).

## Settings disappeared after an update

The folder was probably deleted and replaced. Your settings were in `data.json` inside it. Paste your license key again and reconnect your AI and accounts. Next time, copy the new release over the old folder. See [Install, update, or remove](install-update-remove.md).

## Certificate or proxy errors at work

Messages such as *certificate not trusted* or requests that time out usually mean a work proxy. Open **Settings → Marginalia → Network and web search**, check what Marginalia found, then set **Proxy** or **Extra certificate file** from your IT team. Use **Test an address**. See [Your own models and networks](own-models-and-network.md).

## Replies are slow, stop early, or say a limit was reached

Your AI service's usage limit or the model's context size was reached. Start a new chat, attach fewer or smaller files, or choose another model with the model name beside **+**. A 429 error means a provider rate limit; wait or check your plan with the provider.

## Claude Code or Codex says you are not signed in

Use the **Sign in** button Marginalia shows, or open **Settings → Marginalia → Chat runtime** and follow the sign-in for that program. A sign-in in another app on the computer does not always carry over. Then choose **Check again**.

<details>
<summary>Microsoft sign-in errors</summary>

- *Need admin approval*: your organization must approve Marginalia in Microsoft Entra. Ask your IT team.
- *AADSTS50020* or *account does not exist in tenant*: choose the right account type (work or school, or personal) and try again.
- Teams channel messages and meeting transcripts need administrator approval even after you sign in.

</details>

<details>
<summary>A PDF reads as blank or garbled</summary>

Scanned PDFs have no text. Choose a vision-capable model, and Marginalia sends page images instead. Marginalia cannot edit an existing PDF in place; ask for a Word copy to edit, or a new PDF.
</details>

<details>
<summary>An Excel or PowerPoint copy lost formatting</summary>

Marginalia's spreadsheet and slide editors save simplified copies. Charts, macros, complex layouts, and media may not survive. Your original stays untouched. Use Excel or PowerPoint for final layout work.
</details>

## Save a useful error report

In chat, click the **… at the top right**, then **Save error report**. You can also run **Marginalia: Save error report** from Obsidian's command palette. Marginalia writes a note under `Marginalia/Exports` in your vault with recent errors and setup details, with keys removed. Read it before sharing. **Settings → Marginalia → Troubleshooting** also has debug logging. Debug logs can contain your prompts and document text; turn logging off when done and read the log before sharing.

## Get help

Email [support@marginalia-plugin.com](mailto:support@marginalia-plugin.com?subject=Marginalia%20support) with your Obsidian and Marginalia versions, what you tried, the exact error text, and the error report if you have one. Do not send API keys, license keys, or private documents.
