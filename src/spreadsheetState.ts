import { generateId } from './types';

/**
 * Pure, Obsidian-free data model for SpreadsheetEditorView — kept in its own
 * module (not inlined in the view) so the mutation logic (add/remove row,
 * add/remove column, add/rename/delete sheet) can be unit tested directly
 * via `node --test`, same reasoning as the rest of this plugin's testable
 * logic living outside its FileView classes.
 */

export type SpreadsheetCellType = 'n' | 's' | 'b' | 'd';

export interface CellState {
  value: string | number | boolean | null;
  /** Excel data type: n=number, s=string, b=boolean, d=date. Undefined only for a never-written blank cell. */
  type?: SpreadsheetCellType;
  /** Formula text (no leading '='), present only when this cell holds one. */
  formula?: string;
  /** SheetJS's own formatted text for the cell, shown while a formula isn't live-recalculated in the grid. */
  displayValue?: string;
}

export interface SheetState {
  id: string;
  name: string;
  rows: CellState[][];
}

export interface WorkbookState {
  sheets: SheetState[];
  activeSheetId: string;
  hasFormulas: boolean;
  /** Sheet features detected on load that this editor's grid model doesn't represent (merges, comments) — surfaced to the user, never silently dropped. */
  unsupportedFeatures: string[];
}

export interface RichReadResult {
  sheets: { name: string; rows: (CellState | null)[][] }[];
  unsupportedFeatures: string[];
}

export function emptyCell(): CellState {
  return { value: null };
}

export function blankGrid(rowCount: number, colCount: number): CellState[][] {
  return Array.from({ length: rowCount }, () => Array.from({ length: colCount }, emptyCell));
}

function sheetColumnCount(sheet: SheetState): number {
  return sheet.rows.reduce((max, row) => Math.max(max, row.length), 0);
}

export function recomputeHasFormulas(workbook: WorkbookState): boolean {
  return workbook.sheets.some((sheet) => sheet.rows.some((row) => row.some((cell) => !!cell.formula)));
}

export function workbookFromRichRead(result: RichReadResult): WorkbookState {
  const sheets: SheetState[] = result.sheets.map((sheet) => ({
    id: generateId(),
    name: sheet.name,
    rows: sheet.rows.length > 0 ? sheet.rows.map((row) => row.map((cell) => (cell ? { ...cell } : emptyCell()))) : blankGrid(20, 10),
  }));
  if (sheets.length === 0) sheets.push({ id: generateId(), name: 'Sheet1', rows: blankGrid(20, 10) });
  const workbook: WorkbookState = {
    sheets,
    activeSheetId: sheets[0].id,
    hasFormulas: false,
    unsupportedFeatures: result.unsupportedFeatures,
  };
  workbook.hasFormulas = recomputeHasFormulas(workbook);
  return workbook;
}

/** Shape expected by doc-tools.cjs's xlsx-write-rich subcommand args.sheets. Cells that are fully blank (no value, no formula) are written as null to keep the payload small and `!ref` computation in docTools.ts simple. */
export function workbookToRichWrite(workbook: WorkbookState): { sheets: { name: string; rows: (CellState | null)[][] }[] } {
  return {
    sheets: workbook.sheets.map((sheet) => ({
      name: sheet.name,
      rows: sheet.rows.map((row) =>
        row.map((cell) => (cell.value === null && !cell.formula ? null : { value: cell.value, type: cell.type, formula: cell.formula })),
      ),
    })),
  };
}

export function addRow(sheet: SheetState, atIndex: number): SheetState {
  const cols = Math.max(sheetColumnCount(sheet), 1);
  const rows = [...sheet.rows];
  rows.splice(atIndex, 0, blankGrid(1, cols)[0]);
  return { ...sheet, rows };
}

export function removeRow(sheet: SheetState, atIndex: number): SheetState {
  if (sheet.rows.length <= 1) return sheet;
  return { ...sheet, rows: sheet.rows.filter((_, i) => i !== atIndex) };
}

export function addColumn(sheet: SheetState, atIndex: number): SheetState {
  return {
    ...sheet,
    rows: sheet.rows.map((row) => {
      const next = [...row];
      next.splice(atIndex, 0, emptyCell());
      return next;
    }),
  };
}

export function removeColumn(sheet: SheetState, atIndex: number): SheetState {
  if (sheetColumnCount(sheet) <= 1) return sheet;
  return { ...sheet, rows: sheet.rows.map((row) => row.filter((_, i) => i !== atIndex)) };
}

export function addSheet(workbook: WorkbookState, name: string, atIndex: number = workbook.sheets.length): WorkbookState {
  const sheet: SheetState = { id: generateId(), name, rows: blankGrid(20, 10) };
  const sheets = [...workbook.sheets];
  sheets.splice(atIndex, 0, sheet);
  return { ...workbook, sheets, activeSheetId: sheet.id };
}

export function removeSheet(workbook: WorkbookState, sheetId: string): WorkbookState {
  if (workbook.sheets.length <= 1) return workbook;
  const sheets = workbook.sheets.filter((s) => s.id !== sheetId);
  const activeSheetId = workbook.activeSheetId === sheetId ? sheets[0].id : workbook.activeSheetId;
  return { ...workbook, sheets, activeSheetId };
}

export function renameSheet(workbook: WorkbookState, sheetId: string, name: string): WorkbookState {
  return { ...workbook, sheets: workbook.sheets.map((s) => (s.id === sheetId ? { ...s, name } : s)) };
}

/** Grows the grid as needed so writing past the current last row/column never throws. */
export function setCell(sheet: SheetState, rowIndex: number, colIndex: number, cell: CellState): SheetState {
  const targetCols = Math.max(sheetColumnCount(sheet), colIndex + 1);
  const rows = sheet.rows.map((row) => {
    const next = [...row];
    while (next.length < targetCols) next.push(emptyCell());
    return next;
  });
  while (rows.length <= rowIndex) rows.push(Array.from({ length: targetCols }, emptyCell));
  rows[rowIndex] = [...rows[rowIndex]];
  rows[rowIndex][colIndex] = cell;
  return { ...sheet, rows };
}

export function replaceSheet(workbook: WorkbookState, sheetId: string, sheet: SheetState): WorkbookState {
  const sheets = workbook.sheets.map((s) => (s.id === sheetId ? sheet : s));
  const next = { ...workbook, sheets };
  next.hasFormulas = recomputeHasFormulas(next);
  return next;
}

/** A1/B2/AA1-style column letters from a 0-indexed column number. */
export function columnLabel(index: number): string {
  let n = index + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

/** What the grid/formula bar shows for a cell — a formula cell shows its last-cached display text (never live-recalculated; this editor has no formula engine), everything else shows its typed value. */
export function displayTextFor(cell: CellState): string {
  if (cell.formula) return cell.displayValue ?? (cell.value === null ? '' : String(cell.value));
  if (cell.value === null) return '';
  if (cell.type === 'd') {
    const d = new Date(String(cell.value));
    return Number.isNaN(d.getTime()) ? String(cell.value) : d.toLocaleDateString();
  }
  return String(cell.value);
}

/** Parses what a user actually typed into a cell/the formula bar back into a CellState — a leading '=' means a formula (stored without the '='), otherwise the text is inferred as boolean/number/plain string, same convention a real spreadsheet's direct-entry box uses. */
export function cellFromInputText(text: string): CellState {
  if (text.startsWith('=') && text.length > 1) return { value: null, formula: text.slice(1) };
  if (text === '') return emptyCell();
  if (text === 'TRUE' || text === 'FALSE') return { value: text === 'TRUE', type: 'b' };
  const asNumber = Number(text);
  if (text.trim() !== '' && !Number.isNaN(asNumber)) return { value: asNumber, type: 'n' };
  return { value: text, type: 's' };
}
