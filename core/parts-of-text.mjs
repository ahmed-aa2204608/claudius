// What a long Word file has beside its words: headings, a table of contents, pictures with captions, page numbers. It says how these
// stand, by what is in the file and not by what somebody says of it, and it can put in a table of contents and captions.
import { all, esc, inner, kids, say } from './xml.mjs'
import { heading, insert, levelOf, look, marked, set, styleId, styleOf, styles } from './word.mjs'

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`, short = (s, n = 70) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }
const CAPTION = /^\s*(figures?|fig\.?|pictures?|image|photo|abbildung|abb\.?|bild|ill\.?|illustration|figura|imagen|الشكل|شكل|صورة)\s*(\d+)?\s*([:.–—-]?)\s*/iu
const body = paper => paper.parts[0].list, xmlOf = p => p.part.xml.slice(p.at, p.end), own = (paper, p) => body(paper).some(q => q !== p && q.at > p.at && q.end < p.end) ? null : p
export const pictured = paper => body(paper).filter(p => /<a:blip\b|<v:imagedata\b/.test(xmlOf(p)) && own(paper, p))
// The line that names a picture: right under it, in the same paragraph, or right above it.
function captionOf(paper, p, taken = new Set()) {
  const l = body(paper), i = l.indexOf(p), fits = q => q && !taken.has(q.no) && q.text.trim() && q.text.length < 200 && CAPTION.test(q.text) && /\d/.test(q.text.slice(0, 24)); return [p, l[i + 1], l[i - 1]].find(fits) ?? null
}
const style = (paper, re) => styles(paper).find(s => re.test(s.name))?.name

// ---- captions under every picture, numbered in their order
export function captions(paper, step) {
  if (paper.kind !== 'word') throw say('Captions with numbers are for Word files.'); const pics = pictured(paper).map(p => p.no); if (!pics.length) throw say('There is no picture in this document.'); const label = String(step.label ?? 'Figure').trim() || 'Figure', texts = Array.isArray(step.texts) ? step.texts.map(t => String(t ?? '').trim()) : [], taken = new Set(), old = pics.map(no => { const c = captionOf(paper, paper.now(no), taken); if (c) taken.add(c.no); return c?.no ?? null }), like = old.find(Boolean); let fresh = [], moved = 0
  if (texts.length && texts.length !== pics.length) throw say(`There are ${many(pics.length, 'picture')} and ${many(texts.length, 'text')}: give one for each, in their order, or none.`)
  pics.forEach((no, i) => {
    const c = old[i] && paper.now(old[i]), rest = texts[i] ? texts[i].replace(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\d+\\s*[:.–—-]?\\s*`, 'i'), '') : c ? c.text.replace(CAPTION, '') : ''
    const now = `${label} ${i + 1}${rest ? `: ${rest}` : ''}`; if (c) { if (c.text !== now) { moved++; set(paper, { at: c.no, text: now }) } return }
    fresh.push(i + 1); const named = style(paper, /^caption$|^beschriftung$|^légende$/i); insert(paper, { after: no, texts: [like || named ? now : `*${now}*`], ...(like ? { like } : named ? { style: named } : {}) })
  })
  const marks = new Set(pictured(paper).map(p => captionOf(paper, p)?.no)), told = moved ? body(paper).filter(p => !marks.has(p.no) && new RegExp(`\\b${label}\\s+\\d+`, 'i').test(p.text)).map(p => p.no) : []; if (told.length) paper.notes.push(`The text itself speaks of a ${label} by number in paragraph ${told.slice(0, 12).join(', ')}, and that was not changed: see whether the number still fits`)
  const bare = pics.map((_, i) => i + 1).filter(i => fresh.includes(i) && !texts[i - 1]); return `${many(pics.length, 'picture')} with ${label} 1 to ${pics.length}: ${moved} put right, ${fresh.length} new${bare.length ? ` (${label} ${bare.join(', ')} with a number only; texts gives each its words)` : ''}`
}

// ---- a table of contents that Word knows as one
const fields = paper => [...paper.parts[0].xml.matchAll(/<w:instrText\b[^>]*>\s*TOC\b|w:instr="\s*TOC\b/g)].map(m => body(paper).findLast(p => p.at <= m.index && p.end > m.index)?.no)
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
  const sizes = new Map(styles(paper).filter(s => s.level !== undefined && s.size).map(s => [s.size, s.name])), near = body(paper), taken = new Set(pictured(paper).map(p => captionOf(paper, p)?.no)), toc = near.findIndex(p => p.no === fields(paper)[0]); if (toc > 0) taken.add(near[toc - 1].no)
  return near.filter((p, i) => { const t = p.text.trim(); if (!t || t.length > 90 || p.cell || heading(paper, p) || taken.has(p.no) || /[.,;:!?…]$/.test(t) || !/\p{L}/u.test(t)) return false; const x = xmlOf(p); if (/<w:numPr\b/.test(x) || !(bold(x) || sizeOf(x) >= 13)) return false; return near.slice(i + 1, i + 3).some(q => q.text.trim()) }).map(p => { const s = sizeOf(xmlOf(p)); return { no: p.no, text: p.text.trim(), size: s, like: s ? sizes.get(s) : undefined } })
}
// All of them at once: each like a real heading of the level that has its size. What fits none is told and left to whoever asked.
export function headings(paper, step) {
  if (paper.kind !== 'word') throw say('Heading styles are for Word files.'); const l = disguised(paper), hit = l.filter(f => f.like); if (!l.length) throw say('No line was found that only looks like a heading. To make one, use look with at and style.'); if (!hit.length) throw say(`Which level these are cannot be told by their size: ${l.slice(0, 12).map(f => `[${f.no}] ${short(f.text, 40)}`).join('; ')}. Use look with at and style: "Heading 1" for each level.`)
  for (const name of new Set(hit.map(f => f.like))) { const real = body(paper).find(p => styleOf(paper, p) === name && p.text.trim()), at = hit.filter(f => f.like === name).map(f => f.no).join(','); look(paper, { at, ...(real ? { like: real.no } : { style: name }) }) }
  const rest = l.filter(f => !f.like); return `${many(hit.length, 'title')} made real headings: ${hit.slice(0, 20).map(f => `${short(f.text, 40)} (${f.like})`).join(', ')}${hit.length > 20 ? ` and ${hit.length - 20} more` : ''}${rest.length ? `; left, because their size fits no level: ${rest.slice(0, 8).map(f => `[${f.no}] ${short(f.text, 40)}`).join(', ')}` : ''}`
}
// In how many ways are dates written? Whether all are alike now is nothing to be seen in a long text at a glance.
const M_ = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Januar|Februar|März|Mai|Juni|Juli|Oktober|Dezember)', DATES = [`\\d{1,2}\\.? ${M_}\\.? \\d{4}`, `${M_}\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}`, '\\d{4}-\\d{1,2}-\\d{1,2}', '\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}', '\\d{1,2}/\\d{1,2}/\\d{2,4}'].map(s => new RegExp(`(?<![\\d.\\p{L}])${s}(?![\\d\\p{L}])`, 'gu'))
export function datesIn(texts) { const t = texts.join('\n'), l = DATES.map(re => t.match(re) ?? []).filter(x => x.length); return l.length ? `Full dates: ${l.map(x => `${x.length} written like “${x[0]}”`).join(', ')}${l.length === 1 && l[0].length > 1 ? ', all in this one way' : ''}` : '' }
const line = l => l.length > 30 ? [...l.slice(0, 30), `and ${l.length - 30} more`] : l
export function overview(paper, { heads = true } = {}) {
  if (paper.kind !== 'word') return ''; const out = [], l = body(paper), H = l.filter(p => p.text.trim() && levelOf(paper, p)), by = new Map(); for (const p of H) by.set(levelOf(paper, p), (by.get(levelOf(paper, p)) ?? 0) + 1)
  if (heads) out.push(H.length ? `Real headings: ${[...by].sort((a, b) => a[0] - b[0]).map(([n, k]) => `${k} of level ${n}`).join(', ')}. The first level: ${line(H.filter(p => levelOf(paper, p) === Math.min(...by.keys())).map(p => `[${p.no}] ${short(p.text, 50)}`)).join('; ')}` : 'Real headings: none')
  const fake = disguised(paper); if (fake.length) { const first = H.find(p => levelOf(paper, p) === 1); out.push(`Only look like headings, and have no heading style: ${line(fake.map(f => `[${f.no}] ${short(f.text, 50)} (${f.size ? `${f.size} pt` : 'bold'}${f.like ? `, as large as ${f.like}` : ''})`)).join('; ')}. To make all of them real: {"do":"headings"}; or some with look, at and ${first ? `like:${first.no} or ` : ''}style:"Heading 1"`) }
  const toc = fields(paper); out.push(`Table of contents: ${toc.length ? `a real one, at paragraph ${toc[0]}` : 'none'}`)
  const foot = ['header', 'footer'].filter(w => paper.parts.some(p => p.where === w && /instrText[^>]*>\s*PAGE\b|w:instr="\s*PAGE\b/.test(p.xml))); out.push(`Page numbers: ${foot.length ? foot.map(w => w === 'header' ? 'at the top' : 'at the bottom').join(' and ') : 'none'}`)
  const pics = pictured(paper); if (pics.length) { const taken = new Set(); out.push(`Pictures: ${line(pics.map(p => { const c = captionOf(paper, p, taken); if (c) taken.add(c.no); const next = l[l.indexOf(p) + 1]; return `[${p.no}] ${c ? `caption “${short(c.text, 60)}”${l.indexOf(c) < l.indexOf(p) ? ' above it' : ''}` : `no numbered caption; the next line is “${short(next?.text ?? '', 40)}”`}` })).join('; ')}`) }
  const none = l.slice(0, -1).filter(p => !p.text.trim() && !p.cell && !/<w:(?:drawing|pict|sectPr|br|object)\b/.test(xmlOf(p))).map(p => p.no); if (none.length) out.push(`Empty paragraphs: ${none.length} (${none.slice(0, 12).join(', ')}${none.length > 12 ? ' …' : ''})`)
  const D = datesIn(l.map(p => p.text)); if (D) out.push(D)
  const x = paper.parts[0].xml, T = all(x, 'w:tbl'); T.slice(0, 12).forEach((t, i) => { const ps = l.filter(p => p.at > t.at && p.at < t.end), rows = kids(x, t.open, t.close).filter(k => k.name === 'w:tr').map(r => kids(x, r.open, r.close).filter(k => k.name === 'w:tc').map(c => ps.filter(p => p.at > c.at && p.at < c.end))), says = r => r.map(c => short(c.map(p => p.text).join(' '), 40) || '(empty)').join(' | '), empty = rows.flatMap(r => r.filter(c => c.length && c.every(p => !p.text.trim() && !/<w:drawing\b|<w:pict\b/.test(xmlOf(p)))).map(c => `[${c[0].no}] in the row “${short(r[0]?.map(p => p.text).join(' ') || '…', 40)}”`))
    out.push(`Table ${i + 1}, paragraphs ${ps[0]?.no}-${ps.at(-1)?.no}, ${many(rows.length, 'row')}: first ${says(rows[0] ?? [])}; ${!heads || rows.length > 24 || rows.length < 3 ? '' : `then ${rows.slice(1, -1).map(says).join(' // ')}; `}last ${says(rows.at(-1) ?? [])}${empty.length ? `. Empty cells: ${empty.slice(0, 10).join(', ')}${empty.length > 10 ? ` and ${empty.length - 10} more` : ''} (set fills one by its number)` : ''}`) })
  return out.join('\n')
}
