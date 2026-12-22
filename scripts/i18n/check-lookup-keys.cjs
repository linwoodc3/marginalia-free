// A data-marginalia-* attribute holds a plain English KEY that a view rereads later
// to retranslate itself in place when the language changes, without reopening
// (view.ts's refreshInterface()). It must be a bare string literal, never the
// result of t()/i18nT()/tn()/i18nTn(): a translated value can't be looked back up
// as a key, and on the next language change the code silently shows "undefined"
// or a wrong label. This caught a real regression on 2026-12-11: a wrapping
// codemod had translated these attributes' values everywhere in view.ts.
//
// node scripts/i18n/check-lookup-keys.cjs
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []); }
const isTCall = (n) => n && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT', 'tn', 'i18nTn'].includes(n.expression.text);
let bad = [];
for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, 'utf8');
  if (!/data-marginalia-/.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const flag = (n) => bad.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
  ts.forEachChild(sf, function walk(n) {
    if (ts.isPropertyAssignment(n) && (ts.isStringLiteral(n.name) || ts.isIdentifier(n.name)) && /^data-marginalia-/.test(n.name.text) && isTCall(n.initializer)) flag(n.initializer);
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'setAttr' && ts.isStringLiteral(n.arguments[0]) && /^data-marginalia-/.test(n.arguments[0].text) && isTCall(n.arguments[1])) flag(n.arguments[1]);
    ts.forEachChild(n, walk);
  });
}
if (bad.length) { console.error(`${bad.length} data-marginalia-* attribute(s) hold a translated value instead of a plain key:\n` + bad.join('\n')); process.exit(1); }
console.log('Every data-marginalia-* attribute holds a plain lookup key.');
