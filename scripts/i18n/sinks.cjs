// Where interface text is shown, shared by wrap-literals.cjs and
// test/i18nCoverage.test.mjs so the transform and the guard cannot drift.
const SINK_METHODS = ['setText', 'setName', 'setDesc', 'setButtonText', 'setPlaceholder', 'setTitle', 'setTooltip'];
const TEXT_ATTRS = ['aria-label', 'title', 'placeholder'];
const TEXT_PROPS = ['text', 'title', 'placeholder'];
const ASSIGN_PROPS = ['textContent', 'innerText', 'title', 'placeholder', 'ariaLabel'];

// Words a person reads, not class names, ids, paths, URLs or symbols.
function isInterfaceText(s) {
  const text = String(s).trim();
  if (!/[A-Za-z]{2,}/.test(text)) return false;
  if (/^(https?:|mailto:|file:|app:|obsidian:)/i.test(text)) return false;
  if (/^[a-z0-9_.\-/:#@]+$/.test(text)) return false;     // css class, id, path, token
  if (/^[A-Z0-9_]+$/.test(text)) return false;            // CONSTANT
  if (/^[\w.-]+\.(md|json|docx|xlsx|pptx|pdf|csv|txt|html|js|cjs|zip|png|svg)$/i.test(text)) return false;
  return true;
}

// Files that hold translations, generated text, or text for the agent rather than the person.
function skipFile(rel) {
  return /^src\/i18n\//.test(rel)
    || /^src\/services\/[A-Za-z]+Copy\.ts$/.test(rel)
    || /\.generated\./.test(rel)
    // The browser identity the web tools send: protocol text, never shown and never translated.
    || /^src\/services\/browserIdentity\.ts$/.test(rel)
    || /^src\/movie\/generated\//.test(rel);
}

module.exports = { SINK_METHODS, TEXT_ATTRS, TEXT_PROPS, ASSIGN_PROPS, isInterfaceText, skipFile };

// Files whose text is read by the model, not the person (tool descriptions,
// schemas, prompts, connector results). The model answers in the chosen
// language; translating these would change what the model is told.
function agentOnlyFile(rel) {
  if (/^src\/agent\/viz\//.test(rel)) return false;
  if (/^src\/agent\/(reportPages|forumReport|forumBrowser|failureClassifier|connectionCheck)\.ts$/.test(rel)) return false;
  if (/^src\/(research|skills)\/\w*Modal\.ts$/.test(rel)) return false;
  return /^src\/(agent|research|skills|movie|docTools)\//.test(rel) || /^src\/services\/(whereThingsAre|necessaryNine)\.ts$/.test(rel);
}
module.exports.agentOnlyFile = agentOnlyFile;

// Functions that write what the model is told (prompts, guidance, requests the
// agent acts on). Their text stays English; the model replies in the chosen language.
const PROMPT_FUNCTION = /(prompt|guidance|instruction|systemPrompt|forPrompt|^task(Request)$|^build\w*Request$|^catchUpPrompt$|^validateCatchUpRequest$|^microsoftItRequest$|^providerRequest$|^request$)/i;
// Functions inlined as source text into offline pages (fn.toString()): they cannot
// reach t(); their labels are passed in as data instead.
const SERIALIZED = /^(recalculate|computeCaveats|explorerPage|calendarWire|jobJarWire|shellMutationReason|inPlaceRewriteReason)$/;
const NOT_PROMPT = /^(renderPrompts|openMovieRequest|movieRequestLine|workProductRequestLine|visibleWorkProductRequest)$/;
function isPromptFunction(name) { return Boolean(name) && ((PROMPT_FUNCTION.test(name) && !NOT_PROMPT.test(name)) || SERIALIZED.test(name)); }
module.exports.isPromptFunction = isPromptFunction;

// Stricter than isInterfaceText: never code, queries, styles or headers. Text
// with line breaks counts only where it is shown directly (atSink); elsewhere
// it is nearly always a prompt or a document body.
function isHumanText(s, { atSink = false } = {}) {
  const text = String(s);
  if (!isInterfaceText(text)) return false;
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|PRAGMA|WITH\s+RECURSIVE|BEGIN|COMMIT|VACUUM|ATTACH)\b/.test(text)) return false;
  if (/\b(FROM|INTO|WHERE|VALUES)\b[^.]*\b(SELECT|WHERE|VALUES|ORDER BY|GROUP BY|LIMIT)\b/.test(text)) return false;
  if (/[{}]\s*[\w.#-]+\s*[:{]|\bfunction\s*\(|=>|\b(?:var|const|let)\s+[\w$]+\s*=|\bdocument\.[a-z]\w*\(|\bwindow\.[a-z]\w*[.(]/.test(text.replace(/\{\d+\}/g, ''))) return false;
  if (/^\s*[.#][\w-]+[\s{,>:]/.test(text) || /(^|[;{])\s*[a-z-]+\s*:\s*[^;{}]+;/.test(text)) return false;
  if (/^(Content-[\w-]+|X-[\w-]+|MIME-Version|Authorization|Bearer)\b/.test(text)) return false;
  // Fixed instructions whose exact reply the code checks: translating them could break the check.
  if (/\bReply with exactly\b/i.test(text)) return false;
  // PowerShell commands, SVG path data, regular-expression source.
  if (/^\s*(?:Move|Copy|New|Remove|Get|Set|Start|Stop|Register|Unregister|Invoke|Write|Test|Out|Expand|Add)-[A-Z]\w+\b/.test(text) || /\$\w+\s*=|-LiteralPath\b/.test(text)) return false;
  if (/^[Mm]\s*-?[\d.]+[\s,-]*-?[\d.]/.test(text)) return false;
  if (/\(\?[:=!<]/.test(text)) return false;
  if (!atSink && /\n/.test(text)) return false;
  return true;
}
module.exports.isHumanText = isHumanText;

/** Name of a function node (declaration, method, or arrow/function assigned to a name). */
function fnName(ts, n) {
  if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name) return n.name.getText();
  if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.parent && (ts.isVariableDeclaration(n.parent) || ts.isPropertyAssignment(n.parent))) return n.parent.name.getText();
  return null;
}
/** True for a prompt-building or serialized (offline page) function: text inside it is never wrapped in t(). */
module.exports.isNoTranslateFunction = (ts, n) => ts.isFunctionLike(n) && isPromptFunction(fnName(ts, n));
