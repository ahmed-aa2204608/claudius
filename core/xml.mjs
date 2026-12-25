// The little that is needed to change XML without ever writing it anew: where a tag stands, what belongs to it, its values.
// Everything goes by places in the text, so what is not touched keeps its very letters. It reads straight through once and
// never goes back, so that a file made for mischief cannot hold it up.
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export const say = text => Object.assign(new Error(text), { say: text })
export const esc = s => String(s).replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const quoted = s => esc(s).replace(/"/g, '&quot;').replace(/[\n\t\r]/g, c => `&#${c.charCodeAt(0)};`)
export const plain = s => s.includes('&') ? s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,5}));/gi, (all, x, d, name) => { if (name) return NAMES[name] ?? all; const n = x ? parseInt(x, 16) : Number(d); return n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '' }) : s

// Every tag, one after the other: { at, end, name, shut, empty }. shut: it closes something. empty: it closes itself.
export function* tags(xml, from = 0, to = xml.length) {
  for (let i = from; (i = xml.indexOf('<', i)) >= 0 && i < to;) {
    const c = xml.charCodeAt(i + 1)
    if (c === 33 || c === 63) {
      const stop = c === 63 ? '?>' : xml.startsWith('<!--', i) ? '-->' : xml.startsWith('<![CDATA[', i) ? ']]>' : null, e = stop ? xml.indexOf(stop, i + 2) : -1
      if (e < 0) throw say('The file holds something that does not belong in such a file, so it was not touched.'); i = e + stop.length; continue
    }
    const shut = c === 47; let e = i + (shut ? 2 : 1), q = 0, n = 0; const first = e
    for (; ; e++) { const x = xml.charCodeAt(e); if (Number.isNaN(x)) throw say('The file is damaged inside, so it was not touched.'); if (q) { if (x === q) q = 0 } else if (x === 62) break; else if (x === 34 || x === 39) q = x; if (!n && (x === 32 || x === 47 || x === 9 || x === 10 || x === 13)) n = e }
    yield { at: i, end: e + 1, name: xml.slice(first, n || e), shut, empty: !shut && xml.charCodeAt(e - 1) === 47 }; i = e + 1
  }
}
// Elements of this name, the outer ones only: { at, open, close, end, tag }. Between open and close stands what is in them.
export function all(xml, name, from = 0, to = xml.length) {
  const out = []; let deep = 0, now = null
  for (const t of tags(xml, from, to)) { if (t.name !== name) continue
    if (t.empty) { if (!deep) out.push({ at: t.at, open: t.end, close: t.end, end: t.end, name, tag: xml.slice(t.at, t.end), empty: true }) }
    else if (!t.shut) { if (!deep++) now = { at: t.at, open: t.end, name, tag: xml.slice(t.at, t.end) } }
    else if (deep && !--deep) out.push(Object.assign(now, { close: t.at, end: t.end })) }
  return out
}
// The direct children of an element, or of the whole text between two places.
export function kids(xml, from = 0, to = xml.length) {
  const out = []; let deep = 0, now = null
  for (const t of tags(xml, from, to)) {
    if (t.empty) { if (!deep) out.push({ at: t.at, open: t.end, close: t.end, end: t.end, name: t.name, tag: xml.slice(t.at, t.end), empty: true }) }
    else if (!t.shut) { if (!deep++) now = { at: t.at, open: t.end, name: t.name, tag: xml.slice(t.at, t.end) } }
    else if (!--deep) out.push(Object.assign(now, { close: t.at, end: t.end })); else if (deep < 0) break
  }
  return out
}
export const inner = (xml, e) => xml.slice(e.open, e.close), whole = (xml, e) => xml.slice(e.at, e.end)
export const kid = (xml, e, name) => kids(xml, e.open, e.close).find(k => k.name === name) ?? null
const finder = new Map(), seek = name => finder.get(name) ?? finder.set(name, new RegExp(`(\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)).get(name)
export const attr = (tag, name) => { const m = seek(name).exec(tag); return m ? plain(m[2] ?? m[3]) : null }
export const give = (tag, name, value) => value === null ? tag.replace(seek(name), '') : seek(name).test(tag) ? tag.replace(seek(name), (_, s) => `${s}${name}="${quoted(value)}"`) : tag.replace(/\s*(\/?)>$/, (_, e) => ` ${name}="${quoted(value)}"${e}>`)
// Puts pieces in place of others, all at once. list: [from, to, text], by the places in the old text. None may lie over another.
export function splice(xml, list) {
  let out = '', at = 0; for (const [a, b, put] of [...list].sort((x, y) => x[0] - y[0] || x[1] - y[1])) { if (a < at) throw new Error('two changes in one place'); out += xml.slice(at, a) + put; at = b } return out + xml.slice(at)
}
// Is every tag closed again, in the right order?
export function sound(xml) { const open = []; let n = 0; try { for (const t of tags(xml)) { n++; if (t.shut) { if (open.pop() !== t.name) return false } else if (!t.empty) open.push(t.name) } } catch { return false } return n > 0 && !open.length }
// The children of some elements have a fixed order. Puts one in where it belongs, in place of an older one of the same name.
export function seat(body, order, name, put) {
  const list = kids(body), was = list.find(k => k.name === name); if (was) return body.slice(0, was.at) + put + body.slice(was.end); if (!put) return body
  const mine = order.indexOf(name), next = list.find(k => { const i = order.indexOf(k.name); return i > mine || i < 0 }); return next ? body.slice(0, next.at) + put + body.slice(next.at) : body + put
}
// The innermost element of this name around a place, or null.
export function holder(xml, name, place) { const open = []; for (const t of tags(xml)) { if (t.name !== name || t.empty) { if (t.at > place && !open.length) break; continue } if (!t.shut) { if (t.at > place) continue; open.push({ at: t.at, open: t.end, name, tag: xml.slice(t.at, t.end) }) } else { const e = open.pop(); if (!e) continue; if (e.at <= place && t.end > place) return Object.assign(e, { close: t.at, end: t.end }) } } return null }

// Some programs write other short names before the tags of an Office file, such as x:row or ns0:p. That says the same, so the usual names are
// put in for reading. z: the archive. Its parts stay as they are until one of them is written.
const USUAL = { 'http://schemas.openxmlformats.org/spreadsheetml/2006/main': '', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w', 'http://schemas.openxmlformats.org/presentationml/2006/main': 'p', 'http://schemas.openxmlformats.org/drawingml/2006/main': 'a', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r', 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing': 'xdr', 'http://schemas.openxmlformats.org/drawingml/2006/chart': 'c', 'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc', 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing': 'wp' }
export function usual(z, which) { for (const n of z.names) if (which.test(n)) { const x = z.text(n), y = named(x); if (y !== x) z.view(n, y) } }
export function named(x) {
  const root = tags(x).next().value; if (!root) return x; const tag = x.slice(root.at, root.end), has = [...tag.matchAll(/\sxmlns(?::([\w.-]+))?\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1] ?? '', m[2] ?? m[3]]), to = new Map(has.filter(([p, u]) => p && Object.hasOwn(USUAL, u) && USUAL[u] !== p).map(([p, u]) => [p, USUAL[u]])); if (!to.size) return x
  // The usual name is only free when nobody else has it, and names are only told once, at the top.
  for (const [p, now] of [...to]) if (has.some(([q, u]) => q === now && USUAL[u] !== now) || has.some(([q]) => q === now) || now === '' && /\sxmlns\s*=/.test(x) || x.split(`xmlns:${p}=`).length > 2) to.delete(p); if (!to.size) return x
  let out = '', at = 0; for (const t of tags(x)) { const old = x.slice(t.at, t.end), now = old.replace(/^(<\/?)([\w.-]+):/, (all, a, p) => to.has(p) ? `${a}${to.get(p) && `${to.get(p)}:`}` : all).replace(/(\s)([\w.-]+)(?::([\w.-]+))?(\s*=\s*)("[^"]*"|'[^']*')/g, (all, s, p, n, e, v) => n === undefined ? all : p === 'xmlns' && to.has(n) ? `${s}xmlns${to.get(n) && `:${to.get(n)}`}${e}${v}` : to.get(p) ? `${s}${to.get(p)}:${n}${e}${v}` : all); if (now !== old) { out += x.slice(at, t.at) + now; at = t.end } } return out + x.slice(at)
}
