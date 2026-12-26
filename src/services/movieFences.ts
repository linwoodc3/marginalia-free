import { extractMovieFences as extractMovieFencesRaw } from './moviePreview';

/**
 * The movie-fence reader the chat uses when a reply finishes. The Free build's stand-in for the Pro movie
 * module returns an empty list, not {stripped, paths}, so a reply read as `.stripped` crashed in Free and was
 * never saved. Anything that is not the expected shape means "no movies": the text passes through unchanged.
 * Guard test: test/chatFinish.test.mjs.
 */
export function extractMovieFences(markdown: string): { stripped: string; paths: string[] } {
  const found = extractMovieFencesRaw(markdown) as Partial<{ stripped: string; paths: string[] }> | undefined;
  return { stripped: typeof found?.stripped === 'string' ? found.stripped : markdown, paths: Array.isArray(found?.paths) ? found.paths : [] };
}
