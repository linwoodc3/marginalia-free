# Task activity in chat

The current task occupies one persistent line above the response. Its label
updates when task events arrive: thinking, reading a named file, searching,
running a command, planning, or writing the response. The label has a pronounced
left-to-right shimmer while work is active; icons and surrounding content
remain still. Random word cycling and animated dots have been removed.

The small outline icons use Obsidian's Lucide `setIcon` API, inherit the
theme's muted text color, and measure one em. Running labels use semibold text
and a wide, continuous 1.6-second sweep: white in dark themes, near-black in
light themes. Reduced-motion and forced-color settings show static text.

The disclosure opens task history, live tool output, reasoning summaries
when the runtime emits them, and task lists. Failures open the details.
Overlapping tools retain the current running task when another completes.
Stopping, runtime errors, and completed turns stop the shimmer.

Saved artifacts occupy separate, unfilled rows. Hover, keyboard focus, or
selection highlights a row. Hover/focus reveals file actions; touch surfaces
keep those actions available. Click or Enter/Space still dispatches the
file to the existing preview/open flow. Automatic HTML, graph, findings,
and review previews keep their existing behavior.

## Verification

```sh
npm run typecheck
npm run build
npm test
MARGINALIA_PLAYWRIGHT_MODULE=/path/to/existing/playwright node scripts/check-activity-ui.cjs
```

The browser check compiles the production `MarginaliaView`, exercises its
actual activity event handlers, and loads `styles.css`. It adapts Obsidian
and Node host APIs and records preview/open dispatches; it does not launch
Obsidian, read a vault, contact a provider, or prove full preview-panel
rendering in the live application. Screenshots and the QA bundle go to
`tmp-artifacts/activity-ui/` (override with `MARGINALIA_UI_QA_DIR`).

Covered states: running work, stable label/animation identity, outline icon
size, disclosure, live progress, concurrent tools, artifact hover and
keyboard activation, automatic HTML preview dispatch, reasoning summary,
light/dark themes, compact layout, reduced motion, failure and stop, and
completion. Reload the plugin after rebuilding to use the updated UI.
