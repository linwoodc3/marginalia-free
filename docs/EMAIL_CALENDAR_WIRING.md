# Wiring email and calendar

Most manager and knowledge-work pages rest on email and calendar, plus
files and the manager's own notes. Marginalia is already set up to receive
both. Connecting a mailbox or calendar needs no code change: add an MCP
connector, check its tools, and run the checks at the end of this page.

## What is already in place

| Part | Where | What it does |
| --- | --- | --- |
| Agent instructions | `src/services/emailCatchUp.ts` (`EMAIL_CATCH_UP_GUIDANCE`), `src/agent/artifactGuidance.ts` (`teamGuidance`, "Sources") | Use connector tools when present; otherwise saved files. Say exactly what was read and what wasn't. |
| Saved email | doc-tools `email-scan`, `email-read` (`src/services/emailFiles.ts`) | Reads `.eml`, `.msg`, `.oft` in a folder for a date range, in pages, with gaps reported. |
| Saved calendar | doc-tools `calendar-scan` (`src/services/calendarFiles.ts`) | Reads exported `.ics` files for a date range; expands recurring meetings with moved and cancelled dates; reports gaps. |
| Manager notes | `marginalia_team_journal` (`src/services/teamStore.ts`) | The manager's records, definitions, checks and calibration. |
| Pages | `src/agent/viz/*Artifacts.ts` | Each page lists its sources in its "Based on" line and what was unavailable. |

Today, without connectors, everything works from saved files and notes.
A page built without email or calendar says so in its "Based on" line.

## Connecting

For current Google, Microsoft, direct work-app, and app-registration steps, see [Connect work accounts to Marginalia](ACCOUNT_CONNECTION_SETUP.md). The Google button now connects Gmail, Calendar, and Drive together; the Gmail-only preset below remains an advanced option.

### One click (most people)

Settings → Connectors lists about 90 services, grouped by kind (email and
calendar, chat and meetings, files, notes and tasks, research, legal work,
checking people and companies, publishing, invoices and time). **Show
services for** narrows the list for office work, academics and researchers,
lawyers, investigators, reporters or freelancers. **Connect** opens the browser
once to sign in to Pipedream, then opens that service's page so you can link
the account. Pipedream holds those account sign-ins and passes data through,
so check your organization's rules before linking client, case or source
accounts. Every service was checked to have a published Pipedream MCP page on
2026-12-03 (`src/services/connectorCatalog.ts` lists the ones that had none).

### Email with an app password (no third party)

Settings → Connectors → **Email with an app password** reads any mailbox that
offers IMAP with an app password: Gmail, iCloud, Yahoo, Fastmail, AOL, Zoho,
GMX, Proton Mail through Proton Mail Bridge, or a school or firm mail server.
Mail goes straight from the mail server to this computer. **Test and add**
signs in before anything is saved. The agent gets `marginalia_mail_accounts`,
`marginalia_mail_search` (date range, folder, sender, words; pages with
`total`, `next_offset`, `complete`) and `marginalia_mail_read` (full message,
thread ids, attachment names). It is read-only by construction: folders open
with EXAMINE and bodies with BODY.PEEK, so nothing is marked read, and no
command that sends, moves, flags or deletes exists (`src/agent/mailImap.ts`).
App passwords stay in Marginalia's settings and `mail-accounts.json` in the
plugin folder, which agents cannot read. Microsoft 365 and Outlook.com do not
offer app passwords for IMAP; use **Microsoft → Connect** above.

### One sign-in for every chat engine

Marginalia signs in to online connectors itself and sends the token as an
Authorization header, so OpenCode, Claude Code and Codex all use the same
sign-in (`src/services/connectorSignIn.ts`). It finds the service's sign-in
server from its published metadata, uses your registered app when you gave one
(Google requires one) or registers Marginalia with the service, and renews the
token before each conversation. A sign-in made inside one engine's own store
reaches only that engine. A renewal the service refuses marks the connector
"sign-in expired" instead of sending a dead token.

### Gmail

Settings → Connectors → **Google → Connect** signs in to Gmail, Google Calendar,
and Google Drive together. If this build has no Google app, choose **Set up
Google** and follow [the account guide](ACCOUNT_CONNECTION_SETUP.md). The
Gmail-only connector below the main account buttons is an advanced option.

The preset uses Google's `/mcp/v1self` endpoint, which omits tools that always
require interactive approval. Its OAuth scope is `gmail.readonly`; it can
search and read mail but cannot send or change it.

Google setup: <https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server>

### Other email and calendar services

Settings → Connectors → add one:

- **On this computer:** the command that starts an MCP server.
- **Online:** the server's MCP address, plus an optional sign-in header.

The connector's name becomes a prefix: a connector named `mail` exposes
tools as `mail_<tool>`. The agent discovers the tools and their inputs
itself; no list in Marginalia has to change. Any MCP server for Microsoft
365 / Outlook or Google Workspace that offers the capabilities below will
work.

### What an email connector needs to offer

Required:

- **Search** messages by date range (and folder), with paging, so a full
  period can be read rather than only the first page.
- **Read** a full message by id: sender, recipients, date, subject, body.
- A **conversation or thread id**, so replies are grouped correctly.
- A **web link** (or stable id) per message, so pages can link to the
  email behind each item.

Optional:

- **Out-of-office settings**, so `/catch-up` can start from the date the
  person left. Without it, Marginalia asks for the date.

Read-only is enough. Marginalia never sends, archives, labels or marks
email read.

### What a calendar connector needs to offer

Required:

- **List events** in a date range, with recurring meetings expanded (or
  the recurrence rule, which the agent then reports as not expanded).
- For each event: title, start, end, all-day flag, organizer, attendees,
  status (so cancelled meetings aren't counted), location.

Optional: free/busy, and the person's own response to each invite.

Without a calendar connector, export the calendar to an `.ics` file
(Outlook: File → Save Calendar; Google Calendar: Settings → Import &
export) and tell Marginalia where it is.

## Who the person is, and opening originals

The daily pages (Good morning, Due outs, End of day) never read mail themselves; they use what the connector returns. Two things to pass through: the signed-in address of the connected mail account as `person.emails` (never guessed from content), and for each item a `source.href` that opens the original: the saved `.msg`/`.eml` or document path, or a web link. Routing facts (To, Cc, List-Id, Precedence, Auto-Submitted, conversation id) go in `routing`; the page turns them into lanes.

## What each page uses

| Page | Email | Calendar | Files | Manager notes |
| --- | --- | --- | --- | --- |
| Email catch-up | Yes | Absence dates, if available | Saved emails | No |
| Morning roll-up | Since yesterday | Today | Trackers, reports from the level below | Yes |
| One-on-one prep | Recent threads with the person | The next one-on-one | No | Yes |
| Production tracker | Requests waiting on the manager | Deadlines | Tracker files | Follow-ups |
| Person record, team overview, team goals | No | No | No | Yes |
| Report upward, managers overview, organization brief | Optional | Optional | Reports from the level below | Yes |

## Checks after connecting

Run each in a new conversation and look at the page's "Based on" line:

1. "What's on my calendar today?" → lists today's meetings; the line says
   which calendar and day were read.
2. `/catch-up` for the last three days from the connected mailbox → the
   Coverage section shows what was searched and read, and nothing claims
   complete coverage unless every page of results was read.
3. "Prepare my one-on-one with <name>" → names the next one-on-one from the
   calendar and recent threads with that person.
4. "Build my morning roll-up" → the "Based on" line lists email since
   yesterday and today's calendar.
5. Turn the connector off → each of the above says the source was
   unavailable rather than inventing it.

## Privacy and limits

- Email and calendar content goes to the AI service configured in
  Settings, the same place chat messages go.
- Connector sign-in headers, tokens and passwords are sealed in the vault's
  plugin settings with the operating system's credential store (macOS
  Keychain, Windows DPAPI, Linux Secret Service), like provider keys. See
  `docs/CREDENTIAL_STORAGE.md`.
- Mailbox archives (`.pst`, `.ost`) are not read; export messages instead.
- Results describe the period read. A report ending in the past can't
  establish that something is still outstanding today.

## If something does need code

- What the agent is told: `EMAIL_CATCH_UP_GUIDANCE` and `teamGuidance`.
- File readers: `src/services/emailFiles.ts`, `src/services/calendarFiles.ts`.
- Suite capability names, for other hosts: `email-search` and
  `calendar-read` in each plugin's `references/capability-contract.md`.
