// A practice app that shows every kind of pop-up an app can show, on command. Commands arrive on a small
// file (one per line), and what was pressed is written in the window and to a log.
import AppKit
let folder = ProcessInfo.processInfo.environment["PRACTICE"] ?? Bundle.main.object(forInfoDictionaryKey: "Practice") as! String
final class Drawn: NSView {        // a tip that is only a picture, as some apps draw them: nothing in it can be read
  var say: (String) -> Void = { _ in }
  override var isFlipped: Bool { true }
  override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
  override func isAccessibilityElement() -> Bool { false }
  override func accessibilityChildren() -> [Any]? { [] }
  override func draw(_ r: NSRect) {
    NSColor(calibratedRed: 1, green: 0.97, blue: 0.85, alpha: 1).setFill(); bounds.fill()
    ("Discover the new Library" as NSString).draw(at: NSPoint(x: 16, y: 14), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 14), .foregroundColor: NSColor.black])
    NSColor.darkGray.setStroke(); let p = NSBezierPath(); p.lineWidth = 2; p.move(to: NSPoint(x: 268, y: 14)); p.line(to: NSPoint(x: 280, y: 26)); p.move(to: NSPoint(x: 280, y: 14)); p.line(to: NSPoint(x: 268, y: 26)); p.stroke()
    NSColor.systemBlue.setFill(); NSBezierPath(roundedRect: NSRect(x: 16, y: 50, width: 90, height: 26), xRadius: 6, yRadius: 6).fill()
    ("Show me" as NSString).draw(at: NSPoint(x: 34, y: 55), withAttributes: [.font: NSFont.systemFont(ofSize: 13), .foregroundColor: NSColor.white])
  }
  override func mouseDown(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil); if p.x > 258, p.y < 36 { say("tip X") } else if p.x > 16, p.x < 106, p.y > 50, p.y < 76 { say("tip Show me") } else { say("tip elsewhere \(Int(p.x)),\(Int(p.y))") } }
}
final class D: NSObject, NSApplicationDelegate, NSPopoverDelegate {
  let w = NSWindow(contentRect: NSRect(x: 80, y: 140, width: 620, height: 420), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
  let log = NSTextField(labelWithString: "nothing yet"), anchor = NSButton(title: "Library", target: nil, action: nil)
  var low: NSButton?, pop: NSPopover?, tip: NSWindow?, panel: NSPanel?, menu: NSMenu?, field = NSTextField(frame: NSRect(x: 20, y: 60, width: 200, height: 24))
  func say(_ t: String) { log.stringValue = "last: \(t)"; let f = folder + "/log.txt"; let line = "\(Int(Date().timeIntervalSince1970 * 1000)) \(t)\n"; if let h = FileHandle(forWritingAtPath: f) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); h.closeFile() } else { try? line.write(toFile: f, atomically: true, encoding: .utf8) } }
  func button(_ t: String, _ x: CGFloat, _ y: CGFloat, _ width: CGFloat = 100) -> NSButton { let b = NSButton(title: t, target: self, action: #selector(hit)); b.frame = NSRect(x: x, y: y, width: width, height: 32); return b }
  func applicationDidFinishLaunching(_ n: Notification) {
    w.title = "Practice Board"; let v = NSView(); w.contentView = v
    log.frame = NSRect(x: 20, y: 380, width: 500, height: 20); v.addSubview(log)
    anchor.frame = NSRect(x: 260, y: 300, width: 100, height: 32); anchor.target = self; anchor.action = #selector(hit); v.addSubview(anchor)
    field.setAccessibilityLabel("Name"); v.addSubview(field)
    v.addSubview(button("Draw", 20, 20)); v.addSubview(button("Show tip", 130, 20)); v.addSubview(button("Ask me", 240, 20))
    let m = NSPopUpButton(frame: NSRect(x: 360, y: 20, width: 140, height: 32)); m.addItems(withTitles: ["Small", "Medium", "Large"]); m.setAccessibilityLabel("Size"); m.target = self; m.action = #selector(size); v.addSubview(m)
    w.orderFrontRegardless()
    let menu = NSMenu(), item = NSMenuItem(), edit = NSMenu(title: "Insert"), top = NSMenuItem(title: "Insert", action: nil, keyEquivalent: ""); menu.addItem(item); item.submenu = NSMenu(title: "App"); menu.addItem(top); top.submenu = edit
    low = v.subviews.compactMap { $0 as? NSButton }.first { $0.title == "Draw" }
    let one = NSMenuItem(title: "Circle", action: #selector(chosen), keyEquivalent: ""); one.target = self; edit.addItem(one); NSApp.mainMenu = menu
    NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in self.say("key \(e.keyCode)"); return e }
    let tick = Timer(timeInterval: 0.05, repeats: true) { _ in let f = folder + "/do.txt"; if let t = try? String(contentsOfFile: f, encoding: .utf8) { try? FileManager.default.removeItem(atPath: f); t.split(separator: "\n").forEach { self.run(String($0)) } } }; RunLoop.main.add(tick, forMode: .common); say("started")
  }
  func clear() { pop?.close(); pop = nil; if let t = tip { w.removeChildWindow(t); t.orderOut(nil) }; tip = nil; panel?.orderOut(nil); panel = nil; if let s = w.attachedSheet { w.endSheet(s) }; if NSApp.modalWindow != nil { NSApp.abortModal() }; menu?.cancelTracking(); menu = nil }
  func bubble(_ behaviour: NSPopover.Behavior, _ from: NSView? = nil) {
    let p = NSPopover(), c = NSViewController(), v = NSView(frame: NSRect(x: 0, y: 0, width: 280, height: 110)); p.behavior = behaviour; p.delegate = self
    let t = NSTextField(labelWithString: "Everything you keep is here"); t.frame = NSRect(x: 16, y: 70, width: 220, height: 20); v.addSubview(t)
    let x = NSButton(image: NSImage(systemSymbolName: "xmark", accessibilityDescription: nil)!, target: self, action: #selector(hit)); x.title = ""; x.isBordered = false; x.identifier = NSUserInterfaceItemIdentifier("popover X"); x.frame = NSRect(x: 250, y: 78, width: 20, height: 20); v.addSubview(x)
    v.addSubview(button("Got it", 16, 16)); v.addSubview(button("Draw with Pen", 126, 16, 130)); c.view = v; p.contentViewController = c; p.contentSize = v.frame.size; p.show(relativeTo: (from ?? anchor).bounds, of: from ?? anchor, preferredEdge: .minY); pop = p
  }
  func run(_ c: String) {
    clear()
    switch c {
    case "front": w.orderFrontRegardless()        // in front, without taking the keyboard
    case "bubble": bubble(.applicationDefined)
    case "transient": bubble(.transient)
    case "outside": bubble(.applicationDefined, low)
    case "sheet": let a = NSAlert(); a.messageText = "Enable syncing?"; a.informativeText = "To sync your boards, sign in."; a.addButton(withTitle: "Go to Settings"); a.addButton(withTitle: "Not Now"); a.beginSheetModal(for: w) { r in self.say(r == .alertFirstButtonReturn ? "Go to Settings" : "Not Now") }
    case "alert": DispatchQueue.main.async { let a = NSAlert(); a.messageText = "Rate this app"; a.informativeText = "Do you like it?"; a.addButton(withTitle: "Rate"); a.addButton(withTitle: "Later"); let r = a.runModal(); self.say(r == .alertFirstButtonReturn ? "Rate" : "Later") }
    case "tip":
      let f = w.frame, t = NSWindow(contentRect: NSRect(x: f.minX + 160, y: f.minY + 150, width: 300, height: 90), styleMask: [.borderless], backing: .buffered, defer: false), v = Drawn(frame: NSRect(x: 0, y: 0, width: 300, height: 90)); v.say = { self.say($0); if $0 == "tip X" { self.clear() } }; t.contentView = v; t.hasShadow = true; w.addChildWindow(t, ordered: .above); t.orderFront(nil); tip = t
    case "late":        // a button that comes later and can be pressed only after another moment, like the one in an advert
      let p = NSPanel(contentRect: NSRect(x: w.frame.maxX - 240, y: w.frame.minY + 90, width: 220, height: 70), styleMask: [.titled, .nonactivatingPanel], backing: .buffered, defer: false); p.title = "Advert"; p.isFloatingPanel = true; p.hidesOnDeactivate = false; p.contentView = NSView(); p.orderFrontRegardless(); panel = p
      DispatchQueue.main.asyncAfter(deadline: .now() + 4) { let b = self.button("Skip Ad", 50, 20); b.isEnabled = false; p.contentView?.addSubview(b); self.say("skip shown"); DispatchQueue.main.asyncAfter(deadline: .now() + 1) { b.isEnabled = true; self.say("skip ready") } }
    case "menu": let m = NSMenu(); for t in ["Copy board", "Rename board", "Close menu"] { let i = NSMenuItem(title: t, action: #selector(chosen), keyEquivalent: ""); i.target = self; m.addItem(i) }; menu = m; DispatchQueue.main.async { m.popUp(positioning: nil, at: NSPoint(x: 300, y: 200), in: self.w.contentView) }
    default: break
    }
  }
  @objc func hit(_ b: NSButton) { let t = b.title.isEmpty ? b.identifier?.rawValue ?? "?" : b.title; say(t); if t == "Show tip" { run("bubble") } else if t == "Ask me" { run("sheet") } else if ["Got it", "popover X", "Draw with Pen", "Skip Ad"].contains(t) { clear() } }
  @objc func size(_ m: NSPopUpButton) { say("size \(m.titleOfSelectedItem ?? "")") }
  @objc func chosen(_ i: NSMenuItem) { say("menu \(i.title)") }
}
let a = NSApplication.shared, d = D(); a.setActivationPolicy(.regular); a.delegate = d; a.run()
