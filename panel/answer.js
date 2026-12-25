// Turns the text of an answer into paragraphs, bold, lists, tables, links and short code, and nothing else.
// The page is built from text only, never from HTML, so whatever a web page or a model writes stays words.
import { t } from './words.js'

export const COLUMNS = 5, ROWS = 30        // more columns than this can be moved sideways, more rows come with a button
const BAR = /^\s*\|.*\|\s*$/, RULE = { test: l => l.length < 4000 && /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/.test(l.trim()) }, ITEM = /^\s*(?:([-*•])|(\d{1,3})[.)])\s+(.*)$/, FENCE = /^\s*```/, HEAD = /^\s{0,3}#{1,6}\s+/        // none of these may take longer for a line that was made to be slow: such a line can come from any web page
const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
const number = s => /^[^\p{L}\d]{0,4}\d[\d.,\s]*(?:\s?(?:%|\p{Sc}|\p{L}{1,4}))?$/u.test(s) && !/\d\s*:\s*\d/.test(s)

// Text to blocks. While it is still being written (last = false), a table row that is not complete yet is held back.
export function parse(text, last = true) {
  const lines = String(text).replace(/\r/g, '').split('\n'), out = []; let i = 0
  if (!last && /^\s*\|/.test(lines.at(-1))) lines.pop()
  const top = () => out.at(-1)
  while (i < lines.length) {
    const l = lines[i], m = ITEM.exec(l)
    if (!l.trim()) { i++; continue }
    if (FENCE.test(l)) { const code = []; i++; while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]); i++; out.push({ kind: 'code', text: code.join('\n') }); continue }
    if (BAR.test(l) || l.includes('|') && RULE.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
      if (lines[i + 1] !== undefined && RULE.test(lines[i + 1])) {
        const head = cells(l), rows = []; i += 2; while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { const c = cells(lines[i++]); rows.push(head.map((_, n) => c[n] ?? '')) }
        out.push({ kind: 'table', head, rows, end: head.map((_, n) => { const all = rows.map(r => r[n]).filter(Boolean); return all.length > 0 && all.every(number) }) }); continue
      }
      if (!last && i >= lines.length - 1) break        // a first row, before it is clear that it is a table
    }
    if (m) {
      const ordered = !!m[2], b = { kind: 'list', ordered, from: ordered ? +m[2] : 1, items: [] }
      while (i < lines.length) { const n = ITEM.exec(lines[i]); if (n && !!n[2] === ordered) b.items.push(n[3]); else if (!n && /^\s{2,}\S/.test(lines[i])) b.items[b.items.length - 1] += ` ${lines[i].trim()}`; else break; i++ }
      const was = top(); if (was?.kind === 'list' && was.ordered && ordered && b.from === was.from + was.items.length) was.items.push(...b.items); else out.push(b); continue
    }
    if (HEAD.test(l)) { let s = l.replace(HEAD, '').trimEnd(), n = s.length; while (n && s[n - 1] === '#') n--; if (n < s.length && (!n || s[n - 1] === ' ')) s = s.slice(0, n); s = s.trim().replaceAll('**', ''); if (s) out.push({ kind: 'p', text: `**${s}**` }); i++; continue }        // no headings here, so it becomes a bold line
    const p = [l.trim()]; i++; while (i < lines.length && lines[i].trim() && !ITEM.test(lines[i]) && !BAR.test(lines[i]) && !FENCE.test(lines[i]) && !HEAD.test(lines[i])) p.push(lines[i++].trim())
    out.push({ kind: 'p', text: p.join('\n') })
  }
  return out
}

// Only these may be opened. Anything else that looks like a link stays text.
export function address(s) { try { const u = new URL(s); return ['https:', 'http:', 'mailto:'].includes(u.protocol) && !u.username && !u.password ? u : null } catch { return null } }
// The words of one line, cut into plain text, bold, short code and links.
export function inline(text) {
  const out = [], re = /\*\*([^*\n]{1,1500})\*\*|`([^`\n]{1,1500})`|\[([^\]\n]{1,300})\]\(<?([^\s)>]{1,2000})>?\)|(https?:\/\/[^\s<>"“”|]{1,2000})/g; let at = 0, m
  const put = (kind, s, more) => { const l = out.at(-1); if (kind === 'text' && l?.kind === 'text') l.text += s; else if (s) out.push({ kind, text: s, ...more }) }
  while ((m = re.exec(text))) {
    put('text', text.slice(at, m.index)); at = re.lastIndex
    if (m[1]) { const u = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(m[1]), a = u && address(u[2]); if (a) put('link', u[1], { href: a.href, site: site(a) }); else put('bold', m[1]) }
    else if (m[2]) put('code', m[2])
    else if (m[3]) { const u = address(m[4]); u ? put('link', m[3], { href: u.href, site: site(u) }) : put('text', m[0]) }
    else { const end = /[.,;:!?)\]،؟*]{1,40}$/.exec(m[5])?.[0] ?? '', a = end ? m[5].slice(0, -end.length) : m[5], u = address(a); u ? put('link', brief(u), { href: u.href, site: '' }) : put('text', a); put('text', end) }
  }
  put('text', text.slice(at)); return out
}
const site = u => u.protocol === 'mailto:' ? u.pathname : u.host.replace(/^www\./, ''), brief = u => { const s = site(u) + (u.pathname.length > 1 ? readable(u.pathname) : ''); return s.length > 48 ? `${s.slice(0, 46)}…` : s }
function readable(s) { try { return decodeURI(s) } catch { return s } }

export const words = blocks => blocks.map(b => b.kind === 'list' ? b.items.map((s, n) => `${b.ordered ? `${b.from + n}.` : '•'} ${bare(s)}`).join('\n') : b.kind === 'table' ? [b.head, ...b.rows].map(r => r.map(bare).join('\t')).join('\n') : b.kind === 'code' ? b.text : bare(b.text)).join('\n\n')        // for the clipboard: a table arrives in a spreadsheet as cells
const bare = s => inline(s).map(x => x.kind === 'link' ? x.site ? `${x.text} (${x.href.replace(/^mailto:/, '')})` : x.href : x.text).join('')
// Three columns, or a long text, get the wide tablet. One short sentence gets the large letters.
export const roomy = blocks => blocks.some(b => b.kind === 'table' && b.head.length >= 3) || blocks.reduce((n, b) => n + (b.text ?? b.items?.join(' ') ?? '').length, 0) > 600
export const headline = blocks => blocks.length === 1 && blocks[0].kind === 'p' && blocks[0].text.length <= 90 && !blocks[0].text.includes('\n')
// The direction most of the letters have, so that the whole page follows it and not only one line. Only what is read counts:
// an address, the name of a page or a piece of code says nothing about the language. When it begins in one language, that one decides.
const most = s => { const a = (s.match(/[\u0590-\u08ff\ufb1d-\ufefc]/g) ?? []).length, b = (s.match(/[A-Za-z\u00c0-\u024f\u0370-\u052f]/g) ?? []).length; return a > 0 && a * 1.4 >= b }
export const rtl = text => { const s = String(text).slice(0, 20000).replace(/`[^`\n]{1,1500}`/g, ' ').replace(/\[([^\]\n]{0,500})\]\([^\s)]{1,2000}\)/g, (_, name, at, all) => all.length > name.length * 2 ? ' ' : name).replace(/https?:\/\/[^\s<>|)]{1,2000}/g, ' '), first = s.split(/\n\s*\n/).find(p => /\p{L}/u.test(p)) ?? ''; return most(first) || most(s) }
// What a screen reader says of a finished answer: how it begins, and what else is there. Never an address letter by letter.
export function aloud(blocks) {
  const out = [], said = s => inline(s).map(x => x.kind === 'link' && !x.site ? address(x.href)?.host ?? x.text : x.text).join(''); let n = 0, more = false
  for (const b of blocks) {
    if (b.kind === 'table') { out.push(t(out.length ? 'andTable' : 'aTable', b.rows.length)); continue }
    const s = b.kind === 'list' ? b.items.map(said).join('. ') : b.kind === 'code' ? '' : said(b.text); if (s && (!out.length || n + s.length < 300)) { out.push(s); n += s.length } else more = true
  }
  if (more) out.push(t('andText')); return out.join(' ')
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
function fill(e, text) {
  for (const x of inline(text)) {
    if (x.kind === 'text') { e.append(x.text); continue }
    if (x.kind !== 'link') { e.append(el(x.kind === 'bold' ? 'b' : 'code', '', x.text)); continue }
    const a = el('a'); a.href = x.href; a.title = x.href; a.rel = 'noreferrer noopener'; a.append(el('span', 'words', x.text)); if (x.site && x.site !== x.text.toLowerCase()) { const s = el('bdi', 'site', x.site); s.dir = 'ltr'; a.append(' · ', s) }; e.append(a)
  }
  return e
}
export function build(b) {
  if (b.kind === 'code') {
    const e = el('pre'); e.dir = 'ltr'; e.append(el('code', '', b.text)); if (!build.copies) return e
    const box = el('div', 'code'), c = el('button', 'icon'); box.dir = 'ltr'; e.className = 'slide'; c.type = 'button'; c.title = t('copy'); c.setAttribute('aria-label', t('copy')); c.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2.5"/><path d="M5 15.500V6.500A2.5 2.5 0 0 1 7.5 4H15"/></svg>'; c.onclick = () => build.copies(b.text, c); box.append(e, c); return box        // only a page that can copy has the button
  }
  if (b.kind === 'list') { const e = el(b.ordered ? 'ol' : 'ul'); if (b.from !== 1) e.start = b.from; for (const s of b.items) { const li = el('li'), w = fill(el('span'), s); w.dir = 'auto'; li.append(w); e.append(li) } return e }        // the mark follows the answer, the words their own script
  if (b.kind !== 'table') { const e = fill(el('p'), b.text); e.dir = 'auto'; return e }
  const box = el('div', 'table'), slide = el('div', 'slide'), table = el('table')
  const cell = (tag, s, i) => { const c = fill(el(tag, b.end[i] ? 'n' : ''), s); if (b.end[i] || /^[\d\s:./–-]+$/.test(s)) { const w = el('bdi'); w.dir = 'ltr'; w.append(...c.childNodes); c.append(w) }; return c }, line = (tag, r) => { const tr = el('tr'); tr.append(...r.map((s, i) => cell(tag, s, i))); return tr }
  const h = el('thead'), body = el('tbody'), rest = b.rows.length - ROWS; h.append(line('th', b.head)); for (const c of h.querySelectorAll('th')) c.scope = 'col'; body.append(...b.rows.slice(0, ROWS).map(r => line('td', r))); table.append(h, body)
  if (b.head.length > COLUMNS) box.classList.add('broad'); slide.append(table); box.append(slide)
  // The button says what is missing. Afterwards the keyboard stands at the first row that came.
  if (rest > 0) { const more = el('button', 'chip', rest === 1 ? t('oneRow') : t('moreRows', rest)); more.type = 'button'; more.onclick = () => { const all = b.rows.slice(ROWS).map(r => line('td', r)); body.append(...all); more.remove(); all[0].tabIndex = -1; all[0].focus({ preventScroll: true }); box.dispatchEvent(new Event('grew', { bubbles: true })) }; box.append(more) }
  return box
}
