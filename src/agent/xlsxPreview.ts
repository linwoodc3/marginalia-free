import { toText } from '../services/toText';
import { readFile } from 'fs/promises';
import * as XLSX from 'xlsx';

export interface SpreadsheetSheet {
  name: string;
  rows: string[][];
}

/**
 * Real navigable spreadsheet data — every sheet, every row/column — parsed
 * client-side (SheetJS, MIT/Apache-licensed, pure JS, no native bindings),
 * not a flattened static document snapshot. Handles both .xlsx (OOXML)
 * and legacy .xls (BIFF) with the same call; XLSX.read auto-detects the
 * container format from the buffer's own magic bytes.
 *
 * Installed from SheetJS's own CDN (cdn.sheetjs.com), not the `xlsx` name
 * on the public npm registry — that registry version stopped receiving
 * security fixes (prototype pollution, ReDoS) and SheetJS's own docs now
 * point installs at the CDN tarball instead. See package.json.
 */
export async function parseSpreadsheetFile(absolutePath: string): Promise<SpreadsheetSheet[]> {
  const buffer = await readFile(absolutePath);
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  return workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: '' });
    const rows = raw.map((row) => row.map((cell) => (cell instanceof Date ? cell.toLocaleDateString() : toText(cell ?? ''))));
    return { name, rows };
  });
}
