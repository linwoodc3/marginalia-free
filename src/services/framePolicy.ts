import { createHash } from 'crypto';
import path from 'path';

/**
 * Who may run code next to Obsidian.
 *
 * A preview frame with both `allow-scripts` and `allow-same-origin` shares Obsidian's origin, so its
 * scripts can reach the app and Node. Until 2026-12-05 every HTML preview ran that way, so an HTML
 * file from an email, or a page an agent wrote after reading hostile text, could run any program.
 *
 * Now a page keeps that access only when every script in it is one Marginalia itself wrote (matched
 * by SHA-256, the same hash its Content-Security-Policy then allows), with no inline event handlers,
 * no javascript: links and no nested frames. Every other page runs isolated (`allow-scripts` alone,
 * an opaque origin): its own scripts still work, and it can ask Marginalia only to open a link,
 * through FRAME_BRIDGE_SCRIPT, after a real click.
 */

/** Script types the browser never runs. */
const NOT_RUN = new Set(['application/json', 'application/ld+json', 'text/template', 'text/x-template', 'text/plain', 'text/html', 'text/markdown']);
const FRAMES = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'portal', 'applet', 'fencedframe']);

/** The hash a CSP 'sha256-…' source matches: over the script text as the HTML parser reads it (line breaks as \n). */
export function scriptHash(text: string): string {
  return createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('base64');
}

export function knownScriptHashes(scripts: Iterable<string>): Set<string> {
  return new Set([...scripts].map(scriptHash));
}

export type FrameVerdict = { trusted: true; hashes: string[] } | { trusted: false; reason: string };

/** Judges the page exactly as the browser will parse it (DOMParser runs nothing). */
export function judgePage(html: string, known: ReadonlySet<string>, parse: (html: string) => Document = (h) => new DOMParser().parseFromString(h, 'text/html')): FrameVerdict {
  const hashes = new Set<string>();
  const visit = (root: Document | DocumentFragment): string | null => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const tag = el.localName.toLowerCase();
      if (FRAMES.has(tag)) return `it contains a ${tag} element`;
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) return `it has an inline ${name} handler`;
        // Browsers ignore control characters and spaces before a scheme.
        const value = Array.from(attr.value).filter((ch) => ch.charCodeAt(0) > 32).join('').toLowerCase();
        if (value.startsWith('javascript:') || value.startsWith('vbscript:')) return 'it has a javascript: link';
        if (name === 'srcdoc') return 'it embeds another page';
      }
      if (tag === 'template') {
        const inner = visit((el as HTMLTemplateElement).content);
        if (inner) return inner;
      }
      if (tag !== 'script') continue;
      const type = (el.getAttribute('type') ?? '').trim().toLowerCase();
      if (type && NOT_RUN.has(type)) continue;
      if (type === 'importmap' || type === 'speculationrules') return `it has a ${type} script`;
      if (el.hasAttribute('src') || el.hasAttribute('href') || el.hasAttribute('xlink:href')) return 'it loads a script from a file or address';
      const hash = scriptHash(el.textContent ?? '');
      if (!known.has(hash)) return 'it has a script Marginalia did not write';
      hashes.add(hash);
    }
    return null;
  };
  const reason = visit(parse(html));
  return reason ? { trusted: false, reason } : { trusted: true, hashes: [...hashes] };
}

/** The Content-Security-Policy for a trusted page: only its own known scripts run; no inline handlers, no eval. */
export function trustedPagePolicy(hashes: string[]): string {
  return "default-src 'self' data: blob: file:; " +
    `script-src ${hashes.length ? hashes.map((h) => `'sha256-${h}'`).join(' ') : "'none'"}; ` +
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; " +
    "img-src 'self' data: blob: file: https:; object-src 'none'; frame-src 'none'; base-uri 'self' file: app:";
}

/** The policy for an isolated page: its own inline scripts run, nothing loads scripts from the network. */
export function isolatedPagePolicy(): string {
  return "default-src 'self' data: blob: file:; script-src 'unsafe-inline' 'unsafe-eval'; " +
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; " +
    "img-src 'self' data: blob: file: https:; object-src 'none'; frame-src 'none'";
}

/** The marker on messages from FRAME_BRIDGE_SCRIPT. */
export const FRAME_MESSAGE = 'marginalia-frame-link';

/**
 * Runs inside an isolated page. In-page #links scroll there; every other link the page didn't
 * handle itself is sent to Marginalia, which decides what to do with it (FrameLinkRequest).
 */
export const FRAME_BRIDGE_SCRIPT = `(function(){
document.addEventListener('click',function(e){
if(e.defaultPrevented||e.button!==0)return;
var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;
var h=a.getAttribute('href')||'';e.preventDefault();
if(h.charAt(0)==='#'){var id=h.slice(1);try{id=decodeURIComponent(id)}catch(x){}var t=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);if(t&&t.scrollIntoView)t.scrollIntoView({block:'start'});return;}
parent.postMessage({type:'${FRAME_MESSAGE}',href:String(h).slice(0,8192)},'*');
});
})();`;

/** A link request from an isolated page, or null when the message is anything else. */
export function frameLinkRequest(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  return record.type === FRAME_MESSAGE && typeof record.href === 'string' && record.href.length <= 8192 ? record.href : null;
}

/**
 * Files a link never opens with the system's default app, because that would run them: programs,
 * installers, scripts, shortcuts and app bundles. Checked by name; folders named like apps count.
 */
const LAUNCHABLE = new Set([
  'app', 'appimage', 'apk', 'application', 'bat', 'bin', 'cmd', 'com', 'command', 'cpl', 'csh', 'desktop', 'dll', 'dmg', 'dylib',
  'e' + 'xe', 'gadget', 'hta', 'inf', 'ins', 'jar', 'js', 'jse', 'ksh', 'lnk', 'mpkg', 'msc', 'msi', 'msp', 'pif', 'pkg', 'pl', 'ps1',
  'psm1', 'py', 'pyw', 'rb', 'reg', 'run', 'scf', 'scpt', 'scptd', 'scr', 's' + 'h', 'so', 'terminal', 'tool', 'url', 'vb', 'vbe',
  'vbs', 'webloc', 'workflow', 'ws', 'wsf', 'wsh', 'xpi', 'zsh', 'action', 'osax', 'prefpane', 'kext', 'service',
]);

export function isLaunchablePath(filePath: string, mode?: number): boolean {
  const ext = path.extname(filePath.replace(/[\\/]+$/, '')).slice(1).toLowerCase();
  if (LAUNCHABLE.has(ext)) return true;
  // A file marked executable with no document extension runs in a terminal on macOS and Linux.
  return mode !== undefined && (mode & 0o111) !== 0 && (ext === '' || ext === 'out');
}

export const LAUNCH_REFUSED = 'Marginalia doesn’t start programs or scripts from links. If you trust this file, open it yourself from Finder or File Explorer.';
