// How a file stands after a change, read from the finished file and not from what was meant to be done. Whoever looks at the end
// whether a job is done, Claude and the check behind it, has the same facts in front of them, and nobody has to read the file again.
import * as deck from './deck.mjs'
import * as table from './table.mjs'
import * as text from './word.mjs'
import { overview } from './parts-of-text.mjs'
import { OLD_WORDS } from './persist.mjs'
import { holder } from './xml.mjs'

const MOST = 6500, short = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }, cut = s => s.length > MOST ? `${s.slice(0, MOST)}\n(Cut here.)` : s
const sentences = t => (t.match(/[.!?؟…](?=\s|$)/g) ?? []).length || (t.trim() ? 1 : 0)
function slides(doc) {
  const rows = doc.slides.map((part, i) => { const own = doc.parts.filter(p => p.slide === i + 1), slide = own.find(p => p.where === 'slide'), S = deck.shapes(slide.xml), title = S.find(s => /type="(?:ctrT|t)itle"/.test(s.ph ?? '')), inT = p => title && p.at >= title.at && p.at < title.end, T = slide.list.filter(inT).map(p => p.text).join(' '), rest = slide.list.filter(p => !inT(p) && p.text.trim()), notes = own.filter(p => p.where === 'notes').flatMap(p => p.list).map(p => p.text).filter(t => t.trim() && !/^\d+$/.test(t.trim())).join(' '), pics = S.filter(s => s.kind === 'p:pic').length, more = own.some(p => p.where === 'chart')
    return { head: `${i + 1}. ${short(T || '(no title)', 70)}${deck.hiddenIn(slide.xml) ? ' (hidden)' : ''}: ${rest.length} ${rest.length === 1 ? 'line' : 'lines'}${pics ? `, ${pics} ${pics === 1 ? 'picture' : 'pictures'}` : ''}${more ? ', a chart' : ''}, ${notes ? `notes of ${sentences(notes)} ${sentences(notes) === 1 ? 'sentence' : 'sentences'}` : 'no notes'}`, rest, notes } })
  // The more there is, the less is shown of each, and always the same of all.
  for (const [a, b] of [[240, 400], [110, 160], [60, 70]]) { const s = rows.map(r => `${r.head}${r.rest.map(p => `\n   - ${short(p.text, a)}`).join('')}${r.notes ? `\n   Notes: ${short(r.notes, b)}` : ''}`).join('\n'); if (s.length <= MOST) return `${rows.length} slides, in this order:\n${s}` }
  return `${rows.length} slides, in this order:\n${rows.map(r => r.head).join('\n')}`
}
// What stands beside the text of the pages: the words at the top and the bottom, and the notes with their number.
function edges(doc) {
  const of = w => doc.parts.filter(p => p.where === w), words = (w, n) => [...new Set(of(w).map(p => p.list.map(q => q.text.trim()).filter(Boolean).join(' / ')).filter(Boolean))].slice(0, 4).map(t => `“${short(t, n)}”`).join(', '), out = []
  for (const [w, name] of [['header', 'At the top of the pages (header)'], ['footer', 'At the bottom of the pages (footer)']]) out.push(`${name}: ${words(w, 120) || 'no text'}`)
  for (const w of ['footnote', 'endnote']) { const by = new Map(); for (const part of of(w)) for (const p of part.list) if (p.text.trim()) { const k = `${part.name} ${holder(part.xml, `w:${w}`, p.at)?.at}`; by.set(k, [by.get(k), p.text.trim()].filter(Boolean).join(' ')) } if (by.size) out.push(`${by.size} ${w}${by.size === 1 ? '' : 's'}: ${[...by.values()].slice(0, 12).map(t => `“${short(t, 60)}”`).join(', ')}${by.size > 12 ? ' …' : ''}`) }
  return out.join('\n')
}
function pages(doc) {
  const l = doc.parts[0].list, out = [], size = l.reduce((n, p) => n + p.text.length, 0), say = (p, n) => `[${p.no}]${text.styleOf(doc, p) && text.styleOf(doc, p) !== 'Normal' ? ` (${text.styleOf(doc, p)})` : ''} ${short(p.text, n)}`, full = l.filter(p => p.text.trim() && !p.cell)
  if (size < 3500) return `${edges(doc)}\n${overview(doc)}\nThe whole text:\n${l.filter(p => p.text.trim()).map(p => `[${p.no}]${p.cell ? ' in a table:' : ''}${say(p, 600).replace(/^\[\d+\]/, '')}`).join('\n')}`
  const some = full.length > 60 ? [...full.slice(0, 6), null, ...full.slice(-6)] : full; for (const p of some) out.push(p ? say(p, full.length > 60 ? 100 : 70) : '…'); return `${l.length} paragraphs.\n${edges(doc)}\n${overview(doc)}\nLines, cut short:\n${out.join('\n')}`
}
// After one name was put in place of another: where does a part of the old one still stand? “Smith Tools” to “Miller Tools” leaves “at
// Smith they know” as it was, and only a person or Claude can tell which of these are meant. Numbers of four digits and more count too.
// It goes by the texts and not by the kind of step. pairs: [{ was, now, n }], each text that a swap or an edit over the whole file changed
// (n: in how many cells it stands). A name that went from three of them or more and still stands elsewhere is told.
const tokens = t => { const m = new Map(); for (const [w] of t.matchAll(/[\p{L}\p{N}]+/gu)) m.set(w, (m.get(w) ?? 0) + 1); return m }, NAME = /^(?:\p{Lu}\p{L}{3,}|\d{4,})$/u
const caseless = w => /\p{L}/u.test(w) && w.toLowerCase() === w.toUpperCase() && w.length >= (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(w) ? 2 : 4), exact = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const withPuts = (text, changes) => [...changes].sort((a, b) => b.from - a.from).reduce((t, c) => t.slice(0, c.from) + c.put + t.slice(c.to), text)
export function leftOver(doc, steps, pairs = []) {
  const words = new Map(), wide = steps.filter(s => ['swap', 'edit'].includes(s.do) && !s.who && s.where === undefined), texts = doc.sheets ? doc.sheets.flatMap(s => [...s.rows].flatMap(([r, row]) => [...row.cells].filter(([, x]) => x.f === undefined && x.v !== undefined && x.v !== null).map(([c]) => String(s.shown(r, c))))) : doc.list('all').map(p => p.text)
  if (!doc.sheets) for (const s of wide) if (s.do === 'swap') for (const w of s.words ?? [s]) { const to = String(w?.to ?? '').toLowerCase(); for (const t of String(w?.from ?? '').split(/[^\p{L}\p{N}]+/u)) if (NAME.test(t) && !to.includes(t.toLowerCase())) words.set(t.toLowerCase(), new RegExp(`(\\S+\\s+)?\\S*${t}\\S*(\\s+\\S+)?`, 'giu')) }
  // An edit that empties a paragraph or writes most of a long one anew is no change of a name.
  const said = wide.flatMap(s => s.do === 'edit' ? [String(s.task ?? '')] : (s.words ?? [s]).map(w => `“${w?.from ?? ''}”`)).join('\n'), quotes = new Set([...said.matchAll(/["“„«]([^"“”„»]+)["”“»]/gu)].flatMap(m => m[1].match(/[\p{L}\p{N}]+/gu) ?? []).filter(caseless)), fell = new Map(), add = (w, n) => fell.set(w, (fell.get(w) ?? 0) + n)
  for (const { was, now, n = 1 } of pairs) { if (!now.trim()) continue; const a = tokens(was), b = tokens(now); if (a.size >= 8 && [...a.keys()].filter(w => b.has(w)).length < a.size * 0.4) continue
    for (const w of new Set([...a.keys(), ...b.keys()])) if (NAME.test(w)) { const d = (a.get(w) ?? 0) - (b.get(w) ?? 0); if (d) add(w, d > 0 ? n : -n) } for (const w of quotes) { const d = was.split(w).length - now.split(w).length; if (d) add(w, d > 0 ? n : -n) } }
  const there = fell.size ? tokens(texts.join('\n')) : null
  // One that nobody named has to have gone from a good part of its places, and must not be an ordinary word that only began a sentence.
  for (const [w, n] of fell) { if (n < 3 || words.has(w.toLowerCase())) continue; if (quotes.has(w)) { words.set(w, new RegExp(`(\\S+\\s+)?\\S*${exact(w)}\\S*(\\s+\\S+)?`, 'gu')); continue } const left = there.get(w) ?? 0; if (left && (tokens(said).has(w) || !there.has(w.toLowerCase()) && left <= n * 3)) words.set(w, new RegExp(`(\\S+\\s+)?(?:\\S*[^\\p{L}\\p{N}\\s])?(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])\\S*(\\s+\\S+)?`, 'gu')) }
  const out = []; for (const re of words.values()) { const seen = new Map(); for (const t of texts) for (const m of t.matchAll(re)) { const k = short(m[0].slice((m[1] ?? '').length), 40).replace(/[.,;:!?)]+$/, ''), a = seen.get(k) ?? { n: 0, eg: short(t.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20), 90) }; a.n++; seen.set(k, a) } if (seen.size) out.push([...seen].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, a]) => `“${k}” ${a.n} ${a.n === 1 ? 'time' : 'times'} (…${a.eg}…)`).join('; ')) }
  return out.length ? `${OLD_WORDS} parts of what was replaced still stand in the file: ${out.slice(0, 8).join('; ')}. Judge each: change it if it was meant too, or tell the user which were left and why.\n` : ''
}
// A number was changed in a row of a table. Where does the old one still stand in the text, together with the name of that row?
// was: [{ name, was, now }], the texts of such cells before and after. The number counts as a whole, and the name as whole words.
const NUM = /(?<![\p{L}\p{N}]|\p{N}[.,])\p{N}+(?:[.,]\p{N}+)*(?![\p{L}\p{N}]|[.,]\p{N})/gu, nums = t => new Set(t.match(NUM) ?? []), bare = n => n.replace(/[.,]0{1,2}$/, '')
export function oldValues(doc, was) {
  const texts = textsOf(doc).map(t => ({ ...t, n: new Set([...nums(t.text)].map(bare)) })), out = [], seen = new Set()
  for (const c of was) { if ((c.name.match(/\p{L}/gu) ?? []).length < 3) continue; const now = new Set([...nums(c.now)].map(bare)), name = new RegExp(`(?<![\\p{L}\\p{N}])${c.name.trim().split(/\s+/).map(exact).join('\\s+')}(?![\\p{L}\\p{N}])`, 'iu')
    for (const n of nums(c.was)) { if (now.has(bare(n))) continue; for (const t of texts) { const k = `${bare(n)}|${c.name}|${t.place}|${t.text}`; if (seen.has(k) || !t.n.has(bare(n)) || !name.test(t.text)) continue; seen.add(k); out.push(`old value ${n} of ${short(c.name, 40)} still stands in ${t.place}: “${short(t.text, 110)}”`) } } }
  return out.length ? `${OLD_WORDS} ${out.slice(0, 12).join('; ')}${out.length > 12 ? `; and ${out.length - 12} more` : ''}. Judge each: change it if it was meant too, or tell the user which were left and why.\n` : ''
}
// Every text of the file with its place, and which of those that went away stand nowhere in it now, also not inside of a longer one.
export const textsOf = doc => doc.list('all').filter(p => /\p{L}/u.test(p.text)).map(p => ({ text: p.text.trim(), place: p.slide ? `${p.where === 'notes' ? 'the notes of ' : ''}slide ${p.slide}` : p.where === 'body' ? `paragraph ${p.no}` : `the ${p.where}` }))
export function lost(doc, went, head = 'Text that stood in the file before and stands nowhere in it now') {
  const flat = s => s.replace(/\s+/g, ' ').trim(), all = flat(doc.list('all').map(p => p.text).join(' \n ')), seen = new Set(), l = went.filter(t => { const f = flat(t.text); if (seen.has(f) || all.includes(f)) return false; seen.add(f); return true }); if (!l.length) return ''
  const by = new Map(); for (const t of l) by.set(t.place, [...(by.get(t.place) ?? []), t.text]); return `${head}: ${[...by].slice(0, 12).map(([place, ts]) => `${ts.length} ${ts.length === 1 ? 'paragraph' : 'paragraphs'} from ${place}: ${ts.slice(0, 3).map(t => `“${short(t, 70)}”`).join(', ')}${ts.length > 3 ? ' …' : ''}`).join('; ')}${by.size > 12 ? `; and from ${by.size - 12} more places` : ''}.`
}
export function asItIs(doc) {
  try {
    if (doc.sheets) return cut(table.outline(doc)); if (doc.kind === 'deck') return cut(slides(doc)); if (doc.kind === 'word') return cut(pages(doc))
    const l = doc.parts[0].list.filter(p => p.text.trim()); return cut(`${l.length} lines${l.length > 24 ? ', the first and last of them' : ''}:\n${(l.length > 24 ? [...l.slice(0, 12), ...l.slice(-12)] : l).map(p => `[${p.no}] ${short(p.text, 160)}`).join('\n')}`)
  } catch { return null }        // the change itself was proven; only the look at it is missing, and then it is read again as before
}
