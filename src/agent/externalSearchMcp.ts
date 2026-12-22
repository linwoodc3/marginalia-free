/**
 * Placeholder for an external evidence-search MCP connector — aspirational,
 * not wired to a real MCP server yet. Exists now so:
 *   1. The inquiry Test type (see view.ts's findings-block guidance and
 *      previewView.ts's 'findings' preview kind) has a real trigger point to
 *      call, instead of that integration being retrofitted later into
 *      whatever shape happens to be convenient at the time.
 *   2. `configured` is checked, not assumed — a finding that reports on
 *      external evidence must say honestly whether it actually searched
 *      anything beyond the local vault, never imply an external check ran
 *      when it didn't.
 *
 * When a real MCP client is wired: implement `search`, flip `configured` to
 * true (or make it a live capability check, matching the pattern
 * `detectVaultCapabilities` already uses in settings.ts), and nothing else
 * in the findings pipeline needs to change — callers already branch on
 * `configured` rather than on which connector is in use.
 */

export interface ExternalSearchResult {
  source: string;
  snippet: string;
  url?: string;
}

export interface ExternalSearchConnector {
  /** Stable id for this connector — surfaced in settings and in a finding's detail text, not just for internal bookkeeping. */
  id: string;
  /** Human label for settings and finding detail text. */
  label: string;
  configured: boolean;
  search(query: string): Promise<ExternalSearchResult[]>;
}

/**
 * Thrown by the placeholder `search()` below rather than returning `[]` —
 * an empty array reads as "searched, found nothing," which is a different
 * claim from "never actually searched." Callers must handle this case
 * explicitly (see `runExternalSearchIfConfigured`) rather than swallowing it
 * into a silent empty result, matching the no-silent-failure standard
 * `renderChecks.ts`'s `verifyRenderedContent` already applies to renders.
 */
export class ExternalSearchNotConfiguredError extends Error {
  constructor(connectorId: string) {
    super(`External search connector "${connectorId}" is not configured yet.`);
    this.name = 'ExternalSearchNotConfiguredError';
  }
}

export const externalSearchConnector: ExternalSearchConnector = {
  id: 'web-search-mcp',
  label: 'External evidence search (MCP)',
  configured: false,
  async search(_query: string): Promise<ExternalSearchResult[]> {
    throw new ExternalSearchNotConfiguredError(this.id);
  },
};

/**
 * The one call site the rest of the app should use — never call
 * `connector.search()` directly, since the whole point is that "not
 * configured" is a first-class, visible outcome rather than an exception a
 * caller might forget to catch. Returns `null` for "not configured", never
 * `[]`, so a finding can render "external evidence search: not configured"
 * instead of misreporting an empty search as a completed one.
 */
export async function runExternalSearchIfConfigured(
  connector: ExternalSearchConnector,
  query: string,
): Promise<ExternalSearchResult[] | null> {
  if (!connector.configured) return null;
  try {
    return await connector.search(query);
  } catch (err) {
    if (err instanceof ExternalSearchNotConfiguredError) return null;
    throw err;
  }
}
