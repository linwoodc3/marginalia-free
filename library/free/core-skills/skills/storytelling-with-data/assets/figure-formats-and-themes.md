# Figure formats and themes

Start with the audience, finding, and desired action. Use the `nobs-writing` skill's ROAM format cards for the words around a figure when that skill is available. Choose the visual only after the claim and comparison are clear.

## Choose a format

| Need | Format | Guard |
| --- | --- | --- |
| One important value | Direct statement with unit, date, and comparison | Do not imply a trend from one value. |
| Exact lookup across few items | Table with direct labels and aligned numbers | Mark missing values; do not encode meaning by color alone. |
| Compare amounts | Bars or dots with units and a meaningful baseline | A truncated bar exaggerates differences; use dots when zero is inappropriate. |
| Change over time | Line or small multiples with interval and scope | Label smoothing, missing periods, and definition changes. |
| Part to whole | Stacked bars or a simple table | Show the denominator and ensure parts use one whole. |
| Uncertainty or competing estimates | Interval plot or table with ranges | Name what the interval represents; do not imply all ranges mean confidence intervals. |

## Figure card

1. **Title:** a supported takeaway in plain language. If no finding is earned, name the question.
2. **Graphic:** one comparison and a direct label for the focal item. Let other items recede without hiding them.
3. **Reading note:** units, population, period, measure, and any transformation or missing data that affects the point.
4. **Source note:** dataset or document, exact version/date, and whether values were reconstructed from an image.
5. **Alternative text or adjacent table:** describe the finding and the key values so the point survives without the graphic.

## Theme selection

The companion [CSS tokens](themes.css) offer `kw-theme-paper`, `kw-theme-formal`, and `kw-theme-contrast` for standalone HTML drafts. They are starting palettes, not a claim of full accessibility or house-style compliance. Use the required institutional theme when one is supplied; retain its mandatory type, logo, disclosure, and metadata rules. Change a token only after checking the text and meaningful graphic contrast in the actual rendered context.

- **Paper:** quiet reading and a single focal mark.
- **Formal:** restrained report styling when a neutral professional tone helps.
- **Contrast:** stronger separation for a dense review or low-vision need.

## Release check

- The reader can state the point from the title and labels without relying on color.
- Text contrast meets the applicable threshold; meaningful marks and controls remain distinguishable. Check actual foreground and background pairs, including hover and print.
- Direct labels, units, source, and uncertainty survive export to SVG, PNG, or PDF.
- The figure is legible in grayscale, at narrow width, and at increased text size.
- A house style or requested theme is checked against its actual specification, not inferred from this palette.

The chart logic draws on Cole Nussbaumer Knaflic, *Storytelling with Data* (owner's local copy) and the skill's chart-selection reference. Accessibility checks follow W3C's [WCAG 2.2 text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), and [use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) guidance. These accessibility sources fall within the owner's stated exception. The format table and palettes are original suite aids, not evidence that a chart is effective for every reader.
