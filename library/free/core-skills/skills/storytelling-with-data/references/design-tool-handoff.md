# Design-tool handoff edge cases (Inkscape / Adobe Illustrator / InDesign)

Browser-rendered SVG (D3 output especially) and Illustrator/Inkscape/InDesign's SVG importers do not agree on everything. A file that looks correct in Chrome can lose text, shadows, or color fidelity the moment a designer opens it. Check these before calling an SVG/PDF export handoff-ready.

## CSS and styling

- `<style>` blocks with CSS classes (D3's usual `.attr("class", "bar")` + a stylesheet) are only partially honored by Illustrator and older Inkscape versions — some properties silently fall back to default. Set the load-bearing visual properties (`fill`, `stroke`, `stroke-width`, `font-family`, `font-size`) as presentation attributes on each element in addition to any class, so the file degrades gracefully if the stylesheet is dropped.
- `currentColor` and CSS custom properties (`var(--accent)`) resolve in a browser but not reliably on import — inline the resolved hex value instead.

## Text

- Keep `<text>` as real text, not outlined paths, so it stays editable — but expect font substitution: if the design tool doesn't have the chart's font installed, it substitutes a default and reflows spacing/kerning. Either pick a font common to both environments (system sans/serif, or one the design team already has), or say in the design brief which font was intended so the designer can set it explicitly.
- Avoid relying on `dominant-baseline`/`alignment-baseline` for vertical centering — Illustrator has historically ignored it. Compute an explicit `dy`/`y` offset instead so label position is right even without baseline support.

## foreignObject

- Never rely on `foreignObject` (e.g., HTML-based multi-line label wrapping) for anything that needs to survive export — Illustrator does not render it at all, and Inkscape's support is partial. Replace wrapped labels with `<tspan>`-based line breaks before exporting.

## Filters and effects

- SVG filters (`feDropShadow`, `feGaussianBlur`, glow effects) render inconsistently — often flattened, rasterized, or dropped entirely on import. If a shadow is needed for the handoff artifact, fake it with a duplicated, offset, muted-color shape instead of a filter primitive, or accept rasterization and flag it in the design brief.

## defs, clipPath, and IDs

- `clipPath`/`mask`/gradient references (`url(#id)`) can break if the file is partially copy-pasted rather than opened whole — Illustrator's paste doesn't always bring the referenced `<defs>` along. Hand off the whole file, not a copied fragment, and keep every `id` unique across the document (colliding IDs between repeated chart components is a common D3 export bug).

## Transforms and grouping

- Prefer one `transform="translate(x,y)"` per group rather than chained/matrix transforms — both tools handle it, but a flattened matrix is harder for a designer to reason about when they select a group. Keep the group structure named/ordered as `title`, `axis`, `grid`, `marks`, `labels`, `annotations`, `source-note` (per the SKILL.md handoff rule) so a designer can toggle or restyle one layer without hunting through the tree.

## Color space

- Chart colors are sRGB hex/rgb values. Illustrator/InDesign documents built for print commonly use CMYK; the same hex value can shift noticeably on CMYK conversion, especially saturated accent reds/blues used for focal emphasis. If the deliverable is print-bound, say so in the design brief and give the designer the accent hex explicitly so they can verify or correct the conversion rather than trusting an automatic one.

## Units and artboard size

- Set explicit `width`/`height` attributes in real units, not just `viewBox` — some importers size the artboard from `width`/`height` and fall back to an arbitrary default (often 100px) when only `viewBox` is present. Always set both together.

## Interaction state leaking into the export

- Export from the chart's default/reset state, never mid-hover or mid-filter. D3 enter/exit selections, hidden tooltip nodes, and hover targets with `opacity:0` or `display:none` can get baked into the file and show up as stray invisible objects when a designer selects-all. Strip or hide these before generating the handoff file.

## Raster references

- If the SVG contains `<image>` elements pointing at external file paths (not inlined as b64 data URIs), they break the moment the file moves to another machine. Inline small images as data URIs, or ship the image files alongside the SVG with the relative path preserved and say so explicitly in the brief.

## PDF export path

- A "print to PDF" from a headless browser (Playwright/Puppeteer) rasterizes some effects and may not embed fonts. If font fidelity or vector editability matters downstream, prefer handing off the SVG and letting the designer generate the PDF from Illustrator/Inkscape directly — their PDF export embeds fonts and preserves vectors properly.

## Handoff check

- [ ] Every load-bearing style is set as a presentation attribute, not only via CSS class/`<style>`
- [ ] No `currentColor` or CSS variables left unresolved
- [ ] No `foreignObject` in the exported file
- [ ] No filter-based shadows/blurs, or their loss is acceptable and noted
- [ ] Every `id` referenced by `url(#...)` is unique and the file is handed off whole, not as a pasted fragment
- [ ] Groups are named/ordered by role (title/axis/grid/marks/labels/annotations/source-note)
- [ ] Print destination noted if colors need CMYK verification
- [ ] `width`/`height` set explicitly alongside `viewBox`
- [ ] Exported from the reset/default interaction state, no stray `opacity:0`/`display:none` nodes
- [ ] Raster references are inlined or shipped alongside the file with paths intact
- [ ] Font used is either common to both environments or named explicitly in the design brief
