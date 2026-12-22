// Tests that lift a method's source out of src/ and run it alone have no
// import of src/i18n/t. Give them the English behaviour of t(): the text, with
// {0}, {1} … filled in. Loaded by `npm test` through --import.
const t = (english, ...values) => values.length ? String(english).replace(/\{(\d+)\}/g, (whole, i) => (Number(i) < values.length ? String(values[Number(i)] ?? '') : whole)) : english;
globalThis.t ??= t;
globalThis.i18nT ??= t;
export const I18N_GLOBALS_SCRIPT = `window.t = window.t || (${t.toString()}); window.i18nT = window.i18nT || window.t;`;
