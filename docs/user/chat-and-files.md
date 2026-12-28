# Chat, files, and results

**In short:** Attach or open the material, say what result you want and in what format, then check the cited passages and the finished file. Your originals stay untouched by default.

## Get help, with or without a network

Click **?** at the top of the chat. The full guide for your installed version opens in your browser from a file on your computer, with search, every topic, screenshots, and a language menu. It needs no network. Links to websites, such as pricing, still do.

## Give Marginalia something to work with

Open a note, drag files onto the message box, paste a file or screenshot, or click **+** beside the message box. **Add files** attaches documents; **Add a folder** starts work with a folder. **Slash commands** shows available actions. You can also type `/` in the message box.

Be specific about the task and the result you want. For example: `Read these two reports. Make a one-page Word brief with the disagreements, supporting passages, and open questions.` Attach the reports before sending. Check the cited passages and the finished file before sharing it.

## Start common work

The **Create** icon at the top of chat opens document, presentation, spreadsheet, chart, movie, dashboard, summary, and work starters. A starter places a request in chat; read and adjust it before sending. Use **Plan first** from the **…** menu under the message box when you want Marginalia to propose steps before making changes.

To review a Word file, open it in Marginalia and choose **Review with AI**. Inspect each proposed change and accept or reject it. Accepted changes go into a reviewed copy with tracked changes; the original remains available. **Keep originals** is on by default for supported files already in the vault. Check the resulting document before sharing it.

The bottom strip has **Projects** for grouping conversations, **Plugins** for enabling connected tools and skills, and **Artifacts** for files Marginalia made. A skill is a reusable set of instructions; you can select one with a slash command or manage it in **Settings → Marginalia → Skills**.

![The chat options menu under the message box](images/chat-options.png)

## Keep another chat moving

While Marginalia answers one chat, click **New chat** or open another conversation from the list. The new chat opens in the same window, and the first answer keeps running out of sight until it finishes. A blue dot in the list marks a chat that is still working; click its name to return to it. You can start as many chats as you like this way.

## Archive or delete a chat or project

- **Archive a chat** with the box icon beside it in the list. It is hidden but kept, and you can bring it back.
- **Delete a chat** with **⋯ → Delete chat…** beside it in the list. Its messages are removed from Marginalia for good. Files it saved in your vault stay where they are.
- **Delete a project** with the **⋯** beside the project's name, or right-click the name, then choose **Delete project…**. Its folder and files go to your trash, where you can still get them back. Its chats stay in your list outside any project, unless you tick **Also delete its chats for good**.

A chat that is still answering can't be deleted. Stop it or let it finish first.

## Compare models on your own task

Type `/compare`, choose **… → Compare models** below the message box, or run **Marginalia: Compare models on one task** from the command palette. Write one task, optionally choose a skill, and select two to four connected models. Marginalia sends the same request to each model in a separate chat tab. Read the answers and choose **Use this model for everything** or, when testing a skill, **Use this model for “skill name”**. The latter saves your choice for that skill; it is your preference, not a quality score.

Comparison uses your connected models and each service's usage. It is unavailable while the chat uses Claude Code or Codex sign-in. Comparison tabs share your vault and use your current access level. For tasks that might edit files, choose **Read only** first and compare a reading or analysis task; test writing tasks separately after choosing a model.

## Decide what Marginalia can access

The access button at the bottom right shows **Read only**, **Ask me first**, **Vault only**, or **Full access**. Click it to change the level. **Read only** prevents file changes and commands. **Vault only** keeps work in the vault. **Ask me first** asks before changes. **Full access** allows work elsewhere on the computer, with approval for edits outside the vault. You can review saved approvals, private folders, and **Keep originals** in **Settings → Marginalia → Access level**.

## Save and find work

![The Save menu at the top of chat](images/save-menu.png)

The **Save** icon at the top of chat can save a conversation as Word or text, a table as Excel or CSV, or a shareable Marginalia ZIP. **Artifacts** shows files and pages made in this chat or across chats. The conversation list on the left has **New chat**, search, and **Export all**. A new chat is also useful after you change connections or plugin settings, because those changes apply to new conversations.

For a more controlled document workflow, tell Marginalia the file format and where to save it. **Settings → Marginalia → How I work → Preferred file format** sets a default; you can override it in a request.

## Work mode and Learning mode

Pick the mode with the small **Work** or **Learn** chip beside the model name under the message box. Choose the other mode from its menu, or choose **How this mode works** to see a picture of each mode, with a tab to flip between the two. The choice stays with the conversation.

| | Work mode | Learning mode |
| --- | --- | --- |
| Goal | Finish the task well | Build your own ability to do it |
| Marginalia | Finds the evidence and drafts, then shows its basis | Asks, hints and gives feedback on your attempts |
| You | Check the evidence and own the decision | Do the key thinking first |
| A finished answer | Given | Held back; Marginalia warns you before giving one |

If you ask for a finished answer in Learning mode, Marginalia warns you first. Switching to Work mode also tells you what practice you may skip.

### The Necessary Nine

The nine guiding questions change with the mode. Marginalia uses them proportionately; simple requests do not trigger a nine-question interview.

| # | Work mode | Learning mode |
| --- | --- | --- |
| 1 | What do you need from me to do this well? | What do I need to understand to accomplish this myself? |
| 2 | What assumptions are you making? | What assumptions am I making? |
| 3 | How do you know that? Show me the evidence. | How can I discover or establish that myself? |
| 4 | How can I independently check your work? | Can I find and interpret the supporting evidence? |
| 5 | Is that a fact or your interpretation? | Can I distinguish facts from interpretations? |
| 6 | What evidence or alternative explanation challenges your conclusion? | Can I challenge my own understanding? |
| 7 | What don't we know, and does it matter? | What don't I understand yet? |
| 8 | What would change your conclusion? | Can I apply what I've learned to an unfamiliar problem? |
| 9 | Am I comfortable putting my name on this? | Can I explain, recall and apply this without AI? |

In Work mode, you check the evidence and own the final decision. In Learning mode, you do the key thinking and use the AI to practice, test, and improve it.

For consequential work in Work mode, Marginalia ends with a short "Before you put your name on this" note. It never says the work is approved, because that call is yours.

## Ask it to show its basis

**Before sharing consequential work, check the basis and citations.** Ask for the source passage behind each important claim and for missing evidence.

**Show basis** lists claims the AI asked Marginalia to check; it may not cover the whole answer. For a file, **Basis check passed** means the file exists and contains the quoted words. **Directly supported** is the AI's assessment. Neither label proves the source is true or the claim is sound. A quote from a source log checks the log, not every article it lists.

| If you see | What it tells you | What to do next |
| --- | --- | --- |
| **Basis check passed** | The named file and quoted words passed the recorded check. | Open the file and check whether those words actually support the point. |
| **Directly supported** | The AI judged that the cited material supports the claim. | Read the passage yourself for important claims. |
| **Inference from evidence** | The answer draws a conclusion from cited material. | Check the reasoning and consider another explanation. |
| **Source log** as the source | A log entry was found; the underlying article may not have been opened. | Open the original article before relying on its facts. |

**When Show basis appears.** It appears under a reply only when the AI recorded a basis check for that reply. The AI does that for consequential work: factual conclusions, reports, documents and anything that cites sources. A short chat answer, a quick edit or a question back to you usually has no record, so nothing appears. That is normal and does not mean the answer was checked or unchecked.

- **To get it:** ask, for example, "Check the basis for your last answer and show it." The AI records each claim with its source and exact quote, and the expander appears under its reply.
- **Per reply:** each reply has its own list. An earlier reply's list stays with that reply, including when you reopen the conversation.
- **Not recorded here:** research investigations keep their own record in the agent forum, not in Show basis.
- **Rating wording:** **Not rated** means the AI recorded a claim but did not say how well the source supports it.

For example, a recorded claim that a source log contains a heading about Singapore's economy shows that the heading exists. It does not establish the economy claim or verify the articles listed in the log.

**Check citations** lists cited files and web addresses. **Not opened in this conversation** means no tool recorded opening or returning that address in this chat; it does not mean the page is false. If **31 of 48 need attention**, work depending on those citations is unfinished.

Ask: `Open the key sources. Quote the passages behind each claim, explain the link, flag inferences and disagreements, and remove what you cannot check.` Then read the key sources yourself.

You can also ask for a search of open scholarly sources or Federal Register material without connecting a work account. Say which question you need answered and ask Marginalia to link each source; [research source details](../RESEARCH_SOURCES.md) list what is built in and what needs a key.
