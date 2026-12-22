/** Layered miniature interfaces inspired by the supplied reference. No remote assets or animation library. */
export type WorkStarterArt = 'summary' | 'word' | 'slides' | 'sheet' | 'chart' | 'dashboard' | 'movie';

export function renderWorkStarterArt(container: HTMLElement, kind: WorkStarterArt, options: { autoplay?: boolean } = {}): HTMLElement {
  const scene = container.createSpan({ cls: `marginalia-starter-art is-${kind}${options.autoplay ? ' is-autoplay' : ''}`, attr: { 'aria-hidden': 'true' } });
  const part = (parent: HTMLElement, cls: string, text?: string) => parent.createSpan({ cls, ...(text === undefined ? {} : { text }) });
  const line = (parent: HTMLElement, index: number, short = false) => {
    const el = part(parent, `art-line art-line-${index}${short ? ' is-short' : ''}`);
    el.setAttr('data-motion-part', `${kind}-line-${index}`);
    return el;
  };
  const pointer = () => {
    const cursor = part(scene, 'art-cursor');
    cursor.setAttr('data-motion-part', `${kind}-cursor`);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 20');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', 'M2 2v14l4-4 4 6 3-2-4-6h6z');
    svg.appendChild(path); cursor.appendChild(svg);
    part(cursor, 'art-cursor-tag', 'M');
  };
  if (kind === 'word' || kind === 'summary') {
    if (kind === 'summary') part(scene, 'art-paper art-paper-behind');
    const paper = part(scene, 'art-paper');
    part(paper, 'art-doc-head');
    part(paper, 'art-doc-cap', kind === 'word' ? 'A' : '≡');
    for (let i = 0; i < 4; i++) line(paper, i, i === 3);
    const check = part(paper, 'art-check-row');
    part(check, 'art-check', '✓'); part(check, 'art-check-line');
    part(paper, 'art-caret');
    const comment = part(scene, 'art-comment');
    part(comment, 'art-comment-dot'); part(comment, 'art-comment-line'); part(comment, 'art-comment-done', '✓');
    pointer();
  } else if (kind === 'slides') {
    const thumbs = part(scene, 'art-thumbnails');
    for (let i = 0; i < 3; i++) { const thumb = part(thumbs, `art-thumbnail art-thumbnail-${i}`); part(thumb, 'art-thumbnail-line'); }
    const slide = part(scene, 'art-slide');
    part(slide, 'art-slide-head');
    const bars = part(slide, 'art-bars');
    for (let i = 0; i < 3; i++) part(bars, `art-bar art-bar-${i}`);
    part(slide, 'art-slide-caption'); pointer();
  } else if (kind === 'sheet') {
    const sheet = part(scene, 'art-window art-sheet');
    part(sheet, 'art-window-toolbar'); part(sheet, 'art-formula', 'ƒx');
    const grid = part(sheet, 'art-sheet-grid');
    for (let i = 0; i < 12; i++) part(grid, `art-sheet-cell art-sheet-cell-${i}`);
    part(sheet, 'art-cell-selection'); pointer();
  } else if (kind === 'movie') {
    const movie = part(scene, 'art-window art-movie');
    part(movie, 'art-film-holes art-film-top'); part(movie, 'art-film-holes art-film-bottom');
    const frame = part(movie, 'art-movie-frame'); part(frame, 'art-movie-title');
    part(frame, 'art-play', '▶');
    const timeline = part(scene, 'art-timeline');
    for (let i = 0; i < 4; i++) part(timeline, `art-timeline-scene art-timeline-scene-${i}`);
    part(timeline, 'art-playhead'); pointer();
  } else {
    const chart = part(scene, `art-window art-chart${kind === 'dashboard' ? ' art-dashboard' : ''}`);
    part(chart, 'art-window-toolbar');
    if (kind === 'dashboard') {
      const metrics = part(chart, 'art-metrics');
      part(metrics, 'art-metric'); part(metrics, 'art-metric');
    }
    const bars = part(chart, 'art-bars');
    for (let i = 0; i < 4; i++) part(bars, `art-bar art-bar-${i}`);
    const tooltip = part(scene, 'art-tooltip'); part(tooltip, 'art-tooltip-line');
    pointer();
  }
  part(scene, 'art-format-badge', ({ word: 'W', slides: 'P', sheet: 'X', summary: '≡', chart: '↗', dashboard: '▦', movie: '▶' })[kind]);
  return scene;
}
