import { mkdir, writeFile } from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { shell } from 'electron';
// The built guide, set by esbuild.config.mjs (scripts/build-help.mjs). Empty in unit-test bundles.
declare const __MARGINALIA_HELP__: string | undefined;
const guide = typeof __MARGINALIA_HELP__ === 'string' ? __MARGINALIA_HELP__ : '';

export interface GuideStart { lang: string; page?: string; anchor?: string }

/** The guide with the page to open baked in: opening a file drops any #fragment on some systems. */
export function guideHtml(html: string, start: GuideStart): string {
  return html.replace('/*__START__*/', () => `window.marginaliaStart=${JSON.stringify(start).replace(/</g, '\\u003c')};`);
}

/**
 * Writes the built-in guide to a local file and opens it in the browser. No network is used.
 * The copy goes in the plugin's own folder (marginalia-help.html) so it stays with the install; the temp folder is the fallback.
 * `html` comes back so the caller can show the guide inside Obsidian when no browser opens it (a fresh Linux desktop often has none).
 */
export async function openGuide(start: GuideStart, version: string, pluginDir?: string): Promise<{ file: string; opened: boolean; html: string }> {
  const html = guideHtml(guide, start);
  let file = path.join(os.tmpdir(), `marginalia-help-${version}.html`);
  if (pluginDir) {
    try {
      await mkdir(pluginDir, { recursive: true });
      const local = path.join(pluginDir, 'marginalia-help.html');
      await writeFile(local, html, 'utf8');
      file = local;
    } catch { /* read-only folder: use the temp copy */ }
  }
  if (file.startsWith(os.tmpdir())) await writeFile(file, html, 'utf8');
  try {
    // An empty string means success.
    if (!(await shell.openPath(file))) return { file, opened: true, html };
    await shell.openExternal(pathToFileURL(file).href);
    return { file, opened: true, html };
  } catch {
    return { file, opened: false, html };
  }
}
