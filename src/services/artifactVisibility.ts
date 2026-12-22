import os from 'os';
import path from 'path';

/** Runtime scratch files are implementation details, not user deliverables. */
export function shouldShowArtifact(filePath: string, tempRoot = os.tmpdir()): boolean {
  if (!filePath.trim()) return false;
  if (isPathInside(filePath, tempRoot)) return false;
  return !isDocumentToolArgsFile(path.basename(filePath));
}

/**
 * Agents pass doc-tools.cjs a short-lived JSON argument file. Some models
 * still put that file in the vault despite being told to use scratch space;
 * recognize only the document-tool naming convention so requested JSON
 * deliverables such as summary.json remain visible.
 */
export function isDocumentToolArgsFile(fileName: string): boolean {
  const normalized = fileName.trim().toLocaleLowerCase();
  const format = '(?:docx|xlsx|xls|pptx|pdf)';
  return new RegExp(`^(?:read[_-]|write[_-])?${format}(?:[_-](?:read|write|to[_-]html|write[_-]rich|read[_-]rich))?[_-]args\\.json$`).test(normalized);
}

function isPathInside(candidate: string, parent: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}
