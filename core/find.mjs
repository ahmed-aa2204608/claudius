// Finding words the way a person means them: capitals, accents and the vowel signs of Arabic make no difference. Used for
// earlier talk and for the text of files.
const MARKS = /[\p{M}\u0640\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/gu, SAME = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ة: 'ه', ß: 'ss', ı: 'i', '’': "'", '‘': "'", '‐': '-', '‑': '-', '–': '-' }
export const plain = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(MARKS, '').replace(/[أإآٱىةßı’‘‐‑–]/g, c => SAME[c]).replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).replace(/\s+/g, ' ')
const SMALL = new Set('a an and are as at be by did do does for from had has have how i in is it its me my of on or our that the their them then there these they this those to us was we were what when where which who why will with you your about ago earlier last yesterday today find found show tell في من على عن الى ما هل هذا هذه der die das und ist ein eine le la les des une est el los las y un una de'.split(' '))
// The words that count in a question. When there are only small ones, all of them do.
export function words(s) { const all = [...new Set(plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean))], some = all.filter(w => !SMALL.has(w)); return some.length ? some : all }
// Is this word in it? A word is looked for from its beginning on, so “hotel” finds “hotels”, and “hotels” finds “hotel”. In Arabic
// the article and small words are written onto it, and some languages put no spaces, so there it may stand anywhere.
const forms = new Map()
function form(w) {
  let r = forms.get(w); if (r) return r
  if (forms.size > 500) forms.clear()
  const latin = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]+$/u.test(w), stem = latin && w.length > 4 ? w.replace(/(?:ies|es|s|y)$/, '') : !latin && w.length > 4 ? w.replace(/^(?:وال|بال|ال)/, '') : w
  r = new RegExp((latin ? '(?<![\\p{L}\\p{N}])' : '') + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u'); forms.set(w, r); return r
}
export const has = (text, word) => form(word).test(text)        // text has been through plain already

// How good a text fits: 3 for the whole phrase, 2 for all of its words, 1 for some, 0 for nothing. part: how many of them.
export function fits(s, find) { const flat = plain(s), phrase = plain(find).trim(), w = words(find); if (!phrase) return { best: 0, part: 0 }; const n = w.filter(x => has(flat, x)).length; return { best: flat.includes(phrase) ? 3 : n === w.length ? 2 : n ? 1 : 0, part: n / w.length } }
// The same text, and for each letter of it where it stood in the original.
function mapped(s) {
  const text = [], at = []; let i = 0, gap = false
  for (const c of s) { const n = c.charCodeAt(0), p = n > 32 && n < 127 ? c.toLowerCase() : /\s/.test(c) ? gap ? '' : ' ' : plain(c); if (p) { text.push(p); gap = p === ' '; for (let k = 0; k < p.length; k++) at.push(i) } i += c.length }
  at.push(i); return { text: text.join(''), at }
}
// The places where it stands in a text, each with what is around it: the whole phrase, or else where most of its words are close together.
export function places(s, find, { around = 160, most = 5 } = {}) {
  const phrase = plain(find).trim(), w = words(find); if (!phrase) return []
  const m = mapped(s), whole = [], g = Math.round(around * 1.5); let i = -1; while (whole.length < most && (i = m.text.indexOf(phrase, i + 1)) >= 0) whole.push([i, i + phrase.length])
  let spots = whole
  if (!spots.length) {
    const all = []; for (const x of w) { const re = new RegExp(form(x).source, 'gu'); let h, n = 0; while (n++ < 300 && (h = re.exec(m.text))) all.push({ x, at: h.index, to: h.index + h[0].length }) } all.sort((a, b) => a.at - b.at)
    const near = all.map((h, k) => { const seen = new Set(); let to = h.to; for (let j = k; j < all.length && all[j].at - h.at < g; j++) { if (!seen.has(all[j].x)) to = all[j].to; seen.add(all[j].x) } return { at: h.at, to, n: seen.size } }).sort((a, b) => b.n - a.n || a.at - b.at)
    spots = near.filter(h => h.n === near[0].n).map(h => [h.at, h.to])
  }
  const list = []; let end = -1
  for (const [a, b] of spots.sort((x, y) => x[0] - y[0])) {
    if (m.at[a] < end || list.length >= most) continue
    let from = Math.max(0, m.at[a] - around), to = Math.min(s.length, m.at[b] + around); while (from > 0 && from > m.at[a] - around - 20 && /\S/.test(s[from - 1])) from--; while (to < s.length && to < m.at[b] + around + 20 && /\S/.test(s[to])) to++
    list.push(`${from > 0 ? '…' : ''}${s.slice(from, to).replace(/[ \t]+/g, ' ').trim()}${to < s.length ? '…' : ''}`); end = to
  }
  return list
}
