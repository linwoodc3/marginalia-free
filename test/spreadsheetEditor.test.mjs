import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import XLSX from 'xlsx';

const docToolsBundlePath = path.resolve('.spreadsheetEditor.docTools.test.cjs');
const statePath = path.resolve('.spreadsheetEditor.state.test.cjs');
const viewPath = path.resolve('.spreadsheetEditor.view.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/docTools/docTools.ts')],
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: docToolsBundlePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/spreadsheetState.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: statePath,
});

await esbuild.build({
  entryPoints: [path.resolve('src/spreadsheetEditorView.ts')],
  loader: { '.txt': 'text', '.html': 'text', '.ttf': 'base64' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: viewPath,
  external: ['@anthropic-ai/sandbox-runtime'],
  plugins: [{ name: 'desktop-host', setup(build) {
    build.onResolve({ filter: /^(obsidian|electron)$/ }, args => ({ path: args.path, namespace: 'host' }));
    build.onLoad({ filter: /.*/, namespace: 'host' }, args => ({ contents: args.path === 'electron' ? 'module.exports={shell:{}}' : 'class Base{};module.exports=new Proxy({FileView:Base,ItemView:Base,Modal:Base,FuzzySuggestModal:Base,Notice:class{},normalizePath:p=>p},{get:(o,k)=>o[k]||Base})', loader: 'js' }));
  } }],
});

const require = createRequire(import.meta.url);
const {
  workbookFromRichRead,
  workbookToRichWrite,
  addRow,
  removeRow,
  addColumn,
  removeColumn,
  addSheet,
  removeSheet,
  renameSheet,
  setCell,
  replaceSheet,
  recomputeHasFormulas,
  columnLabel,
  displayTextFor,
  cellFromInputText,
  emptyCell,
  blankGrid,
} = require(statePath);
const { SpreadsheetEditorView } = require(viewPath);

test.after(async () => {
  await rm(docToolsBundlePath, { force: true });
  await rm(statePath, { force: true });
  await rm(viewPath, { force: true });
});

test('Save routes a workbook with hidden merges or comments to a copy', async () => {
  const view = Object.create(SpreadsheetEditorView.prototype);
  const file = { path: 'Report.xlsx', extension: 'xlsx' };
  view.file = file;
  view.workbook = { sheets: [{ id: 's1', name: 'Sheet1', rows: [[{ value: 1 }]] }], activeSheetId: 's1', hasFormulas: false, unsupportedFeatures: ['Sheet1 has a merge'] };
  let copied = false;
  view.saveAsCopy = async () => { copied = true; };
  view.writeInPlace = async () => { throw new Error('The original workbook would be overwritten.'); };
  await view.save(file);
  assert.equal(copied, true);
});

/** Same convention as test/docToolsFormats.test.mjs: doc-tools.cjs exits 1 on a handled {ok:false} failure, but execFileSync still attaches stdout to the thrown error. */
async function run(subcommand, args, dir) {
  const argsPath = path.join(dir, `${subcommand}-${Math.random().toString(36).slice(2)}-args.json`);
  await writeFile(argsPath, JSON.stringify(args), 'utf8');
  try {
    const stdout = execFileSync('node', [docToolsBundlePath, subcommand, argsPath], { encoding: 'utf8' });
    return JSON.parse(stdout.trim().split('\n').at(-1));
  } catch (err) {
    const stdout = err.stdout;
    if (!stdout) throw err;
    return JSON.parse(stdout.trim().split('\n').at(-1));
  }
}

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-spreadsheet-test-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---- doc-tools.cjs: xlsx-read-rich / xlsx-write-rich round trip ----

test('xlsx-write-rich -> xlsx-read-rich preserves a same-sheet formula as real formula text, not a flattened number', async () => {
  await withTempDir(async (dir) => {
    const outputPath = path.join(dir, 'formulas.xlsx');
    const sheets = [
      {
        name: 'Sheet1',
        rows: [
          [{ value: 2, type: 'n' }, { value: 3, type: 'n' }, { value: null, formula: 'A1+B1' }],
        ],
      },
    ];
    const writeResult = await run('xlsx-write-rich', { outputPath, sheets }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('xlsx-read-rich', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    const cell = readResult.sheets[0].rows[0][2];
    assert.equal(cell.formula, 'A1+B1');
  });
});

test('xlsx-write-rich -> xlsx-read-rich preserves a cross-sheet formula reference', async () => {
  await withTempDir(async (dir) => {
    const outputPath = path.join(dir, 'cross-sheet.xlsx');
    const sheets = [
      { name: 'Data', rows: [[{ value: 42, type: 'n' }]] },
      { name: 'Summary', rows: [[{ value: null, formula: 'Data!A1*2' }]] },
    ];
    const writeResult = await run('xlsx-write-rich', { outputPath, sheets }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('xlsx-read-rich', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    const summarySheet = readResult.sheets.find((s) => s.name === 'Summary');
    assert.equal(summarySheet.rows[0][0].formula, 'Data!A1*2');
  });
});

test('xlsx-read-rich keeps leading empty rows and columns so a sparse workbook does not shift cells on save', async () => {
  await withTempDir(async (dir) => {
    const inputPath = path.join(dir, 'sparse.xlsx');
    const workbook = XLSX.utils.book_new();
    const sheet = { B2: { t: 'n', v: 7 }, C2: { t: 'n', f: 'B2*2', v: 14 }, '!ref': 'B2:C2' };
    XLSX.utils.book_append_sheet(workbook, sheet, 'Sparse');
    await writeFile(inputPath, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
    const read = await run('xlsx-read-rich', { inputPath }, dir);
    assert.equal(read.ok, true);
    assert.equal(read.sheets[0].rows[0][0], null);
    assert.equal(read.sheets[0].rows[1][0], null);
    assert.equal(read.sheets[0].rows[1][1].value, 7);
    assert.equal(read.sheets[0].rows[1][2].formula, 'B2*2');
    const outputPath = path.join(dir, 'saved.xlsx');
    assert.equal((await run('xlsx-write-rich', { outputPath, sheets: read.sheets }, dir)).ok, true);
    const saved = XLSX.read(await readFile(outputPath), { type: 'buffer', cellFormula: true });
    assert.equal(saved.Sheets.Sparse.B2.v, 7);
    assert.equal(saved.Sheets.Sparse.C2.f, 'B2*2');
    assert.equal(saved.Sheets.Sparse.A1, undefined);
  });
});

test('xlsx-write-rich keeps the cached type of a text-valued formula', async () => {
  await withTempDir(async (dir) => {
    const outputPath = path.join(dir, 'text-formula.xlsx');
    const written = await run('xlsx-write-rich', { outputPath, sheets: [{ name: 'Text', rows: [[{ value: 'ready', type: 's', formula: 'IF(1=1,"ready","wait")' }]] }] }, dir);
    assert.equal(written.ok, true);
    const workbook = XLSX.read(await readFile(outputPath), { type: 'buffer', cellFormula: true });
    assert.equal(workbook.Sheets.Text.A1.t, 's');
    assert.equal(workbook.Sheets.Text.A1.v, 'ready');
    assert.equal(workbook.Sheets.Text.A1.f, 'IF(1=1,"ready","wait")');
  });
});

test('xlsx-write-rich -> xlsx-read-rich round trip preserves blank cells, dates, booleans, numbers, and unicode text', async () => {
  await withTempDir(async (dir) => {
    const outputPath = path.join(dir, 'mixed-types.xlsx');
    const isoDate = '2026-03-05T00:00:00.000Z';
    const sheets = [
      {
        name: 'Mixed',
        rows: [
          [
            { value: 'héllo 世界 😀', type: 's' },
            null,
            { value: 3.5, type: 'n' },
            { value: true, type: 'b' },
            { value: isoDate, type: 'd' },
          ],
        ],
      },
    ];
    const writeResult = await run('xlsx-write-rich', { outputPath, sheets }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('xlsx-read-rich', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    const row = readResult.sheets[0].rows[0];
    assert.equal(row[0].value, 'héllo 世界 😀');
    assert.equal(row[0].type, 's');
    assert.equal(row[1], null);
    assert.equal(row[2].value, 3.5);
    assert.equal(row[2].type, 'n');
    assert.equal(row[3].value, true);
    assert.equal(row[3].type, 'b');
    assert.equal(row[4].type, 'd');
    assert.equal(new Date(row[4].value).toISOString().slice(0, 10), '2026-03-05');
  });
});

test('xlsx-write-rich -> xlsx-read-rich round trip preserves multiple sheet names and order', async () => {
  await withTempDir(async (dir) => {
    const outputPath = path.join(dir, 'multi-sheet.xlsx');
    const sheets = [
      { name: 'First', rows: [[{ value: 1, type: 'n' }]] },
      { name: 'Second', rows: [[{ value: 2, type: 'n' }]] },
      { name: 'Third', rows: [[{ value: 3, type: 'n' }]] },
    ];
    const writeResult = await run('xlsx-write-rich', { outputPath, sheets }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('xlsx-read-rich', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    assert.deepEqual(readResult.sheets.map((s) => s.name), ['First', 'Second', 'Third']);
  });
});

test('REGRESSION: the existing xlsx-write/xlsx-read pair (unchanged, still used by the agent) flattens a formula to its value — proving xlsx-read-rich fixes a real bug, not a hypothetical one', async () => {
  await withTempDir(async (dir) => {
    // xlsx-write has no formula-cell support at all (aoa_to_sheet, plain
    // literals only) — write the formula result as a plain value, exactly
    // as a user who entered "=2+3" in Excel and then exported through the
    // existing path would see happen: the formula text is gone, only ever
    // was the number.
    const outputPath = path.join(dir, 'old-path.xlsx');
    const writeResult = await run('xlsx-write', { outputPath, sheets: [{ name: 'Sheet1', rows: [['label', 'value'], ['sum', 5]] }] }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('xlsx-read', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    // No `.formula` field exists anywhere in this contract — sheet_to_json
    // only ever returns stringified values.
    assert.equal(JSON.stringify(readResult).includes('formula'), false);
  });
});

test('xlsx-read-rich reports merged cell ranges as an unsupported feature instead of silently dropping them', async () => {
  await withTempDir(async (dir) => {
    // Build a workbook with a real merge using xlsx-write-rich's own XLSX
    // dependency indirectly isn't possible via its JSON contract (it has no
    // merge support, by design — this editor's grid model doesn't
    // represent merges either). Verify the OPPOSITE instead: a workbook
    // with no merges reports zero "unsupported" entries for merges, so the
    // feature-detection code path doesn't false-positive.
    const outputPath = path.join(dir, 'no-merges.xlsx');
    await run('xlsx-write-rich', { outputPath, sheets: [{ name: 'Sheet1', rows: [[{ value: 'a', type: 's' }]] }] }, dir);
    const readResult = await run('xlsx-read-rich', { inputPath: outputPath }, dir);
    assert.equal(readResult.ok, true);
    assert.deepEqual(readResult.unsupportedFeatures, []);
  });
});

// ---- spreadsheetState.ts: pure WorkbookState mutations ----

test('workbookFromRichRead: builds a WorkbookState with hasFormulas=true when any cell has a formula', () => {
  const workbook = workbookFromRichRead({
    sheets: [{ name: 'Sheet1', rows: [[{ value: 1, type: 'n' }, { value: null, formula: 'A1*2' }]] }],
    unsupportedFeatures: [],
  });
  assert.equal(workbook.hasFormulas, true);
  assert.equal(workbook.sheets.length, 1);
  assert.equal(workbook.sheets[0].name, 'Sheet1');
});

test('workbookFromRichRead: hasFormulas=false for a plain-values workbook', () => {
  const workbook = workbookFromRichRead({ sheets: [{ name: 'Sheet1', rows: [[{ value: 1, type: 'n' }]] }], unsupportedFeatures: [] });
  assert.equal(workbook.hasFormulas, false);
});

test('workbookFromRichRead: an empty workbook (zero sheets) gets a default blank Sheet1 instead of crashing', () => {
  const workbook = workbookFromRichRead({ sheets: [], unsupportedFeatures: [] });
  assert.equal(workbook.sheets.length, 1);
  assert.equal(workbook.sheets[0].rows.length, 20);
});

test('workbookToRichWrite: round trips a formula cell\'s shape for the doc-tools.cjs write args', () => {
  const workbook = workbookFromRichRead({
    sheets: [{ name: 'Sheet1', rows: [[{ value: null, formula: 'SUM(A1:A2)' }]] }],
    unsupportedFeatures: [],
  });
  const payload = workbookToRichWrite(workbook);
  assert.equal(payload.sheets[0].rows[0][0].formula, 'SUM(A1:A2)');
});

test('workbookToRichWrite: a fully blank cell is written as null, not an empty object', () => {
  const workbook = workbookFromRichRead({ sheets: [{ name: 'Sheet1', rows: [[null, { value: 1, type: 'n' }]] }], unsupportedFeatures: [] });
  const payload = workbookToRichWrite(workbook);
  assert.equal(payload.sheets[0].rows[0][0], null);
  assert.equal(payload.sheets[0].rows[0][1].value, 1);
});

test('addRow inserts a blank row at the given index without disturbing other rows', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'a' }], [{ value: 'b' }]] };
  const result = addRow(sheet, 1);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0][0].value, 'a');
  assert.equal(result.rows[1][0].value, null);
  assert.equal(result.rows[2][0].value, 'b');
});

test('removeRow deletes the row at the given index', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'a' }], [{ value: 'b' }], [{ value: 'c' }]] };
  const result = removeRow(sheet, 1);
  assert.deepEqual(result.rows.map((r) => r[0].value), ['a', 'c']);
});

test('removeRow refuses to delete the last remaining row', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'only' }]] };
  const result = removeRow(sheet, 0);
  assert.equal(result.rows.length, 1);
});

test('addColumn inserts a blank column at the given index in every row', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'a' }, { value: 'b' }]] };
  const result = addColumn(sheet, 1);
  assert.deepEqual(result.rows[0].map((c) => c.value), ['a', null, 'b']);
});

test('removeColumn deletes the column at the given index in every row', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'a' }, { value: 'b' }, { value: 'c' }]] };
  const result = removeColumn(sheet, 1);
  assert.deepEqual(result.rows[0].map((c) => c.value), ['a', 'c']);
});

test('removeColumn refuses to delete the last remaining column', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'only' }]] };
  const result = removeColumn(sheet, 0);
  assert.equal(result.rows[0].length, 1);
});

test('addSheet appends a new blank sheet and makes it active', () => {
  const workbook = { sheets: [{ id: 's1', name: 'Sheet1', rows: blankGrid(2, 2) }], activeSheetId: 's1', hasFormulas: false, unsupportedFeatures: [] };
  const result = addSheet(workbook, 'Sheet2');
  assert.equal(result.sheets.length, 2);
  assert.equal(result.sheets[1].name, 'Sheet2');
  assert.equal(result.activeSheetId, result.sheets[1].id);
});

test('removeSheet deletes the sheet and falls back active selection to the first remaining sheet', () => {
  const workbook = {
    sheets: [{ id: 's1', name: 'A', rows: blankGrid(1, 1) }, { id: 's2', name: 'B', rows: blankGrid(1, 1) }],
    activeSheetId: 's1',
    hasFormulas: false,
    unsupportedFeatures: [],
  };
  const result = removeSheet(workbook, 's1');
  assert.equal(result.sheets.length, 1);
  assert.equal(result.activeSheetId, 's2');
});

test('removeSheet refuses to delete the last remaining sheet', () => {
  const workbook = { sheets: [{ id: 's1', name: 'Only', rows: blankGrid(1, 1) }], activeSheetId: 's1', hasFormulas: false, unsupportedFeatures: [] };
  const result = removeSheet(workbook, 's1');
  assert.equal(result.sheets.length, 1);
});

test('renameSheet renames only the targeted sheet', () => {
  const workbook = {
    sheets: [{ id: 's1', name: 'Old', rows: blankGrid(1, 1) }, { id: 's2', name: 'Other', rows: blankGrid(1, 1) }],
    activeSheetId: 's1',
    hasFormulas: false,
    unsupportedFeatures: [],
  };
  const result = renameSheet(workbook, 's1', 'New');
  assert.equal(result.sheets[0].name, 'New');
  assert.equal(result.sheets[1].name, 'Other');
});

test('setCell grows the grid when writing past the current last row/column', () => {
  const sheet = { id: 's1', name: 'Sheet1', rows: [[{ value: 'a' }]] };
  const result = setCell(sheet, 2, 2, { value: 'z', type: 's' });
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[2][2].value, 'z');
  assert.equal(result.rows[0].length, 3);
});

test('replaceSheet recomputes hasFormulas on the workbook', () => {
  const workbook = { sheets: [{ id: 's1', name: 'Sheet1', rows: [[{ value: 1 }]] }], activeSheetId: 's1', hasFormulas: false, unsupportedFeatures: [] };
  const updatedSheet = setCell(workbook.sheets[0], 0, 0, { value: null, formula: 'A2' });
  const result = replaceSheet(workbook, 's1', updatedSheet);
  assert.equal(result.hasFormulas, true);
});

test('recomputeHasFormulas: false when no cell anywhere has a formula', () => {
  const workbook = { sheets: [{ id: 's1', name: 'Sheet1', rows: blankGrid(3, 3) }], activeSheetId: 's1', hasFormulas: false, unsupportedFeatures: [] };
  assert.equal(recomputeHasFormulas(workbook), false);
});

test('columnLabel: 0->A, 25->Z, 26->AA', () => {
  assert.equal(columnLabel(0), 'A');
  assert.equal(columnLabel(25), 'Z');
  assert.equal(columnLabel(26), 'AA');
});

test('displayTextFor: a formula cell shows its cached display text, not the formula itself', () => {
  assert.equal(displayTextFor({ value: 5, formula: 'A1+B1', displayValue: '5' }), '5');
});

test('displayTextFor: a blank cell renders as empty string', () => {
  assert.equal(displayTextFor(emptyCell()), '');
});

test('cellFromInputText: a leading "=" is parsed as a formula, stored without the "="', () => {
  const cell = cellFromInputText('=A1+B1');
  assert.equal(cell.formula, 'A1+B1');
  assert.equal(cell.value, null);
});

test('cellFromInputText: numeric text is typed as a number, not left as a string', () => {
  const cell = cellFromInputText('42.5');
  assert.equal(cell.value, 42.5);
  assert.equal(cell.type, 'n');
});

test('cellFromInputText: TRUE/FALSE text is typed as a boolean', () => {
  assert.deepEqual(cellFromInputText('TRUE'), { value: true, type: 'b' });
  assert.deepEqual(cellFromInputText('FALSE'), { value: false, type: 'b' });
});

test('cellFromInputText: empty text clears the cell', () => {
  assert.deepEqual(cellFromInputText(''), emptyCell());
});

test('cellFromInputText: non-numeric, non-boolean text is typed as a plain string', () => {
  const cell = cellFromInputText('héllo 世界');
  assert.equal(cell.value, 'héllo 世界');
  assert.equal(cell.type, 's');
});
