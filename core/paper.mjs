// A document that is being changed: a Word file, slides, or plain text. It hands out the paragraphs of all its parts under one
// numbering, which stays the same during one job even when paragraphs come or go, and it proves in the end that only that was
// changed which was meant to be.
import { crc32 } from 'node:zlib'
import * as csv from './csv.mjs'
import { Links } from './parts.mjs'
import { KINDS, apply, bones, looks, paragraphs } from './runs.mjs'
import { all, attr, inner, kid, kids, say, sound, usual, whole } from './xml.mjs'
import { Zip } from './zip.mjs'

const WHERE = { header: 'header', footer: 'footer', footnotes: 'footnote', endnotes: 'endnote', chart: 'chart', diagramData: 'diagram' }
export class Paper {
  constructor(bytes, kind, { name = '' } = {}) {
    this.kind = kind; this.bytes = bytes; this.notes = []; this.parts = []
    if (kind === 'plain') { const mark = bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])); this.mark = mark; let t; try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(mark ? bytes.subarray(3) : bytes) } catch { throw say('This text file is written in an old way of coding letters, so it was not touched. The user can save it as UTF-8.') } if (t.includes('\0')) throw say('This is no text file.'); this.parts = [{ name: 'text', where: 'body', kind: 'plain', xml: t }]; if (/\.[ct]sv$/i.test(name)) this.sep = csv.between(t, name) }
    else if (kind === 'word' || kind === 'deck') { this.zip = Zip.open(bytes); this.links = new Links(this.zip); this.main = this.links.main(); usual(this.zip, new RegExp(kind === 'word' ? '^word/[^/]*\\.xml$' : '^ppt/(?:[^/]*|slides/[^/]*|notesSlides/[^/]*|slideLayouts/[^/]*|slideMasters/[^/]*)\\.xml$')); if (!new RegExp(kind === 'word' ? '<w:document[\\s>]' : '<p:presentation[\\s>]').test(this.zip.text(this.main))) throw say('The file is built in a rare way that cannot be changed here, and it was not touched. Open it in its app and save it once more, or work in the app.'); const type = this.links.type(this.main) ?? ''; if (kind === 'word' ? !/wordprocessingml|ms-word/.test(type) : !/presentationml|ms-powerpoint/.test(type)) throw say('What is in the file does not fit its name, so it was not touched.'); if (this.zip.names.some(n => /^_xmlsignatures\//.test(n))) this.signed = true; kind === 'word' ? this.#word() : this.#deck() }
    for (const p of this.parts) { p.was = p.xml; p.nos = null } let no = 0; for (const p of this.parts) { p.list = this.#read(p); p.nos = p.list.map(() => ++no) } this.top = no; this.old = new Set(Array.from({ length: no }, (_, i) => i + 1)); this.#stamp()
  }
  #part(name, where, kind, more = {}) { if (this.zip.has(name) && !this.parts.some(p => p.name === name)) this.parts.push({ name, where, kind, xml: this.zip.text(name), ...more }) }
  #word() {
    const L = this.links.of(this.main), set = L.find(l => l.kind === 'settings'), s = set ? this.zip.text(set.to) : ''; if (/<w:documentProtection\b[^>]*w:enforcement="(?:1|true|on)"/.test(s)) throw say('The document is protected against editing, so it was not touched. The user can take the protection off in Word, under Review.')
    this.tracks = /<w:trackRevisions(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(s); this.loose = /<w:doNotTrackFormatting(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(s); this.#part(this.main, 'body', 'word'); for (const k of ['header', 'footer', 'footnotes', 'endnotes']) for (const l of L.filter(l => l.kind === k && !l.out)) this.#part(l.to, WHERE[k], 'word')
    for (const k of ['chart', 'diagramData', 'diagramDrawing']) for (const l of L.filter(l => l.kind === k && !l.out)) this.#part(l.to, k === 'chart' ? 'chart' : 'diagram', 'deck')
    const x = this.parts[0].xml, bound = all(x, 'w:dataBinding').length; if (bound) this.notes.push(`${bound} form ${bound === 1 ? 'field takes its text' : 'fields take their texts'} from hidden data; Word may show the old text there again`); const c = L.find(l => l.kind === 'comments'); if (c) this.comments = all(this.zip.text(c.to), 'w:comment').length
  }
  #deck() {
    const x = this.zip.text(this.main); if (/<p:modifyVerifier\b/.test(x)) throw say('The presentation is protected against editing, so it was not touched. The user can take the protection off in PowerPoint.'); const L = this.links.of(this.main); this.slides = []
    for (const e of all(x, 'p:sldId')) { const l = L.find(l => l.id === attr(e.tag, 'r:id')); if (!l || !this.zip.has(l.to)) continue; const n = this.slides.push(l.to), own = this.links.of(l.to); this.#part(l.to, 'slide', 'deck', { slide: n }); for (const k of own) { if (k.kind === 'notesSlide') this.#part(k.to, 'notes', 'deck', { slide: n }); else if (k.kind === 'chart') this.#part(k.to, 'chart', 'deck', { slide: n }); else if (k.kind === 'diagramData' || k.kind === 'diagramDrawing') this.#part(k.to, 'diagram', 'deck', { slide: n }) } }
    for (const n of this.zip.names.filter(n => /^ppt\/slide(?:Masters|Layouts)\/[^/]+\.xml$/.test(n))) this.#part(n, 'layout', 'deck')
  }
  #read(p) { return paragraphs(p.xml, p.kind === 'plain' ? 'plain' : KINDS[p.kind]) }
  #stamp() { for (const p of this.parts) p.list.forEach((q, i) => { q.part = p; q.no = p.nos[i]; q.where = p.where; q.slide = p.slide }) }
  // All paragraphs. where: body, notes, headers and so on, or nothing for everything that a reader sees.
  list(where) { const w = String(where ?? 'all').toLowerCase().replace(/s$/, ''); return this.parts.filter(p => w === 'all' ? p.where !== 'layout' : w === 'everything' ? true : p.where === w || w === 'note' && ['notes', 'footnote', 'endnote'].includes(p.where) || w === 'slide' && p.where === 'slide').flatMap(p => p.list) }
  // “12”, “3-7, 9” by number; “slide 4” or “slides 2-5” for all on them.
  pick(at) {
    const out = [], s = Array.isArray(at) ? at.join(',') : String(at ?? ''), sl = /^\s*slides?\s+(.*)$/i.exec(s); for (const part of (sl ? sl[1] : s).split(',')) { const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(part); if (!m) throw say(`“${part.trim().slice(0, 40)}” is no number of a paragraph. Take the numbers from outline_file, such as 12 or 3-7.`); const a = +m[1], b = +(m[2] ?? m[1]), l = sl ? this.parts.filter(p => p.slide >= a && p.slide <= b && p.where === 'slide').flatMap(p => p.list) : this.parts.flatMap(p => p.list).filter(p => p.no >= a && p.no <= b); if (!l.length) throw say(sl ? `There is no slide ${part.trim()}. There are ${this.slides?.length ?? 0}.` : `There is no paragraph ${part.trim()}. There are ${this.top}.`); for (const p of l) out.push(p) } return [...new Set(out)]
  }
  // A paragraph by its number, as it stands now.
  now(no) { return this.numbers().get(no) ?? null }
  numbers() { return new Map(this.parts.flatMap(p => p.list).map(p => [p.no, p])) }
  one(no) { const l = this.pick(no); if (l.length !== 1) throw say('Give one number here.'); return l[0] }
  looks(p) { return p.part.kind === 'plain' ? [{ from: 0, to: p.text.length, look: '' }] : looks(p.part.xml, p, KINDS[p.part.kind]) }

  // Who proposes a change, and when, with a new number each time.
  mark() { return this.mark_ ??= { who: 'Claudius', when: `${new Date().toISOString().slice(0, 19)}Z`, id: 1 + this.parts.reduce((n, p) => { if (p.kind === 'word') for (const m of p.xml.matchAll(/w:id="(\d{1,9})"/g)) n = Math.max(n, Number(m[1])); return n }, 900000) } }
  by = () => { const m = this.mark(); return ` w:id="${m.id++}" w:author="${m.who}" w:date="${m.when}"` }
  // New words in the old place. raw: whoever made them for a table in plain text saw the whole line. track: as changes that a person can accept or turn down in Word.
  reword(changes, { track = false, raw = false } = {}) {
    const by = new Map(); for (const c of changes) { if (!by.has(c.p.part)) by.set(c.p.part, []); by.get(c.p.part).push(c) }
    for (const [part, list] of by) {
      const kind = part.kind === 'plain' ? 'plain' : KINDS[part.kind], t = track && part.kind === 'word' ? this.mark() : null, was = part.xml, plan = new Map(); for (const c of list) plan.has(c.p) ? plan.get(c.p).push(c) : plan.set(c.p, [c])
      if (this.sep) { this.#cells(part, list, raw); continue }
      const wants = part.list.map(p => plan.has(p) ? put(p, plan.get(p)) : p.text), hard = list.some(c => c.hard || kind !== 'plain' && /[\n\t]/.test(c.put))
      part.xml = apply(was, list, { kind, track: t }); part.list = this.#read(part); if (part.list.length !== wants.length || part.list.some((p, i) => p.text !== wants[i])) throw new Error('proof: the text is not what was planned'); if (!t && bones(was, kind, hard) !== bones(part.xml, kind, hard)) throw new Error('proof: more than letters changed') }
    this.#stamp()
  }
  // The same in a table in plain text, where a comma in a new word may not make a new field.
  #cells(part, list, raw) {
    const was = part.xml, lines = part.list.length, cuts = list.map(c => { const a = c.p.at + c.from; return [a, a + c.to - c.from, c.put.replace(/[\r\n]+/g, ' ')] }), now = csv.put(was, this.sep, cuts, { raw }); if (now === null) throw say('This change goes over the border between two fields of the table, so nothing was written. Give the whole line anew with set.')
    const a = csv.fields(was, this.sep), b = csv.fields(now, this.sep); if (!raw && (a.length !== b.length || a.some((f, i) => f.row !== b[i].row || !cuts.some(c => c[0] <= f.b && c[1] >= f.a) && csv.says(was, f) !== csv.says(now, b[i])))) throw new Error('proof: the rows of the table are not what was planned')
    part.xml = now; part.list = this.#read(part); if (part.list.length !== lines) throw new Error('proof: the lines do not add up')
  }
  // A part with paragraphs that came or went. at: index of the first one that is different, gone and fresh: how many went and came there.
  remake(part, xml, at = 0, gone = 0, fresh = 0) { const nos = [...part.nos]; nos.splice(at, gone, ...Array(fresh).fill(null)); this.renew(part, xml, nos) }
  // The same for many places at once: nos are the numbers of all its paragraphs afterwards.
  renew(part, xml, nos) { part.xml = xml; part.list = this.#read(part); part.nos = nos.map(n => n ?? ++this.top); if (part.nos.length !== part.list.length) throw new Error('proof: the paragraphs do not add up'); this.#stamp() }
  // What was changed so far goes into the archive; and the parts are read again after slides came or went. Paragraphs keep their numbers, new ones get new numbers.
  settle() { for (const p of this.parts) if (p.xml !== p.was) { if (!sound(p.xml)) throw new Error('proof: a tag is not closed'); this.zip.set(p.name, p.xml); p.was = p.xml } }
  refresh() { const old = new Map(this.parts.map(p => [p.name, p])); this.parts = []; this.layouts_ = null; this.#deck(); for (const p of this.parts) { p.was = p.xml; p.list = this.#read(p); const o = old.get(p.name); p.nos = o && o.nos.length === p.list.length ? o.nos : p.list.map(() => ++this.top) } this.#stamp() }
  save() {
    if (this.kind === 'plain') { const b = Buffer.from(this.parts[0].xml); return this.mark ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), b]) : b }
    this.settle(); return this.zip.save()
  }
}
const put = (p, list) => { let s = '', at = 0; for (const c of [...list].sort((x, y) => x.from - y.from || x.to - y.to)) { s += p.text.slice(at, c.from) + (p.part.kind === 'plain' ? c.put.replace(/[\r\n]+/g, ' ') : c.put); at = c.to } return s + p.text.slice(at) }

// Which parts of the archive point at something that is not there: as “part > name”. Office programs call such a file damaged.
const lost = (z, only = null) => { const out = new Set(); for (const n of z.names) { if (/\.rels$/.test(n)) { const from = n.replace(/(^|\/)_rels\//, '$1').replace(/\.rels$/, ''); for (const l of new Links(z).of(from)) if (!l.out && l.to && !/^#/.test(l.to) && !z.has(decode(l.to)) && !z.has(l.to)) out.add(`${n} > ${l.to}`) } else if (/\.xml$/.test(n) && (!only || only.has(n))) { const ids = new Set(new Links(z).of(n).map(l => l.id)); for (const m of z.text(n).matchAll(/\sr:(?:id|embed|link|pict|dm|lo|qs|cs)="([^"]+)"/g)) if (!ids.has(m[1])) out.add(`${n} > ${m[1]}`) } } return out }, decode = s => { try { return decodeURIComponent(s) } catch { return s } }
// Reads the new file once more, as somebody who knows nothing, and compares it with the old one part by part. Gives which parts are
// different; throws when a part that nobody wanted to change is, when something points at a part that is gone, or when the archive is not sound.
export function prove(old, now, meant) {
  const A = Zip.open(old), B = Zip.open(now), touched = []; for (const n of B.names) { const b = B.bytes(n), a = A.has(n) ? A.by.get(n) : null; if (a && a.crc === crc32(b) && a.full === b.length) continue; touched.push(n); if (/\.(?:xml|rels)$/.test(n) && !sound(b.toString('utf8').replace(/^\ufeff/, ''))) throw new Error(`proof: ${n} is not sound`); if (!meant(n)) throw new Error(`proof: ${n} was changed as well`) }
  for (const n of A.names) if (!B.has(n) && !meant(n)) throw new Error(`proof: ${n} is missing`)
  const only = new Set(touched), before = touched.length || A.names.some(n => !B.has(n)) ? lost(A, only) : null; if (before) for (const x of lost(B, only)) if (!before.has(x)) throw new Error(`proof: ${x} is missing`); return touched
}
export { all, attr, inner, kid, kids, whole }
