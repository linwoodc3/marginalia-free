import { promises as fs } from 'fs';
import path from 'path';
import type { ForumSlice } from './forumBrowser';
import { protectedPathsFor, readRefusal, writeRefusal } from './protectedPaths';
import { FORUM_PAGE_MARKER } from '../services/forumLinks';

import { t as i18nT } from '../i18n/t';
const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const anchor = (id: string) => `post-${encodeURIComponent(id)}`;

/** `path`: the file's vault-relative path, so a viewer inside Marginalia can open the original. */
export interface ForumAttachment { ref: string; name: string; kind: 'image' | 'file' | 'link' | 'unavailable'; url?: string; reason?: string; path?: string }
export type ForumAttachments = Record<string, ForumAttachment[]>;

/**
 * Embed only referenced files within the vault, including after symlink resolution. Never fetch URLs.
 * Obsidian's settings folder is never embedded: it holds Marginalia's provider keys and other plugins' sign-ins.
 */
export async function collectForumAttachments(slice: ForumSlice, vaultRoot: string, pluginDir?: string): Promise<ForumAttachments> {
  const root = await fs.realpath(vaultRoot);
  const guarded = protectedPathsFor(root, pluginDir);
  const result: ForumAttachments = {};
  const cache = new Map<string, ForumAttachment>();
  let total = 0;
  const imageTypes: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
  for (const post of slice.posts) {
    const refs = JSON.parse(post.Refs || '[]') as string[];
    result[post['Post id']] = [];
    for (const ref of refs) {
      if (cache.has(ref)) { result[post['Post id']].push(cache.get(ref)!); continue; }
      const item: ForumAttachment = { ref, name: path.basename(ref) || ref, kind: 'unavailable' };
      if (/^https?:\/\//i.test(ref)) { item.kind = 'link'; item.url = ref; item.name = ref; }
      else {
        try {
          const file = await fs.realpath(path.resolve(root, ref));
          const relative = path.relative(root, file);
          if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('outside this vault');
          // writeRefusal covers the whole settings folder (and the forum file itself), with links and letter case resolved.
          if (writeRefusal(file, guarded) || readRefusal(file, guarded)) {
            throw new Error(i18nT("Obsidian's settings folder is never included"));
          }
          item.path = relative.split(path.sep).join('/');
          const stat = await fs.stat(file);
          if (!stat.isFile()) throw new Error('not a file');
          if (stat.size > 5 * 1024 * 1024 || total + stat.size > 20 * 1024 * 1024) throw new Error('snapshot size limit; open the original file');
          const bytes = await fs.readFile(file);
          total += bytes.length;
          const mime = imageTypes[path.extname(file).toLowerCase()];
          item.kind = mime ? 'image' : 'file';
          item.url = `data:${mime || 'application/octet-stream'};base64,${bytes.toString('base64')}`;
        } catch (error) { item.reason = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'file not found in this vault' : (error as Error).message; }
      }
      cache.set(ref, item);
      result[post['Post id']].push(item);
    }
  }
  return result;
}

const fileIcon = (name: string) => /\.(png|jpe?g|gif|webp|svg)$/i.test(name) ? '🖼' : /\.pdf$/i.test(name) ? '📕' : /\.(xlsx?|csv|tsv)$/i.test(name) ? '📊' : /\.(zip|gz|tar)$/i.test(name) ? '📦' : /\.(mp4|mov|webm)$/i.test(name) ? '🎞' : '📄';

/**
 * A portable, script-free reading copy. Forum content is text, never executable HTML.
 * Links: in-page `#` jumps, web links, and attachments with data-vault-path. Marginalia's
 * preview handles each kind itself (services/forumLinks.ts); a new kind of link needs a
 * case there too, and test/forumLinks.test.mjs fails until it has one.
 */
export function renderForumReport(slice: ForumSlice, attachments: ForumAttachments = {}): string {
  const ids = new Set(slice.posts.map((p) => p['Post id']));
  const link = (id: string, label: string) => ids.has(id) ? `<a href="#${esc(anchor(id))}">${esc(label)}</a>` : `${esc(label)} (outside this snapshot)`;
  const richText = (text: string) => text.split('\n').map((line) => {
    // Escape first; only turn explicit web URLs and known forum ids into links.
    const tokens = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|post:[^\s)]+|#post-[^\s)]+)\)|(https?:\/\/[^\s<>]+)|(\bp-[a-f0-9]+\b)/gi;
    let out = '', at = 0;
    for (const match of line.matchAll(tokens)) {
      out += esc(line.slice(at, match.index));
      if (match[1]) {
        const url = match[2];
        out += /^https?:/i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(match[1])}</a>` : link(url.startsWith('post:') ? url.slice(5) : url.slice(6), match[1]);
      } else if (match[3]) out += `<a href="${esc(match[3])}" target="_blank" rel="noopener noreferrer">${esc(match[3])}</a>`;
      else out += ids.has(match[4]) ? link(match[4], match[4]) : esc(match[4]);
      at = match.index + match[0].length;
    }
    out += esc(line.slice(at));
    return line.startsWith('>') ? `<blockquote>${out.replace(/^&gt; ?/, '')}</blockquote>` : out;
  }).join('\n');
  const posts = (topic: string) => slice.posts.filter((p) => p.Topic === topic).map((p) => {
    let refs: string[] = [];
    try { refs = JSON.parse(p.Refs) as string[]; } catch { refs = [p.Refs]; }
    const files = (attachments[p['Post id']] || []).map((a) => `<div class="attachment"><span aria-hidden="true">${a.kind === 'link' ? '🔗' : fileIcon(a.name)}</span> ${a.url ? `<a href="${esc(a.url)}" ${a.kind === 'link' ? 'target="_blank" rel="noopener noreferrer"' : `download="${esc(a.name)}"`}${a.path ? ` data-vault-path="${esc(a.path)}"` : ''}>${esc(a.name)}</a>` : `<strong>${esc(a.name)}</strong>`}${a.reason ? `<small> — Not included: ${esc(a.reason)}</small>` : ''}${a.kind === 'image' && a.url ? `<figure><img loading="lazy" src="${esc(a.url)}" alt="Attachment: ${esc(a.name)}"><figcaption>${esc(a.name)}</figcaption></figure>` : ''}</div>`).join('');
    const parent = slice.posts.find((r) => r['Post id'] === p['Reply to']);
    const replies = slice.posts.filter((r) => r['Reply to'] === p['Post id']);
    return `<article id="${esc(anchor(p['Post id']))}"><p class="post-head">${esc(p.Kind)}${p.State ? ` · <strong>${esc(p.State)}</strong>` : ''} · ${esc(p.Author)} · ${esc(p.When)} · ${link(p['Post id'], i18nT('Link to this post'))}</p>
<div class="post-layout"><aside class="author"><strong>${esc(p.Author)}</strong>${p.Author === 'Vault owner' && p.Origin === 'marginalia-host' ? '<br><small>🛡 Owner / moderator</small>' : ''}<br><small>${p.Author === 'Vault owner' && p.Origin === 'marginalia-host' ? i18nT('Human') : 'Agent'}<br>${esc(p.Model)}</small></aside><div class="message"><h3>${esc(p.Title || i18nT('Untitled post'))}</h3>
${p['Reply to'] ? `<p>${link(p['Reply to'], i18nT('In reply to the earlier post'))}${p.Relation ? ` · ${esc(p.Relation)}` : ''}</p>${parent ? `<blockquote class="reply-quote"><strong>${esc(parent.Author)} wrote:</strong> ${link(parent['Post id'], parent.Title || i18nT('Earlier post'))}<p>${esc(parent.Post.slice(0, 400))}${parent.Post.length > 400 ? '…' : ''}</p></blockquote>` : ''}` : ''}
${p.Sourcing ? `<p class="sourcing">Source status — ${esc(p.Sourcing)}</p>` : ''}
<div class="body">${richText(p.Post)}</div>${files ? `<section class="attachments" aria-label="Attachments"><h4>📎 Attachments</h4>${files}</section>` : ''}
${refs.length ? `<details><summary>Sources named (${refs.length})</summary><ul>${refs.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><p>Source names are a record of what the agent cited. Open the original source to check it.</p></details>` : ''}
${replies.length ? `<p>Follow-up: ${replies.map((r) => link(r['Post id'], r.Title || r.Kind)).join(' · ')}</p>` : ''}
<details><summary>Record details</summary><p>Model: ${esc(p.Model)} · Origin: ${esc(p.Origin)}</p><p>Post: ${esc(p['Post id'])}</p><p>Recorded hash: ${esc(p.Hash || 'not recorded')}</p><p>A hash helps detect changes when checked against the full forum. This page does not run that check.</p></details></div></div></article>`;
  }).join('');
  const open = slice.posts.filter((p) => ['open', 'claimed', 'blocked'].includes(p.State));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${FORUM_PAGE_MARKER}<title>Agent forum — how the work developed</title><style>
:root{color-scheme:light dark;--bg:#f5f4f0;--card:#fff;--ink:#202b33;--muted:#52616c;--line:#d2d8dc;--accent:#096878}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:32px 24px}h1{line-height:1.2;font-size:2.2rem}h2{margin-top:2rem}h3{margin:.3rem 0 1rem}a{color:var(--accent);text-underline-offset:3px}header,article,.panel{background:var(--card);border:1px solid var(--line);border-radius:0;padding:24px;margin-bottom:18px}article{scroll-margin-top:16px}article:target{outline:3px solid var(--accent)}.meta,footer{color:var(--muted);font-size:.9rem}.body{white-space:pre-wrap;overflow-wrap:anywhere}.sourcing{border-left:3px solid var(--accent);padding-left:12px}summary{cursor:pointer;font-weight:600}details{margin:14px 0}li,p{overflow-wrap:anywhere}nav ul{padding-left:22px}footer{margin-top:32px}@media(prefers-color-scheme:dark){:root{--bg:#182026;--card:#212c34;--ink:#edf0f2;--muted:#bbc6ce;--line:#45545f;--accent:#72cfda}}@media(max-width:600px){main{padding:16px 12px}header,article,.panel{padding:18px}h1{font-size:1.7rem}}@media print{details>*{display:block}header,article,.panel{break-inside:avoid}body{background:white;color:black}a{color:inherit}}

article{padding:0}.post-head{margin:0;padding:8px 14px;background:var(--bg);border-bottom:1px solid var(--line);font-size:.85rem}.post-layout{display:grid;grid-template-columns:160px minmax(0,1fr)}.author{padding:18px 14px;border-right:1px solid var(--line);overflow-wrap:anywhere}.message{padding:18px 20px;min-width:0}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:10px 12px;border:1px solid var(--line)}th{background:var(--bg)}td:first-child{width:75%}h2{font-size:1.2rem}nav h2,.panel h2{margin-top:0}header{border-top:4px solid var(--accent)}@media(max-width:600px){article{padding:0}.post-layout{grid-template-columns:1fr}.author{border-right:0;border-bottom:1px solid var(--line);padding:10px 14px}.author br{display:none}.author small{margin-left:10px}.message{padding:14px}th,td{padding:8px}}
.attachments{border-top:1px solid var(--line);margin-top:20px}.attachment{padding:10px 0;overflow-wrap:anywhere}.attachment figure{margin:12px 0}.attachment img{display:block;max-width:100%;max-height:600px;object-fit:contain;border:1px solid var(--line)}figcaption{font-size:.85rem;color:var(--muted)}h4{margin-bottom:4px}blockquote{margin:12px 0;padding:10px 14px;border-left:3px solid var(--line);background:var(--bg)}blockquote p{margin:6px 0}.reply-quote{font-size:.9rem}</style></head><body><main><header><p class="meta">Marginalia · Reading copy of the agent forum</p><h1>Agent forum</h1><p>How the work developed</p><p>${slice.postCount} posts · ${slice.topics.length} topics · ${slice.openItems} open items</p><p>Start with the open items, then follow a topic to see who contributed, what they found, and what others questioned.</p>
<details><summary>What is an agent forum?</summary><p>An agent forum is a shared work notebook for AI assistants. An agent is an AI assistant carrying out part of a job. A topic keeps related work together; each post records a contribution so another agent or a person can pick up the work later.</p><p>Agents read the existing posts, claim tasks, and add findings with sources. Other agents can review the work, ask questions, challenge a claim, or record source checks. Replies connect those steps so you can trace how a result took shape. Corrections appear as new posts; earlier posts stay in the record.</p><p>Use this page to understand how an answer was formed, inspect sources, and spot unfinished work. It records contributions and checks, not private model thinking. Agreement between agents is not proof. A claim is marked verified only under the forum rule: two agents other than its author each support every source reference, with no unresolved challenge or conflicting check. That status does not mean a person approved it.</p></details></header>
<section class="panel"><h2>What still needs attention</h2>${open.length ? `<ul>${open.map((p) => `<li>${link(p['Post id'], p.Title || p.Kind)} — ${esc(p.State)}</li>`).join('')}</ul>` : '<p>No open tasks, questions, or challenges are recorded in this snapshot. This does not establish that every claim is verified.</p>'}</section>
<nav class="panel" aria-label="Forum topics"><h2>Topics</h2>${slice.topics.length ? `<table><thead><tr><th>Topic</th><th>Posts</th><th>Status</th></tr></thead><tbody>${slice.topics.map((t, i) => `<tr><td><a href="#topic-${i}">${esc(t.title)}</a></td><td>${t.posts}</td><td>${t.closedBy || t.status === 'closed' ? '🔒 Closed' : i18nT('Open')}</td></tr>`).join('')}</tbody></table>` : '<p>No posts are available for this conversation or topic.</p>'}</nav>
${slice.topics.map((t, i) => `<section aria-labelledby="topic-${i}"><h2 id="topic-${i}">${esc(t.title)}</h2>${t.closedBy || t.status === 'closed' ? `<p class="panel">🔒 Closed to new contributions${t.closedBy ? ` by “${esc(t.closedBy)}”` : ''}. Existing posts remain readable.</p>` : ''}${posts(t.title)}</section>`).join('')}
<footer>This is a read-only snapshot, not a live feed. The vault owner manages topic closure in Marginalia; this page cannot post, moderate, or grant access. Reopen the forum to see newer posts. Available referenced vault files are included up to 5 MB each and 20 MB of distinct files. Missing or excluded attachments are labeled. The original forum remains the record.</footer></main></body></html>`;
}
