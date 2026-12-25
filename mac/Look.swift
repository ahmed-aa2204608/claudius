// How Claudius looks on the screen. One light does everything: it lives in the
// wreath in the bar, flies out as a leaf to press things, shrinks to a dot to
// write and draw, and comes home again. Clicks go through all of it.
// Places are counted from the top left of the main display, downwards.
import AppKit

enum Tone {
  static let ink = "#0d1512", paper = "#f4f7f5", leaf = ["#a9efcf", "#3fbf8f", "#0e6b4e"], gold = ["#fff6de", "#ffc857", "#e08a1e"]
  static func parts(_ hex: String) -> (CGFloat, CGFloat, CGFloat) { let v = Int(hex.dropFirst(), radix: 16) ?? 0x12a273; return (CGFloat(v >> 16 & 255) / 255, CGFloat(v >> 8 & 255) / 255, CGFloat(v & 255) / 255) }
  static func cg(_ hex: String, _ a: CGFloat = 1) -> CGColor { let p = parts(hex); return CGColor(srgbRed: p.0, green: p.1, blue: p.2, alpha: a) }
  static func mix(_ a: String, _ b: String, _ k: CGFloat) -> CGColor { let p = parts(a), q = parts(b), t = min(1, max(0, k)); return CGColor(srgbRed: p.0 + (q.0 - p.0) * t, green: p.1 + (q.1 - p.1) * t, blue: p.2 + (q.2 - p.2) * t, alpha: 1) }
  static func light(_ hex: String) -> Bool { let p = parts(hex); return 0.2126 * p.0 + 0.7152 * p.1 + 0.0722 * p.2 > 0.72 }
}
func calm() -> Bool {
  #if TESTING
  if ProcessInfo.processInfo.environment["CLAUDIUS_CALM"] != nil { return true }
  #endif
  return NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
}
func mainTop() -> CGFloat { NSScreen.screens.first?.frame.maxY ?? 0 }
func clamp(_ v: CGFloat, _ a: CGFloat = 0, _ b: CGFloat = 1) -> CGFloat { min(b, max(a, v)) }

// A window that is only looked at.
func sheet(_ r: NSRect, above: Int = -1) -> NSPanel {
  let p = NSPanel(contentRect: r, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false), v = NSView(frame: NSRect(origin: .zero, size: r.size))
  p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = false; p.ignoresMouseEvents = true; p.hidesOnDeactivate = false; p.isReleasedWhenClosed = false; p.animationBehavior = .none
  p.level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + above); p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
  v.wantsLayer = true; p.contentView = v; return p
}

// A spring, set the way Apple sets them: how long it feels, and how much it bounces.
struct Spring {
  var at: CGFloat, to: CGFloat, v: CGFloat = 0; private(set) var k: CGFloat = 0, c: CGFloat = 0
  init(_ at: CGFloat, _ time: CGFloat, _ bounce: CGFloat = 0) { self.at = at; to = at; set(time, bounce) }
  mutating func set(_ time: CGFloat, _ bounce: CGFloat = 0) { k = pow(2 * .pi / time, 2); c = 4 * .pi * (1 - bounce) / time }
  mutating func step(_ dt: CGFloat) { let n = max(1, (dt / 0.004).rounded(.up)), h = dt / n; for _ in 0..<Int(n) { v += (k * (to - at) - c * v) * h; at += v * h }; if abs(to - at) < 1e-3, abs(v) < 1e-2 { at = to; v = 0 } }
  mutating func jump(_ x: CGFloat) { at = x; to = x; v = 0 }
  var still: Bool { at == to && v == 0 }
}

// Runs what is moving once for every picture of the display, and stops when nothing moves.
final class Ticker: NSObject {
  static let shared = Ticker()
  var screen: () -> NSScreen? = { nil }        // the display the bar is on. Another one may be faster
  private var link: CADisplayLink?, jobs: [String: (CGFloat) -> Bool] = [:], last = 0.0
  func run(_ name: String, _ job: @escaping (CGFloat) -> Bool) {
    jobs[name] = job; guard link == nil, let s = screen() ?? NSScreen.main ?? NSScreen.screens.first else { return }
    last = CACurrentMediaTime(); link = s.displayLink(target: self, selector: #selector(tick)); link?.add(to: .main, forMode: .common)
  }
  @objc private func tick() {
    let now = CACurrentMediaTime(), dt = CGFloat(min(0.25, now - last)); last = now
    #if TESTING
    Probe.tick(Double(dt))
    #endif
    CATransaction.begin(); CATransaction.setDisableActions(true)
    for (n, job) in jobs where !job(dt) { jobs[n] = nil }
    CATransaction.commit(); if jobs.isEmpty { link?.invalidate(); link = nil }
  }
}
class Drawn: CALayer {         // a layer that draws itself, without fading when it changes
  override init() { super.init(); contentsScale = 2 }
  override init(layer: Any) { super.init(layer: layer) }
  required init?(coder: NSCoder) { nil }
  override func action(forKey event: String) -> CAAction? { nil }
}

// ------------------------------------------------------------------ the light
final class Light {
  static let side: CGFloat = 170, count = 144, middle: CGFloat = 17.5, rest: CGFloat = -0.6
  // The outline of the leaf as distances from its middle, so that leaf and dot can melt into each other.
  static let blade: [CGFloat] = {
    let p = CGMutablePath(); p.move(to: .zero)
    for c in [[2, 3.4, 8.4, 14.6, 9.3, 21.4], [9.9, 26.2, 8.3, 30, 5.3, 29.9], [3.2, 29.8, 1.9, 27.2, 0, 27.2], [-1.9, 27.2, -3.2, 29.8, -5.3, 29.9], [-8.3, 30, -9.9, 26.2, -9.3, 21.4], [-8.4, 14.6, -2, 3.4, 0, 0]] as [[CGFloat]] { p.addCurve(to: CGPoint(x: c[4], y: c[5]), control1: CGPoint(x: c[0], y: c[1]), control2: CGPoint(x: c[2], y: c[3])) }
    p.closeSubpath()
    return (0..<count).map { i in let a = CGFloat(i) / CGFloat(count) * 2 * .pi; var lo: CGFloat = 0, hi: CGFloat = 22; for _ in 0..<16 { let m = (lo + hi) / 2; if p.contains(CGPoint(x: cos(a) * m, y: middle + sin(a) * m)) { lo = m } else { hi = m } }; return lo }
  }()
  private final class Face: Drawn { weak var light: Light?; override func draw(in g: CGContext) { light?.draw(g) } }
  enum Job { case none, work, draw }

  let panel = sheet(NSRect(x: 0, y: 0, width: side, height: side), above: 1)
  private let face = Face()
  private(set) var at = CGPoint.zero, presses = 0, job = Job.none, out = false
  private var v = CGPoint.zero, form = Spring(0, 0.26, 0.28), size = Spring(0, 0.28, 0.2), tilt = Spring(rest, 0.32, 0.3), dip = Spring(1, 0.22, 0.35), tone = Spring(0, 0.2), ink = Tone.gold[1]
  private struct Trip { var from: CGPoint, to: CGPoint, mid: CGPoint, t: CGFloat = 0, time: CGFloat, done: () -> Void }
  private var trip: Trip?, leaving: Timer?, worked = 0.0
  var nest: () -> CGPoint? = { nil }, changed: (Bool) -> Void = { _ in }        // where it lives, while that can be seen

  init() {
    face.light = self; face.frame = CGRect(x: 0, y: 0, width: Light.side, height: Light.side); face.shadowOpacity = 0.42; face.shadowRadius = 3.5; face.shadowOffset = CGSize(width: 0, height: -3)
    panel.contentView?.layer?.addSublayer(face)
  }

  // Working with its hands: flies there in exactly this time, and presses when it arrives.
  func go(_ x: Double, _ y: Double, _ ms: Double, _ press: String?, hidden: Bool) {
    leaving?.invalidate(); job = .work; worked = CACurrentMediaTime(); let to = CGPoint(x: x, y: y)
    if hidden { trip = nil; at = to; v = .zero; if !out { out = true; changed(true) }; panel.orderOut(nil); return }
    if !out || !panel.isVisible { appear(ms < 10 ? to : out ? at : nest() ?? CGPoint(x: x + 160, y: y - 160)) }
    panel.alphaValue = 1; form.to = 1; tone.to = 0; fly(to, ms / 1000) { [weak self] in if let press { self?.press(press) } }
  }
  // The work is over. It stays a moment, so that the last press can be seen.
  func leave() { leaving?.invalidate(); leaving = Timer.scheduledTimer(withTimeInterval: 0.9, repeats: false) { [weak self] _ in self?.home() } }

  // Drawing. Work goes first: while it presses things, lines appear without it.
  var free: Bool { job != .work || CACurrentMediaTime() - worked > 1 }
  func hold(_ p: CGPoint, for what: Job, _ colour: String, time: Double) {
    guard free, job != .draw || what == .draw else { return }
    if job != what { leaving?.invalidate(); job = what; if !out || !panel.isVisible { appear(out ? at : nest() ?? p) }; form.to = 0 }
    ink = colour; tone.to = 1; if time > 0 { fly(p, time) {} } else if trip != nil { trip?.to = p } else { v = .zero; at = p; place(); move() }
  }
  func release(_ what: Job) { if job == what { home() } }

  func home() {
    leaving?.invalidate(); job = .none; guard out else { return }
    guard panel.isVisible, !calm() else { return settle() }
    guard let n = nest() else { let p = panel; NSAnimationContext.runAnimationGroup({ $0.duration = 0.2; p.animator().alphaValue = 0 }) { [weak self] in if self?.job == Job.none { self?.settle() } }; return }        // the bar is hidden
    ink = Tone.gold[1]; form.to = 0; tone.to = 1; fly(n, 0.26) { [weak self] in self?.settle() }
  }
  private func settle() { trip = nil; panel.orderOut(nil); if out { out = false; changed(false) } }
  private func appear(_ p: CGPoint) {
    at = p; v = .zero; form.jump(0); size.jump(0.5); size.to = 1; tone.jump(0); tilt.jump(Light.rest); dip.jump(1); place(); face.setNeedsDisplay(); panel.alphaValue = 1; panel.orderFrontRegardless()
    if !out { out = true; changed(true) }
  }
  // In a slight arc. A new flight starts from where it is.
  private func fly(_ to: CGPoint, _ time: Double, _ done: @escaping () -> Void) {
    let dx = to.x - at.x, dy = to.y - at.y, d = hypot(dx, dy); guard d >= 1, time > 0.01, !calm() else { trip = nil; at = to; place(); move(); return done() }
    let bow = min(70, d * 0.13) * (dx >= 0 ? -1 : 1) * (dx >= 0 ? 1 : -1)
    trip = Trip(from: at, to: to, mid: CGPoint(x: (at.x + to.x) / 2 - dy / d * bow, y: (at.y + to.y) / 2 + dx / d * bow), time: time, done: done); move()
  }
  private func press(_ kind: String) { presses += 1; guard kind != "hover" else { return }; dip.at = 0.74; dip.v = 0; dip.to = 1; Seal.leave(at, kind); move() }
  private func place() { panel.setFrameOrigin(NSPoint(x: at.x - Light.side / 2, y: mainTop() - at.y - Light.side / 2)) }

  private func move() { Ticker.shared.run("light") { [weak self] dt in self?.step(dt) ?? false } }
  private func step(_ dt: CGFloat) -> Bool {
    let was = at; var arrived: (() -> Void)?
    if var t = trip {
      t.t += dt; let k = min(1, t.t / t.time), s = 1 - pow(1 - k, 1.55), e = s * s * s * (10 + s * (6 * s - 15)), i = 1 - e        // sets off at once, lands softly
      at = CGPoint(x: i * i * t.from.x + 2 * i * e * t.mid.x + e * e * t.to.x, y: i * i * t.from.y + 2 * i * e * t.mid.y + e * e * t.to.y); trip = k >= 1 ? nil : t; if k >= 1 { arrived = t.done }
      let f = 1 - pow(0.0001, dt * 6); v.x += ((at.x - was.x) / dt - v.x) * f; v.y += ((at.y - was.y) / dt - v.y) * f
    } else { let f = pow(0.0001, dt * 6); v.x *= f; v.y *= f; if hypot(v.x, v.y) < 8 { v = .zero } }
    tilt.to = Light.rest + clamp(v.x / 5200, -0.42, 0.42); form.step(dt); size.step(dt); tilt.step(dt); dip.step(dt); tone.step(dt)
    place(); face.setNeedsDisplay(); arrived?()
    return out && (trip != nil || v != .zero || ![form, size, tilt, dip, tone].allSatisfy(\.still))
  }
  fileprivate func draw(_ g: CGContext) {
    let m = clamp(form.at, -0.1, 1.15), k = clamp(m), speed = hypot(v.x, v.y), long = calm() ? 1 : 1 + min(0.85, speed / 3400), z = size.at * (1 + (dip.at - 1) * k), all = Light.count
    g.translateBy(x: Light.side / 2, y: Light.side / 2); g.scaleBy(x: 1, y: -1)        // from the tip, downwards
    if speed > 60 { let head = atan2(v.y, v.x); g.rotate(by: head); g.scaleBy(x: long, y: 1 / sqrt(long)); g.rotate(by: -head) }
    g.rotate(by: tilt.at * k); g.scaleBy(x: z, y: z)
    let cy = Light.middle * clamp(m, 0, 1.1), p = CGMutablePath()
    p.addLines(between: (0...all).map { i in let a = CGFloat(i) / CGFloat(all) * 2 * .pi, r = 6.4 + (Light.blade[i % all] - 6.4) * m; return CGPoint(x: cos(a) * r, y: cy + sin(a) * r) }); p.closeSubpath()
    g.setLineJoin(.round); g.addPath(p); g.setStrokeColor(.white); g.setLineWidth(2.4 + 1.8 * k); g.strokePath()
    let dot = tone.at > 0.01 ? Tone.mix(Tone.gold[1], ink, tone.at) : Tone.cg(Tone.gold[1]), green = Tone.cg(Tone.leaf[1]); g.addPath(p); g.clip()
    g.setFillColor(dot); g.fill(CGRect(x: -40, y: -20, width: 80, height: 90)); guard m > 0.05 else { return }
    g.setAlpha(k); g.setFillColor(green); g.fill(CGRect(x: -40, y: -20, width: 80, height: 90)); g.setFillColor(Tone.cg(Tone.leaf[2])); g.fill(CGRect(x: 0, y: -4, width: 24, height: 50))
    g.clip(to: CGRect(x: -20, y: -4, width: 20, height: 50)); g.drawLinearGradient(CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!, colors: [Tone.cg(Tone.gold[1], 0.75), Tone.cg(Tone.gold[1], 0)] as CFArray, locations: [0, 0.55])!, start: CGPoint(x: -6, y: 30), end: CGPoint(x: 0, y: 2), options: [.drawsBeforeStartLocation])
  }
  #if TESTING
  func render(_ g: CGContext) { g.saveGState(); draw(g); g.restoreGState() }
  #endif
}

// A press leaves the print of the wreath for a moment, like a ring in wax. It stays where it was pressed.
final class Seal {
  private final class Face: Drawn { var t: CGFloat = 0, colour = Tone.leaf[1]
    override func draw(in g: CGContext) {
      let k = clamp(t / 0.42), e = 1 - pow(1 - k, 3), r = 7 + 18 * e, a = 1 - k * k, l = (5 + 5.5 * e) * (1 - k * 0.35), w: CGFloat = 0.34; g.translateBy(x: 40, y: 40); g.scaleBy(x: 1, y: -1); g.setLineJoin(.round)
      for i in 0..<10 { g.saveGState(); g.rotate(by: CGFloat(i) / 10 * 2 * .pi + e * 0.35); g.translateBy(x: 0, y: -r); g.rotate(by: 1.15); g.scaleBy(x: l, y: l)
        let p = CGMutablePath(); p.move(to: .zero); p.addCurve(to: CGPoint(x: 0, y: -1), control1: CGPoint(x: w * 0.95, y: -0.16), control2: CGPoint(x: w * 1.15, y: -0.62)); p.addCurve(to: .zero, control1: CGPoint(x: -w * 1.15, y: -0.62), control2: CGPoint(x: -w * 0.95, y: -0.16))
        g.addPath(p); g.setStrokeColor(CGColor(gray: 1, alpha: a * 0.9)); g.setLineWidth(0.22); g.strokePath(); g.addPath(p); g.setFillColor(Tone.cg(colour, a)); g.fillPath(); g.restoreGState() }
    } }
  private(set) static var all: [Seal] = []
  let panel = sheet(NSRect(x: 0, y: 0, width: 80, height: 80), above: 0); private let face = Face()
  private init() { face.frame = CGRect(x: 0, y: 0, width: 80, height: 80); panel.contentView?.layer?.addSublayer(face) }
  static func leave(_ at: CGPoint, _ kind: String) {
    if all.count < 4 { all.insert(Seal(), at: 0) } else { all.insert(all.removeLast(), at: 0) }
    let s = all[0]; s.face.t = 0; s.face.colour = kind == "type" ? Tone.gold[1] : Tone.leaf[1]; s.panel.setFrameOrigin(NSPoint(x: at.x - 40, y: mainTop() - at.y - 40)); s.face.setNeedsDisplay(); s.panel.orderFrontRegardless()
    Ticker.shared.run("seals") { dt in
      for s in all where s.panel.isVisible { s.face.t += dt; if s.face.t >= 0.42 { s.panel.orderOut(nil) } else { s.face.setNeedsDisplay() } }
      return all.contains { $0.panel.isVisible }
    }
  }
}

// -------------------------------------------------------------------- the ink
// Lines as if drawn by hand: they swell in the middle, thin at the ends, and are never quite straight.
enum Hand {
  static func hum(_ s: CGFloat, _ t: CGFloat) -> CGFloat { sin(t * 2.1 + s) * 0.6 + sin(t * 4.7 + s * 2.3) * 0.4 }
  static func loop(_ r: CGRect, _ seed: CGFloat, square: Bool = false) -> [CGPoint] {        // a little past where it began
    let a = r.width / 2 + (square ? 9 : 12), b = r.height / 2 + (square ? 7 : 9), q = square ? 0.28 : clamp(0.84 - r.width / max(1, r.height) * 0.035, 0.55, 0.84), turn: CGFloat = square ? 1.04 : 1.09
    return (0...110).map { i in let k = CGFloat(i) / 110, t = -2.05 + k * 2 * .pi * turn, c = cos(t), s = sin(t), grow = square ? 1 + 0.012 * hum(seed, t) + 0.015 * k : 0.985 + 0.07 * k + 0.022 * hum(seed, t)
      return CGPoint(x: r.midX + (c < 0 ? -1 : 1) * pow(abs(c), q) * a * grow, y: r.midY + (s < 0 ? -1 : 1) * pow(abs(s), q) * b * grow - 1.5 + k * 3) }
  }
  static func line(_ from: CGPoint, _ to: CGPoint, _ seed: CGFloat, bend: CGFloat = 0) -> (points: [CGPoint], control: CGPoint) {
    let dx = to.x - from.x, dy = to.y - from.y, d = max(1, hypot(dx, dy)), bow = d * bend * (dx * dy > 0 ? -1 : 1), c = CGPoint(x: (from.x + to.x) / 2 - dy / d * bow, y: (from.y + to.y) / 2 + dx / d * bow), shake = min(0.8, d / 260)
    return ((0...40).map { i in let k = CGFloat(i) / 40, j = 1 - k; return CGPoint(x: j * j * from.x + 2 * j * k * c.x + k * k * to.x + hum(seed, k * 6) * shake, y: j * j * from.y + 2 * j * k * c.y + k * k * to.y + hum(seed + 2, k * 6) * shake) }, c)
  }
  static func arrow(_ from: CGPoint, _ to: CGPoint, _ seed: CGFloat) -> [[CGPoint]] {
    let l = line(from, to, seed, bend: 0.16), t = atan2(to.y - l.control.y, to.x - l.control.x), h = min(13, 6 + hypot(to.x - from.x, to.y - from.y) * 0.06)
    return [l.points, [CGPoint(x: to.x + cos(t + 2.55) * h, y: to.y + sin(t + 2.55) * h), to, CGPoint(x: to.x + cos(t - 2.55) * h, y: to.y + sin(t - 2.55) * h)]]
  }
  static func under(_ r: CGRect, _ seed: CGFloat) -> [CGPoint] { (0...40).map { i in let k = CGFloat(i) / 40; return CGPoint(x: r.minX - 2 + (r.width + 5) * k, y: r.maxY + 4 - sin(k * .pi) * 1.6 + hum(seed, k * 5) * 0.9) } }
}

// Draws circles, arrows and notes over everything, on every display. Clicks go
// straight through to what is underneath, except on the small X that clears it.
final class Board: NSObject {
  struct Mark: Equatable { var shape = "", text = "", colour = "", hidden = false; var at = CGRect.zero, to: CGPoint? }
  private(set) var marks: [Mark] = [], sheets: [NSPanel] = [], pieces = 0
  let cross = sheet(NSRect(x: 0, y: 0, width: 26, height: 26))
  var back = Tone.ink, ink = Tone.paper, wipe: () -> Void = {}, light: Light?

  // One line. `done` is how much of its length is drawn.
  private final class Stroke {
    let p: [CGPoint], at: [CGFloat], tall: CGFloat, edge = CAShapeLayer(), line = CAShapeLayer(); var long: CGFloat { at.last ?? 0 }
    init(_ points: [CGPoint], _ colour: String, _ tall: CGFloat, _ root: CALayer) {
      p = points; self.tall = tall; var n: CGFloat = 0; at = points.indices.map { i in if i > 0 { n += hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) }; return n }
      // A light edge, or a dark one for light colours, keeps it readable on any background.
      let bright = Tone.light(colour), e = bright ? Tone.cg(Tone.ink, 0.7) : Tone.cg("#ffffff", 0.92)
      for (l, c, w) in [(edge, e, 3.6), (line, Tone.cg(colour), 0.9)] as [(CAShapeLayer, CGColor, CGFloat)] { l.fillColor = c; l.strokeColor = c; l.lineWidth = w; l.lineJoin = .round; l.lineCap = .round; root.addSublayer(l) }
      edge.shadowOpacity = 0.3; edge.shadowRadius = 2.5; edge.shadowOffset = CGSize(width: 0, height: -1)
    }
    func pen(_ done: CGFloat) -> CGPoint { let i = max(1, at.firstIndex { $0 >= done } ?? p.count - 1), k = clamp((done - at[i - 1]) / max(0.001, at[i] - at[i - 1])); return CGPoint(x: p[i - 1].x + (p[i].x - p[i - 1].x) * k, y: p[i - 1].y + (p[i].y - p[i - 1].y) * k) }
    func draw(_ done: CGFloat) {
      guard done > 0.5 else { edge.path = nil; line.path = nil; return }
      var l: [CGPoint] = [], r: [CGPoint] = []
      for i in p.indices {
        let last = at[i] >= done, b = last ? pen(done) : p[i], a = p[max(0, i - 1)], c = p[min(p.count - 1, i + 1)], t = atan2(c.y - a.y, c.x - a.x), here = min(at[i], done)
        let w = 1.55 * (0.42 + 0.58 * pow(sin(.pi * clamp(0.08 + here / long * 0.84)), 0.6)) * (1 + 0.1 * Hand.hum(3, here * 0.03))
        l.append(CGPoint(x: b.x + sin(t) * w, y: tall - (b.y - cos(t) * w))); r.append(CGPoint(x: b.x - sin(t) * w, y: tall - (b.y + cos(t) * w))); if last { break }
      }
      let path = CGMutablePath(); path.addLines(between: l + r.reversed()); path.closeSubpath(); edge.path = path; line.path = path
    }
  }
  // A few words on a small tag. `done` counts the words that can be read.
  private final class Tag: Drawn {
    let store: NSTextStorage, layout = NSLayoutManager(), box: NSTextContainer, words: [NSRange]; private(set) var spots: [CGRect] = []; var place = CGRect.zero, done: CGFloat = 0, back = "", ink = ""
    init(_ text: String, _ back: String, _ ink: String) {
      let s = NSMutableParagraphStyle(); s.baseWritingDirection = .natural; s.alignment = .natural; s.lineSpacing = 1
      store = NSTextStorage(string: text, attributes: [.font: NSFont.systemFont(ofSize: 16, weight: .semibold), .paragraphStyle: s]); box = NSTextContainer(size: NSSize(width: 280, height: 400)); box.lineFragmentPadding = 0; layout.addTextContainer(box); store.addLayoutManager(layout)
      var w: [NSRange] = []; (text as NSString).enumerateSubstrings(in: NSRange(location: 0, length: (text as NSString).length), options: .byWords) { _, r, all, _ in w.append(all) }; words = w.isEmpty ? [NSRange(location: 0, length: (text as NSString).length)] : w
      super.init(); self.back = back; self.ink = ink; layout.ensureLayout(for: box); spots = words.map { layout.boundingRect(forGlyphRange: layout.glyphRange(forCharacterRange: $0, actualCharacterRange: nil), in: box) }
    }
    override init(layer: Any) { let o = layer as! Tag; store = o.store; box = o.box; words = o.words; super.init(layer: layer) }
    required init?(coder: NSCoder) { nil }
    var fit: NSSize { let u = layout.usedRect(for: box); return NSSize(width: ceil(u.width) + 26, height: ceil(u.height) + 15) }
    var rtl: Bool { NSParagraphStyle.defaultWritingDirection(forLanguage: nil) == .rightToLeft || store.string.unicodeScalars.first { $0.properties.isAlphabetic }.map { (0x590...0x8ff).contains($0.value) } ?? false }
    override func draw(in g: CGContext) {
      let r = CGRect(origin: .zero, size: bounds.size).insetBy(dx: 0.5, dy: 0.5); g.addPath(CGPath(roundedRect: r, cornerWidth: 12, cornerHeight: 12, transform: nil)); g.setFillColor(Tone.cg(back, 0.97)); g.fillPath()
      g.addPath(CGPath(roundedRect: r, cornerWidth: 12, cornerHeight: 12, transform: nil)); g.setStrokeColor(Tone.cg(ink, 0.22)); g.setLineWidth(1); g.strokePath()
      let c = Tone.parts(ink); for (i, w) in words.enumerated() { let to = i + 1 < words.count ? words[i + 1].location : store.length, from = i == 0 ? 0 : w.location; store.addAttribute(.foregroundColor, value: NSColor(srgbRed: c.0, green: c.1, blue: c.2, alpha: clamp((done - CGFloat(i)) / 1.5)), range: NSRange(location: from, length: to - from)) }
      g.saveGState(); g.translateBy(x: 0, y: bounds.height); g.scaleBy(x: 1, y: -1); NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(cgContext: g, flipped: true)
      layout.drawGlyphs(forGlyphRange: layout.glyphRange(for: box), at: NSPoint(x: 13, y: 7)); NSGraphicsContext.restoreGraphicsState(); g.restoreGState()
    }
  }
  private struct Part { let from: CGFloat, time: CGFloat, start: CGPoint, run: (CGFloat) -> CGPoint?; var begun = false }
  private var parts: [Part] = [], finish: [() -> Void] = [], clock: CGFloat = 0

  override init() {
    super.init()
    let b = NSButton(frame: NSRect(x: 0, y: 0, width: 26, height: 26)); b.isBordered = false; b.wantsLayer = true; b.layer?.cornerRadius = 13; b.layer?.borderWidth = 1; b.toolTip = "Clear the drawings"
    b.setAccessibilityLabel("Clear the drawings"); b.target = self; b.action = #selector(clear); b.image = NSImage(systemSymbolName: "xmark", accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: 10, weight: .bold))
    cross.contentView = b; cross.ignoresMouseEvents = false; cross.hasShadow = true
  }
  @objc func clear() { wipe() }

  func show(_ list: [[String: Any]]) {
    let next: [Mark] = list.map { m in
      func n(_ k: String) -> Double? { (m[k] as? NSNumber)?.doubleValue }
      return Mark(shape: m["shape"] as? String ?? "", text: m["text"] as? String ?? "", colour: m["colour"] as? String ?? "#12a273", hidden: m["hidden"] as? Bool ?? false, at: CGRect(x: n("x") ?? 0, y: n("y") ?? 0, width: n("w") ?? 0, height: n("h") ?? 0), to: n("x2").flatMap { x in n("y2").map { CGPoint(x: x, y: $0) } })
    }
    let fresh = next.count != marks.count || zip(next, marks).contains { $0.shape != $1.shape || $0.text != $1.text || ($0.hidden != $1.hidden && !$0.hidden) }
    guard fresh || next != marks else { return }
    marks = next; draw(animated: fresh)
  }
  func draw(animated: Bool) {
    parts = []; finish = []; pieces = 0; light?.release(.draw)
    let seen = marks.filter { !$0.hidden }
    guard !seen.isEmpty else { sheets.forEach { $0.orderOut(nil) }; cross.orderOut(nil); return }
    if sheets.count != NSScreen.screens.count || zip(sheets, NSScreen.screens).contains(where: { $0.frame != $1.frame }) { sheets.forEach { $0.orderOut(nil) }; sheets = NSScreen.screens.map { sheet($0.frame) } }
    var corner: CGPoint?, time: CGFloat = 0, tags: [CGRect] = []; let main = mainTop()
    CATransaction.begin(); CATransaction.setDisableActions(true)
    for p in sheets {
      guard let root = p.contentView?.layer else { continue }
      root.sublayers?.forEach { $0.removeFromSuperlayer() }; let f = p.frame, left = f.minX, top = main - f.maxY, size = f.size        // this display, from the top left of the main one
      func out(_ q: CGPoint) -> CGPoint { CGPoint(x: q.x + left, y: q.y + top) }
      for (i, m) in seen.enumerated() where CGRect(x: left - 4, y: top - 4, width: size.width + 8, height: size.height + 8).contains(CGPoint(x: m.at.midX, y: m.at.midY)) {
        let r = m.at.offsetBy(dx: -left, dy: -top), (lines, area, above) = Board.shape(m, r, m.to.map { CGPoint(x: $0.x - left, y: $0.y - top) }, size, CGFloat(i + 1))
        for (n, l) in lines.enumerated() {
          let s = Stroke(l, m.colour, size.height, root), t = n > 0 ? 0.1 : clamp(s.long / 1500, 0.16, 0.46); pieces += 1; finish.append { s.draw(s.long) }
          if n == 0 { time += 0.1 }; parts.append(Part(from: time, time: t, start: out(s.pen(0)), run: { k in s.draw(s.long * k * k * (3 - 2 * k)); return out(s.pen(s.long * k * k * (3 - 2 * k))) })); time += t
        }
        var all = area
        if !m.text.isEmpty {
          let t = Tag(m.text, back, ink), fit = t.fit; pieces += 1
          var y = m.shape == "note" ? r.midY - fit.height / 2 : above ? area.minY - fit.height - 8 : area.maxY + 8; if y + fit.height > size.height - 8 { y = area.minY - fit.height - 8 }; if y < 34 { y = area.maxY + 8 }
          t.place = CGRect(x: clamp(area.midX - fit.width / 2, 8, size.width - fit.width - 8).rounded(), y: min(y, size.height - fit.height - 8).rounded(), width: fit.width, height: fit.height)
          for _ in 0..<4 { guard let o = tags.first(where: { $0.insetBy(dx: -3, dy: -3).intersects(t.place.offsetBy(dx: left, dy: top)) }) else { break }; let below = o.maxY - top + 6; t.place.origin.y = below + fit.height < size.height - 8 ? below : o.minY - top - fit.height - 6 }        // two notes never cover each other
          tags.append(t.place.offsetBy(dx: left, dy: top)); t.frame = CGRect(x: t.place.minX, y: size.height - t.place.maxY, width: fit.width, height: fit.height); t.shadowOpacity = 0.3; t.shadowRadius = 8; t.shadowOffset = CGSize(width: 0, height: -4); t.contentsScale = max(2, p.backingScaleFactor); root.addSublayer(t); t.setNeedsDisplay()
          let n = CGFloat(t.words.count), rtl = t.rtl; func spot(_ w: Int) -> CGPoint { let b = t.spots[min(max(w, 0), t.spots.count - 1)]; return out(CGPoint(x: t.place.minX + 13 + (rtl ? b.minX - 8 : b.maxX + 6), y: t.place.minY + 7 + b.midY)) }
          finish.append { t.opacity = 1; t.done = n + 2; t.setNeedsDisplay() }; let span = 0.05 * n + 0.004 * CGFloat(m.text.count); time += 0.09
          parts.append(Part(from: time, time: span, start: out(CGPoint(x: t.place.minX + (rtl ? fit.width - 8 : 8), y: t.place.midY)), run: { k in t.opacity = Float(clamp(k * n * 1.6)); t.done = k * (n + 2); t.setNeedsDisplay(); return spot(Int(k * n)) })); time += span; all = all.union(t.place)
        }
        let c = CGPoint(x: all.minX + left - 20, y: all.minY + top - 20); if corner == nil || c.y < corner!.y { corner = c }
      }
      p.orderFrontRegardless()
    }
    let moves = animated && !calm(); if moves { hide() } else { finish.forEach { $0() }; parts = [] }
    CATransaction.commit()
    if let c = corner {
      let b = cross.contentView as? NSButton, i = Tone.parts(ink); b?.layer?.backgroundColor = Tone.cg(back, 0.97); b?.layer?.borderColor = Tone.cg(ink, 0.25); b?.contentTintColor = NSColor(srgbRed: i.0, green: i.1, blue: i.2, alpha: 1)
      let q = NSPoint(x: c.x, y: main - c.y - 26), f = (sheets.first { $0.frame.contains(q) } ?? sheets[0]).frame; cross.setFrameOrigin(NSPoint(x: min(max(q.x, f.minX + 4), f.maxX - 30), y: min(max(q.y, f.minY + 4), f.maxY - 60))); cross.orderFrontRegardless()
    }
    guard moves else { return }
    // The light draws them one after the other. Many marks go faster, so that nobody has to wait.
    let pace = max(1, time / 2.2), pen = seen.first?.colour ?? ink; clock = 0
    Ticker.shared.run("board") { [weak self] dt in
      guard let self, !self.parts.isEmpty else { return false }
      self.clock += dt * pace; var spot: CGPoint?
      for i in self.parts.indices where self.clock >= self.parts[i].from - 0.1 {
        if !self.parts[i].begun { self.parts[i].begun = true; self.light?.hold(self.parts[i].start, for: .draw, pen, time: Double(0.1 / pace)) }
        if self.clock >= self.parts[i].from { spot = self.parts[i].run(min(1, (self.clock - self.parts[i].from) / self.parts[i].time)) }
      }
      if let spot, let l = self.parts.last(where: { $0.begun }), self.clock >= l.from { self.light?.hold(spot, for: .draw, pen, time: 0) }
      if let l = self.parts.last, self.clock > l.from + l.time + 0.15 { self.parts = []; self.finish.forEach { $0() }; self.light?.release(.draw); return false }
      return true
    }
  }
  private func hide() { for p in sheets { p.contentView?.layer?.sublayers?.forEach { ($0 as? Tag)?.opacity = 0; ($0 as? CAShapeLayer)?.path = nil } } }

  // The lines of one mark, the area they cover, and whether its words belong above them.
  private static func shape(_ m: Mark, _ r: CGRect, _ to: CGPoint?, _ size: NSSize, _ seed: CGFloat) -> ([[CGPoint]], CGRect, Bool) {
    switch m.shape {
    case "circle": return ([Hand.loop(r, seed)], r.insetBy(dx: -15, dy: -12), false)
    case "box": return ([Hand.loop(r, seed, square: true)], r.insetBy(dx: -11, dy: -9), false)
    case "underline": return ([Hand.under(r, seed)], r.insetBy(dx: -3, dy: -6), false)
    case "arrow", "line":
      var tip = to ?? .zero, tail = CGPoint(x: r.midX, y: r.midY)
      if to == nil {        // from the emptier side: towards the middle of the screen
        let right = r.midX < size.width / 2, down = r.midY < size.height / 2
        tip = CGPoint(x: right ? min(r.maxX + 5, r.midX + 60) : max(r.minX - 5, r.midX - 60), y: down ? r.maxY + 5 : r.minY - 5); tail = CGPoint(x: tip.x + (right ? 78 : -78), y: tip.y + (down ? 62 : -62))
      }
      let end = CGRect(x: tail.x - 1, y: tail.y - 1, width: 2, height: 2)
      return (m.shape == "line" ? [Hand.line(tail, tip, seed).points] : Hand.arrow(tail, tip, seed), end, tail.y < tip.y)
    default: return ([], r, false)
    }
  }
}

// ------------------------------------------------------------------ the ground
// What the words stand on: the wreath's disc, and the tablet under it. Glass, colour, edge and shadow are all drawn here and
// move together, on the clock of the display. The page puts its words where they will stay and lets them appear. Meanwhile it
// is cut to the same shape, so that no word stands outside a tablet that is still growing.
final class Ground {
  struct Wear: Equatable { var light = false, own = false, back = "#101815", ink = "#f3f7f5", solid = false, sharp = false }
  // One shape with everything that belongs to it.
  private final class Slab {
    let shade = NSView(), colour = NSView(), near = CALayer(), far = CALayer(), rim = CALayer(), hole = CAShapeLayer(), shine = CAGradientLayer(), line = CAShapeLayer(); var glass: NSView?, drawn: [CGFloat] = []
    static let wide: CGFloat = 64        // how far the shadow reaches
    init(_ host: NSView) {
      for v in [shade, colour] { v.wantsLayer = true; host.addSubview(v) }
      for l in [near, far, rim] { l.contentsScale = 2; shade.layer?.addSublayer(l) }; hole.fillRule = .evenOdd; shade.layer?.mask = hole        // the shadow lies around it, never under the glass, which would turn grey
      near.shadowRadius = 1; near.shadowOffset = CGSize(width: 0, height: -1); far.shadowRadius = 16; far.shadowOffset = CGSize(width: 0, height: -12); rim.borderWidth = 0.5; rim.borderColor = CGColor(gray: 0, alpha: 0.2)
      line.fillColor = nil; line.strokeColor = .black; line.lineWidth = 1; shine.mask = line; shine.colors = [CGColor(gray: 1, alpha: 0.25), CGColor(gray: 1, alpha: 0)]; shine.startPoint = CGPoint(x: 0.5, y: 1); shine.isHidden = true; colour.layer?.addSublayer(shine)        // on a dark window only this light tells the tablet from what is behind it
    }
    func hide() { if !colour.isHidden { colour.isHidden = true; shade.isHidden = true; glass?.isHidden = true; drawn = [] } }
    func put(_ f: NSRect, _ r: CGFloat, _ alpha: CGFloat) {
      colour.alphaValue = alpha; shade.alphaValue = alpha; glass?.alphaValue = alpha; let now = [f.minX, f.minY, f.width, f.height, r]; guard now != drawn else { return }; drawn = now
      let w = Slab.wide, mine = NSRect(x: w, y: w, width: f.width, height: f.height), path = CGPath(roundedRect: mine, cornerWidth: min(r, f.width / 2, f.height / 2), cornerHeight: min(r, f.width / 2, f.height / 2), transform: nil), in8 = mine.insetBy(dx: min(8, f.width / 2 - 1), dy: min(8, f.height / 2 - 1)), r8 = max(0, min(r - 8, in8.width / 2, in8.height / 2))
      colour.isHidden = false; shade.isHidden = false; glass?.isHidden = false
      colour.frame = f; colour.layer?.cornerRadius = r; shade.frame = f.insetBy(dx: -w, dy: -w); for l in [near, far, hole] { l.frame = CGRect(origin: .zero, size: shade.frame.size) }
      near.shadowPath = path; far.shadowPath = CGPath(roundedRect: in8, cornerWidth: r8, cornerHeight: r8, transform: nil); rim.frame = mine.insetBy(dx: -0.5, dy: -0.5); rim.cornerRadius = r + 0.5
      shine.frame = CGRect(origin: .zero, size: f.size); line.frame = shine.frame; line.path = CGPath(roundedRect: shine.bounds.insetBy(dx: 0.5, dy: 0.5), cornerWidth: max(0, min(r, f.width / 2, f.height / 2) - 0.5), cornerHeight: max(0, min(r, f.width / 2, f.height / 2) - 0.5), transform: nil); shine.endPoint = CGPoint(x: 0.5, y: 1 - min(1, r / f.height))
      let cut = CGMutablePath(); cut.addRect(CGRect(origin: .zero, size: shade.frame.size)); cut.addPath(path); hole.path = cut
      if let glass { if glass.frame != f { glass.frame = f }
        if #available(macOS 26.0, *), let g = glass as? NSGlassEffectView { if g.cornerRadius != r { g.cornerRadius = r } } else if let v = glass as? NSVisualEffectView { let k = r.rounded(); if v.maskImage?.capInsets.top != k { v.maskImage = Ground.mask(k) } } }
    }
  }
  let host = NSView(), cut = CALayer(); private(set) var wear = Wear()
  private var disc: Slab!, tablet: Slab!, over = CALayer(), leaf = CALayer(), under = CALayer(), kind = "none", drop = false, paged = false, leaving = false, from: CGFloat = 57, held = 0.0
  // Width, height, corner, top, how visible, how thick its colour is.
  private var body = [Spring(56, 0.3, 0.06), Spring(28, 0.3, 0.06), Spring(14, 0.3), Spring(96, 0.3), Spring(0, 0.12), Spring(0.8, 0.14)]
  var moved: () -> Void = {}        // it stands still again

  init(_ size: NSSize) {
    host.frame = NSRect(origin: .zero, size: size); host.wantsLayer = true; disc = Slab(host); tablet = Slab(host)
    cut.frame = host.bounds; for l in [over, leaf, under] { l.backgroundColor = .black; cut.addSublayer(l) }; under.contentsScale = 2; film.frame = NSRect(x: middle - 28, y: size.height - 88, width: 56, height: 56); film.wantsLayer = true; film.isHidden = true; reel.frame = film.bounds; reel.isGeometryFlipped = false; film.layer?.addSublayer(reel); host.addSubview(film); dressed(); draw()
  }
  private var middle: CGFloat { (host.bounds.width / 2).rounded() }
  // Where the tablet is now, from the top left. nil when there is none. Clicks go by this, also while it moves.
  var now: CGRect? { kind == "none" ? nil : CGRect(x: middle - body[0].at / 2, y: body[3].at, width: body[0].at, height: body[1].at) }
  var still: Bool { !leaving && body.allSatisfy(\.still) }

  // The page says once where the tablet goes. The way there is drawn here, for every picture of the display.
  func go(_ kind: String, w: CGFloat, h: CGFloat, y: CGFloat, page: Bool = false, drop: Bool = false) {
    let was = self.kind, on = kind != "none"; self.kind = kind; paged = page; if drop != self.drop { self.drop = drop; dressed() }
    if !on, leaving { return }        // it is on its way already
    if was == "none", on { body[0].jump(min(120, w)); body[1].jump(28); body[2].jump(14); body[3].jump(y) }        // it opens out of the wreath
    for (i, to) in [on ? w : 56, on ? h : 28, kind == "full" ? 22 : 14, y, on ? 1 : 0, thick].enumerated() { body[i].to = to }
    let home = !on && was != "none" && !calm(); for i in [0, 1, 3] { body[i].set(home ? 0.2 : 0.3, home || i == 3 ? 0 : 0.06) }
    if home { body[0].set(0.17, 0); body[3].to = y - 24; from = max(57, body[0].at); held = 0.05 }; if on || home { leaving = home }; move()
  }
  // Put away, it goes back into the wreath: first the words go out while it stands still, then it gets lower and narrower at the
  // same time, so that it is never a long bar, up behind the disc. It fades with its width, and nothing is left of it when it is
  // as wide as the disc. The page does the same where it draws the ground itself (homeward in panel/look.js).
  private func homeward() { let k = (body[0].at - 56) / (from - 56); body[4].jump(min(1, max(0, k * 2))); if k < 0.01 { body[4].jump(0); leaving = false } }
  // It has been out of sight, and opens anew.
  // The page has said long ago how large it is to be, and says it only once, so the goals are read before the jump: it moves them too.
  func enter() { guard kind != "none", !calm() else { return }; let w = body[0].to, h = body[1].to, y = body[3].to; body[0].jump(56); body[1].jump(28); body[4].jump(0); go(kind, w: w, h: h, y: y, page: paged, drop: drop) }
  private func move() {
    if calm() { for i in body.indices { body[i].jump(body[i].to) } }; draw(); guard !still else { return moved() }
    Ticker.shared.run("ground") { [weak self] dt in
      guard let self else { return false }; if self.leaving, self.held > 0 { self.held -= dt; return true }; for i in self.body.indices { self.body[i].step(dt) }; if self.leaving { self.homeward() }; self.draw(); if self.still { self.moved(); return false }; return true
    }
  }
  private func draw() {
    CATransaction.begin(); CATransaction.setDisableActions(true); let tall = host.bounds.height, seen = min(1, max(0, body[4].at)); disc.put(NSRect(x: middle - 28, y: tall - 88, width: 56, height: 56), 28, 1)
    let w = max(1, body[0].at), h = max(1, body[1].at), y = body[3].at, r = min(body[2].at, w / 2, h / 2), f = NSRect(x: middle - w / 2, y: tall - y - h, width: w, height: h)
    if seen > 0.01 { tablet.put(f, r, seen); tablet.colour.layer?.backgroundColor = Tone.cg(wear.back, min(1, max(0, body[5].at))) } else { tablet.hide() }
    // The page shows above the tablet, where the wreath is with the pointer that leans on it, and on the tablet itself.
    over.frame = CGRect(x: 0, y: tall - y, width: host.bounds.width, height: y); leaf.frame = CGRect(x: middle - 50, y: tall - 128, width: 100, height: 60); under.frame = seen > 0.01 ? f : .zero; under.cornerRadius = r; CATransaction.commit()
  }

  // ---- the leaves while they ripple: one turn of it, as pictures from the page, which the display repeats by itself.
  private let film = NSView(), reel = CALayer(); private var reelKey = "", want = "", reelled: [NSValue] = []
  var leaves: String { "\(!film.isHidden && reel.animation(forKey: "roll") != nil ? "display" : "page")" }
  func roll(_ key: String, _ png: String?, beat: Double, n: Int, row: Int, at: Double, _ on: @escaping () -> Void) {
    guard n > 0, n < 1000, row > 0, beat > 0 else { return }; want = key; let sent = CACurrentMediaTime()
    let play = { [self] in
      guard want == key else { return }
      let a = CAKeyframeAnimation(keyPath: "contentsRect"); a.values = reelled; a.calculationMode = .discrete; a.duration = beat; a.repeatCount = .infinity; a.isRemovedOnCompletion = false; a.beginTime = reel.convertTime(sent, from: nil) - at
      CATransaction.begin(); CATransaction.setDisableActions(true); film.isHidden = false; reel.add(a, forKey: "roll"); CATransaction.commit(); on()
    }
    if key == reelKey { return play() }; guard let png else { return }
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in        // unpacked beside the main thread, so that nothing stops for it
      guard let d = Data(base64Encoded: png), let i = NSBitmapImageRep(data: d)?.cgImage, let g = CGContext(data: nil, width: i.width, height: i.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return }
      g.draw(i, in: CGRect(x: 0, y: 0, width: i.width, height: i.height)); guard let ready = g.makeImage() else { return }; let rows = (n + row - 1) / row
      DispatchQueue.main.async { guard let self, self.want == key || self.want.isEmpty else { return }        // kept also when the page has taken over again meanwhile
        self.reelKey = key; self.reelled = (0..<n).map { NSValue(rect: NSRect(x: Double($0 % row) / Double(row), y: 1 - Double($0 / row + 1) / Double(rows), width: 1 / Double(row), height: 1 / Double(rows))) }
        CATransaction.begin(); CATransaction.setDisableActions(true); self.reel.contents = ready; self.reel.contentsRect = self.reelled[0].rectValue; CATransaction.commit(); play()
      }
    }
  }
  // The page draws them again. The pictures stay a moment longer, so that there is never a gap.
  func unroll() { want = ""; DispatchQueue.main.asyncAfter(deadline: .now() + 0.034) { [self] in if want.isEmpty { reel.removeAnimation(forKey: "roll"); film.isHidden = true } } }

  // ---- how it looks
  private var bare: Bool { wear.solid || wear.own }        // no glass
  private var thick: CGFloat { bare ? 1 : paged ? 0.95 : wear.light ? 0.9 : 0.8 }
  func put(on w: Wear) { guard w != wear else { return }; wear = w; dressed(); body[5].to = thick; move() }
  private func dressed() {
    CATransaction.begin(); CATransaction.setDisableActions(true); let edge: (Bool) -> CGColor = { [wear] light in light ? Tone.cg("#101815", wear.sharp ? 0.3 : 0.15) : CGColor(gray: 1, alpha: wear.sharp ? 0.4 : 0.28) }
    for (s, light) in [(disc!, false), (tablet!, wear.light)] {
      if bare != (s.glass == nil) { s.glass?.removeFromSuperview(); s.glass = bare ? nil : Ground.pane(light); if let g = s.glass { host.addSubview(g, positioned: .below, relativeTo: s.colour) }; s.drawn = [] } else if let g = s.glass { Ground.tint(g, light) }
      s.near.shadowOpacity = light ? 0.13 : 0.27; s.far.shadowOpacity = light ? 0.2 : 0.53; s.shine.isHidden = light || wear.own && s === tablet || s === tablet && drop
    }
    disc.colour.layer?.backgroundColor = Tone.cg("#101815", bare ? 1 : 0.77); disc.colour.layer?.borderColor = edge(false); disc.colour.layer?.borderWidth = 0.5        // the leaves need a dark ground, also in the light look
    let b = tablet.colour.layer; b?.borderWidth = drop ? 2 : 0.5; b?.borderColor = drop ? Tone.cg(wear.own ? wear.ink : wear.light ? "#0b7a55" : "#55cf9f") : wear.own ? Tone.mix(wear.back, wear.ink, wear.sharp ? 0.6 : 0.3) : edge(wear.light); CATransaction.commit(); draw()
  }
  static var newest: Bool {
    #if TESTING
    if ProcessInfo.processInfo.environment["CLAUDIUS_OLD_GLASS"] != nil { return false }        // to see it as on macOS 14 and 15
    #endif
    return true
  }
  private static func tint(_ p: NSView, _ light: Bool) {
    p.appearance = NSAppearance(named: light ? .aqua : .darkAqua)
    if #available(macOS 26.0, *), let g = p as? NSGlassEffectView { g.tintColor = light ? NSColor(srgbRed: 0.97, green: 0.98, blue: 0.976, alpha: 0.55) : NSColor(srgbRed: 0.05, green: 0.08, blue: 0.07, alpha: 0.55) }
  }
  private static func pane(_ light: Bool) -> NSView {
    let p: NSView; if #available(macOS 26.0, *), newest { let g = NSGlassEffectView(); g.style = .regular; p = g } else { let v = NSVisualEffectView(); v.material = .hudWindow; v.blendingMode = .behindWindow; v.state = .active; p = v }
    tint(p, light); return p
  }
  // The older blur is cut out with a picture. There are only a few corners, and each is made once.
  private static var masks: [CGFloat: NSImage] = [:]
  fileprivate static func mask(_ r: CGFloat) -> NSImage {
    if let m = masks[r] { return m }
    let i = NSImage(size: NSSize(width: 2 * r + 1, height: 2 * r + 1), flipped: false) { NSColor.black.setFill(); NSBezierPath(roundedRect: $0, xRadius: r, yRadius: r).fill(); return true }
    i.capInsets = NSEdgeInsets(top: r, left: r, bottom: r, right: r); i.resizingMode = .stretch; masks[r] = i; return i
  }
}
