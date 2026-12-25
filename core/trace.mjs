// Two things that a Word file wants to have said in many places: that something is only a proposal (a tracked change, which a person
// accepts or turns down in Word), and that a text runs from right to left, as Arabic and Hebrew do.
import { all, inner, kid, kids, seat, tags } from './xml.mjs'

export const RPR = 'w:rStyle w:rFonts w:b w:bCs w:i w:iCs w:caps w:smallCaps w:strike w:dstrike w:outline w:shadow w:emboss w:imprint w:noProof w:snapToGrid w:vanish w:webHidden w:color w:spacing w:w w:kern w:position w:sz w:szCs w:highlight w:u w:effect w:bdr w:shd w:fitText w:vertAlign w:rtl w:cs w:em w:lang w:eastAsianLayout w:specVanish w:oMath'.split(' ')
export const PPR = 'w:pStyle w:keepNext w:keepLines w:pageBreakBefore w:framePr w:widowControl w:numPr w:suppressLineNumbers w:pBdr w:shd w:tabs w:suppressAutoHyphens w:kinsoku w:wordWrap w:overflowPunct w:topLinePunct w:autoSpaceDE w:autoSpaceDN w:bidi w:adjustRightInd w:snapToGrid w:spacing w:ind w:contextualSpacing w:mirrorIndents w:suppressOverlap w:jc w:textDirection w:textAlignment w:textboxTightWrap w:outlineLvl w:divId w:cnfStyle w:rPr w:sectPr w:pPrChange'.split(' ')

// ---- tracked changes. by() gives who and when, with a number of its own each time (Paper.by).
const body = (x, e) => e && !e.empty ? inner(x, e) : '', opened = tag => tag.replace(/\s*\/>$/, '>')
// The paragraph mark itself came or went: [from, to, text] for its properties. Without it, a paragraph that is turned down would stay as an empty line.
function mark(x, p, name, by) {
  const pr = p.empty ? null : kid(x, p, 'w:pPr'), b = body(x, pr), old = kids(b).find(k => k.name === 'w:rPr'), r = body(b, old); if (kids(r).some(k => k.name === name)) return null
  const first = kids(r).find(k => k.name === 'w:ins'), at = name === 'w:del' && first ? first.end : 0, now = `<w:pPr>${seat(b, PPR, 'w:rPr', `<w:rPr>${r.slice(0, at)}<${name}${by()}/>${r.slice(at)}</w:rPr>`)}</w:pPr>`
  return pr ? [pr.at, pr.end, now] : p.empty ? [p.at, p.end, `${opened(x.slice(p.at, p.end))}${now}</w:p>`] : [p.open, p.open, now]
}
// Paragraphs and tables that were just made, as a proposal.
export function came(x, by) {
  const cuts = []; for (const p of all(x, 'w:p')) { const m = mark(x, p, 'w:ins', by); if (p.empty) { cuts.push(m); continue } const pr = kid(x, p, 'w:pPr'), from = pr ? pr.end : p.open; if (m) cuts.push(m); if (from < p.close) cuts.push([from, from, `<w:ins${by()}>`], [p.close, p.close, '</w:ins>']) }
  for (const r of all(x, 'w:tr')) cuts.push(row(x, r, 'w:ins', by)); return put(x, cuts)
}
const row = (x, r, name, by) => { const pr = kid(x, r, 'w:trPr'), one = `<${name}${by()}/>`; if (!pr) { const t = kid(x, r, 'w:tblPrEx'), at = t ? t.end : r.open; return [at, at, `<w:trPr>${one}</w:trPr>`] } const b = body(x, pr), end = kids(b).find(k => k.name === 'w:trPrChange' || name === 'w:ins' && k.name === 'w:del')?.at ?? b.length; return [pr.at, pr.end, `${opened(pr.tag)}${b.slice(0, end)}${one}${b.slice(end)}</w:trPr>`] }
// Changes with nothing between them stay in the order in which they were thought of.
function put(x, cuts) { let out = '', at = 0; for (const [a, b, s] of cuts.map((c, i) => [...c, i]).sort((p, q) => p[0] - q[0] || p[3] - q[3])) { if (a < at) throw new Error('two changes in one place'); out += x.slice(at, a) + s; at = b } return out + x.slice(at) }
// What a paragraph says goes, as a proposal: the pieces that do so. last: its mark stays, because something has to stand there.
export function went(x, p, by, last = false) {
  const cuts = [], m = last ? null : mark(x, p, 'w:del', by); if (m) cuts.push(m); if (p.empty) return cuts; let gone = 0, run = 0, box = 0
  for (const t of tags(x, p.open, p.close)) {
    if (t.name === 'w:txbxContent') { if (!t.empty) box += t.shut ? -1 : 1; continue } if (box) continue
    if (t.name === 'w:del' || t.name === 'w:moveFrom') { if (!t.empty) gone += t.shut ? -1 : 1; continue } if (gone) continue
    if (t.name === 'w:r' && !t.empty) { if (!t.shut) { if (!run++) cuts.push([t.at, t.at, `<w:del${by()}>`]) } else if (!--run) cuts.push([t.end, t.end, '</w:del>']); continue }
    if (run && (t.name === 'w:t' || t.name === 'w:instrText')) { const n = t.name === 'w:t' ? 'w:delText' : 'w:delInstrText', tag = x.slice(t.at, t.end); cuts.push([t.at, t.end, t.shut ? `</${n}>` : `<${n}${tag.slice(1 + t.name.length).replace(/\s+xml:space="[^"]*"/, '').replace(/^/, ' xml:space="preserve"')}`]) } }
  return cuts
}
export const wentRow = (x, r, by) => row(x, r, 'w:del', by)
export { put }
// Other looks as a proposal: the old ones are kept inside of the new ones. What somebody else proposed before stays the oldest.
export const looked = (old, now, by) => { if (old === now || /<w:rPrChange\b/.test(old)) return now; const b = now ? body(now, kids(now)[0]) : ''; return `<w:rPr>${b}<w:rPrChange${by()}><w:rPr>${old ? body(old, kids(old)[0]) : ''}</w:rPr></w:rPrChange></w:rPr>` }
export const stood = (old, now, by) => { if (old === now || /<w:pPrChange\b/.test(old)) return now; const b = now ? body(now, kids(now)[0]) : ''; let was = old ? body(old, kids(old)[0]) : ''; for (const k of ['w:rPr', 'w:sectPr']) was = seat(was, PPR, k, ''); return `<w:pPr>${b}<w:pPrChange${by()}><w:pPr>${was}</w:pPr></w:pPrChange></w:pPr>` }

// ---- right to left
const R = '\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc', L = 'A-Za-z\\u00c0-\\u024f\\u0370-\\u052f', IS_R = new RegExp(`[${R}]`), ALL_R = new RegExp(`[${R}]`, 'g'), ALL_L = new RegExp(`[${L}]`, 'g')
export const arabic = t => IS_R.test(t)
// Does this text run from right to left, taken as a whole?
export const leftward = t => { const r = (String(t).match(ALL_R) ?? []).length; return r > 0 && r > (String(t).match(ALL_L) ?? []).length }
// A text in stretches of one direction: [{ text, rtl }]. Signs and numbers between them go with the paragraph.
export function ways(text, rtl = leftward(text)) {
  if (!rtl && !IS_R.test(text)) return [{ text, rtl: false }]; const other = rtl ? L : R, own = rtl ? R : L
  return text.split(new RegExp(`([${other}][^${own}\\n\\t]*[${other}0-9%]|[${other}])`)).map((t, i) => ({ text: t, rtl: i % 2 ? !rtl : rtl })).filter(x => x.text)
}
export const sided = (look, rtl) => { const b = look ? inner(look, kids(look)[0]) : '', now = seat(b, RPR, 'w:rtl', rtl ? '<w:rtl/>' : ''); return now ? `<w:rPr>${now}</w:rPr>` : '' }
export const bidi = (ppr, rtl) => { const e = ppr ? kids(ppr)[0] : null, b = e && !e.empty ? inner(ppr, e) : '', now = seat(b, PPR, 'w:bidi', rtl ? '<w:bidi/>' : ''); return now ? `<w:pPr>${now}</w:pPr>` : '' }
