// The text of ordinary PDF files, for systems that have no reader of their own. Small on purpose: Flate and ASCII streams, simple fonts, and
// composite fonts that say which letters their signs are (ToUnicode). A page whose letters cannot be told gives no text, never wrong
// letters. Nothing is drawn, run or fetched. It runs in a thread with a time limit, see take in core/office.mjs.
import { inflateSync, constants } from 'node:zlib'

const MOST = 12000000, ROOM = 60 * 1024 * 1024
// The parts of the language: numbers, names as '/Name', { text }, { ref }, lists, Map for << >>, and { op } for everything else.
class Reader {
  constructor(s, at = 0) { this.s = s; this.at = at }
  #m(re) { re.lastIndex = this.at; const m = re.exec(this.s); if (m) this.at = re.lastIndex; return m }
  next(deep = 0) {
    this.#m(/(?:[\s\0]+|%[^\r\n]*)*/y); if (this.at >= this.s.length || deep > 60) return undefined; const c = this.s[this.at]; let m
    if ((m = this.#m(/(\d+)\s+\d+\s+R(?![\w])/y))) return { ref: Number(m[1]) }
    if ((m = this.#m(/[+-]*\d*\.?\d+(?:-\d+)?|[+-]?\d+\./y))) return parseFloat(m[0].replace(/^[+-]*(?=[+-])/, '')) || 0
    if ((m = this.#m(/\/([^\s\0()<>[\]{}\/%]*)/y))) return `/${m[1].replace(/#([\da-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))}`
    if (c === '(') return { text: this.#string() }
    if (this.s.startsWith('<<', this.at)) { this.at += 2; const d = new Map(); for (let k; (k = this.next(deep + 1)) !== undefined && k?.op !== '>>';) { if (typeof k !== 'string') continue; const v = this.next(deep + 1); if (v === undefined || v?.op === '>>') break; d.set(k.slice(1), v) } return d }
    if ((m = this.#m(/<([\da-f\s]*)>/iy))) { const h = m[1].replace(/\s/g, ''); return { text: Buffer.from(h.length % 2 ? `${h}0` : h, 'hex').toString('latin1') } }
    if (c === '[') { this.at++; const l = []; for (let v; (v = this.next(deep + 1)) !== undefined && v?.op !== ']';) l.push(v); return l }
    m = this.#m(/>>|[\]{}<>)]|[^\s\0()<>[\]{}\/%]+/y); if (!m) this.at++; return { op: m?.[0] ?? '' }
  }
  #string() {
    let out = '', deep = 1; const s = this.s; this.at++
    while (this.at < s.length) { const m = this.#m(/[^()\\]+/y); if (m) { out += m[0]; continue } const c = s[this.at++]
      if (c === '(') { deep++; out += c } else if (c === ')') { if (!--deep) break; out += c }
      else { const o = this.#m(/[0-7]{1,3}/y); if (o) out += String.fromCharCode(parseInt(o[0], 8) & 255); else if (!this.#m(/\r\n?|\n/y)) { const e = s[this.at++] ?? ''; out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e] ?? e } } }
    return out
  }
}
// ---- the file
function open(b) {
  const s = b.toString('latin1'), all = new Map(), get = v => { for (let i = 0; v?.ref !== undefined && i < 20; i++) v = all.get(v.ref); return v }; let root, locked = false
  if (!/%PDF-/.test(s.slice(0, 2000))) throw new Error('no pdf')
  const data = o => {
    let d = Buffer.from(o.raw, 'latin1'); const f = [get(o.d.get('Filter')) ?? []].flat().map(get), p = [get(o.d.get('DecodeParms')) ?? []].flat().map(get)
    f.forEach((n, i) => {
      if (n === '/FlateDecode' || n === '/Fl') d = inflateSync(d, { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: ROOM })
      else if (n === '/ASCIIHexDecode' || n === '/AHx') d = Buffer.from(d.toString('latin1').replace(/>[\s\S]*|\s/g, ''), 'hex')
      else if (n === '/ASCII85Decode' || n === '/A85') { const out = []; for (const m of d.toString('latin1').replace(/~>[\s\S]*|\s|^<~/g, '').matchAll(/z|[!-u]{1,5}/g)) { const t = m[0]; if (t === 'z') { out.push(0, 0, 0, 0); continue } let v = 0; for (const c of t.padEnd(5, 'u')) v = v * 85 + c.charCodeAt(0) - 33; out.push(...[24, 16, 8, 0].map(k => Math.floor(v / 2 ** k) & 255).slice(0, t.length - 1)) } d = Buffer.from(out) }
      else throw new Error('another filter')
      const how = p[i] instanceof Map ? get(p[i].get('Predictor')) ?? 1 : 1; if (how < 2) return; if (how < 10) throw new Error('another filter')
      const n8 = k => get(p[i].get(k)), step = Math.max(1, (n8('Colors') ?? 1) * (n8('BitsPerComponent') ?? 8) >> 3), w = Math.ceil((n8('Columns') ?? 1) * (n8('Colors') ?? 1) * (n8('BitsPerComponent') ?? 8) / 8), rows = Math.floor(d.length / (w + 1)), out = Buffer.alloc(rows * w)
      for (let r = 0; r < rows; r++) { const kind = d[r * (w + 1)]; for (let x = 0; x < w; x++) { const a = x >= step ? out[r * w + x - step] : 0, u = r ? out[(r - 1) * w + x] : 0, c = x >= step && r ? out[(r - 1) * w + x - step] : 0, q = a + u - c, pa = Math.abs(q - a), pu = Math.abs(q - u), pc = Math.abs(q - c); out[r * w + x] = d[r * (w + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][kind] } } d = out
    }); return d
  }
  const top = d => { if (d instanceof Map) { if (d.has('Encrypt')) locked = true; if (d.has('Root')) root = d.get('Root') } }, find = /(?<!\d)(\d{1,8})\s+\d{1,5}\s+obj\b|\btrailer\b/g
  // Read from front to back, so that a newer version of a part takes the place of the older one.
  for (let m; (m = find.exec(s));) {
    const r = new Reader(s, find.lastIndex), v = r.next(); find.lastIndex = Math.max(find.lastIndex, r.at); if (m[1] === undefined) { top(v); continue }
    const st = /\s*stream(?:\r\n|\n|\r)/y; st.lastIndex = r.at; if (!(v instanceof Map) || !st.exec(s)) { all.set(Number(m[1]), v); continue }
    const from = st.lastIndex, n = v.get('Length'); let end = typeof n === 'number' && /^\s*endstream/.test(s.slice(from + n, from + n + 20)) ? from + n : s.indexOf('endstream', from); if (end < 0) end = s.length
    const o = { d: v, raw: s.slice(from, end) }; all.set(Number(m[1]), o); find.lastIndex = end; if (v.get('Type') === '/XRef') top(v)
    if (v.get('Type') === '/ObjStm' && !locked) try { const t = data(o).toString('latin1'), first = get(v.get('First')), h = new Reader(t); for (let i = get(v.get('N')); i > 0; i--) { const no = h.next(), at = h.next(); if (typeof no !== 'number' || typeof at !== 'number') break; all.set(no, new Reader(t, first + at).next()) } } catch {}
  }
  return { get, data, locked, root: get(root) ?? [...all.values()].find(d => d instanceof Map && d.get('Type') === '/Catalog') }
}
// ---- fonts: codes to letters
const WIN = new TextDecoder('windows-1252'), MAC = new TextDecoder('macintosh'), GLYPH = { space: ' ', nbspace: ' ', hyphen: '-', sfthyphen: '-', minus: '−', period: '.', comma: ',', colon: ':', semicolon: ';', exclam: '!', question: '?', quotesingle: "'", quotedbl: '"', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', quotesinglbase: '‚', quotedblbase: '„', guillemotleft: '«', guillemotright: '»', endash: '–', emdash: '—', bullet: '•', periodcentered: '·', ellipsis: '…', parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', braceleft: '{', braceright: '}', slash: '/', backslash: '\\', bar: '|', plus: '+', equal: '=', less: '<', greater: '>', percent: '%', ampersand: '&', at: '@', numbersign: '#', dollar: '$', asterisk: '*', underscore: '_', asciitilde: '~', asciicircum: '^', grave: '`', degree: '°', section: '§', copyright: '©', registered: '®', trademark: '™', Euro: '€', sterling: '£', yen: '¥', multiply: '×', divide: '÷', plusminus: '±', germandbls: 'ß', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', oslash: 'ø', Oslash: 'Ø', dotlessi: 'ı', eth: 'ð', thorn: 'þ', lslash: 'ł', Lslash: 'Ł', ff: 'ff', fi: 'fi', fl: 'fl', ffi: 'ffi', ffl: 'ffl', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' }
const ACCENT = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', ring: '\u030a', cedilla: '\u0327', caron: '\u030c', breve: '\u0306', ogonek: '\u0328', macron: '\u0304', dotaccent: '\u0307', hungarumlaut: '\u030b' }
const glyph = n => { n = n.replace(/(?<=.)\..*$/, ''); if (Object.hasOwn(GLYPH, n)) return GLYPH[n]; if (/^[A-Za-z]$/.test(n)) return n; let m = /^uni((?:[\dA-F]{4})+)$/.exec(n); if (m) return m[1].match(/.{4}/g).map(h => String.fromCharCode(parseInt(h, 16))).join(''); m = /^u([\dA-F]{4,6})$/.exec(n); if (m && parseInt(m[1], 16) < 0x110000) return String.fromCodePoint(parseInt(m[1], 16)); m = /^([A-Za-z])([a-z]+)$/.exec(n); return m && Object.hasOwn(ACCENT, m[2]) ? (m[1] + ACCENT[m[2]]).normalize('NFC') : null }
const num = t => [...t].reduce((n, c) => n * 256 + c.charCodeAt(0), 0), utf16 = t => Buffer.from(t, 'latin1').swap16().toString('utf16le')
function cmap(s) {
  const map = new Map(), r = new Reader(s), sizes = new Set(); let l = []; const add = (c, t) => { if (map.size < 200000) map.set(c, t) }, even = t => t.length % 2 ? `\0${t}` : t
  for (let v; (v = r.next()) !== undefined;) { if (v?.op === undefined) { l.push(v); continue }
    if (v.op === 'endcodespacerange') for (const x of l) { if (x?.text) sizes.add(x.text.length) }
    if (v.op === 'endbfchar') for (let i = 0; i + 1 < l.length; i += 2) if (l[i].text && l[i + 1].text !== undefined) add(num(l[i].text), utf16(even(l[i + 1].text)))
    if (v.op === 'endbfrange') for (let i = 0; i + 2 < l.length; i += 3) { const a = num(l[i].text ?? ''), b = Math.min(num(l[i + 1].text ?? ''), a + 65535), to = l[i + 2]; for (let c = a; c <= b; c++) if (Array.isArray(to)) { if (to[c - a]?.text) add(c, utf16(even(to[c - a].text))) } else if (to.text) { const t = utf16(even(to.text)); add(c, t.slice(0, -1) + String.fromCharCode(t.charCodeAt(t.length - 1) + c - a)) } }
    l = [] }
  return { map, size: sizes.size === 1 ? [...sizes][0] : null }
}
const thin = c => /[ijl.,:;'|! ftI()[\]\/-]/.test(c) ? 0.28 : /[mwMW@%]/.test(c) ? 0.83 : /[A-Z]/.test(c) ? 0.68 : 0.54
function font(f, { get, data }) {
  const two = get(f.get('Subtype')) === '/Type0', to = get(f.get('ToUnicode')); let uni = null; if (to?.raw !== undefined) try { uni = cmap(data(to).toString('latin1')) } catch {}
  const wide = new Map(); let other = null
  if (two) { const d = get([get(f.get('DescendantFonts'))].flat()[0]), w = get(d?.get('W')) ?? [], identity = /^\/Identity/.test(String(get(f.get('Encoding')))); other = (get(d?.get('DW')) ?? 1000) / 1000; for (let i = 0; i < w.length;) { const a = get(w[i]), b = get(w[i + 1]); if (Array.isArray(b)) { b.forEach((x, k) => wide.set(a + k, get(x) / 1000)); i += 2 } else { for (let c = a; c <= Math.min(b, a + 65535); c++) wide.set(c, get(w[i + 2]) / 1000); i += 3 } }
    if (!identity) wide.clear(); return { size: uni?.size ?? 2, say: c => uni?.map.get(c) ?? null, wide: c => wide.get(c) ?? other } }
  const first = get(f.get('FirstChar')) ?? 0, k = get(f.get('Subtype')) === '/Type3' ? get(get(f.get('FontMatrix'))?.[0]) || 0.001 : 0.001; (get(f.get('Widths')) ?? []).forEach((x, i) => wide.set(first + i, get(x) * k))
  const e = get(f.get('Encoding')), base = e instanceof Map ? get(e.get('BaseEncoding')) : e, own = new Map(), odd = /Symbol|Dingbats/i.test(String(get(f.get('BaseFont')))) || get(f.get('Subtype')) === '/Type3', flags = get(get(f.get('FontDescriptor'))?.get?.('Flags')) ?? 0
  if (e instanceof Map) { let c = 0; for (const x of get(e.get('Differences')) ?? []) if (typeof x === 'number') c = x; else if (typeof x === 'string') own.set(c++, glyph(x.slice(1))) }
  // An old kind of font tells its codes itself, in plain words at its beginning.
  const inner = !base && get(get(f.get('FontDescriptor'))?.get?.('FontFile')); if (inner?.raw !== undefined) try { const t = data(inner).toString('latin1').split('eexec')[0], old = [...own]; for (const m of t.matchAll(/\bdup\s+(\d{1,3})\s*\/([^\s\/]+)\s+put\b/g)) own.set(Number(m[1]), glyph(m[2])); if (/\/Encoding\s+StandardEncoding/.test(t)) for (let c = 32; c < 127; c++) own.set(c, c === 39 ? '’' : c === 96 ? '‘' : String.fromCharCode(c)); for (const [c, g] of old) own.set(c, g) } catch {}
  // A font with its own signs and no word about them: its codes could be anything, so they are not guessed.
  const guess = base || !(odd || flags & 4 && get(f.get('FontDescriptor'))?.has?.('FontFile3') || flags & 4 && /^\/[A-Z]{6}\+/.test(String(get(f.get('BaseFont'))))), table = base === '/MacRomanEncoding' ? MAC : WIN
  const say = c => { const u = uni?.map.get(c); if (u) return u; if (own.has(c)) return own.get(c); return guess && c > 31 ? table.decode(Uint8Array.of(c)) : null }; return { size: 1, say, wide: c => wide.get(c) ?? (wide.size ? 0.5 : thin(say(c) ?? 'n')) }
}
// ---- a page
const times = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, tidy = t => t.replace(/[\ufb00-\ufb06\ufb1d-\ufdff\ufe70-\ufeff]+/g, x => x.normalize('NFKC'))
// The letters of a line as they stand on the paper. Writing from the right comes out in the order in which it is read.
function told(l) {
  if (!l.some(g => RTL.test(g.t))) return tidy(l.map(g => g.gap ? ` ${g.t}` : g.t).join(''))
  l = l.map((g, i) => ({ ...g, i })).sort((a, b) => a.x - b.x || a.i - b.i); let s = [], end = null; for (const g of l) { if (end !== null && g.x - end > 0.14 * g.size) s.push(' '); s.push(tidy(g.t)); end = g.x + g.w }
  if (s.filter(t => RTL.test(t)).length < s.filter(t => /\p{L}/u.test(t)).length / 2) return s.join('')
  const out = []; let run = []; const shut = () => { while (run.length && !/[\p{L}\p{N}%]/u.test(run.at(-1))) out.push(...[run.pop()].filter(Boolean)); out.push(...run); run = [] }
  s = s.reverse(); for (let i = 0; i < s.length;) { if (!/[\p{L}\p{N}]/u.test(s[i]) || RTL.test(s[i])) { out.push({ '(': ')', ')': '(', '[': ']', ']': '[' }[s[i]] ?? s[i]); i++; continue } let j = i, last = i; for (; j < s.length && !RTL.test(s[j]); j++) if (/[\p{L}\p{N}]/u.test(s[j])) last = j; out.push(...s.slice(i, last + 1).reverse()); i = last + 1 }
  return out.join('')
}
function page(p, file, fonts) {
  const { get, data } = file, lines = []; let line = [], at = null, shown = 0, lost = 0, steps = 0
  const one = (code, w, size, m, f) => {
    const n = Math.hypot(m[0], m[1]) || 1, ux = m[0] / n, uy = m[1] / n, x = m[4] * ux + m[5] * uy, y = m[5] * ux - m[4] * uy, big = Math.max(1, Math.hypot(m[2], m[3])), t = f.say(code); shown++; if (t === null) lost++
    if (at && (Math.abs(y - at.y) > 0.5 * Math.max(big, at.big) || ux * at.ux + uy * at.uy < 0.9)) { lines.push(told(line)); line = [] }
    const gap = line.length > 0 && (x - at.end > 0.14 * big || x < at.end - 2 * big) && !/\s$/.test(line.at(-1).t) && !/^\s/.test(t ?? ''); line.push({ t: (t ?? '\ufffd').replace(/[\0-\x08\x0e-\x1f]/g, ''), x, w: w * n, size: big, gap }); at = { y: line.length > 1 && big < at.big * 0.8 ? at.y : y, big, ux, uy, end: x + w * n }
  }
  const run = (s, res, base, deep) => {
    const r = new Reader(s), stack = []; let g = { m: base, f: null, size: 1, c: 0, w: 0, h: 1, lead: 0, rise: 0 }, tm = [1, 0, 0, 1, 0, 0], tl = tm, l = []; const kind = (k, n) => get(get(res?.get(k))?.get(String(n).slice(1)))
    const move = (x, y) => { tl = times([1, 0, 0, 1, x, y], tl); tm = tl }, show = t => { if (!g.f || typeof t !== 'string') return; for (let i = 0; i + g.f.size <= t.length; i += g.f.size) { const c = num(t.slice(i, i + g.f.size)), w = g.f.wide(c) || 0; one(c, w, g.size, times([g.size * g.h, 0, 0, g.size, 0, g.rise], times(tm, g.m)), g.f); tm = times([1, 0, 0, 1, (w * g.size + g.c + (g.f.size === 1 && c === 32 ? g.w : 0)) * g.h, 0], tm) } }
    for (let v; (v = r.next()) !== undefined;) {
      if (v?.op === undefined) { l.push(v); if (l.length > 1000) l = []; continue } if (++steps > 5000000) throw new Error('too long'); const [a, b] = l
      switch (v.op) {
        case 'q': if (stack.length < 200) stack.push({ ...g }); break; case 'Q': g = stack.pop() ?? g; break; case 'cm': if (l.length > 5) g.m = times(l, g.m); break
        case 'BT': tm = tl = [1, 0, 0, 1, 0, 0]; break; case 'Tm': if (l.length > 5) tm = tl = l.slice(0, 6); break; case 'Td': move(a, b); break; case 'TD': g.lead = -b; move(a, b); break; case 'T*': move(0, -g.lead); break
        case 'Tf': { const f = kind('Font', a); if (f instanceof Map) { if (!fonts.has(f)) fonts.set(f, font(f, file)); g.f = fonts.get(f) } else g.f = null; g.size = Number(b) || 1; break }
        case 'Tc': g.c = a; break; case 'Tw': g.w = a; break; case 'Tz': g.h = a / 100; break; case 'TL': g.lead = a; break; case 'Ts': g.rise = a; break
        case 'Tj': show(a?.text); break; case "'": move(0, -g.lead); show(a?.text); break; case '"': g.w = a; g.c = b; move(0, -g.lead); show(l[2]?.text); break
        case 'TJ': for (const x of Array.isArray(a) ? a : []) if (typeof x === 'number') tm = times([1, 0, 0, 1, -x / 1000 * g.size * g.h, 0], tm); else show(x?.text); break
        case 'Do': { const o = kind('XObject', a); if (o?.raw !== undefined && deep < 8 && get(o.d.get('Subtype')) === '/Form') run(data(o).toString('latin1'), get(o.d.get('Resources')) ?? res, times((get(o.d.get('Matrix')) ?? [1, 0, 0, 1, 0, 0]).map(get), g.m), deep + 1); break }
        case 'BI': { const e = /\sEI(?=\s|$)/g; e.lastIndex = r.at; r.at = e.exec(s) ? e.lastIndex : s.length } }        // a picture in the middle of it
      l = []
    }
  }
  run([get(p.d.get('Contents')) ?? []].flat().map(get).filter(o => o?.raw !== undefined).map(o => data(o).toString('latin1')).join('\n'), p.res, [1, 0, 0, 1, 0, 0], 0); if (line.length) lines.push(told(line))
  return lost > shown / 10 ? '' : lines.map(l => l.trimEnd()).join('\n')
}
// { pages, all }, or { locked }. A page that cannot be read is an empty text.
export function text(bytes) {
  const file = open(bytes), { get } = file; if (file.locked) return { locked: true }; const list = [], seen = new Set(), walk = (d, res) => { d = get(d); if (!(d instanceof Map) || seen.has(d) || list.length > 20000) return; seen.add(d); res = get(d.get('Resources')) ?? res; const kids = get(d.get('Kids')); if (Array.isArray(kids)) kids.forEach(k => walk(k, res)); else list.push({ d, res }) }
  walk(file.root instanceof Map && file.root.get('Pages')); if (!list.length) throw new Error('no pages'); const pages = [], fonts = new Map(); let all = 0
  for (const p of list) { if (all >= MOST) break; let t = ''; try { t = page(p, file, fonts) } catch {} all += t.length; pages.push(t) } return { pages, all: list.length }
}
