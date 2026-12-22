// Takes t() back off text inside functions that write what the model is told
// (sinks.cjs isPromptFunction). t('x') → 'x'; t("a {0} b", v) → `a ${v} b`.
// node scripts/i18n/unwrap-prompts.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { isPromptFunction } = require('./sinks.cjs');
const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []); }
const fnName = (n) => ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name ? n.name.getText() : (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.parent && (ts.isVariableDeclaration(n.parent) || ts.isPropertyAssignment(n.parent)) ? n.parent.name.getText() : null);
let total = 0;
for (const file of files(path.join(root, 'src'))) {
  const text = fs.readFileSync(file, 'utf8');
  if (!/i18n\/t'/.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  ts.forEachChild(sf, function walk(n, inPrompt = false) {
    const name = ts.isFunctionLike(n) ? fnName(n) : null;
    const here = inPrompt || isPromptFunction(name);
    if (here && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT'].includes(n.expression.text) && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) {
      const key = n.arguments[0];
      if (n.arguments.length === 1) edits.push([n.getStart(sf), n.getEnd(), key.getText(sf)]);
      else {
        const values = n.arguments.slice(1).map((a) => a.getText(sf));
        const body = key.text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\{(\d+)\}/g, (_, i) => '${' + values[Number(i)] + '}');
        edits.push([n.getStart(sf), n.getEnd(), '`' + body + '`']);
      }
      return;
    }
    ts.forEachChild(n, (c) => walk(c, here));
  });
  if (!edits.length) continue;
  total += edits.length;
  console.log(`${edits.length} ${path.relative(root, file)}`);
  if (!write) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  fs.writeFileSync(file, out);
}
console.log(`${write ? 'Unwrapped' : 'Would unwrap'} ${total}.`);
