// What a long Word file has beside its words: headings, a table of contents, pictures with captions, page numbers. It says how these
// stand, by what is in the file and not by what somebody says of it, and it can put in a table of contents and captions.
import { all, esc, holder, inner, kids, say } from './xml.mjs'
import { codes, heading, insert, levelOf, look, marked, set, styleId, styleOf, styles } from './word.mjs'

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`, short = (s, n = 70) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }
const quote = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const body = paper => paper.parts[0].list, xmlOf = p => p.part.xml.slice(p.at, p.end), own = (paper, p) => body(paper).some(q => q !== p && q.at > p.at && q.end < p.end) ? null : p
export const pictured = paper => body(paper).filter(p => /<a:blip\b|<v:imagedata\b/.test(xmlOf(p)) && own(paper, p))
const style = (paper, re) => styles(paper).find(s => re.test(s.name))?.name

// ---- which line names a picture
// A caption has the style for it, or a number that Word counts, or it begins with such a word and a number with a sign or nothing
// behind it. “Figure 2 shows that sales rose” is a sentence of the text. When in doubt it is text, and nobody touches it.
const KIN = [['figure', 'fig'], ['picture', 'pic'], ['image'], ['photo', 'photograph'], ['illustration', 'ill'], ['abbildung', 'abb'], ['bild'], ['foto'], ['figura'], ['imagen'], ['imagem'], ['immagine'], ['ilustración'], ['рисунок', 'рис'], ['شكل', 'الشكل'], ['صورة', 'الصورة'], ['איור'], ['תמונה']]
const LABEL = KIN.flat().join('|'), D = '[0-9٠-٩۰-۹]', NUMBER = `${D}+(?:[.\\-–]${D}+)*[a-z]?`, GAP = '\\.?\\s*(?:(?:رقم|no\\.|nr\\.)\\s*)?', ENDS = `\\s*:\\s*|[^\\S\\n\\t]*[.–—|-](?:\\s+(?!${D})|$)|[^\\S\\n\\t]*[\\n\\t]\\s*|\\s*$`
const head = (label, end) => new RegExp(`^(\\s*)(${label})(?!\\p{L})(${GAP})(${NUMBER})(?![\\p{L}\\p{N}])(${end})`, 'iu'), PLAIN = head(LABEL, ENDS), STYLED = head(LABEL, `${ENDS}|\\s+`), COUNTED = head('\\p{L}+(?: \\p{L}+)?', `${ENDS}|\\s+`), LOOSE = new RegExp(`^\\s*(?:${LABEL})(?!\\p{L})${GAP}${D}`, 'iu')
const OTHERS = new RegExp(`^\\s*(?:table|tab|tabelle|tableau|tabla|tabella|tabela|таблица|equation|formula|listing|جدول|الجدول)(?!\\p{L})${GAP}${D}`, 'iu'), CAPTIONS = /^(?:caption|beschriftung|légende|leyenda|epígrafe|didascalia|legenda|название объекта|تسمية توضيحية)$/i
const kin = label => { const t = label.toLowerCase().replace(/\.$/, ''); return KIN.find(k => k.includes(t))?.[0] ?? t }, plain = n => n.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)), digits = (n, like) => { const from = /[٠-٩]/.test(like) ? 0x660 : /[۰-۹]/.test(like) ? 0x6f0 : 0; return from ? String(n).replace(/\d/g, d => String.fromCharCode(from + Number(d))) : String(n) }
// { no, lead, label, gap, num, sep, rest, counted }, num: '' when it has the style and no number; or null when this is no caption.
function caption(paper, p) {
  const t = p.text; if (!t.trim() || OTHERS.test(t)) return null; const seq = codes(xmlOf(p)).map(c => /^\s*SEQ\s+(\S+)/i.exec(c.code)?.[1]).find(Boolean); if (seq && /^(?:table|tab|equation|listing|formula)/i.test(seq)) return null
  const styled = CAPTIONS.test(styleOf(paper, p)); if (!seq && !styled && t.length > 200) return null; const m = (seq ? COUNTED : styled ? STYLED : PLAIN).exec(t), year = m && /^\d{4,}$/.test(plain(m[4]))
  if (!m || year && !seq) return seq || styled ? { no: p.no, lead: '', label: '', gap: ' ', num: '', sep: '', rest: t.trim(), counted: seq } : null; return { no: p.no, lead: m[1], label: m[2], gap: m[3], num: m[4], sep: m[5], rest: t.slice(m[0].length), counted: seq }
}
// The line in the cell below or above, where pictures and their captions stand in a table that only holds them in place.
function nextCell(paper, p, way) {
  const x = p.part.xml, [tbl, tr, tc] = ['w:tbl', 'w:tr', 'w:tc'].map(n => holder(x, n, p.at)); if (!tbl || !tr || !tc) return null; const of = (e, n) => kids(x, e.open, e.close).filter(k => k.name === n), rows = of(tbl, 'w:tr'), r = rows[rows.findIndex(k => k.at === tr.at) + way], c = r && of(r, 'w:tc')[of(tr, 'w:tc').findIndex(k => k.at === tc.at)]
  const l = c ? body(paper).filter(q => q.at > c.at && q.end <= c.end && q.text.trim()) : []; return l.length === 1 ? l[0] : null
}
// Which caption belongs to which picture. Whether captions stand above or below is asked once for the whole file: with every picture
// asked alone, a caption between two pictures would go to the wrong one. Gives { of: Map of picture number to caption, above }.
function named(paper) {
  const l = body(paper), at = new Map(l.map((p, i) => [p.no, i])), pics = pictured(paper), isPic = new Set(pics.map(p => p.no)), seen = new Map(), cap = q => { if (!q) return null; if (!seen.has(q.no)) seen.set(q.no, caption(paper, q)); return seen.get(q.no) }
  const beside = (p, way) => { const q = l[at.get(p.no) + way]; return q && q.cell === p.cell ? isPic.has(q.no) ? null : cap(q) : p.cell ? cap(nextCell(paper, p, way)) : null }, sides = pics.map(p => ({ p, self: cap(p), below: beside(p, 1), above: beside(p, -1) }))
  const count = (k, f) => sides.filter(s => !s.self?.num && s[k] && f(s[k])).length, more = [c => c.num, () => true].map(f => count('above', f) - count('below', f)).find(n => n) ?? 0, above = more > 0, order = above ? ['above', 'below'] : ['below', 'above'], of = new Map(), taken = new Set()
  const give = (k, f) => { for (const s of sides) { const c = s[k]; if (c && !of.has(s.p.no) && !taken.has(c.no) && f(c)) { of.set(s.p.no, c); taken.add(c.no) } } }; for (const f of [c => c.num, () => true]) { give('self', f); for (const k of order) give(k, f) } return { of, above }
}

// ---- captions at every picture, numbered in their order
export function captions(paper, step) {
  if (paper.kind !== 'word') throw say('Captions with numbers are for Word files.'); const pics = pictured(paper).map(p => p.no); if (!pics.length) throw say('There is no picture in this document.'); const want = String(step.label ?? '').trim().replace(/[\s.:]+$/, ''), texts = Array.isArray(step.texts) ? step.texts.map(t => String(t ?? '').trim()) : []
  if (texts.length && texts.length !== pics.length) throw say(`There are ${many(pics.length, 'picture')} and ${many(texts.length, 'text')}: give one for each, in their order, or none.`)
  const { of, above } = named(paper), old = pics.map(no => of.get(no) ?? null), have = old.filter(c => c?.num), odd = have.find(c => !/^\d+$/.test(plain(c.num)))
  if (odd) { const eg = `${odd.label}${odd.gap}${odd.num}`; if (old.every(c => c?.num) && !texts.length) return `every picture has a caption, and they were left as they are, because their numbers have parts, such as ${eg}`; throw say(`The captions here have numbers with parts, such as “${eg}”, one row for each chapter. Those are not counted anew by captions, so nothing was changed. Give a single caption its words with set, and put a missing one in with insert and the number that fits its chapter.`) }
  // Without a word given, each keeps its own, and a new one gets the word that is used most.
  const uses = new Map(); for (const c of have) uses.set(kin(c.label), [...(uses.get(kin(c.label)) ?? []), c]); const most = [...uses.values()].sort((a, b) => b.length - a.length)[0], like = most?.[0] ?? old.find(Boolean), usual = want || (most ? most[0].label : 'Figure'), rows = new Map(), fresh = []; let moved = 0
  pics.forEach((no, i) => {
    const c = old[i], label = want || c?.label || usual, k = kin(label), row = rows.get(k) ?? { label, n: 0 }; row.n++; rows.set(k, row); const n = digits(row.n, c?.num || like?.num || ''), m = texts[i] && PLAIN.exec(texts[i]), own = texts[i] && new RegExp(`^${quote(label)}\\s*${n}\\s+`, 'i').exec(texts[i]), words = texts[i] ? texts[i].slice((m ?? own ?? [''])[0].length).trim() : ''
    if (c?.num) { const other = want && want.toLowerCase() !== c.label.toLowerCase(), now = `${c.lead}${other ? want : c.label}${other ? ' ' : c.gap}${n}${words ? `${c.sep.trim() ? c.sep : ': '}${words}` : `${c.sep}${c.rest}`}`; if (paper.now(c.no).text !== now) { moved++; set(paper, { at: c.no, text: now }) } return }
    if (c) { moved++; set(paper, { at: c.no, text: `${label} ${n}: ${words || c.rest}` }); return }
    fresh.push([`${label} ${n}`, words]); const l = body(paper), at = l.findIndex(p => p.no === no), before = above && at ? l[at - 1] : null, start = above && !at, here = start ? 0 : before && before.cell === l[at].cell ? before.no : no, s = style(paper, CAPTIONS), tail = words ? `: ${words}` : ''
    insert(paper, { after: here, ...(like?.counted ? { make: ({ ppr, rpr }) => `<w:p>${ppr}${marked(true, rpr, `${label} `)}${['begin', 'code', 'separate', 'n', 'end'].map(t => `<w:r>${rpr}${t === 'code' ? `<w:instrText xml:space="preserve"> SEQ ${esc(like.counted)} \\* ARABIC </w:instrText>` : t === 'n' ? `<w:t>${n}</w:t>` : `<w:fldChar w:fldCharType="${t}"/>`}</w:r>`).join('')}${tail ? marked(true, rpr, tail) : ''}</w:p>`, count: 1 } : { texts: [like || s ? `${label} ${n}${tail}` : `*${label} ${n}${tail}*`] }), ...(like ? { like: like.no } : s ? { style: s } : {}) })
  })
  if (moved) { const mine = new Set([...named(paper).of.values()].map(c => c.no)), all_ = [...new Set([...have.map(c => c.label), usual].flatMap(w => [w, ...(KIN.find(k => k[0] === kin(w)) ?? [])]))].map(quote).join('|'), re = new RegExp(`(?<!\\p{L})(${all_})(?:s|en)?(?!\\p{L})${GAP}${D}`, 'iu'), told = body(paper).filter(p => !mine.has(p.no) && re.test(p.text)).map(p => p.no); if (told.length) paper.notes.push(`The text itself speaks of a ${usual} by number in paragraph ${told.slice(0, 12).join(', ')}${told.length > 12 ? ' and more' : ''}, and that was not changed: see whether the number still fits`) }
  const bare = fresh.filter(([, w]) => !w).map(([n]) => n); return `${many(pics.length, 'picture')} with ${[...rows.values()].map(r => `${r.label} 1 to ${r.n}`).join(', ')}: ${moved} put right, ${fresh.length} new${bare.length ? ` (${bare.join(', ')} with a number only; texts gives each its words)` : ''}`
}

// ---- a table of contents that Word knows as one
// A list of figures or tables is written with the same word and \c or \a behind it, and is none.
const fields = paper => codes(paper.parts[0].xml).filter(c => /^\s*TOC\b/i.test(c.code) && !/\\[ac]\b/i.test(c.code)).map(c => body(paper).findLast(p => p.at <= c.at && p.end > c.at)?.no)
export function contents(paper, step) {
  if (paper.kind !== 'word') throw say('A table of contents is for Word files.'); const there = fields(paper)[0]; if (there !== undefined) throw say(`There is a table of contents already, from paragraph ${there} on. Word brings it up to date itself.`)
  const deep = Math.max(1, Math.min(6, Number(step.levels) || 2)), heads = body(paper).filter(p => p.text.trim() && levelOf(paper, p) >= 1 && levelOf(paper, p) <= deep); if (!heads.length) throw say('No paragraph has a heading style yet, so there is nothing to list. Give the titles one first, with look and style.')
  const f = (type, more = '') => `<w:r><w:fldChar w:fldCharType="${type}"${more}/></w:r>`, start = `${f('begin', ' w:dirty="true"')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-${deep}" \\h \\z \\u </w:instrText></w:r>${f('separate')}`, title = step.title === undefined ? 'Contents' : String(step.title), top = style(paper, /^toc heading$/i)
  const lines = heads.map((p, i) => { const n = levelOf(paper, p), s = style(paper, new RegExp(`^toc ${n}$`, 'i')); return `<w:p><w:pPr>${s ? `<w:pStyle w:val="${styleId(paper, s)}"/>` : `<w:spacing w:before="0" w:after="40"/><w:ind w:left="${(n - 1) * 360}"/>`}</w:pPr>${i ? '' : start}<w:r><w:t xml:space="preserve">${esc(p.text.trim())}</w:t></w:r>${i === heads.length - 1 ? f('end') : ''}</w:p>` })
  const xml = `${title ? `<w:p>${top ? `<w:pPr><w:pStyle w:val="${styleId(paper, top)}"/></w:pPr>${marked(true, '', title)}` : `<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>${marked(true, '<w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>', title)}`}</w:p>` : ''}${lines.join('')}`
  // Where nothing is said it goes before the first heading, behind the title.
  const i = body(paper).indexOf(heads[0]), after = step.after ?? (i ? body(paper)[i - 1].no : 0); insert(paper, { after, where: step.where, xml, count: lines.length + (title ? 1 : 0) }); return `a table of contents with ${many(heads.length, 'entry', 'entries')}; Word puts in the page numbers when the file is opened there`
}

// ---- how it stands
const bold = x => { const t = [...x.matchAll(/<w:r[\s>][\s\S]*?<\/w:r>/g)].map(m => m[0]).filter(r => /<w:t[\s>]/.test(r)); return t.length > 0 && t.every(r => /<w:b(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(r)) }, sizeOf = x => { const t = [...x.matchAll(/<w:r[\s>][\s\S]*?<\/w:r>/g)].map(m => m[0]).filter(r => /<w:t[\s>]/.test(r)).map(r => Number(/<w:sz w:val="(\d+)"/.exec(r)?.[1] ?? 0)); return t.length && t.every(n => n === t[0]) ? t[0] / 2 : 0 }
// Titles that only look like headings: a short line, all of it bold or large, without a full stop. Word knows nothing of them.
export function disguised(paper) {
  const sizes = new Map(styles(paper).filter(s => s.level !== undefined && s.size).map(s => [s.size, s.name])), near = body(paper), taken = new Set([...named(paper).of.values()].map(c => c.no)), toc = near.findIndex(p => p.no === fields(paper)[0]); if (toc > 0) taken.add(near[toc - 1].no)
  return near.filter((p, i) => { const t = p.text.trim(); if (!t || t.length > 90 || p.cell || heading(paper, p) || taken.has(p.no) || LOOSE.test(t) || /[.,;:!?…]$/.test(t) || !/\p{L}/u.test(t)) return false; const x = xmlOf(p); if (/<w:numPr\b/.test(x) || !(bold(x) || sizeOf(x) >= 13)) return false; return near.slice(i + 1, i + 3).some(q => q.text.trim()) }).map(p => { const s = sizeOf(xmlOf(p)); return { no: p.no, text: p.text.trim(), size: s, like: s ? sizes.get(s) : undefined } })
}
// All of them at once: each like a real heading of the level that has its size. What fits none is told and left to whoever asked.
export function headings(paper, step) {
  if (paper.kind !== 'word') throw say('Heading styles are for Word files.'); const l = disguised(paper), hit = l.filter(f => f.like); if (!l.length) throw say('No line was found that only looks like a heading. To make one, use look with at and style.'); if (!hit.length) throw say(`Which level these are cannot be told by their size: ${l.slice(0, 12).map(f => `[${f.no}] ${short(f.text, 40)}`).join('; ')}. Use look with at and style: "Heading 1" for each level.`)
  for (const name of new Set(hit.map(f => f.like))) { const real = body(paper).find(p => styleOf(paper, p) === name && p.text.trim()), at = hit.filter(f => f.like === name).map(f => f.no).join(','); look(paper, { at, ...(real ? { like: real.no, keep: true } : { style: name }) }) }
  const rest = l.filter(f => !f.like); return `${many(hit.length, 'title')} made real headings: ${hit.slice(0, 20).map(f => `${short(f.text, 40)} (${f.like})`).join(', ')}${hit.length > 20 ? ` and ${hit.length - 20} more` : ''}${rest.length ? `; left, because their size fits no level: ${rest.slice(0, 8).map(f => `[${f.no}] ${short(f.text, 40)}`).join(', ')}` : ''}`
}
// In how many ways are dates written? Whether all are alike now is nothing to be seen in a long text at a glance.
const M_ = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Januar|Februar|März|Mai|Juni|Juli|Oktober|Dezember)', DATES = [`\\d{1,2}\\.? ${M_}\\.? \\d{4}`, `${M_}\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}`, '\\d{4}-\\d{1,2}-\\d{1,2}', '\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}', '\\d{1,2}/\\d{1,2}/\\d{2,4}'].map(s => new RegExp(`(?<![\\d.\\p{L}])${s}(?![\\d\\p{L}])`, 'gu'))
export function datesIn(texts) { const t = texts.join('\n'), l = DATES.map(re => t.match(re) ?? []).filter(x => x.length); return l.length ? `Full dates: ${l.map(x => `${x.length} written like “${x[0]}”`).join(', ')}${l.length === 1 && l[0].length > 1 ? ', all in this one way' : ''}` : '' }
// The empty line between two tables keeps them apart, and a cell that is joined with the one above holds nothing of its own.
const between = p => { const x = p.part.xml; return /<\/w:tbl>\s*$/.test(x.slice(Math.max(0, p.at - 40), p.at)) && /^\s*<w:tbl[\s>]/.test(x.slice(p.end, p.end + 40)) }, joined = p => { if (!p?.cell) return false; const x = p.part.xml, at = Math.max(x.lastIndexOf('<w:tc>', p.at), x.lastIndexOf('<w:tc ', p.at)); return /<w:vMerge(?:\s+w:val="continue")?\s*\/>/.test(x.slice(at, p.at)) }
const line = l => l.length > 30 ? [...l.slice(0, 30), `and ${l.length - 30} more`] : l
export function overview(paper, { heads = true } = {}) {
  if (paper.kind !== 'word') return ''; const out = [], l = body(paper), H = l.filter(p => p.text.trim() && levelOf(paper, p)), by = new Map(); for (const p of H) by.set(levelOf(paper, p), (by.get(levelOf(paper, p)) ?? 0) + 1)
  if (heads) out.push(H.length ? `Real headings: ${[...by].sort((a, b) => a[0] - b[0]).map(([n, k]) => `${k} of level ${n}`).join(', ')}. The first level: ${line(H.filter(p => levelOf(paper, p) === Math.min(...by.keys())).map(p => `[${p.no}] ${short(p.text, 50)}`)).join('; ')}` : 'Real headings: none')
  const fake = disguised(paper); if (fake.length) { const first = H.find(p => levelOf(paper, p) === 1); out.push(`Only look like headings, and have no heading style: ${line(fake.map(f => `[${f.no}] ${short(f.text, 50)} (${f.size ? `${f.size} pt` : 'bold'}${f.like ? `, as large as ${f.like}` : ''})`)).join('; ')}. To make all of them real: {"do":"headings"}; or some with look, at and ${first ? `like:${first.no} or ` : ''}style:"Heading 1"`) }
  const toc = fields(paper); out.push(`Table of contents: ${toc.length ? `a real one, at paragraph ${toc[0]}` : 'none'}`)
  const foot = ['header', 'footer'].filter(w => paper.parts.some(p => p.where === w && codes(p.xml).some(c => /^\s*PAGE\b/i.test(c.code)))); out.push(`Page numbers: ${foot.length ? foot.map(w => w === 'header' ? 'at the top' : 'at the bottom').join(' and ') : 'none'}`)
  const pics = pictured(paper); if (pics.length) { const { of } = named(paper), nos = new Map(l.map((p, i) => [p.no, i])); out.push(`Pictures: ${line(pics.map(p => { const c = of.get(p.no), next = l[l.indexOf(p) + 1]; return `[${p.no}] ${c ? `caption “${short(paper.now(c.no).text, 60)}”${nos.get(c.no) < nos.get(p.no) ? ' above it' : ''}` : `no numbered caption; the next line is “${short(next?.text ?? '', 40)}”`}` })).join('; ')}`) }
  const none = l.slice(0, -1).filter(p => !p.text.trim() && !between(p) && !p.cell && !/<w:(?:drawing|pict|sectPr|br|object)\b/.test(xmlOf(p))).map(p => p.no); if (none.length) out.push(`Empty paragraphs: ${none.length} (${none.slice(0, 12).join(', ')}${none.length > 12 ? ' …' : ''})`)
  const D = datesIn(l.map(p => p.text)); if (D) out.push(D)
  const x = paper.parts[0].xml, T = all(x, 'w:tbl'); T.slice(0, 12).forEach((t, i) => { const ps = l.filter(p => p.at > t.at && p.at < t.end), rows = kids(x, t.open, t.close).filter(k => k.name === 'w:tr').map(r => kids(x, r.open, r.close).filter(k => k.name === 'w:tc').map(c => ps.filter(p => p.at > c.at && p.at < c.end))), says = r => r.map(c => short(c.map(p => p.text).join(' '), 40) || (joined(c[0]) ? '(joined with the cell above)' : '(empty)')).join(' | '), empty = rows.flatMap(r => r.filter(c => c.length && !joined(c[0]) && c.every(p => !p.text.trim() && !/<w:drawing\b|<w:pict\b/.test(xmlOf(p)))).map(c => `[${c[0].no}] in the row “${short(r[0]?.map(p => p.text).join(' ') || '…', 40)}”`))
    out.push(`Table ${i + 1}, paragraphs ${ps[0]?.no}-${ps.at(-1)?.no}, ${many(rows.length, 'row')}: first ${says(rows[0] ?? [])}; ${!heads || rows.length > 24 || rows.length < 3 ? '' : `then ${rows.slice(1, -1).map(says).join(' // ')}; `}last ${says(rows.at(-1) ?? [])}${empty.length ? `. Empty cells: ${empty.slice(0, 10).join(', ')}${empty.length > 10 ? ` and ${empty.length - 10} more` : ''} (set fills one by its number)` : ''}`) })
  return out.join('\n')
}
