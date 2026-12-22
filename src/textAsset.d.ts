/**
 * `.txt` imports are inlined as plain JS strings by esbuild's 'text' loader
 * (esbuild.config.mjs) — used for assets/vendor/d3.v7.min.js.txt so the d3
 * build ships embedded in main.js rather than fetched from a CDN at runtime.
 */
declare module '*.txt' {
  const content: string;
  export default content;
}

/**
 * `.py` imports are inlined the same way, for the analysis MCP server only
 * (esbuild.config.mjs's analysisMcpConfig) — the Office-file tools in
 * src/agent/python/ run as scripts inside the analysis sandbox.
 */
declare module '*.py' {
  const content: string;
  export default content;
}

/** `.ttf` imports arrive as b64 (esbuild 'b64' loader): the edition's sans font for report pages and chart exports. */

/** Set by esbuild from the build's edition (scripts/font-editions.mjs). Absent in test bundles. */
declare const __MARGINALIA_EDITION__: string | undefined;
declare const __MARGINALIA_SANS_LABEL__: string | undefined;
declare const __MARGINALIA_SERIF_LABEL__: string | undefined;
declare module '*.ttf' {
  const base64: string;
  export default base64;
}

/** `.html` imports are inlined as text: the standalone visual gallery opened by "Open the visual gallery". */
declare module '*.html' {
  const content: string;
  export default content;
}

