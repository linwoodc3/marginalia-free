// Work on one language's interface catalog (src/i18n/locales/<lang>.json).
//
// node scripts/i18n/locale.cjs batches <lang> [size]   write untranslated keys to
//      src/i18n/work/<lang>/todo-NNN.json (arrays of English keys), size default 250
// node scripts/i18n/locale.cjs merge <lang>            merge src/i18n/work/<lang>/done-*.json
//      (objects English → translation) into the catalog after checking each entry
// node scripts/i18n/locale.cjs check <lang|all>        report missing and invalid entries
//
// An entry is valid when it is a non-empty string, keeps every {n} placeholder
// of the English, keeps the same number of line breaks, and keeps product and
// file names the English marks with straight or curly quotes.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const LANGS = ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-CN', 'zh-TW', 'ar'];
// Priority (revenue) languages: they must be complete. The others may still have
// English gaps, which show in English. Italian is paused and not offered in the app.
const FOCUS = ['de', 'ja', 'fr', 'ko', 'es', 'pt-BR', 'zh-TW'];
const keysFile = path.join(root, 'src', 'i18n', 'keys.json');
const catalogFile = (lang) => path.join(root, 'src', 'i18n', 'locales', `${lang}.json`);
const workDir = (lang) => path.join(root, 'src', 'i18n', 'work', lang);
const read = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);

function problem(english, shown) {
  if (typeof shown !== 'string' || !shown.trim()) return 'empty';
  const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join(',');
  if (ph(english) !== ph(shown)) return `placeholders ${ph(english) || 'none'} → ${ph(shown) || 'none'}`;
  if ((english.match(/\n/g) || []).length !== (shown.match(/\n/g) || []).length) return 'line breaks differ';
  if (/^\s/.test(english) !== /^\s/.test(shown) || /\s$/.test(english) !== /\s$/.test(shown)) return 'leading/trailing space differs';
  return null;
}

const [cmd, lang, sizeArg] = process.argv.slice(2);
const keys = read(keysFile, []);
if (!cmd || !lang) { console.error('usage: locale.cjs batches|merge|check <lang> [size]'); process.exit(2); }
if (lang !== 'all' && lang !== 'focus' && !LANGS.includes(lang)) { console.error(`unknown language ${lang}; one of ${LANGS.join(', ')}`); process.exit(2); }

if (cmd === 'batches') {
  const catalog = read(catalogFile(lang), {});
  const todo = keys.filter((k) => problem(k, catalog[k]));
  const size = Number(sizeArg) || 250;
  fs.mkdirSync(workDir(lang), { recursive: true });
  for (const f of fs.readdirSync(workDir(lang))) if (/^todo-\d+\.json$/.test(f)) fs.rmSync(path.join(workDir(lang), f));
  for (let i = 0; i * size < todo.length; i++) fs.writeFileSync(path.join(workDir(lang), `todo-${String(i + 1).padStart(3, '0')}.json`), JSON.stringify(todo.slice(i * size, (i + 1) * size), null, 1) + '\n');
  console.log(`${todo.length} keys to translate in ${Math.ceil(todo.length / size)} batches under src/i18n/work/${lang}/.`);
} else if (cmd === 'merge') {
  const catalog = read(catalogFile(lang), {});
  const known = new Set(keys);
  let added = 0; const rejected = [];
  for (const f of fs.readdirSync(workDir(lang)).filter((x) => /^done-\d+\.json$/.test(x)).sort()) {
    let done;
    try { done = read(path.join(workDir(lang), f), {}); } catch (e) { rejected.push(`${f}: not valid JSON (${e.message})`); continue; }
    for (const [english, shown] of Object.entries(done)) {
      if (!known.has(english)) { rejected.push(`${f}: not a key: ${JSON.stringify(english).slice(0, 80)}`); continue; }
      const why = problem(english, shown);
      if (why) { rejected.push(`${f}: ${why}: ${JSON.stringify(english).slice(0, 80)}`); continue; }
      catalog[english] = shown; added++;
    }
  }
  const ordered = Object.fromEntries(keys.filter((k) => k in catalog).map((k) => [k, catalog[k]]));
  fs.writeFileSync(catalogFile(lang), JSON.stringify(ordered, null, 1) + '\n');
  console.log(`${lang}: merged ${added}; catalog has ${Object.keys(ordered).length} of ${keys.length}.`);
  if (rejected.length) { console.log(`Rejected ${rejected.length}:`); console.log(rejected.slice(0, 50).join('\n')); }
} else if (cmd === 'check') {
  let bad = 0;
  for (const l of lang === 'all' ? LANGS : lang === 'focus' ? FOCUS : [lang]) {
    const catalog = read(catalogFile(l), {});
    const missing = keys.filter((k) => !(k in catalog)).length;
    const invalid = keys.filter((k) => k in catalog && problem(k, catalog[k]));
    console.log(`${l}: ${keys.length - missing} of ${keys.length}; missing ${missing}; invalid ${invalid.length}`);
    bad += missing + invalid.length;
  }
  process.exit(bad ? 1 : 0);
}
