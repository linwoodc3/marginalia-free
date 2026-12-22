import { toText } from '../../services/toText';
/**
 * The episode page (episode-format.md, docs/template-design): the story behind
 * several brag entries, possibly across fiscal years. Same grammar as the daily
 * pages: the bottom line leads; open claims to back are the questions (at most
 * two asked, the rest listed); the story, what it shows, the timeline with a
 * fiscal-year line, and the threads, recognition and entries folded below.
 * Evidence is linked, never copied; a competency is listed only with evidence.
 */
import { claimsToBack, type Claim } from './careerPlan';
import { asRecord, optArray, optStr, optStrings, plural, registerArtifactBuilder, str, todayIso, type Builder } from './artifacts';
import { doButton, esc, safeHref, shortDate, type Block } from './viz';

import { t as i18nT } from '../../i18n/t';
type Src = { label: string; href?: string };
const src = (v: unknown, f: string): Src | undefined => (typeof v === 'string' ? { label: v } : v && typeof v === 'object' ? { label: str((v as Record<string, unknown>).label, `${f}.label`), href: optStr((v as Record<string, unknown>).href) } : undefined);
const link = (s: Src | undefined) => (!s ? '' : safeHref(s.href) ? `<a href="${esc(safeHref(s.href)!)}" data-kw-open>${esc(s.label)}</a>` : esc(s.label));
/** Fiscal year named by the calendar year it ends in; starts in `start` month (default October). */
export const fiscalYear = (iso: string, start = 10) => `FY${Number(iso.slice(0, 4)) + (start > 1 && Number(iso.slice(5, 7)) >= start ? 1 : 0)}`;
const STRENGTH = ['shown', 'partly', 'to confirm', 'supports'];

const episode: Builder = {
  label: 'Episode',
  task: 'draft',
  build(data) {
    const today = optStr(data.today) ?? todayIso();
    const fyStart = Number(data.fiscal_year_start ?? 10) || 10;
    const id = str(data.id, 'data.id');
    const title = str(data.title, 'data.title');
    const story = data.story && typeof data.story === 'object' ? asRecord(data.story, 'data.story') : {};
    const shape = optStr(story.shape)?.toUpperCase() === 'SAFI' ? 'SAFI' : 'STAR';
    const parts = (shape === 'STAR' ? ['situation', 'task', 'action', 'result'] : ['situation', 'action', 'frequency', 'impact']).map((k) => [k, optStr(story[k] ?? (k === 'impact' ? story.result : undefined))] as const);
    const listed: Claim[] = optArray(data.claims, 'data.claims').map((raw, i) => { const r = asRecord(raw, `data.claims[${i}]`); return { claim: str(r.claim, `data.claims[${i}].claim`), needs: optStr(r.needs) ?? 'a source, or softer wording', ...(optStr(r.answer) ? { answer: optStr(r.answer) } : {}) }; });
    const claims = claimsToBack(parts.map(([, v]) => v ?? '').filter(Boolean), listed);
    const timeline = optArray(data.timeline, 'data.timeline').map((raw, i) => { const r = asRecord(raw, `data.timeline[${i}]`); return { date: str(r.date, `data.timeline[${i}].date`).slice(0, 10), what: str(r.what, `data.timeline[${i}].what`), source: src(r.source, `data.timeline[${i}].source`), thread: optStr(r.thread) }; }).sort((a, b) => a.date.localeCompare(b.date));
    const threads = optArray(data.threads, 'data.threads').map((raw, i) => { const r = asRecord(raw, `data.threads[${i}]`); return { id: str(r.id, `data.threads[${i}].id`), subject: str(r.subject, `data.threads[${i}].subject`), why: optStr(r.joined_because) ?? '' }; });
    const compNames = new Map(optArray(data.competencies, 'data.competencies').map((c) => (typeof c === 'string' ? [c, c] : [str(asRecord(c, 'data.competencies[]').id, 'id'), optStr((c as Record<string, unknown>).name) ?? String((c as Record<string, unknown>).id)])));
    const showsAll = optArray(data.shows, 'data.shows').map((raw, i) => { const r = asRecord(raw, `data.shows[${i}]`); const strength = optStr(r.strength) ?? 'to confirm'; return { id: str(r.id, `data.shows[${i}].id`), evidence: optStr(r.evidence), source: src(r.source, `data.shows[${i}].source`), strength: STRENGTH.includes(strength) ? strength : 'to confirm' }; });
    // A competency or goal is listed only with evidence; nothing is matched on wording alone.
    const shows = showsAll.filter((x) => x.evidence);
    const recognition = optArray(data.recognition, 'data.recognition').map((raw, i) => { const r = asRecord(raw, `data.recognition[${i}]`); return { date: str(r.date, `data.recognition[${i}].date`), giver: str(r.giver, `data.recognition[${i}].giver`), quote: str(r.quote, `data.recognition[${i}].quote`), source: src(r.source, `data.recognition[${i}].source`) }; });
    const entries = optArray(data.entries, 'data.entries').map((raw, i) => { const r = asRecord(raw, `data.entries[${i}]`); return `${optStr(r.sheet) ?? i18nT('Brag sheet')} · ${optStr(r.kind) ?? i18nT('Entry')} · ${optStr(r.date) ? shortDate(String(r.date), today) : ''}`; });
    const gaps = optStrings(data.gaps, 'data.gaps');
    const years = optStrings(data.fiscal_years, 'data.fiscal_years');
    const started = optStr(data.started);
    const ended = optStr(data.ended);
    const bottom = optStr(data.bottom_line);

    const blocks: Block[] = [];
    const links = optArray(data.links, 'data.links').map((l, i) => src(l, `data.links[${i}]`)!).filter((l) => safeHref(l.href));
    if (links.length) blocks.push({ kind: 'html', html: `<p class="mv-ep-links">${links.map((l) => `<a class="mv-row-open" href="${esc(safeHref(l.href)!)}" data-kw-open>${esc(l.label)}</a>`).join(' ')}</p>` });
    // Questions: the open claims, two at a time, in the person's own words.
    if (claims.open.length) {
      blocks.push({ kind: 'html', html: `<div class="mv-daily-q">${claims.open.slice(0, 2).map((c) => `<div class="mv-q"><p class="mv-q-text">${/\?$/.test(c.claim.trim()) ? esc(c.claim) : i18nT("You wrote: \"{0}\" What shows that?", esc(c.claim))}</p><p class="muted">Needs ${esc(c.needs)}.</p><p class="mv-q-opts">${doButton(i18nT('Find the source'), { do: 'ask', prompt: i18nT("Find the source that backs this claim in episode {0}: \"{1}\"", id, c.claim) }, true)}${doButton(i18nT('Use softer wording'), { do: 'ask', prompt: i18nT("Suggest softer wording I can back for this claim in episode {0}: \"{1}\"", id, c.claim) })}${doButton(i18nT('Drop it'), { do: 'ask', prompt: i18nT("Drop this claim from episode {0}: \"{1}\"", id, c.claim) })}<span class="mv-do-fallback muted">Answer in chat: a source, a softer wording, or drop it.</span></p></div>`).join('')}${claims.open.length > 2 ? `<p class="muted">${plural(claims.open.length - 2, 'more claim')} to back, listed under the story.</p>` : ''}</div>` });
    }
    const flagged = (text: string) => (claims.open.some((c) => text.includes(c.claim) || c.claim.includes(text.trim())) ? `<span class="mv-cal-bang"><span aria-hidden="true">!</span><span class="mv-cal-sr">Claim to back: </span></span> ` : '');
    const rows = parts.filter(([, v]) => v).map(([k, v]) => `<tr><th scope="row">${k.charAt(0).toUpperCase()}${k.slice(1)}</th><td>${(v as string).split(/(?<=[.!?])\s+/).map((sn) => `${flagged(sn)}${esc(sn)}`).join(' ')}</td></tr>`).join('');
    if (rows) blocks.push({ kind: 'section', heading: i18nT('The story'), lede: `${shape === 'STAR' ? i18nT('Situation, task, action, result') : i18nT('Situation, action, frequency, impact')}. A "!" marks a claim to back before this goes to anyone.`, fold: { open: true }, blocks: [{ kind: 'html', html: `<div class="mv-scroll"><table class="mv-table wide"><tbody>${rows}</tbody></table></div>` }, ...(claims.open.length > 2 ? [{ kind: 'list' as const, items: claims.open.slice(2).map((c) => ({ text: i18nT("\"{0}\" · needs {1}", c.claim, c.needs) })) }] : [])] });
    if (shows.length || showsAll.length) {
      blocks.push({ kind: 'section', heading: i18nT('What it shows'), lede: i18nT('Competencies from your discipline’s list, then the year’s goals; each only with evidence.'), fold: { open: true },
        blocks: [{ kind: 'html', html: `<div class="mv-scroll"><table class="mv-table wide"><thead><tr><th scope="col">Competency or goal</th><th scope="col">Evidence in this episode</th><th scope="col">Strength</th></tr></thead><tbody>${shows.map((x) => `<tr><th scope="row">${esc(compNames.get(x.id) ?? x.id)}</th><td>${esc(x.evidence!)}${x.source ? ` · ${link(x.source)}` : ''}</td><td>${esc(x.strength.charAt(0).toUpperCase() + x.strength.slice(1))}</td></tr>`).join('')}</tbody></table></div>` },
          ...(showsAll.length > shows.length ? [{ kind: 'note' as const, text: `${plural(showsAll.length - shows.length, 'listing')} left out: no evidence in this episode yet.` }] : [])] });
    }
    if (timeline.length) {
      let fy = '';
      const li = timeline.map((t) => { const y = fiscalYear(t.date, fyStart); const line = fy && y !== fy ? `<li class="mv-ep-fy">${esc(fy)} ends · ${esc(y)} begins</li>` : ''; fy = y; return `${line}<li><span class="muted">${esc(shortDate(t.date, today))}</span> ${esc(t.what)}${t.source ? ` · ${link(t.source)}` : ''}${t.thread ? ` <span class="muted">· thread ${esc(t.thread)}</span>` : ''}</li>`; }).join('');
      blocks.push({ kind: 'section', heading: i18nT('Timeline'), fold: { open: true }, blocks: [{ kind: 'html', html: `<ul class="mv-tl">${li}</ul>` }] });
    }
    if (threads.length) blocks.push({ kind: 'section', heading: i18nT('Threads joined'), fold: { open: false, summary: `${threads.length} · same reply chain, same document, or a rule you set` }, blocks: [{ kind: 'html', html: `<div class="mv-scroll"><table class="mv-table wide"><thead><tr><th scope="col">Thread</th><th scope="col">Subject</th><th scope="col">Joined because</th></tr></thead><tbody>${threads.map((t) => `<tr><td>${esc(t.id)}</td><td>${esc(t.subject)}</td><td>${esc(t.why)}</td></tr>`).join('')}</tbody></table></div>` }] });
    if (recognition.length) blocks.push({ kind: 'section', heading: i18nT('Recognition'), fold: { open: false, summary: plural(recognition.length, 'note') }, blocks: [{ kind: 'html', html: `<ul class="mv-tl">${recognition.map((r) => `<li><span class="muted">${esc(shortDate(r.date, today))}</span> ${esc(r.giver)}: "${esc(r.quote)}"${r.source ? ` · ${link(r.source)}` : ''}</li>`).join('')}</ul>` }] });
    if (entries.length) blocks.push({ kind: 'section', heading: i18nT('Brag entries from this episode'), fold: { open: false, summary: plural(entries.length, 'entry', 'entries') }, blocks: [{ kind: 'list', items: entries.map((text) => ({ text })) }] });
    if (claims.answered.length) blocks.push({ kind: 'section', heading: i18nT('Claims answered'), fold: { open: false, summary: plural(claims.answered.length, 'claim') }, blocks: [{ kind: 'list', items: claims.answered.map((c) => ({ text: `"${c.claim}" · ${c.answer}` })) }] });
    const seeds = optStrings(data.seeds, 'data.seeds');
    blocks.push({ kind: 'html', html: `<p class="muted mv-daily-src"><strong>Sources.</strong> ${seeds.length ? i18nT("Started from {0}. ", esc(seeds.join(', '))) : ''}${optStr(data.last_built) ? i18nT("Last rebuilt {0}. ", esc(shortDate(String(data.last_built), today))) : ''}${gaps.length ? i18nT("Not read: {0}. ", esc(gaps.join('; '))) : ''}Evidence is linked, not copied; rebuilding proposes changes and never rewrites your words.</p>` });

    const span = started ? `${shortDate(started, today)}${ended ? ` to ${shortDate(ended, today)}` : ', still open'}` : '';
    const numbers = optArray(data.numbers, 'data.numbers').slice(0, 1).map((n, i) => { const r = asRecord(n, `data.numbers[${i}]`); return { label: str(r.label, `data.numbers[${i}].label`), value: toText(r.value ?? '') }; });
    return {
      title,
      lead: bottom ?? `${title}.`,
      leadAlert: false,
      glance: [...numbers, { label: i18nT('Threads joined'), value: threads.length }, { label: i18nT('Brag entries'), value: entries.length }, { label: i18nT('Claims to back'), value: claims.open.length, ...(claims.open.length ? { tone: 'alert' as const } : {}) }],
      stage: undefined,
      blocks,
      summary: i18nT("Episode {0}{1}{2}", id, span ? `, ${span}` : '', years.length > 1 ? i18nT(", spans {0}", years.join(' and ')) : ''),
      modelOnly: 0,
      clean: !claims.open.length,
    };
  },
};
registerArtifactBuilder('episode', episode);
