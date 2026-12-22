// Takes t() off text that is not for people to read (sinks.cjs isHumanText):
// SQL, styles, scripts, headers, and multi-line text not shown directly.
// node scripts/i18n/unwrap-code.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { isHumanText, SINK_METHODS, ASSIGN_PROPS, TEXT_ATTRS } = require('./sinks.cjs');
const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []); }
let total = 0; const samples = [];
for (const file of files(path.join(root, 'src'))) {
  const text = fs.readFileSync(file, 'utf8');
  if (!/i18n\/t'/.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const atSink = (n) => {
    const p = n.parent;
    if (ts.isNewExpression(p) && p.expression.getText(sf) === 'Notice') return true;
    if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && SINK_METHODS.includes(p.expression.name.text)) return true;
    if (ts.isPropertyAssignment(p) && ['text', 'title', 'placeholder', 'desc'].includes(p.name.getText(sf))) return true;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(p.left) && ASSIGN_PROPS.includes(p.left.name.text)) return true;
    if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && ['setAttr', 'setAttribute'].includes(p.expression.name.text) && ts.isStringLiteral(p.arguments[0]) && TEXT_ATTRS.includes(p.arguments[0].text)) return true;
    if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === 'addOption') return true;
    return false;
  };
  ts.forEachChild(sf, function walk(n) {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT'].includes(n.expression.text) && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) {
      const key = n.arguments[0];
      if (!isHumanText(key.text, { atSink: atSink(n) })) {
        if (n.arguments.length === 1) edits.push([n.getStart(sf), n.getEnd(), key.getText(sf)]);
        else {
          const values = n.arguments.slice(1).map((a) => a.getText(sf));
          const body = key.text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\{(\d+)\}/g, (_, i) => '${' + values[Number(i)] + '}');
          edits.push([n.getStart(sf), n.getEnd(), '`' + body + '`']);
        }
        if (samples.length < 25) samples.push(`${path.relative(root, file)}: ${JSON.stringify(key.text).slice(0, 90)}`);
      }
    }
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  total += edits.length;
  if (!write) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  fs.writeFileSync(file, out);
}
console.log(`${write ? 'Unwrapped' : 'Would unwrap'} ${total}.`);
console.log(samples.join('\n'));
