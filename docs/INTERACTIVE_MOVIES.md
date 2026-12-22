# Interactive movies and MP4

Marginalia makes timeline-animated videos from a JSON scene spec. One set of
React scene components draws both outputs:

- **Interactive HTML movie** (default): plays in the preview panel and in any
  browser offline. Viewers can play, pause, seek, change speed, jump between
  scenes, turn captions on or off, reduce motion, read the transcript, and
  click hotspots, chart values and citations. Branches are optional.
- **MP4** (H.264): the same scenes with nothing clickable.

The agent-facing guide is `skills/video-creation/SKILL.md`. This page is for
people working on Marginalia itself.

## How a request becomes a movie

1. The agent calls `marginalia_make_movie` (analysis MCP server) with a
   project folder and a `marginalia.movie/1` spec. To revise, it sends `patches`
   that change scenes by id.
2. `src/movie/build.ts` validates the spec (`spec.ts`). It copies the assets into
   `<project>/assets/`, traces chart and table numbers back to the cited text
   files, saves the previous `movie.json` in `revisions/`, and writes the files.
   An edit-free rebuild keeps the same revision number.
3. It writes the single-file `<slug>.html`: the prebuilt player, the spec as
   JSON, and the assets as data URLs. When asked, it also writes
   `export/<slug>/` (index.html, player.js, assets/) and `export/<slug>.zip`.
4. The agent ends its reply with a ```` ```marginalia-movie {"path": ...}``` ````
   block. The chat shows an "Open interactive movie" chip and opens the movie
   on live replies (`view.ts` `presentMovies`).
5. The preview panel recognizes movie HTML (`isMovieHtml`) and shows it as the
   `movie` kind (`previewView.ts` `renderMovie`).
6. MP4 and still frames come from `video-toolkit/render.mjs`
   (`@remotion/bundler` + `@remotion/renderer`), which `make_movie` runs as a
   child process with a time limit.

| Part | File |
| --- | --- |
| Spec, validation, timeline, patches, readability checks | `src/movie/spec.ts` |
| Scene components (shared) | `src/movie/scenes.tsx` |
| Player app (controls, details panel, branches, self-check) | `src/movie/player.tsx` → `src/movie/generated/player.js.txt` |
| MP4 composition root | `src/movie/compositions.tsx` → `video-toolkit/src/compositions.generated.js` |
| Project builder | `src/movie/build.ts` |
| Page, offline export, declared actions | `src/movie/offline.ts` |
| MCP tools `make_movie`, `image_info` | `src/movie/movieTool.ts` |
| Preview panel host and message vetting | `src/services/moviePreview.ts`, `src/previewView.ts` |

## Security boundary

The agent never writes movie code; it writes data only. Marginalia's fixed
player draws that data, and React escapes all text.

Inside Marginalia the movie runs in an iframe with `sandbox="allow-scripts"`
and **no** `allow-same-origin`. That gives it an opaque origin, so it has no
access to `window.parent`, Obsidian, Node, storage or the vault. A host CSP
blocks every network request (`connect-src 'none'`, `default-src 'none'`).

The player can post exactly four requests: open a link, open a cited vault
file, copy text, and remember the position. `vetMovieMessage` acts on a request
only when all three hold:
- it comes from that frame
- it names this movie
- it matches something the spec declares (a source url or path, a link
  hotspot, or a copy text)

Anything else is refused with a notice. `scripts/check-movie-obsidian.cjs`
tries the escapes in the live app.

The panel's other HTML preview (`kind: 'html'`) still uses
`allow-same-origin allow-scripts`. Pages shown there can reach Obsidian's Node
APIs. This is known and is not changed by the movie work.

## Renderer v2 and the shared design (2026-10-18)

New movies are built with `renderer: "v2"`; earlier projects keep v1 and
render exactly as before (checked on all seven projects in the vault: same
scenes, theme and revision after a rebuild). `migrate: true` moves one on.

- **One clock.** Every `at` is scene seconds; `speed` changes only built-in
  motion. Pure geometry and timing live in `src/movie/geometry.ts`.
- **Callouts** are stage cards outside the camera (`StageCallouts` in
  `scenes.tsx`): fixed readable size, placed clear of targets, captions and
  each other (`placeCard`), a leader line to the camera-transformed target,
  fading out when the target leaves the frame. Options: `title`,
  `presentation` card|label, `placement`, `animation` fade|type, `typing`,
  `source`.
- **Typing** is frame-based and grapheme-safe (`typedCount`, `graphemes`); the
  card is sized for the finished text, so nothing reflows.
- **Time-lapse**: `timelapse.frames` (3+ distinct ordered states, `sourceAt`),
  a source clock and speed-up on screen; identical neighbours are refused.
- **Creative direction**: the brief and later feedback determine scene order,
  title treatment, emphasis, pace, and design. Scene examples and profiles are
  optional starting points. `storyChecks` retains readability warnings, such
  as a title that will overrun its space or map points too small to see.
- **Design**: `design {profile, overrides, requirements}` resolved by
  `src/services/editorialDesign.ts`, shared with doc-tools (docx, pptx, pdf),
  report pages and the Design picker (`src/ui/styleSetting.ts`). The
  requirement ledger comes back in every result.

## Checks

- `node --test test/movieV2.test.mjs test/editorialDesign.test.mjs`: geometry,
  placement, typing, time-lapse, v1 compatibility, the five profiles and
  their precedence, the ledger, forgiving input, the build.
- `node scripts/check-movie-v2.cjs [--mp4]`: builds a movie from fixture
  screenshots with targets at known pixels and measures the rendered result:
  highlight boxes against an independent geometry oracle (and the target's
  own pixels under them), cards, leaders, typing frames, time-lapse states,
  the context veil, long text never cut off, 390-3440px viewports, 16:9 /
  4:3 / portrait, all five profiles (contact sheet), v1-before / v2-after
  frames and, with `--mp4`, HTML/MP4 parity via the toolkit's own ffmpeg.

- `node --test test/movie.test.mjs`: spec, evidence rules, patches,
  message vetting, build, revisions and the offline round trip.
- `node scripts/check-movie-player.cjs <movie.html | export folder>`: real
  browser with the network off. It checks:
  - controls, scene navigation and seeking
  - deterministic redraw after seeks
  - timekeeping and speed
  - every declared click
  - widths 420 and 760
  - the player's layout self-check (clipped text, off-stage elements, broken
    images)
  - CSP and network

  Set `MARGINALIA_BROWSER_CHANNEL=chrome` to test the installed Google Chrome.
- `node scripts/check-movie-obsidian.cjs <movie.html>` (Obsidian started with
  `--remote-debugging-port=9333`): the same movie in the real preview panel,
  plus the security probes. With `--resume`, it checks reopening after a
  restart.
- `node scripts/drive-chat.cjs "<prompt>" --new`: sends a prompt through the
  real chat and agent, approving only movie tool requests.

## Building and installing

`npm run build` builds the player and the compositions before the MCP server,
which embeds the player. Both outputs are ignored by git.

The MP4 toolkit is not part of the plugin bundle (about 200 MB installed):

```sh
cp -R video-toolkit/{package.json,package-lock.json,render.mjs,src} "<vault>/.obsidian/plugins/marginalia/video-toolkit/"
npm --prefix "<vault>/.obsidian/plugins/marginalia/video-toolkit" ci
```

After a scene component change, copy `video-toolkit/src/compositions.generated.js`
again. The sync skill does not copy the toolkit.

Rendering needs a Chrome Headless Shell. `render.mjs` looks, in order, at
`MARGINALIA_RENDER_BROWSER`, at `video-toolkit/chrome-headless-shell/` (unzip
Google's Chrome for Testing download there), and at Playwright's cache.
Otherwise Remotion downloads one, which needs network access. Remotion
4.0.535 is tested with 157.0.8080.0:
`https://storage.googleapis.com/chrome-for-testing-public/157.0.8080.0/<platform>/chrome-headless-shell-<platform>.zip`
(platform: win64, mac-x64, mac-arm64, linux64). On macOS, clear the download
quarantine: `xattr -dr com.apple.quarantine video-toolkit/chrome-headless-shell`.

## Limits and known gaps

- 80 scenes, 30 minutes, 12 hotspots per scene, 25 MB per asset, 60 MB per
  single-file movie. Larger movies export as a folder or ZIP only.
- An MP4 rerenders in full after any change (about 70 s for 30 s of 1080p on
  the development Mac).
- Branches (`choices`, `next`) and clicks work only in the interactive movie;
  an MP4 plays the scenes in order.
- Links are checked for form, not fetched. A cited vault file opens only inside
  Marginalia.
- The number trace catches figures missing from the cited text file. It cannot
  catch a real number placed on the wrong row or stripped of a qualifier;
  re-reading the source table is part of the skill.
- License: Remotion is free for individuals, non-profits and companies of up to
  3 people. Larger for-profit companies need a Remotion company license.
