// Inventory of every place Marginalia shows text to a person, and whether it
// follows the interface language.
//
// node scripts/i18n/inventory.cjs            summary
// node scripts/i18n/inventory.cjs --list     every untranslated place, file:line
// node scripts/i18n/inventory.cjs --json f   machine-readable report
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { SINK_METHODS, TEXT_ATTRS, TEXT_PROPS, ASSIGN_PROPS, isInterfaceText, skipFile } = require('./sinks.cjs');

const root = path.resolve(__dirname, '..', '..');
const list = process.argv.includes('--list');
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? files(path.join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [path.join(dir, d.name)] : []); }

const report = {
  translated: { copyTables: 0, tCalls: 0 },
  open: { commandNames: [], ribbonTooltips: [], tabTitles: [], errorsShown: [], htmlTemplates: [], menuHelpers: [], otherSentences: [], cssText: [] },
};
// Text the agent reads (prompts, tool descriptions) is not interface text.
const agentFile = (rel) => /^src\/(agent|research|skills)\/.*(prompt|Prompt|instructions|Instructions|tools|Tools|guidance|Guidance)/.test(rel) || /^src\/agent\/(system|prompt)/.test(rel) || /Prompt\.ts$/.test(rel) || /^src\/services\/whereThingsAre\.ts$/.test(rel);
const sentence = (s) => isInterfaceText(s) && /\s/.test(s.trim()) && /^[A-Z“"'(]/.test(s.trim()) && s.trim().split(/\s+/).length >= 2;

for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const at = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const snippet = (n) => n.getText(sf).slice(0, 100).replace(/\s+/g, ' ');
  const isT = (n) => n && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT'].includes(n.expression.text);
  const insideT = (n) => { for (let p = n.parent; p; p = p.parent) { if (isT(p)) return true; if (ts.isBlock(p) || ts.isSourceFile(p)) return false; } return false; };
  if (/'zh-CN'\s*:/.test(text)) {
    ts.forEachChild(sf, function walk(n) { if (ts.isObjectLiteralExpression(n) && n.properties.some((p) => p.name && /zh-CN/.test(p.name.getText(sf)))) report.translated.copyTables++; ts.forEachChild(n, walk); });
  }
  if (skipFile(rel)) continue;
  const literalText = (n) => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => ' x ' + s.literal.text).join('') : null;
  const sinkArg = new Set();
  ts.forEachChild(sf, function walk(n) {
    if (isT(n)) report.translated.tCalls++;
    // Places the wrap transform covers: remember them so they are not counted twice.
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Notice' && n.arguments?.[0]) sinkArg.add(n.arguments[0]);
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
      if (SINK_METHODS.includes(method) && n.arguments[0]) sinkArg.add(n.arguments[0]);
      if (method === 'addRibbonIcon' && n.arguments[1] && literalText(n.arguments[1]) && isInterfaceText(literalText(n.arguments[1]))) report.open.ribbonTooltips.push(`${at(n)} ${snippet(n.arguments[1])}`);
      if (method === 'addCommand' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) {
        const name = n.arguments[0].properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === 'name');
        if (name && !isT(name.initializer) && literalText(name.initializer)) report.open.commandNames.push(`${at(name)} ${snippet(name.initializer)}`);
      }
      if (/^(addSubmenu|menuText|addMenuItem|menuItem)$/.test(method)) for (const a of n.arguments) if (literalText(a) && isInterfaceText(literalText(a)) && !insideT(a)) report.open.menuHelpers.push(`${at(a)} ${method}: ${snippet(a)}`);
    }
    if (ts.isMethodDeclaration(n) && n.name.getText(sf) === 'getDisplayText' && n.body) {
      ts.forEachChild(n.body, function ret(r) { if (ts.isReturnStatement(r) && r.expression && literalText(r.expression) && isInterfaceText(literalText(r.expression))) report.open.tabTitles.push(`${at(r)} ${snippet(r.expression)}`); ts.forEachChild(r, ret); });
    }
    if (ts.isThrowStatement(n) && n.expression && ts.isNewExpression(n.expression) && n.expression.arguments?.[0]) {
      const a = n.expression.arguments[0]; const s = literalText(a);
      if (s && sentence(s) && !agentFile(rel)) report.open.errorsShown.push(`${at(n)} ${snippet(a)}`);
      sinkArg.add(a);
    }
    if ((ts.isTemplateExpression(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isStringLiteral(n)) && /<(p|div|span|h[1-6]|button|li|td|th|label|a|section|strong|em)\b[^>]*>[^<{$]*[A-Za-z]{3,}/.test(n.getText(sf)) && !agentFile(rel)) {
      report.open.htmlTemplates.push(`${at(n)} ${snippet(n)}`);
      sinkArg.add(n);
    }
    ts.forEachChild(n, walk);
  });
  if (agentFile(rel)) continue;
  // Everything else that reads like a sentence and is not in t(), a sink, an import or a key.
  ts.forEachChild(sf, function walk(n) {
    const s = literalText(n);
    if (s !== null && sentence(s) && !insideT(n) && !sinkArg.has(n)) {
      const p = n.parent;
      const skip = ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || (ts.isPropertyAssignment(p) && p.name === n) || ts.isLiteralTypeNode(p)
        || (ts.isCallExpression(p) && /^(console\.\w+|log|debug|warn|logger\.\w+|require|this\.log|trace)$/.test(p.expression.getText(sf)))
        || ts.isCaseClause(p) || (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind));
      if (!skip) report.open.otherSentences.push(`${at(n)} ${snippet(n)}`);
      return;
    }
    ts.forEachChild(n, walk);
  });
}
const css = path.join(root, 'styles.css');
if (fs.existsSync(css)) fs.readFileSync(css, 'utf8').split('\n').forEach((l, i) => { const m = l.match(/content:\s*["']([^"']*[A-Za-z]{3,}[^"']*)["']/); if (m) report.open.cssText.push(`styles.css:${i + 1} ${m[1]}`); });

const counts = Object.fromEntries(Object.entries(report.open).map(([k, v]) => [k, v.length]));
console.log('Follows the interface language:');
console.log(`  feature copy tables: ${report.translated.copyTables}`);
console.log(`  t() calls: ${report.translated.tCalls}`);
console.log('Still fixed English (by kind):');
for (const [k, v] of Object.entries(counts)) console.log(`  ${k}: ${v}`);
if (list) for (const [k, v] of Object.entries(report.open)) { console.log(`\n## ${k}`); console.log(v.join('\n')); }
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 1));
