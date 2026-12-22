import swdPatterns from './swdPatterns.json';
import { NO_GENERIC_AI_LOOK } from '../../services/visualStyles';

/**
 * Marginalia's default look for reports, taken from the report scaffold
 * (docs/report-design/report-scaffold.html). Applies whenever the person has
 * not named a style or gallery. When they mention the Storytelling with
 * Data (SWD) gallery, the pattern comes from SWD_PATTERNS instead.
 */
export const REPORT_HOUSE_RULES = [
  'Headline states the finding, not the topic. A one-line lead under it gives the bottom line or the next action.',
  'basis says what was read, what was unavailable and what comes from general knowledge.',
  'Key figures (glance): three to five numbers, the most important first; tone alert only for what needs the reader.',
  'Findings: one section each, most important first; long detail folds away with a summary line that still informs when closed.',
  'Figures: grey for context, the accent (red) only for the focal item via focus; title states the finding, subtitle gives measure, unit and period; name the source.',
  'Tables: numbers right-aligned in tabular figures; at most one highlighted row (focusRow); a totals row (foot) only when the total means something; in-cell bars (barColumn) when the reader compares sizes.',
  'Matrices: options or items down the side, the same criteria across the top, symbols or short words in cells with a legend; one focus row or cell.',
  'Limits: a note labelled "Limits" near the end with caveats that change how far the result can be trusted.',
  'Light and dark themes, print and offline use are handled by the renderer: never add HTML or colours of your own.',
  'Style: pass spec.style (economist, reuters, nyt or clean) when the person chose one; use layout "dashboard" for monitoring or status views (key-number cards with change and base numbers, a trend figure, a dumbbell for change from the previous period, detail folded), with orientation landscape (wide screen) or portrait (page or phone).',
  NO_GENERIC_AI_LOOK,
];

export interface SwdPattern {
  id: string;
  title: string;
  useWhen: string;
  swdRule: string;
  draw: 'figure' | 'calendar' | 'table' | 'matrix' | 'mermaid' | 'python' | 'none';
  chartType?: string;
  /** For draw 'calendar': the view (day, workweek, week, fortnight, month, quarter, year). */
  view?: string;
  note?: string;
}

export const SWD_PATTERNS: SwdPattern[] = swdPatterns.patterns as SwdPattern[];
