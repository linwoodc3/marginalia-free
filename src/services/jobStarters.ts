/**
 * "Start with your job": for each kind of professional, what Marginalia already does with no setup, what one click or
 * one free token adds, and what it does not connect to. Every "built in" line names something the tool servers really
 * have (agent/scholarlySearch.ts, agent/webTools.ts); the "not connected" lines keep it honest about paid databases.
 */
export interface JobStarter {
  id: string;
  name: string;
  /** What works now, in plain words. */
  builtIn: string[];
  /** What a click or a free token adds. `action` is a button the Settings screen knows. */
  adds: { text: string; action?: 'add-pubmed' | 'courtlistener-token' }[];
  /** What is not connected, so nobody assumes it is. */
  notConnected: string;
}

export const JOB_STARTERS: readonly JobStarter[] = [
  {
    id: 'lawyer', name: 'Lawyer or paralegal',
    builtIn: ['Search the Federal Register for rules, proposed rules and notices (no key).', 'Read and compare documents you give it, with tracked changes in Word.', 'Search the web and read pages; a page that has gone is read from its saved copy and labeled as one.'],
    adds: [{ text: 'Court opinions from CourtListener: paste a free token (a minute to get).', action: 'courtlistener-token' }],
    notConnected: 'PACER, Westlaw and Lexis are not connected. If your court or firm offers one as a connector, paste its server address under “+ Online connector”.',
  },
  {
    id: 'academic', name: 'Academic researcher',
    builtIn: ['Search papers in OpenAlex, Crossref, PubMed and arXiv at once, with no sign-in.', 'Look up one paper by DOI, PubMed id or arXiv id and check that it says what is claimed.', 'Save open-access PDFs, and see which sources an answer used under Show basis.'],
    adds: [{ text: 'PubMed full text and article links: one click.', action: 'add-pubmed' }],
    notConnected: 'Publisher paywalls are not bypassed. Papers behind a paywall can be read only if you give Marginalia the file.',
  },
  {
    id: 'medical', name: 'Medical or life-science researcher',
    builtIn: ['Search PubMed and other literature with no sign-in.', 'Analyze spreadsheets and make charts (Python is a Pro, Manage and Team option).'],
    adds: [{ text: 'PubMed connector: abstracts, related articles and PMC full text where it is free to read. One click.', action: 'add-pubmed' }],
    notConnected: 'Patient records and clinical systems are not connected. Do not paste patient information into any AI service your organization has not approved.',
  },
  {
    id: 'online', name: 'Online or open-source researcher, journalist',
    builtIn: ['Search the web with no key and read pages as text, with the address and the time you read them.', 'If a page is gone or blocks programs, read the Wayback Machine’s saved copy, marked with its date.', 'Cite each page you rely on, with its address and the time you read it.'],
    adds: [{ text: 'Steadier search: choose Brave Search or Tavily in Settings, Network and web search (your own key).' }],
    notConnected: 'Social networks and paid data brokers are not connected. Sites that need your sign-in can be added under “Signed-in sites”.',
  },
  {
    id: 'analyst', name: 'Crime or intelligence analyst',
    builtIn: ['Read and tabulate case files and spreadsheets, find patterns and draw charts and network graphs (the Python option).', 'Search the web and public records, with every source recorded.'],
    adds: [{ text: 'Public court records from CourtListener: paste a free token.', action: 'courtlistener-token' }],
    notConnected: 'Law-enforcement databases are not connected. Keep case data in your vault or on systems your agency approves.',
  },
];
