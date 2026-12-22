// Wraps English interface text in t() so it follows the interface language.
// Places it looks: new Notice(…), Obsidian setters (setText, setName, setDesc,
// setButtonText, setPlaceholder, setTitle, setTooltip), dropdown options,
// createEl/createDiv/createSpan options (text, title, placeholder, attr
// aria-label/title/placeholder), setAttr/setAttribute for those attributes,
// setTooltip(el, text), addSubmenu titles, command names, and
// `.textContent/.title/.placeholder =` assignments.
// The same list is enforced by test/i18nCoverage.test.mjs.
//
// node scripts/i18n/wrap-literals.cjs            dry run: counts and leftovers
// node scripts/i18n/wrap-literals.cjs --write    edit the files
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { SINK_METHODS, TEXT_ATTRS, TEXT_PROPS, ASSIGN_PROPS, isHumanText, skipFile } = require('./sinks.cjs');
const isInterfaceText = (s) => isHumanText(s, { atSink: true });

const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
const verbose = process.argv.includes('--verbose');
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? files(path.join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [path.join(dir, d.name)] : []); }

const quote = (s) => JSON.stringify(s);
let wrapped = 0; const leftovers = []; const changedFiles = [];

for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file);
  if (skipFile(rel)) continue;
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  // A file that already has its own `t` (a parameter or variable) uses an alias.
  let hasOwnT = false;
  ts.forEachChild(sf, function walk(n) {
    if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isBindingElement(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === 't') hasOwnT = true;
    if (ts.isImportSpecifier(n) && n.name.text === 't' && !/i18n\/t['"]/.test(n.parent.parent.parent.moduleSpecifier.getText(sf))) hasOwnT = true;
    ts.forEachChild(n, walk);
  });
  const fn = hasOwnT ? 'i18nT' : 't';
  const edits = [];
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  function convert(node, where) {
    if (!node) return;
    if (ts.isParenthesizedExpression(node)) return convert(node.expression, where);
    if (ts.isConditionalExpression(node)) { convert(node.whenTrue, where); convert(node.whenFalse, where); return; }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken) { convert(node.left, where); convert(node.right, where); return; }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) { convert(node.right, where); return; }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['t', 'i18nT'].includes(node.expression.text)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (isInterfaceText(node.text)) { edits.push([node.getStart(sf), node.getEnd(), `${fn}(${node.getText(sf)})`]); wrapped++; }
      return;
    }
    const parts = flatten(node);
    if (parts) {
      let format = ''; const values = [];
      for (const p of parts) {
        if (typeof p === 'string') format += p.replace(/\{(\d+)\}/g, '{{$1}}');
        else { format += `{${values.length}}`; values.push(p.getText(sf)); }
      }
      if (isInterfaceText(format.replace(/\{\d+\}/g, ''))) { edits.push([node.getStart(sf), node.getEnd(), `${fn}(${quote(format)}, ${values.join(', ')})`]); wrapped++; }
      return;
    }
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node) || ts.isNumericLiteral(node) || ts.isArrowFunction(node) || ts.isNewExpression(node) || ts.isAwaitExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node)) return;
    leftovers.push(`${rel}:${line(node)} ${where}: ${node.getText(sf).slice(0, 90).replace(/\s+/g, ' ')}`);
  }
  // Template literals and + chains become a format string and values.
  function flatten(node) {
    if (ts.isTemplateExpression(node)) {
      const out = [node.head.text];
      for (const span of node.templateSpans) { out.push(span.expression, span.literal.text); }
      return out;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const l = flatten(node.left) ?? (ts.isStringLiteral(node.left) || ts.isNoSubstitutionTemplateLiteral(node.left) ? [node.left.text] : [node.left]);
      const r = flatten(node.right) ?? (ts.isStringLiteral(node.right) || ts.isNoSubstitutionTemplateLiteral(node.right) ? [node.right.text] : [node.right]);
      const all = [...l, ...r];
      return all.some((p) => typeof p === 'string') ? all : null;
    }
    return null;
  }
  function objectText(obj, where) {
    if (!obj || !ts.isObjectLiteralExpression(obj)) return;
    for (const p of obj.properties) {
      if (!ts.isPropertyAssignment(p)) continue;
      const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : '';
      if (TEXT_PROPS.includes(key)) convert(p.initializer, `${where}.${key}`);
      if (key === 'attr' && ts.isObjectLiteralExpression(p.initializer)) {
        for (const a of p.initializer.properties) if (ts.isPropertyAssignment(a) && TEXT_ATTRS.includes(ts.isIdentifier(a.name) || ts.isStringLiteral(a.name) ? a.name.text : '')) convert(a.initializer, `${where}.attr`);
      }
    }
  }
  ts.forEachChild(sf, function walk(n) {
    if (require('./sinks.cjs').isNoTranslateFunction(ts, n)) return; // prompts and offline-page code stay as written
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Notice' && n.arguments?.length) convert(n.arguments[0], 'Notice');
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
      if (ts.isPropertyAccessExpression(callee) && SINK_METHODS.includes(method) && n.arguments.length) convert(n.arguments[0], method);
      if (method === 'addOption' && n.arguments.length > 1) convert(n.arguments[1], 'addOption');
      if (method === 'addOptions' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) for (const p of n.arguments[0].properties) if (ts.isPropertyAssignment(p)) convert(p.initializer, 'addOptions');
      if (ts.isIdentifier(callee) && method === 'setTooltip' && n.arguments.length > 1) convert(n.arguments[1], 'setTooltip');
      if (method === 'addSubmenu' && n.arguments.length > 2) convert(n.arguments[2], 'addSubmenu');
      if (method === 'addCommand' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) for (const p of n.arguments[0].properties) if (ts.isPropertyAssignment(p) && p.name.getText(sf) === 'name') convert(p.initializer, 'addCommand.name');
      if (/^create(El|Div|Span)$/.test(method)) for (const a of n.arguments) objectText(a, method);
      if ((method === 'setAttr' || method === 'setAttribute') && n.arguments.length > 1 && ts.isStringLiteral(n.arguments[0]) && TEXT_ATTRS.includes(n.arguments[0].text)) convert(n.arguments[1], `${method}(${n.arguments[0].text})`);
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left) && ASSIGN_PROPS.includes(n.left.name.text)) convert(n.right, `.${n.left.name.text}=`);
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  changedFiles.push(`${rel} (${edits.length}${hasOwnT ? ', as i18nT' : ''})`);
  if (!write) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  if (!/from '[./]*i18n\/t'/.test(out)) {
    let spec = path.relative(path.dirname(file), path.join(root, 'src', 'i18n', 't')).split(path.sep).join('/');
    if (!spec.startsWith('.')) spec = `./${spec}`;
    const importLine = `import { ${hasOwnT ? 't as i18nT' : 't'} } from '${spec}';\n`;
    const imports = [...out.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length + 1 : 0;
    out = out.slice(0, at) + importLine + out.slice(at);
  }
  fs.writeFileSync(file, out);
}
console.log(`${write ? 'Wrapped' : 'Would wrap'} ${wrapped} strings in ${changedFiles.length} files.`);
if (verbose) console.log(changedFiles.join('\n'));
console.log(`Not converted (dynamic text, check by hand): ${leftovers.length}`);
console.log(leftovers.join('\n'));
