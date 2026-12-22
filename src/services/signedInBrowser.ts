import { remote } from 'electron';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { randomBytes, timingSafeEqual } from 'crypto';
import { htmlToText, siteAllows } from '../agent/webTools';

import { t as i18nT } from '../i18n/t';
/**
 * Reading pages the person is signed in to (journals, news, intranets, work
 * apps), as evidence.
 *
 * - Marginalia's own browser session inside Obsidian (SIGNED_IN_PARTITION),
 *   never the person's everyday browser profile or its cookies. They sign in
 *   once per site in a window Marginalia opens; the session is kept on this
 *   computer by Obsidian's Electron.
 * - Only sites the person added can be read (siteAllows). A redirect to a
 *   site they did not add, such as an expired sign-in page, is refused.
 * - Tool servers reach the reader through SignedInBrowserGateway: 127.0.0.1
 *   only, a random token, no browser Origin. Only page text and links leave;
 *   cookies and passwords never do.
 * - Downloads are blocked and audio is muted; each read uses a fresh hidden
 *   window that is destroyed afterwards.
 */

export const SIGNED_IN_PARTITION = 'persist:marginalia-signed-in';
const READ_TIMEOUT_MS = 45_000;
const SETTLE_MS = 1500;
const MAX_HTML = 6 * 1024 * 1024;

interface WebContentsLike {
  on(event: string, handler: (...args: never[]) => void): void;
  session: { on(event: 'will-download', handler: (event: { preventDefault(): void }) => void): void };
  setWindowOpenHandler(handler: () => { action: 'deny' | 'allow' }): void;
  setAudioMuted(muted: boolean): void;
  executeJavaScript(code: string): Promise<unknown>;
  getURL(): string;
}
interface WindowLike {
  loadURL(url: string): Promise<void>;
  on(event: 'closed', handler: () => void): void;
  focus(): void;
  destroy(): void;
  isDestroyed(): boolean;
  webContents: WebContentsLike;
}
type WindowCtor = new (options: Record<string, unknown>) => WindowLike;
interface SessionLike { clearStorageData(options?: { origin?: string }): Promise<void> }
interface RemoteLike { BrowserWindow?: WindowCtor; session?: { fromPartition(partition: string): SessionLike } }

function electron(): RemoteLike {
  const r = remote as unknown as RemoteLike | undefined;
  if (!r?.BrowserWindow) throw new Error(i18nT('This Obsidian build does not let Marginalia open its own browser window, so signed-in sites are not available here.'));
  return r;
}

/** A site the person typed, as an origin: https:// added when missing; only http(s). */
export function normalizeSite(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error(i18nT('Enter the site’s address, such as https://www.jstor.org.'));
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error(i18nT('That is not a web address. Enter something like https://www.jstor.org.')); }
  if (!/^https?:$/.test(url.protocol)) throw new Error(i18nT('Use an address that starts with https://.'));
  return url.origin;
}

const webPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: SIGNED_IN_PARTITION, backgroundThrottling: false };

let signInWindow: WindowLike | null = null;

/** Opens a visible window on the site so the person can sign in. Resolves when they close it. */
export function openSignInWindow(site: string): Promise<void> {
  const { BrowserWindow } = electron();
  if (signInWindow && !signInWindow.isDestroyed()) signInWindow.destroy();
  const win = new BrowserWindow!({ show: true, width: 1100, height: 820, title: i18nT('Sign in for Marginalia'), autoHideMenuBar: true, webPreferences });
  signInWindow = win;
  win.webContents.session.on('will-download', (event) => event.preventDefault());
  // Some sign-in pages open a pop-up (for example "Sign in with Google"); it stays in the same session.
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow' }));
  return new Promise((resolve) => {
    win.on('closed', () => { if (signInWindow === win) signInWindow = null; resolve(); });
    void win.loadURL(site).catch(() => { /* the person sees the error page and can navigate */ });
  });
}

export interface SignedInPage { url: string; final_url: string; title: string; text: string; links: { text: string; url: string }[]; retrieved: string }

/** Reads one page with the signed-in session in a hidden window. */
export async function readSignedInPage(address: string, sites: string[]): Promise<SignedInPage> {
  if (!siteAllows(sites, address)) throw new Error(`${new URL(address).hostname} is not one of your signed-in sites.`);
  const { BrowserWindow } = electron();
  const win = new BrowserWindow!({ show: false, width: 1280, height: 900, webPreferences });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    win.webContents.setAudioMuted(true);
    win.webContents.session.on('will-download', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const work = (async () => {
      // A redirect can abort the first load; what matters is where the window ends up.
      await win.loadURL(address).catch((error: Error) => { if (!win.webContents.getURL()) throw error; });
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      return await win.webContents.executeJavaScript(`(() => ({
        url: location.href,
        title: document.title || '',
        text: document.body ? document.body.innerText : '',
        html: document.documentElement ? document.documentElement.outerHTML.slice(0, ${MAX_HTML}) : '',
      }))()`) as { url: string; title: string; text: string; html: string };
    })();
    const got = await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(i18nT('The page took more than 45 seconds to load.'))), READ_TIMEOUT_MS); })]);
    if (!siteAllows(sites, got.url)) {
      throw new Error(i18nT("The site sent Marginalia to {0}, probably a sign-in page. Ask the person to sign in again under Settings → Network and web search → Signed-in sites.", safeHost(got.url)));
    }
    const parsed = got.html ? htmlToText(got.html, got.url) : { title: '', text: '', links: [] };
    const text = (got.text || parsed.text).replace(/\n{3,}/g, '\n\n').trim();
    return { url: address, final_url: got.url, title: got.title || parsed.title, text: text.slice(0, 5_000_000), links: parsed.links.slice(0, 100), retrieved: new Date().toISOString() };
  } finally {
    if (timer) clearTimeout(timer);
    if (!win.isDestroyed()) win.destroy();
  }
}

function safeHost(address: string): string { try { return new URL(address).hostname; } catch { return 'another address'; } }

/** Signs Marginalia out of one site (its cookies and storage), or of every site. */
export async function forgetSignedInSite(site?: string): Promise<void> {
  const session = electron().session?.fromPartition(SIGNED_IN_PARTITION);
  if (!session) throw new Error(i18nT('This Obsidian build cannot clear Marginalia’s browser session.'));
  await session.clearStorageData(site ? { origin: site } : undefined);
}

/**
 * The local address tool servers call to read a signed-in page. One read at a
 * time, at most 300 an hour, so a runaway agent cannot hammer a site with the
 * person's account.
 */
export class SignedInBrowserGateway {
  private server: Server | null = null;
  private readonly token = randomBytes(32);
  private queue: Promise<unknown> = Promise.resolve();
  private reads: number[] = [];
  url = '';

  constructor(private readonly sites: () => string[], private readonly onRead?: (page: string) => void) {}

  get bearer(): string { return this.token.toString('hex'); }

  async start(): Promise<void> {
    const server = createServer((req, res) => { void this.handle(req, res); });
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()); });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error(i18nT('The signed-in page reader has no address.'));
    this.server = server;
    this.url = `http://127.0.0.1:${address.port}/read`;
  }

  private authorized(req: IncomingMessage): boolean {
    const given = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''), 'utf8');
    const expected = Buffer.from(this.bearer, 'utf8');
    const port = this.url ? new URL(this.url).port : '';
    return given.length === expected.length && timingSafeEqual(given, expected) && !req.headers.origin && req.headers.host === `127.0.0.1:${port}`;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const reply = (status: number, body: Record<string, unknown>) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST' || req.url !== '/read' || !this.authorized(req)) { req.resume(); reply(403, { ok: false, error: i18nT('Forbidden') }); return; }
    let body = '';
    for await (const chunk of req) { body += String(chunk); if (body.length > 20_000) { reply(413, { ok: false, error: i18nT('Request too large') }); return; } }
    let address = '';
    try { const given = (JSON.parse(body) as { url?: unknown }).url; address = typeof given === 'string' ? given : ''; new URL(address); } catch { reply(400, { ok: false, error: i18nT('Give a full address, starting with https://.') }); return; }
    const now = Date.now();
    this.reads = this.reads.filter((t) => now - t < 3_600_000);
    if (this.reads.length >= 300) { reply(429, { ok: false, error: i18nT('Marginalia read 300 signed-in pages in the last hour. Wait before reading more.') }); return; }
    this.reads.push(now);
    const run = this.queue.then(() => readSignedInPage(address, this.sites()));
    this.queue = run.catch(() => undefined);
    try {
      const page = await run;
      this.onRead?.(page.final_url);
      reply(200, { ok: true, ...page });
    } catch (error) {
      reply(200, { ok: false, error: (error as Error).message });
    }
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
