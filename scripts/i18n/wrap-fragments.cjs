// English phrases passed into a translated sentence (t("Notes{0}", p ? ` in ${p}` : ''))
// would show in English inside any other language. This wraps each such phrase in its
// own t(): ` in ${p}` → t(" in {0}", p). Dry run by default.
// node scripts/i18n/wrap-fragments.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { isHumanText, isNoTranslateFunction } = require('./sinks.cjs');
const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.ts$/.test(e.name) ? [path.join(d, e.name)] : []); }
const words = (s) => /(^|[^A-Za-z])[a-z]{2,}/.test(s); // an ordinary word, not only names like "Claude Code"
/** A literal or template phrase with English words → [key, exprs] or null. */
function phrase(n, sf) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return words(n.text) && isHumanText(n.text) ? [n.text, []] : null;
  if (!ts.isTemplateExpression(n)) return null;
  let key = n.head.text; const exprs = []; let literal = n.head.text;
  n.templateSpans.forEach((s, i) => { exprs.push(s.expression.getText(sf)); key += `{${i}}` + s.literal.text; literal += s.literal.text; });
  if (!words(literal) || !isHumanText(key) || exprs.some((e) => /[`]/.test(e))) return null;
  return [key, exprs];
}
let total = 0;
for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file);
  if (rel.startsWith('src/i18n/')) continue;
  let text = fs.readFileSync(file, 'utf8');
  const m = text.match(/import\s*\{([^}]*)\}\s*from\s*'[./]*i18n\/t'/);
  if (!m) continue;
  const fn = /\bt as i18nT\b/.test(m[1]) ? 'i18nT' : 't';
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const consider = (n) => {
    if (ts.isParenthesizedExpression(n)) return consider(n.expression);
    if (ts.isConditionalExpression(n)) { consider(n.whenTrue); consider(n.whenFalse); return; }
    const p = phrase(n, sf);
    if (p) edits.push([n.getStart(sf), n.getEnd(), `${fn}(${JSON.stringify(p[0])}${p[1].map((e) => ', ' + e).join('')})`]);
  };
  ts.forEachChild(sf, function walk(n) {
    if (isNoTranslateFunction(ts, n)) return;
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT', 'tn', 'i18nTn'].includes(n.expression.text)) {
      const first = ['tn', 'i18nTn'].includes(n.expression.text) ? 3 : 1;
      n.arguments.slice(first).forEach(consider);
    }
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  total += edits.length;
  console.log(`${edits.length} ${rel}`);
  if (process.argv.includes('--list')) for (const [a, b, r] of edits) console.log('   ', text.slice(a, b).slice(0, 70), '→', r.slice(0, 80));
  if (!write) continue;
  for (const [a, b, r] of edits.sort((x, y) => y[0] - x[0])) text = text.slice(0, a) + r + text.slice(b);
  fs.writeFileSync(file, text);
}
console.log(`${write ? 'Wrapped' : 'Would wrap'} ${total} phrases.`);
