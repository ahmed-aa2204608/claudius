// Draws the icon of Claudius: a laurel wreath that keeps a small light, in a tile of orange glass. panel/feel.js draws the same glass for the bar.
import AppKit
let folder = CommandLine.arguments[1]
func colour(_ hex: Int, _ a: CGFloat = 1) -> CGColor { CGColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a) }
func shade(_ all: [(CGFloat, CGColor)]) -> CGGradient { CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: all.map(\.1) as CFArray, locations: all.map(\.0))! }
let both: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation], up = (CGPoint(x: 512, y: 100), CGPoint(x: 512, y: 924)), across = (CGPoint(x: 190, y: 834), CGPoint(x: 834, y: 190))        // across: from the top left to the bottom right
for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] {
  func paper(_ bits: Int) -> NSBitmapImageRep { NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: bits, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)! }
  let rep = paper(16), out = paper(8)        // drawn finely first: many faint layers over each other would leave stripes otherwise
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep); let g = NSGraphicsContext.current!.cgContext; g.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
  // Small icons get fewer and larger leaves and a plain rim, so that they stay clear. No line is thinner than about a pixel.
  let small = px <= 32, dot = 1024 / CGFloat(px), rim: CGFloat = 64
  let grow: CGFloat = px == 16 ? 36 : px <= 64 ? 4 : 0        // so that the edge of a small tile lies between two pixels and not across one
  func tile(_ i: CGFloat) -> CGPath { let i = i - grow; return CGPath(roundedRect: CGRect(x: 100 + i, y: 100 + i, width: 824 - 2 * i, height: 824 - 2 * i), cornerWidth: 190 - i, cornerHeight: 190 - i, transform: nil) }
  func inside(_ p: CGPath, _ draw: () -> Void) { g.saveGState(); g.addPath(p); g.clip(); draw(); g.restoreGState() }
  func line(_ p: CGPath, _ width: CGFloat, _ stops: [(CGFloat, CGColor)], _ d: (CGPoint, CGPoint)) { g.saveGState(); g.addPath(p); g.setLineWidth(width); g.setLineCap(.round); g.replacePathWithStrokedPath(); g.clip(); g.drawLinearGradient(shade(stops), start: d.0, end: d.1, options: both); g.restoreGState() }
  // A soft light along an edge: many thin lines over each other. It is strongest at the edge.
  func soft(_ p: CGPath, _ depth: CGFloat, _ stops: [(CGFloat, Int, CGFloat)], _ d: (CGPoint, CGPoint)) { let n = 28; for i in 1...n { let k = CGFloat(i) / CGFloat(n); line(p, 2 * depth * k * k, stops.map { ($0.0, colour($0.1, 1 - pow(1 - $0.2, 1 / CGFloat(n) * 1.6))) }, d) } }
  if !small {        // the light that falls through the glass, below the tile
    g.saveGState(); g.translateBy(x: 512, y: 92); g.scaleBy(x: 1, y: 0.2); g.drawRadialGradient(shade([(0, colour(0xffb37a, 0.95)), (0.45, colour(0xf08a55, 0.5)), (1, colour(0xe0703f, 0))]), startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 340, options: []); g.restoreGState()
    g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -10 * CGFloat(px) / 1024), blur: 26 * CGFloat(px) / 1024, color: colour(0x6b2409, 0.45)); g.addPath(tile(2)); g.setFillColor(colour(0xc8623d)); g.fillPath(); g.restoreGState()
  }
  inside(tile(0)) {
    g.drawLinearGradient(shade([(0, colour(0xb04a22)), (0.4, colour(0xd97757)), (0.72, colour(0xf3a577)), (1, colour(0xffd9b4))]), start: up.0, end: up.1, options: [])
    g.drawRadialGradient(shade([(0, colour(0xffe9cc, 0.95)), (0.4, colour(0xffcfa3, 0.7)), (0.75, colour(0xf7ae83, 0.35)), (1, colour(0xf09a6c, 0))]), startCenter: CGPoint(x: 512, y: 505), startRadius: 0, endCenter: CGPoint(x: 512, y: 505), endRadius: 400, options: [])
  }
  if small { inside(tile(0)) { soft(tile(0), dot * 2.2, [(0, 0xffffff, 0.75), (0.5, 0xffe2cc, 0.25), (1, 0xffffff, 0.6)], across); line(tile(0), dot * 1.7, [(0, colour(0xffffff, 0.98)), (0.5, colour(0xffe9da, 0.7)), (1, colour(0xffffff, 0.95))], across) } }
  else {
    // The rim. Thick glass turns what is behind it upside down, so the rim is dark where the tile is light, and light below.
    let ring = CGMutablePath(); ring.addPath(tile(0)); ring.addPath(tile(rim))
    g.saveGState(); g.addPath(ring); g.clip(using: .evenOdd); g.drawLinearGradient(shade([(0, colour(0xffc79c, 0.95)), (0.22, colour(0xe88a5e, 0.7)), (0.6, colour(0xdf8058, 0.55)), (1, colour(0xe07a4e, 0.9))]), start: up.0, end: up.1, options: []); g.restoreGState()
    inside(tile(rim)) { soft(tile(rim), 66, [(0, 0x8a2f10, 0.6), (0.26, 0xb04a22, 0.16), (0.5, 0xffc08c, 0.0), (1, 0xfff6ec, 0.45)], up) }        // darker below, where the glass bends the light away
    inside(tile(0)) {
      soft(tile(0), rim * 1.05, [(0, 0xffffff, 0.95), (0.34, 0xfff1e4, 0.62), (0.62, 0xffe6d2, 0.55), (1, 0xffffff, 0.92)], across)
      line(tile(0), max(14, dot * 1.8), [(0, colour(0xffffff, 1)), (0.38, colour(0xffffff, 0.82)), (0.65, colour(0xffffff, 0.78)), (1, colour(0xffffff, 1))], across)
    }
    line(tile(rim), max(4.5, dot * 0.7), [(0, colour(0xffffff, 0.95)), (0.35, colour(0xffffff, 0.45)), (0.65, colour(0xffffff, 0.35)), (1, colour(0xffffff, 0.9))], across)
    line(tile(rim + 7), 5, [(0, colour(0x9a3a18, 0.5)), (0.5, colour(0x9a3a18, 0.12)), (1, colour(0x9a3a18, 0.22))], up)
    // Where the light catches it: at the top left and the bottom right, thick in the middle and running out to both sides.
    func glint(_ from: CGFloat, _ to: CGFloat, _ x: CGFloat, _ y: CGFloat, _ wide: CGFloat, _ a: CGFloat) { let n = 16, m = (from + to) / 2, r = 190 - rim / 2; for i in 1...n { let k = CGFloat(i) / CGFloat(n), half = (to - from) / 2 * (1 - k * 0.8); let p = CGMutablePath(); p.addArc(center: CGPoint(x: x, y: y), radius: r, startAngle: m - half, endAngle: m + half, clockwise: false); g.addPath(p); g.setLineCap(.round); g.setLineWidth(wide * (0.15 + 0.85 * k)); g.setStrokeColor(colour(0xffffff, 1 - pow(1 - a, 2.2 / CGFloat(n)))); g.strokePath() } }
    glint(1.75, 3.0, 290, 734, rim * 0.5, 0.97); glint(4.95, 5.95, 734, 290, rim * 0.42, 0.9); glint(3.45, 3.95, 290, 290, rim * 0.2, 0.6); glint(0.45, 0.95, 734, 734, rim * 0.2, 0.7)
  }
  let n = px == 16 ? 3 : small ? 4 : 6, size: CGFloat = px == 16 ? 750 : small ? 710 : 676, round = size * (small ? 0.315 : 0.3), long = size * (px == 16 ? 0.4 : small ? 0.34 : 0.25), step = (0.24 + 5 * 0.445 - 0.24) / Double(n - 1), mid = CGPoint(x: 512, y: 502)
  for side in [1.0, -1.0] { for i in 0..<n {
    let a = -Double.pi / 2 + side * (0.24 + Double(i) * step), l = long * (1 - 0.32 * pow(Double(i) / Double(n - 1), 1.6)) * 0.99
    g.saveGState(); g.translateBy(x: mid.x + cos(a) * round, y: mid.y + sin(a) * round); g.rotate(by: a + side * .pi / 2 - .pi / 2 - side * 0.62); g.scaleBy(x: l, y: l)
    let leaf = CGMutablePath(); leaf.move(to: .zero); leaf.addCurve(to: CGPoint(x: 0, y: 1), control1: CGPoint(x: 0.295, y: 0.16), control2: CGPoint(x: 0.357, y: 0.62)); leaf.addCurve(to: .zero, control1: CGPoint(x: -0.357, y: 0.62), control2: CGPoint(x: -0.295, y: 0.16))
    if !small { g.saveGState(); g.setShadow(offset: CGSize(width: 0, height: -7 * CGFloat(px) / 1024), blur: 12 * CGFloat(px) / 1024, color: colour(0x5a1c08, 0.4)); g.addPath(leaf); g.setFillColor(colour(0x8f3a1b)); g.fillPath(); g.restoreGState() }
    g.addPath(leaf); g.clip()
    func half(_ x: CGFloat, _ c: [Int]) { g.saveGState(); g.clip(to: CGRect(x: x, y: 0, width: 0.4, height: 1)); g.drawLinearGradient(shade([(0, colour(c[1])), (1, colour(c[0]))]), start: .zero, end: CGPoint(x: 0, y: 1), options: both); g.restoreGState() }
    let light = small ? [0x96391a, 0x823115] : [0xc65f39, 0x9c4020], dark = small ? [0x7a2e14, 0x6a260f] : [0x8f3a1b, 0x6c2610]
    half(-0.4, light); half(0, dark); g.restoreGState()
  } }
  if !small { g.drawRadialGradient(shade([(0, colour(0xfff4d8, 0.95)), (0.4, colour(0xffdf9e, 0.5)), (1, colour(0xffd58a, 0))]), startCenter: mid, startRadius: 0, endCenter: mid, endRadius: 170, options: []) }
  let r = size * (small ? 0.14 : 0.112), c = mid; g.saveGState(); g.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)); g.clip()
  g.drawRadialGradient(shade([(0, colour(0xfffaec)), (0.5, colour(0xffd36e)), (1, colour(0xe8932a))]), startCenter: CGPoint(x: c.x - r * 0.25, y: c.y + r * 0.3), startRadius: 0, endCenter: c, endRadius: r, options: [.drawsAfterEndLocation]); g.restoreGState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: out); NSGraphicsContext.current!.cgContext.draw(rep.cgImage!, in: CGRect(x: 0, y: 0, width: px, height: px))
  NSGraphicsContext.restoreGraphicsState(); try! out.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/icon_\(name).png"))
}
