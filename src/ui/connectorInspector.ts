import { toText } from '../services/toText';
import { App, Modal, setIcon, getLanguage } from 'obsidian';
import { interfaceLanguage, normalizeLanguageSettings, type LanguageSettings } from '../services/language';
import { connectorInspectorSafetyCopy, type ConnectorInspectorSafetyKey } from '../services/connectorInspectorSafetyCopy';
import { listAll, NeedsBrowserSignInError, openConnectorSession, type McpSession } from '../services/connectorTools';
import {
  argumentsFromForm, estimateTokens, lintConnector, schemaFields, toolEffect, toolVisualUri,
  type Finding, type McpNamed, type McpTool, type SchemaField,
} from '../services/connectorLint';
import { plainConnectorError } from '../services/connectors';

import { t as i18nT } from '../i18n/t';
/**
 * Inspect a connector: what it offers, as the model sees it; checks that
 * matter in chat apps; and trying a tool, resource or prompt by hand. For the
 * people who build connectors, and for anyone deciding whether to use one.
 */

const EFFECT_LABEL: Record<ReturnType<typeof toolEffect>, ConnectorInspectorSafetyKey> = {
  reads: 'onlyReads',
  changes: 'canChange',
  destructive: 'canDelete',
  unknown: 'unknown',
};

interface Loaded {
  tools: McpTool[];
  resources: McpNamed[];
  templates: McpNamed[];
  prompts: Array<McpNamed & { arguments?: Array<{ name: string; description?: string; required?: boolean }> }>;
  findings: Finding[];
  /** Lists the server said it has but couldn't send. */
  listErrors: string[];
}

export class ConnectorInspectorModal extends Modal {
  private session: McpSession | null = null;
  private closed = false;

  constructor(app: App, private readonly connectorName: string, private readonly config: Record<string, unknown>, private readonly languageSettings?: LanguageSettings) {
    super(app);
  }

  private copy(key: ConnectorInspectorSafetyKey, values: Record<string, string | number> = {}): string {
    return connectorInspectorSafetyCopy(interfaceLanguage(normalizeLanguageSettings(this.languageSettings), getLanguage()), key, values);
  }

  onOpen(): void {
    this.modalEl.addClass('marginalia-inspector');
    this.titleEl.setText(this.copy('inspect', { name: this.connectorName }));
    void this.load();
  }

  onClose(): void {
    this.closed = true;
    void this.session?.close();
    this.session = null;
    this.contentEl.empty();
  }

  private async load(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    const status = contentEl.createDiv({ cls: 'marginalia-inspector-status', text: this.copy('connecting'), attr: { 'aria-live': 'polite' } });
    try {
      await this.session?.close();
      this.session = await openConnectorSession(this.config, 45_000);
      if (this.closed) { await this.session.close(); return; }
      const loaded = await this.fetchEverything(this.session);
      if (this.closed) return;
      status.remove();
      this.render(loaded);
    } catch (err) {
      status.setText(err instanceof NeedsBrowserSignInError ? i18nT(err.message) : this.copy('openFailed', { name: this.connectorName, error: plainConnectorError((err as Error).message) }));
      contentEl.createEl('button', { text: this.copy('retry') }).onclick = () => void this.load();
    }
  }

  private async fetchEverything(session: McpSession): Promise<Loaded> {
    const caps = session.info.capabilities ?? {};
    const listErrors: string[] = [];
    const safely = async <T>(label: string, run: () => Promise<T[]>): Promise<T[]> => {
      try { return await run(); } catch (err) { listErrors.push(`${label}: ${(err as Error).message}`); return []; }
    };
    const tools = caps.tools ? await safely<McpTool>(i18nT('Tools'), () => listAll(session, 'tools/list', 'tools')) : [];
    const resources = caps.resources ? await safely<McpNamed>(i18nT('Resources'), () => listAll(session, 'resources/list', 'resources')) : [];
    const templates = caps.resources ? await safely<McpNamed>(i18nT('Resource templates'), () => listAll(session, 'resources/templates/list', 'resourceTemplates')) : [];
    const prompts = caps.prompts ? await safely<Loaded['prompts'][number]>(i18nT('Prompts'), () => listAll(session, 'prompts/list', 'prompts')) : [];
    const findings = lintConnector(this.connectorName, tools, { instructions: session.info.instructions, resources: [...resources, ...templates], prompts });
    return { tools, resources, templates, prompts, findings, listErrors };
  }

  private render(loaded: Loaded): void {
    const { contentEl } = this;
    const info = this.session!.info;
    const server = info.serverInfo ?? {};

    // Summary first: what it is and what it can do, in one glance.
    const summary = contentEl.createDiv({ cls: 'marginalia-inspector-summary' });
    summary.createDiv({ cls: 'marginalia-inspector-server', text: `${server.title ?? server.name ?? this.connectorName}${server.version ? ` ${server.version}` : ''}` });
    const effects = loaded.tools.map(toolEffect);
    const counts = [
      `${loaded.tools.length} ${loaded.tools.length === 1 ? 'tool' : 'tools'}`,
      effects.filter((e) => e === 'reads').length ? `${effects.filter((e) => e === 'reads').length} only read` : '',
      effects.filter((e) => e === 'changes' || e === 'destructive').length ? `${effects.filter((e) => e === 'changes' || e === 'destructive').length} can change things` : '',
      effects.filter((e) => e === 'unknown').length ? `${effects.filter((e) => e === 'unknown').length} don’t say` : '',
    ].filter(Boolean).join(', ');
    const extras = [
      loaded.resources.length + loaded.templates.length ? `${loaded.resources.length + loaded.templates.length} resources` : '',
      loaded.prompts.length ? `${loaded.prompts.length} prompts` : '',
      loaded.tools.some((t) => toolVisualUri(t)) ? `${loaded.tools.filter((t) => toolVisualUri(t)).length} with visuals` : '',
    ].filter(Boolean).join(' · ');
    summary.createDiv({ text: `${counts}${extras ? ` · ${extras}` : ''}.` });
    summary.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("About {0} tokens of tool descriptions per conversation · MCP {1} · {2}", estimateTokens(loaded.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))).toLocaleString(), info.protocolVersion ?? 'version not stated', this.config.type === 'remote' ? String(this.config.url) : i18nT("runs on this computer")) });
    if (info.instructions?.trim()) {
      const d = summary.createEl('details');
      d.createEl('summary', { text: i18nT('Its instructions to the model') });
      d.createEl('p', { cls: 'marginalia-inspector-pre', text: i18nT(info.instructions) });
    }
    for (const error of loaded.listErrors) summary.createDiv({ cls: 'marginalia-inspector-error', text: i18nT("Couldn’t list {0}", error) });

    // Tabs
    const problems = loaded.findings.filter((f) => f.level === 'problem').length;
    const tabs: Array<[string, string, (el: HTMLElement) => void]> = [
      ['tools', i18nT("Tools ({0})", loaded.tools.length), (el) => this.renderTools(el, loaded)],
      ['checks', i18nT("Checks ({0}{1} suggestions)", problems ? i18nT("{0} to fix, ", problems) : '', loaded.findings.length - problems), (el) => this.renderFindings(el, loaded.findings)],
      ...(loaded.resources.length + loaded.templates.length ? [['resources', i18nT("Resources ({0})", loaded.resources.length + loaded.templates.length), (el: HTMLElement) => this.renderResources(el, loaded)] as [string, string, (el: HTMLElement) => void]] : []),
      ...(loaded.prompts.length ? [['prompts', i18nT("Prompts ({0})", loaded.prompts.length), (el: HTMLElement) => this.renderPrompts(el, loaded)] as [string, string, (el: HTMLElement) => void]] : []),
      ['raw', i18nT('Raw'), (el) => { el.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify({ initialize: info, ...loaded, findings: undefined }, null, 2)) }); }],
    ];
    const bar = contentEl.createDiv({ cls: 'marginalia-inspector-tabs', attr: { role: 'tablist' } });
    const body = contentEl.createDiv({ cls: 'marginalia-inspector-body' });
    const select = (key: string) => {
      bar.querySelectorAll('button').forEach((b) => b.setAttr('aria-selected', String(b.dataset.tab === key)));
      body.empty();
      tabs.find(([k]) => k === key)?.[2](body);
    };
    for (const [key, label] of tabs) {
      const b = bar.createEl('button', { text: i18nT(label), attr: { role: 'tab', 'data-tab': key } });
      b.onclick = () => select(key);
    }
    select('tools');
  }

  private renderTools(el: HTMLElement, loaded: Loaded): void {
    if (!loaded.tools.length) { el.createDiv({ cls: 'setting-item-description', text: i18nT('This connector offers no tools.') }); return; }
    const filter = el.createEl('input', { cls: 'marginalia-inspector-filter', attr: { type: 'search', placeholder: i18nT('Filter tools by name or description'), 'aria-label': i18nT('Filter tools') } });
    const list = el.createDiv();
    const byTool = new Map<string, Finding[]>();
    for (const f of loaded.findings) if (f.subject) byTool.set(f.subject, [...(byTool.get(f.subject) ?? []), f]);
    const rows: Array<[McpTool, HTMLElement]> = [];
    for (const tool of loaded.tools) {
      const name = toText(tool.name ?? i18nT('(no name)'));
      const details = list.createEl('details', { cls: 'marginalia-inspector-tool' });
      const head = details.createEl('summary');
      head.createSpan({ cls: 'marginalia-inspector-name', text: i18nT(name) });
      const effect = toolEffect(tool);
      head.createSpan({ cls: `marginalia-inspector-badge is-${effect}`, text: this.copy(EFFECT_LABEL[effect]) });
      if (toolVisualUri(tool)) head.createSpan({ cls: 'marginalia-inspector-badge is-visual', text: i18nT('Shows a visual') });
      const issues = byTool.get(name) ?? [];
      if (issues.some((f) => f.level === 'problem')) head.createSpan({ cls: 'marginalia-inspector-badge is-problem', text: i18nT('Needs a fix') });
      const description = typeof tool.description === 'string' ? tool.description : '';
      head.createDiv({ cls: 'marginalia-inspector-desc-line', text: description.split('\n')[0] || i18nT('No description.') });
      details.addEventListener('toggle', () => { if (details.open && details.childElementCount === 1) this.renderToolDetail(details, tool, issues); }, { once: false });
      rows.push([tool, details]);
    }
    filter.addEventListener('input', () => {
      const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
      for (const [tool, row] of rows) {
        const text = `${toText(tool.name ?? '')} ${toText(tool.title ?? '')} ${toText(tool.description ?? '')}`.toLowerCase();
        row.toggleClass('is-hidden', !words.every((w) => text.includes(w)));
      }
    });
  }

  private renderToolDetail(details: HTMLElement, tool: McpTool, issues: Finding[]): void {
    const name = toText(tool.name ?? '');
    const box = details.createDiv({ cls: 'marginalia-inspector-tool-body' });
    if (typeof tool.title === 'string') box.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("Title: {0}", tool.title) });
    box.createEl('p', { cls: 'marginalia-inspector-pre', text: typeof tool.description === 'string' && tool.description ? i18nT(tool.description) : i18nT('No description.') });
    for (const f of issues) box.createDiv({ cls: `marginalia-inspector-finding is-${f.level}`, text: `${f.level === 'problem' ? 'Fix: ' : 'Suggestion: '}${f.message}` });
    const visual = toolVisualUri(tool);
    if (visual) box.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("Shows a visual from {0} in apps that support MCP Apps. Open it under Resources to preview.", visual) });

    const fields = schemaFields(tool.inputSchema);
    box.createEl('h4', { text: fields.length ? i18nT('Inputs') : i18nT('Inputs: none') });
    const form = box.createEl('form', { cls: 'marginalia-inspector-form' });
    const values: Record<string, string | boolean | undefined> = {};
    for (const field of fields) this.renderField(form, field, values);
    const effect = toolEffect(tool);
    let confirm: HTMLInputElement | null = null;
    if (effect !== 'reads') {
      const label = form.createEl('label', { cls: 'marginalia-inspector-confirm' });
      confirm = label.createEl('input', { type: 'checkbox' });
      label.createSpan({ text: ` ${effect === 'destructive' ? `${this.copy('canDelete')}. ` : ''}${this.copy(effect === 'unknown' ? 'unknownConfirm' : 'changeConfirm', { name: this.connectorName })}` });
    }
    const run = form.createEl('button', { cls: 'mod-cta', text: this.copy('run'), attr: { type: 'submit' } });
    const output = box.createDiv({ cls: 'marginalia-inspector-output', attr: { 'aria-live': 'polite' } });
    form.onsubmit = async (e) => {
      e.preventDefault();
      output.empty();
      const { args, errors } = argumentsFromForm(fields, values);
      if (errors.length) { for (const err of errors) output.createDiv({ cls: 'marginalia-inspector-error', text: i18nT(err) }); return; }
      if (confirm && !confirm.checked) { output.createDiv({ cls: 'marginalia-inspector-error', text: this.copy('tick') }); return; }
      run.disabled = true;
      run.setText(this.copy('running'));
      const started = Date.now();
      try {
        const result = await this.requireSession().request<Record<string, unknown>>('tools/call', { name, arguments: args }, 120_000);
        this.renderResult(output, result, Date.now() - started, args);
      } catch (err) {
        output.createDiv({ cls: 'marginalia-inspector-error', text: this.copy('failedAfter', { ms: Date.now() - started, error: (err as Error).message }) });
        output.createEl('pre', { cls: 'marginalia-inspector-json', text: `${this.copy('sent')}\n${JSON.stringify({ name, arguments: args }, null, 2)}` });
      } finally {
        run.disabled = false;
        run.setText(this.copy('run'));
      }
    };
    const schemaDetails = box.createEl('details');
    schemaDetails.createEl('summary', { text: i18nT('Input schema, as the model sees it') });
    schemaDetails.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify(tool.inputSchema ?? null, null, 2)) });
    if (tool.outputSchema) {
      const out = box.createEl('details');
      out.createEl('summary', { text: i18nT('Output schema') });
      out.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify(tool.outputSchema, null, 2)) });
    }
  }

  private renderField(form: HTMLElement, field: SchemaField, values: Record<string, string | boolean | undefined>): void {
    const row = form.createDiv({ cls: 'marginalia-inspector-field' });
    const id = `mi-${this.connectorName}-${field.name}-${Math.random().toString(36).slice(2, 8)}`;
    const label = row.createEl('label', { attr: { for: id } });
    label.createSpan({ cls: 'marginalia-inspector-name', text: i18nT(field.label) });
    label.createSpan({ cls: 'marginalia-inspector-meta', text: ` ${field.kind === 'list' ? `list of ${field.itemKind}` : field.kind}${field.required ? ', required' : ''}` });
    if (field.description) row.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT(field.description) });
    const initial = field.defaultValue;
    if (field.kind === 'boolean') {
      const box = row.createEl('input', { type: 'checkbox', attr: { id } });
      box.checked = initial === true;
      values[field.name] = initial === undefined ? undefined : box.checked;
      box.onchange = () => { values[field.name] = box.checked; };
    } else if (field.kind === 'choice') {
      const select = row.createEl('select', { attr: { id } });
      if (!field.required) select.createEl('option', { text: i18nT('(leave out)'), value: '' });
      for (const choice of field.choices ?? []) select.createEl('option', { text: i18nT(choice), value: choice });
      select.value = initial !== undefined ? toText(initial) : field.required ? (field.choices?.[0] ?? '') : '';
      values[field.name] = select.value;
      select.onchange = () => { values[field.name] = select.value; };
    } else if (field.kind === 'json' || field.kind === 'list') {
      const area = row.createEl('textarea', { attr: { id, rows: '3', placeholder: field.kind === 'list' ? i18nT('One per line') : 'JSON' } });
      area.value = initial === undefined ? '' : field.kind === 'list' && Array.isArray(initial) ? initial.join('\n') : JSON.stringify(initial, null, 2);
      values[field.name] = area.value;
      area.oninput = () => { values[field.name] = area.value; };
    } else {
      const input = row.createEl('input', { type: field.kind === 'text' ? 'text' : 'number', attr: { id, ...(field.kind === 'integer' ? { step: '1' } : { step: 'any' }) } });
      input.value = initial === undefined ? '' : toText(initial);
      values[field.name] = input.value;
      input.oninput = () => { values[field.name] = input.value; };
    }
  }

  /** A tool's answer: text, images, linked or embedded resources, structured data, and the raw reply. */
  private renderResult(el: HTMLElement, result: Record<string, unknown>, ms: number, args: Record<string, unknown>): void {
    const failed = result.isError === true;
    el.createDiv({ cls: failed ? 'marginalia-inspector-error' : 'marginalia-inspector-ok', text: this.copy(failed ? 'toolError' : 'done', { ms }) });
    for (const item of (Array.isArray(result.content) ? result.content : []) as Array<Record<string, unknown>>) {
      if (item.type === 'text') el.createEl('pre', { cls: 'marginalia-inspector-pre', text: toText(item.text ?? '') });
      else if (item.type === 'image' && typeof item.data === 'string') el.createEl('img', { cls: 'marginalia-inspector-image', attr: { src: `data:${toText(item.mimeType ?? 'image/png')};base64,${item.data}`, alt: i18nT('Image from the tool') } });
      else if (item.type === 'audio') el.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("Audio ({0}).", toText(item.mimeType ?? 'unknown type')) });
      else if (item.type === 'resource_link') el.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("Link to {0}: {1}", toText(item.name ?? item.uri ?? 'a resource'), toText(item.uri ?? '')) });
      else if (item.type === 'resource') {
        const resource = (item.resource ?? {}) as Record<string, unknown>;
        el.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT("Resource {0} ({1})", toText(resource.uri ?? ''), toText(resource.mimeType ?? 'no type')) });
        if (typeof resource.text === 'string') this.renderMaybeHtml(el, toText(resource.mimeType ?? ''), resource.text);
      } else el.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify(item, null, 2)) });
    }
    if (result.structuredContent !== undefined) {
      el.createEl('h4', { text: i18nT('Structured result') });
      el.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify(result.structuredContent, null, 2)) });
    }
    const raw = el.createEl('details');
    raw.createEl('summary', { text: i18nT("Raw request and reply (about {0} tokens of reply)", estimateTokens(result).toLocaleString()) });
    raw.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify({ arguments: args, result }, null, 2)) });
  }

  private renderResources(el: HTMLElement, loaded: Loaded): void {
    for (const resource of [...loaded.resources, ...loaded.templates]) {
      const row = el.createDiv({ cls: 'marginalia-inspector-tool' });
      const uri = typeof resource.uri === 'string' ? resource.uri : '';
      const template = typeof resource.uriTemplate === 'string' ? resource.uriTemplate : '';
      row.createDiv({ cls: 'marginalia-inspector-name', text: toText(resource.name ?? (uri || template)) });
      row.createDiv({ cls: 'marginalia-inspector-meta', text: `${uri || template}${resource.mimeType ? ` · ${toText(resource.mimeType)}` : ''}` });
      if (typeof resource.description === 'string') row.createDiv({ text: i18nT(resource.description) });
      const out = row.createDiv({ cls: 'marginalia-inspector-output' });
      const uriInput = template ? row.createEl('input', { cls: 'marginalia-inspector-filter', attr: { type: 'text', value: template, 'aria-label': i18nT('Resource address') } }) : null;
      const read = row.createEl('button', { text: template ? i18nT('Read this address') : i18nT('Read') });
      read.onclick = async () => {
        out.empty();
        read.disabled = true;
        try {
          const result = await this.requireSession().request<{ contents?: Array<Record<string, unknown>> }>('resources/read', { uri: uriInput ? uriInput.value : uri }, 60_000);
          for (const content of result.contents ?? []) {
            if (typeof content.text === 'string') this.renderMaybeHtml(out, toText(content.mimeType ?? resource.mimeType ?? ''), content.text);
            else if (typeof content.blob === 'string' && /^image\//.test(String(content.mimeType))) out.createEl('img', { cls: 'marginalia-inspector-image', attr: { src: `data:${String(content.mimeType)};base64,${content.blob}`, alt: i18nT('Resource image') } });
            else out.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(JSON.stringify(content, null, 2).slice(0, 20000)) });
          }
        } catch (err) {
          out.createDiv({ cls: 'marginalia-inspector-error', text: i18nT((err as Error).message) });
        } finally {
          read.disabled = false;
        }
      };
    }
  }

  /**
   * HTML (including MCP Apps visuals) previews in a sandboxed frame: scripts
   * run, but it can't reach Marginalia, your files or the network beyond what
   * a sandboxed page may. Apps also give visuals a bridge to the chat, which
   * this preview doesn't provide, so buttons that talk to the chat won't work.
   */
  private renderMaybeHtml(el: HTMLElement, mimeType: string, text: string): void {
    if (/html/i.test(mimeType)) {
      el.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT('Preview in a sandboxed frame. Parts that talk to the chat app won’t respond here.') });
      el.createEl('iframe', { cls: 'marginalia-inspector-frame', attr: { sandbox: 'allow-scripts', srcdoc: text, title: i18nT('Connector visual preview') } });
      const src = el.createEl('details');
      src.createEl('summary', { text: i18nT('HTML source') });
      src.createEl('pre', { cls: 'marginalia-inspector-json', text: i18nT(text.slice(0, 50000)) });
      return;
    }
    el.createEl('pre', { cls: 'marginalia-inspector-pre', text: i18nT(text.slice(0, 50000)) });
  }

  private renderPrompts(el: HTMLElement, loaded: Loaded): void {
    for (const prompt of loaded.prompts) {
      const row = el.createDiv({ cls: 'marginalia-inspector-tool' });
      row.createDiv({ cls: 'marginalia-inspector-name', text: toText(prompt.name ?? '') });
      if (typeof prompt.description === 'string') row.createDiv({ text: i18nT(prompt.description) });
      const values: Record<string, string> = {};
      for (const arg of prompt.arguments ?? []) {
        const field = row.createDiv({ cls: 'marginalia-inspector-field' });
        field.createEl('label', { text: `${arg.name}${arg.required ? ' (required)' : ''}` });
        if (arg.description) field.createDiv({ cls: 'marginalia-inspector-meta', text: i18nT(arg.description) });
        const input = field.createEl('input', { type: 'text' });
        input.oninput = () => { values[arg.name] = input.value; };
      }
      const out = row.createDiv({ cls: 'marginalia-inspector-output' });
      const get = row.createEl('button', { text: i18nT('Show the prompt') });
      get.onclick = async () => {
        out.empty();
        const missing = (prompt.arguments ?? []).filter((a) => a.required && !values[a.name]?.trim()).map((a) => a.name);
        if (missing.length) { out.createDiv({ cls: 'marginalia-inspector-error', text: i18nT("Fill in: {0}.", missing.join(', ')) }); return; }
        try {
          const result = await this.requireSession().request<{ messages?: Array<{ role?: string; content?: { type?: string; text?: string } }> }>('prompts/get', { name: prompt.name, arguments: values }, 60_000);
          for (const m of result.messages ?? []) out.createEl('pre', { cls: 'marginalia-inspector-pre', text: `${m.role ?? 'message'}: ${m.content?.type === 'text' ? m.content.text ?? '' : JSON.stringify(m.content)}` });
        } catch (err) {
          out.createDiv({ cls: 'marginalia-inspector-error', text: i18nT((err as Error).message) });
        }
      };
    }
  }

  private renderFindings(el: HTMLElement, findings: Finding[]): void {
    if (!findings.length) { el.createDiv({ cls: 'marginalia-inspector-ok', text: i18nT('No problems found. Its tools are named, described and typed the way chat apps expect.') }); return; }
    el.createDiv({ cls: 'setting-item-description', text: i18nT('“Fix” breaks something or breaks the MCP rules. “Suggestion” is a rule of thumb that helps models use it well.') });
    for (const f of [...findings].sort((a, b) => (a.level === b.level ? 0 : a.level === 'problem' ? -1 : 1))) {
      const row = el.createDiv({ cls: `marginalia-inspector-finding is-${f.level}` });
      const icon = row.createSpan({ cls: 'marginalia-inspector-finding-icon' });
      setIcon(icon, f.level === 'problem' ? 'alert-triangle' : 'lightbulb');
      row.createSpan({ text: `${f.level === 'problem' ? i18nT('Fix') : i18nT('Suggestion')}${f.subject ? ` (${f.subject})` : ''}: ${f.message}` });
    }
  }

  private requireSession(): McpSession {
    if (!this.session) throw new Error(this.copy('closed'));
    return this.session;
  }
}
