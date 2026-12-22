import { writeFile } from 'fs/promises';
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

/** Writes the built-in guide to a local file and opens it in the browser. No network is used. */
export async function openGuide(start: GuideStart, version: string): Promise<{ file: string; opened: boolean }> {
  const file = path.join(os.tmpdir(), `marginalia-help-${version}.html`);
  await writeFile(file, guideHtml(guide, start), 'utf8');
  try {
    // An empty string means success.
    if (!(await shell.openPath(file))) return { file, opened: true };
    await shell.openExternal(pathToFileURL(file).href);
    return { file, opened: true };
  } catch {
    return { file, opened: false };
  }
}
