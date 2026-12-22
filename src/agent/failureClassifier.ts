import { t } from '../i18n/t';
/**
 * One place that decides what a failed turn means for the person in front
 * of it: who has to act (the provider, their own setup, or Marginalia),
 * whether waiting or resending can help, and which next steps to offer.
 * The chat note, the auto-continue loop, the retry watchdog in
 * openCodeRuntime.ts and the error report all read from this, so a 503
 * can't be "try again" in one place and "check your key" in another.
 *
 * Shapes verified live against OpenCode 1.18.31 and a local fake provider
 * (2026-10-05): a failed provider call ends the run with a stdout line
 * `{"type":"error","error":{"name":"APIError","data":{"message","statusCode",
 * "isRetryable","responseHeaders"}}}`, and every attempt before that logs
 * `message="stream error" ... error.error="AI_APICallError: <provider text>"`
 * to stderr. 401 fails at once; 429 with retry-after fails after about 40
 * seconds and 500 after about 76; quota and 503 retry for over a minute.
 * Until the final line, stdout is silent.
 */

export type FailureKind =
  | 'rate_limit'
  | 'quota'
  | 'provider_down'
  | 'model_not_found'
  | 'auth'
  | 'signed_out'
  | 'context_length'
  | 'image_too_large'
  | 'network'
  | 'session_lost'
  | 'runtime_missing'
  | 'marginalia'
  | 'unknown';

/** Who has to do something for this to work again. */
export type FailureOwner = 'provider' | 'setup' | 'marginalia' | 'unknown';

export interface FailureSignal {
  message: string;
  /** HTTP status from the provider, when the runtime reported one. */
  statusCode?: number;
  /** The provider SDK's own view of whether a retry can succeed. */
  isRetryable?: boolean;
  /** From the provider's retry-after header. */
  retryAfterSeconds?: number;
}

export interface Failure {
  kind: FailureKind;
  owner: FailureOwner;
  /** Plain sentences: what happened and what to do next. */
  message: string;
  /** Sending "continue" straight away can help (a crash mid-task). */
  autoContinue: boolean;
  /** Wait this long, then try once more on the person's behalf. */
  waitSeconds: number | null;
  /** Resending by hand may work later. */
  offerRetry: boolean;
  /** Another model would get round it. */
  offerSwitchModel: boolean;
  /**
   * The current model is answering, so the person can ask the agent to
   * look into the failure. False whenever the model itself is the thing
   * that's failing, or the conversation can no longer take a message.
   */
  agentCanInvestigate: boolean;
}

export const OWNER_LABEL: Record<FailureOwner, string> = {
  provider: 'The model provider',
  setup: 'You (a setting or the request)',
  marginalia: 'Marginalia',
  unknown: 'Not clear yet',
};

const DEFAULT_RATE_LIMIT_WAIT_SECONDS = 30;
const MAX_RATE_LIMIT_WAIT_SECONDS = 120;

/** The provider's own words, kept short, so the note says what they said rather than paraphrasing it. */
function providerSaid(message: string): string {
  const cleaned = message
    .replace(/^opencode exited with code \d+:\s*/i, '')
    .replace(/^(AI_APICallError|AI_RetryError|APIError):\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return t(" The provider said: “{0}”", cleaned.length > 200 ? `${cleaned.slice(0, 197)}…` : cleaned);
}

function failure(kind: FailureKind, owner: FailureOwner, message: string, options: Partial<Failure> = {}): Failure {
  return {
    kind,
    owner,
    message,
    autoContinue: false,
    waitSeconds: null,
    offerRetry: false,
    offerSwitchModel: false,
    agentCanInvestigate: false,
    ...options,
  };
}

/** Pulls a status code out of plain error text when the runtime didn't hand one over ("returned 503", "status 429", "HTTP 500"). */
export function statusCodeIn(text: string): number | undefined {
  const match = text.match(/\b(?:status(?:\s*code)?|http|returned|code)\s*[:=]?\s*(4\d\d|5\d\d)\b/i) ?? text.match(/"statusCode"\s*:\s*(\d{3})/);
  return match ? Number(match[1]) : undefined;
}

/** Which subscription engine says it isn't signed in, from its own words ("Not logged in · Please run /login", "codex login"). */
export function signedOutEngine(raw: string): 'claude' | 'codex' | null {
  const lower = raw.toLowerCase();
  if (/not logged in|please run \/login|run `?claude (?:auth )?login/.test(lower)) return /codex/.test(lower) ? 'codex' : 'claude';
  if (/codex login|not logged in to codex/.test(lower)) return 'codex';
  return null;
}

export function classifyFailure(signal: FailureSignal): Failure {
  const raw = signal.message ?? '';
  const lower = raw.toLowerCase();
  const status = signal.statusCode ?? statusCodeIn(raw);
  const said = providerSaid(raw);

  // Checked before the status code: an oversized attachment comes back as a
  // 400/413, and resending the same file can never work.
  if (lower.includes('image size error') || (lower.includes('image') && (lower.includes('too large') || lower.includes('exceed')))) {
    return failure('image_too_large', 'setup',
      t('That image is too large for the model even after OpenCode tried to shrink it (limits: 2000×2000 pixels, 5 MB encoded). ') +
        t('Crop or compress it, or attach a smaller screenshot.'));
  }

  // Codex on Windows: its own sandbox refused a step. Marginalia avoids every known trigger, so this is new.
  if (/windows (?:unelevated restricted-token )?sandbox/.test(lower) && /refusing to run unsandboxed/.test(lower)) {
    return failure('marginalia', 'marginalia',
      t('Codex’s Windows sandbox stopped this chat. Switch the agent engine to OpenCode in Settings for now, and save an error report so this can be fixed.'));
  }

  // Claude Code / Codex answer this when their own sign-in is missing for the
  // computer user and home folder Marginalia runs them as. Not an API-key problem.
  const signedOut = signedOutEngine(raw);
  if (signedOut) {
    const name = signedOut === 'codex' ? t('Codex') : t('Claude Code');
    return failure('signed_out', 'setup',
      `${name} isn't signed in for Marginalia. Click "Sign in to ${name}", finish signing in in the window that opens, then click Retry.`,
      { offerRetry: true });
  }

  if (
    status === 413 ||
    lower.includes('context_length_exceeded') ||
    lower.includes('context length') ||
    lower.includes('context window') ||
    lower.includes('context limit reached') ||
    lower.includes('maximum context') ||
    lower.includes('prompt is too long') ||
    lower.includes('prompt_too_long') ||
    lower.includes('input is too long') ||
    (lower.includes('token') && (lower.includes('too many') || lower.includes('exceed')) && !/rate.limit|per minute|per second|quota|credit|usage limit/.test(lower))
  ) {
    return failure('context_length', 'marginalia',
      t('The model ran out of context. Continue with a compact handoff in this conversation. ') +
        t('If recovery still fails, reduce the source scope or choose a model with more room.'));
  }

  // Quota before rate limit: both arrive as 429, but only a rate limit gets
  // better by waiting. "Per minute" or a retry-after header means it is a
  // short-term limit even when the provider calls it a quota (Gemini does).
  const quotaWords = /insufficient_quota|exceeded your current quota|quota exceeded|billing|credit balance|out of credits|payment required|spending limit/.test(lower);
  const shortTerm = signal.retryAfterSeconds !== undefined || /per minute|per second|retry in|try again in/.test(lower);
  if (status === 402 || (quotaWords && !shortTerm)) {
    return failure('quota', 'provider',
      t('Your plan with this provider has run out of quota or credit, so waiting won’t fix it. Add credit or raise the limit ') +
        'with the provider, or pick another model below.' + said,
      { offerSwitchModel: true });
  }

  if (
    status === 429 ||
    quotaWords ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests')
  ) {
    const wait = Math.min(Math.max(Math.round(signal.retryAfterSeconds ?? DEFAULT_RATE_LIMIT_WAIT_SECONDS), 5), MAX_RATE_LIMIT_WAIT_SECONDS);
    return failure('rate_limit', 'provider',
      t('The provider is limiting how many requests you can send right now. This usually clears within a minute.') + said,
      { waitSeconds: wait, offerRetry: true, offerSwitchModel: true });
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('invalid_api_key') ||
    lower.includes('invalid api key') ||
    lower.includes('incorrect api key') ||
    lower.includes('unauthorized') ||
    lower.includes('authentication') ||
    lower.includes('forbidden') ||
    /\b40[13]\b/.test(lower)
  ) {
    return failure('auth', 'setup',
      t('The provider rejected the API key. It may be wrong, expired, or missing a permission. Re-enter it in Settings → Providers and click Reconnect.'));
  }

  if (
    lower.includes('model_not_found') ||
    lower.includes('no such model') ||
    lower.includes('unknown model') ||
    (lower.includes('model') && (lower.includes('not found') || lower.includes('does not exist') || lower.includes('not available') || lower.includes('not supported'))) ||
    (status === 404 && lower.includes('model'))
  ) {
    return failure('model_not_found', 'setup',
      t('The provider doesn’t recognise this model. The name may be wrong, or the provider renamed or retired it. ') +
        t('Check the model in Settings → Providers, or pick another one below.'),
      { offerSwitchModel: true });
  }

  if (
    (status !== undefined && status >= 500 && status <= 599) ||
    lower.includes('overloaded') ||
    lower.includes('internal server error') ||
    lower.includes('server had an error') ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('gateway timeout') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('server_error')
  ) {
    return failure('provider_down', 'provider',
      t('The model’s service is failing on the provider’s side. Your setup and Marginalia are fine. Try again in a few minutes, ') +
        'or pick another model below to keep working.' + said,
      { offerRetry: true, offerSwitchModel: true });
  }

  if (lower.includes('signal timed out') || lower.includes('timeouterror') || lower.includes('operation was aborted due to timeout')) {
    return failure('network', 'provider',
      t('The model took too long to answer the check. It may still work in chat: slow "thinking" models often do. ') +
        t('Try again, or pick a faster model if chat is slow too.'),
      { offerRetry: true });
  }

  if (
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('getaddrinfo') ||
    lower.includes('network error') ||
    lower.includes('socket hang up')
  ) {
    return failure('network', 'setup',
      t('Marginalia couldn’t reach the provider. Check the internet connection and VPN, and that the address in Settings → Providers is right. ') +
        t('On a work network, this provider may be blocked.'),
      { offerRetry: true });
  }

  if (lower.includes('session not found')) {
    return failure('session_lost', 'marginalia',
      t('OpenCode no longer has this conversation (its storage was cleared or moved, or the conversation predates a reset), ') +
        'and continuing it in a fresh OpenCode session did not work either. Start a new conversation; this one stays in Conversations.');
  }

  if (
    (lower.includes('enoent') && lower.includes('opencode')) ||
    lower.includes('opencode: command not found') ||
    lower.includes('opencode is not installed') ||
    lower.includes('opencode is no longer available')
  ) {
    return failure('runtime_missing', 'setup',
      t('Marginalia couldn’t start OpenCode. It may have been uninstalled, moved or updated. Check Settings → Agent runtime, ') +
        'or reinstall it with: npm install -g opencode-ai');
  }

  // Failures in Marginalia's own plumbing rather than the model or the setup.
  // The model is still answering, so the person can ask it to dig in.
  if (
    /skill "[^"]+" not found/i.test(raw) ||
    lower.includes('unparseable opencode json') ||
    lower.includes('no active opencode session') ||
    lower.includes('fast-mode server') ||
    lower.includes('opencode server returned') ||
    lower.includes('(no stderr output)') ||
    /\b(typeerror|referenceerror|syntaxerror|rangeerror)\b/.test(lower) ||
    lower.includes('cannot read properties of')
  ) {
    return failure('marginalia', 'marginalia',
      t('This looks like a problem in Marginalia itself, not with the model or your settings. Save an error report and send it ') +
        'to whoever supports Marginalia for you. You can also ask the agent to look into it now.',
      { offerRetry: true, agentCanInvestigate: true });
  }

  // Nothing recognised: keep the old behaviour of continuing on its own, since
  // most unexplained exits mid-task are one-off crashes the next run survives.
  return failure('unknown', 'unknown', raw, { autoContinue: signal.isRetryable !== false, offerRetry: true, agentCanInvestigate: true });
}

/**
 * Whether Marginalia should stop a turn whose provider keeps failing while
 * the runtime retries. Errors that waiting can't heal (quota, a bad key, a
 * missing model) stop after a second identical failure instead of the
 * minute-plus OpenCode spends on them. Transient ones are left to
 * OpenCode's own backoff, which ends on its own (about 76 seconds for a
 * 500); the 180-second cap only guards against a runtime that never stops.
 */
export function shouldGiveUpRetrying(kind: FailureKind, attempts: number, secondsSinceFirstFailure: number): boolean {
  if (kind === 'quota' || kind === 'auth' || kind === 'model_not_found' || kind === 'context_length' || kind === 'image_too_large') return attempts >= 2;
  return secondsSinceFirstFailure >= 180;
}

/**
 * The message sent when the person asks the agent to look into a failure.
 * It shows as their own message in the chat, so it reads as plain prose.
 * Runs in Plan mode (read-only): the agent reports first, and changes
 * anything only after the person approves.
 */
export function buildInvestigationPrompt(input: {
  failure: Failure;
  rawMessage: string;
  recentErrors: string[];
  setup: string;
}): string {
  const lines = [
    'Something went wrong in Marginalia. Please look into it before doing anything else.',
    '',
    `What happened: ${input.failure.message === input.rawMessage ? 'an error Marginalia doesn’t recognise.' : input.failure.message}`,
    `Error text: ${input.rawMessage.replace(/\s+/g, ' ').trim().slice(0, 800)}`,
  ];
  if (input.recentErrors.length > 0) lines.push(`Other recent errors: ${input.recentErrors.join('; ')}`);
  lines.push(
    `Setup: ${input.setup}`,
    '',
    'Use read-only checks only. Then tell me:',
    '1. What you checked and what you found.',
    '2. The most likely cause and how sure you are. Say which parts you saw and which you are inferring.',
    '3. A fix I can make, if there is one. If the cause is inside Marginalia’s own code and can’t be fixed from here, say so plainly and tell me to save an error report.',
    'If you can’t tell from here, say that. Don’t guess to fill the gap.',
  );
  return lines.join('\n');
}
