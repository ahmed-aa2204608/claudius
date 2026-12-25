// The plain text of an RTF file, for systems that have no program for it. Only letters, paragraphs, tabs and table cells count.
const SKIP = new Set('fonttbl colortbl stylesheet info pict object header headerl headerr headerf footer footerl footerr footerf listtable listoverridetable rsidtbl generator themedata colorschememapping datastore latentstyles xmlnstbl fldinst bkmkstart bkmkend mmathPr wgrffmtfilter filetbl revtbl'.split(' '))
const SIGNS = { par: '\n', line: '\n', sect: '\n', page: '\n', row: '\n', cell: ' | ', tab: '\t', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”' }
const SETS = { 0: 1252, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250 }, NAMES = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 874: 'windows-874', 10000: 'macintosh', 65001: 'utf-8' }
const reader = page => { try { return new TextDecoder(NAMES[page] ?? `windows-${page}`) } catch { return new TextDecoder('windows-1252') } }
export function text(file) {
  const s = file.toString('latin1'); if (!s.startsWith('{\\rtf')) throw new Error('no rtf')
  const out = [], stack = [], fonts = new Map(); let now = { skip: false, uc: 1, font: null, table: false }, page = 1252, bytes = [], left = 0, own = null
  const flush = () => { if (bytes.length) { out.push(reader(fonts.get(now.font) ?? page).decode(Buffer.from(bytes))); bytes = [] } }, put = t => { flush(); if (!now.skip && !now.hidden) out.push(t) }
  for (const m of s.matchAll(/\\([a-zA-Z]+)(-?\d+)? ?|\\'([\da-fA-F]{2})|\\([^a-zA-Z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/g)) {
    const [, word, n, hex, sign, brace, plain] = m
    if (brace === '{') { flush(); stack.push({ ...now }); left = 0 } else if (brace) { flush(); now = stack.pop() ?? now; left = 0 }
    else if (word) {
      if (word === 'bin') return out.join('') + '\n(The rest of this file cannot be read here.)'        // raw bytes follow, and they could look like anything
      if (word === 'fonttbl') { flush(); now.table = now.skip = true } else if (SKIP.has(word)) { flush(); now.skip = true }
      else if (word === 'ansicpg') page = Number(n) || 1252; else if (word === 'uc') now.uc = Number(n ?? 1)
      else if (word === 'f') { flush(); if (now.table) own = Number(n); else now.font = Number(n) } else if (word === 'fcharset' && now.table) { if (SETS[n] && Number(n)) fonts.set(own, SETS[n]) }
      else if (word === 'v' || word === 'plain') { flush(); now.hidden = word === 'v' && n !== '0' }
      else if (word === 'u') { put(String.fromCharCode(Number(n) & 0xffff)); left = now.uc; continue } else if (SIGNS[word]) put(SIGNS[word])
    } else if (hex) { if (left > 0) { left--; continue } if (!now.skip && !now.hidden) bytes.push(parseInt(hex, 16)); continue }
    else if (sign) { if (sign === '*') { flush(); now.skip = true } else if (sign === '~') put(' '); else if (sign === '_') put('-'); else if (sign === '\n' || sign === '\r') put('\n'); else if ('\\{}'.includes(sign)) put(sign) }
    else if (plain) { const t = plain.slice(left); left = Math.max(0, left - plain.length); if (t && !now.skip && !now.hidden) { flush(); out.push(t) } continue }
  }
  flush(); return out.join('').replace(/ \| (?=\n|$)/g, '').trim()
}
