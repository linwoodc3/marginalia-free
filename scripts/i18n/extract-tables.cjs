// Lists every language table in src (object literals with an `ar` and a
// 'zh-CN' property) and prints its English entry as JSON source text.
// Usage: node scripts/i18n/extract-tables.cjs [--lang en] > tables.json
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const lang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : 'en';
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? files(path.join(dir, d.name)) : d.name.endsWith('.ts') ? [path.join(dir, d.name)] : []); }
const out = [];
for (const file of files(path.join(root, 'src'))) {
  const text = fs.readFileSync(file, 'utf8');
  if (!/'zh-CN'\s*:/.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const consts = new Map();
  ts.forEachChild(sf, function walk(n) { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) consts.set(n.name.text, n.initializer); ts.forEachChild(n, walk); });
  const name = (p) => p.name && (ts.isIdentifier(p.name) ? p.name.text : ts.isStringLiteral(p.name) ? p.name.text : null);
  ts.forEachChild(sf, function walk(n) {
    if (ts.isObjectLiteralExpression(n)) {
      const props = n.properties.filter(ts.isPropertyAssignment);
      const keys = props.map(name);
      if (keys.includes('ar') && keys.includes('zh-CN')) {
        let v = props.find((p) => name(p) === lang).initializer;
        while (v && (ts.isAsExpression(v) || ts.isIdentifier(v))) v = ts.isIdentifier(v) ? consts.get(v.text) : v.expression;
        const ar = props.find((p) => name(p) === 'ar');
        const done = ['ko'].filter((k) => keys.includes(k));
        out.push({ file: path.relative(root, file), line: sf.getLineAndCharacterOfPosition(ar.getStart()).line + 1, done, source: v ? v.getText(sf) : null });
        return;
      }
    }
    ts.forEachChild(n, walk);
  });
}
process.stdout.write(JSON.stringify(out, null, 1));
