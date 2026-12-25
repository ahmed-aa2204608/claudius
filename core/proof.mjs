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
export function asItIs(doc) {
  try {
    if (doc.sheets) return cut(table.outline(doc)); if (doc.kind === 'deck') return cut(slides(doc)); if (doc.kind === 'word') return cut(pages(doc))
    const l = doc.parts[0].list.filter(p => p.text.trim()); return cut(`${l.length} lines${l.length > 24 ? ', the first and last of them' : ''}:\n${(l.length > 24 ? [...l.slice(0, 12), ...l.slice(-12)] : l).map(p => `[${p.no}] ${short(p.text, 160)}`).join('\n')}`)
  } catch { return null }        // the change itself was proven; only the look at it is missing, and then it is read again as before
}
