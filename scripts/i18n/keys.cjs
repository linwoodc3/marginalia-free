// Builds src/i18n/keys.json: every English text the interface can show through
// t(). Two sources:
//  1. the first argument of every t()/i18nT() call;
//  2. labels and sentences written at the top level of interface files (lists
//     of choices, names, descriptions). They are evaluated before the language
//     is known, so they stay English in code and are translated where shown
//     (setText(t(label)) and friends), which needs them in the catalog.
//
// node scripts/i18n/keys.cjs           write keys.json
// node scripts/i18n/keys.cjs --check   fail when keys.json is out of date
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const { isHumanText, skipFile, agentOnlyFile, isPromptFunction } = require('./sinks.cjs');
const root = path.resolve(__dirname, '..', '..');
const out = path.join(root, 'src', 'i18n', 'keys.json');
function files(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []); }
const label = (s) => isHumanText(s) && /^[A-Z“"(]/.test(s.trim()) && (/\s/.test(s.trim()) || /^[A-Z][a-z]{2,}$/.test(s.trim()));
const fnName = (n) => ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name ? n.name.getText() : (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.parent && (ts.isVariableDeclaration(n.parent) || ts.isPropertyAssignment(n.parent)) ? n.parent.name.getText() : null);

const keys = new Map(); // text → first place seen
for (const file of files(path.join(root, 'src'))) {
  const rel = path.relative(root, file).split(path.sep).join('/'); // the checks below use / on every system
  if (/^src\/i18n\//.test(rel)) continue;
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const userSide = !skipFile(rel) && !agentOnlyFile(rel) && !/'zh-CN'\s*:/.test(text);
  // `t` counts only where it is the i18n t; some files have their own t() that looks up
  // a copy table by code name (t('startBlank')), which is not interface text.
  const i18nNames = new Set(['i18nT']);
  if (/import\s*\{[^}]*\bt\b(?!\s+as\b)[^}]*\}\s*from\s*'[./]*i18n\/t'/.test(text)) i18nNames.add('t');
  const where = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  ts.forEachChild(sf, function walk(n, depth = 0, prompt = false) {
    const inPrompt = prompt || (ts.isFunctionLike(n) && isPromptFunction(fnName(n)));
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['tn', 'i18nTn'].includes(n.expression.text) && (n.expression.text === 'i18nTn' || i18nNames.has('t'))) {
      // tn(count, singular, plural, ...): both sentences are keys.
      for (const a of n.arguments.slice(1, 3)) if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) && isHumanText(a.text, { atSink: true }) && !keys.has(a.text)) keys.set(a.text, where(n));
    } else if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'i18nT'].includes(n.expression.text) && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) {
      if (i18nNames.has(n.expression.text) && isHumanText(n.arguments[0].text, { atSink: true }) && !keys.has(n.arguments[0].text)) keys.set(n.arguments[0].text, where(n));
    } else if (userSide && depth === 0 && !inPrompt && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && label(n.text) && !/[<>]/.test(n.text)) {
      const p = n.parent;
      const notText = ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || (ts.isPropertyAssignment(p) && p.name === n) || ts.isCaseClause(p);
      if (!notText && !keys.has(n.text)) keys.set(n.text, where(n));
    }
    ts.forEachChild(n, (c) => walk(c, depth + (ts.isFunctionLike(n) ? 1 : 0), inPrompt));
  });
}
const sorted = Object.fromEntries([...keys.entries()].sort(([a], [b]) => a.localeCompare(b, 'en')));
const json = JSON.stringify(Object.keys(sorted), null, 1) + '\n';
// Compared as data, not text: scripts/transfer-safe.mjs writes some characters in keys.json as
// \u escapes so the file survives the move, and those are the same keys.
const sameKeys = () => {
  try { return JSON.stringify(JSON.parse(fs.readFileSync(out, 'utf8'))) === JSON.stringify(Object.keys(sorted)); } catch { return false; }
};
if (process.argv.includes('--check')) {
  if (!sameKeys()) { console.error('src/i18n/keys.json is out of date: run node scripts/i18n/keys.cjs'); process.exit(1); }
  console.log(`keys.json is current (${keys.size} keys).`);
} else {
  // Unchanged keys keep the file as it is, transfer-safe escapes included.
  if (!sameKeys()) fs.writeFileSync(out, json);
  if (process.argv.includes('--where')) fs.writeFileSync(path.join(root, 'src', 'i18n', 'keys-where.json'), JSON.stringify(sorted, null, 1) + '\n');
  const words = Object.keys(sorted).join(' ').split(/\s+/).length;
  console.log(`Wrote ${keys.size} keys (${words} words) to src/i18n/keys.json.`);
}
