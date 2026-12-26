/**
 * generate_image for the analysis MCP server: makes a picture from a
 * prompt with the image model the person chose in Settings, and saves it in
 * the vault. Works with any endpoint that speaks the common
 * `POST {baseUrl}/images/generations` shape (OpenAI, Azure-style gateways,
 * many self-hosted servers), so an internal image model works the same way.
 *
 * The endpoint and key come from a private file named by
 * MARGINALIA_IMAGE_CONFIG (written by Marginalia inside its plugin folder,
 * which agents cannot read). The key never appears in tool arguments,
 * results or logs.
 */
import { readFileSync } from 'fs';
import fs from 'fs/promises';
import path from 'path';

export interface ImageConfig { baseUrl: string; apiKey: string; model: string; size?: string }

export const IMAGE_CONFIG_ENV = 'MARGINALIA_IMAGE_CONFIG';
const SIZES = ['auto', '1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792', '512x512', '256x256'];

export const GENERATE_IMAGE_TOOL = {
  name: 'generate_image',
  description: 'Create a picture from a text description with the image model chosen in Marginalia settings, and save it in the vault (default folder Marginalia/Images). Use for illustrations, concept art, icons and visual drafts the person asks for, not for charts or diagrams of data (use the chart and report tools, which show real values). Describe subject, style, composition and any text exactly. The result gives the saved path; show the picture by putting ![[path]] in your reply. Never claim an image was generated unless this tool returned ok: true. A saved file is not proof it displayed: never claim Preview loaded it without an explicit load confirmation. If generation or display fails, report only the actual error; do not invent protected-folder explanations or regenerate unless asked. Generated images are illustrations, not evidence.',
  inputSchema: {
    type: 'object', additionalProperties: false,
    properties: {
      prompt: { type: 'string', description: 'What to draw: subject, style, composition, colours, any exact text.' },
      size: { type: 'string', enum: SIZES, description: 'Pixel size; leave out for the setting default.' },
      count: { type: 'integer', minimum: 1, maximum: 4, description: 'How many variations (default 1).' },
      folder: { type: 'string', description: 'Vault-relative folder to save in (default Marginalia/Images).' },
      name: { type: 'string', description: 'File name without extension (default from the prompt).' },
    },
    required: ['prompt'],
  },
};

export function readImageConfig(env: NodeJS.ProcessEnv = process.env): ImageConfig | null {
  const file = env[IMAGE_CONFIG_ENV];
  if (!file) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<ImageConfig>;
    if (typeof parsed.baseUrl !== 'string' || !parsed.baseUrl.trim() || typeof parsed.model !== 'string' || !parsed.model.trim()) return null;
    return { baseUrl: parsed.baseUrl.trim(), apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '', model: parsed.model.trim(), ...(parsed.size ? { size: parsed.size } : {}) };
  } catch { return null; }
}

export interface ImageToolContext {
  workspaceRoot: string;
  readOnly: boolean;
  resolveWorkspacePath: (value: string, options?: { allowMissing?: boolean }) => string;
  /** Reason a write to this path is refused (protected files), or null. */
  refuseWrite?: (target: string) => string | null;
  fetchImpl?: typeof fetch;
  config?: ImageConfig | null;
}

const problem = (message: string, fix: string) => ({ payload: { ok: false, error: message, fix }, isError: true });

function extensionFor(bytes: Buffer): string {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (bytes.subarray(0, 3).toString('latin1') === 'GIF') return 'gif';
  return '';
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join('-').slice(0, 60) || 'image';
}

export async function generateImageTool(args: Record<string, unknown>, ctx: ImageToolContext): Promise<{ payload: Record<string, unknown>; isError: boolean }> {
  const config = ctx.config === undefined ? readImageConfig() : ctx.config;
  if (!config) return problem('Image generation is not set up.', 'Tell the person: in Settings → Marginalia → Image generation, choose a provider and an image model.');
  if (ctx.readOnly) return problem('Saving a picture writes to the vault, which this conversation cannot do.', 'Describe the picture instead, or switch to an access level that allows vault edits.');
  const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
  if (!prompt) return problem('A prompt is required.', 'Describe what to draw.');
  if (prompt.length > 32000) return problem('The prompt is too long.', 'Shorten the description.');
  const size = typeof args.size === 'string' && SIZES.includes(args.size) ? args.size : config.size;
  const count = Number.isInteger(args.count) ? Math.min(4, Math.max(1, args.count as number)) : 1;
  let folder: string;
  try {
    folder = ctx.resolveWorkspacePath(typeof args.folder === 'string' && args.folder.trim() ? args.folder.trim() : 'Marginalia/Images', { allowMissing: true });
  } catch (err) {
    return problem((err as Error).message, 'Choose a folder inside the vault.');
  }
  const doFetch = ctx.fetchImpl ?? fetch;
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/images/generations`;
  let body: { data?: { b64_json?: string; url?: string; revised_prompt?: string }[]; error?: { message?: string } };
  try {
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) },
      body: JSON.stringify({ model: config.model, prompt, n: count, ...(size && size !== 'auto' ? { size } : {}) }),
      signal: AbortSignal.timeout(300_000),
    });
    const text = await response.text();
    try { body = JSON.parse(text) as typeof body; } catch { body = { error: { message: text.slice(0, 300) } }; }
    if (!response.ok) return problem(`The image service refused the request (HTTP ${response.status}): ${body.error?.message ?? 'no details'}`.slice(0, 600), 'Say what the service said. If it names the model, size or prompt, adjust that; otherwise check the image settings.');
  } catch (err) {
    return problem(`Could not reach the image service: ${(err as Error).message}`, 'Check the image provider address in Settings and the network connection.');
  }
  const items = Array.isArray(body.data) ? body.data : [];
  if (!items.length) return problem('The image service returned no picture.', 'Try again or rephrase the prompt.');
  await fs.mkdir(folder, { recursive: true });
  const base = typeof args.name === 'string' && args.name.trim() ? args.name.trim().replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) : `${slug(prompt)}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`;
  const saved: { path: string; bytes: number }[] = [];
  for (const [i, item] of items.entries()) {
    let bytes: Buffer;
    if (item.b64_json) bytes = Buffer.from(item.b64_json, 'base64');
    else if (item.url && /^https?:\/\//.test(item.url)) {
      const download = await doFetch(item.url, { signal: AbortSignal.timeout(120_000) });
      if (!download.ok) return problem(`Could not download the generated picture (HTTP ${download.status}).`, 'Try again.');
      bytes = Buffer.from(await download.arrayBuffer());
    } else continue;
    const ext = extensionFor(bytes);
    if (!ext) return problem('The image service returned something that is not a picture.', 'Check that the chosen model is an image model.');
    if (bytes.length > 40 * 1024 * 1024) return problem('The generated picture is too large to save.', 'Ask for a smaller size.');
    let target = path.join(folder, `${base}${items.length > 1 ? `-${i + 1}` : ''}.${ext}`);
    for (let k = 2; await fs.access(target).then(() => true, () => false); k++) target = path.join(folder, `${base}${items.length > 1 ? `-${i + 1}` : ''}-${k}.${ext}`);
    const refusal = ctx.refuseWrite?.(target);
    if (refusal) return problem(refusal, 'Choose a different folder.');
    await fs.writeFile(target, bytes, { flag: 'wx' });
    saved.push({ path: path.relative(ctx.workspaceRoot, target).split(path.sep).join('/'), bytes: bytes.length });
  }
  if (!saved.length) return problem('The image service returned no picture data.', 'Try again.');
  return {
    payload: {
      ok: true, model: config.model, images: saved, savedFiles: saved.map((s) => s.path),
      ...(items[0]?.revised_prompt ? { revisedPrompt: items[0].revised_prompt } : {}),
      show: saved.map((s) => `![[${s.path}]]`).join('\n'),
      note: 'The app will attempt to open the first saved image in Preview. Put the show lines in your reply as file links. Say it was generated by an image model, but do not claim it loaded in Preview: this result confirms saving only.',
    },
    isError: false,
  };
}
