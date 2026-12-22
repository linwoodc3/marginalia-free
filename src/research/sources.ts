import { runDocToolsJson } from '../agent/docToolsRun';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { analysisNodeExecutable } from '../agent/analysisRuntimeDescriptor';
export const SOURCE_READERS: Record<string, string> = { docx: 'docx-read', pdf: 'pdf-read', pptx: 'pptx-read', xlsx: 'xlsx-read', xls: 'xlsx-read', ods: 'xlsx-read', eml: 'eml-read', msg: 'email-read', oft: 'email-read' };
export async function extractSource(bytes: Buffer, extension: string, pluginDir: string): Promise<{
    content: string;
    originalBinary: string;
    originalHash: string;
    extraction: string;
}> {
    const command = SOURCE_READERS[extension.toLowerCase()];
    if (!command)
        throw new Error('No verified source reader for this format.');
    const root = path.join(pluginDir, 'research-source-capture');
    mkdirSync(root, { recursive: true });
    const dir = mkdtempSync(path.join(root, 'source-'));
    try {
        const snapshot = path.join(dir, `source.${extension}`);
        writeFileSync(snapshot, bytes, { mode: 0o600 });
        const result = await runDocToolsJson(path.join(pluginDir, 'doc-tools.cjs'), command, { inputPath: snapshot }, analysisNodeExecutable(pluginDir)).catch((err: Error) => { throw new Error(`Source extraction failed (${command}): ${err.message}`); });
        if (result.ok !== true)
            throw new Error('Source reader did not report success.');
        const content = typeof result.text === 'string' ? result.text : JSON.stringify(result, null, 2);
        if (!content.trim() || content.length > 1000000)
            throw new Error('Empty or oversized extraction. Scanned PDFs require OCR before research.');
        return { content, originalBinary: bytes.toString('base64'), originalHash: createHash('sha256').update(bytes).digest('hex'), extraction: `${command}; existing bundled reader; plain text/cell values only. No OCR or image interpretation. Original bytes preserved.` };
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
