/**
 * transcribe_audio for the analysis MCP server: turns a recording in the vault
 * into text with the speech-to-text model the person chose in Settings.
 * Works with any endpoint that speaks the common
 * `POST {baseUrl}/audio/transcriptions` multipart shape (OpenAI, Azure-style
 * gateways, Groq, and self-hosted Whisper servers), so a local model works
 * the same way and the recording never has to leave the computer.
 *
 * The endpoint and key come from a private file named by
 * MARGINALIA_TRANSCRIPTION_CONFIG (written by Marginalia inside its plugin
 * folder, which agents cannot read). The key never appears in tool
 * arguments, results or logs.
 */
import { readFileSync } from 'fs';
import fs from 'fs/promises';
import path from 'path';

export interface TranscriptionConfig { baseUrl: string; apiKey: string; model: string; language?: string }

export const TRANSCRIPTION_CONFIG_ENV = 'MARGINALIA_TRANSCRIPTION_CONFIG';
export const AUDIO_EXTENSIONS: Record<string, string> = {
  mp3: 'audio/mpeg', mpga: 'audio/mpeg', mpeg: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4',
  wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac',
};
/** Most hosted services refuse uploads over 25 MB. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export const TRANSCRIBE_AUDIO_TOOL = {
  name: 'transcribe_audio',
  description: 'Turn a recording in the vault (mp3, m4a, wav, webm, mp4, mpeg, ogg, flac; up to 25 MB) into text with the speech-to-text model chosen in Marginalia settings. Use when the person asks for a transcript, quotes, or a summary of an interview, meeting, voice memo or video sound track. Set save to true to keep the transcript as a note (default folder Marginalia/Transcripts). Machine transcripts make mistakes with names, numbers, accents and crosstalk: say so, and quote from the transcript only as "the transcript reads", never as verified words. Never claim a transcript exists unless this tool returned ok: true.',
  inputSchema: {
    type: 'object', additionalProperties: false,
    properties: {
      path: { type: 'string', description: 'Vault-relative path to the recording.' },
      language: { type: 'string', description: 'Spoken language as an ISO-639-1 code such as en, es or ar. Leave out to let the model detect it.' },
      prompt: { type: 'string', description: 'Optional spellings to help the model: names, places, terms.' },
      save: { type: 'boolean', description: 'Save the transcript as a Markdown note (default false).' },
      folder: { type: 'string', description: 'Vault-relative folder for the saved note (default Marginalia/Transcripts).' },
    },
    required: ['path'],
  },
};

export function readTranscriptionConfig(env: NodeJS.ProcessEnv = process.env): TranscriptionConfig | null {
  const file = env[TRANSCRIPTION_CONFIG_ENV];
  if (!file) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<TranscriptionConfig>;
    if (typeof parsed.baseUrl !== 'string' || !parsed.baseUrl.trim() || typeof parsed.model !== 'string' || !parsed.model.trim()) return null;
    return {
      baseUrl: parsed.baseUrl.trim(), apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '', model: parsed.model.trim(),
      ...(typeof parsed.language === 'string' && parsed.language.trim() ? { language: parsed.language.trim() } : {}),
    };
  } catch { return null; }
}

export interface TranscriptionToolContext {
  workspaceRoot: string;
  readOnly: boolean;
  resolveWorkspacePath: (value: string, options?: { allowMissing?: boolean }) => string;
  /** Resolves the recording; may reach approved folders outside the vault. Defaults to resolveWorkspacePath. */
  resolveSourcePath?: (value: string) => string;
  /** Reason reading this path is refused (private or protected files), or null. */
  refuseRead?: (target: string) => string | null;
  /** Reason a write to this path is refused (protected files), or null. */
  refuseWrite?: (target: string) => string | null;
  fetchImpl?: typeof fetch;
  config?: TranscriptionConfig | null;
}

const problem = (message: string, fix: string) => ({ payload: { ok: false, error: message, fix }, isError: true });

export async function transcribeAudioTool(args: Record<string, unknown>, ctx: TranscriptionToolContext): Promise<{ payload: Record<string, unknown>; isError: boolean }> {
  const config = ctx.config === undefined ? readTranscriptionConfig() : ctx.config;
  if (!config) return problem('Transcription is not set up.', 'Tell the person: in Settings → Marginalia → Transcription, choose a provider and a speech-to-text model.');
  const rel = typeof args.path === 'string' ? args.path.trim() : '';
  if (!rel) return problem('A recording path is required.', 'Give the vault path of the recording.');
  let source: string;
  try { source = (ctx.resolveSourcePath ?? ctx.resolveWorkspacePath)(rel); } catch (err) { return problem((err as Error).message, 'Choose a recording inside the vault or an approved folder.'); }
  const readRefusal = ctx.refuseRead?.(source);
  if (readRefusal) return problem(readRefusal, 'Choose a different recording.');
  const ext = path.extname(source).slice(1).toLowerCase();
  const mime = AUDIO_EXTENSIONS[ext];
  if (!mime) return problem(`.${ext || '(none)'} is not a recording format the transcription service accepts.`, `Use one of: ${Object.keys(AUDIO_EXTENSIONS).join(', ')}. Convert other formats first.`);
  const save = args.save === true;
  if (save && ctx.readOnly) return problem('Saving a transcript writes to the vault, which this conversation cannot do.', 'Run again without save, or switch to an access level that allows vault edits.');
  let bytes: Buffer;
  try { bytes = await fs.readFile(source); } catch (err) { return problem(`Could not read the recording: ${(err as Error).message}`, 'Check the path.'); }
  if (!bytes.length) return problem('The recording is empty.', 'Check the file.');
  if (bytes.length > MAX_AUDIO_BYTES) return problem(`The recording is ${(bytes.length / 1048576).toFixed(1)} MB; the limit is 25 MB.`, 'Split it into shorter parts or save it at a lower bit rate, then transcribe each part.');
  const language = typeof args.language === 'string' && /^[a-z]{2,3}$/i.test(args.language.trim()) ? args.language.trim().toLowerCase() : config.language;
  const hint = typeof args.prompt === 'string' ? args.prompt.trim().slice(0, 2000) : '';

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), path.basename(source));
  form.append('model', config.model);
  form.append('response_format', 'json');
  if (language) form.append('language', language);
  if (hint) form.append('prompt', hint);

  const doFetch = ctx.fetchImpl ?? fetch;
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`;
  let body: { text?: string; language?: string; duration?: number; error?: { message?: string } | string };
  try {
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
      body: form,
      signal: AbortSignal.timeout(600_000),
    });
    const text = await response.text();
    try { body = JSON.parse(text) as typeof body; } catch { body = response.ok ? { text } : { error: { message: text.slice(0, 300) } }; }
    if (!response.ok) {
      const detail = typeof body.error === 'string' ? body.error : body.error?.message;
      return problem(`The transcription service refused the request (HTTP ${response.status}): ${detail ?? 'no details'}`.slice(0, 600), 'Say what the service said. If it names the model, file or language, adjust that; otherwise check the transcription settings.');
    }
  } catch (err) {
    return problem(`Could not reach the transcription service: ${(err as Error).message}`, 'Check the transcription provider address in Settings and the network connection.');
  }
  const transcript = typeof body.text === 'string' ? body.text.trim() : '';
  if (!transcript) return problem('The transcription service returned no text.', 'Check that the recording has speech and that the chosen model is a speech-to-text model.');

  const inside = !path.relative(ctx.workspaceRoot, source).startsWith('..') && !path.isAbsolute(path.relative(ctx.workspaceRoot, source));
  const sourceRel = inside ? path.relative(ctx.workspaceRoot, source).split(path.sep).join('/') : source;
  let savedPath: string | undefined;
  if (save) {
    let folder: string;
    try {
      folder = ctx.resolveWorkspacePath(typeof args.folder === 'string' && args.folder.trim() ? args.folder.trim() : 'Marginalia/Transcripts', { allowMissing: true });
    } catch (err) {
      return problem((err as Error).message, 'Choose a folder inside the vault.');
    }
    await fs.mkdir(folder, { recursive: true });
    const base = path.basename(source, path.extname(source)).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) || 'recording';
    let target = path.join(folder, `${base} transcript.md`);
    for (let k = 2; await fs.access(target).then(() => true, () => false); k++) target = path.join(folder, `${base} transcript ${k}.md`);
    const refusal = ctx.refuseWrite?.(target);
    if (refusal) return problem(refusal, 'Choose a different folder.');
    const note = [
      '---', `source: ${inside ? `"[[${sourceRel}]]"` : JSON.stringify(sourceRel)}`, `model: ${JSON.stringify(config.model)}`, `transcribed: ${new Date().toISOString().slice(0, 10)}`,
      ...(body.language || language ? [`language: ${body.language || language}`] : []), 'kind: machine transcript', '---', '',
      '> Machine transcript. Check names, numbers and quotes against the recording before you rely on them.', '',
      transcript, '',
    ].join('\n');
    await fs.writeFile(target, note, { flag: 'wx' });
    savedPath = path.relative(ctx.workspaceRoot, target).split(path.sep).join('/');
  }
  const limit = 60_000;
  return {
    payload: {
      ok: true, model: config.model, source: sourceRel,
      ...(body.language || language ? { language: body.language || language } : {}),
      ...(typeof body.duration === 'number' ? { durationSeconds: Math.round(body.duration) } : {}),
      characters: transcript.length,
      text: transcript.length > limit ? `${transcript.slice(0, limit)}…` : transcript,
      ...(transcript.length > limit ? { truncated: true } : {}),
      ...(savedPath ? { savedFiles: [savedPath], show: `[[${savedPath}]]` } : {}),
      note: `Machine transcript from ${config.model}. It can mishear names, numbers and overlapping speech; tell the person to check quotes against the recording.${transcript.length > limit ? (savedPath ? ' The text above is cut short; the saved note has all of it.' : ' The text above is cut short; run again with save: true to keep all of it.') : ''}`,
    },
    isError: false,
  };
}
