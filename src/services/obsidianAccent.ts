import { isSafeCssColor } from '../agent/viz/cssColor';

/**
 * Obsidian's accent colour (Settings → Appearance → Accent color) as a
 * plain rgb() value. Themes often define it with calc() inside hsl(), so
 * it is resolved through a probe element rather than read as text.
 * Undefined outside Obsidian's renderer (tests, Node).
 */
export function obsidianAccentColor(): string | undefined {
  if (typeof document === 'undefined' || !document.body) return undefined;
  const probe = document.createElement('span');
  probe.classList.add('marginalia-accent-probe');
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color.trim();
  probe.remove();
  return color && isSafeCssColor(color) ? color : undefined;
}

