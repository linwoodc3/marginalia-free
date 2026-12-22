import { markdownSlides } from './markdownExport';
import { mkdir, stat, writeFile } from 'fs/promises';
import { MARGINALIA_FOLDERS } from './vaultLayout';
import path from 'path';
import { randomUUID } from 'crypto';
import { marked } from 'marked';
import { DOMParser } from '@xmldom/xmldom';
import { extractMarkdownTables } from './markdownTables';
import type { WorkFormat } from './workProducts';

import { t } from '../i18n/t';
/** Save the actual reply as a separate draft if the agent did not produce a deliverable.
 * Does not reconstruct or modify an attached template or claim that the task succeeded.
 */
export async function saveResponseDeliverable(root: string, format: WorkFormat, text: string, run: (command: string, args: Record<string, unknown>) => Promise<unknown>): Promise<string> {
  if (!text.trim()) throw new Error(t('There is no response to save.'));
  const folder = path.join(root, MARGINALIA_FOLDERS.documents);
  await mkdir(folder, { recursive: true });
  const outputPath = path.join(folder, `response-draft-${randomUUID()}.${format}`);
  const tables = extractMarkdownTables(text);
  switch (format) {
    case 'docx': await run('docx-write', { outputPath, markdown: text }); break;
    case 'pdf': await run('pdf-write', { outputPath, markdown: text }); break;
    case 'xlsx':
      if (!tables.length) throw new Error(t('A spreadsheet needs structured table data. The answer remains in chat.'));
      await run('xlsx-write', { outputPath, sheets: tables.map((rows, index) => ({ name: t("Table {0}", index + 1), rows })) }); break;
    case 'csv':
      if (!tables.length) throw new Error(t('A CSV file needs structured table data. The answer remains in chat.'));
      await run('csv-write', { outputPath, rows: tables[0] }); break;
    case 'eml': await run('eml-write', { outputPath, subject: t('Response draft'), text, draft: true }); break;
    case 'pptx': await run('pptx-write', { outputPath, title: t('Response draft'), slides: markdownSlides(text) }); break;
    case 'html': await writeFile(outputPath, `<!doctype html><html><head><meta charset="utf-8"><title>Response draft</title></head><body>${await marked.parse(text)}</body></html>`, { flag: 'wx' }); break;
    case 'svg': await writeFile(outputPath, standaloneSvgFromResponse(text), { flag: 'wx' }); break;
    case 'md': case 'txt': await writeFile(outputPath, text, { flag: 'wx' }); break;
    default: throw new Error(t('This response format is not supported.'));
  }
  const info = await stat(outputPath);
  if (!info.isFile() || info.size === 0) throw new Error(t('The response file was not saved.'));
  return outputPath;
}

/** Accept a real graphic, never manufacture a chart from a prose response. */
export function standaloneSvgFromResponse(text: string): string {
  const trimmed = text.trim();
  const svg = trimmed.match(/^```(?:svg|xml)\s*\n([\s\S]*?)\n```$/i)?.[1]?.trim() ?? trimmed;
  if (!/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg) || /<!DOCTYPE|<!ENTITY/i.test(svg)) throw new Error(t('The response does not contain a standalone SVG graphic.'));
  const errors: string[] = [];
  const doc = new DOMParser({ errorHandler: (_level, message) => { errors.push(String(message)); } }).parseFromString(svg, 'image/svg+xml');
  if (errors.length || doc.documentElement?.localName !== 'svg' || doc.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error(t('The SVG graphic is not valid XML with an SVG namespace.'));
  const nodes = Array.from(doc.getElementsByTagName('*'));
  for (const node of nodes) {
    if (['script', 'foreignobject', 'iframe', 'object', 'embed', 'image', 'style', 'animate', 'animatetransform', 'animatemotion', 'set'].includes(node.localName.toLowerCase())) throw new Error(t('The SVG must be a static graphic without scripts, embedded content or external resources.'));
    for (let i = 0; i < node.attributes.length; i++) {
      const attr = node.attributes.item(i)!;
      if (/^on/i.test(attr.name) || /(?:href|src)$/i.test(attr.name) && !attr.value.startsWith('#') || /url\(\s*['"]?(?!#)/i.test(attr.value) || /@import/i.test(attr.value)) throw new Error(t('The SVG contains active content or an external resource.'));
    }
  }
  return svg;
}

export function wantsChatOnlyResponse(request: string): boolean {
  return /\b(chat[ -]only|just (?:answer|reply|explain)|(?:keep|answer|reply) (?:it |this )?in chat|no (?:file|export|artifact|preview)s?|do not (?:create|save|export)|don't (?:create|save|export))\b/i.test(request);
}

/** Conservative fallback only; the agent chooses deliverables from task context. */
export function responseFormat(request: string, preferred: WorkFormat): WorkFormat | null {
  if (wantsChatOnlyResponse(request)) return null;
  // Questions about creating files are not instructions to create them.
  if (/^\s*(?:how\s+(?:do|can|would|should|to)|what\b|why\b|which\b|when\b|where\b|explain\b|tell me\b)/i.test(request)
    && !/\b(?:and|then|please)\s+(?:save|export|create|make|write|download)\b/i.test(request)
    && !/\b(?:answer|explanation|result|response)\s+(?:as|in)\s+(?:a\s+)?(?:PDF|Word|HTML|DOCX|TXT)\b/i.test(request)) return null;
  if (/^\s*(?:please\s+)?(?:save|export|download)\s+(?:that|this|it)\s*[.!]?\s*$/i.test(request)) return preferred;
  // Output-related words also occur in ordinary explanations and software tasks.
  const exporting = /\b(?:export|save|download)\b/i.test(request) || /\b(?:as|in|format)\s+(?:an?\s+)?(?:\.?(?:docx|xlsx|csv|pptx|eml|msg|pdf|md|txt|html|svg)|Word|Excel|PowerPoint)\b/i.test(request);
  if (!exporting && (
    /\b(?:brief|short|quick|detailed)\s+(?:answer|explanation|reply|response)\b/i.test(request)
    || /\b(?:create|make|build|draft|write)\s+(?:(?:an?|the)\s+)?(?:plan|explanation|answer|response)\b/i.test(request)
    || /\b(?:file|document|report|chart|preview|artifact|spreadsheet)\s+(?:links?|buttons?|viewers?|components?|renderers?|handlers?|support)\b/i.test(request)
    || /\b(?:document|report|chart|artifact)\s+preview\s+(?:component|panel|handler|button|renderer)\b/i.test(request)
  )) return null;
  // Discussing formats or waiting for a choice is not an export request.
  if (/\b(?:suggest|recommend|which|whether|explain|why|wait for (?:my|a) (?:choice|approval))\b/i.test(request) && !exporting) return null;
  const specified = request.match(/\b(?:as|in|format|create|make|export(?: to)?)\s+(?:an?\s+)?(?:\.?(docx|xlsx|csv|pptx|eml|msg|pdf|md|txt|html|svg)|Word|Excel|PowerPoint)\b/i);
  if (!specified) {
    if (/\b(?:draft|write|compose|create)\s+(?:(?:an?|the)\s+)?(?:email|email reply|reply to (?:an?|the|this|that) email)\b/i.test(request)) return 'eml';
    if (/\b(?:create|make|build|draft)\s+(?:(?:an?|the)\s+)?(?:slide deck|presentation|slides)\b/i.test(request)) return 'pptx';
    if (/\b(?:create|make|build)\s+(?:(?:an?|the)\s+)?(?:spreadsheet|workbook)\b/i.test(request)) return 'xlsx';
    if (/\b(?:create|make|build|draft|write|save|export)\b/i.test(request)) {
      if (/\b(?:chart|graphic|visuali[sz]ation|dashboard)\b/i.test(request)) return /\b(?:static|print)\b/i.test(request) ? 'svg' : 'html';
      if (/\b(?:create|make|build|draft|write|save|export)\s+(?:(?:an?|the|this)\s+)?(?:(?:short|weekly|monthly|quarterly|annual|executive)\s+)?(?:report|brief|memo|document|proposal)\b/i.test(request)) return 'docx';
      if (/\b(?:create|make|build|draft|write|save|export)\s+(?:(?:an?|the|this)\s+)?(?:file|deliverable)\b/i.test(request)) return preferred;
    }
    return null;
  }
  const value = (specified[1] ?? specified[0].split(/\s+/).pop()!).toLowerCase();
  return ({ word: 'docx', excel: 'xlsx', powerpoint: 'pptx', msg: 'eml' } as Record<string, WorkFormat>)[value] ?? value as WorkFormat;
}
