// The source files that only Pro and Team carry. The Free build and the public repo get a
// stand-in with the same export names and none of the code. Add a file here to make it paid.
//
// Stand-in rules: functions do nothing and return undefined, classes do nothing, tool
// definitions are undefined, lists are empty. `values` overrides where Free code relies on a
// result; `keep` copies a small real helper that a Free feature needs. In the public repo the
// stand-ins also carry the modules' type signatures (paidModuleTypes), so Free callers keep
// their types and pass lint; the compiled code is the same with or without them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const STUB_MARK = '// marginalia-free-stand-in';

export const PAID_MODULES = {
  // Files Free code imports get a stand-in. Files only paid code imports are left out of the
  // public repo automatically (paidOnlyFiles), so they need no entry.
  'movie/movieTool.ts': {},
  // `types` gives a name from a file the public repo leaves out (default any) the shape Free reads.
  'movie/offline.ts': { values: { movieCsp: "(_localFiles?: any) => ''" }, types: { MovieSpec: '{ id: string; title: string; [key: string]: unknown }' } },
  'services/moviePreview.ts': { values: { extractMovieFences: '(_markdown?: any): any => []', isMovieHtml: '(_html?: any) => false' } },
  'ui/movieActivity.ts': { values: { isMovieTask: '(_name?: any) => false' } },
  'ui/movieRequestModal.ts': {},
  'services/teamStore.ts': {},
  'services/teamJournal.ts': { keep: ['DEFAULT_TEAM_CONFIG', 'normalizeTeamConfig', 'normalizeFiscalStart', 'fiscalYearOf'] },
  'services/managerStart.ts': {}, 'managerStart.ts': {},
  'yearNotesView.ts': {}, 'yearNotesPrivate.ts': {},
  'agent/yearNotesStore.ts': {}, 'agent/yearNotesRepository.ts': {}, 'agent/yearNotesTool.ts': {},
  'services/yearNotesApproval.ts': {}, 'ui/yearNotesApprovalCard.ts': {}, 'ui/teamDraftCard.ts': {},
  'agent/viz/yearNotesArtifacts.ts': {}, 'agent/viz/managerArtifacts.ts': {},
  'services/reviewWorkbenchHtml.ts': { values: { connectableReviewWorkbenchHtml: '(html: string) => html' } },
  'services/reviewWorkbenchHost.ts': {},
  'agent/imageGeneration.ts': {},
  'evidence/explorerTool.ts': {},
  // Style profiles ("First pass as…"): the doc-tools commands refuse in Free instead of returning nothing.
  'docTools/styleProfile.ts': { values: Object.fromEntries(['extract', 'count', 'verify', 'score', 'readPairs'].map((name) =>
    [name, "(..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); }"])) },
  'evidence/explorer.ts': { values: {
    isEvidenceExplorerHtml: '(_html: string) => false',
    parseEvidenceExplorerHtml: '(_html: string): any => null',
    evidenceExplorerHtml: "(..._args: any[]): string => { throw new Error('pro_feature: evidence explorer'); }",
    evidenceSrcdoc: '(_html: string) => ""',
  } },
  // Paid connections, scheduled work, and shared folders. Keep saved jobs as-is when a
  // Free install opens settings so switching editions cannot erase their configuration.
  'services/accountConnect.ts': {},
  'services/connectorCatalog.ts': {},
  'services/connectorSignIn.ts': {},
  'ui/connectorInspector.ts': {},
  'ui/connectionBadge.ts': {},
  'agent/mailImap.ts': { values: { MAIL_PRESETS: '{} as Record<string, any>', readMailAccounts: '(): any[] => []' } },
  'agent/microsoftGraph.ts': {},
  'agent/microsoft365.ts': {},
  'services/scheduledJobs.ts': { values: { cleanScheduledJobs: '(jobs?: ScheduledJob[]) => jobs ?? []' } },
  'services/systemScheduledJobs.ts': {},
  'ui/scheduledJobsModal.ts': {},
  'services/sharedFolder.ts': {},
  'agent/sharedFilesTool.ts': {},
  'ui/sharedFiles.ts': {},
};

/** Files only the paid modules use; the public repo does not get them. */
export const PAID_FILES = ['video-toolkit/**', 'src/movie/generated/**', 'src/services/reviewCalendar.js.txt', 'src/services/reviewCalendar.css.txt'];

/** Team-only guidance and records accidentally carried by the shared safe library. */
export function isPaidLibraryFile(rel) {
  const p = rel.replace(/^library\/free\//, '');
  return /^productivity\/(?:templates\/native-year-notes\/|references\/(?:year-notes-native|team-journal-format|manager-artifacts|manager-operating-picture)\.md$|references\/management-library\/|schemas\/manager-relationship-state\.schema\.json$|templates\/examples\/(?:manager-morning-rollup|second-line-managers-overview|team-health-debrief|leadership-decision-brief)\.json$)/.test(p)
    || /(?:^|\/)(?:MANIFEST|SHA256SUMS)\.txt$/.test(p)
    || /(?:^|\/)scripts\/test_[^/]+$/.test(p);
}

/** Remove paid instructions from Free skill text while leaving the Free skill usable. */
export function freeLibraryText(rel, source) {
  if (!/\.(?:md|txt)$/.test(rel)) return source;
  let paidSection = false;
  return source.split('\n').filter(line => {
    if (/^## /.test(line)) paidSection = /^## (?:Native Year Notes records in Marginalia|Manager pages)\s*$/.test(line);
    return !paidSection && !/year_notes|team_journal|year-notes-native|team-journal-format|manager-artifacts|manager-operating-picture|native-year-notes/.test(line);
  }).join('\n');
}

const FREE_METHODS = {
  'settings.ts': {
    renderShared: "{ containerEl.createEl('p', { text: proFeatureHint('shared_folders') }); }",
    // Research source keys are Free; account connections and added connectors are Pro.
    renderConnectors: "{ containerEl.createEl('p', { text: proFeatureHint('connectors') }); this.renderResearchKeys(containerEl); }",
    renderAccountConnections: '{}', renderMailAccounts: '{}',
    showSignInAppProblem: '{}', renderConnectorSignInApp: '{}', renderNameValueList: '{}',
  },
  'services/connectors.ts': {
    gmailConnector: '{ return emptyConnector(); }',
    hostedConnector: '{ return emptyConnector(); }',
    ownConnectorNeedsSignIn: '{ return false; }',
    adoptConnectorForSignIn: '{ return null; }',
    isGmailConnector: '{ return false; }',
    connectorServerConfig: '{ return null; }',
    setHostedTokenRefresher: '{}',
    describeConnectorStatus: "{ return { status: status?.status ?? 'unknown', tone: 'neutral', label: t('Not checked') }; }",
    applyConnectorSettings: `{
      const mcpServers: OpenCodeMcpConfig = { ...capabilities.mcpServers };
      const mcpServerSources: Record<string, string> = { ...capabilities.mcpServerSources };
      for (const plan of githubConnectorPlans(githubConnectionsOf(settings), searchPath)) {
        if (!plan.config) continue;
        mcpServers[plan.name] = plan.config;
        mcpServerSources[plan.name] = CONNECTOR_ORIGIN_GITHUB;
      }
      for (const name of settings.disabledConnectorNames ?? []) {
        delete mcpServers[name]; delete mcpServerSources[name];
      }
      return { ...capabilities, mcpServers, mcpServerSources };
    }`,
  },
};

/** Drop paid tool descriptions and handlers from the shared Free server. */
function freeAnalysisServer(source) {
  if (source.startsWith('// marginalia-free-analysis-server')) return source;
  const tree = ts.createSourceFile('analysisMcpServer.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const replacements = [];
  let paidNames;
  let allTools;
  let runTool;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'TOOL_FEATURES' && ts.isObjectLiteralExpression(node.initializer)) {
      paidNames = new Set(node.initializer.properties.map((p) => p.name?.getText(tree).replace(/^['"]|['"]$/g, '')).filter(Boolean));
      replacements.push([node.initializer.getStart(tree), node.initializer.end, '{}']);
    }
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'allTools') allTools = node;
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'runTool') runTool = node;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  if (!paidNames || paidNames.size < 20 || !allTools || !runTool) throw new Error('free-source: paid analysis tool boundary changed');
  const walk = (node, fn) => { fn(node); ts.forEachChild(node, (child) => walk(child, fn)); };
  // Names this server imports from paid modules: in Free they are empty stand-ins.
  const paidImports = new Set();
  for (const st of tree.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause?.namedBindings || !ts.isNamedImports(st.importClause.namedBindings)) continue;
    const target = `${path.posix.join('agent', st.moduleSpecifier.text)}.ts`;
    if (Object.hasOwn(PAID_MODULES, target)) for (const e of st.importClause.namedBindings.elements) paidImports.add(e.name.text);
  }
  const usesPaid = (node) => { let found = false; walk(node, (n) => { if (ts.isIdentifier(n) && paidImports.has(n.text)) found = true; }); return found; };
  let removedDefinitions = 0;
  let removedEntries = 0;
  const list = allTools.body.statements.find(ts.isReturnStatement)?.expression;
  if (!list || !ts.isArrayLiteralExpression(list)) throw new Error('free-source: allTools no longer returns a list');
  for (const element of list.elements) {
    if (!usesPaid(element)) continue;
    // The entry, its comment and its comma: Free lists none of the paid tools.
    const comma = source.slice(element.end).match(/^\s*,/);
    replacements.push([element.getFullStart(), element.end + (comma ? comma[0].length : 0), '']);
    removedEntries++;
  }
  walk(allTools, (node) => {
    if (!ts.isArrayLiteralExpression(node)) return;
    for (const element of node.elements) {
      if (!ts.isObjectLiteralExpression(element)) continue;
      const name = element.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(tree) === 'name');
      if (!name || !paidNames.has(name.initializer.text)) continue;
      const comma = source.slice(element.end).match(/^\s*,/);
      if (!comma) throw new Error(`free-source: cannot remove paid tool ${name.initializer.text}`);
      replacements.push([element.getStart(tree), element.end + comma[0].length, '']);
      removedDefinitions++;
    }
  });
  let removedCases = 0;
  walk(runTool, (node) => {
    if (!ts.isSwitchStatement(node)) return;
    for (const clause of node.caseBlock.clauses) {
      if (!ts.isCaseClause(clause) || !(paidNames.has(clause.expression.text) || clause.expression.text === 'image_info')) continue;
      replacements.push([clause.getStart(tree), clause.end, '']);
      removedCases++;
    }
  });
  // image_info reads pictures for movies; it is handled by the movie code, which Free leaves out.
  if (removedDefinitions < 2 || removedEntries < 5 || removedCases !== paidNames.size + 1) throw new Error(`free-source: removed ${removedDefinitions} definitions, ${removedEntries} paid list entries and ${removedCases}/${paidNames.size + 1} paid handlers`);
  for (const [start, end, replacement] of replacements.sort((a, b) => b[0] - a[0])) source = source.slice(0, start) + replacement + source.slice(end);
  return '// marginalia-free-analysis-server\n' + source.replace(/[ \t]+(?=\n)/g, '');
}

/** Names a module imports but never uses. */
function unusedImports(rel, source) {
  const tree = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const imported = new Map();
  const used = new Set();
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause?.name) imported.set(clause.name.text, clause.name);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const e of clause.namedBindings.elements) imported.set(e.name.text, e);
      if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) imported.set(clause.namedBindings.name.text, clause.namedBindings);
      return;
    }
    if (ts.isIdentifier(node)) used.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return { tree, unused: new Set([...imported.keys()].filter((n) => !used.has(n))) };
}

/**
 * Drop imports that only the removed paid code used, so the Free source does not name paid
 * tools it no longer calls. Imports that were already unused stay as they are.
 */
function dropStrandedImports(rel, before, after) {
  const was = unusedImports(rel, before).unused;
  const { tree, unused } = unusedImports(rel, after);
  const stranded = new Set([...unused].filter((n) => !was.has(n)));
  if (!stranded.size) return after;
  const edits = [];
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) || !node.importClause) continue;
    const clause = node.importClause;
    const named = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
    const keepNamed = named.filter((e) => !stranded.has(e.name.text));
    const keepDefault = clause.name && !stranded.has(clause.name.text);
    const ns = clause.namedBindings && ts.isNamespaceImport(clause.namedBindings) ? clause.namedBindings : null;
    const keepNs = ns && !stranded.has(ns.name.text);
    if (keepNamed.length === named.length && (!clause.name || keepDefault) && (!ns || keepNs)) continue;
    const parts = [];
    if (keepDefault) parts.push(clause.name.text);
    if (keepNs) parts.push(ns.getText(tree));
    if (keepNamed.length) parts.push(`{ ${keepNamed.map((e) => e.getText(tree)).join(', ')} }`);
    // A declaration left with no names goes entirely; the stand-ins it pointed at have no side effects.
    const start = node.getStart(tree);
    const end = parts.length ? node.end : node.end + (after.slice(node.end).match(/^[ \t]*\r?\n/)?.[0].length ?? 0);
    const text = parts.length ? `import ${clause.isTypeOnly ? 'type ' : ''}${parts.join(', ')} from ${node.moduleSpecifier.getText(tree)};` : '';
    edits.push([start, end, text]);
  }
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) after = after.slice(0, start) + text + after.slice(end);
  return after;
}

/** Remove paid UI method bodies from source that ships in Free. */
export function freeSource(rel, source) {
  const free = freeSourceBodies(rel, source);
  return free === source ? free : dropStrandedImports(rel, source, free);
}

function freeSourceBodies(rel, source) {
  if (rel === 'agent/analysisMcpServer.ts') return freeAnalysisServer(source);
  const methods = FREE_METHODS[rel];
  if (!methods) return source;
  const tree = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const replacements = [];
  const found = new Set();
  const visit = (node) => {
    if ((ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name && node.body && Object.hasOwn(methods, node.name.getText(tree))) {
      found.add(node.name.getText(tree));
      replacements.push([node.body.getStart(tree), node.body.end, methods[node.name.getText(tree)]]);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  for (const name of Object.keys(methods)) if (!found.has(name)) throw new Error(`free-source: missing ${rel}:${name}`);
  for (const [start, end, replacement] of replacements.sort((a, b) => b[0] - a[0])) source = source.slice(0, start) + replacement + source.slice(end);
  if (rel === 'services/connectors.ts') {
    source = source.replace(/export const (GMAIL_MCP_URL|GMAIL_READONLY_SCOPE|PIPEDREAM_MCP_URL) = '[^']*';/g, "export const $1 = '';" );
  }
  return source;
}

export function freeSourcePlugin(root) {
  return { name: 'free-leaves-out-paid-ui', setup(build) {
    build.onLoad({ filter: /(?:\/settings\.ts|\/services\/connectors\.ts|\/agent\/analysisMcpServer\.ts)$/ }, (args) => {
      const rel = path.relative(path.join(root, 'src'), args.path).split(path.sep).join('/');
      if (!Object.hasOwn(FREE_METHODS, rel) && rel !== 'agent/analysisMcpServer.ts') return undefined;
      return { contents: freeSource(rel, readFileSync(args.path, 'utf8')), loader: 'ts', resolveDir: path.dirname(args.path) };
    });
  } };
}

/** The whole top-level declaration of `name`, from its `export` line to the closing line. */
function declaration(source, name) {
  const lines = source.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^export (async )?(function|const) ${name}\\b`).test(l));
  if (start < 0) throw new Error(`paid-modules: cannot keep ${name}; it is not an exported function or const.`);
  if (/[;}]\s*$/.test(lines[start]) && !/[{[(]\s*$/.test(lines[start])) return lines[start];
  const end = lines.findIndex((l, i) => i > start && /^[}\]]/.test(l));
  return lines.slice(start, end + 1).join('\n');
}

/**
 * The declaration (.d.ts) text of every paid module, without comments, from one type-check of
 * the private source. The public stand-ins carry these signatures so Free callers keep their
 * types (and pass lint) while the code behind them stays private.
 */
export function paidModuleTypes(root) {
  const host = { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} };
  const config = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.json'), {}, host);
  const program = ts.createProgram(config.fileNames, {
    ...config.options, declaration: true, emitDeclarationOnly: true, noEmit: false, removeComments: true, isolatedModules: false,
  });
  const types = {};
  for (const rel of Object.keys(PAID_MODULES)) {
    const file = program.getSourceFile(path.join(root, 'src', rel));
    if (file) program.emit(file, (_name, text) => { types[rel] = text; }, undefined, true);
  }
  return types;
}

/**
 * Split a module's declarations into what a typed stand-in needs: type-only imports (names from
 * files the public repo leaves out become `any`), declarations by exported name, and the
 * module-private declarations the exported ones refer to.
 */
function readTypes(rel, dts, has, listed, overrides = {}) {
  const tree = ts.createSourceFile(`${rel}.d.ts`, dts, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const text = (node) => dts.slice(node.getStart(tree), node.end);
  const target = (spec) => {
    if (!spec.startsWith('.')) return true;
    const base = path.posix.join('src', path.posix.dirname(rel), spec);
    return ['.ts', '.tsx', '/index.ts', '/index.tsx'].some((ext) => has(base + ext));
  };
  const header = [];
  const imported = new Set();
  const named = new Map();
  const local = [];
  const exported = (node) => node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const node of tree.statements) {
    if (ts.isImportDeclaration(node)) {
      const spec = node.moduleSpecifier.text;
      const names = node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)
        ? node.importClause.namedBindings.elements.map((e) => {
          const from = e.propertyName?.text ?? e.name.text;
          // A name the module passes on (export { x }) is imported under another name, so the
          // stand-in can declare its own x typed after it.
          if (listed.has(e.name.text)) { imported.add(e.name.text); return `${from} as __${e.name.text}Import`; }
          return e.propertyName ? `${from} as ${e.name.text}` : from;
        }) : [];
      if (!target(spec)) { for (const n of names.map((x) => x.split(' as ').pop())) header.push(`type ${n} = ${overrides[n] ?? 'any'};`); continue; }
      if (names.length) header.push(`import type { ${names.join(', ')} } from '${spec}';`);
      else if (node.importClause) header.push(`import type ${text(node.importClause)} from '${spec}';`);
      continue;
    }
    if (ts.isExportDeclaration(node) || ts.isExportAssignment(node)) continue;
    if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        const entry = { kind: 'const', type: d.type ? text(d.type) : null };
        if (exported(node)) named.set(d.name.getText(tree), entry); else local.push({ name: d.name.getText(tree), text: text(node) });
      }
      continue;
    }
    const name = node.name?.getText(tree);
    if (!name) continue;
    if (!exported(node)) { local.push({ name, text: text(node) }); continue; }
    if (ts.isFunctionDeclaration(node)) {
      const entry = named.get(name) ?? { kind: 'function', signatures: [] };
      const params = `(${node.parameters.map(text).join(', ')})`;
      const generics = node.typeParameters ? `<${node.typeParameters.map(text).join(', ')}>` : '';
      entry.signatures.push(`${generics}${params}: ${node.type ? text(node.type) : 'any'}`);
      named.set(name, entry);
    } else if (ts.isClassDeclaration(node)) {
      named.set(name, { kind: 'class', text: text(node).replace(/^export\s+(?:default\s+)?declare\s+/, 'declare ').replace(/^declare (abstract )?class \w+/, `declare $1class __${name}Shape`) });
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      named.set(name, { kind: 'type', text: text(node) });
    }
  }
  // Inline type references into a left-out file, e.g. import("./spec").SceneType, become any.
  const clean = (s) => s
    .replace(/import\(["']([^"']+)["']\)(?:\.[A-Za-z0-9_$]+)+/g, (m, spec) => (target(spec) ? m : 'any'))
    .replace(/(\w\?: [^,;()]+?) \| undefined(?=[,;)])/g, '$1');
  for (const entry of named.values()) {
    if (entry.text) entry.text = clean(entry.text);
    if (entry.type) entry.type = clean(entry.type);
    if (entry.signatures) entry.signatures = entry.signatures.map(clean);
  }
  return { header, imported, named, local: local.map((l) => ({ ...l, text: clean(l.text) })) };
}

/** The function type of a declared function, as `{ (a: A): R; (b: B): S }` so overloads survive. */
const callType = (signatures) => `{ ${signatures.join('; ')} }`;

/**
 * A stand-in for a paid module. With `types` (its declaration text) and `has` (whether the
 * public repo carries a source file), the stand-in keeps every exported signature; the code it
 * compiles to is the same either way: functions do nothing and lists are empty.
 */
export function standIn(rel, source, { types, has = () => true } = {}) {
  if (source.startsWith(STUB_MARK)) return source;
  const { keep = [], values = {} } = PAID_MODULES[rel];
  const out = [STUB_MARK, '// This part of Marginalia is in the Pro download, not in Free.', '// @ts-nocheck'];
  const listed = new Set([...source.matchAll(/^export (?:type )?\{([^}]*)\}/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/^type /, '').split(/\s+as\s+/).pop()).filter(Boolean)));
  const typed = types ? readTypes(rel, types, has, listed, PAID_MODULES[rel].types) : null;
  const decl = (name) => typed?.named.get(name);
  const annotation = (name) => {
    const d = decl(name);
    if (d?.kind === 'const' && d.type) return `: ${d.type}`;
    if (d?.kind === 'function') return `: ${callType(d.signatures)}`;
    return '';
  };
  const typeOf = (name) => (decl(name)?.kind === 'type' ? decl(name).text : `export type ${name} = any;`);
  const fn = (name, async) => {
    const d = decl(name);
    const overloads = d?.kind === 'function' ? d.signatures.map((s) => `export function ${name}${s};`) : [];
    return [...overloads, `export ${async ? 'async ' : ''}function ${name}(..._args: any[]): any { return undefined; }`].join('\n');
  };
  const cls = (name) => {
    const d = decl(name);
    const body = `export class ${name} { [key: string]: any; constructor(..._args: any[]) {} open() {} close() {} }`;
    if (d?.kind !== 'class') return body;
    return `${d.text}\nexport type ${name} = __${name}Shape;\nexport const ${name} = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __${name}Shape;`;
  };
  const emitted = new Set();
  if (typed) out.push(...typed.header);
  for (const line of source.split('\n')) {
    const m = line.match(/^export (default |declare )?(abstract )?(async )?(type|interface|function|const|let|class|enum)\s+([A-Za-z0-9_]+)/);
    if (!m) {
      // Passing on another paid module's names is fine: that module is a stand-in too.
      const all = line.match(/^export \* from '(\.[^']+)';/);
      if (all && Object.hasOwn(PAID_MODULES, `${path.posix.join(path.posix.dirname(rel), all[1])}.ts`)) { out.push(line); continue; }
      const list = line.match(/^export (type )?\{([^}]*)\}/);
      if (list) {
        for (const item of list[2].split(',').map((x) => x.trim()).filter(Boolean)) {
          const isType = Boolean(list[1]) || item.startsWith('type ');
          const name = item.replace(/^type /, '').split(/\s+as\s+/).pop();
          const imported = typed?.imported.has(name) ? `__${name}Import` : null;
          if (isType) out.push(imported ? `export type ${name} = ${imported};` : `export type ${name} = any;`);
          else if (values[name]) out.push(`export const ${name}${imported ? `: typeof ${imported}` : ''} = ${values[name]};`);
          else if (imported) out.push(`export function ${name}(..._args: Parameters<typeof ${imported}>): ReturnType<typeof ${imported}> { return undefined; }`);
          else out.push(fn(name, false));
          emitted.add(name);
        }
        continue;
      }
      if (/^export\s*(\{|\*|default|type\s*\{)/.test(line)) throw new Error(`paid-modules: ${rel} has an export the stand-in cannot copy: ${line}`);
      continue;
    }
    const [, , , async, kind, name] = m;
    emitted.add(name);
    if (kind === 'type' || kind === 'interface') out.push(typeOf(name));
    else if (keep.includes(name)) out.push(declaration(source, name));
    else if (values[name]) out.push(`export const ${name}${annotation(name)} = ${values[name]};`);
    else if (kind === 'class') out.push(cls(name));
    else if (kind === 'function') out.push(fn(name, async));
    else {
      const literal = line.match(new RegExp(`^export const ${name}(?::[^=]+)? = ('[^'\\\\]*');\\s*$`));
      const type = annotation(name);
      if (literal) out.push(`export const ${name} = ${literal[1]};`);
      else if (/=\s*(\[|new Set\(\[)/.test(line)) out.push(`export const ${name}${type || ': any'} = ${/new Set/.test(line) ? 'new Set()' : '[]'};`);
      else if (/=\s*(async\s*)?\(/.test(line)) out.push(`export const ${name}${type} = (..._args: any[]): any => undefined;`);
      else out.push(`export const ${name}${type || ': any'} = undefined;`);
    }
  }
  // Module-private types the exported signatures refer to; ambient, so they compile to nothing.
  if (typed) for (const l of typed.local) if (!emitted.has(l.name)) out.push(/^(declare|interface|type)\b/.test(l.text) ? l.text : `declare ${l.text}`);
  return out.join('\n') + '\n';
}

/** esbuild plugin for the Free build. */
export function freeStandInPlugin(root) {
  return {
    name: 'free-leaves-out-paid-code',
    setup(build) {
      build.onLoad({ filter: /\.tsx?$/ }, (args) => {
        const rel = path.relative(path.join(root, 'src'), args.path).split(path.sep).join('/');
        if (!Object.hasOwn(PAID_MODULES, rel)) return undefined;
        return { contents: standIn(rel, readFileSync(args.path, 'utf8')), loader: 'ts', resolveDir: path.dirname(args.path) };
      });
    },
  };
}

/**
 * Source files only the paid code reaches: what the real build includes and the Free build
 * (with stand-ins) does not. The public repo leaves them out, so no paid file ships as source.
 */
export async function paidOnlyFiles(root) {
  const { default: esbuild } = await import('esbuild');
  const common = ['src/main.ts', 'src/agent/analysisMcpServer.ts', 'src/docTools/docTools.ts', 'src/research/mcpClient.ts'];
  const reach = async (plugins, more = []) => {
    const entries = [...common, ...more].map((e) => path.join(root, e));
    const r = await esbuild.build({
      entryPoints: entries, bundle: true, write: false, metafile: true, outdir: path.join(root, '.paid-scan'), platform: 'node', format: 'cjs', logLevel: 'silent', jsx: 'automatic', plugins,
      external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', 'marginalia-payload', 'react', 'react/jsx-runtime', 'react-dom', 'remotion', '@remotion/*'],
      loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text', '.py': 'text' }, define: { __MARGINALIA_EDITION__: '"free"', __MARGINALIA_HELP__: '{}', __MARGINALIA_SIGN_IN_APPS__: '{}' },
    });
    return new Set(Object.keys(r.metafile.inputs).filter((f) => f.startsWith('src/')));
  };
  const all = await reach([], ['src/movie/player.tsx', 'src/movie/compositions.tsx']);
  const free = await reach([freeStandInPlugin(root)]);
  return [...all].filter((f) => !free.has(f) && !Object.hasOwn(PAID_MODULES, f.slice(4)));
}
