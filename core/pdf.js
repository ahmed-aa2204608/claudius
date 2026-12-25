// Reads a PDF with Apple's own PDFKit. Runs as a short program of its own, so that a broken file cannot stop Claudius:
//   osascript -l JavaScript pdf.js text <file>            { pages: ['...', ...] }, or { locked } or { bad }
//   osascript -l JavaScript pdf.js look <file> <page> ... { looks: ['<picture as base64>', ...] }, pages counted from 1
ObjC.import('PDFKit'); ObjC.import('AppKit')
const MOST = 12000000, LONG = 1500        // letters in all, and the long side of a picture
function run([what, file, ...want]) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file)); if (doc.isNil()) return JSON.stringify({ bad: true })
  if (doc.isLocked) return JSON.stringify({ locked: true })
  const n = Number(doc.pageCount)
  if (what === 'text') { const pages = []; let all = 0; for (let i = 0; i < n && all < MOST; i++) { const p = doc.pageAtIndex(i), t = p.isNil() ? '' : ObjC.unwrap(p.string) || ''; all += t.length; pages.push(t) } return JSON.stringify({ pages, all: n }) }
  return JSON.stringify({ looks: want.map(k => {
    const page = doc.pageAtIndex(k - 1), box = page.boundsForBox($.kPDFDisplayBoxCropBox), turned = page.rotation % 180, w = turned ? box.size.height : box.size.width, h = turned ? box.size.width : box.size.height, s = LONG / Math.max(w, h, 1)
    const rep = $.NSBitmapImageRep.imageRepWithData(page.thumbnailOfSizeForBox($.NSMakeSize(w * s, h * s), $.kPDFDisplayBoxCropBox).TIFFRepresentation)
    return ObjC.unwrap(rep.representationUsingTypeProperties($.NSBitmapImageFileTypeJPEG, $({ NSImageCompressionFactor: 0.75 })).base64EncodedStringWithOptions(0))
  }) })
}
