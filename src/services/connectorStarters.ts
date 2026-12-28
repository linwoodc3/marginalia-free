import { emptyConnector, type ConnectorConfig } from './connectors';

/** Published MCP addresses checked against the makers' pages on 2026-12-26.
 * These are Marginalia presets, not Claude or ChatGPT installations. */
export interface ConnectorStarter {
  id: string;
  name: string;
  description: string;
  setup: string;
  guide: string;
  url?: string;
  command?: string;
  keyName?: string;
  requiresAccount?: boolean;
}

export const CONNECTOR_STARTERS: readonly ConnectorStarter[] = [
  { id: 'pubmed-mcp', name: 'PubMed and PubMed Central', description: 'Search biomedical citations and available full text.', setup: 'No account or key. Marginalia also has built-in PubMed search.', guide: 'https://claude.com/marketplace/plugins/pubmed-connector', url: 'https://pubmed.mcp.claude.com/mcp' },
  { id: 'openalex-mcp', name: 'OpenAlex research graph', description: 'Explore papers, authors, institutions and citation links.', setup: 'Create a free OpenAlex account. Sign in here; the service uses your account budget.', guide: 'https://help.openalex.org/access/connector/', url: 'https://mcp.openalex.org/mcp', requiresAccount: true },
  { id: 'consensus-mcp', name: 'Consensus', description: 'Search studies and build evidence collections.', setup: 'Sign in here. A Consensus account may raise the service limits.', guide: 'https://docs.consensus.app/consensus-mcp', url: 'https://mcp.consensus.app/mcp', requiresAccount: true },
  { id: 'courtlistener-mcp', name: 'CourtListener', description: 'Search US court records, dockets and citations.', setup: 'A free CourtListener account is required. Sign in here. Marginalia also has built-in opinion search with a free API token under Research sources.', guide: 'https://courtlistener.com/help/mcp', url: 'https://mcp.courtlistener.com/', requiresAccount: true },
  { id: 'descrybe-mcp', name: 'Descrybe Legal Engine', description: 'Search US cases, statutes and regulations; check citations.', setup: 'A Descrybe subscription is required. Sign in here.', guide: 'https://descrybe.com/connect', url: 'https://mcp.descrybe.com/mcp', requiresAccount: true },
  { id: 'usafacts', name: 'USAFacts government data', description: 'Explore US population, spending, housing and economic data with source links.', setup: 'No account or key. This covers government data, not council agendas or bills.', guide: 'https://usafacts.org/claude-connector/', url: 'https://data.mcp.usafacts.org/mcp' },
  { id: 'nyc-council', name: 'NYC Council (Legistar)', description: 'Search NYC bills, meetings, votes and attachments using BetaNYC’s local server.', setup: 'Requires Node.js 22.13+ and a free NYC Council Legistar token. Add the token as LEGISTAR_TOKEN in this connector’s Settings it needs, then Check connectors. This preset covers NYC only.', guide: 'https://github.com/BetaNYC/nyc-council-mcp#readme', command: 'npx -y @betanyc/nyc-council-mcp serve', keyName: 'LEGISTAR_TOKEN' },
];

export function findStarterConnector(connectors: readonly ConnectorConfig[], starter: ConnectorStarter): ConnectorConfig | undefined {
  return connectors.find((connector) => starter.url
    ? connector.transport === 'remote' && connector.url.replace(/\/+$/, '') === starter.url?.replace(/\/+$/, '')
    : connector.transport === 'local' && connector.command.trim() === starter.command);
}

export function addStarterConnector(connectors: ConnectorConfig[], starter: ConnectorStarter): ConnectorConfig {
  const existing = findStarterConnector(connectors, starter);
  if (existing) return existing;
  const connector: ConnectorConfig = { ...emptyConnector(), name: starter.id,
    transport: starter.url ? 'remote' : 'local', url: starter.url ?? '', command: starter.command ?? '',
    ...(starter.url ? { headers: [] } : { env: starter.keyName ? [{ name: starter.keyName, value: '' }] : [] }),
  };
  connectors.push(connector);
  return connector;
}
