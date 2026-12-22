import esbuild from 'esbuild';

/**
 * Browser tests lift single methods out of view.ts, settings.ts or onboarding.ts and run
 * them with hand-supplied dependencies. Since the 2026-12-01 localization pass those
 * methods also call the label helpers below; these are the real modules, bundled for the
 * page, with Obsidian's getLanguage fixed to English. Load `I18N_SCRIPT` into the page,
 * then pass `I18N_NAMES` / `window.I18n[name]` as extra `new Function` parameters.
 */
export const I18N_NAMES = ['interfaceLanguage', 'normalizeLanguageSettings', 'DEFAULT_LANGUAGE_SETTINGS', 'getLanguage', 'coreText', 'settingsSelectorCopy', 'chatChromeCopy', 'journeyCopy', 'onboardingReady', 'createChoiceHint'];

const built = await esbuild.build({
  stdin: {
    contents: [
      "export { interfaceLanguage, normalizeLanguageSettings, DEFAULT_LANGUAGE_SETTINGS } from './src/services/language';",
      "export { coreText } from './src/services/uiCore';",
      "export { settingsSelectorCopy } from './src/services/settingsSelectorCopy';",
      "export { chatChromeCopy } from './src/services/chatChromeCopy';",
      "export { journeyCopy, onboardingReady } from './src/services/journeyCopy';",
      "export { createChoiceHint } from './src/services/createPreviewCopy';",
      "export const getLanguage = () => 'en';",
    ].join('\n'),
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, platform: 'browser', format: 'iife', globalName: 'I18n', external: ['obsidian'], write: false, logLevel: 'silent',
});

export const I18N_SCRIPT = built.outputFiles[0].text;
