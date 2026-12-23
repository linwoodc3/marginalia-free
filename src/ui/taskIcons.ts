import icons from '../../assets/icons/task-icons-animated.json';

/**
 * Trusted, bundled SVGs shared with the portable icon catalogue. Each draws the
 * same lines as its still icon in task-icons.json, split into parts that move
 * only while a step is running (see the generated block in styles.css).
 */
export function renderTaskIcon(container: HTMLElement, name: string): void {
  const entry = Object.prototype.hasOwnProperty.call(icons, name) ? (icons as Record<string, { svg: string }>)[name] : icons.wrench;
  const svg = new DOMParser().parseFromString(entry.svg, 'image/svg+xml').documentElement;
  container.replaceChildren(container.ownerDocument.importNode(svg, true));
  container.querySelector('title')?.remove();
  container.setAttribute('aria-hidden', 'true');
  container.querySelector('svg')?.setAttribute('focusable', 'false');
}

export function setTaskHeader(header: HTMLElement, label: string, icon: string): void {
  header.replaceChildren();
  const symbol = document.createElement('span');
  symbol.className = 'marginalia-chat-task-icon';
  renderTaskIcon(symbol, icon);
  const text = document.createElement('span');
  text.className = 'marginalia-chat-task-label';
  text.textContent = label;
  header.append(symbol, text);
  header.dataset.activityIcon = icon;
  header.title = label;
}
