import { createPublicKey, verify } from 'crypto';

/**
 * The paid update feed: one signed line at releases/latest.json in the downloads bucket, made by
 * scripts/release/sign-update-feed.mjs with the same offline Ed25519 key that signs licenses, so a
 * changed file or a swapped download link is rejected. Format, like a license key:
 *   MARGINALIA-UPDATE-1.<b64url JSON payload>.<b64url signature of the first two parts>
 */
export const UPDATE_FEED_PREFIX = 'MARGINALIA-UPDATE-1';
export const UPDATE_FEED_URL = 'https://marginalia-downloads.s3.us-east-1.amazonaws.com/releases/latest.json';

export interface UpdateDownload { url: string; sha256: string; bytes: number }
export interface UpdateFeed {
  v: 1;
  kid: string;
  channel: 'paid';
  version: string;
  published: string;
  notes?: string;
  /** By platform, e.g. darwin-x64, darwin-arm64, win32-x64, linux-x64. */
  downloads: Record<string, UpdateDownload>;
}

const ENCODING = 'base64url' as BufferEncoding;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const HEX64 = /^[0-9a-f]{64}$/;

/** Checks a downloaded feed's signature and shape. Returns null for anything not trustworthy. Never throws. */
export function verifyUpdateFeed(text: string, publicKeys: Record<string, string>): UpdateFeed | null {
  const parts = text.trim().split('.');
  if (parts.length !== 3 || parts[0] !== UPDATE_FEED_PREFIX) return null;
  let feed: UpdateFeed;
  try { feed = JSON.parse(Buffer.from(parts[1], ENCODING).toString('utf8')) as UpdateFeed; } catch { return null; }
  const x = typeof feed?.kid === 'string' ? publicKeys[feed.kid] : undefined;
  if (!x) return null;
  try {
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
    if (!verify(null, Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'), key, Buffer.from(parts[2], ENCODING))) return null;
  } catch { return null; }
  if (feed.v !== 1 || feed.channel !== 'paid' || !SEMVER.test(feed.version) || typeof feed.downloads !== 'object' || !feed.downloads) return null;
  for (const d of Object.values(feed.downloads)) {
    if (typeof d?.url !== 'string' || !d.url.startsWith('https://') || !HEX64.test(d.sha256) || !Number.isFinite(d.bytes)) return null;
  }
  return feed;
}

/** True when `candidate` is a higher x.y.z version than `installed`. */
export function isNewerVersion(candidate: string, installed: string): boolean {
  const a = SEMVER.exec(candidate), b = SEMVER.exec(installed);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    const d = Number(a[i]) - Number(b[i]);
    if (d) return d > 0;
  }
  return false;
}

/** The download for this computer, if the feed has one. */
export function downloadForPlatform(feed: UpdateFeed, platform: string = `${process.platform}-${process.arch}`): UpdateDownload | undefined {
  return feed.downloads[platform];
}
