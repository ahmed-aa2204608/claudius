// A picture that goes into a document: what kind it is and how large. Only the usual kinds that every Office program shows.
import { say } from './xml.mjs'
export function measure(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { ext: 'png', type: 'image/png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return { ext: 'gif', type: 'image/gif', w: b.readUInt16LE(6), h: b.readUInt16LE(8) }
  if (b.length > 4 && b.readUInt16BE(0) === 0xffd8) for (let i = 2; i + 9 < b.length;) { if (b[i] !== 0xff) { i++; continue } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: 'jpg', type: 'image/jpeg', h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; if (m === 0xff) { i++; continue } if (m >= 0xd0 && m <= 0xd9 || m === 1) { i += 2; continue } i += 2 + b.readUInt16BE(i + 2) }
  throw say('Only PNG, JPEG and GIF pictures can be put into a document. The user can save the picture as one of these.')
}
// As large as it fits into a box, in its own shape, in the middle of it.
export function fit(pic, box) { const k = Math.min(box.w / pic.w, box.h / pic.h), w = Math.round(pic.w * k), h = Math.round(pic.h * k); return { x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w, h } }
// The same picture in the text of a Word file, as wide as asked, in centimetres, 16 at most.
const quoted = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
export function inline(pic, id, no, { width = 16, about = '' } = {}) {
  const cm = 360000, w = Math.round(Math.min(Number(width) || 16, 16, pic.w / 96 * 2.54) * cm), h = Math.round(w * pic.h / pic.w), k = h > 22 * cm ? 22 * cm / h : 1, W = Math.round(w * k), H = Math.round(h * k)
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${W}" cy="${H}"/><wp:docPr id="${no}" name="Picture ${no}" descr="${quoted(about)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${no}" name="Picture ${no}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W}" cy="${H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
}
