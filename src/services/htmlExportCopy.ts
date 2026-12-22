import { createHash } from 'crypto';
import { readFile, writeFile } from 'fs/promises';
import path from 'path';

/** Reuse an identical HTML export, but never mistake an externally edited file for it. */
export async function writeOnce(dir: string, stem: string, html: string): Promise<string> {
  const comparable = (text: string) => text.replace(/<footer>[\s\S]*?<\/footer>/, '');
  const hash = createHash('sha1').update(comparable(html)).digest('hex').slice(0, 12);
  const base = `${stem.slice(0, 60)}-${hash}`;
  for (let version = 1; version <= 1000; version++) {
    const filePath = path.join(dir, `${base}${version === 1 ? '' : `-${version}`}.html`);
    try {
      if (comparable(await readFile(filePath, 'utf8')) === comparable(html)) return filePath;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      try {
        await writeFile(filePath, html, { encoding: 'utf8', flag: 'wx' });
        return filePath;
      } catch (writeError) {
        if ((writeError as NodeJS.ErrnoException).code !== 'EEXIST') throw writeError;
      }
    }
  }
  throw new Error('Too many files share this export name. Choose a different title.');
}
