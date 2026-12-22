/**
 * Wires every jar under `root` (document by default): layer and row detail,
 * goal filter. Idempotent. It uses no outside references, so its source text
 * (jobJarWire.toString()) can be inlined into offline pages, and Obsidian calls
 * the same function directly; nothing is evaluated from a string.
 */
export function jobJarWire(root?: ParentNode): void {
  (root || document).querySelectorAll<HTMLElement>('.mv-jar[data-jar]').forEach(function (j) {
    if (j.getAttribute('data-wired')) return;
    j.setAttribute('data-wired', '1');
    const out = j.querySelector<HTMLElement>('.mv-jar-readout');
    const hint = out ? out.textContent || '' : '';
    const parts = Array.prototype.slice.call(j.querySelectorAll<HTMLElement>('[data-i]')) as HTMLElement[];
    let sel: string | null = null;
    function label(i: string | null): string {
      const r = j.querySelector('.mv-jar-layer[data-i="' + String(i) + '"]');
      return r ? r.getAttribute('aria-label') || '' : '';
    }
    function say(t: string): void {
      if (!out) return;
      out.textContent = t || hint;
      out.classList.toggle('set', !!t);
    }
    function clear(): void {
      sel = null;
      parts.forEach(function (p) { p.classList.remove('faded', 'on'); });
      say('');
    }
    function setGoal(g: string | null, keep?: boolean): void {
      j.querySelectorAll('[data-jar-goal]').forEach(function (b) {
        const on = b.getAttribute('data-jar-goal') === g;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (keep) return;
      sel = null;
      parts.forEach(function (p) {
        const gs = (p.getAttribute('data-goal') || '').split(' ');
        const me = !g || gs.indexOf(g) >= 0;
        p.classList.toggle('faded', !me);
        p.classList.remove('on');
      });
      const n = g ? j.querySelector('[data-jar-goal-note="' + g + '"]') : null;
      say(n ? n.textContent || '' : '');
    }
    function pick(i: string | null): void {
      if (sel === i) { clear(); return; }
      sel = i;
      parts.forEach(function (p) {
        const me = p.getAttribute('data-i') === i;
        p.classList.toggle('faded', !me);
        p.classList.toggle('on', me);
      });
      say(label(i));
      setGoal('', true);
    }
    parts.forEach(function (p) {
      p.addEventListener('click', function () { pick(p.getAttribute('data-i')); });
      p.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(p.getAttribute('data-i')); }
        if (ev.key === 'Escape') clear();
      });
    });
    j.querySelectorAll('[data-jar-goal]').forEach(function (b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); setGoal(b.getAttribute('data-jar-goal')); });
    });
  });
}
