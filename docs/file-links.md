# File links across devices

Marginalia chat uses one parser and renderer for web links, absolute Windows and
POSIX paths, UNC shares, file URLs, SMB URLs, and named locations. Report previews
use the same path parser before opening source files in chat.

File links remain clickable when a drive is offline. Rendering never probes the
filesystem. Opening a file checks availability asynchronously with a ten-second
lookup timeout. A failed lookup does not schedule a delayed opening. Native
opening errors are shown instead of being treated as success.

## Map a location on this device

Open Marginalia settings → File links. Add an original folder and the corresponding
folder on this computer, then choose **Save mappings**. For example:

| Original folder | Folder on this computer |
| --- | --- |
| `Z:\` | `/Volumes/team` |
| `\\server\team` | `/Volumes/team` |
| `location://team/` | `/Volumes/team` |

On Windows, the destination can instead be `Z:\Team` or `\\server\team`.
A link such as `location://team/Reports/Quarterly%20review.pdf` then resolves
against the saved destination. Named-location links use URI encoding.

Mappings are stored in Obsidian's device-local storage, not synced plugin settings.
Longer matching source folders take precedence. Matching uses folder boundaries;
`share` does not match `share-other`. Windows root matching is case-insensitive;
filename spelling and Unicode are preserved. Conflicting mappings are rejected.
A mapped suffix cannot escape its destination folder using `..`. Mappings are
location translations, not permission or filesystem sandbox boundaries.

## Preserve characters and context

Use a whole inline-code span or quotes for a raw path containing spaces or
punctuation. Explicit Markdown or HTML links use URI encoding. Raw paths are
never percent-decoded; URI paths are decoded once. For instance, a literal `%23`
in a filename is encoded as `%2523` in a file URL. `#` in a filename is `%23`.

Chat link labels use the filename; hover shows the original destination.
Right-click → **Copy original link** retains exactly what was supplied.
Generated links use real hrefs and support keyboard navigation. Unicode labels
are isolated for bidirectional display without changing their destination.
Code blocks remain examples, and existing vault links retain Obsidian's handling.
Relative HTML report links resolve against their report file; ordinary relative
vault links retain Obsidian's document context.

There is no reliable automatic boundary for every unquoted path in prose.
Use explicit links or inline code when a filename contains spaces, punctuation,
or a trailing period. The renderer does not guess by probing nearby filenames.

## Limits and checks

A bare drive letter has meaning only on its originating device. Configure a
mapping when that drive means a shared location. SMB URLs may use the native
protocol handler when no mapping applies. UNC paths on a different OS require a
mapping. Network authentication, mounting and OS shortcut/alias behavior remain
with the OS; Marginalia does not inspect `.lnk` or Finder alias files itself.

Local file URLs in exported documents still depend on the recipient's filesystem.
Device mappings apply inside Marginalia; exports cannot make them portable by
themselves. Use shared HTTPS destinations for independently shareable documents.

Run `node --test test/linkTarget.test.mjs test/reportLinks.test.mjs` for parser,
resolution, encoding, boundary and timeout regressions. Browser rendering checks:
`MARGINALIA_PLAYWRIGHT_MODULE=/path/to/playwright node --test test/chatPathLinks.test.mjs`.
Native opening must also be checked on each supported OS and real network share.
