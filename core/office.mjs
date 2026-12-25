// Text out of the newer Office files. They are zip archives with XML inside. Only named parts are taken out, straight into
// memory and never onto the disk, with a limit for each: a small archive can hold a very large file. It runs in a thread of
// its own (see take), which is ended when it takes too long, so that a file made for mischief cannot hold up Claudius.
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { pictures as inside } from './pictures.mjs'
import { Zip } from './zip.mjs'

const ROOM = 60 * 1024 * 1024
// On Windows there is no such program, so core/zip.mjs reads the archive there, with the same limit for each part.
let own = null; const system = workerData?.system ?? process.platform
const ours = async (args, limit) => { const list = args[0] === '-Z1', file = args[1]; if (own?.file !== file) own = { file, zip: Zip.open(await readFile(file), { one: Infinity, all: Infinity }) }; if (list) return own.zip.names.join('\n'); const b = own.zip.bytes(args[2], limit); if (!b) throw new Error('no such part'); return b.toString('utf8') }
const zip = (args, limit = ROOM) => system === 'win32' ? ours(args, limit) : new Promise((ok, bad) => execFile('/usr/bin/unzip', args, { maxBuffer: limit, timeout: 20000, encoding: 'utf8', env: { LC_ALL: 'en_US.UTF-8' } }, (e, out) => !e || e.code === 1 ? ok(out) : bad(e)))
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export const unescape = s => s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,8}));/gi, (all, x, d, name) => { if (name) return NAMES[name.toLowerCase()] ?? all; const n = x ? parseInt(x, 16) : Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '' })
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag); return m ? unescape(m[1]) : null }

// Paragraphs as lines. A row of a table is one line, its cells apart by " | ". p, t, row and cell are the names of the parts.
function flow(xml, { p, t, row, cell, gap = [], tab = [] }) {
  const out = []; let line = '', text = false, cells = 0
  for (const m of xml.matchAll(/<(\/?)([\w:]+)([^<>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { if (text) line += unescape(m[5]); continue }
    const [, end, name, , empty] = m
    if (name === t) text = !end && !empty
    else if (tab.includes(name) && !end) line += '\t'; else if (gap.includes(name) && !end) line += cells ? ' ' : '\n'
    else if (name === cell && !empty) { if (end) { line = `${line.trimEnd()} | `; cells-- } else cells++ }
    else if ((name === row || name === p && !cells) && end) { out.push(name === row ? line.replace(/ \| $/, '') : line); line = '' } else if (name === p && end) line += ' '
  }
  if (line.trim()) out.push(line); return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
const list = async file => (await zip(['-Z1', file], 4 * 1024 * 1024)).split('\n')
const numbered = (all, re) => all.map(n => [n, Number(re.exec(n)?.[1])]).filter(x => x[1]).sort((a, b) => a[1] - b[1])

export async function word(file) {
  const all = await list(file), say = x => flow(x, { p: 'w:p', t: 'w:t', row: 'w:tr', cell: 'w:tc', gap: ['w:br', 'w:cr'], tab: ['w:tab'] }), body = say(await zip(['-p', file, 'word/document.xml']))
  const notes = all.includes('word/footnotes.xml') ? say(await zip(['-p', file, 'word/footnotes.xml'])) : ''; return [`${body}${notes ? `\n\nFootnotes:\n${notes}` : ''}`]
}

// The slides in the order in which they are shown, which is not that of their file names: a new one often gets the name of one that
// is gone. The numbers are the same as in outline_file and change_file, so hidden ones count too: [{ part, hidden }].
const folder = (from, to) => to.startsWith('/') ? to.slice(1) : to.split('/').reduce((l, k) => k === '..' ? l.slice(0, -1) : k === '.' ? l : [...l, k], from.split('/').slice(0, -1)).join('/')
const linksOf = xml => [...xml.matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map(m => ({ id: attr(m[1], 'Id'), kind: (attr(m[1], 'Type') ?? '').split('/').at(-1), to: attr(m[1], 'Target') ?? '' }))
async function inOrder(all, get) {
  const main = 'ppt/presentation.xml', links = new Map(linksOf(await get('ppt/_rels/presentation.xml.rels')).map(l => [l.id, folder(main, l.to)])), ids = [...(await get(main)).matchAll(/<(?:\w+:)?sldId\s([^>]*)>/g)].map(m => /(?:^|\s)\w+:id="([^"]*)"/.exec(m[1])?.[1]), l = ids.map(id => links.get(id)).filter(n => n && all.includes(n))
  return l.length ? l : numbered(all, /^ppt\/slides\/slide(\d+)\.xml$/).map(([n]) => n)
}
// One page for each slide, with the notes of the speaker.
export async function slides(file) {
  const all = await list(file), get = async n => all.includes(n) ? zip(['-p', file, n]) : '', say = x => flow(x, { p: 'a:p', t: 'a:t', row: 'a:tr', cell: 'a:tc', gap: ['a:br'] }), out = []; let room = ROOM
  for (const n of (await inOrder(all, get)).slice(0, 500)) {
    const x = await get(n); if ((room -= x.length) < 0) break; const note = linksOf(await get(n.replace(/([^/]+)$/, '_rels/$1.rels'))).find(l => l.kind === 'notesSlide' || /notesSlides\//.test(l.to)), notes = note && folder(n, note.to)
    const spoken = notes && all.includes(notes) ? say((await get(notes)).replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*type="(?:sldNum|dt|hdr|ftr)"[\s\S]*?<\/p:sp>/g, '')) : ''
    out.push(`${/<(?:\w+:)?sld\b[^>]*\sshow="(?:0|false)"/.test(x) ? '(This slide is hidden.)\n' : ''}${say(x)}${spoken ? `\nNotes: ${spoken}` : ''}`)
  }
  return out
}

// A number is a date only by the way it is shown, and that stands in another part of the file.
const dates = xml => { const own = new Map([...xml.matchAll(/<numFmt\s([^>]*)>/g)].map(m => [attr(m[1], 'numFmtId'), attr(m[1], 'formatCode') ?? ''])), kind = id => { const n = Number(id); if (n === 9 || n === 10) return 'percent'; if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return n >= 18 && n !== 22 && n < 45 || n >= 45 ? 'time' : n === 22 ? 'both' : 'date'; const f = (own.get(id) ?? '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''); const d = /[yd]/i.test(f), h = /[hs]/i.test(f); return d && h ? 'both' : d || /^m+$/i.test(f) ? 'date' : h ? 'time' : /%/.test(f) ? 'percent' : null }
  return [...(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '').matchAll(/<xf\s([^>]*)>/g)].map(m => kind(attr(m[1], 'numFmtId') ?? '0')) }
const shown = (v, kind, late) => { const n = Number(v); if (!v || !Number.isFinite(n)) return v; if (!kind) return v.length > 15 && v.includes('.') ? String(Number(n.toPrecision(15))) : v; if (kind === 'percent') return `${+(n * 100).toFixed(4)}%`; const d = new Date(Math.round((n + (late ? 1462 : 0) - 25569) * 86400) * 1000); if (Number.isNaN(+d)) return v; const s = d.toISOString(); return kind === 'date' ? s.slice(0, 10) : kind === 'time' ? s.slice(11, 19) : `${s.slice(0, 10)} ${s.slice(11, 16)}` }
const column = ref => [...(/^[A-Z]+/.exec(ref ?? '')?.[0] ?? '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
// The sheets, each { name, rows }, a row as its cells apart by " | ". Formulas count with the result that was saved.
export async function sheets(file) {
  const all = await list(file), get = async n => all.includes(n) ? zip(['-p', file, n]) : '', book = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels'), late = /date1904="(?:1|true)"/.test(book), kinds = dates(await get('xl/styles.xml'))
  const texts = [...(await get('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => [...(m[1] ?? '').replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(x => unescape(x[1])).join(''))
  const where = new Map([...rels.matchAll(/<Relationship\s([^>]*)>/g)].map(m => [attr(m[1], 'Id'), (attr(m[1], 'Target') ?? '').replace(/^\/?(?:xl\/)?/, 'xl/')])), out = []; let room = ROOM
  for (const m of book.matchAll(/<sheet\s([^>]*)>/g)) {
    const at = where.get(attr(m[1], 'r:id')); if (!at || !/^xl\/worksheets\/[\w.-]+\.xml$/.test(at)) continue
    const xml = await get(at); if ((room -= xml.length) < 0) break; const rows = []
    for (const r of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const cells = []; let next = 1
      for (const c of r[1].matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const k = column(attr(c[1], 'r')) || next, type = attr(c[1], 't'), v = unescape(/<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(c[2] ?? '')?.[1] ?? ''); next = k + 1; if (k > 500) continue
        cells[k - 1] = (type === 's' ? texts[Number(v)] ?? '' : type === 'inlineStr' ? [...(c[2] ?? '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(x => unescape(x[1])).join('') : type === 'b' ? v === '1' ? 'TRUE' : 'FALSE' : type && type !== 'n' ? v : shown(v, kinds[Number(attr(c[1], 's') ?? 0)], late)).replace(/\s*\n\s*/g, ' ')
      }
      const line = Array.from(cells, c => c ?? '').join(' | ').replace(/(?: \| )+$/, ''); if (line) rows.push(line)
    }
    out.push({ name: attr(m[1], 'name') ?? 'Sheet', hidden: /state="(?:hidden|veryHidden)"/.test(m[1]), rows })
  }
  return out
}

// A saved web page as plain text. Nothing in it is run or fetched.
export const web = async text => [unescape(text.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/\s+/g, ' ').replace(/<\/(?:td|th)\s*>/gi, ' | ').replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/section|\/article|\/table|\/ul|\/ol)\b[^<>]*>/gi, '\n').replace(/<[^<>]*>/g, '')).replace(/[ \t]*\n\s*/g, '\n').replace(/ \| *(?=\n|$)/g, '').trim()]

// What pictures are in it, and where. A file that cannot be looked at like this has none for us.
export const pictures = async file => { try { return inside(Zip.open(await readFile(file))) } catch { return [] } }

// Text of the kinds that a Mac reads with its own programs: OpenDocument, RTF and PDF.
export const odt = async file => {
  const x = (await zip(['-p', file, 'content.xml'])).replace(/<(office:annotation|text:tracked-changes|text:note-citation)\b[\s\S]*?<\/\1>/g, ''), body = /<office:text\b[^>]*>([\s\S]*)<\/office:text>/.exec(x)?.[1] ?? ''
  const t = body.replace(/\s*\n\s*/g, ' ').replace(/<text:s(?:\s[^>]*?text:c="(\d{1,3})")?[^>]*\/>/g, (_, n) => ' '.repeat(Number(n ?? 1))).replace(/<text:tab\b[^>]*\/>/g, '\t').replace(/<text:line-break\b[^>]*\/>/g, '\n').replace(/<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>/g, (_, c) => `${c.replace(/<\/text:(?:p|h)>(?=[\s\S]*<text:(?:p|h)\b)/g, ' ').replace(/<\/text:(?:p|h)>/g, '')} | `).replace(/(?: \| )?\s*<\/table:table-row>/g, '\n').replace(/<\/text:(?:p|h)>|<text:(?:p|h)\b[^>]*\/>/g, '\n').replace(/<[^<>]*>/g, '')
  return [unescape(t).trim()]
}
export const rtf = async file => [(await import('./os/rtf.mjs')).text(await readFile(file))], pdf = async file => (await import('./os/pdf.mjs')).text(await readFile(file))

const WAYS = { word, slides, sheets, web, pictures, odt, rtf, pdf }
export const take = (way, what, ms = 25000, system = process.platform) => new Promise((ok, bad) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { office: way, what, system }, resourceLimits: { maxOldGenerationSizeMb: 1024 } }), end = f => x => { clearTimeout(late); w.terminate(); f(x) }, late = setTimeout(() => end(bad)(new Error('It took too long to read.')), ms)
  w.once('message', m => m.bad ? end(bad)(new Error(m.bad)) : end(ok)(m.good)); w.once('error', end(bad))
})
if (!isMainThread && workerData?.office) WAYS[workerData.office](workerData.what).then(good => parentPort.postMessage({ good }), e => parentPort.postMessage({ bad: String(e?.message ?? e).slice(0, 200) }))
