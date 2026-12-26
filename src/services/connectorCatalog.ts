/**
 * Ready-made connectors offered in Settings → Connectors, taken from the two public
 * marketplaces: https://claude.com/marketplace/plugins and
 * https://openai.com/business/plugins/. Only servers whose address a marketplace page
 * itself shows are listed (checked 2026-12-25). Marginalia adds the address and, when the
 * server asks for a sign-in, opens the browser to sign in. Everything else is added with
 * "+ Online connector" by pasting the address the plugin's page gives.
 */

export interface MarketplaceConnector {
  name: string;
  url: string;
  /** Plain words shown beside the Add button. */
  note: string;
  /** `none`: connects at once. `sign-in`: opens the browser to sign in after adding. */
  signIn: 'none' | 'sign-in';
}

export const MARKETPLACE_CONNECTORS: readonly MarketplaceConnector[] = [
  { name: 'PubMed', url: 'https://pubmed.mcp.claude.com/mcp', note: 'Search medical and life-science papers. No sign-in needed.', signIn: 'none' },
  { name: 'Google Drive', url: 'https://drivemcp.googleapis.com/mcp/v1', note: 'Read your Drive files. Google asks you to sign in.', signIn: 'sign-in' },
];

export const MARKETPLACES: readonly { name: string; url: string }[] = [
  { name: 'Claude marketplace', url: 'https://claude.com/marketplace/plugins' },
  { name: 'ChatGPT plugins', url: 'https://openai.com/business/plugins/' },
];
