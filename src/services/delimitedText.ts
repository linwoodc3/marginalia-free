import { t } from '../i18n/t';
/** CSV/TSV preview parser: quoted delimiters, escaped quotes and multiline cells. */
export function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, rowHasQuotedCell = false;
  const finishRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== '' || rowHasQuotedCell) rows.push(row);
    row = []; cell = ''; rowHasQuotedCell = false;
  };
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') { quoted = true; rowHasQuotedCell = true; }
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\r' || c === '\n') {
      finishRow();
      if (c === '\r' && source[i + 1] === '\n') i++;
    } else cell += c;
  }
  if (quoted) throw new Error(t('A quoted cell is missing its closing quote. Check the source file.'));
  if (cell || row.length || rowHasQuotedCell) finishRow();
  return rows;
}
