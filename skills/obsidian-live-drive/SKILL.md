---
name: obsidian-live-drive
description: "Verify Marginalia behavior in the running Obsidian app through its supported control interface. Use for requested live Obsidian proof or changed Marginalia interactions; generic web-app QA belongs to browser workflows."
---

# Drive the live Obsidian app

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Tests prove the code; this proves the product. Use it after any change a
manager would see: a chat card, a page, an action button, or the guidance
that decides what the agent does.

Works from any agent that can run local commands: Codex (`exec_command`),
Claude Code (Shell) or another. Needs Node.js and an existing Playwright
install; nothing is downloaded.

## 1. Start Obsidian with a debugging port

Obsidian must be running with `--remote-debugging-port`. A normal launch
has none, and the port cannot be added to a running app.

```sh
osascript -e 'quit app "Obsidian"'          # macOS; let it close fully
open -a Obsidian --args --remote-debugging-port=9333
curl -s http://127.0.0.1:9333/json/version  # answers when ready
```

Quitting stops any reply in progress. Check first (`status` shows
`busy`) and tell the person before you restart their app. The port stays
open until Obsidian is quit normally.

Windows: `"%LOCALAPPDATA%\Obsidian\Obsidian[.]exe" --remote-debugging-port=9333`.

## 2. The helper

`scripts/obsidian.cjs` (run with `node`). It finds Playwright from
`MARGINALIA_PLAYWRIGHT_MODULE` or a normal `require`. If neither works, point it at any existing install:
`export MARGINALIA_PLAYWRIGHT_MODULE=/path/to/node_modules/playwright`.
With several vaults open, set `OBSIDIAN_VAULT=<vault name>` so it drives that vault's window
(it uses the first window otherwise).

| Command | What it does |
| --- | --- |
| `status` | Obsidian title, Marginalia version, chat engine, whether a reply is running, vault path |
| `send "<message>" [--new] [--timeout 600] [--shot f.png]` | Types and sends a chat message as the person would, waits for the reply, prints its text, every card with its field values, the Save-all bar and the activity summary |
| `cards [--shot f.png]` | The same read-out for the last reply, without sending |
| `click "<button>" [--within ".selector"] [--nth 0]` | Clicks a button in the last reply (exact text, or `/regex/`) and prints the result |
| `page [--shot f.png]` | Text of every open preview page (records, timelines, trackers) |
| `reload` | Turns Marginalia off and on, which loads a newly copied build |
| `runtime [opencode\|claude\|codex]` | Shows the chat engine and models; with an argument, changes it (saved to settings) |
| `eval <file.js> \| -e "<code>" [--shot f.png]` | Runs code in the Obsidian window (`app` is Obsidian's API) for anything else |
| `shot <f.png>` | Screenshot of the window |

Exit codes: 0 ok, 2 error, 3 a permission card is waiting, 4 timed out.

`send` never approves a permission card. If one appears it stops, prints
the card and exits 3: that decision is the person's.

Codex sandbox: connecting to `127.0.0.1:9333` is a local network call; if
the sandbox refuses it, ask for the command to run with network access.

## 3. A real-use check, step by step

1. **Load the build you are checking.** Build, copy it into the vault
   (`marginalia-obsidian-sync`, or copy `main.js`, `marginalia-analysis-mcp.cjs`,
   `doc-tools.cjs`, `styles.css` into `<vault>/.obsidian/plugins/marginalia/`),
   then `reload`. Wait until `status` shows `busy: false` before sending;
   a message sent during the reload start-up can fail with "No text response".
2. **Use the person's engine.** `runtime` shows it. Test on the engine they
   use; when a result looks like the model's fault, repeat on a second
   engine before blaming the model. Never leave a changed engine or model
   behind without saying so.
3. **Back up what you will write.** Saving a card writes real records:
   copy `Marginalia/Year Notes/`, `Marginalia/Work state/`, `People/`,
   `Team/` and `.obsidian/plugins/marginalia/data.json` to the scratch
   folder first, and tell the person what test entries you saved.
4. **Send the person's own wording**, with `--new` for a clean conversation.
5. **Check what they would check**, not only that something appeared:
   the date on the card, who it is for, which boxes are ticked, the label,
   the button text. `cards` prints field values; `--shot` shows layout.
6. **Click as they would** (`click "Save to Ana Ruiz's record"`, `click "/^Save all/"`).
   To edit a field first, use `eval` with Playwright-free DOM code, or
   extend the helper.
7. **Verify the result where it lands**, not in the UI's message:
   `Marginalia/Year Notes/records.json` (records), `Marginalia/Work state/obligations.sqlite`
   (`select * from open_obligations`), the team list note (`rosterNote` in settings).
8. **Open the pages** (`eval` → `app.plugins.plugins.marginalia.openPeopleRecord('Name')`,
   then `page --shot`) and read them as the manager would.

## 4. When something fails, find out why

The reply text is not evidence; the tool calls are.

- Marginalia's own log: `<vault>/.obsidian/plugins/marginalia/agent-sessions/conversations.sqlite`
  (table `conversations`, JSON `record` with `transcript`, `runtimeId`, `modelId`).
- OpenCode calls and inputs: `<vault>/.obsidian/plugins/marginalia/tmp/opencode-storage/data/opencode/opencode.db`
  (tables `session`, `message`, `part`; a `part` with `type: tool` has `state.input` and `state.output`).
  Provider errors (billing, auth) are in `message.data.error`.
- Codex calls: the newest `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`
  (`function_call` / `custom_tool_call` lines hold the arguments; the
  `developer` message holds the instructions Marginalia sent).
- Claude: the session transcript under `~/.claude/projects/`.

Then decide whose bug it is. A model that misuses a tool across two engines
usually means the tool or the guidance is unclear: fix the tool to accept the
shapes models actually send, and make its refusal say what to send instead
and that nothing was saved.

## 5. Report

Say what was run (engine, model, prompt), what was seen (quote the card or
page, attach the screenshot path), what was verified on disk, what was saved
to the person's vault, and what is still unproven. Proven in the app and
proven by tests are different claims; name which.
