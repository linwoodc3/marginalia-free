import { Lexer, type Token, type Tokens } from 'marked';
import { stripFrontMatter } from './markdownDocx';

/** Offline Markdown rendering: unsupported visual content stays visible as text. */
export function markdownToPdf(markdown: string): { content: Record<string, unknown>[]; warnings: string[] } {
  const warnings: string[] = [];
  const inline = (tokens: Token[] = []): Record<string, unknown>[] => tokens.flatMap((token): Record<string, unknown>[] => {
    const t = token as Token & { tokens?: Token[]; text?: string; href?: string };
    if (t.type === 'br') return [{ text: '\n' }];
    if (t.type === 'image') { warnings.push('Images are represented by their description and location in PDF exports.'); return [{text: `[Image: ${t.text ?? ''}] (${t.href ?? ''})`}]; }
    if (t.tokens) return [{ text: inline(t.tokens), ...(t.type === 'strong' ? {bold:true} : {}), ...(t.type === 'em' ? {italics:true} : {}), ...(t.type === 'del' ? {decoration:'lineThrough'} : {}), ...(t.type === 'link' ? {link:t.href,color:'#245A81',decoration:'underline'} : {}) }];
    return [{text:t.text ?? t.raw ?? ''}];
  });
  const blocks = (tokens: Token[]): Record<string, unknown>[] => tokens.flatMap((token): Record<string, unknown>[] => {
    if (token.type === 'space') return [];
    if (token.type === 'heading') return [{text:inline(token.tokens),fontSize:[22,18,15,13,12,11][token.depth-1],bold:true,margin:[0,10,0,6],headlineLevel:token.depth}];
    if (token.type === 'paragraph' || token.type === 'text') return [{text:token.tokens ? inline(token.tokens) : token.text,margin:[0,0,0,8]}];
    if (token.type === 'list') return [{[token.ordered ? 'ol':'ul']:(token as Tokens.List).items.map(item=>({stack:[...(item.task ? [{text:item.checked ? '[x]' : '[ ]'}] : []),...blocks(item.tokens)]})),...(token.ordered ? {start:token.start} : {}),margin:[0,0,0,8]}];
    if (token.type === 'table') return [{table:{headerRows:1,widths:(token as Tokens.Table).header.map(()=>'*'),body:[(token as Tokens.Table).header.map(cell=>({text:inline(cell.tokens),bold:true})),...(token as Tokens.Table).rows.map(row=>row.map(cell=>({text:inline(cell.tokens)})))]},layout:'lightHorizontalLines',margin:[0,4,0,10]}];
    if (token.type === 'blockquote') return [{stack:blocks(token.tokens ?? []),italics:true,margin:[12,4,0,8]}];
    if (token.type === 'code') return [{text:token.text,fontSize:9,preserveLeadingSpaces:true,margin:[0,4,0,8]}];
    if (token.type === 'hr') return [{text:'────────────',margin:[0,6,0,6]}];
    warnings.push(`Unsupported Markdown ${token.type} is preserved as text.`);
    return [{text:token.raw,margin:[0,0,0,8]}];
  });
  return {content:blocks(Lexer.lex(stripFrontMatter(markdown))),warnings:[...new Set(warnings)]};
}
