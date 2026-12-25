// Makes small files for the tests of core/files.mjs: PDFs, Office files and pictures, without any library.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

// A PDF with one text for each page. A page without a text gets only a drawn box, like a scan.
export function pdf(file, pages) {
  const parts = ['', '<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  pages.forEach((t, i) => { const say = t ? `BT /F1 12 Tf 60 780 Td 16 TL ${t.split('\n').map(l => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET` : '0 0 1 rg 100 300 300 300 re f'; parts.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${say.length} >>\nstream\n${say}\nendstream`) })
  let out = '%PDF-1.4\n'; const at = []; parts.forEach((p, i) => { if (!i) return; at.push(out.length); out += `${i} 0 obj\n${p}\nendobj\n` }); const x = out.length
  writeFileSync(file, `${out}xref\n0 ${parts.length}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size ${parts.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, 'latin1')
}
export function zipped(file, parts) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-zip-')); try { for (const [n, t] of Object.entries(parts)) { mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); writeFileSync(path.join(dir, n), t) } execFileSync('/usr/bin/zip', ['-q', '-r', file, '.'], { cwd: dir }) } finally { rmSync(dir, { recursive: true, force: true }) }
}
export const word = (file, body) => zipped(file, { 'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>` })
export const line = t => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
export function slides(file, pages, notes = {}) {
  const parts = {}; pages.forEach((t, i) => { const n = i + 1; parts[`ppt/slides/slide${n}.xml`] = `<p:sld>${t.split('\n').map(l => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:sld>`; if (notes[n]) { parts[`ppt/slides/_rels/slide${n}.xml.rels`] = `<Relationships><Relationship Id="r1" Target="../notesSlides/notesSlide${n}.xml"/></Relationships>`; parts[`ppt/notesSlides/notesSlide${n}.xml`] = `<p:notes><a:p><a:r><a:t>${notes[n]}</a:t></a:r></a:p></p:notes>` } }); zipped(file, parts)
}
// rows: text, a number, or { date: serial number }.
export function sheet(file, name, rows) {
  const texts = [], cell = (v, r, c) => { const ref = `${String.fromCharCode(65 + c)}${r + 1}`; if (v === null) return ''; if (v.raw) return `<c r="${ref}" s="${v.style}" t="n"><v>${v.raw}</v></c>`; if (typeof v === 'string') { texts.push(v); return `<c r="${ref}" t="s"><v>${texts.length - 1}</v></c>` } return v.date ? `<c r="${ref}" s="1"><v>${v.date}</v></c>` : `<c r="${ref}"><v>${v}</v></c>` }
  const data = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')
  zipped(file, { 'xl/workbook.xml': `<workbook><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`, 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>', 'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/><numFmt numFmtId="166" formatCode="#,##0.00&quot; days&quot;"/></numFmts><cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="165"/><xf numFmtId="9"/><xf numFmtId="166"/></cellXfs></styleSheet>',
    'xl/sharedStrings.xml': `<sst>${texts.map(t => `<si><t>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('')}</sst>`, 'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${data}</sheetData></worksheet>` })
}
// A picture of one colour.
export function png(file, w, h, [r, g, b] = [200, 30, 30]) {
  const crc = buf => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0) } return ~c >>> 0 }, chunk = (t, d) => { const a = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc(a)); return Buffer.concat([n, a, c]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from([r, g, b])))])
  writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]))
}
