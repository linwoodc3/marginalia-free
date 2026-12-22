/**
 * pdfmake ships no type declarations for its Node/server entry point
 * (js/index.js — a singleton `pdfmake` instance, see docTools.ts's
 * pdfWrite() for the actual usage pattern verified live against the real
 * package). @types/pdfmake on npm targets the browser global `pdfMake`
 * API, not this server singleton's `.fonts`/`.createPdf()`/`.write()`
 * shape, so it doesn't apply here — this is a minimal ambient
 * declaration covering only what pdfWrite() actually calls, not the
 * full library surface.
 */
declare module 'pdfmake' {
  interface PdfMakeDocument {
    write(filename: string): Promise<void>;
  }

  interface PdfMakeFontDescriptor {
    normal: string;
    bold: string;
    italics: string;
    bolditalics: string;
  }

  interface PdfMakeInstance {
    fonts: Record<string, PdfMakeFontDescriptor>;
    setUrlAccessPolicy(callback: (url: string) => boolean): void;
    setLocalAccessPolicy(callback: (path: string) => boolean): void;
    createPdf(docDefinition: Record<string, unknown>): PdfMakeDocument;
  }

  const pdfMake: PdfMakeInstance;
  export default pdfMake;
}
