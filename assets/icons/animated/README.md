# Marginalia animated task icons

116 animated versions of Marginalia's task icons. Each one draws the same lines as its still icon in `../task-icons.json`, split into parts so that a part can move: the bars of a chart rise and fall, a book's page turns, a lens sweeps, a pencil writes. The motions are small and loop every 1 to 4 seconds.

## What is here

| File | Use |
|---|---|
| `task-icon-motion.css` | The motion styles. Parts move only inside an element with the class `tm-live`. |
| `manifest.json` | Every icon: label, group, a plain description of its motion, and its SVG. |
| `svg/<name>.svg` | One standalone file per icon. It carries its own styles and always moves. |
| `index.html` | A catalogue of all 116 icons, with a switch to show them still or moving. |

## How to use it

1. Inline the SVG from `manifest.json` so it takes the text colour (`currentColor`).
2. Load `task-icon-motion.css`.
3. Add `tm-live` to the icon or a parent while the work it stands for is running. Remove it when the work ends: the icon settles back to its still drawing.

With no `tm-live`, an icon looks exactly like its still version. Parts that exist only for motion, such as the turning page, are hidden. If the computer's Reduce Motion setting is on, nothing moves.

Decorative icons need `aria-hidden="true"`. An icon-only button needs an accessible label for its action.

## In Marginalia

Marginalia bundles `../task-icons-animated.json` and the same motion styles, between generated markers in `styles.css`. There, an icon moves while its step is running in the chat: in the status line and in a running step row. Finished steps and saved history stay still.

## Rebuild

From the Marginalia folder, run `node scripts/build-animated-task-icons.mjs`. That rewrites this folder, `../task-icons-animated.json` and the block in `styles.css`. Add `--check` to test that they are up to date without writing anything. The shapes and motions are defined in that script. A new still icon in `task-icons.json` must get an animated version there, or the build stops.
