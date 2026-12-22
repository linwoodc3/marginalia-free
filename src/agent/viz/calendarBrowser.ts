/**
 * Browser entry for the shared calendar (calendar.ts), bundled by
 * scripts/build-calendar.mjs as the global `KWCalendar` for the visual gallery
 * and the knowledge-work suite's fallback pages:
 *
 *   KWCalendar.mount(element, {kind: 'calendar', today, items, view, views});
 */
import { CALENDAR_CSS, CALENDAR_VIEWS, CALENDAR_VIEW_NAMES, calendarAttention, calendarText, calendarView, clockMinutes, renderCalendar, type CalendarBlock } from './calendar';
import { calendarWire } from './calendarWire';

export { CALENDAR_CSS, CALENDAR_VIEWS, CALENDAR_VIEW_NAMES, calendarAttention, calendarText, calendarView, clockMinutes, renderCalendar };

/** Adds the calendar styles once per document. */
export function injectStyles(doc: Document = document): void {
  if (doc.getElementById('kw-calendar-css')) return;
  const style = doc.createElement('style');
  style.id = 'kw-calendar-css';
  style.textContent = CALENDAR_CSS;
  doc.head.appendChild(style);
}

/** Draws one calendar into `el` and wires its controls. */
export function mount(el: HTMLElement, block: Omit<CalendarBlock, 'kind'> & { kind?: 'calendar' }): void {
  injectStyles(el.ownerDocument);
  el.replaceChildren(parseMarkup(el.ownerDocument, renderCalendar({ ...block, kind: 'calendar' })));
  wire(el);
}

/** Wires every calendar under `root` that isn't wired yet. */
export function wire(root: ParentNode = document): void {
  calendarWire(root);
}

/** Parses Marginalia's own escaped markup without running it. */
function parseMarkup(doc: Document, html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const fragment = doc.createDocumentFragment();
  fragment.append(...Array.from(parsed.body.childNodes).map((node) => doc.importNode(node, true)));
  return fragment;
}
