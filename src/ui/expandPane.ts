import { setIcon } from 'obsidian';

import { t } from '../i18n/t';
/**
 * Lets a Marginalia pane (chat or preview) temporarily cover the whole
 * Obsidian workspace, wherever its leaf lives (sidebar or tab), then go
 * back exactly where it was. Nothing in the workspace layout is changed:
 * the pane is lifted over it with fixed positioning sized to the
 * workspace, so collapsing restores every split and width untouched.
 */

const EXPANDED_CLASS = 'marginalia-pane-expanded';
const HOST_CLASS = 'marginalia-pane-expanded-host';

export interface ExpandToggle {
  button: HTMLButtonElement;
  isExpanded(): boolean;
  set(expanded: boolean): void;
  /** Call from the view's onClose. */
  dispose(): void;
}

export function addExpandToggle(container: HTMLElement, pane: HTMLElement, label: string, beforeEl?: HTMLElement | null): ExpandToggle {
  const button = createEl('button', { cls: 'marginalia-pane-expand-btn' });
  if (beforeEl) container.insertBefore(button, beforeEl);
  else container.appendChild(button);
  const win = pane.win ?? window;
  let expanded = false;

  const place = () => {
    const workspace = pane.doc.querySelector<HTMLElement>('.workspace');
    const rect = (workspace ?? pane.doc.body).getBoundingClientRect();
    pane.style.top = `${rect.top}px`;
    pane.style.left = `${rect.left}px`;
    pane.style.width = `${rect.width}px`;
    pane.style.height = `${rect.height}px`;
  };
  const onKey = (evt: KeyboardEvent) => {
    if (evt.key === 'Escape' && !evt.defaultPrevented && !pane.doc.querySelector('.modal-container, .menu')) set(false);
  };
  const render = () => {
    button.empty();
    setIcon(button.createSpan(), expanded ? 'arrow-left' : 'maximize-2');
    if (expanded) button.createSpan({ text: t('Return to chat') });
    button.toggleClass('is-expanded', expanded);
    const text = expanded ? t('Return to chat') : t("Expand {0}", label);
    button.setAttr('aria-label', t(text));
    button.setAttr('title', t(text));
    button.setAttr('aria-pressed', String(expanded));
  };
  const set = (next: boolean) => {
    if (next === expanded) return;
    expanded = next;
    pane.toggleClass(EXPANDED_CLASS, expanded);
    // Obsidian gives every leaf `contain: strict` and `isolation: isolate`,
    // which would trap a fixed child inside the leaf; release them meanwhile.
    pane.closest('.workspace-leaf')?.toggleClass(HOST_CLASS, expanded);
    if (expanded) {
      place();
      win.addEventListener('resize', place);
      pane.doc.addEventListener('keydown', onKey);
    } else {
      for (const prop of ['top', 'left', 'width', 'height'] as const) pane.style.removeProperty(prop);
      win.removeEventListener('resize', place);
      pane.doc.removeEventListener('keydown', onKey);
    }
    render();
  };

  button.onclick = () => set(!expanded);
  render();
  return { button, isExpanded: () => expanded, set, dispose: () => set(false) };
}

/**
 * Expand for a document tab (Word, Excel, PowerPoint): the button sits in the tab's own
 * header row, beside Obsidian's view actions, so it stays put whether the document is
 * being read or edited. Lifts the whole tab, header included, so the button that returns
 * to the chat is always on screen.
 */
export function addHeaderExpandToggle(viewContainer: HTMLElement, label: string): ExpandToggle | null {
  const actions = viewContainer.querySelector<HTMLElement>('.view-header .view-actions');
  if (!actions) return null;
  return addExpandToggle(actions, viewContainer, label, actions.firstElementChild as HTMLElement | null);
}
