import { FileSystemAdapter, TFile, Notice, type App } from 'obsidian';
import path from 'path';
import type { Finding } from '../previewView';
import { announceCopy, fixingCopyFor } from './passageFix';
import { t } from '../i18n/t';
import { openFileInWorkArea } from '../ui/previewPlacement';
export interface DocumentSuggestion { id: string; category: string; reason: string; original: string; replacement: string; rule?: string }
export interface DocumentChange { id: string; type: string; author: string; date: string; text: string; location: string }
export interface DocumentComment { id: string; author: string; date: string; text: string; location: string }
const suggestionsByPath = new Map<string, DocumentSuggestion[]>();
export function cacheDocumentSuggestions(absolutePath: string, suggestions: DocumentSuggestion[]): void { suggestionsByPath.set(path.resolve(absolutePath), suggestions); }
export function cachedDocumentSuggestions(absolutePath: string): DocumentSuggestion[] { return suggestionsByPath.get(path.resolve(absolutePath)) ?? []; }
export async function showDocumentSuggestions(app: App, documentPath: string, suggestions: DocumentSuggestion[]): Promise<boolean> {
  try {
    const adapter = app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter) || !/\.(docx|pptx)$/i.test(documentPath)) return false;
    const base = path.resolve(adapter.getBasePath());
    // Suggestions are edits: they go into an exact copy, never the original (keep originals).
    const copy = await fixingCopyFor(app, documentPath, { create: true });
    if (!copy) return false;
    const absolute = path.resolve(base, copy.vaultPath);
    const file = app.vault.getAbstractFileByPath(copy.vaultPath);
    if (!(file instanceof TFile)) return false;
    announceCopy(copy);
    suggestionsByPath.set(absolute, suggestions);
    let leaf = app.workspace.getLeavesOfType(file.extension === 'pptx' ? 'marginalia-presentation-editor' : 'marginalia-docx-editor').find(l => (l.view as unknown as { file?: TFile }).file?.path === file.path);
    if (!leaf) { leaf = await openFileInWorkArea(app, file); }
    const view = leaf.view as unknown as { setReviewSuggestions?: (items: DocumentSuggestion[]) => void | Promise<void> };
    if (!view.setReviewSuggestions) return false;
    await view.setReviewSuggestions(suggestions);
    await app.workspace.revealLeaf(leaf);
    return true;
  } catch (error) { new Notice(t("Could not show document suggestions: {0}", (error as Error).message));return false; }
}
export function renderDocumentReview(root: HTMLElement, data: { changes?: DocumentChange[]; comments?: DocumentComment[]; suggestions?: DocumentSuggestion[]; warnings?: string[]; note?: string; onLocate?: (location: string, text: string) => void; onIgnore?: (suggestion: DocumentSuggestion) => void; acceptLabel?: string; acceptedMessage?: string; onAccept?: (suggestion: DocumentSuggestion) => Promise<boolean> }): void {
  root.empty();
  const changes = data.changes ?? [], comments = data.comments ?? [], suggestions = data.suggestions ?? [];
  const details = root.createEl('details', { cls: 'marginalia-document-review' });
  details.open = !!(changes.length || comments.length || suggestions.length);
  details.createEl('summary', { text: t("Changes and comments · {0} changes · {1} comments · {2} suggestions", changes.length, comments.length, suggestions.length) });
  if (data.note) details.createEl('p', { text: t(data.note) });
  for (const warning of data.warnings ?? []) details.createEl('p', { text: t(warning) });
  if (!changes.length && !comments.length && !suggestions.length) details.createEl('p', { text: t('No recorded changes, comments or AI suggestions to show.') });
  const list = details.createDiv({ cls: 'marginalia-document-review-list' });
  const locate = (card: HTMLElement, location: string, text: string) => {
    if (data.onLocate) card.createEl('button', { text: t('Go to passage') }).onclick = () => data.onLocate!(location, text);
  };
  for (const change of changes) {
    const card = list.createDiv({ cls: 'marginalia-document-review-card' });
    const labels: Record<string,string> = { ins:t('Insertion'),del:t('Deletion'),moveFrom:t('Moved from'),moveTo:t('Moved to') };
    card.createEl('strong', { text: `${labels[change.type] ?? t('Formatting or structure change')} · ${change.author}` });
    card.createEl('p', { text: `${change.location}${change.date ? ' · ' + change.date : ''}` });
    locate(card, change.location, change.text);
    card.createEl(change.type === 'del' || change.type === 'moveFrom' ? 'del' : change.type === 'ins' || change.type === 'moveTo' ? 'ins' : 'span', { text: change.text || t('Recorded formatting or structure change') });
  }
  for (const comment of comments) {
    const card = list.createDiv({ cls: 'marginalia-document-review-card' });
    card.createEl('strong', { text: t("Comment · {0}", comment.author) });
    card.createEl('p', { text: `${comment.location}${comment.date ? ' · ' + comment.date : ''}` });
    card.createEl('p', { text: t(comment.text) });
    locate(card, comment.location, '');
  }
  for (const suggestion of suggestions) {
    const card = list.createDiv({ cls: 'marginalia-document-review-card' });
    card.dataset.suggestionId = suggestion.id;
    card.createEl('strong', { text: t("Suggested edit · {0}", suggestion.category || 'Text') });
    card.createEl('p', { text: t(suggestion.reason) });
    if (suggestion.rule) card.createEl('p', { text: t("Rule: {0}", suggestion.rule) });
    locate(card, '', suggestion.original);
    card.createEl('p', { text: t('Current text') });card.createEl('del', { text: t(suggestion.original) });
    card.createEl('p', { text: t('Suggested text') });card.createEl('ins', { text: t(suggestion.replacement) });
    if (data.onAccept) {
      const button = card.createEl('button', { text: data.acceptLabel ?? t('Accept into reviewed copy') });
      const status = card.createEl('p', { attr: { role: 'status' } });
      button.disabled = suggestion.original === suggestion.replacement;
      button.onclick = async () => {
        button.disabled = true;
        try { const applied = await data.onAccept!(suggestion);status.setText(applied ? (data.acceptedMessage ?? t('Saved in reviewed copy. Original unchanged.')) : t('Cannot apply safely. Review this edit in the desktop app.')); }
        catch (error) { status.setText(t("Could not save: {0}", (error as Error).message));button.disabled = false; }
      };
    }
    if (data.onIgnore) card.createEl('button', { text: t('Ignore') }).onclick = () => data.onIgnore!(suggestion);
  }
}

/** Opens a Word document at a report finding: its suggestion if placed, else the quoted passage. */
export async function revealInDocument(app: App, documentPath: string, suggestionId: string, passage?: string): Promise<boolean> {
  try {
    if (!/\.docx$/i.test(documentPath)) return false;
    // Opens the copy the fixes went into when there is one; a file outside the vault always opens as its working copy.
    const copy = await fixingCopyFor(app, documentPath, { create: false });
    if (!copy) return false;
    const file = app.vault.getAbstractFileByPath(copy.vaultPath);
    if (!(file instanceof TFile)) { new Notice(t("Could not find {0} in this vault.", documentPath)); return false; }
    let leaf = app.workspace.getLeavesOfType('marginalia-docx-editor').find(l => (l.view as unknown as { file?: TFile }).file?.path === file.path);
    if (!leaf) { leaf = await openFileInWorkArea(app, file); }
    await app.workspace.revealLeaf(leaf);
    const view = leaf.view as unknown as { revealSuggestion?: (id: string) => Promise<boolean> | boolean; revealPassage?: (text: string) => Promise<boolean> | boolean };
    if (await view.revealSuggestion?.(suggestionId)) return true;
    if (passage && await view.revealPassage?.(passage)) return true;
    new Notice(t('This passage is no longer in the document. It may have been changed or fixed already.'));
    return false;
  } catch (error) { new Notice(t("Could not open the document: {0}", (error as Error).message));return false; }
}

/** Keep the complete report; attach actionable, explicitly grounded findings to their Word document. */
export function documentFindingSuggestions(findings: Finding[], fallbackPath?: string): Map<string, DocumentSuggestion[]> {
  const groups = new Map<string, DocumentSuggestion[]>();
  for (const finding of findings) {
    const target = finding.documentPath || fallbackPath;
    if (!target || !/\.docx$/i.test(target) || !finding.blockRef || !['fail', 'open'].includes(finding.status)) continue;
    const items = groups.get(target) ?? [];
    const rewrite = finding.status === 'fail' && looksLikeRewrite(finding.blockRef, finding.suggestion);
    const advice = finding.suggestion && !rewrite ? `
Suggestion: ${finding.suggestion}` : '';
    items.push({ id: `finding-${finding.id}`, category: finding.status === 'open' ? t('Needs judgment') : t('Rule finding'), rule: finding.standard, reason: `${finding.detail}${advice}\nSource: ${finding.source}${finding.sourceExcerpt ? '\nRule text: ' + finding.sourceExcerpt : ''}`, original: finding.blockRef, replacement: rewrite ? finding.suggestion! : finding.blockRef });
    groups.set(target, items);
  }
  return groups;
}

/**
 * A finding's suggestion becomes a tracked replacement only when it reads as
 * new wording for the quoted passage; advice ("Consider citing…") becomes a
 * comment instead, so instructions never land in the document text.
 */
export function looksLikeRewrite(passage: string, suggestion?: string): boolean {
  if (!suggestion?.trim() || suggestion.trim() === passage.trim()) return false;
  if (/^(consider|add|remove|delete|replace|cite|use|rewrite|rephrase|change|clarify|define|specify|provide|include|avoid|ensure|make|move|split|shorten|expand|check|verify)\b/i.test(suggestion.trim())) return false;
  const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const a = words(passage);
  const b = words(suggestion);
  if (!a.size || !b.size) return false;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  const ratio = suggestion.length / Math.max(1, passage.length);
  return shared / a.size >= 0.4 && ratio > 0.3 && ratio < 3;
}
