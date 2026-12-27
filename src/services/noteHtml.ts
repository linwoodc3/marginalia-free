/**
 * A small, forgiving HTML to Markdown converter for note exports (Evernote ENML, web pages, Word
 * output). It keeps headings, paragraphs, lists, links, tables, quotes, code and pictures and
 * drops scripts, styles and layout. It never throws on broken markup: unknown tags are skipped
 * and their text is kept.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', bull: '•', middot: '·', deg: '°', euro: '€', pound: '£', yen: '¥', times: '×', laquo: '«', raquo: '»' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try { return String.fromCodePoint(code); } catch { return whole; }
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null;
}

export interface HtmlImage { src: string; alt: string; hash?: string; mime?: string }
export interface HtmlConvertOptions {
  /** Return the Markdown to use for a picture or attachment, or null to use the default. */
  image?: (image: HtmlImage) => string | null;
}
export interface HtmlConverted { markdown: string; title: string | null }

const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'address', 'details', 'summary', 'center', 'dl', 'dt', 'dd']);
const SKIP = new Set(['script', 'style', 'head', 'noscript', 'template', 'svg', 'iframe', 'object', 'canvas', 'button', 'select', 'textarea']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'en-media', 'en-todo', 'col', 'wbr']);

export function htmlToMarkdown(html: string, options: HtmlConvertOptions = {}): HtmlConverted {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() || null : null;
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!doctype[^>]*>/gi, '');
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+|<)/g;

  let out = '';
  let skip = 0;
  let pre = 0;
  const lists: Array<{ ordered: boolean; n: number; todo: boolean }> = [];
  let quote = 0;
  const links: Array<{ href: string | null; at: number }> = [];
  let table: { rows: string[][]; cell: string | null; row: string[] | null; header: boolean[] } | null = null;
  let tableDepth = 0;

  const linePrefix = () => (quote ? '> '.repeat(quote) : '');
  const emit = (text: string) => {
    if (table && table.cell !== null) { table.cell += text; return; }
    out += text;
  };
  const afterListMarker = () => /(^|\n)[ \t]*(?:[-*] |\d+\. )(?:\[[ x]\] )?$/.test(out);
  const newBlock = () => {
    if (table && table.cell !== null) { table.cell += ' '; return; }
    // a block that starts right after "- " or "1. " belongs on the same line as its marker
    if (afterListMarker()) return;
    // inside a list, a block ends the line but does not open a blank one, so items stay together
    if (lists.length) { out = out.replace(/[ \t]+$/g, ''); if (!out.endsWith('\n')) out += '\n' + linePrefix(); return; }
    out = out.replace(/[ \t]+$/g, '');
    if (!out.endsWith('\n\n') && out.length) out += out.endsWith('\n') ? '\n' : '\n\n';
    out += linePrefix();
  };
  const newLine = () => {
    if (table && table.cell !== null) { table.cell += ' '; return; }
    out = out.replace(/[ \t]+$/g, '');
    out += '\n' + linePrefix();
  };

  /** An emphasis mark. A closing mark goes before any spaces just written, since "**bold **" is not bold in Markdown. */
  const mark = (marker: string, closing: boolean) => {
    if (!closing) { emit(marker); return; }
    if (table && table.cell !== null) { const cell = table.cell.replace(/[ \t]+$/, ''); table.cell = cell + marker + table.cell.slice(cell.length); return; }
    const kept = out.replace(/[ \t]+$/, '');
    // an empty pair such as "****" is dropped
    if (kept.endsWith(marker) && marker !== '*') { out = kept.slice(0, -marker.length) + out.slice(kept.length); return; }
    out = kept + marker + out.slice(kept.length);
  };

  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    if (m[4] !== undefined) {
      if (skip) continue;
      const raw = m[4];
      if (raw === '<') { emit('<'); continue; }
      const text = pre ? decodeEntities(raw) : decodeEntities(raw.replace(/\s+/g, ' '));
      emit(!pre && afterListMarker() ? text.replace(/^\s+/, '') : text);
      continue;
    }
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const rest = m[3] ?? '';
    const selfClose = /\/\s*$/.test(rest) || VOID.has(name);
    if (SKIP.has(name)) {
      if (closing) skip = Math.max(0, skip - 1); else if (!selfClose) skip += 1;
      continue;
    }
    if (skip) continue;

    switch (name) {
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        if (!closing) { newBlock(); emit('#'.repeat(Number(name[1])) + ' '); } else newBlock();
        break;
      case 'br': newLine(); break;
      case 'hr': newBlock(); emit('---'); newBlock(); break;
      case 'strong': case 'b': mark('**', closing); break;
      case 'em': case 'i': mark('*', closing); break;
      case 'del': case 's': case 'strike': mark('~~', closing); break;
      case 'mark': emit('=='); break;
      case 'code': if (!pre) emit('`'); break;
      case 'pre':
        if (!closing) { newBlock(); emit('```\n'); pre += 1; } else { pre = Math.max(0, pre - 1); out = out.replace(/\n*$/, '\n'); emit('```'); newBlock(); }
        break;
      case 'blockquote':
        if (!closing) { quote += 1; newBlock(); } else { quote = Math.max(0, quote - 1); newBlock(); }
        break;
      case 'ul': case 'ol':
        if (!closing) { lists.push({ ordered: name === 'ol', n: 0, todo: /--en-todo\s*:\s*true/i.test(attr(rest, 'style') ?? '') }); if (lists.length === 1) newBlock(); else newLine(); } else { lists.pop(); if (!lists.length) newBlock(); }
        break;
      case 'li': {
        if (closing) { if (!out.endsWith('\n')) newLine(); break; }
        const top = lists[lists.length - 1];
        if (top) top.n += 1;
        out = out.replace(/[ \t]+$/g, '');
        if (!out.endsWith('\n') && out.length) out += '\n' + linePrefix();
        const indent = '  '.repeat(Math.max(0, lists.length - 1));
        emit(`${indent}${top?.ordered ? `${top.n}. ` : '- '}`);
        // Evernote's current checklists are lists marked with CSS variables, not <en-todo> tags
        if (top?.todo) emit(/--en-checked\s*:\s*true/i.test(attr(rest, 'style') ?? '') ? '[x] ' : '[ ] ');
        break;
      }
      case 'en-todo': {
        const checked = attr(rest, 'checked') === 'true';
        emit(checked ? '[x] ' : '[ ] ');
        break;
      }
      case 'input':
        if ((attr(rest, 'type') ?? '').toLowerCase() === 'checkbox') emit(/\bchecked\b/i.test(rest) ? '[x] ' : '[ ] ');
        break;
      case 'a':
        if (!closing) { links.push({ href: attr(rest, 'href'), at: out.length }); emit('['); }
        else {
          const link = links.pop();
          if (link && link.href && !/^\s*javascript:/i.test(link.href)) {
            const text = (table && table.cell !== null ? table.cell : out).slice(table && table.cell !== null ? 0 : link.at);
            if (/^\[\s*$/.test(text)) { if (table && table.cell !== null) table.cell = table.cell.replace(/\[\s*$/, ''); else out = out.slice(0, link.at); }
            else emit(`](${link.href.replace(/ /g, '%20').replace(/\)/g, '%29')})`);
          } else if (link) {
            // not a real link: drop the opening bracket
            if (table && table.cell !== null) table.cell = table.cell.replace(/\[([^[]*)$/, '$1'); else out = out.slice(0, link.at) + out.slice(link.at + 1);
          }
        }
        break;
      case 'img': case 'en-media': {
        const src = attr(rest, 'src') ?? '';
        const alt = attr(rest, 'alt') ?? '';
        const hash = attr(rest, 'hash') ?? undefined;
        const mime = attr(rest, 'type') ?? undefined;
        const custom = options.image?.({ src, alt, hash, mime });
        if (custom !== null && custom !== undefined) emit(custom);
        else if (src && !src.startsWith('data:')) emit(`![${alt}](${src.replace(/ /g, '%20')})`);
        break;
      }
      case 'table':
        if (!closing) { tableDepth += 1; if (tableDepth === 1) { newBlock(); table = { rows: [], cell: null, row: null, header: [] }; } }
        else {
          tableDepth = Math.max(0, tableDepth - 1);
          if (tableDepth === 0 && table) {
            const rows = table.rows.filter((r) => r.length);
            const width = Math.max(0, ...rows.map((r) => r.length));
            const t = table; table = null;
            if (rows.length && width) {
              const clean = (c: string) => c.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
              const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => clean(r[i] ?? '')).join(' | ')} |`;
              emit(line(rows[0]) + '\n' + `| ${Array.from({ length: width }, () => '---').join(' | ')} |`);
              for (const r of rows.slice(1)) emit('\n' + line(r));
              void t;
            }
            newBlock();
          }
        }
        break;
      case 'tr':
        if (table && tableDepth === 1) { if (!closing) table.row = []; else { if (table.row) table.rows.push(table.row); table.row = null; } }
        break;
      case 'td': case 'th':
        if (table && tableDepth === 1) {
          if (!closing) table.cell = '';
          else if (table.cell !== null) { (table.row ??= []).push(table.cell); table.cell = null; }
        }
        break;
      default:
        if (BLOCK.has(name) || name === 'en-note' || name === 'body' || name === 'html') { if (name !== 'body' && name !== 'html' && name !== 'en-note') newBlock(); }
    }
  }
  const markdown = out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { markdown, title };
}
