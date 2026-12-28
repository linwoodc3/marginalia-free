# Choose and connect your AI

**In short:** Pick the first-run choice that matches how you pay for AI today. Subscriptions sign in through a browser; keys go in **Settings → Marginalia → API providers**, never in chat.

Marginalia needs a model to answer you. The first-run question, **How do you use AI today?**, chooses a setup path. Reopen it from the **… at the top right of chat → Introduction**. You can change paths later in **Settings → Marginalia → Chat runtime**.

![The first-run setup question](images/first-run.png)

| First-run choice | What Marginalia does | What you do |
| --- | --- | --- |
| **I pay for Claude** | Looks for Claude Code and offers **Download Claude Code** if it is missing | Install it from the page that opens, return to Marginalia, click **Check again**, then sign in |
| **I pay for ChatGPT** | Looks for Codex and offers **Download Codex** if it is missing | Install it from the page that opens, return to Marginalia, click **Check again**, then sign in |
| **I don't pay for AI** | Offers a Google Gemini key with the built-in engine | Use **Get a free key**, enter it in the setup form, then **Connect**; read the privacy note on screen |
| **AI runs on this computer** | Looks for a running Ollama or LM Studio model | Start the local model program and download a model there; return and choose **Check again** |
| **My organization gave me access** or **I have a key** | Opens **API providers**; can offer **Download OpenCode** | Enter the service address and key supplied by your organization or provider, then test the model |

An **API key** is a secret issued by an AI provider for metered API use. It is separate from a Claude or ChatGPT subscription. Keep keys in the settings form, not in a chat message or note. A **local model** runs in a program on your own computer; Marginalia still needs that program to be running.

## Claude Code, Codex, Gemini CLI, and OpenCode

For these programs, Marginalia detects an existing installation and offers a download link when one is missing. The Gemini CLI link opens [Google's installation guide](https://geminicli.com/docs/get-started/installation/). The separate Intel Mac Marginalia installer includes OpenCode.

After installing, return to **Settings → Marginalia → Chat runtime → Check again**. If Marginalia cannot find the program, enter its full path under **Program location** (or **OpenCode location**). Claude Code and Codex open their own browser sign-in. Gemini CLI opens a terminal for [Google sign-in](https://geminicli.com/docs/get-started/authentication/). OpenCode uses the AI service configured under **API providers**.

To use Gemini CLI, select **Gemini CLI — Google sign-in** under **Chat runtime**, choose **Sign in**, and finish in the terminal. Return to Marginalia and select **Test connection**. The model runs through Google's service; this is different from running a local model on your computer. Your prompts and any document material you ask Gemini to analyze may be sent to Google. Marginalia routes Gemini's file and connector tools through its access settings and approval cards. Choose a model in Settings or the chat model menu; leave it blank to use Gemini CLI's default.

The **built-in** chat engine needs no separate runtime program. It still needs a connected AI provider or local model. Confirm that setup reports a working model, then send a short hello before your first real task. Changing runtimes starts a new chat; earlier conversations stay in the conversation list.

I have only tested live Marginalia chats with Claude Code and Codex. Gemini CLI has code-level protocol tests but has not been tested with a signed-in account here. If you use Gemini CLI, OpenCode, the built-in engine, another API provider, or a local model, test the connection and a small request before relying on it. [Troubleshooting](troubleshooting.md#using-an-ai-option-other-than-claude-code-or-codex) has the steps. A Pro or Team purchase does not include an AI subscription or guarantee an untested setup.

Using Azure, Amazon Bedrock, Mistral, an internal server, or a work proxy? See [Your own models and networks](own-models-and-network.md).

<details>
<summary>Technical details for advanced users</summary>

For how the runtimes share Marginalia tools and permissions, see [Chat runtimes](../CHAT_RUNTIMES.md).
</details>
