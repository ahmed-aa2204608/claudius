// Tables in plain text (.csv, .tsv). A new word may hold a comma or a quotation mark, and then its field has to be wrapped, or the row
// would fall apart. Everything goes by places, so rows that are not meant keep their letters.
// The sign between the fields: the one that the first line has most of. German programs write a semicolon.
export function between(text, name = '') { if (/\.tsv$/i.test(name)) return '\t'; const head = text.slice(0, 20000).split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), n = c => head.split(c).length; return [',', ';', '\t'].sort((a, b) => n(b) - n(a))[0] }
// Every field: { a, b, row, wrapped }, from a to b with its quotation marks.
export function fields(text, sep) {
  const out = []; let a = 0, row = 0; for (let i = 0; i <= text.length;) {
    let wrapped = false; if (text[i] === '"') { wrapped = true; for (i++; i < text.length; i++) if (text[i] === '"') { if (text[i + 1] === '"') i++; else { i++; break } } } while (i < text.length && text[i] !== sep && text[i] !== '\n') i++
    let b = i; if (text[i] !== sep && text[b - 1] === '\r' && b > a) b--; out.push({ a, b, row, wrapped }); if (i >= text.length) break; if (text[i] === '\n') { row++; if (i + 1 === text.length) break } a = ++i }
  return out
}
export const says = (text, f) => { const s = text.slice(f.a, f.b); return f.wrapped ? s.replace(/^"/, '').replace(/"([^"]*)$/, '$1').replace(/""/g, '"') : s }
const counts = (text, sep) => { const n = []; for (const f of fields(text, sep)) n[f.row] = (n[f.row] ?? 0) + 1; return n }, sew = (text, l) => { let s = '', at = 0; for (const [a, b, t] of l) { s += text.slice(at, a) + t; at = b } return s + text.slice(at) }
// cuts: [[from, to, text]] by places in the text. raw: whoever made them saw the whole line, so when the rows still fit together, or every
// row got the same new column, the letters are taken as they are. Otherwise a new word is what one field says.
export function put(text, sep, cuts, { raw = false } = {}) {
  cuts = [...cuts].sort((x, y) => x[0] - y[0] || x[1] - y[1]); if (raw) { const now = sew(text, cuts), was = counts(text, sep), is = counts(now, sep), more = new Set(was.map((n, i) => is[i] - n)); if (was.length === is.length && more.size === 1) return now }
  const l = fields(text, sep), out = []; let k = 0; const by = new Map(); for (const c of cuts) { while (k < l.length - 1 && l[k].b < c[0]) k++; const f = l[k]; if (c[1] > f.b) return null; if (!by.has(f)) by.set(f, []); by.get(f).push(c) }
  for (const [f, own] of by) { const inside = f.wrapped, new_ = own.map(([a, b, t]) => [a, b, inside ? t.replace(/"/g, '""') : t]); if (inside) { if (new_.some(c => c[0] === f.a || c[1] === f.b && c[1] > c[0])) return null; out.push(...new_.map(c => c[0] === f.b ? [c[0] - 1, c[1] - 1, c[2]] : c)); continue }
    const now = sew(text.slice(f.a, f.b), new_.map(([a, b, t]) => [a - f.a, b - f.a, t])); out.push(now.includes(sep) || now.includes('"') ? [f.a, f.b, `"${now.replace(/"/g, '""')}"`] : [f.a, f.b, now]) }
  return sew(text, out.sort((x, y) => x[0] - y[0]))
}
// Do the rows still have as many fields as the head? Gives the numbers of the lines that do not.
export function uneven(text, sep) { const n = counts(text, sep); return n.map((x, i) => x !== n[0] && !(x === 1 && i) ? i + 1 : 0).filter(Boolean) }
