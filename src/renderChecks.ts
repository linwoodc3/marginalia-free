/**
 * Post-render integrity checks shared by the chat view and the preview
 * panel. Both call `MarkdownRenderer.render()` and then hand the result to
 * a user who can't see the source markdown any more — if the render
 * silently produced nothing, or a table got clipped by the prose column
 * instead of scrolling, there's no other signal that it happened. These
 * are cheap DOM-only passes run right after every render call, not a
 * separate test suite.
 */

const TABLE_SCROLL_CLASS = 'marginalia-table-scroll';

/**
 * Obsidian's rendered tables inherit the prose column's `max-width` and
 * `overflow-wrap: anywhere` (see .marginalia-rendered-markdown in
 * styles.css) meant for keeping paragraphs at a readable line length —
 * applied to a table, that clips wide tables and force-wraps short cells
 * instead of letting the table use the pane's actual width. Wrapping each
 * `<table>` in its own `overflow-x: auto` container (styles.css:
 * `.marginalia-table-scroll`) lets the table scroll independently instead
 * of the whole response, or instead of getting squeezed.
 *
 * Idempotent — safe to call again on a root that was already wrapped
 * (streaming re-renders the same container repeatedly), and on a root
 * whose tables are already wrapped from a previous pass.
 */
export function wrapRenderedTables(root: HTMLElement): void {
  const tables = root.querySelectorAll<HTMLTableElement>('table');
  for (const table of Array.from(tables)) {
    if (table.parentElement?.classList.contains(TABLE_SCROLL_CLASS)) continue;
    const wrapper = document.createElement('div');
    wrapper.className = TABLE_SCROLL_CLASS;
    table.replaceWith(wrapper);
    wrapper.append(table);
  }
}

/**
 * Catches a render that silently produced nothing — a MarkdownRenderer
 * failure, or a caller passing an unexpectedly empty string downstream of
 * a bug elsewhere — before the user sees a blank bubble with no
 * indication anything went wrong. `label` identifies the call site in the
 * console warning (e.g. "streaming assistant response", "tool output
 * (foo.md)") so a real failure is traceable back to where it happened.
 */
export function verifyRenderedContent(root: HTMLElement, sourceText: string, label: string): void {
  wrapRenderedTables(root);
  if (sourceText.trim().length > 0 && root.textContent?.trim().length === 0) {
    console.warn(`[Marginalia] render check: ${label} produced no visible output for non-empty source; showing raw text instead.`);
    while (root.firstChild) root.removeChild(root.firstChild);
    root.textContent = sourceText;
  }
}
