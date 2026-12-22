import type { Language } from '../services/language';
import de from './locales/de.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import ja from './locales/ja.json';
import ko from './locales/ko.json';
import ptBR from './locales/pt-BR.json';
import zhCN from './locales/zh-CN.json';
import zhTW from './locales/zh-TW.json';
import ar from './locales/ar.json';

// Interface text that is not in a feature's own copy table: notices, pop-ups,
// settings rows and menu items. The English text is the key; a missing
// translation shows English rather than nothing. `{0}`, `{1}` … are filled from
// the arguments, so word order can change between languages.
// Locale files: src/i18n/locales/<language>.json. Keys come from
// `node scripts/i18n/keys.cjs`; test/i18nCoverage.test.mjs fails on a bare
// English literal in a notice, pop-up or settings call, and on a key missing
// from any locale file.
type Catalog = Record<string, string>;
const CATALOGS: Record<Exclude<Language, 'en'>, Catalog> = { de, es, fr, ja, ko, 'pt-BR': ptBR, 'zh-CN': zhCN, 'zh-TW': zhTW, ar };

let current: Language = 'en';

/** Called on load and whenever the interface language changes. Returns the previous language. */
export function setUiLanguage(language: Language): Language { const previous = current; current = language; return previous; }
export function uiLanguage(): Language { return current; }

export function t(english: string, ...values: unknown[]): string {
  const text = current === 'en' ? english : CATALOGS[current][english] || english;
  return values.length ? text.replace(/\{(\d+)\}/g, (whole, index: string) => (Number(index) < values.length ? String(values[Number(index)] ?? '') : whole)) : text;
}

/**
 * Text with a count: the whole singular and plural sentences are separate keys, so each
 * language writes its own forms instead of gluing an English "s" onto a word.
 * tn(n, "{0} file", "{0} files", n)
 */
export function tn(count: number, one: string, other: string, ...values: unknown[]): string {
  return t(count === 1 ? one : other, ...values);
}

// Shown text → English, per language, for relabelling what is already on screen.
const reverse = new Map<Language, Map<string, string>>();
function englishOf(text: string, from: Language): string | null {
  if (from === 'en') return text;
  let map = reverse.get(from);
  if (!map) { map = new Map(Object.entries(CATALOGS[from]).map(([english, shown]) => [shown, english])); reverse.set(from, map); }
  return map.get(text) ?? null;
}

/** The same text in another language, or null when it is not interface text. */
export function translateShown(text: string, from: Language, to: Language): string | null {
  const trimmed = text.trim();
  if (!trimmed || from === to) return null;
  const english = englishOf(trimmed, from);
  if (english === null) return null;
  const next = to === 'en' ? english : CATALOGS[to][english] || english;
  return next === trimmed ? null : text.replace(trimmed, next);
}

// People's own words and the model's replies are never relabelled.
const KEEP = '.marginalia-chat-bubble-text, .markdown-rendered, .markdown-preview-view, .cm-editor, [contenteditable="true"], textarea, input, select, pre, code';
const ATTRS = ['title', 'aria-label', 'placeholder'] as const;

/** Changes interface text already on screen under `root` from one language to another. */
export function relabel(root: HTMLElement, from: Language, to: Language): void {
  if (from === to) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  for (const node of nodes) {
    if (!node.nodeValue || node.parentElement?.closest(KEEP)) continue;
    const next = translateShown(node.nodeValue, from, to);
    if (next !== null) node.nodeValue = next;
  }
  for (const el of [root, ...Array.from(root.querySelectorAll<HTMLElement>(ATTRS.map((a) => `[${a}]`).join(',')))]) {
    if (el !== root && el.closest(KEEP) && !el.matches('textarea, input')) continue;
    for (const attr of ATTRS) {
      const value = el.getAttribute(attr);
      const next = value ? translateShown(value, from, to) : null;
      if (next !== null) el.setAttribute(attr, next);
    }
  }
  root.querySelectorAll<HTMLOptionElement>('option').forEach((option) => { const next = translateShown(option.text, from, to); if (next !== null) option.text = next; });
}
