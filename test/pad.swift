// A practice window for the hands. It writes down every press, drag, turn of the wheel and movement that reaches it, and shows it,
// so that a test can compare what was asked with what arrived. With "deaf" it takes the mouse only where the real pointer is, as
// some drawing programs do: what is sent to it in the background goes nowhere, and nobody is told. With "mute" it tells nothing about what is in its window. Built by pad.mjs in a temporary folder.
import AppKit

let args = CommandLine.arguments, log = args.count > 1 ? args[1] : "/dev/null", deaf = args.contains("deaf"), mute = args.contains("mute")
FileManager.default.createFile(atPath: log, contents: nil)
let out = FileHandle(forWritingAtPath: log)!
func note(_ o: [String: Any]) { var o = o; o["at"] = Date().timeIntervalSince1970 * 1000; o["front"] = NSApp.isActive; out.write(try! JSONSerialization.data(withJSONObject: o)); out.write(Data([10])) }

final class Canvas: NSView {
  var strokes: [[NSPoint]] = [], dots: [(NSPoint, NSColor)] = [], off: CGFloat = 0, over = false
  override var isFlipped: Bool { true }
  override var acceptsFirstResponder: Bool { true }
  override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
  override func isAccessibilityElement() -> Bool { !mute }
  override func accessibilityRole() -> NSAccessibility.Role? { .group }
  // Counted from the top left corner of the window, title bar included, as in a picture of the window.
  func spot(_ e: NSEvent) -> [String: Any] {
    let p = e.locationInWindow, h = window!.frame.height, f = e.modifierFlags; var keys: [String] = []
    if f.contains(.shift) { keys.append("shift") }; if f.contains(.command) { keys.append("cmd") }; if f.contains(.option) { keys.append("alt") }; if f.contains(.control) { keys.append("ctrl") }
    return ["x": p.x, "y": h - p.y, "keys": keys]
  }
  func got(_ kind: String, _ e: NSEvent, _ more: [String: Any] = [:]) -> Bool {
    if deaf { let m = NSEvent.mouseLocation, p = window!.convertPoint(toScreen: e.locationInWindow); if hypot(m.x - p.x, m.y - p.y) > 6 { return false } }
    note(spot(e).merging(["kind": kind]) { a, _ in a }.merging(more) { a, _ in a }); needsDisplay = true; return true
  }
  func here(_ e: NSEvent) -> NSPoint { convert(e.locationInWindow, from: nil) }
  override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(self); if got("down", e, ["count": e.clickCount]) { strokes.append([here(e)]) } }
  override func mouseDragged(with e: NSEvent) { if got("move", e), !strokes.isEmpty { strokes[strokes.count - 1].append(here(e)) } }
  override func mouseUp(with e: NSEvent) { if got("up", e, ["count": e.clickCount]), let s = strokes.last, s.count == 1 { dots.append((s[0], .systemBlue)) } }
  override func rightMouseDown(with e: NSEvent) { if got("right", e) { dots.append((here(e), .systemRed)) } }
  override func otherMouseDown(with e: NSEvent) { if got("middle", e) { dots.append((here(e), .systemGreen)) } }
  override func otherMouseDragged(with e: NSEvent) { _ = got("middle move", e) }
  override func otherMouseUp(with e: NSEvent) { _ = got("middle up", e) }
  override func scrollWheel(with e: NSEvent) { if got("wheel", e, ["dx": e.scrollingDeltaX, "dy": e.scrollingDeltaY]) { off += e.scrollingDeltaY } }
  override func keyDown(with e: NSEvent) { _ = got("key", e, ["text": e.charactersIgnoringModifiers ?? "", "code": Int(e.keyCode)]) }
  override func updateTrackingAreas() { trackingAreas.forEach(removeTrackingArea); addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseMoved, .activeAlways], owner: self)) }
  override func mouseMoved(with e: NSEvent) { over = true; _ = got("hover", e) }
  override func draw(_ r: NSRect) {
    NSColor.white.setFill(); bounds.fill()
    NSColor(white: 0.85, alpha: 1).setFill(); for i in 0..<60 { NSRect(x: bounds.width - 120, y: CGFloat(i * 30) + off, width: 100, height: 12).fill() }
    if over { NSColor.systemYellow.setFill(); NSRect(x: 4, y: 4, width: 60, height: 14).fill() }
    for s in strokes where s.count > 1 { let p = NSBezierPath(); p.lineWidth = 2; p.move(to: s[0]); s.dropFirst().forEach { p.line(to: $0) }; NSColor.black.setStroke(); p.stroke() }
    for (p, c) in dots { c.setFill(); NSBezierPath(ovalIn: NSRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)).fill() }
  }
}

final class Main: NSObject, NSApplicationDelegate {
  var window: NSWindow!
  @objc func press(_ b: NSButton) { note(["kind": "button", "name": b.title, "on": b.state == .on]) }
  func applicationDidFinishLaunching(_ n: Notification) {
    window = NSWindow(contentRect: NSRect(x: 240, y: 160, width: 900, height: 600), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    window.title = "Practice pad"; window.isReleasedWhenClosed = false; let all = NSView(frame: window.contentLayoutRect); window.contentView = all
    let canvas = Canvas(frame: NSRect(x: 0, y: 0, width: 900, height: 540)); all.addSubview(canvas)
    if !mute { for (i, t) in ["Send", "Brush", "Loud", "Field"].enumerated() {
      let r = NSRect(x: 20 + i * 130, y: 552, width: 110, height: 32)
      if t == "Field" { let f = NSTextField(frame: r); f.setAccessibilityLabel(t); all.addSubview(f); continue }
      let b = t == "Loud" ? NSButton(checkboxWithTitle: t, target: self, action: #selector(press)) : NSButton(title: t, target: self, action: #selector(press)); b.frame = r; all.addSubview(b)
    } }
    window.orderFront(nil); note(["kind": "ready", "w": window.frame.width, "h": window.frame.height])
  }
}
let app = NSApplication.shared, main = Main(); app.setActivationPolicy(.regular); app.delegate = main; app.run()
