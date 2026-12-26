// Turns the user guide (docs/user) into ONE self-contained HTML page that works
// with no network: topic list, search, languages, and screenshots. esbuild puts
// it inside main.js as the `marginalia-help` module, so every edition carries it,
// including a store install that downloads only main.js.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import { HELP_GROUPS, HELP_LANGUAGES, HELP_TOPICS } from './help-site/helpTopics.mjs';
import { helpUi, topicText } from './help-site/helpUi.mjs';

// The website's help model and CSS are copied into help-site so a store build
// needs no website checkout or network. Keep the copied model in sync there.
const LANGUAGES = [...HELP_LANGUAGES, { code: 'zh-TW', label: '繁體中文' }];
const GROUPS = HELP_GROUPS.map((group) => [group.id, HELP_TOPICS.filter((topic) => topic.group === group.id).map((topic) => topic.slug)]);

// The same rule the website uses for English anchors.
const headingId = (text) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function renderPage(markdown, slug, slugs) {
  const ids = [];
  const headings = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        if (depth === 1) return `<h1>${html}</h1>\n`;
        ids.push(headingId(html));
        if (depth === 2) headings.push({ id: ids.at(-1), text: html.replace(/<[^>]+>/g, '') });
        return `<h${depth} data-anchor="${ids.length - 1}">${html}</h${depth}>\n`;
      },
      table(token) {
        return `<div class="help-table">${this.constructor.prototype.table.call(this, token)}</div>`;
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
  const html = marked.parse(markdown).replace(/<p><strong>(?=[^<]{1,40}<\/strong>)/, '<p class="help-key"><strong>');
  return { html, ids, headings, title: /^# (.+)$/m.exec(markdown)?.[1].trim() ?? slug };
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
  for (const { code, label: name, dir } of LANGUAGES) {
    const ui = helpUi(code);
    const pages = {};
    for (const slug of slugs) {
      const file = path.join(docs, 'translations', code, `${slug}.md`);
      const page = code !== 'en' && existsSync(file) ? renderPage(readFileSync(file, 'utf8'), slug, known) : english[slug];
      // Translated headings keep the English anchor, so links work in every language.
      const ids = page.ids.length === english[slug].ids.length ? english[slug].ids : page.ids;
      const headings = page.headings.map((heading, i) => ({ ...heading, id: english[slug].headings[i]?.id ?? heading.id }));
      pages[slug] = { title: page.title, html: page.html.replace(/data-anchor="(\d+)"/g, (_, i) => `id="${ids[i]}"`), headings, english: page === english[slug] && code !== 'en' };
    }
    const maxResults = slugs.length + (pages.workflows.html.match(/<h3 /g)?.length ?? 0);
    langs[code] = { name, dir: dir ?? 'ltr', ui: { ...ui, found: Object.fromEntries(Array.from({ length: maxResults + 1 }, (_, n) => [n, ui.found(n)])) }, topics: HELP_TOPICS.map((topic) => ({ ...topic, ...topicText(ui, topic), text: pages[topic.slug].html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') })), pages };
  }
  const imageDir = path.join(root, 'src/help/images');
  const images = Object.fromEntries(readdirSync(imageDir).filter((f) => f.endsWith('.webp'))
    .map((f) => [f.slice(0, -5), `data:image/webp;base64,${readFileSync(path.join(imageDir, f)).toString('base64')}`]));
  return { groups: GROUPS, langs, images };
}

export function buildHelp(root) {
  const json = JSON.stringify(helpData(root)).replace(/</g, '\\u003c');
  const css = ['index.css', 'App.css', 'Marginalia.css', 'Help.css']
    .map((file) => readFileSync(path.join(root, 'scripts/help-site', file), 'utf8')).join('\n');
  const font = readFileSync(path.join(root, 'src/help/fonts/Geist-Variable.ttf')).toString('base64');
  const logo = readFileSync(path.join(root, 'src/help/images/marginalia-logo.svg')).toString('base64');
  return readFileSync(path.join(root, 'scripts/help-page.html'), 'utf8')
    .replace('/*__SITE_CSS__*/', () => css.replace("url('/fonts/Geist-Variable.ttf')", `url(data:font/ttf;base64,${font})`))
    .replace('__SITE_LOGO__', () => logo)
    .replace('"__HELP_DATA__"', () => json);
}
