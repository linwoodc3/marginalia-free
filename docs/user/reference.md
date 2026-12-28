# Screen and settings reference

**In short:** The **m** icon opens Marginalia. Exports are under the **Save** icon, settings under **…** at the top right, and scheduled jobs under **…** below the message box.

This reference names the English desktop controls. Open the command palette with **Cmd+P** on Mac or **Ctrl+P** on Windows and Linux, type **Marginalia**, and run a command when you cannot find a button.

## Chat screen

| Place | What you can do |
| --- | --- |
| Left ribbon **m** | Open Marginalia |
| Conversation list at left | Start **New chat**, find past chats, see the blue dot while a chat works, **Export all** |
| **Create** icon, top of chat | Start a document, presentation, spreadsheet, chart, movie, dashboard, or common work task |
| **Save** icon, top of chat | Export the conversation or table; share or import a conversation ZIP |
| **…** at top right | **Introduction**, **Marginalia settings**, **Save error report**, and forum options when available |
| **+** beside message box | **Add files**, **Add a folder**, **Slash commands**, **Insert…** |
| Model name beside **+** | See or change the chat model |
| Bottom strip | **Projects**, **Plugins**, **Artifacts**, **Manager** (Team), access level, and chat options **…** |
| **…** under message box | **Compare models**, **Scheduled jobs**, **Connections**, **Plan first**, **Bigger message box**, **Refresh model list**, **Coaches…**, **Chat preferences…**, **Watermark**, **Manager** |

![The main chat and bottom controls](images/chat.png)

The two **…** buttons do different things. The one above the conversation opens the introduction, settings, and error report. Use the nearby **Save** icon for exports. The **…** under the message box opens chat options and scheduled jobs.

## Marginalia settings

Open Obsidian's gear icon, then **Marginalia**, or use the top-right **… → Marginalia settings**. Sections are collapsible; click a section heading to open it.

| Section | Use it for |
| --- | --- |
| **Language** | Interface, reply, and new-document language preferences |
| **Chat runtime** | Claude Code, Codex, Gemini CLI, OpenCode, or built-in engine; download links, sign-in, model check, and test |
| **API providers** | Add an AI service or a model on this computer |
| **Network and web search** | Proxy, certificates, private network access, and search service |
| **Agent team** | Optional helper agents and model assignments |
| **Access level** | Approval policy, private folders, keep originals, and file storage choices |
| **File links** | Map links to folders |
| **Appearance** | Reading font, opening location, and tips |
| **How I work** | Previews, work preferences, and preferred file format |
| **My objectives and yearly goals** | Optional goals included in conversation context |
| **My team**, **Shared folder** | Optional team records and shared work locations |
| **Image generation** | Image provider and defaults, if available on your plan |
| **License** | Plan and license key |
| **Skills**, **Plugins**, **Plugin marketplaces** | Reusable instructions and optional capabilities |
| **Connectors**, **GitHub** | Outside accounts, tools, and connection checks |
| **Usage counts** | Optional usage counting and sharing |
| **Companion tools** | Check local programs and useful Obsidian plugins |
| **Troubleshooting** | Keys, sign-ins, file location, and debug logging |

![Marginalia settings with Chat runtime open](images/settings.png)

## Command palette

Press **Cmd+P** (Mac) or **Ctrl+P** (Windows, Linux) and type **Marginalia**.

| Command | What it does |
| --- | --- |
| **Open AI Partner** | Opens the chat |
| **Summarize a folder of documents** | Summarizes every document in a folder, with sources |
| **Investigate a question** | Researches a question in rounds (1 in Free, up to 4 in Pro) |
| **Agentic research** | Several models research and check each other (Free: one round and the start of the second; Pro: to the end) |
| **Catch up on email** | A report of what changed in a mailbox or a folder of saved emails |
| **New Word document**, **New Excel workbook**, **New PowerPoint presentation**, **New file from a template** | Creates a blank file in the vault |
| **Open the visual gallery** | Browses chart and page styles |
| **Make a reusable skill** | Turns repeatable work into saved instructions |
| **Compare models on one task** | Runs the same task with two to four connected models in separate chats |
| **Practice the so what** | Coaching on stating why something matters |
| **Manager start**, **Open private Year Notes** | Team tools |
| **Shared files: check the shared folder** | Team shared-folder status |
| **Save error report** | Writes a report you can read and send for help |

Settings and controls can vary by license and configured services. For the complete exact-label map used by the built-in guide, see `src/services/whereThingsAre.ts` in the source repository.
