import { randomUUID } from 'crypto';
import { remote } from 'electron';
import { readFile, realpath } from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import { D3_V7_SOURCE } from '../agent/d3Vendor';

import { t } from '../i18n/t';
/** Export through Obsidian's existing Electron engine, never an installed browser. */
export async function htmlVisualPng(vaultPath: string, inputPath: string, selector?: string): Promise<string> {
  const base = await realpath(vaultPath);
  const absolute = await realpath(path.resolve(base, inputPath));
  const relative = path.relative(base, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative) || !/\.(html?|svg)$/i.test(absolute)) throw new Error(t('Choose an HTML or SVG file inside the vault.'));
  const html = await readFile(absolute, 'utf8');
  return renderHtmlVisualPng(html, pathToFileURL(`${path.dirname(absolute)}${path.sep}`).href, selector);
}

/** Render the preview's source directly, including previews not yet saved as files. */
export async function renderHtmlVisualPng(html: string, baseHref?: string, selector?: string): Promise<string> {
  if (Buffer.byteLength(html) > 10 * 1024 * 1024) throw new Error(t('Use an HTML visual smaller than 10 MB.'));
  if (!remote?.BrowserWindow) throw new Error(t('This Obsidian build does not expose its Electron export window. Use the chart preview’s SVG/PNG export instead; do not install Chromium.'));
  const window = new remote.BrowserWindow({ show: false, width: 1200, height: 900, backgroundColor: '#ffffff', webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, offscreen: true, backgroundThrottling: false, partition: `marginalia-visual-${randomUUID()}` } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.session.on('will-download', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: file:; font-src data: file:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri file:">`;
    const baseUrl = (baseHref ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const source = `<!doctype html>${csp}${baseUrl ? `<base href="${baseUrl}">` : ''}<style>html,body{margin:0;background:white}*,*::before,*::after{animation:none!important;transition:none!important}</style><script>window.__printing=true;</script><script>${D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script')}</script>${html.replace(/<!doctype[^>]*>/gi, '')}`;
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(source)}`);
    const rect = await window.webContents.executeJavaScript(`(async () => {
      if (window.marginaliaVisualReady) await window.marginaliaVisualReady;
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode().catch(() => { throw new Error('An image in the HTML could not be loaded. Embed its bytes as a data URL.'); })));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const selector = ${JSON.stringify(selector ?? null)};
      const target = selector ? document.querySelector(selector) : document.body;
      if (!target) throw new Error('The selected visual was not found in the HTML.');
      const bounds = target.getBoundingClientRect();
      const width = Math.ceil(selector ? bounds.width : Math.max(target.scrollWidth, bounds.width));
      const height = Math.ceil(selector ? bounds.height : Math.max(target.scrollHeight, bounds.height));
      if (width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 32000000) throw new Error('Choose a visual between 1 and 8192 pixels per side, up to 32 million pixels.');
      return {x: Math.max(0, Math.floor(bounds.x)), y: Math.max(0, Math.floor(bounds.y)), width, height};
    })()`) as { x: number; y: number; width: number; height: number };
    // Resize the offscreen viewport before capture so the complete selected layout is painted.
    window.setContentSize(Math.max(1200, rect.x + rect.width), Math.max(900, rect.y + rect.height));
    const finalRect = await window.webContents.executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'document.body'};
      const r = target.getBoundingClientRect();
      resolve({x: Math.max(0, Math.floor(r.x)), y: Math.max(0, Math.floor(r.y)), width: Math.ceil(${selector ? 'r.width' : t('Math.max(target.scrollWidth, r.width)')}), height: Math.ceil(${selector ? 'r.height' : t('Math.max(target.scrollHeight, r.height)')})});
    })))`) as { x: number; y: number; width: number; height: number };
    if (finalRect.width < 1 || finalRect.height < 1 || finalRect.x + finalRect.width > 8192 || finalRect.y + finalRect.height > 8192 || finalRect.width > 8192 || finalRect.height > 8192 || finalRect.width * finalRect.height > 32000000) throw new Error(t('The rendered visual is too large. Export a smaller section.'));
    const png = await window.webContents.capturePage(finalRect, { stayHidden: true });
    if (png.isEmpty()) throw new Error(t('Electron returned an empty image.'));
    return png.toDataURL();
  };
  try {
    return await Promise.race([work(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(t('HTML export timed out after 20 seconds. Use a self-contained visual with embedded resources.'))), 20000); })]);
  } finally { if (timer) clearTimeout(timer); window.destroy(); }
}
