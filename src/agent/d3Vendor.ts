import d3Source from '../../assets/vendor/d3.v7.min.js.txt';

/**
 * The full d3 v7 build, inlined into main.js at build time (esbuild's
 * 'text' loader — see esbuild.config.mjs). Injected into every HTML preview
 * (previewView.ts) so agent-generated charts work without a network
 * request to a CDN, which fails in an air-gapped or offline vault.
 */
export const D3_V7_SOURCE = d3Source;
