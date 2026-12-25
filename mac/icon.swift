// Draws the icon of Claudius: an open parachute that carries a small round body, on a dark tile. The same shape as Wreath.draw in panel/feel.js.
import AppKit
let folder = CommandLine.arguments[1]
func colour(_ hex: Int, _ a: CGFloat = 1) -> CGColor { CGColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a) }
func shade(_ all: [(CGFloat, CGColor)]) -> CGGradient { CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: all.map(\.1) as CFArray, locations: all.map(\.0))! }
for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep); let g = NSGraphicsContext.current!.cgContext; g.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
  let tile = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 186, cornerHeight: 186, transform: nil)
  g.saveGState(); g.addPath(tile); g.clip(); g.drawLinearGradient(shade([(0, colour(0x140c08)), (1, colour(0x3a2219))]), start: CGPoint(x: 512, y: 100), end: CGPoint(x: 512, y: 924), options: [])
  g.drawRadialGradient(shade([(0, colour(0xd97757, 0.34)), (0.5, colour(0xd97757, 0.11)), (1, colour(0xd97757, 0))]), startCenter: CGPoint(x: 512, y: 470), startRadius: 0, endCenter: CGPoint(x: 512, y: 470), endRadius: 340, options: []); g.restoreGState()
  g.saveGState(); g.addPath(CGPath(roundedRect: CGRect(x: 102, y: 102, width: 820, height: 820), cornerWidth: 184, cornerHeight: 184, transform: nil)); g.setStrokeColor(colour(0xffffff, 0.14)); g.setLineWidth(4); g.strokePath(); g.restoreGState()
  // Small icons get fewer gores, thicker lines and a larger body, so that they stay clear. Sizes are parts of `size`, counted downwards from the middle.
  let small = px <= 32, size: CGFloat = small ? 800 : 730, hem: [CGFloat] = small ? [-1, -0.36, 0.36, 1] : [-1, -0.68, -0.24, 0.24, 0.68, 1], tone = small ? [0xd97757, 0xf0a184, 0xd97757] : [0xa84e31, 0xd97757, 0xf0a184, 0xd97757, 0xa84e31]
  let W: CGFloat = 0.385, top: CGFloat = -0.385, heavy: CGFloat = small ? 0.05 : 0.03, body: CGFloat = small ? 0.105 : 0.084, at = hem.map { CGPoint(x: $0 * W, y: 0.025 - 0.1 * (1 - $0 * $0)) }
  g.translateBy(x: 512, y: 512); g.scaleBy(x: size, y: -size)
  g.setStrokeColor(colour(0xd97757)); g.setLineWidth(heavy); g.setLineCap(.round); for s in [-W, W] { g.move(to: CGPoint(x: s * 0.965, y: 0.022)); g.addLine(to: CGPoint(x: 0, y: 0.335)) }; g.strokePath()
  for k in 0..<tone.count {
    let a = at[k], d = at[k + 1], up = (small ? 0.05 : 0.075) * min(1, (d.x - a.x) / (0.44 * W)), gore = CGMutablePath(); gore.move(to: a)
    gore.addCurve(to: CGPoint(x: 0, y: top), control1: CGPoint(x: a.x, y: a.y + (top - a.y) * 0.56), control2: CGPoint(x: a.x * 0.56, y: top)); gore.addCurve(to: d, control1: CGPoint(x: d.x * 0.56, y: top), control2: CGPoint(x: d.x, y: d.y + (top - d.y) * 0.56))
    gore.addQuadCurve(to: a, control: CGPoint(x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 - up)); gore.closeSubpath()
    g.setFillColor(colour(tone[k])); g.setStrokeColor(colour(tone[k])); g.setLineWidth(0.004); g.setLineJoin(.round); g.addPath(gore); g.drawPath(using: .fillStroke)
  }
  g.setFillColor(colour(0xfff1e6)); g.fillEllipse(in: CGRect(x: -body, y: 0.335 - body, width: 2 * body, height: 2 * body))
  NSGraphicsContext.restoreGraphicsState(); try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/icon_\(name).png"))
}
