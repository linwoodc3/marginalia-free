/**
 * Matrix cells, shared by the HTML report renderer (viz.ts) and the
 * Markdown export (artifacts.ts). Kept apart from viz.ts so the export can
 * use it without pulling in the renderer and its embedded font.
 */

/** A cell: text or a number, or an object to mark the one cell that carries the story. */
export type MatrixCell = string | number | null | { text: string | number; focus?: boolean };

/** A matrix cell's text and whether it is the focus cell. */
export function matrixCellText(cell: MatrixCell | undefined): { text: string; focus: boolean; numeric: boolean } {
  const value = cell !== null && typeof cell === 'object' ? cell.text : cell;
  const text = value === null || value === undefined ? '' : typeof value === 'number' ? value.toLocaleString('en-US') : String(value);
  return { text, focus: !!(cell !== null && typeof cell === 'object' && cell.focus), numeric: typeof value === 'number' };
}
