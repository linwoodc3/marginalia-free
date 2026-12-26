import { toText } from './toText';
import { t as i18nT } from '../i18n/t';
/**
 * Checks what a connector offers against what makes it work well in chat
 * apps (Marginalia, ChatGPT, Claude). `problem` breaks something or breaks
 * the MCP rules; `advice` is a rule of thumb that helps a model use it.
 * Messages say what to change, for the connector's developer, in plain words.
 */

export interface McpTool {
  name?: unknown;
  title?: unknown;
  description?: unknown;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

export interface McpNamed {
  name?: unknown;
  uri?: unknown;
  uriTemplate?: unknown;
  description?: unknown;
  mimeType?: unknown;
}

export interface Finding {
  level: 'problem' | 'advice';
  /** The tool, resource or prompt it's about; empty for the connector as a whole. */
  subject: string;
  message: string;
}

/** About four characters per token: rough, but enough to compare connectors. */
export function estimateTokens(value: unknown): number {
  return Math.ceil(JSON.stringify(value ?? '').length / 4);
}

/** The visual a tool shows in apps that support MCP Apps or the ChatGPT Apps SDK, if any. */
export function toolVisualUri(tool: McpTool): string | null {
  const meta = tool._meta ?? {};
  const ui = meta.ui as { resourceUri?: unknown } | undefined;
  if (ui && typeof ui.resourceUri === 'string') return ui.resourceUri;
  if (typeof meta['ui/resourceUri'] === 'string') return meta['ui/resourceUri'];
  if (typeof meta['openai/outputTemplate'] === 'string') return meta['openai/outputTemplate'];
  return null;
}

/** What the tool says about itself: only reads, may delete or overwrite, or not stated. */
export function toolEffect(tool: McpTool): 'reads' | 'changes' | 'destructive' | 'unknown' {
  const a = tool.annotations ?? {};
  if (a.readOnlyHint === true) return 'reads';
  if (a.destructiveHint === true) return 'destructive';
  if (a.readOnlyHint === false) return 'changes';
  return 'unknown';
}

const SPEC_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const STRICT_NAME = /^[A-Za-z0-9_-]{1,64}$/;

export function lintConnector(connectorName: string, tools: McpTool[], extras: { instructions?: string; resources?: McpNamed[]; prompts?: McpNamed[] } = {}): Finding[] {
  const findings: Finding[] = [];
  const add = (level: Finding['level'], subject: string, message: string) => findings.push({ level, subject, message });

  const seen = new Map<string, number>();
  for (const tool of tools) seen.set(toText(tool.name ?? ''), (seen.get(toText(tool.name ?? '')) ?? 0) + 1);
  for (const [name, count] of seen) if (count > 1) add('problem', name, `${count} tools share this name. Names must be unique; the model can only call one of them.`);

  if (tools.length > 40) add('advice', '', `${tools.length} tools. Models pick less reliably from long lists, and some apps limit how many tools they load. Consider grouping them, or letting people turn some off.`);
  const tokens = estimateTokens(tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })));
  if (tokens > 8000) add('advice', '', i18nT("The tool descriptions and inputs take about {0} tokens in every conversation that loads this connector. Shorter descriptions and simpler inputs leave more room for the work.", tokens.toLocaleString()));
  if (!extras.instructions?.trim() && tools.length > 5) add('advice', '', i18nT('The connector gives no instructions. A few sentences on when to use it, and which tool to start with, help the model choose.'));

  for (const tool of tools) {
    const name = typeof tool.name === 'string' ? tool.name : '';
    if (!name) { add('problem', i18nT('(no name)'), i18nT('A tool has no name.')); continue; }
    if (!SPEC_NAME.test(name)) add('problem', name, i18nT('Tool names should use only letters, digits, _ - and . (1–128 characters). Some apps reject other names.'));
    else if (!STRICT_NAME.test(name)) add('advice', name, i18nT('Some apps (including OpenAI’s) allow only letters, digits, _ and -, up to 64 characters.'));
    const shown = `${connectorName}_${name}`;
    if (shown.length > 64) add('advice', name, i18nT("Apps that put the connector name in front see “{0}” ({1} characters); some cut names off at 64.", shown, shown.length));

    const description = typeof tool.description === 'string' ? tool.description.trim() : '';
    if (!description) add('problem', name, i18nT('No description. The model decides whether to use a tool from its description, so without one it is guessed at or ignored.'));
    else if (description.length < 25) add('advice', name, i18nT('The description is very short. Say what it does, when to use it, and what it returns.'));
    else if (description.length > 1024) add('advice', name, i18nT("The description is {0} characters. Lead with what it does; long text costs tokens in every conversation.", description.length));

    const schema = tool.inputSchema as { type?: unknown; properties?: Record<string, { description?: unknown }>; required?: unknown } | undefined;
    if (!schema || typeof schema !== 'object') add('problem', name, i18nT('No input schema. Even a tool with no inputs needs {"type": "object"}.'));
    else {
      if (schema.type !== 'object') add('problem', name, i18nT('The input schema must be {"type": "object"} at the top.'));
      const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
      const undocumented = Object.entries(properties).filter(([, p]) => !(p && typeof p.description === 'string' && p.description.trim())).map(([k]) => k);
      if (undocumented.length) add('advice', name, i18nT("Inputs without a description: {0}. The model fills inputs from their descriptions.", undocumented.join(', ')));
      if (Array.isArray(schema.required)) {
        const unknown = schema.required.filter((r) => typeof r !== 'string' || !(r in properties));
        if (unknown.length) add('problem', name, i18nT("Required inputs that aren’t defined: {0}.", unknown.join(', ')));
      }
    }
    if (toolEffect(tool) === 'unknown') add('advice', name, i18nT('It doesn’t say whether it only reads or can change things. Set readOnlyHint (and destructiveHint for deletes); apps use them to decide when to ask the person first.'));
  }

  for (const resource of extras.resources ?? []) {
    const subject = toText(resource.name ?? resource.uri ?? resource.uriTemplate ?? '(resource)');
    if (!(typeof resource.description === 'string' && resource.description.trim())) add('advice', subject, i18nT('This resource has no description.'));
  }
  for (const prompt of extras.prompts ?? []) {
    const subject = toText(prompt.name ?? '(prompt)');
    if (!(typeof prompt.description === 'string' && prompt.description.trim())) add('advice', subject, i18nT('This prompt has no description, so people won’t know what it does.'));
  }
  return findings;
}

/* ---------- Try a tool: a form from the input schema ---------- */

export interface SchemaField {
  name: string;
  label: string;
  description: string;
  required: boolean;
  /** text, number, integer, boolean, choice, list (of plain values, one per line) or json (anything else). */
  kind: 'text' | 'number' | 'integer' | 'boolean' | 'choice' | 'list' | 'json';
  choices?: string[];
  /** The schema's own values for each choice (numbers stay numbers). */
  choiceValues?: unknown[];
  defaultValue?: unknown;
  /** For list: the item type. */
  itemKind?: 'text' | 'number' | 'integer' | 'boolean';
}

function plainKind(schema: Record<string, unknown> | undefined): SchemaField['kind'] {
  if (!schema) return 'json';
  if (Array.isArray(schema.enum) && schema.enum.every((v) => typeof v === 'string' || typeof v === 'number')) return 'choice';
  const type = Array.isArray(schema.type) ? (schema.type as unknown[]).find((t) => t !== 'null') : schema.type;
  if (type === 'string') return 'text';
  if (type === 'number') return 'number';
  if (type === 'integer') return 'integer';
  if (type === 'boolean') return 'boolean';
  if (type === 'array') {
    const items = plainKind(schema.items as Record<string, unknown> | undefined);
    return items === 'text' || items === 'number' || items === 'integer' || items === 'boolean' ? 'list' : 'json';
  }
  return 'json';
}

export function schemaFields(schema: unknown): SchemaField[] {
  const s = (schema && typeof schema === 'object' ? schema : {}) as { properties?: Record<string, Record<string, unknown>>; required?: unknown };
  const required = new Set(Array.isArray(s.required) ? s.required.map(String) : []);
  return Object.entries(s.properties ?? {}).map(([name, prop]) => {
    const kind = plainKind(prop);
    const items = prop?.items as Record<string, unknown> | undefined;
    return {
      name,
      label: typeof prop?.title === 'string' ? prop.title : name,
      description: typeof prop?.description === 'string' ? prop.description : '',
      required: required.has(name),
      kind,
      ...(kind === 'choice' ? { choices: (prop.enum as unknown[]).map(String), choiceValues: prop.enum as unknown[] } : {}),
      ...(kind === 'list' ? { itemKind: plainKind(items) as SchemaField['itemKind'] } : {}),
      ...(prop && 'default' in prop ? { defaultValue: prop.default } : {}),
    };
  });
}

function convert(kind: SchemaField['itemKind'] | SchemaField['kind'], raw: string, label: string): unknown {
  if (kind === 'number' || kind === 'integer') {
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) throw new Error(`${label}: enter a number.`);
    if (kind === 'integer' && !Number.isInteger(n)) throw new Error(`${label}: enter a whole number.`);
    return n;
  }
  if (kind === 'boolean') {
    if (/^(true|yes|1)$/i.test(raw.trim())) return true;
    if (/^(false|no|0)$/i.test(raw.trim())) return false;
    throw new Error(`${label}: enter true or false.`);
  }
  return raw;
}

/**
 * Turns form entries into tool arguments. Empty optional fields are left
 * out, so the server's own defaults apply. Errors name the field.
 */
export function argumentsFromForm(fields: SchemaField[], values: Record<string, string | boolean | undefined>): { args: Record<string, unknown>; errors: string[] } {
  const args: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const field of fields) {
    const value = values[field.name];
    if (field.kind === 'boolean') {
      if (value === undefined || value === '') { if (field.required) args[field.name] = false; continue; }
      args[field.name] = value === true || value === 'true';
      continue;
    }
    const raw = typeof value === 'string' ? value : '';
    if (!raw.trim()) {
      if (field.required) errors.push(`${field.label} is required.`);
      continue;
    }
    try {
      if (field.kind === 'list') {
        args[field.name] = raw.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean).map((item) => convert(field.itemKind ?? 'text', item, field.label));
      } else if (field.kind === 'json') {
        try { args[field.name] = JSON.parse(raw); } catch { throw new Error(`${field.label}: enter valid JSON.`); }
      } else if (field.kind === 'choice') {
        const index = field.choices?.indexOf(raw) ?? -1;
        if (field.choices && index < 0) throw new Error(`${field.label}: choose one of ${field.choices.join(', ')}.`);
        args[field.name] = field.choiceValues?.[index] ?? raw;
      } else {
        args[field.name] = convert(field.kind, raw, field.label);
      }
    } catch (err) {
      errors.push((err as Error).message);
    }
  }
  return { args, errors };
}
