// Inventory source strings that can reach a person through the Obsidian UI.
// This is intentionally an inventory, not an automatic translator: messages
// need context, placeholders and a human review before a locale can ship.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const textMethods = new Set([
  'setName', 'setDesc', 'setText', 'setTitle', 'setButtonText', 'setPlaceholder',
  'setTooltip', 'setNotice', 'setAriaLabel', 'addOption',
]);
const createMethods = new Set(['createEl', 'createDiv', 'createSpan', 'createParagraph', 'createButton']);
const textProperties = new Set(['text', 'title', 'placeholder', 'aria-label', 'ariaLabel', 'alt', 'label']);
const ignoredPaths = /(?:\.d\.ts$|\/generated\/|\.css\.txt$|\.js\.txt$)/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(dir, entry.name);
    return entry.isDirectory() ? files(name) : /\.tsx?$/.test(name) && !ignoredPaths.test(name) ? [name] : [];
  });
}

function propertyName(node) {
  return ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : '';
}

function literal(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return `${node.head.text}${node.templateSpans.map((span) => `\u007b…\u007d${span.literal.text}`).join('')}`;
  return null;
}

function looksHuman(text) {
  return /[\p{L}]{2}/u.test(text) && !/^(?:[a-z-]+:|https?:\/\/|\.[a-z0-9]+$)/i.test(text);
}

export function audit(rootDir = src) {
  const found = [];
  for (const name of files(rootDir)) {
    const source = readFileSync(name, 'utf8');
    const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (node, surface, valueNode) => {
      const value = literal(valueNode);
      if (!value || !looksHuman(value)) return;
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
      found.push({ file: path.relative(root, name), line: line + 1, surface, text: value.replace(/\s+/g, ' ').trim() });
    };
    const visit = (node) => {
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Notice' && node.arguments?.length) {
        add(node, 'notice', node.arguments[0]);
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Error' && node.arguments?.length) {
        add(node, 'possible-error', node.arguments[0]);
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        if ((method === 'setAttr' || method === 'setAttribute') && node.arguments.length > 1) {
          const key = literal(node.arguments[0]);
          if (key && textProperties.has(key)) add(node, method, node.arguments[1]);
        }
        if (textMethods.has(method) && node.arguments.length) {
          const argument = method === 'addOption' && node.arguments.length > 1 ? node.arguments[1] : node.arguments[0];
          add(node, method, argument);
        }
        if (createMethods.has(method)) {
          for (const argument of node.arguments) {
            if (!ts.isObjectLiteralExpression(argument)) continue;
            for (const prop of argument.properties) {
              if (!ts.isPropertyAssignment(prop)) continue;
              const key = propertyName(prop.name);
              if (textProperties.has(key)) add(prop, `${method}.${key}`, prop.initializer);
              if (key === 'attr' && ts.isObjectLiteralExpression(prop.initializer)) {
                for (const attr of prop.initializer.properties) {
                  if (ts.isPropertyAssignment(attr) && textProperties.has(propertyName(attr.name))) add(attr, `${method}.attr.${propertyName(attr.name)}`, attr.initializer);
                }
              }
            }
          }
        }
      }
      if (ts.isJsxAttribute(node) && textProperties.has(node.name.text) && node.initializer) {
        if (ts.isStringLiteral(node.initializer)) add(node, `jsx.${node.name.text}`, node.initializer);
        if (ts.isJsxExpression(node.initializer) && node.initializer.expression) add(node, `jsx.${node.name.text}`, node.initializer.expression);
      }
      if (ts.isJsxText(node)) {
        const value = node.getText(tree).replace(/\s+/g, ' ').trim();
        if (value && looksHuman(value)) {
          const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
          found.push({ file: path.relative(root, name), line: line + 1, surface: 'jsx.text', text: value });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  return found.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.surface.localeCompare(b.surface));
}

export function auditSummary(rows) {
  const files = new Map();
  let directCount = 0, possibleErrorCount = 0;
  for (const row of rows) {
    const counts = files.get(row.file) ?? { file: row.file, direct: 0, possibleErrors: 0 };
    if (row.surface === 'possible-error') { counts.possibleErrors++; possibleErrorCount++; }
    else { counts.direct++; directCount++; }
    files.set(row.file, counts);
  }
  const byFile = [...files.values()].sort((a, b) => (b.direct + b.possibleErrors) - (a.direct + a.possibleErrors) || a.file.localeCompare(b.file));
  return { directCount, possibleErrorCount, byFile };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.on('error', (err) => {
    if (err.code === 'EPIPE') process.exit(0);
    else throw err;
  });
  const rows = audit();
  const { directCount, possibleErrorCount, byFile } = auditSummary(rows);
  if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify({ count: rows.length, directCount, possibleErrorCount, files: byFile, rows }, null, 2)}\n`);
  else {
    process.stdout.write(`Direct UI text candidates: ${directCount}; possible surfaced errors: ${possibleErrorCount}; total: ${rows.length} across ${byFile.length} files\n`);
    for (const { file, direct, possibleErrors } of byFile.slice(0, 25)) process.stdout.write(`${String(direct).padStart(4)} UI  ${String(possibleErrors).padStart(4)} possible errors  ${file}\n`);
    process.stdout.write('Run with --json for every candidate and location. This inventory includes false positives and misses dynamic text; review each call path.\n');
  }
  if (process.argv.includes('--check') && rows.length) {
    process.stderr.write(`Localization release gate failed: review ${directCount} direct UI candidates and ${possibleErrorCount} possible surfaced errors.\n`);
    process.exitCode = 1;
  }
}
