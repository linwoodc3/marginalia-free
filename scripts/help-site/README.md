# Offline copy of the website help design

These files are copied from the sibling `website` project so the plugin can show the same help layout without a network connection or a website checkout at build time:

- `App.css`, `index.css`, `Marginalia.css`, and `Help.css` from `website/src/` and `website/src/pages/`.
- `helpUi.mjs` and `helpTopics.mjs` from `website/src/content/`.
- The site font and logo are in `src/help/fonts/` and `src/help/images/`.

The website and plugin topic lists both include Ways to work. `build-help.mjs` also includes Traditional Chinese, which the plugin offers. After changing the website help design or topic model, copy the corresponding files here and run `node --test test/offlineHelp.test.mjs`.

The guide text remains in `docs/user/`. The website's `scripts/sync-help.mjs` copies that text for publication; the plugin embeds the same source files in its offline page.
