// The pictures inside a Word file, a presentation or a workbook: how many, where they stand and what is said about them, so that
// Claude knows of them, can look at one, and can put it somewhere else. Nothing is unpacked onto the disk.
import { Links } from './parts.mjs'
import { measure } from './picture.mjs'
import { attr, plain } from './xml.mjs'
import { Zip } from './zip.mjs'

const short = (s, n = 70) => { s = String(s ?? '').replace(/[\p{Cc}\p{Cf}“”]+/gu, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }
const tag = (x, name) => new RegExp(`<${name}\\b[^>]*>`).exec(x)?.[0] ?? ''
// Every picture in the order of the file: { no, part, at, about, under, before, after, slide, w, h, ext }. at: where it stands in the text of its part.
export function pictures(zip, most = 200) {
  const links = new Links(zip), main = links.main(), out = [], add = (from, id, more) => { const l = from.find(l => l.id === id && !l.out); if (!l || !zip.has(l.to) || out.length >= most) return null; const p = { no: out.length + 1, part: l.to, ...more }; try { const m = measure(zip.bytes(l.to)); Object.assign(p, { w: m.w, h: m.h, ext: m.ext }) } catch { p.ext = l.to.split('.').at(-1).toLowerCase(); p.odd = true } out.push(p); return p }
  if (main.startsWith('word/')) {
    const x = zip.text(main), own = links.of(main), st = links.first(main, 'styles'), heads = new Set([...(st ? zip.text(st) : '').matchAll(/<w:style\b[^>]*w:styleId="([^"]*)"[^>]*>([\s\S]*?)<\/w:style>/g)].filter(m => /<w:outlineLvl\b|<w:name w:val="(?:heading|title)/i.test(m[2])).map(m => m[1]))
    let text = '', style = '', under = '', before = '', about = '', fresh = [], waits = []
    for (const m of x.matchAll(/<(\/?)w:p(?=[\s>])[^>]*?(\/?)>|<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:pStyle\b[^>]*w:val="([^"]*)"|<wp:docPr\b[^>]*>|<a:blip\b[^>]*?r:embed="([^"]*)"|<v:imagedata\b[^>]*?r:id="([^"]*)"/g)) {
      if (m[3] !== undefined) text += plain(m[3]); else if (m[4] !== undefined) style = m[4]; else if (m[0].startsWith('<wp:docPr')) about = attr(m[0], 'descr') || attr(m[0], 'title') || ''
      // Word writes some pictures twice, the second time for old versions.
      else if (m[5] ?? m[6]) { const id = m[5] ?? m[6]; if (fresh.some(p => p.id === id)) continue; const p = add(own, id, { at: m.index, about: short(about), under, before }); if (p) fresh.push({ id, p }); about = '' }
      else if (m[1]) { const t = short(text); if (t) { for (const p of waits) p.after = t; waits = []; before = t; if (heads.has(style)) under = t } waits.push(...fresh.map(f => f.p)); fresh = []; text = style = '' }
    }
  } else if (main.startsWith('ppt/')) {
    const x = zip.text(main), own = links.of(main); let slide = 0
    for (const e of x.matchAll(/<p:sldId\b[^>]*r:id="([^"]*)"/g)) { const part = own.find(l => l.id === e[1])?.to; if (!part || !zip.has(part)) continue; slide++; const y = zip.text(part), L = links.of(part), title = /<p:sp>(?:(?!<\/p:sp>)[\s\S])*?<p:ph\b[^>]*type="(?:title|ctrTitle)"[\s\S]*?<\/p:sp>/.exec(y)?.[0] ?? '', under = short(plain([...title.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join('')))
      for (const m of y.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)) { const id = attr(tag(m[0], 'a:blip'), 'r:embed'); if (id) add(L, id, { at: m.index, about: short(attr(tag(m[0], 'p:cNvPr'), 'descr')), slide, under }) } }
  } else for (const part of zip.names.filter(n => /^xl\/drawings\/drawing\d+\.xml$/.test(n))) for (const m of zip.text(part).matchAll(/<xdr:pic\b[\s\S]*?<\/xdr:pic>/g)) { const id = attr(tag(m[0], 'a:blip'), 'r:embed'); if (id) add(links.of(part), id, { at: m.index, about: short(attr(tag(m[0], 'xdr:cNvPr'), 'descr')) }) }
  return out
}
// How each is told to Claude. id: the number of its file, such as f1. no: the paragraph it stands in, when that is known.
export const lines = (list, id, no = () => null) => list.map(p => { const n = no(p); return `${id}#${p.no}: ${[p.slide && `on slide ${p.slide}`, n && `in paragraph ${n}`, p.under && `under “${p.under}”`, p.before && p.before !== p.under && `after “${p.before}”`, p.after && `before “${p.after}”`, p.about && `it shows: “${p.about}”`, p.w ? `${p.w} × ${p.h}` : null, p.odd && `of the kind ${p.ext}, which cannot be put elsewhere here`].filter(Boolean).join(', ')}` })
export const HOW = 'To see one of the pictures, read_file with its number, such as f1#1. To put one on a slide or into a document, give that number as picture to make_file or change_file.'
export const one = (bytes, no) => { const zip = Zip.open(bytes), l = pictures(zip), p = l[no - 1]; return p ? { ...p, bytes: zip.bytes(p.part), all: l.length } : { all: l.length } }
