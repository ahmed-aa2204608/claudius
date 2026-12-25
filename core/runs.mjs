// The text of a paragraph, together with the place of every letter in the file. A program like Word cuts a sentence into
// pieces wherever it likes, also in the middle of a word. Here the pieces are read as one text, and a change goes back to
// exactly the letters it is about, so that the look, links, notes and everything else around them stay as they are.
import { attr, esc, kids, plain, quoted, say, splice, tags } from './xml.mjs'

const WORD = { p: 'w:p', t: 'w:t', r: 'w:r', look: 'w:rPr', drop: ['w:moveFrom', 'w:del'], gap: { 'w:tab': '\t', 'w:ptab': '\t', 'w:br': '\n', 'w:cr': '\n', 'w:noBreakHyphen': '\u2011', 'w:softHyphen': '\u00ad' }, marks: ['w:footnoteReference', 'w:endnoteReference', 'w:drawing', 'w:pict', 'w:object', 'w:sym'], notes: ['w:footnoteReference', 'w:endnoteReference'], cell: 'w:tc', row: 'w:tr', keep: true }
const DECK = { p: 'a:p', t: 'a:t', r: 'a:r', look: 'a:rPr', drop: ['a:fld'], gap: { 'a:br': '\n' }, marks: [], cell: 'a:tc', row: 'a:tr' }
const CELLS = { p: 'si', t: 't', r: 'r', look: 'rPr', drop: ['rPh'], gap: {}, marks: [], keep: true }
export const KINDS = { word: WORD, deck: DECK, cells: CELLS }

// Paragraphs, in the order they stand: { text, a, b, of, ts, at, open, close, end, marks, cell, twin }. a and b: where each letter
// begins and ends in the file, -1 for a tab or a line break (gaps says where that stands). of: in which piece it stands. cuts: where the
// number of a footnote stands between two letters, which are then the end of one word and the beginning of another. twin: some parts of a Word file stand
// there twice, once for newer and once for older programs; the second one is changed along with the first and not counted.
export function paragraphs(xml, kind = WORD) {
  if (kind === 'plain') return lines(xml)
  const out = [], stack = [], pairs = []; let on = null, off = 0, run = null, gap = null, last = 0, cell = 0, cells = 0, link = 0, linkNo = 0; const cellsOpen = []
  for (const g of tags(xml)) {
    const { name, shut, empty } = g, now = stack.at(-1)
    if (on && now && !off && g.at > last) letters(now, xml, last, g.at, on)
    last = g.end
    if (name === kind.p) {
      if (empty) out.push({ text: '', a: [], b: [], of: [], ts: [], at: g.at, open: g.end, close: g.end, end: g.end, empty: true, marks: [], cell, pair: pairs.at(-1), side: pairs.at(-1)?.side })
      else if (shut) { const q = stack.pop(); if (q) { q.close = g.at; q.end = g.end; run = q.run } } else { const q = { text: '', a: [], b: [], of: [], ts: [], at: g.at, open: g.end, marks: [], cell, run, pair: pairs.at(-1), side: pairs.at(-1)?.side }; stack.push(q); out.push(q); run = null }
    } else if (kind.drop.includes(name)) { if (!empty) off += shut ? -1 : 1 }
    else if (name === kind.r && !empty) run = shut ? run?.out ?? null : { at: g.at, open: g.end, link, out: run }
    else if (name === 'w:hyperlink' && !empty) link = shut ? 0 : ++linkNo
    else if (name === kind.t) { if (shut) { if (on) { on.close = g.at; on = null } } else if (!empty && now) { on = { at: g.at, open: g.end, run }; if (!off) now.ts.push(on) } }
    // The tabs that a paragraph sets on its ruler have the same name as a tab in its text, but stand in no run.
    else if (Object.hasOwn(kind.gap, name)) { if (shut) { if (gap) gap.end = g.end; gap = null } else if (now && !off && (kind !== WORD || run)) { const x = { at: g.at, end: g.end, run }; gap = empty ? null : x; (now.gaps ??= new Map()).set(now.text.length, x); now.text += kind.gap[name]; now.a.push(-1); now.b.push(-1); now.of.push(-1) } }
    else if (kind.marks.includes(name)) { if (!shut && now && !off) { now.marks.push(now.text.length); if (kind.notes?.includes(name)) (now.cuts ??= []).push(now.text.length) } }
    else if (name === kind.cell && !empty) { if (shut) cell = cellsOpen.pop() ?? 0; else { cellsOpen.push(cell); cell = ++cells } }
    else if (name === 'mc:AlternateContent' && !empty) { if (shut) pairs.pop(); else pairs.push({}) }
    else if ((name === 'mc:Choice' || name === 'mc:Fallback') && !empty && pairs.length) pairs.at(-1).side = shut ? null : name === 'mc:Choice' ? 'new' : 'old'
  }
  if (!pairs.length && !out.some(p => p.side)) return out
  // The two copies, one paragraph beside the other. A second copy that says something else stays a paragraph of its own.
  const twins = new Set(), sets = new Map(); for (const p of out) if (p.side) { const s = sets.get(p.pair) ?? sets.set(p.pair, { new: [], old: [] }).get(p.pair); s[p.side].push(p) }
  for (const s of sets.values()) s.new.forEach((p, i) => { const q = s.old[i]; if (q && q.text === p.text) { p.twin = q; twins.add(q) } })
  return out.filter(p => !twins.has(p))
}
function letters(p, xml, from, to, t) {
  const n = p.ts.length - 1
  for (let i = from; i < to;) {
    const c = xml.charCodeAt(i); let e = i + 1, ch
    if (c === 38) { const stop = xml.indexOf(';', i); if (stop > 0 && stop < to && stop - i < 12) { e = stop + 1; ch = plain(xml.slice(i, e)); if (!ch) { i = e; continue } } else ch = '&' } else ch = xml[i]
    // A letter made of two halves is one letter here, so that a change can never cut it apart.
    if (c >= 0xd800 && c < 0xdc00 && e < to) { e++; ch = xml.slice(i, e) }
    for (let k = 0; k < ch.length; k++) { p.a.push(i); p.b.push(e); p.of.push(n) } p.text += ch; i = e
  }
}
// Plain text: every line is a paragraph, and its letters stand where they stand.
function lines(text) {
  const out = []; for (const m of text.matchAll(/[^\n]*(?:\n|$)/g)) { if (!m[0] && m.index) break; const t = m[0].replace(/\r?\n$/, ''), at = m.index, of = Array(t.length).fill(0), a = Array.from({ length: t.length }, (_, i) => at + i)
    out.push({ text: t, a, b: a.map(x => x + 1), of, ts: [{ at, open: at, close: at + t.length }], at, open: at, close: at + t.length, end: at + m[0].length, marks: [], cell: 0 }) }
  return out
}

// What of a change is really new. “the colour” → “the color” is about one letter.
function lean({ p, from, to, put }) {
  const start = from, any = to > from
  while (from < to && put && p.text[from] === put[0]) { from++; put = put.slice(1) }
  while (from < to && put && p.text[to - 1] === put.at(-1)) { to--; put = put.slice(0, -1) }
  if (/^[\udc00-\udfff]/.test(put) || /[\ud800-\udbff]$/.test(put) || /[\udc00-\udfff]/.test(p.text[from] ?? '') || from < to && /[\ud800-\udbff]/.test(p.text[to - 1])) return null
  return { p, from, to, put, next: any && from === start }
}
const onePiece = ({ p, from, to }) => { for (let i = from; i < to; i++) if (p.a[i] < 0 || p.of[i] !== p.of[from]) return false; return true }
// list: [{ p, from, to, put }], by letters of the paragraph. New letters go where the old ones stood and so take their look: letter by
// letter while both have some, and what is over goes to the last place. track: { who, when, id } writes it as a change to be accepted.
// hard: also line breaks and tabs may go. Only the sign itself goes then, and links, fields and marks around it stay.
export function apply(xml, list, { kind = WORD, track = null } = {}) {
  const flat = kind === 'plain', cuts = [], ends = new Map(), lead = new Map(), about = () => ` w:id="${track.id++}" w:author="${quoted(track.who)}" w:date="${track.when}"`
  const lookOf = (run, to) => { const l = run && kids(xml, run.open, to).find(x => x.name === kind.look); return l ? xml.slice(l.at, l.end) : '' }
  // New text as it stands inside of a piece (open: the piece goes on) or by itself. A line break in it is a sign of its own in the file.
  const bits = t => kind === WORD ? t.split(/([\n\t])/) : kind === DECK ? t.split(/(\n)/) : [t], sign = (c, look) => kind === DECK ? `<a:br>${look}</a:br>` : c === '\t' ? '<w:tab/>' : '<w:br/>'
  const within = (t, look) => { const [first, ...more] = bits(t); let s = esc(first); for (let i = 0; i < more.length; i += 2) s += kind === DECK ? `</a:t></a:r>${sign('\n', look)}<a:r>${look}<a:t>${esc(more[i + 1])}` : `</w:t>${sign(more[i])}<w:t xml:space="preserve">${esc(more[i + 1])}`; return s }
  const alone = (t, look) => bits(t).map((x, i) => i % 2 ? sign(x, look) : !x ? '' : kind === DECK ? `<a:r>${look}<a:t>${esc(x)}</a:t></a:r>` : `<w:t xml:space="preserve">${esc(x)}</w:t>`).join('')
  for (const full of list.flatMap(c => c.p.twin ? [c, { ...c, p: c.p.twin }] : [c])) {
    // As a proposal a word is crossed out and written anew as one, because single letters are hard to read in Word. Where its letters look different from each other, only the new ones change.
    const one = track && full.to > full.from && onePiece(full), c = (full.whole || one ? null : lean(full)) ?? full, { p, from, to } = c, put = flat ? c.put.replace(/[\r\n]+/g, ' ') : c.put, hard = !!full.hard; if (from === to && !put) continue
    if (!hard && p.a.slice(from, to).some(x => x < 0)) throw Object.assign(new Error('over a gap'), { gap: true })
    const groups = []; for (let i = from; i < to; i++) { if (p.a[i] < 0) { const g = p.gaps.get(i); groups.push({ gap: g, a: g.at, b: g.end, n: 1 }); continue } const l = groups.at(-1); if (l && !l.gap && l.t === p.of[i] && (l.b === p.a[i] || l.b === p.b[i])) { l.b = p.b[i]; l.n++ } else groups.push({ t: p.of[i], a: p.a[i], b: p.b[i], n: 1 }) }
    // Nothing goes away, something comes: it stands behind the letter before it.
    if (!groups.length) { // Of a word that only grew at its front, the new letters look like the word and not like what stands before it.
      const i = c.next && p.a[from] >= 0 ? from : from > 0 && p.a[from - 1] >= 0 ? from - 1 : p.a[from] >= 0 ? from : -1, g = i < 0 && hard ? p.gaps?.get(from) ?? p.gaps?.get(from - 1) : null; if (i < 0 && !g) throw Object.assign(new Error('no place'), { gap: true })
      if (g) { const spot = g === p.gaps.get(from) ? g.at : g.end; groups.push({ gap: g, a: spot, b: spot, n: 0 }) } else { const spot = i < from ? p.b[i] : p.a[i]; groups.push({ t: p.of[i], a: spot, b: spot, n: 0 }) } }
    // With a line break among it there is no letter for letter. All of it goes to the first letters that are there.
    const main = groups.some(g => g.gap) ? groups.find(g => !g.gap) ?? groups[0] : null
    let k = 0; groups.forEach((g, i) => {
      const last = i === groups.length - 1; let n = last ? put.length - k : Math.min(put.length - k, g.n); if (!last && /[\ud800-\udbff]/.test(put[k + n - 1] ?? '')) n--
      const text = main ? g === main ? put : '' : track ? (last ? put : '') : put.slice(k, k + n), t = g.gap ? null : p.ts[g.t]; k += n
      const run = g.gap ? g.gap.run : t.run, look = track || kind === DECK ? g.gap && kind === DECK ? /<a:rPr\b[\s\S]*(?=<\/a:br>)/.exec(xml.slice(g.gap.at, g.gap.end))?.[0] ?? '<a:rPr lang="en-US"/>' : lookOf(run, g.gap ? g.gap.at : t.at) : ''
      if (track) {
        if (!run) throw say('This part of the text cannot take tracked changes, so it was not touched.'); const open = xml.slice(run.at, run.open), old = xml.slice(g.a, g.b)
        const was = g.b > g.a ? `<w:del${about()}>${open}${look}${g.gap ? old : `<w:delText xml:space="preserve">${old}</w:delText>`}</w:r></w:del>` : '', now = text ? `<w:ins${about()}>${open}${look}${alone(text)}</w:r></w:ins>` : ''
        cuts.push([g.a, g.b, g.gap ? `</w:r>${was}${now}${open}${look}` : `</w:t></w:r>${was}${now}${open}${look}<w:t xml:space="preserve">`])
      } else cuts.push([g.a, g.b, flat ? text : g.gap ? alone(text, look) : within(text, look)])
      if (kind.keep && t) { if (!lead.has(t)) lead.set(t, []); lead.get(t).push(cuts.at(-1)) }
    })
  }
  // A space at the very beginning or end of a piece is only kept when the file says so.
  for (const [t, own] of lead) { const tag = xml.slice(t.at, t.open); if (attr(tag, 'xml:space') === 'preserve') continue
    const text = splice(xml.slice(t.open, t.close), own.map(([a, b, s]) => [a - t.open, b - t.open, s])); if (track || /^\s|\s$|</.test(text)) ends.set(t.open, [t.open - 1, t.open, ' xml:space="preserve">']) }
  return splice(xml, [...cuts, ...ends.values()])
}
// The file without its letters. Two of these are the same when nothing but letters was changed. loose: line breaks and tabs count as letters.
export function bones(xml, kind = WORD, loose = false) {
  if (kind === 'plain') return String(xml.split('\n').length); const out = [], skip = loose ? new Set([kind.t, ...Object.keys(kind.gap), ...(kind === DECK ? [kind.r, kind.look] : [])]) : null; let on = false, last = 0, deep = 0
  for (const g of tags(xml)) { if (!on && !deep) out.push(xml.slice(last, g.at)); last = g.end; const tag = xml.slice(g.at, g.end); if (loose && kind === DECK && g.name === kind.look && !g.empty) { deep += g.shut ? -1 : 1; continue } if (deep) continue; if (skip?.has(g.name)) { if (g.name === kind.t && !g.empty) on = !g.shut } else if (g.name === kind.t && !g.empty) { on = !g.shut; out.push(tag.replace(/ xml:space="preserve"/, '')) } else out.push(tag) }
  out.push(xml.slice(last)); return out.join('')
}
// What a paragraph says after these changes.
export function after(p, list) { let s = '', at = 0; for (const c of [...list].sort((x, y) => x.from - y.from)) { s += p.text.slice(at, c.from) + c.put; at = c.to } return s + p.text.slice(at) }

// The stretches of a paragraph that look alike: [{ from, to, look }]. A tab, a line break or a link begins a new one.
export function looks(xml, p, kind = WORD) {
  const seen = new Map(), of = t => { if (!t.run) return ''; if (!seen.has(t)) { const l = kids(xml, t.run.open, t.at).find(x => x.name === kind.look); seen.set(t, `${t.run.link || ''}${l ? xml.slice(l.open, l.close).replace(/<w:rPrChange\b[\s\S]*?<\/w:rPrChange>|<w:(?:lang|noProof|rtl|cs)\b[^>]*\/>/g, '') + (kind === DECK ? l.tag.replace(/^<a:rPr|\/?>$|\s(?:lang|altLang|dirty|err|noProof|smtClean)="[^"]*"/g, '') : '') : ''}`) } return seen.get(t) }
  const out = []; for (let i = 0; i < p.text.length; i++) { if (p.a[i] < 0) { out.push({ from: i, to: i + 1, gap: true }); continue } const look = of(p.ts[p.of[i]]), l = out.at(-1); if (l && !l.gap && l.look === look) l.to = i + 1; else out.push({ from: i, to: i + 1, look }) } return out
}

// Two versions of a text, as the small changes between them, by words.
export function differ(old, now) {
  const cut = s => s.match(/[\p{L}\p{M}\p{N}_]+|[\n\t]|[^\S\n\t]+|[^\p{L}\p{M}\p{N}_\s]/gu) ?? [], A = cut(old), B = cut(now); let s = 0, e = 0
  while (s < A.length && s < B.length && A[s] === B[s]) s++; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++
  const a = A.slice(s, A.length - e), b = B.slice(s, B.length - e), start = A.slice(0, s).join('').length; if (!a.length && !b.length) return []
  if (a.length * b.length > 4e6) return [{ from: start, to: start + a.join('').length, put: b.join('') }]
  const w = b.length + 1, L = new Uint16Array((a.length + 1) * w); for (let i = a.length; i--;) for (let j = b.length; j--;) L[i * w + j] = a[i] === b[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1])
  const out = []; let i = 0, j = 0, at = start, now_ = null; const put = (n, t) => { if (now_ && now_.to === at) { now_.to += n; now_.put += t } else out.push(now_ = { from: at, to: at + n, put: t }) }
  while (i < a.length || j < b.length) { if (i < a.length && j < b.length && a[i] === b[j]) { at += a[i].length; i++; j++ } else if (j < b.length && (i >= a.length || L[i * w + j + 1] >= L[(i + 1) * w + j])) put(0, b[j++]); else { put(a[i].length, ''); at += a[i++].length } }
  return out
}
