// Draws the icon of Claudius: a laurel wreath that keeps a small light, on a dark tile.
import AppKit
let folder = CommandLine.arguments[1]
func colour(_ hex: Int, _ a: CGFloat = 1) -> CGColor { CGColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a) }
func shade(_ all: [(CGFloat, CGColor)]) -> CGGradient { CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: all.map(\.1) as CFArray, locations: all.map(\.0))! }
for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep); let g = NSGraphicsContext.current!.cgContext; g.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
  let tile = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824), cornerWidth: 186, cornerHeight: 186, transform: nil)
  g.saveGState(); g.addPath(tile); g.clip(); g.drawLinearGradient(shade([(0, colour(0x08120e)), (1, colour(0x1f4236))]), start: CGPoint(x: 512, y: 100), end: CGPoint(x: 512, y: 924), options: [])
  g.drawRadialGradient(shade([(0, colour(0xffc857, 0.42)), (0.5, colour(0xffc857, 0.13)), (1, colour(0xffc857, 0))]), startCenter: CGPoint(x: 512, y: 500), startRadius: 0, endCenter: CGPoint(x: 512, y: 500), endRadius: 330, options: []); g.restoreGState()
  g.saveGState(); g.addPath(CGPath(roundedRect: CGRect(x: 102, y: 102, width: 820, height: 820), cornerWidth: 184, cornerHeight: 184, transform: nil)); g.setStrokeColor(colour(0xffffff, 0.14)); g.setLineWidth(4); g.strokePath(); g.restoreGState()
  // Small icons get fewer and larger leaves, so that they stay clear.
  let small = px <= 32, n = small ? 4 : 6, size: CGFloat = small ? 800 : 740, round = size * 0.315, long = size * (small ? 0.32 : 0.232), step = (0.24 + 5 * 0.445 - 0.24) / Double(n - 1)
  for side in [1.0, -1.0] { for i in 0..<n {
    let a = -Double.pi / 2 + side * (0.24 + Double(i) * step), l = long * (1 - 0.32 * pow(Double(i) / Double(n - 1), 1.6)) * 0.99
    g.saveGState(); g.translateBy(x: 512 + cos(a) * round, y: 500 + sin(a) * round); g.rotate(by: a + side * .pi / 2 - .pi / 2 - side * 0.62); g.scaleBy(x: l, y: l)
    let leaf = CGMutablePath(); leaf.move(to: .zero); leaf.addCurve(to: CGPoint(x: 0, y: 1), control1: CGPoint(x: 0.295, y: 0.16), control2: CGPoint(x: 0.357, y: 0.62)); leaf.addCurve(to: .zero, control1: CGPoint(x: -0.357, y: 0.62), control2: CGPoint(x: -0.295, y: 0.16))
    g.addPath(leaf); g.clip(); g.setFillColor(colour(side > 0 ? 0xb9f3d8 : 0x6fd8ae)); g.fill(CGRect(x: -0.4, y: 0, width: 0.4, height: 1)); g.setFillColor(colour(side > 0 ? 0x3fa57d : 0xb9f3d8)); g.fill(CGRect(x: 0, y: 0, width: 0.4, height: 1)); g.restoreGState()
  } }
  let r = size * (small ? 0.14 : 0.115), c = CGPoint(x: 512, y: 500); g.saveGState(); g.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)); g.clip()
  g.drawRadialGradient(shade([(0, colour(0xfff6de)), (0.55, colour(0xffc857)), (1, colour(0xe08a1e))]), startCenter: CGPoint(x: c.x - r * 0.25, y: c.y + r * 0.3), startRadius: 0, endCenter: c, endRadius: r, options: [.drawsAfterEndLocation]); g.restoreGState()
  NSGraphicsContext.restoreGraphicsState(); try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/icon_\(name).png"))
}
