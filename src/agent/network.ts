import { request as httpRequest, type ClientRequest, type IncomingMessage, type OutgoingHttpHeaders } from 'http';
import { request as httpsRequest } from 'https';
import * as tls from 'tls';
import { isIP, type LookupFunction, type Socket } from 'net';
import { lookup as dnsLookup } from 'dns';
import { execFile } from 'child_process';
import { existsSync, readFileSync, statSync } from 'fs';
import { X509Certificate } from 'crypto';
import { createBrotliDecompress, createGunzip, createInflate } from 'zlib';
import type { Readable } from 'stream';

/**
 * One network layer for every Node request Marginalia makes outside Chromium: the built-in
 * engine's model calls, web search, page fetch and scholarly search in the tool server.
 *
 * Chromium (Obsidian's own requests) already follows the computer's proxy and certificates.
 * Node does not: it uses its bundled certificate list and ignores the proxy. On an
 * organization network that means "certificate not trusted" or no connection at all. This
 * module closes that gap:
 *   - proxy: from Settings, or detected from the computer (environment, macOS, Windows);
 *   - certificates: Node's list plus the organization's own, read from the computer's
 *     trust store, plus a file the person chooses;
 *   - automatic retry: when a request fails because a certificate is not trusted, the trust
 *     store is read (once per process) and the request is tried again;
 *   - private networks: plain HTTP to an internal host only when the person allows it.
 *
 * The main plugin publishes the chosen settings in MARGINALIA_NETWORK (see main.ts
 * publishNetworkConfig); child processes inherit it with the standard proxy and CA variables.
 */

export const NETWORK_ENV = 'MARGINALIA_NETWORK';

export type ProxyMode = 'system' | 'manual' | 'off';

export interface NetworkSettings {
  proxyMode: ProxyMode;
  /** Manual proxy, such as http://proxy.example.org:8080 or http://user:pass@proxy:8080. */
  proxyUrl: string;
  /** Hosts that skip the proxy, comma separated (example.org, .corp, 10.0.0.0/8). */
  noProxy: string;
  /** Read the organization's certificates from this computer's trust store. */
  useSystemCertificates: boolean;
  /** A PEM file with more certificates to trust. */
  extraCertificateFile: string;
  /** Plain HTTP and fetching pages on internal hosts (10.x, 192.168.x, *.corp, single-word names). */
  allowPrivateNetworkHttp: boolean;
}

export const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  proxyMode: 'system',
  proxyUrl: '',
  noProxy: '',
  useSystemCertificates: true,
  extraCertificateFile: '',
  allowPrivateNetworkHttp: false,
};

export function networkSettings(saved: Partial<NetworkSettings> | undefined): NetworkSettings {
  return { ...DEFAULT_NETWORK_SETTINGS, ...(saved ?? {}) };
}

/** What a process needs at request time; published as JSON in MARGINALIA_NETWORK. */
export interface NetworkConfig {
  proxy?: string;
  noProxy?: string;
  /** PEM file of certificates to trust in addition to Node's own. */
  caFile?: string;
  allowPrivateHttp?: boolean;
  /** Read the computer's trust store after a certificate error and retry. Default on. */
  autoTrust?: boolean;
}

export function readNetworkConfig(env: NodeJS.ProcessEnv = process.env): NetworkConfig {
  const raw = env[NETWORK_ENV];
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* fall through to the standard variables */ }
  }
  return {
    proxy: env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || undefined,
    noProxy: env.NO_PROXY || env.no_proxy || undefined,
    caFile: env.NODE_EXTRA_CA_CERTS || undefined,
    autoTrust: true,
  };
}

// ---------------------------------------------------------------------------
// Hosts and addresses

const LOOPBACK_NAMES = new Set(['localhost', 'localhost.localdomain', 'ip6-localhost']);
const PRIVATE_SUFFIXES = ['.local', '.lan', '.internal', '.intranet', '.corp', '.home', '.home.arpa', '.localdomain', '.private'];

function bareHost(host: string): string {
  return host.replace(/^\[|\]$/g, '').toLowerCase();
}

function ipv4ToNumber(ip: string): number {
  return ip.split('.').reduce((n, part) => (n * 256) + Number(part), 0);
}

function inIpv4Range(ip: string, base: string, bits: number): boolean {
  if (isIP(ip) !== 4) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((ipv4ToNumber(ip) & mask) >>> 0) === ((ipv4ToNumber(base) & mask) >>> 0);
}

/** ::ffff:10.0.0.1 → 10.0.0.1, so mapped IPv4 addresses get the same checks. */
function unmapIpv6(ip: string): string {
  const match = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return match ? match[1] : ip;
}

export function isLoopbackAddress(host: string): boolean {
  const h = unmapIpv6(bareHost(host));
  if (LOOPBACK_NAMES.has(h)) return true;
  if (h === '::1' || h === '0.0.0.0' || h === '::') return true;
  return inIpv4Range(h, '127.0.0.0', 8);
}

/** 169.254.x.x and fe80::: link-local, where cloud metadata services answer. Never fetched. */
export function isLinkLocalAddress(host: string): boolean {
  const h = unmapIpv6(bareHost(host));
  if (isIP(h) === 6) return /^fe[89ab][0-9a-f]:/i.test(h);
  return inIpv4Range(h, '169.254.0.0', 16);
}

export function isPrivateAddress(host: string): boolean {
  const h = unmapIpv6(bareHost(host));
  if (isIP(h) === 4) return inIpv4Range(h, '10.0.0.0', 8) || inIpv4Range(h, '172.16.0.0', 12) || inIpv4Range(h, '192.168.0.0', 16) || inIpv4Range(h, '100.64.0.0', 10);
  if (isIP(h) === 6) return /^f[cd][0-9a-f]{2}:/i.test(h);
  return false;
}

/** A host name that only makes sense inside an organization: one word, or an internal suffix. */
export function looksPrivateName(host: string): boolean {
  const h = bareHost(host);
  if (isIP(h)) return isPrivateAddress(h);
  return !h.includes('.') || PRIVATE_SUFFIXES.some((suffix) => h.endsWith(suffix));
}

/**
 * Why Marginalia will not send a model request to this address, or undefined when it may.
 * HTTPS always; HTTP for this computer; HTTP on an internal host once the person allows it.
 */
export function modelUrlProblem(url: URL, config: NetworkConfig = readNetworkConfig()): string | undefined {
  if (url.protocol === 'https:') return undefined;
  if (url.protocol !== 'http:') return 'Use an https:// or http:// address.';
  if (isLoopbackAddress(url.hostname)) return undefined;
  if (looksPrivateName(url.hostname)) {
    return config.allowPrivateHttp ? undefined : 'This address uses plain HTTP on your organization’s network. To allow it, turn on Settings → Network and web search → Allow your organization’s private network.';
  }
  return 'Use HTTPS for an AI service on the internet. Plain HTTP is allowed only for this computer or your organization’s private network.';
}

// ---------------------------------------------------------------------------
// Proxy

export interface ProxyDetection {
  url?: string;
  noProxy?: string;
  /** Where it came from, in plain words. */
  source: string;
  /** A proxy auto-config (PAC) address; Marginalia cannot run PAC scripts, so it is reported. */
  pacUrl?: string;
}

function withScheme(server: string): string {
  return /^[a-z]+:\/\//i.test(server) ? server : `http://${server}`;
}

/** Parses `scutil --proxy` (macOS). */
export function parseScutilProxy(text: string): ProxyDetection {
  const value = (key: string) => new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim();
  const exceptions: string[] = [];
  const list = /ExceptionsList\s*:\s*<array>\s*\{([\s\S]*?)\}/.exec(text)?.[1] ?? '';
  for (const line of list.split('\n')) {
    const item = /^\s*\d+\s*:\s*(.+)$/.exec(line)?.[1]?.trim();
    if (item) exceptions.push(item.replace(/^\*\./, '.'));
  }
  const noProxy = exceptions.length ? exceptions.join(',') : undefined;
  const pacUrl = value('ProxyAutoConfigEnable') === '1' ? value('ProxyAutoConfigURLString') : undefined;
  if (value('HTTPSEnable') === '1' && value('HTTPSProxy')) {
    return { url: `http://${value('HTTPSProxy')}:${value('HTTPSPort') ?? '443'}`, noProxy, source: 'this Mac’s network settings (secure web proxy)', pacUrl };
  }
  if (value('HTTPEnable') === '1' && value('HTTPProxy')) {
    return { url: `http://${value('HTTPProxy')}:${value('HTTPPort') ?? '80'}`, noProxy, source: 'this Mac’s network settings (web proxy)', pacUrl };
  }
  return { noProxy, source: pacUrl ? 'this Mac’s network settings (automatic proxy file)' : 'none found', pacUrl };
}

/** Parses `reg query "HKCU\...\Internet Settings"` (Windows). */
export function parseWindowsProxy(text: string): ProxyDetection {
  const value = (key: string) => new RegExp(`^\\s*${key}\\s+REG_\\w+\\s+(.*)$`, 'mi').exec(text)?.[1]?.trim();
  const enabled = /^0x0*1$/i.test(value('ProxyEnable') ?? '');
  const pacUrl = value('AutoConfigURL') || undefined;
  const overrides = (value('ProxyOverride') ?? '').split(';').map((s) => s.trim()).filter((s) => s && s !== '<local>').map((s) => s.replace(/^\*\./, '.'));
  const noProxy = overrides.length ? overrides.join(',') : undefined;
  const server = value('ProxyServer');
  if (enabled && server) {
    // "proxy:8080", or per protocol: "http=proxy:80;https=proxy:443".
    const parts = Object.fromEntries(server.split(';').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim().toLowerCase(), v.trim()]));
    const chosen = parts.https ?? parts.http ?? (server.includes('=') ? undefined : server);
    if (chosen) return { url: withScheme(chosen), noProxy, source: 'Windows internet settings', pacUrl };
  }
  return { noProxy, source: pacUrl ? 'Windows internet settings (automatic proxy file)' : 'none found', pacUrl };
}

function run(command: string, args: string[], timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      if (error) reject(Object.assign(new Error(error.message), { code: error.code })); else resolve(String(stdout));
    });
  });
}

export async function detectSystemProxy(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Promise<ProxyDetection> {
  const fromEnv = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  if (fromEnv) return { url: fromEnv, noProxy: env.NO_PROXY || env.no_proxy || undefined, source: 'the HTTPS_PROXY environment variable' };
  try {
    if (platform === 'darwin') return parseScutilProxy(await run('/usr/sbin/scutil', ['--proxy']));
    if (platform === 'win32') return parseWindowsProxy(await run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings']));
  } catch { /* nothing readable: same as no proxy */ }
  return { source: 'none found' };
}

/** True when the host should be reached directly: this computer, or listed in noProxy. */
export function bypassesProxy(host: string, noProxy: string | undefined): boolean {
  const h = bareHost(host);
  if (isLoopbackAddress(h)) return true;
  for (const raw of (noProxy ?? '').split(/[,\s]+/)) {
    const entry = raw.trim().toLowerCase().replace(/^\*\./, '.').replace(/:\d+$/, '');
    if (!entry) continue;
    if (entry === '*') return true;
    const cidr = /^(\d+(?:\.\d+){0,3})\/(\d+)$/.exec(entry);
    if (cidr) {
      const parts = cidr[1].split('.');
      while (parts.length < 4) parts.push('0');
      if (inIpv4Range(h, parts.join('.'), Number(cidr[2]))) return true;
      continue;
    }
    if (h === entry.replace(/^\./, '') || h.endsWith(entry.startsWith('.') ? entry : `.${entry}`)) return true;
  }
  return false;
}

function proxyFor(url: URL, config: NetworkConfig): URL | undefined {
  if (!config.proxy || bypassesProxy(url.hostname, config.noProxy)) return undefined;
  try { return new URL(withScheme(config.proxy)); } catch { return undefined; }
}

function proxyAuthorization(proxy: URL): Record<string, string> {
  if (!proxy.username) return {};
  const user = decodeURIComponent(proxy.username);
  const pass = decodeURIComponent(proxy.password);
  return { 'Proxy-Authorization': `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` };
}

// ---------------------------------------------------------------------------
// Certificates

/** Splits a PEM bundle into its certificates. */
export function splitPems(text: string): string[] {
  return text.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)?.map((pem) => `${pem.trim()}\n`) ?? [];
}

function pemBody(pem: string): string {
  return pem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '').replace(/\s+/g, '');
}

function base64ToPem(b64: string): string {
  const body = b64.replace(/\s+/g, '').match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`;
}

export interface TrustedCertificate { pem: string; subject: string; expires: string; organization?: string }

/**
 * The certificates that are not already in Node's own list, valid today, and unique: in
 * practice the organization's own certificate authorities (and any server certificate the
 * person trusted by hand).
 */
export function organizationCertificates(pems: string[], known: readonly string[] = tls.rootCertificates, now = Date.now()): TrustedCertificate[] {
  const seen = new Set(known.map(pemBody));
  const out: TrustedCertificate[] = [];
  for (const pem of pems) {
    const body = pemBody(pem);
    if (!body || seen.has(body)) continue;
    seen.add(body);
    try {
      const cert = new X509Certificate(pem);
      if (Date.parse(cert.validTo) < now) continue;
      const cn = /CN=([^\n,]+)/.exec(cert.subject)?.[1] ?? /O=([^\n,]+)/.exec(cert.subject)?.[1] ?? cert.subject.split('\n')[0];
      const org = /(?:^|\n)O=([^\n]+)/.exec(cert.subject)?.[1]?.trim();
      out.push({ pem, subject: cn.trim(), expires: cert.validTo, ...(org ? { organization: org } : {}) });
    } catch { /* not a certificate Node can read */ }
  }
  return out;
}

const LINUX_BUNDLES = ['/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt', '/etc/ssl/ca-bundle.pem', '/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem', '/etc/ssl/cert.pem'];

export interface CertificateDetection { certificates: TrustedCertificate[]; sources: string[]; problems: string[] }

/** Reads this computer's trust store and keeps the certificates Node does not already have. */
export async function detectSystemCertificates(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): Promise<CertificateDetection> {
  const pems: string[] = [];
  const sources: string[] = [];
  const problems: string[] = [];
  const add = (source: string, found: string[]) => { if (found.length) { pems.push(...found); sources.push(source); } };
  // Newer Node versions read the system store themselves.
  const getCa = (tls as unknown as { getCACertificates?: (type: string) => string[] }).getCACertificates;
  if (typeof getCa === 'function') {
    try { add('the system certificate store', getCa('system')); } catch { /* older Node */ }
  }
  try {
    if (platform === 'darwin') {
      add('the Mac keychains', splitPems(await run('/usr/bin/security', ['find-certificate', '-a', '-p'])));
      add('the Mac system keychain', splitPems(await run('/usr/bin/security', ['find-certificate', '-a', '-p', '/Library/Keychains/System.keychain'])));
    } else if (platform === 'win32') {
      const script = 'Get-ChildItem -Path Cert:\\LocalMachine\\Root,Cert:\\CurrentUser\\Root,Cert:\\LocalMachine\\CA,Cert:\\CurrentUser\\CA -ErrorAction SilentlyContinue | ForEach-Object { [Convert]::ToBase64String($_.RawData) }';
      const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], 20_000);
      add('the Windows certificate stores', out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(base64ToPem));
    } else {
      for (const file of LINUX_BUNDLES) if (existsSync(file)) { add(file, splitPems(readFileSync(file, 'utf8'))); break; }
    }
  } catch (error) {
    problems.push(`Could not read the computer’s certificates: ${(error as Error).message}`);
  }
  for (const name of ['NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE'] as const) {
    const file = env[name];
    if (!file || !existsSync(file)) continue;
    try { add(`the ${name} file`, splitPems(readFileSync(file, 'utf8'))); } catch { problems.push(`Could not read ${file} (${name}).`); }
  }
  return { certificates: organizationCertificates(pems), sources, problems };
}

const caCache = new Map<string, { mtime: number; pems: string[] }>();
/** Certificates found by the automatic retry, kept for this process. */
let autoTrusted: string[] | undefined;
let autoTrustRun: Promise<string[]> | undefined;

function fileCertificates(file: string | undefined): string[] {
  if (!file) return [];
  try {
    const mtime = statSync(file).mtimeMs;
    const hit = caCache.get(file);
    if (hit && hit.mtime === mtime) return hit.pems;
    const pems = splitPems(readFileSync(file, 'utf8'));
    caCache.set(file, { mtime, pems });
    return pems;
  } catch { return []; }
}

/** The certificate list for a request, or undefined for Node's default. */
export function certificateList(config: NetworkConfig): string[] | undefined {
  const extra = [...fileCertificates(config.caFile), ...(autoTrusted ?? [])];
  return extra.length ? [...tls.rootCertificates, ...extra] : undefined;
}

const CERTIFICATE_ERRORS = new Set(['UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_GET_ISSUER_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'CERT_UNTRUSTED', 'CERT_SIGNATURE_FAILURE']);

export function isCertificateError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && CERTIFICATE_ERRORS.has(code);
}

/**
 * After a certificate error: read the computer's trust store (once per process) and keep
 * what Node lacks. Returns true when something new was found, so a retry can help.
 */
export async function trustSystemCertificatesNow(detect: () => Promise<CertificateDetection> = detectSystemCertificates): Promise<boolean> {
  if (autoTrusted) return false;
  autoTrustRun ??= detect().then((found) => found.certificates.map((c) => c.pem)).catch(() => []);
  autoTrusted = await autoTrustRun;
  return autoTrusted.length > 0;
}

/** For tests. */
export function resetNetworkCaches(): void {
  caCache.clear();
  autoTrusted = undefined;
  autoTrustRun = undefined;
}

/** Plain words for a failed connection, with the setting that fixes it. */
export function explainNetworkError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  if (isCertificateError(error)) return `The site’s security certificate is not trusted on this computer (${err.code}). If your organization inspects secure traffic, turn on Settings → Network and web search → Trust this computer’s certificates, or choose your organization’s certificate file there.`;
  if (err.code === 'CERT_HAS_EXPIRED') return 'The site’s security certificate has expired.';
  if (err.code === 'ERR_TLS_CERT_ALTNAME_INVALID') return 'The site’s security certificate is for a different address.';
  if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') return `The address could not be found (${err.code}). Check the address, your connection, or whether you need a proxy (Settings → Network and web search).`;
  if (err.code === 'ECONNREFUSED') return 'Nothing answered at that address and port (connection refused). Is the server running?';
  if (err.code === 'ETIMEDOUT' || err.code === 'ECONNRESET') return `The connection was cut off (${err.code}). A firewall or proxy may be blocking it.`;
  return err.message ?? String(error);
}

// ---------------------------------------------------------------------------
// Requests

export class ProxyError extends Error {
  constructor(message: string, readonly statusCode?: number) { super(message); }
}

export interface RequestOptions {
  method?: string;
  headers?: OutgoingHttpHeaders;
  timeoutMs?: number;
  /** Checks each resolved address before connecting (direct connections only). */
  lookup?: LookupFunction;
}

function tunnel(proxy: URL, host: string, port: number, ca: string[] | undefined, timeoutMs: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const send = proxy.protocol === 'https:' ? httpsRequest : httpRequest;
    const target = `${isIP(host) === 6 ? `[${host}]` : host}:${port}`;
    const req = send({
      host: bareHost(proxy.hostname),
      port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT',
      path: target,
      headers: { Host: target, ...proxyAuthorization(proxy) },
      ...(proxy.protocol === 'https:' && ca ? { ca } : {}),
    });
    req.setTimeout(timeoutMs, () => req.destroy(new ProxyError('The proxy did not answer in time.')));
    req.once('connect', (res: IncomingMessage, socket: Socket) => {
      if (res.statusCode === 200) { resolve(socket); return; }
      socket.destroy();
      reject(new ProxyError(res.statusCode === 407
        ? 'The proxy asked for a sign-in (HTTP 407). Put the user name and password in the proxy address, like http://name:password@proxy:8080, in Settings → Network and web search.'
        : `The proxy refused the connection (HTTP ${res.statusCode}).`, res.statusCode));
    });
    req.once('error', reject);
    req.end();
  });
}

/**
 * Opens a request (not yet sent: call end()) through the proxy and certificates the
 * settings call for. Callers handle 'response' and 'error' as with http.request.
 */
export async function openRequest(url: URL, options: RequestOptions = {}, config: NetworkConfig = readNetworkConfig()): Promise<ClientRequest> {
  const method = options.method ?? 'GET';
  const headers = options.headers ?? {};
  const secure = url.protocol === 'https:';
  const ca = certificateList(config);
  const proxy = proxyFor(url, config);
  const port = Number(url.port) || (secure ? 443 : 80);
  if (!proxy) {
    const send = secure ? httpsRequest : httpRequest;
    return send(url, { method, headers, ...(secure && ca ? { ca } : {}), ...(options.lookup ? { lookup: options.lookup } : {}) });
  }
  if (!secure) {
    // Plain HTTP through a proxy: the full address goes to the proxy.
    const send = proxy.protocol === 'https:' ? httpsRequest : httpRequest;
    return send({
      host: bareHost(proxy.hostname),
      port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
      method,
      path: url.href,
      headers: { ...headers, Host: url.host, ...proxyAuthorization(proxy) },
      ...(proxy.protocol === 'https:' && ca ? { ca } : {}),
    });
  }
  const host = bareHost(url.hostname);
  const raw = await tunnel(proxy, host, port, ca, options.timeoutMs ?? 30_000);
  const secured = tls.connect({ socket: raw, ...(isIP(host) ? {} : { servername: host }), ...(ca ? { ca } : {}), ALPNProtocols: ['http/1.1'] });
  return httpRequest({ host, port, method, path: `${url.pathname}${url.search}`, headers: { Host: url.host, ...headers }, createConnection: () => secured });
}

export interface FetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  timeoutMs?: number;
  /** Larger bodies are cut off; the response says so in the x-marginalia-truncated header. */
  maxBytes?: number;
  maxRedirects?: number;
  /** Called for the first address and every redirect; throw to refuse. */
  checkUrl?: (url: URL) => void | Promise<void>;
  lookup?: LookupFunction;
  signal?: AbortSignal;
}

interface RawResponse { status: number; headers: Headers; body: Buffer; truncated: boolean; location?: string }

function decode(res: IncomingMessage): Readable {
  const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
  if (encoding === 'gzip' || encoding === 'x-gzip') return res.pipe(createGunzip());
  if (encoding === 'br') return res.pipe(createBrotliDecompress());
  if (encoding === 'deflate') return res.pipe(createInflate());
  return res;
}

async function sendOnce(url: URL, options: FetchOptions, config: NetworkConfig): Promise<RawResponse> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  const body = options.body === undefined ? undefined : Buffer.isBuffer(options.body) ? options.body : Buffer.from(options.body);
  const headers: OutgoingHttpHeaders = { 'Accept-Encoding': 'gzip, deflate, br', ...(options.headers ?? {}), ...(body ? { 'Content-Length': body.length } : {}) };
  const req = await openRequest(url, { method: options.method, headers, timeoutMs, lookup: options.lookup }, config);
  return new Promise<RawResponse>((resolve, reject) => {
    let settled = false;
    const finish = (error: Error | undefined, value?: RawResponse) => {
      if (settled) return;
      settled = true;
      options.signal?.removeEventListener('abort', onAbort);
      if (error) reject(error); else resolve(value as RawResponse);
    };
    const onAbort = () => { const error = Object.assign(new Error('The request was stopped or timed out.'), { name: 'AbortError' }); req.destroy(error); finish(error); };
    if (options.signal?.aborted) { onAbort(); return; }
    options.signal?.addEventListener('abort', onAbort);
    req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error(`No answer within ${Math.round(timeoutMs / 1000)} seconds.`), { code: 'ETIMEDOUT' })));
    req.once('error', (error) => finish(error));
    req.once('response', (res: IncomingMessage) => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        if (value === undefined) continue;
        for (const v of Array.isArray(value) ? value : [value]) responseHeaders.append(name, v);
      }
      const status = res.statusCode ?? 0;
      const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
      if (status >= 300 && status < 400 && location) { res.resume(); finish(undefined, { status, headers: responseHeaders, body: Buffer.alloc(0), truncated: false, location }); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      const stream = decode(res);
      stream.on('data', (chunk: Buffer) => {
        if (truncated) return;
        size += chunk.length;
        if (size > maxBytes) { truncated = true; chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes))); req.destroy(); finish(undefined, { status, headers: responseHeaders, body: Buffer.concat(chunks), truncated }); return; }
        chunks.push(chunk);
      });
      stream.once('end', () => finish(undefined, { status, headers: responseHeaders, body: Buffer.concat(chunks), truncated }));
      stream.once('error', (error) => finish(error));
    });
    req.end(body);
  });
}

/**
 * fetch() through Marginalia's network settings: proxy, organization certificates,
 * redirects (checked one by one), a size limit, and one retry after reading the
 * computer's trust store when a certificate is not trusted.
 */
export async function networkFetch(input: string | URL, options: FetchOptions = {}, config: NetworkConfig = readNetworkConfig()): Promise<Response> {
  let url = new URL(String(input));
  let method = options.method ?? 'GET';
  let body = options.body;
  const maxRedirects = options.maxRedirects ?? 5;
  for (let hop = 0; ; hop++) {
    await options.checkUrl?.(url);
    let raw: RawResponse;
    try {
      raw = await sendOnce(url, { ...options, method, body }, config);
    } catch (error) {
      if (!isCertificateError(error) || config.autoTrust === false || !(await trustSystemCertificatesNow())) throw error;
      raw = await sendOnce(url, { ...options, method, body }, config);
    }
    if (raw.location && hop < maxRedirects) {
      const next = new URL(raw.location, url);
      if (raw.status === 303 || ((raw.status === 301 || raw.status === 302) && method === 'POST')) { method = 'GET'; body = undefined; }
      url = next;
      continue;
    }
    if (raw.truncated) raw.headers.set('x-marginalia-truncated', '1');
    raw.headers.set('x-marginalia-final-url', url.href);
    const nullBody = raw.status === 204 || raw.status === 304 || (raw.status >= 100 && raw.status < 200);
    return new Response(nullBody ? null : new Uint8Array(raw.body), { status: raw.status < 200 ? 200 : raw.status, headers: raw.headers });
  }
}

/** networkFetch shaped like fetch(input, init), for code written against fetch. */
export function fetchCompatible(config?: NetworkConfig): (input: string | URL | Request, init?: RequestInit) => Promise<Response> {
  return (input, init) => {
    const url = typeof input === 'string' || input instanceof URL ? input : input.url;
    const headers: Record<string, string> = {};
    if (init?.headers) new Headers(init.headers).forEach((value, key) => { headers[key] = value; });
    const body = typeof init?.body === 'string' ? init.body : init?.body instanceof Uint8Array ? Buffer.from(init.body) : undefined;
    return networkFetch(url, { method: init?.method, headers, body, signal: init?.signal ?? undefined }, config ?? readNetworkConfig());
  };
}

/** A DNS lookup that refuses addresses the caller must not reach (web_fetch's guard). */
export function guardedLookup(refuse: (address: string) => string | undefined): LookupFunction {
  return (hostname: string, options: object, callback: (err: NodeJS.ErrnoException | null, address: string | { address: string; family: number }[], family?: number) => void) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) { callback(error, '', 0); return; }
      const list = addresses as { address: string; family: number }[];
      for (const entry of list) {
        const problem = refuse(entry.address);
        if (problem) { callback(Object.assign(new Error(problem), { code: 'EREFUSED_ADDRESS' }), '', 0); return; }
      }
      if ((options as { all?: boolean }).all) callback(null, list);
      else callback(null, list[0].address, list[0].family);
    });
  };
}

/**
 * The environment variables child programs read (OpenCode, Claude Code, Codex, Python, the
 * tool server), from the chosen proxy and certificate files. `original` is the environment
 * before Marginalia changed it, so turning a setting off restores the person's own values.
 */
export function networkEnvironment(original: NodeJS.ProcessEnv, plan: { proxy?: string; proxyOff?: boolean; noProxy?: string; extraCaFile?: string; bundleFile?: string }): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  const keep = (name: string) => original[name];
  for (const name of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy']) env[name] = plan.proxyOff ? undefined : keep(name);
  if (plan.proxy && !plan.proxyOff) {
    for (const name of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']) env[name] = plan.proxy;
  }
  const local = 'localhost,127.0.0.1,::1';
  const noProxy = [plan.noProxy, plan.proxyOff ? undefined : keep('NO_PROXY') ?? keep('no_proxy'), plan.proxy && !plan.proxyOff ? local : undefined].filter(Boolean).join(',');
  if (noProxy && !plan.proxyOff) { env.NO_PROXY = noProxy; env.no_proxy = noProxy; }
  env.NODE_EXTRA_CA_CERTS = plan.extraCaFile ?? keep('NODE_EXTRA_CA_CERTS');
  for (const name of ['SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE']) env[name] = plan.bundleFile ?? keep(name);
  return env;
}

export const NETWORK_ENV_NAMES = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE'] as const;

export function snapshotNetworkEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(NETWORK_ENV_NAMES.map((name) => [name, env[name]]));
}

/**
 * The one-line notice shown when Marginalia starts using an organization's network settings,
 * or null when there is nothing to tell. `signature` changes only when what is used changes,
 * so the person is told once, not at every start.
 */
export function networkNotice(proxy: string | undefined, certificates: TrustedCertificate[]): { signature: string; text: string } | null {
  if (!proxy && !certificates.length) return null;
  const orgs = [...new Set(certificates.map((c) => c.organization).filter((o): o is string => !!o))];
  const host = (() => { try { return proxy ? new URL(/^[a-z]+:\/\//i.test(proxy) ? proxy : `http://${proxy}`).host : ''; } catch { return proxy ?? ''; } })();
  const who = orgs.length ? `You’re on the ${orgs.slice(0, 2).join(' / ')} network.` : 'You’re on an organization network.';
  const parts = [
    host ? `its proxy (${host})` : '',
    certificates.length ? `${certificates.length === 1 ? 'its security certificate' : `${certificates.length} of its security certificates`}${orgs.length ? '' : ` (${[...new Set(certificates.map((c) => c.subject))].slice(0, 2).join(', ')})`}` : '',
  ].filter(Boolean).join(' and ');
  const signature = [host, ...certificates.map((c) => c.subject + c.expires).sort()].join('|');
  return { signature, text: `${who} Marginalia found ${parts} on this computer and uses them for AI models, web search and tools. To change this: Settings → Network and web search.` };
}
