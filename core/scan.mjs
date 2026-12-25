// Many files at once: which of them are the same, which nearly, and in which some words stand. It only gets texts and marks of
// files that may be read (core/files.mjs), and knows nothing about any task.
import { fits, places } from './find.mjs'

const clip = (s, n = 90) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }
const flat = s => String(s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
// Three words in a row, for each place in the text. Short texts, and those without spaces, by their letters.
function pieces(s, most) { const w = s.match(/[\p{L}\p{N}]+/gu) ?? [], out = new Set(), by = w.length > 12 ? w : [...s.replace(/\s/g, '')], n = w.length > 12 ? 3 : 4; for (let i = 0; i + n <= by.length && out.size < most; i++) out.add(by.slice(i, i + n).join(' ')); return out }
const only = (a, b) => { const has = new Set(b.split('\n').map(flat)); return a.split('\n').filter(l => l.trim() && !has.has(flat(l))).slice(0, 3).map(l => clip(l)) }

// files: [{ name, mark, text }]. mark: the same for files with the very same content, or null. text: null when there is none to read.
// Gives { same: [{ files, how }], nearly: [{ a, b, alike, onlyA, onlyB }] }, all by their place in the list.
export function compare(files) {
  const most = Math.max(800, Math.min(6000, Math.round(600000 / Math.max(1, files.length))))
  const by = new Map(); files.forEach((f, i) => { const t = f.text ? flat(f.text) : '', k = f.mark ? `m${f.mark}` : t ? `t${t}` : `n${i}`; if (!by.has(k)) by.set(k, { all: [], t }); by.get(k).all.push(i) })
  // The same text in two files that are not the same byte for byte, such as one that was saved again or in another kind of file.
  const groups = []; const texts = new Map(); for (const g of by.values()) { const was = g.t && texts.get(g.t); if (was) { was.all.push(...g.all); was.how = 'the same text' } else { const x = { ...g, how: files[g.all[0]].mark ? 'the very same content' : 'the same text' }; groups.push(x); if (g.t) texts.set(g.t, x) } }
  const same = groups.filter(g => g.all.length > 1).map(g => ({ files: g.all, how: g.how })), rest = groups.filter(g => g.t).map(g => ({ i: g.all[0], set: pieces(g.t, most) })).filter(g => g.set.size > 3), where = new Map(), nearly = []
  rest.forEach((g, k) => { for (const p of g.set) { const l = where.get(p); if (l) l.push(k); else where.set(p, [k]) } })
  // What stands in very many of them, such as a letterhead, is only counted between neighbours.
  const shared = new Map(); for (const l of where.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < (l.length < 60 ? l.length : Math.min(l.length, a + 2)); b++) { const k = l[a] * 4096 + l[b]; shared.set(k, (shared.get(k) ?? 0) + 1) }
  for (const [k, n] of shared) { const a = rest[Math.floor(k / 4096)], b = rest[k % 4096], small = Math.min(a.set.size, b.set.size), big = Math.max(a.set.size, b.set.size), alike = n / (small + big - n); if (alike >= 0.55 || n / small >= 0.85 && small / big >= 0.4) nearly.push({ a: a.i, b: b.i, alike: Math.min(99, Math.round(alike * 100)), onlyA: only(files[a.i].text, files[b.i].text), onlyB: only(files[b.i].text, files[a.i].text) }) }
  return { same, nearly: nearly.sort((x, y) => y.alike - x.alike) }
}
// Where words stand: for each file that has them { i, places }, the best first. finds: several things to look for, each on its own.
export async function search(files, finds, { each = 4, most = 60 } = {}) {
  const hits = []; for (const [i, f] of files.entries()) { if (!f.text) continue; if (i % 8 === 7) await new Promise(setImmediate); const l = finds.map(q => ({ q, ...fits(f.text, q) })).filter(h => h.best); if (l.length) hits.push({ i, l }) }
  const top = finds.map(q => Math.max(0, ...hits.flatMap(h => h.l.filter(x => x.q === q).map(x => x.best)))), out = []; let room = most
  for (const h of hits.map(h => ({ ...h, l: h.l.filter(x => { const t = top[finds.indexOf(x.q)]; return t < 2 || x.best > 1 }) })).filter(h => h.l.length).sort((a, b) => Math.max(...b.l.map(x => x.best)) - Math.max(...a.l.map(x => x.best)) || b.l.length - a.l.length || a.i - b.i)) {
    const said = [...new Set(h.l.flatMap(x => places(files[h.i].text, x.q, { most: each, around: 90 }).map(p => p.replace(/\s*\n\s*/g, ' / '))))].slice(0, Math.max(0, Math.min(each * 2, room))); room -= said.length; out.push({ i: h.i, places: said, part: h.l.every(x => x.best < 2) }) }
  return out
}
