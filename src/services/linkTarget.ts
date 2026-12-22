import path from 'path';

import { t } from '../i18n/t';
export const LINK_MAPPINGS_KEY = 'marginalia-link-mappings';
export interface LinkMapping { source: string; destination: string }
export type LinkTarget =
  | { kind: 'external'; original: string; href: string }
  | { kind: 'path'; original: string; href: string; value: string; style: 'windows' | 'posix' | 'relative' | 'location' };
export interface LinkContext { platform: string; home: string; base: string; mappings?: LinkMapping[] }
export type LinkResolution = { kind: 'external'; url: string } | { kind: 'path'; path: string } | { kind: 'error'; message: string };
/** Control characters (U+0000–U+001F and U+007F) never belong in a link. */
const controls = { test: (value: string) => Array.from(value).some((ch) => { const c = ch.charCodeAt(0); return c < 32 || c === 127; }) };
const encodePath = (value: string) => value.split('/').map(encodeURIComponent).join('/');

/** No filesystem calls, host-dependent path parsing, Unicode normalization or repeated decoding. */
export function parseLink(original: string, relative = false): LinkTarget | null {
  if (!original || controls.test(original) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(original)) return null;
  let value = original;
  let style: 'windows' | 'posix' | 'relative' | 'location';
  if (/^[a-z]:[\\/]/i.test(value) || /^\\\\[^\\]+\\[^\\]+/.test(value)) style = 'windows';
  else if (/^(?:file|smb):/i.test(value)) {
    try {
      const url = new URL(value);
      if (url.username || url.password || url.port || url.search || url.hash || /%2f|%5c/i.test(url.pathname)) return null;
      const decoded = decodeURIComponent(url.pathname);
      if (controls.test(decoded)) return null;
      if (url.hostname && url.hostname !== 'localhost') {
        if (!/^\/[^/]+/.test(decoded)) return null;
        value = `\\\\${url.hostname}${decoded.replace(/\//g, '\\')}`;
        style = 'windows';
      } else {
        if (url.protocol === 'smb:') return null;
        value = /^\/[a-z]:\//i.test(decoded) ? decoded.slice(1).replace(/\//g, '\\') : decoded;
        style = /^[a-z]:\\/i.test(value) ? 'windows' : 'posix';
      }
    } catch { return null; }
  } else if (/^location:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (!url.hostname || url.username || url.password || url.port || url.search || url.hash || /%2f|%5c/i.test(url.pathname)) return null;
      value = `location://${url.hostname}${decodeURIComponent(url.pathname)}`;
      if (controls.test(value) || value.includes('\\')) return null;
      style = 'location';
    } catch { return null; }
  } else if (/^(?:https?|mailto|tel|obsidian):/i.test(value)) {
    try {
      const url = new URL(value);
      if (url.username || url.password) return null;
      return { kind: 'external', original, href: url.href };
    } catch { return null; }
  } else if (/^~[\\/]/.test(value)) { value = `~/${value.slice(2)}`; style = 'posix'; }
  else if (value.startsWith('/') && !value.startsWith('//')) style = 'posix';
  else if (relative && !/^[a-z][\w+.-]*:/i.test(value) && !value.startsWith('\\') && !value.startsWith('/')) style = 'relative';
  else return null;
  if (style === 'windows') {
    value = value.replace(/\//g, '\\');
    const slash = value.replace(/\\/g, '/');
    const href = slash.startsWith('//')
      ? `file://${slash.slice(2).split('/')[0]}/${encodePath(slash.slice(2).split('/').slice(1).join('/'))}`
      : `file:///${slash.slice(0, 2)}/${encodePath(slash.slice(3))}`;
    return { kind: 'path', original, value, style, href };
  }
  const href = style === 'posix' && value.startsWith('/') ? `file://${encodePath(value)}` : style === 'location' ? `location://${value.slice(11).split('/')[0]}/${encodePath(value.slice(11).split('/').slice(1).join('/'))}` : encodePath(value);
  return { kind: 'path', original, value, style, href };
}

/** HTML/Markdown hrefs are URI-encoded; raw paths passed to parseLink are not. */
export function parseLinkHref(original: string, relative = false): LinkTarget | null {
  if (/^[a-z][\w+.-]*:/i.test(original) || original.startsWith('\\')) return parseLink(original, relative);
  if (original.startsWith('#') || /%2f|%5c/i.test(original)) return null;
  try {
    const value = decodeURIComponent(original.split(/[?#]/)[0]);
    const target = parseLink(value, relative);
    return target ? { ...target, original } : null;
  } catch { return null; }
}

function identity(target: Extract<LinkTarget, {kind: 'path'}>): string {
  // Windows drive letters are case-insensitive. Preserve path component case on every OS.
  return target.style === 'windows' ? target.value.replace(/^[a-z]:/i, s => s.toUpperCase()).replace(/\\/g, '/').replace(/\/$/, '') : target.value.replace(/\/$/, '');
}

export function readLinkMappings(value: unknown): LinkMapping[] {
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).filter((m): m is LinkMapping => !!m && typeof (m as LinkMapping).source === 'string' && typeof (m as LinkMapping).destination === 'string');
}

export function validateLinkMappings(mappings: LinkMapping[], ctx: Pick<LinkContext, 'platform' | 'home' | 'base'>): string | null {
  const roots = new Set<string>();
  for (const mapping of mappings) {
    const source = parseLink(mapping.source);
    const destination = parseLink(mapping.destination);
    if (source?.kind !== 'path' || destination?.kind !== 'path' || destination.style === 'location' || destination.style === 'relative') return t('Use an absolute folder path for each destination and a path or location://name/ for each source.');
    if ((ctx.platform === 'win32' && destination.style !== 'windows') || (ctx.platform !== 'win32' && destination.style !== 'posix')) return t('The destination must be a folder path on this computer.');
    const key = source.style === 'windows' ? identity(source).toLowerCase() : identity(source);
    if (roots.has(key)) return t('Each source folder can have only one mapping.');
    roots.add(key);
  }
  return null;
}

export function resolveLink(target: LinkTarget, ctx: LinkContext): LinkResolution {
  if (target.kind === 'external') return { kind: 'external', url: target.href };
  if (target.style === 'relative') {
    const api = ctx.platform === 'win32' ? path.win32 : path.posix;
    const absolute = parseLink(api.resolve(ctx.base, target.value));
    if (!absolute || absolute.kind !== 'path') return { kind: 'error', message: t('This relative link has no valid folder to resolve against.') };
    return resolveLink({ ...absolute, original: target.original }, ctx);
  }
  const source = identity(target);
  const matches = (ctx.mappings ?? []).flatMap(mapping => {
    const root = parseLink(mapping.source);
    if (root?.kind !== 'path' || root.style !== target.style) return [];
    const key = identity(root);
    const candidate = target.style === 'windows' ? source.toLowerCase() : source;
    const prefix = target.style === 'windows' ? key.toLowerCase() : key;
    return candidate === prefix || candidate.startsWith(`${prefix}/`) ? [{ mapping, key }] : [];
  }).sort((a, b) => b.key.length - a.key.length);
  if (matches.length) {
    const best = matches[0];
    if (matches[1]?.key.length === best.key.length) return { kind: 'error', message: t('This location has conflicting mappings. Check File links in Marginalia settings.') };
    const destination = parseLink(best.mapping.destination);
    if (destination?.kind !== 'path' || destination.style === 'location' || destination.style === 'relative') return { kind: 'error', message: t('This folder mapping has an invalid destination. Check File links in Marginalia settings.') };
    const resolved = resolveLink(destination, { ...ctx, mappings: [] });
    if (resolved.kind !== 'path') return resolved;
    const api = ctx.platform === 'win32' ? path.win32 : path.posix;
    const suffix = source.slice(best.key.length).replace(/^\//, '');
    const result = api.resolve(resolved.path, ...suffix.split('/'));
    const relative = api.relative(resolved.path, result);
    if (relative === '..' || relative.startsWith(`..${api.sep}`) || api.isAbsolute(relative)) return { kind: 'error', message: t('This link leaves its mapped folder. Check the original path.') };
    return { kind: 'path', path: result };
  }
  if (/^smb:\/\//i.test(target.original) && ctx.platform !== 'win32') return { kind: 'external', url: new URL(target.original).href };
  if (target.style === 'location' || (target.style === 'windows' && ctx.platform !== 'win32') || (target.style === 'posix' && ctx.platform === 'win32' && !target.value.startsWith('~/'))) return { kind: 'error', message: t('Map this location to a folder on this computer in Marginalia settings → File links. You can also right-click to copy the original link.') };
  const api = ctx.platform === 'win32' ? path.win32 : path.posix;
  const value = target.value.startsWith('~/') ? api.join(ctx.home, target.value.slice(2)) : target.value;
  return { kind: 'path', path: api.resolve(ctx.base, value) };
}

/** Bare prose is conservative. Use explicit links, quotes or a whole inline-code span for spaces. */
export function scanLinks(text: string): { start: number; end: number; target: LinkTarget }[] {
  const pattern = /(?<![\p{L}\p{N}_./\\~:%-])(?:[a-z]:[\\/]|\\\\[^\s\\]+\\|(?:https?|file|smb|location|mailto|tel|obsidian):|~\/|\/(?!\/))[^\s<>`"|]*/giu;
  const results: { start: number; end: number; target: LinkTarget }[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const quote = text[start - 1];
    const close = quote === '"' || quote === "'" ? text.indexOf(quote, start) : -1;
    let raw = close >= 0 ? text.slice(start, close) : match[0].replace(/[.,;:!?]+$/, '');
    if (close < 0) {
      for (const [left, right] of [['(', ')'], ['[', ']'], ['{', '}']]) {
        while (raw.endsWith(right) && raw.split(right).length > raw.split(left).length) raw = raw.slice(0, -1);
      }
    }
    if (results[results.length - 1]?.end > start) continue;
    const target = parseLink(raw);
    if (target && raw !== '/') results.push({ start, end: start + raw.length, target });
  }
  return results;
}

export function linkLabel(target: LinkTarget): string {
  if (target.kind === 'external') return target.original;
  const parts = target.value.replace(/\\/g, '/').replace(/\/$/, '').split('/');
  return parts[parts.length - 1] || target.original;
}
