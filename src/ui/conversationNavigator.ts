import { t } from '../i18n/t';
/** In-chat landmarks derived from rendered messages; no model calls or saved conversation changes. */
export class ConversationNavigator {
  private nav: HTMLElement;
  private preview: HTMLElement;
  private rows: HTMLElement[] = [];
  private observer: MutationObserver;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private disposed = false;
  private onScroll = () => {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.updateActive(); });
  };
  constructor(private area: HTMLElement, private messages: HTMLElement) {
    this.nav = document.createElement('nav');
    this.nav.className = 'marginalia-conversation-nav';
    this.nav.setAttribute('aria-label', t('Jump to a message in this conversation'));
    this.preview = document.createElement('div');
    this.preview.className = 'marginalia-conversation-nav-preview';
    this.preview.hidden = true;
    this.area.append(this.nav, this.preview);
    this.nav.addEventListener('pointerleave', () => { this.hidePreview(); this.spread(null); });
    this.nav.addEventListener('focusout', e => { if (!this.nav.contains(e.relatedTarget as Node)) { this.hidePreview(); this.spread(null); } });
    this.nav.addEventListener('keydown', e => this.onKey(e));
    this.messages.addEventListener('scroll', this.onScroll, { passive: true });
    this.observer = new MutationObserver(() => {
      if (!this.timer) this.timer = setTimeout(() => { this.timer = undefined; this.refresh(); }, 100);
    });
    this.observer.observe(messages, { childList: true, subtree: true, characterData: true });
    this.refresh();
  }
  private title(row: HTMLElement): string {
    return (row.querySelector('.marginalia-chat-bubble-text')?.textContent?.trim() || t('Attached files')).replace(/\s+/g, ' ').slice(0, 180);
  }
  private refresh(): void {
    if (this.disposed) return;
    const rows = Array.from(this.messages.querySelectorAll<HTMLElement>(':scope > .marginalia-chat-row-user'));
    if (rows.length !== this.rows.length || rows.some((row, i) => row !== this.rows[i])) {
      this.rows = rows;
      this.hidePreview();
      this.nav.replaceChildren();
      rows.forEach((row, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'marginalia-conversation-nav-mark';
        // Hidden text, not aria-label: Obsidian turns aria-label into a second tooltip on top of the preview.
        const name = document.createElement('span');
        name.className = 'marginalia-conversation-nav-name';
        name.textContent = t("Message {0}: {1}", index + 1, this.title(row));
        button.append(name);
        button.addEventListener('pointerenter', () => this.showPreview(index, button));
        button.addEventListener('focus', () => this.showPreview(index, button));
        button.addEventListener('click', () => {
          this.hidePreview();
          const top = this.messages.scrollTop + row.getBoundingClientRect().top - this.messages.getBoundingClientRect().top - 16;
          this.messages.scrollTo({ top, behavior: matchMedia(t('(prefers-reduced-motion: reduce)')).matches ? 'auto' : 'smooth' });
          row.tabIndex = -1;
          row.focus({ preventScroll: true });
        });
        this.nav.append(button);
      });
    }
    this.nav.hidden = rows.length < 2;
    this.area.classList.toggle('has-conversation-nav', rows.length >= 2);
    this.updateActive();
  }
  private updateActive(): void {
    if (!this.rows.length) return;
    const edge = this.messages.getBoundingClientRect().top + 48;
    let active = 0;
    this.rows.forEach((row, i) => { if (row.getBoundingClientRect().top <= edge) active = i; });
    Array.from(this.nav.children).forEach((button, i) => {
      if (i === active) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    });
  }
  /** Bell curve while a mark is hovered or focused: it is longest and neighbours shrink with distance (styled from data-near). At rest (null) every mark is the same. */
  private spread(center: number | null): void {
    Array.from(this.nav.children).forEach((button, i) => {
      if (center === null) delete (button as HTMLElement).dataset.near;
      else (button as HTMLElement).dataset.near = String(Math.min(4, Math.abs(i - center)));
    });
  }
  private showPreview(index: number, button: HTMLElement): void {
    this.spread(index);
    this.preview.replaceChildren();
    const heading = document.createElement('strong');
    heading.textContent = this.title(this.rows[index]);
    const reply = document.createElement('p');
    let next = this.rows[index].nextElementSibling;
    while (next && !next.classList.contains('marginalia-chat-row-user')) {
      const text = next.querySelector('.marginalia-chat-text')?.textContent?.trim();
      if (text) { reply.textContent = text.replace(/\s+/g, ' ').slice(0, 280); break; }
      next = next.nextElementSibling;
    }
    this.preview.append(heading, reply);
    this.preview.hidden = false;
    const top = button.getBoundingClientRect().top - this.area.getBoundingClientRect().top;
    this.preview.style.top = `${Math.max(8, Math.min(top, this.area.clientHeight - this.preview.offsetHeight - 8))}px`;
  }
  private hidePreview(): void { this.preview.hidden = true; }
  private onKey(event: KeyboardEvent): void {
    const buttons = Array.from(this.nav.querySelectorAll('button'));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let index: number;
    if (event.key === 'Escape') { this.hidePreview(); return; }
    if (event.key === 'ArrowDown') index = Math.min(buttons.length - 1, current + 1);
    else if (event.key === 'ArrowUp') index = Math.max(0, current - 1);
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = buttons.length - 1;
    else return;
    event.preventDefault(); buttons[index]?.focus();
  }
  dispose(): void {
    this.disposed = true;
    this.observer.disconnect();
    clearTimeout(this.timer);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.messages.removeEventListener('scroll', this.onScroll);
    this.nav.remove(); this.preview.remove();
    this.area.classList.remove('has-conversation-nav');
  }
}
