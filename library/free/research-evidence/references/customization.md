# Customization: one profile, four layers, plain switches

Everything the suite does differently for a person comes from one profile.
People can change it by talking ("make pages open automatically", "stop
adding the AI line to my emails") through `knowledge-work:kw-setup`, or by
editing the file. The session banner names the active settings, so nobody
is surprised.

## Where it lives (later layers win)

| Layer | File | Who sets it | Notes |
| --- | --- | --- | --- |
| Suite defaults | built into `scripts/kw_profile.mjs` | the suite | Safe, quiet defaults |
| Organization | `~/.knowledge-work/org.json` (or the path in `KW_ORG_PROFILE`) | an admin or team lead | Can **lock** keys |
| Person | `~/.knowledge-work/profile.json` | the person | Written by `kw-setup` |
| Project | `./.knowledge-work/profile.json` in the working folder | the person | For example, a client project with stricter disclosure |
| Conversation | what the person says now | the person | Lasts for the conversation unless they say "always" |

Nothing is ever stored in the installed plugin folder. `KW_HOME` moves
`~/.knowledge-work` elsewhere (for example, onto a synced drive).

## The switches

| Key | Values (default first) | What it changes |
| --- | --- | --- |
| `name` | text | Used in disclosure text (`{name}`) and page footers |
| `level` | `individual_contributor`, `manager`, `manager_of_managers`, `senior_manager_of_managers`, `executive` | Altitude of roll-ups and briefs, which skills come first |
| `functions` | list: `support`, `operations`, `analysis`, `research`, `writing`, `project_management`, `executive_assistant`, `chief_of_staff`, `engineering`, `sales`, `hr`, `finance`, `legal`, `other` | Brings function-specific skills forward (for example, support → request-triage) |
| `work_focus` | text | One line on what fills the person's week |
| `superior` | text | Who roll-ups and report-up are written for ("Director of Operations") |
| `autonomy.preset` | `standard`, `cautious`, `trusted` | See `autonomy-policy.md` |
| `autonomy.overrides` | `{action_class: tier}` | Per-class changes. *Human decides* classes can't be lowered. |
| `disclosure.recipients` | `footer`, `none` | Recipient disclosure line on text meant for others |
| `disclosure.text` | "Drafted with AI assistance." | Custom wording; `{name}` allowed |
| `disclosure.with_sources` | `false`, `true` | Adds a short sources line to briefs and reports |
| `breadcrumbs` | `brief`, `detailed`, `off` | The "Basis:" line after substantive results |
| `artifacts.mode` | `auto`, `offer`, `off` | `auto`: make and open a page when a result qualifies (`artifact-design.md` §2). `offer`: suggest it in one line. `off`: chat only. |
| `artifacts.open` | `true`, `false` | Open the page in the browser when it's made |
| `artifacts.dir` | `~/.knowledge-work/pages` | Where pages are saved |
| `artifacts.accent` | `#E3120B` | The one accent colour (darkened or lightened per theme for contrast) |
| `artifacts.theme` | `auto`, `light`, `dark` | Page theme; readers can still toggle |
| `artifacts.org_name` | text | Shown small in the page footer |
| `artifacts.fonts` | `"Anthropic Sans","Bookerly","Roboto Slab","Noto Sans","Noto Serif"`, then system fallbacks | CSS font stack for pages. Pages are offline, so a face is used only if it's installed on the reader's machine. |
| `writing.length` | `standard`, `short`, `thorough` | Default length of drafts and briefs |
| `writing.notes` | list of text | House rules ("we say 'customers', never 'users'") |
| `banner` | `true`, `false` | One-line session banner |
| `library` | `{qdrant_url, collection, model, query_prefix, python, local_paths, file_map, redistributable}` | The person's local reference library (`scripts/library_search.py`). `local_paths` lets results carry checkable printed pages; `file_map` maps an index key to a local filename when names differ. Page-checked excerpts ship in `references/library/excerpts/`. |
| `stated_preferences` | list of text | Things the person said about how they like to work. These outrank observed habits (`work-preferences`). |
| `locked` | list of dotted keys (**org layer only**) | Keys later layers can't change, for example `["disclosure.recipients"]` |

## Commands

```
node "<plugin>/scripts/kw_profile.mjs" show        # effective profile, where each value came from, warnings
node "<plugin>/scripts/kw_profile.mjs" summary     # the one-line banner text
node "<plugin>/scripts/kw_profile.mjs" init --level manager --name "Pat" --functions support,operations
node "<plugin>/scripts/kw_profile.mjs" set artifacts.mode offer
node "<plugin>/scripts/kw_profile.mjs" set disclosure.text "Prepared with AI help; reviewed by {name}."
node "<plugin>/scripts/kw_profile.mjs" unset artifacts.accent
node "<plugin>/scripts/kw_profile.mjs" set --project disclosure.with_sources true
```

`<plugin>` is the knowledge-work plugin root; the session hook prints its
path. Invalid values are rejected with the allowed list. Unknown keys are
kept, with a warning, so newer settings survive older tools.

## Edge cases

- **No profile yet:** defaults apply. The hook tells the model not to
  block on setup, and to offer `kw-setup` once, after the first useful
  result.
- **Corrupt file:** it's ignored with a warning in the banner ("profile
  unreadable, using defaults; run kw-setup to fix"). It is never
  overwritten automatically.
- **Locked by org:** `set` refuses with "locked by your organization's
  profile". The conversation layer can't override it either.
- **Conflicting statements** ("always open pages", then "don't open this
  one"): the latest instruction wins for its scope.
- **Shared machine:** use `autonomy.preset: cautious` and a project
  profile.
