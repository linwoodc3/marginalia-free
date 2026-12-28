import { t as i18nT } from '../i18n/t';
/**
 * Makes a folder structure something Obsidian can show: a Bases file (a table of what is in the
 * folders), a map note in each folder that links to its files and subfolders (so Graph view draws the
 * folder tree), and a treemap picture for the plan preview. Nothing here changes an existing file.
 */

const MAX_LINKS = 1500;
const yamlQuote = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const stem = (n: string) => (n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : n);
const ext = (n: string) => (n.includes('.') ? n.slice(n.lastIndexOf('.') + 1).toLowerCase() : '');

/** A folder expression for a Bases filter. */
const inFolder = (folder: string) => `'file.inFolder("${folder.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/'/g, "''")}")'`;

/** A Bases file listing everything in the given folders (the whole vault when none are given). */
export function folderBaseContent(args: { title: string; folders: string[] }): string {
  const folders = [...new Set(args.folders.filter(Boolean))].sort();
  const filter = folders.length === 0 ? [] : folders.length === 1
    ? ['filters:', '  and:', `    - ${inFolder(folders[0])}`]
    : ['filters:', '  or:', ...folders.map((f) => `    - ${inFolder(f)}`)];
  return [
    ...filter,
    'views:',
    '  - type: table',
    `    name: ${yamlQuote(args.title)}`,
    '    order:',
    '      - file.name',
    '      - file.ext',
    '      - file.folder',
    '      - file.size',
    '      - file.mtime',
    '  - type: table',
    `    name: ${yamlQuote(i18nT('By folder'))}`,
    '    groupBy:',
    '      property: file.folder',
    '      direction: ASC',
    '    order:',
    '      - file.name',
    '      - file.ext',
    '      - file.mtime',
    '',
  ].join('\n');
}

export interface MapFile { path: string; content: string; kind: 'map' | 'base' }

const isMapName = (name: string) => / map\.md$/i.test(name);
const mapPathFor = (folder: string, rootLabel: string) => `${folder ? `${folder}/` : ''}${(folder ? baseOf(folder) : rootLabel)} map.md`;

/**
 * One map note per folder that holds at least one file: it links to each file and to the map of each
 * subfolder, and back to its parent. Links carry the full path, so equal names in different folders
 * stay separate. Files under a dot folder, other maps and Base files are left out.
 */
export function folderMapNotes(paths: string[], args: { root: string; rootLabel: string; today: string }): MapFile[] {
  const root = args.root.replace(/\/+$/, '');
  const inside = (p: string) => (!root || p === root || p.startsWith(`${root}/`));
  const files = paths.filter((p) => inside(p) && !p.split('/').some((s) => s.startsWith('.')) && !isMapName(p) && ext(p) !== 'base');
  const byFolder = new Map<string, string[]>();
  const folders = new Set<string>([root]);
  for (const p of files) {
    const d = dirOf(p);
    byFolder.set(d, [...(byFolder.get(d) ?? []), p]);
    for (let f = d; f.length > root.length; f = dirOf(f)) folders.add(f);
  }
  const children = new Map<string, string[]>();
  for (const f of folders) if (f !== root) children.set(dirOf(f), [...(children.get(dirOf(f)) ?? []), f]);
  const label = (f: string) => (f ? baseOf(f) : args.rootLabel);
  const link = (path: string, text: string) => `[[${path.replace(/\.md$/i, '')}|${text.replace(/[\]|]/g, '')}]]`;
  const out: MapFile[] = [];
  for (const folder of [...folders].sort()) {
    const direct = (byFolder.get(folder) ?? []).sort((a, b) => a.localeCompare(b));
    const subs = (children.get(folder) ?? []).sort();
    if (!direct.length && !subs.length) continue;
    const lines = ['---', 'type: folder-map', `generated: ${args.today}`, '---', '', `# ${label(folder)}`, ''];
    if (folder !== root) lines.push(`${i18nT('Up')}: ${link(mapPathFor(dirOf(folder), args.rootLabel), label(dirOf(folder)))}`, '');
    if (subs.length) lines.push(`## ${i18nT('Folders')}`, '', ...subs.map((s) => `- ${link(mapPathFor(s, args.rootLabel), label(s))}`), '');
    if (direct.length) {
      const shown = direct.slice(0, MAX_LINKS);
      lines.push(`## ${i18nT('Files')}`, '', ...shown.map((p) => `- ${ext(p) === 'md' ? link(p, stem(baseOf(p))) : link(p, baseOf(p))}`));
      if (direct.length > shown.length) lines.push('', i18nT('…and {0} more in this folder.', direct.length - shown.length));
    }
    out.push({ path: mapPathFor(folder, args.rootLabel), content: `${lines.join('\n')}\n`, kind: 'map' });
  }
  return out;
}

// ---------- the picture ----------

export interface TreeNode { name: string; path: string; count: number; children: TreeNode[] }

/** Folder paths with note counts → a tree whose counts include everything below. */
export function buildFolderTree(counts: Map<string, number>, rootLabel: string): TreeNode {
  const root: TreeNode = { name: rootLabel, path: '', count: 0, children: [] };
  const find = (path: string): TreeNode => {
    if (!path) return root;
    const parent = find(dirOf(path));
    let n = parent.children.find((c) => c.path === path);
    if (!n) { n = { name: baseOf(path), path, count: 0, children: [] }; parent.children.push(n); }
    return n;
  };
  for (const [folder, count] of counts) {
    if (count <= 0) continue;
    find(folder);
    for (let f = folder; ; f = dirOf(f)) { find(f).count += count; if (!f) break; }
  }
  const sort = (n: TreeNode) => { n.children.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)); n.children.forEach(sort); };
  sort(root);
  return root;
}

export interface Tile { x: number; y: number; w: number; h: number; name: string; count: number; depth: number; top: number }

/**
 * Slice-and-dice treemap: each top-level folder gets area in proportion to its notes, and its
 * subfolders fill that area. Folders deeper than `maxDepth`, and the long tail, are folded into
 * their parent so the picture stays readable.
 */
export function treemapTiles(root: TreeNode, width: number, height: number, maxDepth = 2, maxTiles = 24): Tile[] {
  const tiles: Tile[] = [];
  const place = (nodes: TreeNode[], x: number, y: number, w: number, h: number, depth: number, top: number, horizontal: boolean) => {
    const total = nodes.reduce((s, n) => s + n.count, 0);
    if (!total || w < 1 || h < 1) return;
    let offset = 0;
    nodes.forEach((n, i) => {
      const share = n.count / total;
      const nx = horizontal ? x + offset * w : x, ny = horizontal ? y : y + offset * h;
      const nw = horizontal ? share * w : w, nh = horizontal ? h : share * h;
      offset += share;
      const t = depth === 0 ? i : top;
      const pad = depth === 0 ? 0 : 1.5;
      tiles.push({ x: nx + pad, y: ny + pad, w: Math.max(0, nw - pad * 2), h: Math.max(0, nh - pad * 2), name: n.name, count: n.count, depth, top: t });
      if (depth < maxDepth && n.children.length && nw > 60 && nh > 40) place(n.children, nx + 4, ny + 18, nw - 8, nh - 22, depth + 1, t, !horizontal);
    });
  };
  let top = root.children;
  if (top.length > maxTiles) { const rest = top.slice(maxTiles - 1); top = [...top.slice(0, maxTiles - 1), { name: i18nT('Other folders'), path: '', count: rest.reduce((s, n) => s + n.count, 0), children: [] }]; }
  place(top, 0, 0, width, height, 0, 0, true);
  return tiles;
}
