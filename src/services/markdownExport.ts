import { Lexer, type Tokens } from 'marked';
import { extractMarkdownTables } from './markdownTables';
import { t as i18nT } from '../i18n/t';
export type MarkdownExportFormat = 'docx' | 'pdf' | 'xlsx' | 'csv' | 'pptx' | 'md';
export function markdownExportChoices(markdown: string): {format: MarkdownExportFormat; label: string}[] {
  const tables = extractMarkdownTables(markdown);
  const pureTable = Lexer.lex(markdown).every(t=>t.type === 'table' || t.type === 'space');
  const docs: {format: MarkdownExportFormat;label:string}[] = [{format:'docx',label:i18nT('Word document (.docx)')},{format:'pdf',label:i18nT('PDF document (.pdf)')}];
  const sheets: typeof docs = tables.length ? [{format:'xlsx',label:i18nT('Excel workbook — tables (.xlsx)')},{format:'csv',label:i18nT('CSV — first table (.csv)')}] : [];
  return [...(pureTable ? [...sheets,...docs] : [...docs,...sheets]),{format:'pptx',label:i18nT('PowerPoint presentation (.pptx)')},{format:'md',label:i18nT('Markdown source (.md)')}];
}
export const MARKDOWN_EXPORT_TYPES: Record<MarkdownExportFormat, string> = {
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf:'application/pdf',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv:'text/csv',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', md:'text/markdown',
};

/** Deterministic conversion, with bounded slides and no dropped tail text. */
export function markdownSlides(markdown: string): {title:string;bullets:string[];notes:string}[] {
  const plain = (text: string): string => Lexer.lexInline(text).map(t => {
    if (t.type === 'link') return `${t.text} (${t.href})`;
    if ('tokens' in t && Array.isArray(t.tokens)) return plain(typeof t.text === 'string' ? t.text : t.raw);
    return 'text' in t ? String(t.text) : t.raw;
  }).join('');
  const slides: {title:string;bullets:string[];notes:string}[]=[];
  let title=i18nT('Response'); let lines:string[]=[];
  const flush=()=>{ if(lines.length) slides.push({title,bullets:lines,notes:lines.join('\n')}); lines=[]; };
  for(const token of Lexer.lex(markdown)) {
    if(token.type==='space') continue;
    if(token.type==='heading') {flush();title=plain(String(token.text));continue;}
    const text=token.type==='table' ? [(token as Tokens.Table).header,...(token as Tokens.Table).rows].map(row=>row.map(c=>plain(c.text)).join(' | ')).join('\n') : token.type==='list' ? (token as Tokens.List).items.map(item=>plain(item.text)).join('\n') : plain('text' in token ? String(token.text) : token.raw);
    for(const line of text.split('\n')) for(let i=0;i<line.length;i+=180) {
      if(lines.length===5) flush();
      lines.push(line.slice(i,i+180));
    }
  }
  flush();
  return slides.length ? slides : [{title,bullets:[],notes:markdown}];
}

/**
 * A chat reply's own headings, two levels lower, so they sit under the
 * conversation's title in Word's navigation pane instead of beside it
 * (# -> ###, ## -> ####; never past ######). Code blocks are left alone.
 */
export function headingsBelowTitle(markdown: string, by = 2): string {
  let fence: string | null = null;
  return markdown.split('\n').map(line => {
    const open = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (open) { if (!fence) fence = open[1][0]; else if (open[1][0] === fence) fence = null; return line; }
    if (fence) return line;
    return line.replace(/^(\s{0,3})(#{1,6})(?=\s|$)/, (_m, pad: string, hashes: string) => pad + '#'.repeat(Math.min(6, hashes.length + by)));
  }).join('\n');
}
