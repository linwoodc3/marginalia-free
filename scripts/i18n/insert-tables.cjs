// Adds one language to every feature copy table, from a helper's output.
// Input src/i18n/work/<lang>/tables-done.json: [{ file, line, source }] where
// `source` is the TypeScript text of that table's entry in <lang>, the same
// shape as its English entry (tables-en.json, made by extract-tables.cjs).
// Inserts `<lang>: <source>,` right after the table's `ar` entry.
// node scripts/i18n/insert-tables.cjs <lang>
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const lang = process.argv[2];
const done = JSON.parse(fs.readFileSync(path.join(root, 'src', 'i18n', 'work', lang, 'tables-done.json'), 'utf8'));
const prop = /^[A-Za-z_$][\w$]*$/.test(lang) ? lang : `'${lang}'`;
const byFile = new Map();
for (const d of done) { if (!byFile.has(d.file)) byFile.set(d.file, []); byFile.get(d.file).push(d); }
let inserted = 0; const problems = [];
for (const [rel, entries] of byFile) {
  const file = path.join(root, rel);
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const name = (p) => p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : null);
  const edits = [];
  ts.forEachChild(sf, function walk(n) {
    if (ts.isObjectLiteralExpression(n)) {
      const props = n.properties.filter(ts.isPropertyAssignment);
      const ar = props.find((p) => name(p) === 'ar');
      if (ar && props.some((p) => name(p) === 'zh-CN')) {
        const line = sf.getLineAndCharacterOfPosition(ar.getStart()).line + 1;
        const entry = entries.find((e) => e.line === line);
        if (props.some((p) => name(p) === lang)) return;
        if (!entry) { problems.push(`${rel}:${line} no ${lang} entry supplied`); return; }
        const indent = text.slice(text.lastIndexOf('\n', ar.getStart()) + 1, ar.getStart());
        const after = text.slice(ar.getEnd()).match(/^\s*,/) ? ar.getEnd() + text.slice(ar.getEnd()).indexOf(',') + 1 : ar.getEnd();
        const comma = text.slice(ar.getEnd()).match(/^\s*,/) ? '' : ',';
        edits.push([after, `${comma}\n${indent}${prop}: ${entry.source.trim()},`]);
        return;
      }
    }
    ts.forEachChild(n, walk);
  });
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [at, s] of edits) { out = out.slice(0, at) + s + out.slice(at); inserted++; }
  // Drop a doubled comma if the ar entry was last with a trailing comma.
  out = out.replace(/,,\n/g, ',\n');
  fs.writeFileSync(file, out);
}
console.log(`Inserted ${inserted} ${lang} entries.`);
if (problems.length) console.log(problems.join('\n'));
