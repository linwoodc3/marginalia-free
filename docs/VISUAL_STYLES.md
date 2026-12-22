# Visual styles

Everything Marginalia draws can take one of four looks. The person picks one
under **Style** in the Create and Movie dialogs, and Marginalia remembers it.
One definition serves every output:
[src/services/visualStyles.ts](../src/services/visualStyles.ts).

| Style | Look |
| --- | --- |
| Economist style (default) | Short red mark above the headline, dense and direct, crisp sans-serif, warm off-white page |
| Reuters style | White page, short orange tick, plain sans-serif, generous space |
| New York Times style | Serif headlines and text, black and grey, one restrained red, a hairline rule above the headline |
| Clean professional | Warm white, ink rule, one deep green accent, system font |

Each one is a visual idiom only. Output never carries a publication's name,
logo, masthead or typeface; all fonts are ones every computer has.

## Where it applies

| Output | How | Parameter |
| --- | --- | --- |
| Report, chart, dashboard (HTML) | Page colours and fonts in light and dark; charts follow through the page's colour tokens | `marginalia_make_report` `spec.style` |
| Dashboard | `spec.layout: "dashboard"`: key-number tiles (label, number, change against the equal period before, base numbers), figures two to a row, detail folded | `spec.layout` |
| Movie | Theme colours and font; any colour given beside it still wins | `marginalia_make_movie` `theme.style` |
| Slides (.pptx) | Widescreen, left-aligned headlines, the style's mark, fonts and colours; every deck gets a style (default when none is chosen) | doc-tools `pptx-write` `style` |
| Word (.docx) | Body, title and heading fonts and colours; Word's heading structure stays | `docx-write`, `docx-write-rich` `style` |
| PDF | Ink colour and the rule under the title (only Roboto ships, so the typeface stays) | `pdf-write` `style` |
| Excel (.xlsx) | Not styled: the bundled workbook writer can't style cells | none |

## Dashboards

Modelled on the two monitor pages (claimed losses, and the source-check page
with the "change from the previous period" dumbbell). In order: a headline
that states the one point; a one-line lead; three to five key numbers, each
with change against the equal period before and its base numbers; the trend;
the dumbbell; up to four more figures chosen from the chart catalogue
(`chart_patterns`, [catalogue](report-design/marginalia-chart-catalogue.html));
then method, data notes and rows, folded. The agent instructions are
`DASHBOARD_GUIDANCE` in [workProducts.ts](../src/services/workProducts.ts).

## Rules every style follows (Storytelling with Data)

- **Message:** the headline and every figure title state the finding.
  Subtitles give measure, unit and period. Every figure names its source.
- **Colour:** grey for context, the accent only on what needs the reader
  (an alert tile, the focal series). Changes are not coloured green or red by
  direction.
- **Contrast:** ink and muted text reach at least 4.5:1 and the accent at
  least 3:1 on every surface, in light and dark.
  [test/visualStyles.test.mjs](../test/visualStyles.test.mjs) checks each pair.
- **Clutter:** hairline rules and whitespace group things, not boxes. No
  per-tile borders, no double rules, no pill shapes. Labels are in sentence
  case.
- **Whitespace:** wide gutters between dashboard panels (56 px) and tiles
  (40 px).

## Never the generic AI-made look

`NO_GENERIC_AI_LOOK` goes to the agent with every page, chart, deck and
movie request: no coloured or gradient bar across the top, no
blue/indigo/purple gradients, no rounded cards with drop shadows, no emoji or
icon bullets, no pill badges, no centred hero, no Inter or Poppins. The test
renders every style and layout and fails on linear or radial gradients, card
drop shadows, pill radii, those fonts, stock indigo or blue, and emoji.
