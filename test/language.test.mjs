import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { PAID_SKIP } from './helpers/edition.mjs';

const out = path.resolve('.language.test.cjs');
buildSync({ entryPoints: ['src/services/language.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const require = createRequire(import.meta.url);
const L = require(out);
test.after(() => rmSync(out, { force: true }));

test('saved language settings reject unknown values', () => {
  assert.deepEqual(L.normalizeLanguageSettings({ interface: '<script>', reply: 'ar', document: 'javascript:alert(1)' }),
    { version: 2, interface: 'auto', reply: 'ar', document: 'master' });
  assert.equal(L.knownLanguage('pt-BR'), 'pt-BR');
  assert.equal(L.knownLanguage('pt-PT'), null);
  assert.equal(L.knownLanguage('zh-TW'), 'zh-TW');
  assert.equal(L.knownLanguage('zh-Hant-TW'), 'zh-TW');
  assert.equal(L.knownLanguage('zh-Hans-CN'), 'zh-CN');
  assert.equal(L.interfaceLanguage({ interface: 'auto', reply: 'match', document: 'source' }, 'es'), 'es');
});

test('guidance keeps language separate from source integrity and permissions', () => {
  const text = L.languageGuidance({ interface: 'es', reply: 'fr', document: 'ja' });
  assert.match(text, /Reply in Français/);
  assert.match(text, /movie captions, use 日本語/);
  assert.match(text, /Keep quotations and source passages in their original language/);
  assert.match(text, /do not authorize extra tool actions/);
});

test('one master language drives replies and deliverables unless overridden', () => {
  const saved = L.normalizeLanguageSettings({ interface: 'es', reply: 'master', document: 'master' });
  assert.match(L.languageGuidance(saved, 'en'), /Reply in Español/);
  assert.match(L.languageGuidance(saved, 'en'), /movie captions, use Español/);
  assert.deepEqual(L.migrateLanguageSettings({ interface: 'fr', reply: 'match', document: 'source' }),
    { version: 2, interface: 'fr', reply: 'master', document: 'master' });
  assert.deepEqual(L.migrateLanguageSettings({ version: 2, interface: 'fr', reply: 'match', document: 'source' }),
    { version: 2, interface: 'fr', reply: 'match', document: 'source' });
  assert.equal(L.normalizeLanguageSettings({ interface: 'ar' }).document, 'master');
  assert.match(L.languageGuidance(L.normalizeLanguageSettings({ interface: 'auto' }), 'ja'), /Reply in 日本語/);
});

test('master language and workspace panel labels exist in every supported locale', () => {
  const catalogs = ['composerStripCopy', 'workspacePanelCopy', 'pluginsPanelCopy'];
  for (const catalog of catalogs) {
    const catalogOut = path.resolve(`.${catalog}.test.cjs`);
    try {
      buildSync({ entryPoints: [`src/services/${catalog}.ts`], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
      const copy = require(catalogOut)[catalog];
      const key = { composerStripCopy: 'Artifacts', workspacePanelCopy: 'New project', pluginsPanelCopy: 'Plugins & skills' }[catalog];
      for (const language of Object.keys(L.LANGUAGES)) {
        assert.ok(copy(language, key).trim(), `${catalog}: ${language}`);
        if (language !== 'en') assert.notEqual(copy(language, key), key, `${catalog}: ${language}`);
        assert.equal(L.languageMasterUi(language).length, L.languageMasterUi('en').length);
      }
    } finally { rmSync(catalogOut, { force: true }); }
  }
});

test('access explanations and saved approval controls exist in every locale', () => {
  const catalogOut = path.resolve('.accessSettingsCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/accessSettingsCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.accessSettingsCoverage()[language], copy.ACCESS_SETTINGS_KEYS.length, language);
      if (language !== 'en') assert.notEqual(copy.accessSettingsCopy(language, 'why'), copy.accessSettingsCopy('en', 'why'));
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('hidden-location and original-file controls exist in every locale', () => {
  const catalogOut = path.resolve('.accessLocationCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/accessLocationCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.accessLocationCoverage()[language], copy.ACCESS_LOCATION_KEY_COUNT, language);
      assert.ok(copy.accessLocationCopy(language, 'Keep originals').trim());
      if (language !== 'en') assert.notEqual(copy.accessLocationCopy(language, 'Keep originals'), 'Keep originals');
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('Word template controls preserve names and paths in every locale', () => {
  const catalogOut = path.resolve('.wordTemplateCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/wordTemplateCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.wordTemplateCoverage()[language], copy.WORD_TEMPLATE_KEY_COUNT, language);
      const current = copy.wordTemplateCopy(language, 'current', { name: 'brief.dotx', folder: 'Marginalia/Templates' });
      assert.match(current, /brief\.dotx/);
      assert.match(current, /Marginalia\/Templates/);
      assert.doesNotMatch(current, /\{name\}|\{folder\}/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('plugin and connection controls preserve supplied names in every locale', () => {
  const catalogOut = path.resolve('.pluginsDetailCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/pluginsDetailCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.pluginsDetailCoverage()[language], copy.PLUGINS_DETAIL_KEY_COUNT, language);
      const action = copy.pluginsDetailCopy(language, 'openPlugin', { name: 'MyPlugin' });
      assert.match(action, /MyPlugin/);
      assert.doesNotMatch(action, /\{name\}/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('connector inspection warnings and recovery have copy in every locale', { skip: PAID_SKIP }, () => {
  const catalogOut = path.resolve('.connectorInspectorSafetyCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/connectorInspectorSafetyCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.connectorInspectorSafetyCoverage()[language], copy.CONNECTOR_INSPECTOR_SAFETY_KEY_COUNT, language);
      const warning = copy.connectorInspectorSafetyCopy(language, 'unknownConfirm', { name: 'MyConnector' });
      assert.match(warning, /MyConnector/);
      assert.doesNotMatch(warning, /\{name\}/);
      assert.ok(copy.connectorInspectorSafetyCopy(language, 'canDelete').trim());
      assert.ok(copy.connectorInspectorSafetyCopy(language, 'retry').trim());
      if (language !== 'en') assert.notEqual(warning, copy.connectorInspectorSafetyCopy('en', 'unknownConfirm', { name: 'MyConnector' }));
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('template creation explains copying and missing templates in every locale', () => {
  const catalogOut = path.resolve('.templateStartCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/templateStartCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const copy = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      assert.equal(copy.templateStartCoverage()[language], copy.TEMPLATE_START_KEY_COUNT, language);
      assert.ok(copy.templateStartCopy(language, 'label').trim());
      assert.ok(copy.templateStartCopy(language, 'picker').trim());
      const empty = copy.templateStartCopy(language, 'none', { formats: '.docx / .dotx', folder: 'Marginalia/Templates' });
      assert.match(empty, /\.docx \/ \.dotx/);
      assert.match(empty, /Marginalia\/Templates/);
      assert.doesNotMatch(empty, /\{formats\}|\{folder\}/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('Arabic copy isolates dynamic paths and model names', () => {
  assert.equal(L.languageValue('ar', 'brief.docx'), '\u2068brief.docx\u2069');
  assert.equal(L.languageValue('es', 'brief.docx'), 'brief.docx');
  assert.equal(L.languageValue('ar', ''), '');
});

test('all supported languages have interface labels', () => {
  const catalogOut = path.resolve('.uiCore.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/uiCore.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const core = require(catalogOut);
    for (const [language, count] of Object.entries(core.coreCatalogLengths())) {
      assert.equal(count, core.CORE_EN.length, `${language} has a missing label`);
      if (language !== 'en') assert.notEqual(core.coreText(language, 'New chat'), 'New chat');
      assert.equal(L.languageUi(language).length, L.languageUi('en').length, `${language} has a missing language setting`);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('every settings section has a description in each supported language', () => {
  const catalogOut = path.resolve('.settingsSectionCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/settingsSectionCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const sections = require(catalogOut);
    for (const [language, count] of Object.entries(sections.settingsSectionLengths())) {
      assert.equal(count, sections.SECTION_IDS.length, `${language} has a missing section description`);
      for (const id of sections.SECTION_IDS) assert.ok(sections.settingsSectionCopy(language, id).trim());
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('first-run instructions cover every locale and keep runtime names intact', () => {
  const catalogOut = path.resolve('.journeyCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/journeyCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const journey = require(catalogOut);
    for (const [language, count] of Object.entries(journey.journeyLengths())) {
      assert.equal(count, journey.JOURNEY_KEYS.length, `${language} has a missing first-run message`);
      assert.match(journey.journeyCopy(language, 'checkFailed', 'OpenCode'), /OpenCode/);
      assert.doesNotMatch(journey.journeyCopy(language, 'checkFailed', 'OpenCode'), /\{runtime\}/);
    }
    assert.equal(journey.onboardingReady(true, true, false), true);
    assert.equal(journey.onboardingReady(true, false, false), false);
    assert.equal(journey.onboardingReady(false, true, true), false);
  } finally { rmSync(catalogOut, { force: true }); }
});

test('permission levels have a label and effect in every supported language', () => {
  const catalogOut = path.resolve('.permissionUi.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/permissionUi.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const permissions = require(catalogOut);
    for (const language of Object.keys(L.LANGUAGES)) {
      for (const profile of ['readOnly', 'askFirst', 'vault', 'fullComputer']) {
        const copy = permissions.permissionUi(language, profile);
        assert.ok(copy.label.trim());
        assert.ok(copy.help.trim());
      }
      assert.ok(permissions.permissionNewChatNote(language).trim());
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('approval decisions and guarded warnings have complete locale copy', () => {
  const catalogOut = path.resolve('.approvalCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/approvalCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const approval = require(catalogOut);
    for (const [language, count] of Object.entries(approval.approvalLengths())) {
      assert.equal(count, approval.APPROVAL_KEY_COUNT, `${language} has a missing approval message`);
      for (const key of ['allowOnce', 'allowChat', 'allowVault', 'deny', 'commandRisk', 'serviceRisk', 'databaseRisk', 'fileRisk']) {
        assert.ok(approval.approvalCopy(language, key).trim(), `${language}: ${key}`);
      }
      assert.match(approval.approvalCopy(language, 'onceOnly', 'risk'), /risk/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('shared document and movie design choices have complete locale copy', () => {
  const catalogOut = path.resolve('.designUiCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/designUiCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const design = require(catalogOut);
    for (const [language, sizes] of Object.entries(design.designCatalogLengths())) {
      assert.deepEqual(sizes, [...design.DESIGN_CATALOG_SIZES], language);
      for (const profile of ['economist-inspired', 'reuters-inspired', 'nyt-inspired', 'custom', 'choose-for-me', 'clean']) {
        const copy = design.designProfileCopy(language, profile);
        assert.ok(copy.label.trim());
        assert.ok(copy.help.trim());
      }
      assert.match(design.designUiCopy(language, 'customColor', 'Accent'), /Accent/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('provider connection form has complete locale copy', () => {
  const catalogOut = path.resolve('.providerSetupCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/providerSetupCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const provider = require(catalogOut);
    for (const [language, count] of Object.entries(provider.providerSetupLengths())) {
      assert.equal(count, provider.PROVIDER_SETUP_KEY_COUNT, language);
      for (const key of ['intro', 'name', 'address', 'apiKey', 'connect', 'failed']) assert.ok(provider.providerSetupCopy(language, key).trim());
      assert.match(provider.providerSetupCopy(language, 'keyHelp', 'OpenAI'), /OpenAI/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('approval action and outside-file choice have complete locale copy', () => {
  const catalogOut = path.resolve('.approvalFlowCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/approvalFlowCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const approval = require(catalogOut);
    for (const [language, count] of Object.entries(approval.approvalFlowLengths())) {
      assert.equal(count, approval.APPROVAL_FLOW_KEY_COUNT, language);
      for (const key of ['whereChange', 'existingOutside', 'newOutside', 'vaultCopy', 'outsideOriginal', 'expired']) assert.ok(approval.approvalFlowCopy(language, key).trim());
      assert.match(approval.approvalActionCopy(language, 'marginalia_special_tool'), /special tool/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('offline permission explanations have complete locale copy', () => {
  const catalogOut = path.resolve('.approvalExplanationCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/approvalExplanationCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const explanation = require(catalogOut);
    for (const [language, count] of Object.entries(explanation.approvalExplanationLengths())) {
      assert.equal(count, explanation.APPROVAL_EXPLANATION_KEY_COUNT, language);
      for (const key of ['outsideRisk', 'commandRisk', 'once', 'chat', 'vault', 'deny', 'deadline', 'offline']) assert.ok(explanation.approvalExplanationCopy(language, key).trim());
      assert.match(explanation.approvalExplanationCopy(language, 'request', 'OpenCode'), /OpenCode/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('known security warnings remain specific in every locale', () => {
  const catalogOut = path.resolve('.approvalRiskCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/approvalRiskCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const risk = require(catalogOut);
    for (const [language, count] of Object.entries(risk.approvalRiskLengths())) {
      assert.equal(count, risk.APPROVAL_RISK_KEY_COUNT, language);
      const warning = risk.localizeApprovalRisk(language, '“python3” can run other programs or send data over the internet, so Marginalia asks each time.');
      assert.match(warning, /python3/);
      assert.ok(risk.localizeApprovalRisk(language, "This touches Obsidian's settings folder, where files can run as code and Marginalia keeps its access rules and provider keys. Allow it only if you asked for exactly this."));
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('Word export success and recovery messages have complete locale copy', () => {
  const catalogOut = path.resolve('.documentResultCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/documentResultCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const result = require(catalogOut);
    for (const [language, count] of Object.entries(result.documentResultLengths())) {
      assert.equal(count, result.DOCUMENT_RESULT_KEY_COUNT, language);
      for (const key of ['nothingToExport', 'toolsNotReady', 'creating', 'createFailed', 'savedOpened']) assert.ok(result.documentResultCopy(language, key).trim());
      assert.match(result.documentResultCopy(language, 'savedOpened', 'brief.docx'), /brief\.docx/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('every offered file format has translated label and limitation', () => {
  const catalogOut = path.resolve('.workFormatUiCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/workFormatUiCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const formats = require(catalogOut);
    for (const [language, count] of Object.entries(formats.workFormatUiLengths())) {
      assert.equal(count, formats.WORK_FORMAT_UI_COUNT, language);
      for (const format of ['docx', 'xlsx', 'csv', 'pptx', 'eml', 'pdf', 'md', 'txt', 'html', 'svg']) {
        const copy = formats.workFormatUiCopy(language, format);
        assert.ok(copy.label.trim());
        assert.ok(copy.help.trim());
      }
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('document preview actions and recovery have complete locale copy', () => {
  const catalogOut = path.resolve('.previewActionCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/previewActionCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const preview = require(catalogOut);
    for (const [language, count] of Object.entries(preview.previewActionLengths())) {
      assert.equal(count, preview.PREVIEW_ACTION_KEY_COUNT, language);
      for (const key of ['copy', 'openEmail', 'openWord', 'bringBack', 'desktopOnly']) assert.ok(preview.previewActionCopy(language, key).trim());
      assert.match(preview.previewActionCopy(language, 'copyFailed', 'disk full'), /disk full/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('runtime detection and dependency recovery have complete locale copy', () => {
  const catalogOut = path.resolve('.runtimeStatusCopy.test.cjs');
  try {
    buildSync({ entryPoints: ['src/services/runtimeStatusCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: catalogOut, logLevel: 'silent' });
    const runtime = require(catalogOut);
    for (const [language, count] of Object.entries(runtime.runtimeStatusLengths())) {
      assert.equal(count, runtime.RUNTIME_STATUS_KEY_COUNT, language);
      for (const key of ['checking', 'searched', 'connection', 'nodeMissing', 'pythonMissing', 'windowsHelperMissing']) assert.ok(runtime.runtimeStatusCopy(language, key).trim());
      assert.match(runtime.runtimeStatusCopy(language, 'installed', '/path/opencode'), /\/path\/opencode/);
    }
  } finally { rmSync(catalogOut, { force: true }); }
});

test('history and header menus have copy in every supported language', () => {
  const entries = [
    ['historyMenuCopy', 'historyMenuCopy', ['Results', 'No conversations match your search, including archived ones.', 'Your conversations will show up here.', 'Archived', 'Projects', 'No chats yet.', 'Chat options', 'Restore this conversation to the list', 'Restore', 'Archive this conversation — hides it here, never deletes it', 'This project was renamed or removed', 'Show every chat in {name}', 'Conversations require the desktop app (local filesystem vault).', 'Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']],
    ['headerMenuCopy', 'headerMenuCopy', ['Save conversation as Word (.docx)', 'Save conversation as text (.txt)', 'Save conversation as Excel (.xlsx)', 'Save conversation as CSV (.csv)', 'Share as Marginalia bundle (.zip)', 'Import a shared conversation…', 'Show agent forum', 'Open forum in DB Browser for SQLite', 'Manage forum topics…', 'Introduction', 'Marginalia settings', 'Save error report', 'More: agent forum, full window, introduction, settings', 'Create a document, presentation, spreadsheet, chart, movie or dashboard']],
  ];
  for (const [file, fn, keys] of entries) {
    const output = path.resolve(`.${file}.test.cjs`);
    try {
      buildSync({ entryPoints: [`src/services/${file}.ts`], bundle: true, platform: 'node', format: 'cjs', outfile: output, logLevel: 'silent' });
      const catalog = require(output);
      for (const language of Object.keys(L.LANGUAGES)) for (const key of keys) {
        const value = catalog[fn](language, key, 'Example');
        assert.ok(value && value.trim(), `${language}: ${key}`);
        assert.doesNotMatch(value, /\{name\}/);
      }
    } finally { rmSync(output, { force: true }); }
  }
});

test('chat action menus have copy in every supported language', () => {
  const output = path.resolve('.viewMenuCopy.test.cjs');
  const keys = ['Add files','Add a folder','Slash commands','Manager','Connections','Plan first','Refresh model list','Create a skill','Build a plugin','New project…','Remove from project','No project','Edit project instructions','Open link','Copy original link','Open in preview panel','Open with default app','Save a copy as…','View changes','Copy path','Open in email','Save as…'];
  try {
    buildSync({ entryPoints: ['src/services/viewMenuCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: output, logLevel: 'silent' });
    const catalog = require(output);
    for (const language of Object.keys(L.LANGUAGES)) for (const key of keys) assert.ok(catalog.viewMenuCopy(language, key)?.trim(), `${language}: ${key}`);
  } finally { rmSync(output, { force: true }); }
});

test('settings selectors have copy in every supported language', () => {
  const output = path.resolve('.settingsSelectorCopy.test.cjs');
  const keys = ['Open them automatically','Only when I click','Off','Earlier Markdown mode','Year Notes','Quarter','Half year','Year','Standard — start for each message','Faster — keep it running','Automatic (recommended)','CLI default model','CLI default'];
  try {
    buildSync({ entryPoints: ['src/services/settingsSelectorCopy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: output, logLevel: 'silent' });
    const catalog = require(output);
    for (const language of Object.keys(L.LANGUAGES)) for (const key of keys) assert.ok(catalog.settingsSelectorCopy(language, key)?.trim(), `${language}: ${key}`);
  } finally { rmSync(output, { force: true }); }
});
