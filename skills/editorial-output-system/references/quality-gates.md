# QA gates — all output types

1. **Intent gate:** coverage matrix lists every explicit hard requirement with a concrete implementation and verification.
2. **Evidence gate:** charts, claims, numbers, images and dates traced to source; illustrative material labeled.
3. **Visual gate:** export/render actual artifact and inspect representative output, not merely source code. Test overflow, collisions, typographic hierarchy, legibility, color contrast, charts, source visibility, alignment, awkward empty space and coherence.
4. **Accessibility gate:** semantic titles, alt text, readable minimum typography, WCAG AA contrast for digital normal text where feasible, keyboard use and reduced motion for interactive formats; meaningful reading order for documents.
5. **Interaction/motion gate:** only if supported/requested. Test actual typing progression, true state progression in time-lapse, hit areas, seek/replay determinism, plot tooltip/link behavior and reduced-motion outcome.
6. **Consistency gate:** compare the same design intent across media; preserve substantive content when switching presets.
7. **Delivery gate:** ensure exported file opens, fonts/assets resolve, citations work where applicable, metadata includes profile and QA status; provide editable original plus export if requested.

### Example required test fixtures
- A dense chart with long labels, positive and negative values, footnotes and source.
- A screenshot with callout near each corner while camera zooms; test alignment in 16:9, 4:3 and narrow preview.
- Long title, 3-line caption and multilingual characters.
- A chronological 8-frame time-lapse with visible distinct states.
- A 12-slide deck with dense table and full-bleed photo.
- A multipage document with table breaks, orphaned headings, images and hyperlinks.
- Responsive HTML tested at widths 390, 768, 1366 and 3440 px, with keyboard and reduced motion.

Acceptance **must use actual rendered output**. Preserve failing examples as regression fixtures. Do not claim completed runtime integration when only a specification was authored.
