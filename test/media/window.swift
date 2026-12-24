// A small window to practise on: buttons, a field, a box to drag, and a moving picture.
import AppKit
final class Stage: NSView {
  var t = 0.0, box = NSPoint(x: 40, y: 30), hold: NSPoint?, log = NSTextField(labelWithString: "nothing yet")
  override var isFlipped: Bool { true }
  override func draw(_ r: NSRect) {
    NSColor(white: 0.95, alpha: 1).setFill(); bounds.fill()
    let names = ["RED", "GREEN", "BLUE"], colours = [NSColor.systemRed, .systemGreen, .systemBlue], i = Int(t / 2) % 3
    colours[i].setFill(); NSBezierPath(ovalIn: NSRect(x: 40 + (t * 60).truncatingRemainder(dividingBy: 400), y: 110, width: 70, height: 70)).fill()
    (names[i] as NSString).draw(at: NSPoint(x: 20, y: 200), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 40), .foregroundColor: NSColor.black])
    NSColor.systemOrange.setFill(); NSRect(origin: box, size: NSSize(width: 50, height: 50)).fill()
    NSColor.black.setStroke(); NSBezierPath.stroke(NSRect(x: 420, y: 20, width: 80, height: 70))
  }
  override func mouseDown(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil); if NSRect(origin: box, size: NSSize(width: 50, height: 50)).contains(p) { hold = NSPoint(x: p.x - box.x, y: p.y - box.y) } }
  override func mouseDragged(with e: NSEvent) { if let h = hold { let p = convert(e.locationInWindow, from: nil); box = NSPoint(x: p.x - h.x, y: p.y - h.y); needsDisplay = true } }
  override func mouseUp(with e: NSEvent) { if hold != nil { log.stringValue = NSRect(x: 420, y: 20, width: 80, height: 70).contains(NSPoint(x: box.x + 25, y: box.y + 25)) ? "box is in the frame" : "box dropped outside" }; hold = nil }
  override func rightMouseDown(with e: NSEvent) { log.stringValue = "right clicked" }
}
final class D: NSObject, NSApplicationDelegate {
  let w = NSWindow(contentRect: NSRect(x: 80, y: 120, width: 560, height: 380), styleMask: [.titled, .closable], backing: .buffered, defer: false), s = Stage()
  func applicationDidFinishLaunching(_ n: Notification) {
    w.title = "Practice Window"; let v = NSView(); w.contentView = v
    s.frame = NSRect(x: 0, y: 100, width: 560, height: 280); v.addSubview(s)
    s.log.frame = NSRect(x: 20, y: 65, width: 300, height: 20); v.addSubview(s.log)
    let f = NSTextField(frame: NSRect(x: 20, y: 25, width: 200, height: 24)); f.setAccessibilityLabel("Name"); v.addSubview(f)
    for (i, t) in ["Save", "Green"].enumerated() { let b = NSButton(title: t, target: self, action: #selector(hit)); b.frame = NSRect(x: 240 + i * 100, y: 20, width: 90, height: 32); v.addSubview(b) }
    w.orderFrontRegardless()
    Timer.scheduledTimer(withTimeInterval: 1/30, repeats: true) { _ in self.s.t += 1/30; self.s.needsDisplay = true }
  }
  @objc func hit(_ b: NSButton) { s.log.stringValue = "pressed \(b.title)" }
}
let a = NSApplication.shared, d = D(); a.setActivationPolicy(.regular); a.delegate = d; a.run()
