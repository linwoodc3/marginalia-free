// Turns t("{0} file{1}", n, n === 1 ? '' : 's') into tn(n, "{0} file", "{0} files", n, '')
// so translators get whole singular and plural sentences. Dry run by default.
// node scripts/i18n/plurals.cjs [--write]
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const write = process.argv.includes('--write');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.ts$/.test(e.name) ? [path.join(d, e.name)] : []); }
const str = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;
/** `x === 1 ? '' : 's'` or `x !== 1 ? 's' : ''` → count expression text. */
function pluralCount(n, sf) {
  if (!ts.isConditionalExpression(n)) return null;
  const c = n.condition; const a = str(n.whenTrue); const b = str(n.whenFalse);
  if (!ts.isBinaryExpression(c) || c.right.getText(sf) !== '1') return null;
  const op = c.operatorToken.kind;
  if ((op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken) && a === '' && b === 's') return c.left.getText(sf);
  if ((op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) && a === 's' && b === '') return c.left.getText(sf);
  return null;
}
const lit = (s) => JSON.stringify(s);
let total = 0; const left = [];
for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file);
  if (rel.startsWith('src/i18n/')) continue;
  let text = fs.readFileSync(file, 'utf8');
  if (!/i18n\/t'/.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = []; let alias = null;
  ts.forEachChild(sf, function walk(n) {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT'].includes(n.expression.text) && str(n.arguments[0]) !== null && n.arguments.length > 1) {
      let key = str(n.arguments[0]); const values = n.arguments.slice(1);
      const plural = values.map((v, i) => [i, pluralCount(v, sf)]).filter(([, c]) => c);
      if (plural.length === 1) {
        const [i, count] = plural[0];
        if (new RegExp(`[A-Za-z]\\{${i}\\}`).test(key)) {
          const one = key.split(`{${i}}`).join('');
          const other = key.split(`{${i}}`).join('s');
          const args = values.map((v, j) => (j === i ? "''" : v.getText(sf)));
          const fn = n.expression.text === 't' ? 'tn' : 'i18nTn';
          alias = alias || fn;
          edits.push([n.getStart(sf), n.getEnd(), `${fn}(${count}, ${lit(one)}, ${lit(other)}, ${args.join(', ')})`]);
          total++; return;
        }
      } else if (plural.length > 1) left.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} ${key.slice(0, 80)}`);
    }
    ts.forEachChild(n, walk);
  });
  if (!edits.length) continue;
  console.log(`${edits.length} ${rel}`);
  if (!write) continue;
  for (const [a, b, r] of edits.sort((x, y) => y[0] - x[0])) text = text.slice(0, a) + r + text.slice(b);
  // Add tn to the existing i18n import.
  const needT = /\btn\(/.test(text) && !/import\s*\{[^}]*\btn\b[^}]*\}\s*from\s*'[./]*i18n\/t'/.test(text);
  const needAlias = /\bi18nTn\(/.test(text) && !/\btn as i18nTn\b/.test(text);
  text = text.replace(/import\s*\{([^}]*)\}\s*from\s*('[./]*i18n\/t');/, (whole, names, from) => {
    const add = [needT ? 'tn' : null, needAlias ? 'tn as i18nTn' : null].filter(Boolean);
    return add.length ? `import {${names.replace(/\s*$/, '')}, ${add.join(', ')} } from ${from};` : whole;
  });
  fs.writeFileSync(file, text);
}
console.log(`${write ? 'Converted' : 'Would convert'} ${total} plurals.`);
if (left.length) console.log('Two counts in one sentence, fix by hand:\n' + left.join('\n'));
