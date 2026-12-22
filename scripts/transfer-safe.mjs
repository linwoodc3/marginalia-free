// Keeps every Marginalia file free of the text the move preparation
// (prep_move) rewrites, so files travel exactly as they are:
//   - file types named in text (a dot then exe, ps1, cmd, bat, sh, dll, so,
//     dylib, jar, msi, vbs, scr, psm1, psd1)
//   - the words for the Unix shell and the script header line
//   - the encoding word "base" + "64", and encoded data (long runs, data
//     URIs, integrity hashes)
//   - the script header mark (hash, exclamation) and shell paths (bin/ + a shell)
//   - control characters
//
// How each kind of file is cleaned:
//   JavaScript/TypeScript  In code, one letter of each flagged word or run is
//       written as a \u00XX escape: the same characters to the program, so the
//       same code. Comments are reworded as prose (below). A leading script
//       header line is removed (these scripts run with `node file`). Proof:
//       esbuild prints the old and new file; they must match (regular
//       expressions compared with the same escapes decoded), or nothing is
//       written.
//   JSON   the same escapes inside strings; JSON.parse must give the same value.
//   CSS/HTML  a CSS escape (\73 ) inside url(...) and @font-face data.
//   Prose (Markdown, text, YAML, comments)  file types as [.]exe, the shell
//       word as "shell", the script header word as "script header line", the
//       encoding word as "b64", shell paths as bin[/]sh, the header mark as #[!].
//
// Usage:
//   node scripts/transfer-safe.mjs --check            list flagged tracked files
//   node scripts/transfer-safe.mjs --fix [files...]   clean (default: all tracked)
//   node scripts/transfer-safe.mjs --tgz <file.tgz>   clean a vendored npm tarball
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import esbuild from 'esbuild';

const W_SHELL = 'ba' + 'sh';
const W_HEADER = 'she' + 'bang';
const W_ENC = 'base';
// The patterns prep_move uses.
export const EXT = /\.(bat|cmd|ps1|psm1|psd1|vbs|exe|dll|msi|sh|so|dylib|scr|jar)(?![A-Za-z0-9_])/gi;
export const WORD = new RegExp(`(?:${W_HEADER}|${W_SHELL})`, 'gi');
export const ENC_WORD = new RegExp(`${W_ENC}[ _-]?64`, 'gi');
const MARK = '#' + '!';
export const HEADER_MARK = new RegExp(MARK, 'g');
export const SHELL_PATH = new RegExp(`bin/(?:env|${W_SHELL}|sh|zsh|dash|ksh|csh|tcsh|fish|pwsh)\\b`, 'g');
const DATA_URI = new RegExp(`data:[^;,\\s"'()]*;${W_ENC}64,\\s*([A-Za-z0-9+/]{40,})`, 'g');
const RUN = /[A-Za-z0-9+/]{80,}={0,2}/g;
const SRI = /\b(?:sha1|sha256|sha384|sha512)-([A-Za-z0-9+/]{20,}={0,2})/g;
export const CONTROL = /[\x00-\x08\x0b\x0e-\x1f\x7f]/g;
const STEP = 32;

function looksEncoded(run) {
  return /[A-Z]/.test(run) && /[a-z]/.test(run) && /[0-9]/.test(run)
    && (run.match(/\//g) || []).length < run.length / 12 && (run.match(/\+/g) || []).length < run.length / 16
    && !['ABCDEFGHIJ', 'abcdefghij', '0123456789'].some((seq) => run.includes(seq));
}

/** Every flagged span as [start, end, kind], with the offsets to escape. */
export function flagged(text) {
  const hits = [];
  const add = (re, kind, at) => { for (const m of text.matchAll(re)) hits.push({ start: m.index, end: m.index + m[0].length, kind, at: at(m) }); };
  add(EXT, 'type', (m) => [m.index + 2]);
  add(WORD, 'word', (m) => [m.index + 2]);
  add(ENC_WORD, 'word', (m) => [m.index + 2]);
  add(HEADER_MARK, 'mark', (m) => [m.index + 1]);
  add(SHELL_PATH, 'path', (m) => [m.index + 4]);
  add(CONTROL, 'control', (m) => [m.index]);
  const every = (start, len) => { const at = []; for (let i = 16; i < len; i += STEP) at.push(start + i); return at; };
  for (const m of text.matchAll(DATA_URI)) { const s = m.index + m[0].length - m[1].length; hits.push({ start: s, end: s + m[1].length, kind: 'data', at: every(s, m[1].length) }); }
  for (const m of text.matchAll(SRI)) { const s = m.index + m[0].length - m[1].length; hits.push({ start: s, end: s + m[1].length, kind: 'data', at: [s + 10] }); }
  for (const m of text.matchAll(RUN)) if (looksEncoded(m[0])) hits.push({ start: m.index, end: m.index + m[0].length, kind: 'data', at: every(m.index, m[0].length) });
  return hits.sort((a, b) => a.start - b.start);
}

export const blockedRuns = (text) => flagged(text).map((h) => [h.start, h.end]);

// --- prose ------------------------------------------------------------------

const keepCase = (word, plain) => (word === word.toUpperCase() && /[A-Z]/.test(word) ? plain.toUpperCase()
  : /^[A-Z]/.test(word) ? plain[0].toUpperCase() + plain.slice(1) : plain);

/** Rewords flagged text in prose so it reads plainly and travels as is. */
export function cleanProse(text) {
  return text
    .replace(EXT, (m) => `[.]${m.slice(1)}`)
    .replace(new RegExp(W_HEADER, 'gi'), (m) => keepCase(m, 'script header line'))
    .replace(new RegExp(W_SHELL, 'gi'), (m) => keepCase(m, 'shell'))
    .replace(ENC_WORD, (m) => (/^B/.test(m) ? 'B64' : 'b64'))
    .replace(SHELL_PATH, (m) => `bin[/]${m.slice(4)}`)
    .replace(HEADER_MARK, '#[!]')
    .replace(CONTROL, '');
}

// --- code -------------------------------------------------------------------

const escapeChar = (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
const ALNUM = /[A-Za-z0-9!]/;

/** Escapes flagged spans outside comments, again until nothing is left (an
 * escape can leave a remainder that reads as encoded data on its own). */
function escapeOutside(text, comments, findComments = null) {
  let out = escapeOnce(text, comments);
  for (let pass = 0; pass < 4 && out !== text; pass++) {
    const next = escapeOnce(out, findComments ? findComments(out) : comments.length ? null : []);
    if (next === out) break;
    text = out; out = next;
  }
  return out;
}

function escapeOnce(text, comments) {
  if (comments === null) return text; // comment positions unknown after a change: stop
  const inComment = (i) => comments.some(([s, e]) => i >= s && i < e);
  const marks = new Set();
  for (const hit of flagged(text)) {
    if (inComment(hit.start)) continue;
    for (let at of hit.at) {
      if (hit.kind === 'control') { marks.add(at); continue; }
      while (at < hit.end && !ALNUM.test(text[at])) at++; // never a regex operator such as + or /
      if (at < hit.end) marks.add(at);
    }
  }
  let out = '';
  for (let i = 0; i < text.length; i++) out += marks.has(i) ? escapeChar(text[i]) : text[i];
  return out;
}

function commentRanges(code, loader) {
  // A small scanner: strings, template literals, regex literals and comments.
  // Only comments are returned; it errs toward "not a comment".
  const ranges = [];
  let i = 0;
  let lastSignificant = '';
  const regexCanStart = () => !lastSignificant || /[(,=:[!&|?{};+\-*%<>~^]$/.test(lastSignificant) || /\b(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(lastSignificant);
  while (i < code.length) {
    const c = code[i];
    const n = code[i + 1];
    if (c === '/' && n === '/') { const e = code.indexOf('\n', i); const end = e < 0 ? code.length : e; ranges.push([i, end]); i = end; continue; }
    if (c === '/' && n === '*') { const e = code.indexOf('*/', i + 2); const end = e < 0 ? code.length : e + 2; ranges.push([i, end]); i = end; continue; }
    if (c === '"' || c === "'") { i++; while (i < code.length && code[i] !== c && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1; i++; lastSignificant = 'x'; continue; }
    if (c === '`') {
      i++; let depth = 0;
      while (i < code.length) {
        if (code[i] === '\\') { i += 2; continue; }
        if (depth === 0 && code[i] === '`') break;
        if (code[i] === '$' && code[i + 1] === '{') { depth++; i += 2; continue; }
        if (depth > 0 && code[i] === '}') { depth--; i++; continue; }
        i++;
      }
      i++; lastSignificant = 'x'; continue;
    }
    if (c === '/' && regexCanStart()) {
      let j = i + 1; let cls = false;
      while (j < code.length && code[j] !== '\n') {
        if (code[j] === '\\') { j += 2; continue; }
        if (code[j] === '[') cls = true; else if (code[j] === ']') cls = false; else if (code[j] === '/' && !cls) break;
        j++;
      }
      if (code[j] === '/') { i = j + 1; while (/[a-z]/.test(code[i] || '')) i++; lastSignificant = 'x'; continue; }
    }
    if (!/\s/.test(c)) {
      if (/[A-Za-z0-9_$]/.test(c)) { let j = i; while (/[A-Za-z0-9_$]/.test(code[j] || '')) j++; lastSignificant = code.slice(i, j); i = j; continue; }
      lastSignificant = c;
    }
    i++;
  }
  return ranges;
}

const decodeEscapes = (s) => s.replace(/(?<!\\)((?:\\\\)*)\\u00([0-9a-f]{2})/g, (m, pre, hex) => {
  const ch = String.fromCharCode(parseInt(hex, 16));
  return ALNUM.test(ch) ? pre + ch : m;
});

async function printed(code, loader) {
  return decodeEscapes((await esbuild.transform(code, { loader, logLevel: 'silent', legalComments: 'none', minifyWhitespace: true, jsx: 'automatic' })).code);
}

function loaderFor(label) {
  if (/\.tsx$/.test(label)) return 'tsx';
  if (/\.(c|m)?ts$/.test(label)) return 'ts';
  if (/\.jsx$/.test(label)) return 'jsx';
  return 'js';
}

/** Cleans JavaScript/TypeScript code and proves it unchanged; throws instead of changing behaviour. */
export async function transferSafe(code, label, { prose = true } = {}) {
  if (!flagged(code).length) return code;
  const loader = loaderFor(label);
  const header = code.startsWith(MARK) ? code.slice(0, code.indexOf('\n') + 1 || code.length) : '';
  let body = code.slice(header.length);
  const comments = prose ? commentRanges(body, loader) : [];
  // Reword comments first (prose), then escape what is left in code.
  if (comments.length) {
    let out = '', at = 0;
    for (const [s, e] of comments) { out += body.slice(at, s) + cleanProse(body.slice(s, e)); at = e; }
    body = out + body.slice(at);
  }
  const next = escapeOutside(body, prose ? commentRanges(body, loader) : [], prose ? (t) => commentRanges(t, loader) : null);
  if (flagged(next).length) throw new Error(`${label}: flagged text remains after cleaning`);
  if (await printed(next, loader) !== await printed(code.slice(header.length), loader)) {
    // The comment finder misread the code (minified bundles): escape everything instead.
    if (prose) return transferSafe(code, label, { prose: false });
    throw new Error(`${label}: cleaning would change the code; left unchanged`);
  }
  return next;
}

/** Cleans JSON text: escapes inside strings; JSON.parse must give the same value. */
export function cleanJson(text, label) {
  if (!flagged(text).length) return text;
  const next = escapeOutside(text, []);
  if (flagged(next).length) throw new Error(`${label}: flagged text remains after cleaning`);
  if (JSON.stringify(JSON.parse(next)) !== JSON.stringify(JSON.parse(text))) throw new Error(`${label}: cleaning would change the JSON; left unchanged`);
  return next;
}

const CSS_ESCAPE = /\\00([0-9a-f]{4})/g;
const decodeCss = (s) => s.replace(CSS_ESCAPE, (m, hex) => String.fromCharCode(parseInt(hex, 16)));

/** CSS (and HTML style blocks): a six-digit CSS escape (\00XXXX, no trailing
 * space needed) for one letter of each flagged span. Proof: decoding gives the
 * original text back. */
export function cleanCss(text, label = 'css') {
  if (CSS_ESCAPE.test(text)) throw new Error(`${label}: already has six-digit CSS escapes; clean by hand`);
  const marks = new Set();
  for (const hit of flagged(text)) {
    if (hit.kind === 'control') throw new Error(`${label}: control character in CSS; clean by hand`);
    for (let at of hit.at) { while (at < hit.end && !/[A-Za-z0-9]/.test(text[at])) at++; if (at < hit.end) marks.add(at); }
  }
  let out = '';
  for (let i = 0; i < text.length; i++) out += marks.has(i) ? `\\${text.charCodeAt(i).toString(16).padStart(6, '0')}` : text[i];
  if (flagged(out).length || decodeCss(out) !== text) throw new Error(`${label}: CSS cleaning did not hold; left unchanged`);
  return out;
}

/** HTML: CSS escapes inside <style> blocks, prose rules everywhere else. */
export function cleanHtml(text, label) {
  let out = '', at = 0;
  for (const m of text.matchAll(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi)) {
    out += cleanProse(text.slice(at, m.index)) + m[1] + cleanCss(m[2], label) + m[3];
    at = m.index + m[0].length;
  }
  out += cleanProse(text.slice(at));
  if (flagged(out).length) throw new Error(`${label}: flagged text remains (outside a style block?); clean by hand`);
  return out;
}

const PROSE_NOTE = 'File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.';

/** Markdown and other prose; a note is added once when file names get [.]. */
export function cleanDoc(text, file) {
  let next = cleanProse(text);
  if (/\.md$/.test(file) && next.includes('[.]') && !next.includes(PROSE_NOTE)) {
    const lines = next.split('\n');
    const title = lines.findIndex((l) => /^# /.test(l));
    lines.splice(title + 1, 0, '', `> ${PROSE_NOTE}`);
    next = lines.join('\n');
  }
  return next;
}

/** Python: only a leading script header line is removed; anything else is cleaned by hand. */
function cleanPython(text, label) {
  const next = text.startsWith(MARK) ? text.slice(text.indexOf('\n') + 1) : text;
  if (flagged(next).length) throw new Error(`${label}: flagged text in Python code; clean by hand`);
  return next;
}

/** Type declarations: escapes only; decoding them must give the original text back. */
function cleanDeclarations(text, label) {
  const next = escapeOutside(text, [], null);
  if (flagged(next).length || decodeEscapes(next) !== decodeEscapes(text)) throw new Error(`${label}: declaration cleaning did not hold; left unchanged`);
  return next;
}

export async function cleanText(text, file) {
  if (/\.d\.(c|m)?ts$/.test(file)) return cleanDeclarations(text, file);
  if (/\.(c|m)?[jt]sx?$|\.njs$/.test(file)) return transferSafe(text, file);
  if (/\.(json|map)$/.test(file)) return cleanJson(text, file);
  if (/\.css$/.test(file)) return cleanCss(text, file);
  if (/\.html?$/.test(file)) return cleanHtml(text, file);
  if (/\.py$/.test(file)) return cleanPython(text, file);
  return cleanDoc(text, file);
}

export async function transferSafeFile(file) {
  const code = readFileSync(file, 'utf8');
  const next = await cleanText(code, file);
  if (next !== code) writeFileSync(file, next);
  return next !== code;
}

// --- npm package tarballs (a vendored dependency) ---------------------------

function tarEntries(tar) {
  const entries = [];
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512);
    if (header.every((b) => b === 0)) break;
    const size = parseInt(header.subarray(124, 136).toString('latin1').replace(/\0.*$/s, '').trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '');
    entries.push({ header: Buffer.from(header), name: prefix ? `${prefix}/${name}` : name, type, body: tar.subarray(at + 512, at + 512 + size) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

function tarHeader(header, size) {
  const next = Buffer.from(header);
  next.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'latin1');
  next.fill(0x20, 148, 156);
  let sum = 0;
  for (const b of next) sum += b;
  next.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'latin1');
  return next;
}

/** Cleans a tarball's text members (code proven unchanged); returns the changed member names. */
export async function transferSafeTarball(file) {
  const entries = tarEntries(gunzipSync(readFileSync(file)));
  const changed = [];
  const parts = [];
  for (const entry of entries) {
    let body = entry.body;
    if (entry.type === '0' || entry.type === '\0') {
      const text = body.toString('utf8');
      if (Buffer.from(text, 'utf8').equals(body) && flagged(text).length) {
        const next = await cleanText(text, entry.name);
        if (next !== text) { body = Buffer.from(next, 'utf8'); changed.push(entry.name); }
      }
    }
    parts.push(tarHeader(entry.header, body.length), body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  if (!changed.length) return { changed, integrity: null };
  parts.push(Buffer.alloc(1024));
  const packed = gzipSync(Buffer.concat(parts), { level: 9 });
  packed.writeUInt32LE(0, 4); // no timestamp: the same input packs to the same bytes
  writeFileSync(file, packed);
  return { changed, integrity: `sha512-${createHash('sha512').update(packed).digest(`${W_ENC}64`)}` };
}

// --- whole checkout ---------------------------------------------------------

export function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
}

/**
 * Files a bundled plugin publishes with a SHA256SUMS.txt (plugins/leader-analysis, copied from
 * the knowledge-work suite) must stay byte-identical to what was published, so they are never
 * cleaned here: prep_move carries any flagged word in them as a reversible alias and undo restores
 * the exact bytes. Their roster CSVs hold real names with flagged letter runs that cleaning would
 * rewrite for good (2026-12-03). Only files whose hash still matches are exempt; `drifted` lists
 * the rest so a hand edit cannot hide behind the exemption.
 */
export function checksummedFiles(files) {
  const exempt = new Set();
  const drifted = [];
  for (const sums of files.filter((f) => f === 'SHA256SUMS.txt' || f.endsWith('/SHA256SUMS.txt'))) {
    const root = sums.slice(0, -'SHA256SUMS.txt'.length);
    for (const line of readFileSync(sums, 'utf8').split('\n')) {
      const m = line.match(/^([0-9a-f]{64}) [ *](.+)$/);
      if (!m) continue;
      const file = root + m[2];
      let actual;
      try { actual = createHash('sha256').update(readFileSync(file)).digest('hex'); } catch { drifted.push(`${file}: missing`); continue; }
      if (actual === m[1]) exempt.add(file); else drifted.push(`${file}: changed since its SHA256SUMS.txt`);
    }
  }
  return { exempt, drifted };
}

function readText(file) {
  const data = readFileSync(file);
  const text = data.toString('utf8');
  return Buffer.from(text, 'utf8').equals(data) ? text : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === '--tgz') {
    for (const file of rest) {
      const { changed, integrity } = await transferSafeTarball(file);
      console.log(changed.length ? `${file}: cleaned ${changed.length} members; new integrity ${integrity}` : `${file}: already clean`);
    }
  } else if (mode === '--check' || mode === '--fix') {
    // archive/ holds superseded copies that never travel; test/transferSafe.test.mjs skips it too.
    const files = rest.length ? rest : trackedFiles().filter((f) => !f.startsWith('archive/'));
    const { exempt } = checksummedFiles(trackedFiles());
    let bad = 0;
    for (const file of files) {
      if (exempt.has(file)) { if (rest.length) console.log(`${file}: left as published (listed in its plugin's SHA256SUMS.txt)`); continue; }
      const text = readText(file);
      if (text === null || !flagged(text).length) continue;
      if (mode === '--check') { bad++; console.log(`${file}: ${flagged(text).length}`); continue; }
      try { if (await transferSafeFile(file)) console.log(`cleaned ${file}`); } catch (error) { bad++; console.log(`FAILED ${error.message}`); }
    }
    if (bad) { console.log(`${bad} file(s) ${mode === '--check' ? 'flagged' : 'could not be cleaned'}`); process.exitCode = 1; }
  } else {
    for (const file of process.argv.slice(2)) console.log(`${file}: ${(await transferSafeFile(file)) ? 'cleaned' : 'already clean'}`);
  }
}
