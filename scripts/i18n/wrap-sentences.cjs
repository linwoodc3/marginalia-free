// Wraps English sentences and labels where they are written, in files whose
// text people read (views, pop-ups, settings, services, generated pages).
// Never wraps: text the model reads (agentOnlyFile), object keys, imports,
// logging, HTML-bearing templates, any string the code compares or looks up
// (===, case, includes/has/get/startsWith…), or a value whose expected type is
// a fixed set of words.
//
// node scripts/i18n/wrap-sentences.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { isHumanText, skipFile, agentOnlyFile, isPromptFunction } = require('./sinks.cjs');
const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
const config = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
const ours = program.getSourceFiles().filter((sf) => { const r = path.relative(root, sf.fileName); return r.startsWith('src/') && /\.tsx?$/.test(r) && !r.includes('node_modules'); });

// 1. Every string the code compares or looks up is an identifier, everywhere.
const compared = new Set();
const LOOKUPS = new Set(['includes', 'has', 'get', 'set', 'add', 'delete', 'startsWith', 'endsWith', 'indexOf', 'lastIndexOf', 'getAttribute', 'querySelector', 'querySelectorAll', 'closest', 'matches', 'hasOwnProperty', 'split', 'replace', 'replaceAll', 'match', 'test', 'search']);
const lit = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;
for (const sf of ours) ts.forEachChild(sf, function walk(n) {
  if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.InKeyword].includes(n.operatorToken.kind)) { for (const s of [lit(n.left), lit(n.right)]) if (s) compared.add(s); }
  if (ts.isCaseClause(n) && lit(n.expression)) compared.add(lit(n.expression));
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && LOOKUPS.has(n.expression.name.text)) for (const a of n.arguments) if (lit(a)) compared.add(lit(a));
  if (ts.isArrayLiteralExpression(n) && ts.isPropertyAccessExpression(n.parent) && LOOKUPS.has(n.parent.name.text)) for (const e of n.elements) if (lit(e)) compared.add(lit(e));
  if (ts.isLiteralTypeNode(n) && lit(n.literal)) compared.add(lit(n.literal));
  ts.forEachChild(n, walk);
});

const label = (s) => isHumanText(s) && /^[A-Z“"(]/.test(s.trim()) && (/\s/.test(s.trim()) || /^[A-Z][a-z]{2,}$/.test(s.trim()));
const isT = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT', 'tn', 'i18nTn'].includes(n.expression.text);
let total = 0; const perFile = [];
for (const sf of ours) {
  const rel = path.relative(root, sf.fileName);
  if (skipFile(rel) || agentOnlyFile(rel) || /^src\/i18n\//.test(rel) || /^src\/services\/uiCore\.ts$/.test(rel) || /^src\/services\/language\.ts$/.test(rel) || /^src\/ui\/brandLogos\.ts$/.test(rel)) continue;
  const text = sf.getFullText();
  if (/'zh-CN'\s*:/.test(text)) continue; // a copy-table file: already translated
  const usesAlias = /\bt as i18nT\b/.test(text);
  const hasPlainT = /import \{[^}]*\bt\b(?! as)[^}]*\} from '[./]*i18n\/t'/.test(text);
  let ownT = false;
  ts.forEachChild(sf, function walk(n) { if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n) || ts.isFunctionDeclaration(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === 't') ownT = true; ts.forEachChild(n, walk); });
  const fn = usesAlias || (ownT && !hasPlainT) ? 'i18nT' : 't';
  const edits = [];
  // Module-level text is evaluated once, before the language is known: leave it
  // English here and translate it where it is shown.
  const inFunction = (n) => { for (let a = n.parent; a; a = a.parent) if (ts.isFunctionLike(a)) return true; return false; };
  const fnName = (a) => ((ts.isFunctionDeclaration(a) || ts.isMethodDeclaration(a)) && a.name ? a.name.getText(sf) : (ts.isArrowFunction(a) || ts.isFunctionExpression(a)) && a.parent && (ts.isVariableDeclaration(a.parent) || ts.isPropertyAssignment(a.parent)) ? a.parent.name.getText(sf) : null);
  const inPrompt = (n) => { for (let a = n.parent; a; a = a.parent) if (ts.isFunctionLike(a) && isPromptFunction(fnName(a))) return true; return false; };
  const skipParent = (n) => {
    const p = n.parent;
    if (!p || !inFunction(n) || inPrompt(n)) return true;
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p) || ts.isExternalModuleReference(p)) return true;
    if (ts.isPropertyAssignment(p) && p.name === n) return true;
    if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return true;
    // data-marginalia-* attributes hold a lookup KEY a view rereads to retranslate itself
    // in place on a language change (view.ts's refreshInterface()); never the shown text.
    if (ts.isPropertyAssignment(p) && (ts.isStringLiteral(p.name) || ts.isIdentifier(p.name)) && /^data-marginalia-/.test(p.name.text) && p.initializer === n) return true;
    if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === 'setAttr' && p.arguments[1] === n && ts.isStringLiteral(p.arguments[0]) && /^data-marginalia-/.test(p.arguments[0].text)) return true;
    if (ts.isCallExpression(p) && /^(console\.\w+|log|debug|warn|logger\.\w+|require|this\.log|trace|setIcon|addIcon|registerView|registerExtensions|querySelector\w*|addClass|removeClass|toggleClass|hasClass)$/.test(p.expression.getText(sf).replace(/^.*\.(?=\w+$)/, (m) => m.startsWith('console') ? m : ''))) return true;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind !== ts.SyntaxKind.PlusToken && p.operatorToken.kind !== ts.SyntaxKind.BarBarToken && p.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken && p.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return true;
    for (let a = p; a; a = a.parent) { if (isT(a)) return true; if (ts.isSourceFile(a)) break; }
    return false;
  };
  const fixedWords = (n) => {
    const ctx = checker.getContextualType(n);
    if (!ctx) return false;
    const parts = ctx.isUnion() ? ctx.types : [ctx];
    return parts.length > 0 && parts.every((x) => x.flags & (ts.TypeFlags.StringLiteral | ts.TypeFlags.Undefined | ts.TypeFlags.Null));
  };
  ts.forEachChild(sf, function walk(n) {
    if (isT(n)) return;
    // Throwing is fine: error text reaches the person through notices.
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (label(n.text) && !compared.has(n.text) && !skipParent(n) && !fixedWords(n) && !/[<>]/.test(n.text)) edits.push([n.getStart(sf), n.getEnd(), `${fn}(${n.getText(sf)})`]);
      return;
    }
    if (ts.isTemplateExpression(n)) {
      const raw = n.head.text + n.templateSpans.map((s) => s.literal.text).join('');
      if (/[<>]/.test(raw) || !label(n.head.text + n.templateSpans.map((s, i) => `{${i}}` + s.literal.text).join('').replace(/\{\d+\}/g, 'x')) || skipParent(n) || fixedWords(n)) { ts.forEachChild(n, walk); return; }
      const format = (n.head.text + n.templateSpans.map((s, i) => `{${i}}` + s.literal.text).join(''));
      if (!/[A-Za-z]{2,}/.test(format.replace(/\{\d+\}/g, ''))) { ts.forEachChild(n, walk); return; }
      edits.push([n.getStart(sf), n.getEnd(), `${fn}(${JSON.stringify(format)}, ${n.templateSpans.map((s) => s.expression.getText(sf)).join(', ')})`]);
      return;
    }
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  total += edits.length; perFile.push(`${edits.length} ${rel}`);
  if (!write) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = fs.readFileSync(sf.fileName, 'utf8');
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  if (!/from '[./]*i18n\/t'/.test(out)) {
    let spec = path.relative(path.dirname(sf.fileName), path.join(root, 'src', 'i18n', 't')).split(path.sep).join('/');
    if (!spec.startsWith('.')) spec = `./${spec}`;
    const imports = [...out.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length + 1 : 0;
    out = out.slice(0, at) + `import { ${fn === 'i18nT' ? 't as i18nT' : 't'} } from '${spec}';\n` + out.slice(at);
  }
  fs.writeFileSync(sf.fileName, out);
}
console.log(`${write ? 'Wrapped' : 'Would wrap'} ${total} sentences and labels; ${compared.size} compared strings left alone.`);
console.log(perFile.sort((a, b) => parseInt(b) - parseInt(a)).slice(0, 40).join('\n'));
