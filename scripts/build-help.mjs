// Turns the user guide (docs/user) into ONE self-contained HTML page that works
// with no network: topic list, search, languages, and screenshots. esbuild puts
// it inside main.js as the `marginalia-help` module, so every edition carries it,
// including a store install that downloads only main.js.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';

const GROUPS = [
  ['start', ['getting-started', 'ai-setup', 'chat-and-files', 'audience-faqs', 'reference', 'credit-and-citation']],
  ['plans', ['plans-and-data', 'license-and-billing', 'pro-features', 'connections', 'scheduled-jobs', 'team-features']],
  ['safe', ['install-update-remove', 'privacy-and-security', 'own-models-and-network', 'for-it-admins', 'troubleshooting']],
];

// code: [name, get started, plans, safety, search, all topics, no matches, language]
const UI = {
  en: ['English', 'Get started', 'Plans and paid tools', 'Keep it running and safe', 'Search the guide', 'All topics', 'No matches', 'Language'],
  de: ['Deutsch', 'Erste Schritte', 'Pläne und kostenpflichtige Werkzeuge', 'Betrieb und Sicherheit', 'Anleitung durchsuchen', 'Alle Themen', 'Keine Treffer', 'Sprache'],
  ja: ['日本語', 'はじめに', 'プランと有料ツール', '安全に使い続ける', 'ガイドを検索', 'すべてのトピック', '一致なし', '言語'],
  ko: ['한국어', '시작하기', '요금제와 유료 도구', '안전하게 계속 사용하기', '안내서 검색', '모든 주제', '일치 항목 없음', '언어'],
  fr: ['Français', 'Pour commencer', 'Formules et outils payants', 'Fonctionnement et sécurité', 'Rechercher dans le guide', 'Tous les sujets', 'Aucun résultat', 'Langue'],
  es: ['Español', 'Primeros pasos', 'Planes y herramientas de pago', 'Funcionamiento y seguridad', 'Buscar en la guía', 'Todos los temas', 'Sin resultados', 'Idioma'],
  'pt-BR': ['Português (Brasil)', 'Primeiros passos', 'Planos e ferramentas pagas', 'Manutenção e segurança', 'Pesquisar no guia', 'Todos os tópicos', 'Nenhum resultado', 'Idioma'],
  'zh-CN': ['简体中文', '开始使用', '套餐与付费工具', '持续安全使用', '搜索指南', '全部主题', '没有匹配项', '语言'],
  ar: ['العربية', 'البدء', 'الخطط والأدوات المدفوعة', 'التشغيل الآمن', 'ابحث في الدليل', 'كل الموضوعات', 'لا توجد نتائج', 'اللغة'],
};

// The same rule the website uses for English anchors.
const headingId = (text) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function renderPage(markdown, slug, slugs) {
  const ids = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        if (depth === 1) return `<h1>${html}</h1>\n`;
        ids.push(headingId(html));
        return `<h${depth} data-anchor="${ids.length - 1}">${html}</h${depth}>\n`;
      },
      image({ href, text }) {
        const name = /images\/([^/]+)\.png$/.exec(href)?.[1];
        return name ? `<img data-image="${name}" alt="${text.replace(/"/g, '&quot;')}">` : '';
      },
      link({ href, tokens }) {
        const html = this.parser.parseInline(tokens);
        if (/^(https?|mailto):/.test(href)) return `<a href="${href}" target="_blank" rel="noreferrer">${html}</a>`;
        const [file, anchor] = href.split('#');
        const target = file ? path.posix.basename(file, '.md') : slug;
        // A link to a file outside the guide would be dead offline: keep the words only.
        if (file && (!file.endsWith('.md') || !slugs.has(target))) return html;
        return `<a href="#/${target}${anchor ? `/${anchor}` : ''}">${html}</a>`;
      },
    },
  });
  return { html: marked.parse(markdown), ids, title: /^# (.+)$/m.exec(markdown)?.[1].trim() ?? slug };
}

export function helpData(root) {
  const docs = path.join(root, 'docs/user');
  const slugs = readdirSync(docs).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => f.slice(0, -3));
  const listed = GROUPS.flatMap(([, list]) => list);
  const unlisted = slugs.filter((s) => !listed.includes(s));
  const missing = listed.filter((s) => !slugs.includes(s));
  if (unlisted.length || missing.length) throw new Error(`offline help: update GROUPS in scripts/build-help.mjs (unlisted: ${unlisted}; missing: ${missing})`);
  const known = new Set(slugs);
  const english = Object.fromEntries(slugs.map((s) => [s, renderPage(readFileSync(path.join(docs, `${s}.md`), 'utf8'), s, known)]));
  const langs = {};
  for (const [code, [name, ...ui]] of Object.entries(UI)) {
    const pages = {};
    for (const slug of slugs) {
      const file = path.join(docs, 'translations', code, `${slug}.md`);
      const page = code !== 'en' && existsSync(file) ? renderPage(readFileSync(file, 'utf8'), slug, known) : english[slug];
      // Translated headings keep the English anchor, so links work in every language.
      const ids = page.ids.length === english[slug].ids.length ? english[slug].ids : page.ids;
      pages[slug] = { title: page.title, html: page.html.replace(/data-anchor="(\d+)"/g, (_, i) => `id="${ids[i]}"`), english: page === english[slug] && code !== 'en' };
    }
    langs[code] = { name, ui, pages };
  }
  const imageDir = path.join(root, 'src/help/images');
  const images = Object.fromEntries(readdirSync(imageDir).filter((f) => f.endsWith('.webp'))
    .map((f) => [f.slice(0, -5), `data:image/webp;base64,${readFileSync(path.join(imageDir, f)).toString('base64')}`]));
  return { groups: GROUPS, langs, images };
}

export function buildHelp(root) {
  const json = JSON.stringify(helpData(root)).replace(/</g, '\\u003c');
  return readFileSync(path.join(root, 'scripts/help-page.html'), 'utf8').replace('"__HELP_DATA__"', () => json);
}
