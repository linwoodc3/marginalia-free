import { localPermissionExplanation, permissionExplanationPrompt, type ApprovalExplanationRequest } from '../agent/permissionExplanation';
import { approvalExplanationCopy } from '../services/approvalExplanationCopy';
import type { Language } from '../services/language';

/** Explaining is independent of the caller's approval callback. */
export function mountPermissionExplanation(card: HTMLElement, options: {
  request: ApprovalExplanationRequest; standing: boolean; risk?: string | null;
  locale?: Language;
  modelLabel?: string; isPending(): boolean;
  explainModel?: (prompt: string, signal: AbortSignal) => Promise<string>;
}): { dispose(): void } {
  let disposed = false, controller: AbortController | undefined;
  const locale = options.locale ?? 'en';
  const copy = (key: Parameters<typeof approvalExplanationCopy>[1], value = '') => approvalExplanationCopy(locale, key, value);
  const local = localPermissionExplanation(options.request, options.standing, options.risk, locale);
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'marginalia-permission-explain-toggle'; button.textContent = copy('explain'); button.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div'); panel.className = 'marginalia-permission-explanation'; panel.hidden = true;
  const summary = document.createElement('div'); summary.className = 'marginalia-permission-explanation-local';
  for (const paragraph of local.split('\n\n')) { const p = document.createElement('p'); p.textContent = paragraph; summary.append(p); }
  panel.append(summary);
  const note = document.createElement('p'); note.className = 'marginalia-permission-explanation-note';
  note.textContent = options.explainModel ? copy('optional', options.modelLabel || 'the current model') : copy('offline');
  panel.append(note);
  const status = document.createElement('div'); status.className = 'marginalia-permission-explanation-status'; status.setAttribute('role', 'status');
  const output = document.createElement('div'); output.className = 'marginalia-permission-explanation-model';
  if (options.explainModel) {
    const ask = document.createElement('button'); ask.type = 'button'; ask.textContent = copy('ask');
    ask.onclick = async () => {
      if (disposed || controller || !options.isPending()) return;
      controller = new AbortController(); const active = controller; ask.disabled = true;
      status.textContent = copy('getting');
      try {
        const text = await options.explainModel!(permissionExplanationPrompt(options.request, local, locale), active.signal);
        if (disposed || active.signal.aborted || !options.isPending()) return;
        output.textContent = text; status.textContent = copy('modelReady');
      } catch {
        if (disposed || active.signal.aborted || !options.isPending()) return;
        status.textContent = copy('modelFailed');
      } finally { if (!disposed) ask.disabled = false; if (controller === active) controller = undefined; }
    };
    panel.append(ask);
  }
  panel.append(status, output);
  button.onclick = () => {
    if (disposed) return;
    panel.hidden = !panel.hidden; button.setAttribute('aria-expanded', String(!panel.hidden));
  };
  card.append(button, panel);
  return { dispose() { if (disposed) return; disposed = true; controller?.abort(); button.remove(); panel.remove(); } };
}

/** This optional feature must never prevent an approval from rendering or closing. */
export function protectApprovalExplanation(card: HTMLElement, setup: () => { dispose(): void }, locale: Language = 'en'): { dispose(): void } {
  try {
    const explanation = setup();
    return { dispose() { try { explanation.dispose(); } catch { /* The approval must still finish. */ } } };
  } catch {
    try {
      const fallback = document.createElement('p');
      fallback.className = 'marginalia-permission-explanation-note';
      fallback.textContent = approvalExplanationCopy(locale, 'fallback');
      card.append(fallback);
    } catch { /* Even a rendering failure here cannot break the approval. */ }
    return { dispose() {} };
  }
}
