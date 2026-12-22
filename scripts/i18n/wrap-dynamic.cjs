// Translates text where it is shown, not only where it is written: wraps a
// string-typed variable or call passed to a text sink in t(), so English text
// built elsewhere (lists of labels, helper results) follows the interface
// language. Text that is not a key (file names, people's words) passes through
// unchanged. Uses the type checker so only plain strings are wrapped.
//
// node scripts/i18n/wrap-dynamic.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { SINK_METHODS, TEXT_ATTRS, TEXT_PROPS, skipFile } = require('./sinks.cjs');

const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
const config = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
let total = 0; const perFile = [];

for (const sf of program.getSourceFiles()) {
  const rel = path.relative(root, sf.fileName);
  if (rel.startsWith('..') || rel.includes('node_modules') || !rel.startsWith('src/') || skipFile(rel)) continue;
  const text = sf.getFullText();
  const usesAlias = /import \{[^}]*\bt as i18nT\b[^}]*\} from '[./]*i18n\/t'/.test(text);
  const hasPlainT = /import \{[^}]*\bt\b(?! as)[^}]*\} from '[./]*i18n\/t'/.test(text);
  let ownT = false;
  ts.forEachChild(sf, function walk(n) { if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === 't') ownT = true; ts.forEachChild(n, walk); });
  const fn = usesAlias || (ownT && !hasPlainT) ? 'i18nT' : 't';
  const edits = [];
  const isT = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT', 'tn', 'i18nTn'].includes(n.expression.text);
  function consider(node) {
    if (!node) return;
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    if (ts.isConditionalExpression(node)) { consider(node.whenTrue); consider(node.whenFalse); return; }
    if (isT(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || ts.isBinaryExpression(node) || ts.isNumericLiteral(node)) return;
    if (!(ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node))) return;
    // Calls into feature copy tables already return the chosen language.
    if (ts.isCallExpression(node) && /(Copy|Text|copy|Ui|ui|t)$/.test(node.expression.getText(sf).split('.').pop())) return;
    const type = checker.getTypeAtLocation(node);
    const flags = type.isUnion() ? type.types.map((x) => x.flags) : [type.flags];
    if (!flags.every((f) => f & (ts.TypeFlags.String | ts.TypeFlags.StringLiteral))) return;
    edits.push([node.getStart(sf), node.getEnd(), `${fn}(${node.getText(sf)})`]);
  }
  ts.forEachChild(sf, function walk(n) {
    if (require('./sinks.cjs').isNoTranslateFunction(ts, n)) return; // prompts and offline-page code stay as written
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Notice' && n.arguments?.[0]) consider(n.arguments[0]);
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
      if (ts.isPropertyAccessExpression(callee) && SINK_METHODS.includes(method) && n.arguments[0]) consider(n.arguments[0]);
      if (/^create(El|Div|Span)$/.test(method)) for (const a of n.arguments) if (ts.isObjectLiteralExpression(a)) for (const p of a.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        const key = p.name.getText(sf).replace(/['"]/g, '');
        if (TEXT_PROPS.includes(key)) consider(p.initializer);
        if (key === 'attr' && ts.isObjectLiteralExpression(p.initializer)) for (const q of p.initializer.properties) if (ts.isPropertyAssignment(q) && TEXT_ATTRS.includes(q.name.getText(sf).replace(/['"]/g, ''))) consider(q.initializer);
      }
      if ((method === 'setAttr' || method === 'setAttribute') && n.arguments.length > 1 && ts.isStringLiteral(n.arguments[0]) && TEXT_ATTRS.includes(n.arguments[0].text)) consider(n.arguments[1]);
    }
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  total += edits.length; perFile.push(`${rel} ${edits.length}`);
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
console.log(`${write ? 'Wrapped' : 'Would wrap'} ${total} shown values.`);
console.log(perFile.join('\n'));
