/**
 * Marginalia's own sign-in apps, registered once by Marginalia's maker with Google,
 * Microsoft and GitHub so people connect by clicking Connect, with no developer console.
 *
 * The IDs come in at build time from sign-in-apps.local.json (git-ignored) or the
 * MARGINALIA_SIGN_IN_APPS environment variable (esbuild.config.mjs), never from source.
 * A build without them falls back to the person's own app (Settings → Connectors → Advanced).
 * Desktop sign-in app IDs and Google installed-app secrets are not confidential (RFC 8252 §8.5):
 * PKCE protects the sign-in.
 */
declare const __MARGINALIA_SIGN_IN_APPS__: unknown;

export interface SignInApp { clientId: string; clientSecret?: string }
export interface SignInApps { google?: SignInApp; microsoft?: SignInApp; github?: SignInApp }

export function normalizeSignInApps(raw: unknown): SignInApps {
  const out: SignInApps = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ['google', 'microsoft', 'github'] as const) {
    const app = (raw as Record<string, unknown>)[key];
    if (!app || typeof app !== 'object') continue;
    const clientId = (app as Record<string, unknown>).clientId;
    const clientSecret = (app as Record<string, unknown>).clientSecret;
    if (typeof clientId === 'string' && clientId.trim()) out[key] = { clientId: clientId.trim(), ...(typeof clientSecret === 'string' && clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}) };
  }
  return out;
}

export function builtInSignInApps(): SignInApps {
  return normalizeSignInApps(typeof __MARGINALIA_SIGN_IN_APPS__ === 'undefined' ? null : __MARGINALIA_SIGN_IN_APPS__);
}
