// How a file stands after a change, read from the finished file and not from what was meant to be done. Whoever looks at the end
// whether a job is done, Claude and the check behind it, has the same facts in front of them, and nobody has to read the file again.
import * as deck from './deck.mjs'
import * as table from './table.mjs'
import * as text from './word.mjs'
import { overview } from './parts-of-text.mjs'

const MOST = 6500, short = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }, cut = s => s.length > MOST ? `${s.slice(0, MOST)}\n(Cut here.)` : s
const sentences = t => (t.match(/[.!?؟…](?=\s|$)/g) ?? []).length || (t.trim() ? 1 : 0)
function slides(doc) {
  const rows = doc.slides.map((part, i) => { const own = doc.parts.filter(p => p.slide === i + 1), slide = own.find(p => p.where === 'slide'), S = deck.shapes(slide.xml), title = S.find(s => /type="(?:ctrT|t)itle"/.test(s.ph ?? '')), inT = p => title && p.at >= title.at && p.at < title.end, T = slide.list.filter(inT).map(p => p.text).join(' '), rest = slide.list.filter(p => !inT(p) && p.text.trim()), notes = own.filter(p => p.where === 'notes').flatMap(p => p.list).map(p => p.text).filter(t => t.trim() && !/^\d+$/.test(t.trim())).join(' '), pics = S.filter(s => s.kind === 'p:pic').length, more = own.some(p => p.where === 'chart')
    return { head: `${i + 1}. ${short(T || '(no title)', 70)}${deck.hiddenIn(slide.xml) ? ' (hidden)' : ''}: ${rest.length} ${rest.length === 1 ? 'line' : 'lines'}${pics ? `, ${pics} ${pics === 1 ? 'picture' : 'pictures'}` : ''}${more ? ', a chart' : ''}, ${notes ? `notes of ${sentences(notes)} ${sentences(notes) === 1 ? 'sentence' : 'sentences'}` : 'no notes'}`, rest, notes } })
  // The more there is, the less is shown of each, and always the same of all.
  for (const [a, b] of [[240, 400], [110, 160], [60, 70]]) { const s = rows.map(r => `${r.head}${r.rest.map(p => `\n   - ${short(p.text, a)}`).join('')}${r.notes ? `\n   Notes: ${short(r.notes, b)}` : ''}`).join('\n'); if (s.length <= MOST) return `${rows.length} slides, in this order:\n${s}` }
  return `${rows.length} slides, in this order:\n${rows.map(r => r.head).join('\n')}`
}
function pages(doc) {
  const l = doc.parts[0].list, out = [], size = l.reduce((n, p) => n + p.text.length, 0), say = (p, n) => `[${p.no}]${text.styleOf(doc, p) && text.styleOf(doc, p) !== 'Normal' ? ` (${text.styleOf(doc, p)})` : ''} ${short(p.text, n)}`, full = l.filter(p => p.text.trim() && !p.cell)
  if (size < 3500) return `${overview(doc)}\nThe whole text:\n${l.filter(p => p.text.trim()).map(p => `[${p.no}]${p.cell ? ' in a table:' : ''}${say(p, 600).replace(/^\[\d+\]/, '')}`).join('\n')}`
  const some = full.length > 60 ? [...full.slice(0, 6), null, ...full.slice(-6)] : full; for (const p of some) out.push(p ? say(p, full.length > 60 ? 100 : 70) : '…'); return `${l.length} paragraphs.\n${overview(doc)}\nLines, cut short:\n${out.join('\n')}`
}
// After one name was put in place of another: where does a part of the old one still stand? “Smith Tools” to “Miller Tools” leaves “at
// Smith they know” as it was, and only a person or Claude can tell which of these are meant. Numbers of four digits and more count too.
export function leftOver(doc, steps) {
  if (doc.sheets) return ''; const words = new Set(); for (const s of steps) if (s.do === 'swap' && !s.who && s.where === undefined) for (const w of s.words ?? [s]) { const to = String(w?.to ?? '').toLowerCase(); for (const t of String(w?.from ?? '').split(/[^\p{L}\p{N}]+/u)) if ((/^\p{Lu}\p{L}{3,}$/u.test(t) || /^\d{4,}$/.test(t)) && !to.includes(t.toLowerCase())) words.add(t.toLowerCase()) }
  const out = []; for (const w of words) { const seen = new Map(); for (const p of doc.list('all')) for (const m of p.text.matchAll(new RegExp(`(\\S+\\s+)?\\S*${w}\\S*(\\s+\\S+)?`, 'giu'))) { const k = short(m[0].slice((m[1] ?? '').length), 40).replace(/[.,;:!?)]+$/, ''), a = seen.get(k) ?? { n: 0, eg: short(p.text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20), 90) }; a.n++; seen.set(k, a) } if (seen.size) out.push([...seen].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, a]) => `“${k}” ${a.n} ${a.n === 1 ? 'time' : 'times'} (…${a.eg}…)`).join('; ')) }
  return out.length ? `Parts of the old words that still stand in the file, to be judged one by one: ${out.join('; ')}\n` : ''
}
// Every text of the file with its place, and which of those that went away stand nowhere in it now, also not inside of a longer one.
export const textsOf = doc => doc.list('all').filter(p => /\p{L}/u.test(p.text)).map(p => ({ text: p.text.trim(), place: p.slide ? `${p.where === 'notes' ? 'the notes of ' : ''}slide ${p.slide}` : p.where === 'body' ? `paragraph ${p.no}` : `the ${p.where}` }))
export function lost(doc, went) {
  const flat = s => s.replace(/\s+/g, ' ').trim(), all = flat(doc.list('all').map(p => p.text).join(' \n ')), seen = new Set(), l = went.filter(t => { const f = flat(t.text); if (seen.has(f) || all.includes(f)) return false; seen.add(f); return true }); if (!l.length) return ''
  const by = new Map(); for (const t of l) by.set(t.place, [...(by.get(t.place) ?? []), t.text]); return `Text that stood in the file before and stands nowhere in it now: ${[...by].slice(0, 12).map(([place, ts]) => `${ts.length} ${ts.length === 1 ? 'paragraph' : 'paragraphs'} from ${place}: ${ts.slice(0, 3).map(t => `“${short(t, 70)}”`).join(', ')}${ts.length > 3 ? ' …' : ''}`).join('; ')}${by.size > 12 ? `; and from ${by.size - 12} more places` : ''}.`
}
export function asItIs(doc) {
  try {
    if (doc.sheets) return cut(table.outline(doc)); if (doc.kind === 'deck') return cut(slides(doc)); if (doc.kind === 'word') return cut(pages(doc))
    const l = doc.parts[0].list.filter(p => p.text.trim()); return cut(`${l.length} lines${l.length > 24 ? ', the first and last of them' : ''}:\n${(l.length > 24 ? [...l.slice(0, 12), ...l.slice(-12)] : l).map(p => `[${p.no}] ${short(p.text, 160)}`).join('\n')}`)
  } catch { return null }        // the change itself was proven; only the look at it is missing, and then it is read again as before
}
