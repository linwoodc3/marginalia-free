/**
 * Wires every calendar under `root` (document by default): view switcher,
 * Previous/Next/Today per view, day panels, "Day view" jumps, kind and lane
 * filters, collapse. Idempotent. It uses no outside references, so its source
 * text (calendarWire.toString()) can be inlined into offline pages, and
 * Obsidian calls the same function directly; nothing is evaluated from a string.
 */
export function calendarWire(root?: ParentNode): void {
  (root || document).querySelectorAll<HTMLElement>('.mv-calendar').forEach(function (c) {
    if (c.getAttribute('data-wired')) return;
    c.setAttribute('data-wired', '1');
    const anchor = c.getAttribute('data-anchor') || '';
    let view = c.getAttribute('data-view') || 'month';
    const at: Record<string, number> = {};
    const pos = c.querySelector<HTMLElement>('.mv-cal-pos');
    const prev = c.querySelector<HTMLButtonElement>('[data-cal="-1"]');
    const next = c.querySelector<HTMLButtonElement>('[data-cal="1"]');
    function pane(v: string): HTMLElement | null { return c.querySelector<HTMLElement>('.mv-cal-view[data-view="' + v + '"]'); }
    function pages(v: string): HTMLElement[] {
      const p = pane(v);
      return p ? Array.prototype.slice.call(p.querySelectorAll<HTMLElement>(':scope>.mv-cal-page,:scope>.mv-cal-month')) as HTMLElement[] : [];
    }
    function from(p: HTMLElement): string { return p.getAttribute('data-from') || ''; }
    function to(p: HTMLElement): string { return p.getAttribute('data-to') || ''; }
    function find(v: string, date: string): number {
      const ps = pages(v);
      let k = ps.findIndex(function (p) { return from(p) <= date && date <= to(p); });
      if (k < 0) k = ps.findIndex(function (p) { return from(p) > date; });
      return k < 0 ? ps.length - 1 : k;
    }
    function closePanels(): void {
      c.querySelectorAll<HTMLElement>('.mv-cal-panel').forEach(function (p) { p.hidden = true; });
      c.querySelectorAll('.selected').forEach(function (t) { t.classList.remove('selected'); });
      c.querySelectorAll('button.mv-cal-day').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    }
    function show(n: number): void {
      const ps = pages(view);
      if (!ps.length) return;
      const i = Math.max(0, Math.min(ps.length - 1, n));
      ps.forEach(function (p, k) { p.hidden = k !== i; });
      at[view] = i;
      closePanels();
      if (prev) prev.disabled = i === 0;
      if (next) next.disabled = i === ps.length - 1;
      if (pos) pos.textContent = ps.length > 1 ? String(i + 1) + ' of ' + String(ps.length) : '';
    }
    function current(v: string): number {
      if (at[v] !== undefined) return at[v];
      const k = pages(v).findIndex(function (p) { return !p.hidden; });
      return k < 0 ? 0 : k;
    }
    function setView(v: string | null, date?: string | null): void {
      if (!v || !pane(v)) return;
      const was = pages(view)[current(view)];
      view = v;
      c.setAttribute('data-view', v);
      c.querySelectorAll<HTMLElement>('.mv-cal-view').forEach(function (p) { p.hidden = p.getAttribute('data-view') !== v; });
      c.querySelectorAll('[data-cal-view]').forEach(function (b) {
        const on = b.getAttribute('data-cal-view') === v;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      const d = date || (was && from(was) <= anchor && anchor <= to(was) ? anchor : was ? from(was) : '');
      show(d ? find(v, d) : current(v));
    }
    function target(ev: Event): Element | null { return ev.target instanceof Element ? ev.target : null; }
    setView(view, anchor);
    c.querySelectorAll('[data-cal-view]').forEach(function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); setView(b.getAttribute('data-cal-view')); });
    });
    c.querySelectorAll('[data-cal]').forEach(function (b) {
      b.addEventListener('click', function () { show(current(view) + Number(b.getAttribute('data-cal'))); });
    });
    c.querySelectorAll('[data-cal-today]').forEach(function (b) {
      b.addEventListener('click', function () { show(find(view, b.getAttribute('data-cal-date') || (b.getAttribute('data-cal-today') || '') + '-01')); });
    });
    c.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closePanels();
      const t = target(ev);
      if (t && t.closest('input,textarea')) return;
      if (ev.key === 'PageUp') { show(current(view) - 1); ev.preventDefault(); }
      if (ev.key === 'PageDown') { show(current(view) + 1); ev.preventDefault(); }
    });
    c.addEventListener('click', function (ev) {
      const t = target(ev);
      if (!t) return;
      const g = t.closest('[data-cal-goto]');
      if (g) { ev.stopPropagation(); setView(g.getAttribute('data-cal-goto'), g.getAttribute('data-date')); return; }
      if (t.closest('a,.mv-cal-ev')) return;
      const td = t.closest('[data-day]');
      if (!td || !c.contains(td)) return;
      const d = td.getAttribute('data-day') || '';
      const p = c.querySelector<HTMLElement>('#mv-cal-panel-' + d);
      const btn = td.querySelector('button.mv-cal-day');
      if (!p) return;
      const open = !p.hidden;
      closePanels();
      if (!open) { p.hidden = false; td.classList.add('selected'); if (btn) btn.setAttribute('aria-expanded', 'true'); }
    });
    c.querySelectorAll('[data-cal-kind]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
        const k = b.getAttribute('data-cal-kind') || '';
        c.querySelectorAll('[data-kind="' + k + '"]').forEach(function (li) { li.classList.toggle('mv-cal-off', !on); });
      });
    });
    c.querySelectorAll('[data-cal-lane]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
        c.querySelectorAll('[data-lane="' + (b.getAttribute('data-cal-lane') || '') + '"]').forEach(function (li) { li.classList.toggle('mv-cal-off-lane', !on); });
      });
    });
    const tg = c.querySelector<HTMLElement>('[data-cal-toggle]');
    if (tg) {
      const full = c.querySelector<HTMLElement>('.mv-cal-full');
      const peek = c.querySelector<HTMLElement>('.mv-cal-peek');
      tg.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const open = tg.getAttribute('aria-expanded') !== 'true';
        tg.setAttribute('aria-expanded', open ? 'true' : 'false');
        tg.textContent = open ? 'Collapse' : 'Expand';
        if (full) full.hidden = !open;
        if (peek) peek.hidden = open;
        c.setAttribute('data-collapsed', open ? 'false' : 'true');
      });
    }
  });
}
