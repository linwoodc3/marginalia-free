# Usage analytics

Marginalia counts how people use AI while they work. Each person keeps
their own counts on their own computer; nothing is sent anywhere unless
they choose to share it. To study use across an
organization, people export a file and one person combines the files. The
combined data shows patterns across people, not what any one person did.

## Who it is for and what they can answer

| Reader | Questions | Where to look |
| --- | --- | --- |
| **Leaders deciding where to invest in AI** | How many people use it, how often, and is that growing? What kinds of work do they bring to it? How often does a turn end in an answer? Which providers and models do they use, and which fail? | `weeks[].activeContributors`, `highlights.sessionsPerContributor`, `highlights.byAiUseType`, `highlights.turnAnsweredRate`, `highlights.byModelFamily`, `highlights.errorsByCategory` |
| **People who build and improve Marginalia** | Where do turns fail or stall, and why? Which built-in tools fail? Which versions and platforms are in use? Which features (exports, previews) get used? | `turn_completed` × `turn_outcome`/`turn_duration`, `highlights.byToolCategory`, `runtime_error` × `error_category`, `app` rows, `artifact_created`, `preview_opened` |
| **People who make connectors (MCP servers), plugins and skills** | How many people have my connector available? How often is it called, and how often does each tool succeed? Which skills get used? | `connector_available` × `connector`, `highlights.byConnector`, `highlights.byConnectorTool`, `highlights.bySkill`, `plugin_active` × `plugin_name` |

## What is recorded

Counting is on by default and stays on this computer: the counts are
kept in Obsidian's per-device storage, not in the vault's `data.json`, so
Obsidian Sync, iCloud or a shared vault never copy them. Anyone can turn
it off in **Settings → Usage counts → Count how I use Marginalia**. The
version that made counting opt-out switched it on once for every install;
after that, the user's own choice stands. Sending or sharing counts is
always the user's action (below).

Each event adds 1 to a daily count, plus 1 for each of its labels. A
label is either from a fixed list or a configured name. Fixed lists live
in `src/services/analyticsTaxonomy.ts` and `src/services/analytics.ts`.

| Event | When | Labels |
| --- | --- | --- |
| `session_started` | A new conversation starts | runtime, access level, provider type, public model name, model family and tier, kind of work, proficiency, number of skills, connectors and plugins (in ranges), app version, operating system |
| `user_message_sent` | A message is sent | length range, how far into the conversation, attachment types, plan mode |
| `assistant_message_received` | A reply arrives | length range, plan mode |
| `turn_completed` | A turn ends | outcome (`answered`, `tools_only`, `empty`, `stopped_by_user`, `error`, `error_retrying`), duration range, tool calls, tool failures and files changed (in ranges), kind of work, model family, provider type |
| `tool_used` | A tool call finishes | source (`builtin`, `marginalia`, `connector`, `runtime_plugin`), kind of work, outcome (`ok`/`failed`), connector, `connector.tool`, skill name, model family |
| `runtime_error` | The agent reports an error | cause (`auth`, `rate_limit`, `timeout`, `network`, `context_length`, `model_not_found`, `provider_server`, `permission`, `runtime_process`, `other`), runtime, provider type |
| `connector_available` | Once per connector per new conversation | connector, `local`/`remote`, where it was set up (`opencode_config`, `plugin`, `marginalia_settings`) |
| `plugin_active` | Once per installed plugin per new conversation | plugin name |
| `provider_added` | A provider is added in Settings | provider type, `preset`/`custom` |
| `artifact_created`, `preview_opened`, `path_interacted`, `marketplace_loaded` | Exports, previews, file links, marketplace loads | kind, file type from a known list |

Two-way breakdowns, such as connector × outcome or kind of work × outcome,
are listed in `ANALYTICS_PAIRS`. Only declared pairs are kept, never whole
event records, so a mix of many labels can't single out one turn.

## What is never recorded

- Prompts, replies or reasoning
- Tool inputs or outputs, or error text
- File names, paths, note names or web addresses
- Names, accounts or device ids

Values that could carry a private name are reduced to a general label:

- Fine-tuned models become `fine_tuned`, and unrecognized gateway models become `other_model`.
- Unusual file types become `other`.

Connector, plugin, skill and runtime-plugin tool names are recorded as
configured. Name connectors with that in mind; the combine step below
keeps rare names out of shared results.

## Learn from how I work

A separate, per-person feature (`src/services/workHabits.ts`), also on by
default and also kept on this device. It counts habits from fixed lists
only: which kinds of preview are shown, opened, kept, saved as Word or
revised (and how), the task label of each reply, and which of the
suite's own skills are used. It uses them to offer small changes, at most
one a week, each with its reason ("You usually turn evidence ledgers into
Word files"). Nothing changes without "Yes", and "Stop suggesting this"
is permanent. Recent weeks count more (half-life about 4 weeks), and a
shift between the last 3 weeks and the weeks before can bring back a
declined offer or offer to undo an accepted one.

- Settings → **How I work** shows every preference in plain words with
  "Not right" and "Forget this", takes preferences written in the user's
  own words, shows the numbers on request, and can reset or turn learning
  off (which clears it).
- Accepted preferences and the user's own notes go into each session's
  instructions. When the user asks how Marginalia could help them more,
  the model can call `marginalia_work_habits`, which reads a summary of
  computed shares (written to the OS temp folder, never the vault).
- None of this is ever in the shareable export. It holds no text the
  user wrote, no file names and no dates of sessions, and nothing that
  rates or labels the person.

## Sharing and combining

1. **Each person** clicks **Export to share** in Settings. This saves
   `Marginalia Exports/marginalia-usage-<date>-<id>.json`, which contains:
   - weekly totals by ISO week, with no days or times
   - the app version and operating system
   - a random `exportId`

   People can open the file to see exactly what it holds before sending
   it. **Reset counts** clears the counts and makes a new id.
2. **One person** collects the files into a folder and combines them,
   either:
   - in Obsidian: **Settings → Usage analytics → Combine team exports**
   - from a checkout: `node scripts/combine-usage.mjs <folder> [--min 5] [--out combined-usage]`

### How combining protects people

- **Threshold.** A count is kept only if at least `--min` separate people
  have it (default 5). Everything else is dropped, and `suppressedRows`
  says how many. With fewer than five people, every value is dropped.
- **One person, one vote.** Files with the same `exportId` count once,
  using the newest. Ids, file names and per-person numbers never appear
  in the output.
- **Headcounts.** The number of active people per week is shown even
  below the threshold, because it names no one.
- **The collector still sees individual files.** Whoever gathers the
  exports sees each file before combining, and may know who sent it. For
  stronger separation:
  - collect files in a shared drop folder without names attached
  - delete the individual files after combining
  - publish only the combined output

### Output

- `combined-usage-<date>.csv` has one row per count:
  `scope, week, kind, event, dimension, value, count, contributors`.
  It loads directly into a spreadsheet or BI tool. `kind` is `event`,
  `dimension`, `pair` (value `a|b`) or `app`.
- `combined-usage-<date>.json` has the same rows plus `highlights`:
  - typical conversations per person
  - share of turns answered
  - tool success rate
  - success rate by connector, tool, kind of work, skill and model family
  - errors by cause

### Reading the numbers with care

- A turn ending in `answered` means the agent replied. It doesn't mean the
  answer was right or useful. Pair it with `files_changed`, exports and
  repeat use before drawing conclusions about value.
- Kind of work comes from the conversation's knowledge move, which is
  usually `auto` now. Expect `unspecified` to dominate until people pick
  moves.
- Counts reflect only people who turned counting on and chose to share.
  They aren't a census.

## Connectors and plugins

Marginalia passes every connector to the agent:

- connectors set up for OpenCode (`~/.config/opencode/opencode.json`)
- `.mcp.json` files inside installed Claude Code, Codex or local plugins
- connectors added in **Settings → Connectors**, either online (a web
  address, with an optional sign-in header) or on this computer (a
  command)

Any connector can be turned off there without editing its source. Plugin
bundles are turned on and off under **Installed agent plugins**.

For makers:

- **Stable names.** The agent sees tools as `<server>_<tool>`, and
  analytics groups calls by server and tool name. Keep both stable across
  releases so usage stays comparable.
- **New tools need no changes.** No list in Marginalia has to change for a
  new connector, plugin or skill to be counted.
- **Remote servers.** Claude Code style `http`/`sse` entries and OpenCode
  `remote` entries are both accepted.
