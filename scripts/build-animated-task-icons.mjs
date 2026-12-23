/**
 * Animated versions of the task icons in assets/icons/task-icons.json.
 *
 * Each animated icon draws exactly the same lines as its still icon; the lines
 * are only split into parts so that a part (a bar, a page, a pen) can move.
 * Parts that exist only for motion (a turning page, ink) carry tm-extra and are
 * invisible when nothing is animating.
 *
 * Writes:
 *   assets/icons/task-icons-animated.json   bundled into Marginalia
 *   styles.css (generated block)             motion, only while a step is running
 *   assets/icons/animated/                   portable library: CSS, SVGs, catalogue
 *
 * node scripts/build-animated-task-icons.mjs            regenerate everything
 * node scripts/build-animated-task-icons.mjs --check    exit 1 if anything is out of date
 */
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const still = JSON.parse(await readFile(path.join(root, 'assets/icons/task-icons.json'), 'utf8'));

// ---- shape helpers -------------------------------------------------------
const attrs = (cls, extra = '') => (cls ? ` class="${cls}"` : '') + extra;
const p = (d, cls) => `<path${attrs(cls)} d="${d}"/>`;
const dr = (d, cls = '') => `<path${attrs(`tm-draw ${cls}`.trim(), ' pathLength="1"')} d="${d}"/>`;
const r = (x, y, w, h, rx = 1, cls) => `<rect${attrs(cls)} x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const c = (x, y, radius, cls) => `<circle${attrs(cls)} cx="${x}" cy="${y}" r="${radius}"/>`;
const g = (cls, ...parts) => `<g class="${cls}">${parts.join('')}</g>`;
const extra = (cls, shape) => shape.replace(/^<(\w+)/, `<$1 class="tm-extra ${cls}"`);

const file = p('M14 2H5v20h14V7zM14 2v5h5');
const book = p('M12 5C8 2 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-2-1-6-2-10 1zM12 5v16');
const leaf = extra('tm-leaf', p('M12 5c3-3 6-3 9-1.5v14.5c-3-1-6-.5-9 2'));
const grid = 'M9 3v18M15 3v18';
const sheetRows = (cls = 'tm-glow') => r(3, 3, 18, 18) + p('M3 8h18', `${cls}`) + p('M3 13h18', `${cls} tm-d1`) + p('M3 17h18', `${cls} tm-d2`) + p(grid);
const sheet = r(3, 3, 18, 18) + p('M3 8h18M3 13h18M3 17h18M9 3v18M15 3v18');
const mailBox = r(2, 5, 20, 14, 2);
const flap = (cls = 'tm-flap') => p('m2 6 10 7L22 6', cls);
const calFrame = r(3, 5, 18, 16, 2) + p('M3 10h18');
const calRings = (cls = '') => p('M7 2v6', cls) + p('M17 2v6', cls ? `${cls} tm-d1` : '');
const calendar = calFrame + calRings();
const heads = (cls = 'tm-up') => c(8, 7, 3, cls) + c(17, 8, 2, `${cls} tm-d1`);
const bodies = p('M2 21v-3a6 6 0 0 1 12 0v3M16 14a5 5 0 0 1 6 5v2');
const people = c(8, 7, 3) + c(17, 8, 2) + bodies;
const axis = p('M3 2v19h19');
const bubble = p('M3 3h18v14H8l-5 4z');
const msgLines = (cls = 'tm-type') => p('M7 7h10', cls) + p('M7 11h7', `${cls} tm-d1`);
const shield = p('m12 2 9 4v6c0 5-5 8-9 10-4-2-9-5-9-10V6z');
const check = (cls = '') => dr('m6 12 4 4 8-8', cls);
const nodes = (cls = 'tm-pulse') => c(5, 5, 2, cls) + c(19, 5, 2, `${cls} tm-d1`) + c(12, 19, 2, `${cls} tm-d2`) + p('m7 5 10 0M6 7l5 10M18 7l-5 10');
const pencilShape = p('m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4');
const write = extra('tm-ink', '<path pathLength="1" d="M3 22.5q1.5-1.5 3 0t3 0"/>') + g('tm-pen', pencilShape);
const lens = g('tm-sweep', c(10, 10, 7), p('m15 15 7 7'));
const slide = r(2, 3, 20, 14) + p('M12 17v5M7 22l5-5 5 5');
const folderShape = p('M2 6h7l2-3h10v18H2z');
const bang = (cls = 'tm-blink') => p('M12 8v6M12 18h.01', cls);
const lines3 = (a, b, cc, cls = 'tm-glow') => p(a, cls) + p(b, `${cls} tm-d1`) + p(cc, `${cls} tm-d2`);

// id: [motion (plain words), shapes]
const A = {
  // Read and retrieve
  'book-open': ['A page turns', book + leaf],
  'file-text': ['Lines light up as they are read', file + lines3('M7 11h8', 'M7 15h8', 'M7 18h5')],
  'file-search': ['The lens sweeps the page', file + g('tm-sweep', c(11, 13, 3), p('m13 15 3 3'))],
  folder: ['The folder lifts open', folderShape + p('M2 8h19', 'tm-up')],
  'folder-search': ['The lens sweeps the folder', folderShape + p('M2 8h19') + g('tm-sweep', c(11, 14, 3), p('m13 16 4 4'))],
  library: ['Books are pulled one by one', r(2, 4, 5, 17, 1, 'tm-up') + r(9, 4, 5, 17, 1, 'tm-up tm-d1') + p('m17 4 5 16-4 1-5-16z', 'tm-up tm-d2')],
  attachment: ['The clip swings', g('tm-swing', p('m8 16 9-9a3 3 0 0 0-4-4L4 12a5 5 0 0 0 7 7l9-9M7 14l7-7'))],
  image: ['The sun rises', r(2, 3, 20, 18) + c(8, 8, 2, 'tm-up') + p('m3 18 6-6 4 4 4-6 5 7')],
  scan: ['The scan line moves down the page', p('M2 8V2h6M16 2h6v6M22 16v6h-6M8 22H2v-6') + p('M6 12h12', 'tm-scan')],
  archive: ['The zipper teeth light up in turn', file + lines3('M10 3v2', 'M10 7v2', 'M10 11v2') + p('M10 16h3v3h-3z')],
  link: ['The links pull apart and rejoin', p('m9 15 6-6') + p('M8 11l-3 3a4 4 0 0 0 6 6l3-3', 'tm-link-a') + p('M10 7l3-3a4 4 0 0 1 6 6l-3 3', 'tm-link-b')],
  source: ['Lines light up on both pages', book + p('M5 7h4', 'tm-glow') + p('M15 7h4', 'tm-glow tm-d1') + p('M5 11h4', 'tm-glow tm-d2') + p('M15 11h4', 'tm-glow tm-d3')],
  // Write and revise
  pencil: ['The pencil writes', write],
  draft: ['Lines are written in', file + p('M7 11h8', 'tm-type') + p('M7 15h5', 'tm-type tm-d1') + p('m15 19 3-3 3 3', 'tm-up')],
  patch: ['Lines are rewritten', g('tm-jot', pencilShape) + p('M3 4h7', 'tm-type') + p('M3 8h5', 'tm-type tm-d1')],
  save: ['The disk shutter presses down', p('M3 3h15l3 3v15H3z') + p('M7 3v6h9V3', 'tm-down') + p('M7 21v-8h10v8')],
  copy: ['A copy slides out', r(8, 8, 13, 13) + p('M16 8V3H3v13h5', 'tm-back')],
  export: ['The arrow moves out', file + p('M9 16h13m-3-3 3 3-3 3', 'tm-right')],
  import: ['The arrow moves in', file + p('M22 16H9m3-3-3 3 3 3', 'tm-left')],
  download: ['The arrow drops into the tray', p('M12 2v13m-5-5 5 5 5-5', 'tm-down') + p('M3 17v5h18v-5')],
  upload: ['The arrow lifts out of the tray', p('M12 16V3m-5 5 5-5 5 5', 'tm-up') + p('M3 17v5h18v-5')],
  convert: ['The arrows trade places', file + p('M2 10h7m-3-3 3 3-3 3', 'tm-right') + p('M22 16h-7m3-3-3 3 3 3', 'tm-left')],
  format: ['The guides light up', p('M4 3h16M12 3v18M8 21h8') + p('M3 8V3', 'tm-glow') + p('M21 8V3', 'tm-glow tm-d1')],
  template: ['The block settles into place', file + p('M7 10h8v4H7z', 'tm-pulse') + p('M7 17h3', 'tm-type') + p('M13 17h2', 'tm-type tm-d1')],
  'track-changes': ['Lines are written and marked', file + p('M7 11h5', 'tm-type') + p('M7 15h8', 'tm-type tm-d1') + p('M17 19h5M20 16v6', 'tm-pulse')],
  compare: ['Lines light up side by side', r(2, 3, 8, 18) + r(14, 3, 8, 18) + p('M5 8h2', 'tm-glow') + p('M17 8h2', 'tm-glow tm-d1') + p('M5 13h2', 'tm-glow tm-d2') + p('M17 16h2', 'tm-glow tm-d3')],
  merge: ['The branches join and move down', dr('M5 3v5c0 4 7 4 7 8v6') + dr('M19 3v5c0 4-7 4-7 8') + p('M8 18l4 4 4-4', 'tm-down')],
  undo: ['The arrow steps back', p('M3 8h11a6 6 0 0 1 0 12') + p('M3 8l5-5M3 8l5 5', 'tm-left')],
  redact: ['Bars wipe across the text', file + r(7, 10, 8, 3, 1, 'tm-wipe') + r(7, 16, 6, 2, 1, 'tm-wipe tm-d1')],
  // Analyze and visualize
  'bar-chart-2': ['The bars rise and fall', axis + p('M7 17v-5', 'tm-bar') + p('M12 17V7', 'tm-bar tm-d1') + p('M17 17V3', 'tm-bar tm-d2')],
  table: ['Rows light up in turn', sheetRows()],
  calculate: ['Keys light up as they are pressed', r(4, 2, 16, 20) + r(7, 5, 10, 4) + p('M7 13h2M8 12v2', 'tm-glow') + p('M14 13h3', 'tm-glow tm-d1') + p('M7 18h2', 'tm-glow tm-d2') + p('M14 18h3', 'tm-glow tm-d3')],
  'line-chart': ['The trend line draws', axis + dr('M6 16l5-7 5 3 5-8')],
  'scatter-chart': ['The points pulse in turn', axis + c(7, 16, 1, 'tm-pulse') + c(10, 11, 1, 'tm-pulse tm-d1') + c(16, 13, 1, 'tm-pulse tm-d2') + c(19, 6, 1, 'tm-pulse tm-d3')],
  'pie-chart': ['A slice lifts out', p('M12 2v10h10A10 10 0 0 0 12 2', 'tm-out') + p('M8 3a10 10 0 1 0 13 13H8z')],
  distribution: ['The curve draws', p('M2 21h20') + dr('M3 19c5 0 3-15 9-15s4 15 9 15')],
  filter: ['A drop falls through', p('M2 3h20l-8 9v8l-4 2V12z') + extra('tm-drip', c(12, 6, 0.6))],
  sort: ['Rows settle as the arrow moves down', p('M4 3v18m-3-3 3 3 3-3', 'tm-down') + p('M11 5h10', 'tm-type') + p('M11 11h7', 'tm-type tm-d1') + p('M11 17h4', 'tm-type tm-d2')],
  formula: ['The formula is written', dr('M17 3h-3c-3 0-4 3-4 6l-2 9c-1 3-2 4-5 3') + p('M5 10h11M15 15l6 6M21 15l-6 6')],
  pivot: ['The corner turns out', sheet + p('M18 5h4v4', 'tm-out')],
  database: ['The layers light up', '<ellipse class="tm-glow" cx="12" cy="5" rx="9" ry="3"/>' + p('M3 5v14c0 4 18 4 18 0V5') + p('M3 12c0 4 18 4 18 0', 'tm-glow tm-d1')],
  network: ['The points pulse in turn', nodes()],
  map: ['The folds light up', p('m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3z') + p('M9 2v17', 'tm-glow') + p('M15 5v17', 'tm-glow tm-d1')],
  measure: ['The marks light up in turn', p('m3 15 12-12 6 6L9 21z') + lines3('M12 6l3 3', 'M9 9l2 2', 'M6 12l3 3')],
  sensitivity: ['The sliders move', p('M5 2v20M12 2v20M19 2v20') + r(3, 6, 4, 4, 1, 'tm-slide') + r(10, 14, 4, 4, 1, 'tm-slide tm-d1') + r(17, 8, 4, 4, 1, 'tm-slide tm-d2')],
  reconcile: ['A check draws across the table', sheet + check()],
  forecast: ['The forecast blinks ahead', axis + p('M5 17l5-6 4 2') + p('M14 13l2-3', 'tm-glow') + p('M18 8l3-5', 'tm-glow tm-d1')],
  'missing-data': ['The gap pulses', sheet + c(12, 12, 3, 'tm-pulse')],
  deduplicate: ['The copy slides off and a check draws', r(3, 3, 12, 14, 1, 'tm-back') + r(9, 7, 12, 14) + check()],
  // Research and review
  search: ['The lens sweeps', lens],
  globe: ['The globe turns', c(12, 12, 10) + p('M2 12h20') + p('M12 2c-6 5-6 15 0 20 6-5 6-15 0-20z', 'tm-turn')],
  evidence: ['A check draws on the page', book + check()],
  citation: ['The quote marks bob', p('M4 6h6v7H6l-2 5', 'tm-up') + p('M14 6h6v7h-4l-2 5', 'tm-up tm-d1')],
  hypotheses: ['The two answers pulse in turn', p('M12 2v6M4 16l8-8 8 8M4 16v6M20 16v6') + c(4, 16, 2, 'tm-pulse') + c(20, 16, 2, 'tm-pulse tm-d2')],
  confidence: ['The needle moves', p('M3 19a10 10 0 1 1 18 0') + p('M12 14l6-6', 'tm-needle') + c(12, 14, 2)],
  question: ['The question mark tilts', c(12, 12, 10) + g('tm-swing', p('M9 8a3 3 0 0 1 6 1c0 3-3 2-3 5M12 18h.01'))],
  review: ['A check draws on the page', file + check()],
  verify: ['A check draws on the shield', shield + check()],
  warning: ['The mark blinks', p('m12 2 11 20H1z') + bang()],
  'cross-check': ['Two checks draw in turn', book + dr('M6 11l2 2 3-4') + dr('M15 11l2 2 3-4', 'tm-d2')],
  freshness: ['The clock hand moves', calendar + c(17, 17, 5) + p('M17 14v3l2 1', 'tm-hand-small')],
  // Communicate and collaborate
  'message-circle': ['The message is written', bubble + msgLines()],
  mail: ['The envelope flap opens', mailBox + flap()],
  'mail-write': ['The pen writes on the envelope', mailBox + flap('') + g('tm-jot', p('m14 18 5-5 3 3-5 5z'))],
  'mail-reply': ['The reply arrow moves back', mailBox + flap('') + p('M11 10H6l3-3M6 10l3 3', 'tm-left')],
  'mail-thread': ['The thread lights up', mailBox + flap('') + p('M7 2h14v2', 'tm-glow') + p('M7 22h14v-2', 'tm-glow tm-d1')],
  'mail-attachment': ['The clip swings', mailBox + flap('') + p('M16 15v5a2 2 0 0 0 4 0v-6', 'tm-swing')],
  meeting: ['People nod in turn', heads() + bodies + p('M2 23h20')],
  people: ['People nod in turn', heads() + bodies],
  delegate: ['The arrow passes work along', people + p('M10 12h6m-3-3 3 3-3 3', 'tm-right')],
  handoff: ['The package pulses', p('M2 9h7l3 3 3-3h7M2 9v10h7l3-3 3 3h7V9') + p('M8 11l8 8M16 11l-8 8', 'tm-pulse')],
  feedback: ['A check draws in the message', bubble + p('M7 7h10M7 11h7') + check()],
  coach: ['The plus pulses', people + p('M4 2h7M7 1v3', 'tm-pulse')],
  contacts: ['The tabs light up in turn', r(4, 2, 17, 20) + c(12, 8, 3) + p('M7 18a5 5 0 0 1 10 0') + lines3('M1 6h5', 'M1 12h5', 'M1 18h5')],
  // Plan and track
  'list-checks': ['Items are checked off', dr('M2 5l2 2 3-4') + p('M10 5h12') + dr('M2 13l2 2 3-4', 'tm-d1') + p('M10 13h12') + dr('M3 21h4', 'tm-d2') + p('M10 21h12')],
  calendar: ['The rings bob as pages turn', calFrame + calRings('tm-up')],
  'calendar-check': ['A check draws on the calendar', calendar + check()],
  clock: ['The minute hand moves', c(12, 12, 9) + p('M12 6v6', 'tm-hand') + p('M12 12l4 3')],
  deadline: ['The mark blinks', calendar + p('M12 13v4M12 19h.01', 'tm-blink')],
  goal: ['The rings pulse inward', c(12, 12, 9) + c(12, 12, 5, 'tm-pulse') + c(12, 12, 1, 'tm-pulse tm-d1')],
  priority: ['The flag waves', p('M5 3v19') + p('M5 3h15l-4 5 4 5H5', 'tm-wave')],
  decision: ['A check draws across the options', nodes('') + check()],
  journal: ['The plus pulses', book + p('M16 8v6M13 11h6', 'tm-pulse')],
  resume: ['The play button pulses', c(12, 12, 9) + p('M12 6v6l4 3') + p('m10 8 6 4-6 4z', 'tm-pulse')],
  check: ['The check draws', check()],
  square: ['The square breathes', r(5, 5, 14, 14, 2, 'tm-pulse')],
  pause: ['The bars light up in turn', r(5, 4, 4, 16, 1, 'tm-glow') + r(15, 4, 4, 16, 1, 'tm-glow tm-d2')],
  retry: ['The arrow circles', g('tm-spin', p('M21 9a9 9 0 1 0 0 7M21 3v6h-6'))],
  blocked: ['The bar blinks', c(12, 12, 10) + p('m5 5 14 14', 'tm-glow')],
  // Tools and access
  terminal: ['The cursor blinks', r(2, 3, 20, 18, 2) + p('m6 8 4 4-4 4') + p('M13 16h5', 'tm-blink')],
  code: ['The brackets open and close', p('m8 5-6 7 6 7', 'tm-left') + p('M16 5l6 7-6 7', 'tm-right') + p('M14 3l-4 18', 'tm-blink')],
  test: ['A bubble rises in the flask', p('M9 2h6M10 2v7L3 20c-1 2 19 2 18 0L14 9V2') + p('M7 14h10') + extra('tm-bubble', c(11, 18, 0.8))],
  film: ['The play button pulses', r(3, 3, 18, 18, 2) + p('M7 3v18M17 3v18M3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4') + p('M10 9l4 3-4 3z', 'tm-pulse')],
  wrench: ['The wrench turns', g('tm-twist', p('M20 3a6 6 0 0 0-8 8L3 20l1 1 9-9a6 6 0 0 0 8-8l-4 4-3-3z'))],
  settings: ['The sliders move', p('M4 2v20M12 2v20M20 2v20') + r(2, 5, 4, 4, 1, 'tm-slide') + r(10, 15, 4, 4, 1, 'tm-slide tm-d1') + r(18, 9, 4, 4, 1, 'tm-slide tm-d2')],
  skill: ['The spark twinkles', book + p('m7 7 1 3 3 1-3 1-1 3-1-3-3-1 3-1z', 'tm-twinkle')],
  connector: ['The plug pushes in', p('M7 2v5M17 2v5M5 7h14v5a7 7 0 0 1-14 0z', 'tm-down') + p('M12 19v3')],
  permission: ['The mark blinks', shield + p('M12 8v5M12 17h.01', 'tm-blink')],
  lock: ['The lock opens a little', r(4, 10, 16, 12) + p('M8 10V6a4 4 0 0 1 8 0v4', 'tm-up')],
  sync: ['The arrows circle', g('tm-spin', p('M3 8a9 9 0 0 1 16-3l3 3M22 2v6h-6M21 16a9 9 0 0 1-16 3l-3-3M2 22v-6h6'))],
  translate: ['The two scripts light up in turn', p('M2 4h12M8 2v2M5 4c0 6 4 9 8 11M11 4c0 6-4 9-8 11', 'tm-glow') + p('M14 22l4-11 4 11M15 18h6', 'tm-glow tm-d2')],
  sparkles: ['The spark twinkles', p('m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z', 'tm-twinkle') + p('M20 2v4M18 4h4', 'tm-blink')],
  'alert-triangle': ['The mark blinks', p('m12 2 11 20H1z') + bang()],
  // Native work formats
  word: ['The W is written', file + dr('m6 11 2 7 3-5 3 5 2-7')],
  excel: ['The cross pulses', sheet + p('m9 9 6 6M15 9l-6 6', 'tm-pulse')],
  csv: ['The commas light up in turn', sheet + lines3('M4 5h1', 'M11 5h1', 'M17 5h1')],
  powerpoint: ['Lines are written on the slide', slide + p('M6 7h12', 'tm-type') + p('M6 11h7', 'tm-type tm-d1')],
  pdf: ['The mark is drawn', file + dr('M6 18c5-12 4-12 8-1M6 18c6-4 9-4 11-2')],
  eml: ['The envelope flap opens', mailBox + flap()],
  msg: ['The badge pulses', mailBox + flap('') + c(6, 12, 3, 'tm-pulse')],
  markdown: ['The arrow moves down', file + p('M6 18v-7l3 4 3-4v7') + p('M15 11v7m-2-2 2 2 2-2', 'tm-down')],
  text: ['Lines light up as they are read', file + lines3('M7 11h8', 'M7 14h8', 'M7 17h8')],
  html: ['The tags open and close', r(2, 3, 20, 18) + p('M2 8h20') + p('M8 12l-3 3 3 3', 'tm-left') + p('M16 12l3 3-3 3', 'tm-right')],
  presentation: ['A check draws on the slide', slide + p('M6 7h12M6 11h7') + check()],
  report: ['The bars rise and fall', file + p('M7 18v-4', 'tm-bar') + p('M11 18v-7', 'tm-bar tm-d1') + p('M15 18v-5', 'tm-bar tm-d2')],
  brief: ['Lines are written in', file + p('M7 10h8', 'tm-type') + p('M7 14h8', 'tm-type tm-d1') + p('M7 18h3', 'tm-type tm-d2')],
};

const missing = Object.keys(still).filter(id => !A[id]);
const unknown = Object.keys(A).filter(id => !still[id]);
if (missing.length || unknown.length) {
  console.error(`Animated icons out of step with task-icons.json. Missing: ${missing.join(', ') || 'none'}. Unknown: ${unknown.join(', ') || 'none'}.`);
  process.exit(1);
}

// ---- motion CSS ------------------------------------------------------------
// LIVE is the context in which parts move. The portable library uses .tm-live;
// Marginalia adds its running status line and running step rows.
const motionCss = LIVE => {
  const L = sel => sel.split(',').map(s => `${LIVE} ${s.trim()}`).join(',');
  return `/* Generated by scripts/build-animated-task-icons.mjs. Do not edit by hand. */
.tm-extra{opacity:0}
${L('*')}{transform-box:fill-box;transform-origin:center}
${L('.tm-d1')}{animation-delay:.2s!important}${L('.tm-d2')}{animation-delay:.4s!important}${L('.tm-d3')}{animation-delay:.6s!important}
${L('.tm-bar')}{transform-origin:50% 100%;animation:tm-bar 1.8s ease-in-out infinite}
${L('.tm-leaf')}{transform-box:view-box;transform-origin:12px 12px;animation:tm-leaf 2.6s ease-in-out infinite}
${L('.tm-sweep')}{animation:tm-sweep 2.4s ease-in-out infinite}
${L('.tm-pen')}{transform-box:view-box;transform-origin:3px 21px;animation:tm-pen 2.2s ease-in-out infinite}
${L('.tm-ink')}{stroke-dasharray:1;animation:tm-ink 2.2s ease-in-out infinite}
${L('.tm-draw')}{stroke-dasharray:1;animation:tm-draw 2.4s ease-out infinite}
${L('.tm-type')}{transform-origin:0 50%;animation:tm-type 2.2s ease-in-out infinite}
${L('.tm-glow')}{animation:tm-glow 1.8s ease-in-out infinite}
${L('.tm-pulse')}{animation:tm-pulse 1.8s ease-in-out infinite}
${L('.tm-blink')}{animation:tm-blink 1.2s steps(1) infinite}
${L('.tm-up')}{animation:tm-up 1.6s ease-in-out infinite}
${L('.tm-down')}{animation:tm-down 1.6s ease-in-out infinite}
${L('.tm-left')}{animation:tm-left 1.6s ease-in-out infinite}
${L('.tm-right')}{animation:tm-right 1.6s ease-in-out infinite}
${L('.tm-back')}{animation:tm-back 2s ease-in-out infinite}
${L('.tm-out')}{animation:tm-out 2s ease-in-out infinite}
${L('.tm-flap')}{transform-origin:50% 0;animation:tm-flap 2s ease-in-out infinite}
${L('.tm-swing')}{animation:tm-swing 2s ease-in-out infinite}
${L('.tm-jot')}{animation:tm-jot 1.1s ease-in-out infinite}
${L('.tm-twist')}{animation:tm-twist 1.8s ease-in-out infinite}
${L('.tm-turn')}{animation:tm-turn 2.4s ease-in-out infinite}
${L('.tm-wave')}{transform-origin:0 50%;animation:tm-wave 1.6s ease-in-out infinite}
${L('.tm-wipe')}{transform-origin:0 50%;animation:tm-wipe 2.2s ease-in-out infinite}
${L('.tm-slide')}{animation:tm-slide 2s ease-in-out infinite}
${L('.tm-scan')}{animation:tm-scan 2.4s ease-in-out infinite}
${L('.tm-twinkle')}{animation:tm-twinkle 2s ease-in-out infinite}
${L('.tm-link-a')}{animation:tm-link-a 2s ease-in-out infinite}
${L('.tm-link-b')}{animation:tm-link-b 2s ease-in-out infinite}
${L('.tm-spin')}{transform-box:view-box;transform-origin:12px 12px;animation:tm-spin 3s linear infinite}
${L('.tm-hand')}{transform-box:view-box;transform-origin:12px 12px;animation:tm-spin 4s linear infinite}
${L('.tm-hand-small')}{transform-box:view-box;transform-origin:17px 17px;animation:tm-spin 4s linear infinite}
${L('.tm-needle')}{transform-box:view-box;transform-origin:12px 14px;animation:tm-needle 2.4s ease-in-out infinite}
${L('.tm-drip')}{animation:tm-drip 1.8s ease-in infinite}
${L('.tm-bubble')}{animation:tm-bubble 2s ease-out infinite}
@keyframes tm-bar{50%{transform:scaleY(.5)}}
@keyframes tm-leaf{0%{transform:scaleX(1);opacity:0}12%{opacity:.9}55%{transform:scaleX(-1);opacity:.9}70%,100%{transform:scaleX(-1);opacity:0}}
@keyframes tm-sweep{0%,100%{transform:translate(-2px,1px) rotate(-6deg)}50%{transform:translate(2px,-1px) rotate(6deg)}}
@keyframes tm-pen{0%,100%{transform:scale(.8)}15%{transform:translate(1.5px,-1px) scale(.8)}30%{transform:translate(3px,0) scale(.8)}45%{transform:translate(4.5px,-1px) scale(.8)}60%,80%{transform:translate(6px,0) scale(.8)}}
@keyframes tm-ink{0%{stroke-dashoffset:1;opacity:1}60%,80%{stroke-dashoffset:0;opacity:1}95%,100%{stroke-dashoffset:0;opacity:0}}
@keyframes tm-draw{0%{stroke-dashoffset:1}55%,100%{stroke-dashoffset:0}}
@keyframes tm-type{0%{transform:scaleX(.15)}45%,100%{transform:scaleX(1)}}
@keyframes tm-glow{50%{opacity:.35}}
@keyframes tm-pulse{50%{transform:scale(.8)}}
@keyframes tm-blink{50%{opacity:.2}}
@keyframes tm-up{50%{transform:translateY(-1.5px)}}
@keyframes tm-down{50%{transform:translateY(1.5px)}}
@keyframes tm-left{50%{transform:translateX(-1.5px)}}
@keyframes tm-right{50%{transform:translateX(1.5px)}}
@keyframes tm-back{50%{transform:translate(-1.5px,-1.5px)}}
@keyframes tm-out{50%{transform:translate(1.2px,-1.2px)}}
@keyframes tm-flap{50%{transform:scaleY(.35)}}
@keyframes tm-swing{25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}
@keyframes tm-jot{25%{transform:translate(1px,-1px) rotate(-6deg)}50%{transform:translate(-.5px,.5px) rotate(3deg)}75%{transform:translate(1px,0) rotate(-4deg)}}
@keyframes tm-twist{35%{transform:rotate(-20deg)}70%{transform:rotate(5deg)}}
@keyframes tm-turn{50%{transform:scaleX(.2)}}
@keyframes tm-wave{50%{transform:scaleX(.85) skewY(3deg)}}
@keyframes tm-wipe{0%{transform:scaleX(.15)}50%,100%{transform:scaleX(1)}}
@keyframes tm-slide{50%{transform:translateY(-2px)}}
@keyframes tm-scan{0%,100%{transform:translateY(-6px)}50%{transform:translateY(6px)}}
@keyframes tm-twinkle{50%{transform:scale(.8) rotate(20deg)}}
@keyframes tm-link-a{50%{transform:translate(-.8px,.8px)}}
@keyframes tm-link-b{50%{transform:translate(.8px,-.8px)}}
@keyframes tm-spin{to{transform:rotate(360deg)}}
@keyframes tm-needle{0%,100%{transform:rotate(-25deg)}50%{transform:rotate(15deg)}}
@keyframes tm-drip{0%{transform:translateY(0);opacity:0}20%{opacity:1}90%{transform:translateY(13px);opacity:1}100%{transform:translateY(13px);opacity:0}}
@keyframes tm-bubble{0%{transform:translateY(0);opacity:0}25%{opacity:1}100%{transform:translateY(-6px);opacity:0}}
@media (prefers-reduced-motion: reduce){${L('*')}{animation:none!important}}
`;
};

const MARGINALIA_LIVE = ':is(.tm-live, .marginalia-chat-tool-disclosure-toggle.is-running .marginalia-chat-activity-icon, .marginalia-chat-tool-header.is-running .marginalia-chat-task-icon)';
const PORTABLE_LIVE = '.tm-live';

const open = label => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><title>${label}</title>`;
const runtime = {};
for (const [id, entry] of Object.entries(still)) {
  runtime[id] = { label: entry.label, group: entry.group, motion: A[id][0], svg: `${open(entry.label)}${A[id][1]}</svg>` };
}

// ---- outputs -----------------------------------------------------------------
const outputs = new Map();
const json = JSON.stringify(runtime, null, 2) + '\n';
outputs.set('assets/icons/task-icons-animated.json', json);

const BEGIN = '/* BEGIN animated task icons (generated by scripts/build-animated-task-icons.mjs) */';
const END = '/* END animated task icons */';
const stylesPath = path.join(root, 'styles.css');
const styles = await readFile(stylesPath, 'utf8');
const block = `${BEGIN}\n${motionCss(MARGINALIA_LIVE)}${END}`;
const at = styles.indexOf(BEGIN), to = styles.indexOf(END);
outputs.set('styles.css', at >= 0 && to > at ? styles.slice(0, at) + block + styles.slice(to + END.length) : `${styles.replace(/\n*$/, '\n')}\n${block}\n`);

const lib = 'assets/icons/animated';
const portableCss = motionCss(PORTABLE_LIVE);
outputs.set(`${lib}/task-icon-motion.css`, portableCss);
outputs.set(`${lib}/manifest.json`, json);
// A standalone file animates on its own: it carries the CSS and is its own live context.
// Each file keeps only the rules and keyframes for the parts it has.
const cssLines = portableCss.split('\n').slice(1).filter(Boolean);
const standaloneCss = svgText => {
  const used = new Set(svgText.match(/tm-[a-z0-9-]+/g));
  const rules = cssLines.filter(line => !line.startsWith('@keyframes') && (!/\.tm-[a-z]/.test(line.replace(/\.tm-live/g, '')) || [...line.matchAll(/\.(tm-[a-z0-9-]+)/g)].some(m => m[1] !== 'tm-live' && used.has(m[1]))));
  const frames = new Set(rules.join('').match(/animation:(tm-[a-z0-9-]+)/g)?.map(m => m.slice(10)));
  return [...rules, ...cssLines.filter(line => frames.has(/^@keyframes (tm-[a-z0-9-]+)/.exec(line)?.[1]))].join('');
};
for (const [id, entry] of Object.entries(runtime)) {
  outputs.set(`${lib}/svg/${id}.svg`, entry.svg.replace('<svg ', '<svg class="tm-live" ').replace('</title>', `</title><style>${standaloneCss(entry.svg)}</style>`) + '\n');
}
const count = Object.keys(runtime).length;
outputs.set(`${lib}/README.md`, `# Marginalia animated task icons

${count} animated versions of Marginalia's task icons. Each one draws the same lines as its still icon in \`../task-icons.json\`, split into parts so that a part can move: the bars of a chart rise and fall, a book's page turns, a lens sweeps, a pencil writes. The motions are small and loop every 1 to 4 seconds.

## What is here

| File | Use |
|---|---|
| \`task-icon-motion.css\` | The motion styles. Parts move only inside an element with the class \`tm-live\`. |
| \`manifest.json\` | Every icon: label, group, a plain description of its motion, and its SVG. |
| \`svg/<name>.svg\` | One standalone file per icon. It carries its own styles and always moves. |
| \`index.html\` | A catalogue of all ${count} icons, with a switch to show them still or moving. |

## How to use it

1. Inline the SVG from \`manifest.json\` so it takes the text colour (\`currentColor\`).
2. Load \`task-icon-motion.css\`.
3. Add \`tm-live\` to the icon or a parent while the work it stands for is running. Remove it when the work ends: the icon settles back to its still drawing.

With no \`tm-live\`, an icon looks exactly like its still version. Parts that exist only for motion, such as the turning page, are hidden. If the computer's Reduce Motion setting is on, nothing moves.

Decorative icons need \`aria-hidden="true"\`. An icon-only button needs an accessible label for its action.

## In Marginalia

Marginalia bundles \`../task-icons-animated.json\` and the same motion styles, between generated markers in \`styles.css\`. There, an icon moves while its step is running in the chat: in the status line and in a running step row. Finished steps and saved history stay still.

## Rebuild

From the Marginalia folder, run \`node scripts/build-animated-task-icons.mjs\`. That rewrites this folder, \`../task-icons-animated.json\` and the block in \`styles.css\`. Add \`--check\` to test that they are up to date without writing anything. The shapes and motions are defined in that script. A new still icon in \`task-icons.json\` must get an animated version there, or the build stops.
`);
const cards = Object.entries(runtime).map(([id, e]) => `<article data-search="${id} ${e.label.toLowerCase()} ${e.group.toLowerCase()} ${e.motion.toLowerCase()}"><div class="icon">${e.svg.replace(/<title>.*?<\/title>/, '').replace('<svg ', '<svg aria-hidden="true" ')}</div><strong>${e.label}</strong><span>${e.motion}</span><small>${e.group} · <a href="svg/${id}.svg">${id}.svg</a></small></article>`).join('\n');
outputs.set(`${lib}/index.html`, `<!doctype html>
<html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Marginalia animated task icons</title>
<link rel="stylesheet" href="task-icon-motion.css">
<style>
:root{color-scheme:light dark}body{max-width:1160px;margin:32px auto;padding:0 20px;font:15px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}
header{display:flex;align-items:center;flex-wrap:wrap;gap:12px}h1{flex:1;margin:0}p{opacity:.75}
button,input{font:inherit;min-height:40px;padding:6px 12px;border:1px solid GrayText;border-radius:6px;background:Canvas;color:CanvasText}
input{width:min(100%,360px);box-sizing:border-box}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin-top:16px}
article{display:flex;flex-direction:column;gap:4px;padding:16px;border:1px solid color-mix(in srgb,CanvasText 15%,Canvas);border-radius:8px}article[hidden]{display:none}
.icon{display:flex;gap:14px;align-items:center;margin-bottom:6px}.icon svg{width:40px;height:40px}
span{font-size:13px;opacity:.8}small{font-size:12px;opacity:.7}a{color:inherit}
</style>
<header><h1>Marginalia animated task icons</h1><button id="motion" aria-pressed="true">Show still</button><button id="theme">Switch theme</button></header>
<p>${count} icons. Each moves only while its work is running; here they all move so you can see them. If your computer's Reduce Motion setting is on, nothing moves.</p>
<input id="search" type="search" aria-label="Find an icon" placeholder="Find a task, format or motion…">
<p id="count" role="status" aria-live="polite">${count} icons</p>
<main class="tm-live">
${cards}
</main>
<script>
const cards=[...document.querySelectorAll('article')],main=document.querySelector('main'),motion=document.querySelector('#motion');
document.querySelector('#search').oninput=e=>{let n=0;for(const c of cards){c.hidden=!c.dataset.search.includes(e.target.value.toLowerCase());if(!c.hidden)n++}document.querySelector('#count').textContent=n+' icons'};
motion.onclick=()=>{const live=main.classList.toggle('tm-live');motion.textContent=live?'Show still':'Show moving';motion.setAttribute('aria-pressed',String(live))};
document.querySelector('#theme').onclick=()=>{const s=document.documentElement.style;s.colorScheme=s.colorScheme==='light'?'dark':'light'};
</script>
</html>
`);

let stale = [];
for (const [rel, text] of outputs) {
  const target = path.join(root, rel);
  const current = await readFile(target, 'utf8').catch(() => null);
  if (current === text) continue;
  if (checkOnly) { stale.push(rel); continue; }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text);
}
// Remove SVGs for icons that no longer exist.
const svgDir = path.join(root, lib, 'svg');
const leftover = (await readdir(svgDir).catch(() => [])).filter(f => f.endsWith('.svg') && !runtime[f.slice(0, -4)]);
if (checkOnly) stale.push(...leftover.map(f => `${lib}/svg/${f}`));
else for (const f of leftover) await rm(path.join(svgDir, f));
if (checkOnly && stale.length) {
  console.error(`Out of date: ${stale.slice(0, 8).join(', ')}${stale.length > 8 ? ` and ${stale.length - 8} more` : ''}. Run node scripts/build-animated-task-icons.mjs`);
  process.exitCode = 1;
} else console.log(checkOnly ? `Animated task icons are up to date (${count}).` : `Wrote ${count} animated task icons.`);
