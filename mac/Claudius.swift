// Claudius for Mac: a small bar that floats at the top of the screen and stays
// on top of other windows. It shows Claudius's own page (localhost only),
// listens to the microphone (Ear.swift), and handles the keyboard shortcuts.
// It draws on the screen when Claudius wants to show something. It makes no
// sound and does not control other apps; the local Claudius service does that.
import AppKit
import AVFoundation
import Carbon.HIToolbox
import CoreAudio
import Speech
import WebKit

struct Run: Decodable { let pid: Int32; let port: Int; let key: String }
struct Setup: Decodable { let node: String; let launcher: String; let path: String }

let home: URL = ProcessInfo.processInfo.environment["CLAUDIUS_HOME"].map { URL(fileURLWithPath: $0) }
  ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Claudius")
func read<T: Decodable>(_ name: String, _ type: T.Type) -> T? {
  (try? Data(contentsOf: home.appendingPathComponent(name))).flatMap { try? JSONDecoder().decode(type, from: $0) }
}

// Can take typing without bringing Claudius in front of the app you are using.
final class BarPanel: NSPanel {
  #if TESTING
  // A test bar that must not disturb the person at the Mac takes neither the keyboard nor the mouse, and stands aside.
  static let apart = ProcessInfo.processInfo.environment["CLAUDIUS_NOFOCUS"] != nil
  override var canBecomeKey: Bool { !BarPanel.apart }
  #else
  override var canBecomeKey: Bool { true }
  #endif
  override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r }        // its clear edge may lie over the menu bar
  override func performKeyEquivalent(with event: NSEvent) -> Bool {
    super.performKeyEquivalent(with: event) || (NSApp.mainMenu?.performKeyEquivalent(with: event) ?? false)
  }
}
final class BarWeb: WKWebView { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }

// Is an app with voices in it playing sound right now: a browser, a player, a
// call? Needs no permission, and hears nothing. Other programs do not count,
// because some, such as equalisers, keep the sound output open all the time.
let voices = try! NSRegularExpression(pattern: "chrom|webkit|safari|firefox|edgemac|brave|opera|vivaldi|browser|quicktime|apple\\.music|apple\\.tv|podcasts|vlc|iina|mpv|plex|spotify|zoom|teams|webex|facetime|slack|discord|whatsapp|telegram", options: .caseInsensitive)
func soundIsPlaying() -> Bool {
  #if TESTING
  if let l = ProcessInfo.processInfo.environment["CLAUDIUS_LOUD"] { return l == "1" }        // a test does not depend on what the Mac is playing
  #endif
  return voiceApp(kAudioProcessPropertyIsRunningOutput)
}
// Is one of these apps playing sound, or using the microphone as in a call?
func voiceApp(_ doing: AudioObjectPropertySelector) -> Bool {
  guard #available(macOS 14.2, *) else { return false }
  func value<T: FixedWidthInteger>(_ id: AudioObjectID, _ what: AudioObjectPropertySelector, _ start: T) -> T {
    var at = AudioObjectPropertyAddress(mSelector: what, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), v = start, size = UInt32(MemoryLayout<T>.size)
    return AudioObjectGetPropertyData(id, &at, 0, nil, &size, &v) == noErr ? v : start
  }
  var at = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), size: UInt32 = 0
  let system = AudioObjectID(kAudioObjectSystemObject)
  guard AudioObjectGetPropertyDataSize(system, &at, 0, nil, &size) == noErr, size > 0 else { return false }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &at, 0, nil, &size, &ids) == noErr else { return false }
  func name(_ id: AudioObjectID) -> String {
    var at = AudioObjectPropertyAddress(mSelector: kAudioProcessPropertyBundleID, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain), size = UInt32(MemoryLayout<CFString?>.size), v: Unmanaged<CFString>?
    return withUnsafeMutablePointer(to: &v) { AudioObjectGetPropertyData(id, &at, 0, nil, &size, $0) } == noErr ? (v?.takeRetainedValue() as String? ?? "") : ""
  }
  return ids.contains { id in
    guard value(id, doing, UInt32(0)) != 0 else { return false }
    let n = name(id); return voices.firstMatch(in: n, range: NSRange(n.startIndex..., in: n)) != nil
  }
}

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  // One clear window that never changes its size. The page moves its shapes inside
  // it; glass lies behind them, and everything else lets clicks through.
  static let room = NSSize(width: 680, height: 900), edge: CGFloat = 30
  let panel = BarPanel(contentRect: NSRect(origin: .zero, size: App.room), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
  let box = NSView(), ear = Ear(), board = Board(), light = Light(), glass = Glass()
  var web: BarWeb!, run: Run?, starting = false, leaving = false
  static let first = [CGRect(x: 310, y: 30, width: 60, height: 60), CGRect(x: 295, y: 96, width: 90, height: 26)]        // the wreath, and the words under it
  var size = NSSize(width: 90, height: 92), solid = App.first, shift: Spring?, roomTold = 0, grab: (NSPoint, NSPoint)?, inside = false, told: Bool?
  // Where the bar hangs: how far along the screen, and how far down from the menu bar (0 = just under it).
  var along = 0.5, down = 0.0
  var screen = NSScreen.main ?? NSScreen.screens[0]

  func applicationDidFinishLaunching(_ n: Notification) {
    let setup = WKWebViewConfiguration(); setup.userContentController.add(self, name: "claudius")
    #if TESTING
    setup.mediaTypesRequiringUserActionForPlayback = []
    #endif
    web = BarWeb(frame: NSRect(origin: .zero, size: App.room), configuration: setup)
    web.navigationDelegate = self; web.setValue(false, forKey: "drawsBackground"); web.autoresizingMask = [.width, .height]; web.allowsMagnification = false
    box.wantsLayer = true; box.frame = NSRect(origin: .zero, size: App.room); glass.host.frame = box.bounds; box.addSubview(glass.host); box.addSubview(web)
    box.addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
    NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseUp]) { [weak self] _ in self?.look() }
    let watch = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in if self?.panel.isVisible == true { self?.look() } }; watch.tolerance = 0.05        // also when a movement was not reported
    NSEvent.addLocalMonitorForEvents(matching: .leftMouseUp) { [weak self] e in DispatchQueue.main.async { self?.look() }; return e }
    panel.contentView = box; panel.delegate = self; panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = false; panel.ignoresMouseEvents = true
    panel.level = .statusBar; panel.hidesOnDeactivate = false; panel.isReleasedWhenClosed = false; panel.animationBehavior = .none
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]; panel.title = "Claudius"
    let saved = UserDefaults.standard
    #if !TESTING
    if saved.object(forKey: "along") == nil, saved.object(forKey: "hotCode") == nil, let old = UserDefaults(suiteName: "local.quickhand.app") { for k in ["along", "down", "hotCode", "hotKeys", "hotName"] { if let v = old.object(forKey: k) { saved.set(v, forKey: k) } } }      // from its earlier name
    #endif
    saved.register(defaults: ["along": 0.5, "down": 0.0, "hotCode": kVK_Space, "hotKeys": controlKey | optionKey, "hotName": "⌃⌥Space"]); along = saved.double(forKey: "along"); down = saved.double(forKey: "down")
    #if TESTING
    along = ProcessInfo.processInfo.environment["CLAUDIUS_ALONG"].flatMap(Double.init) ?? (BarPanel.apart ? 0.1 : 0.5); down = 0        // a test does not depend on where an earlier one left it
    #endif
    ear.report = { [weak self] m in guard let self else { return }; var m = m; if m["held"] != nil, m["done"] != nil, let aimed { m["at"] = aimed }; self.js("heard", m) }; board.wipe = { [weak self] in self?.js("wipe") }; board.light = light
    light.nest = { [weak self] in self?.nest }; light.changed = { [weak self] out in self?.js("light", out) }
    menus(); shortcuts(); place()
    #if TESTING
    flags = { [] }; lastKey = { 0 }        // tests press no real keys
    show(typing: ProcessInfo.processInfo.environment["CLAUDIUS_NOFOCUS"] == nil)
    #else
    show()
    #endif
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in self?.place(); self?.board.draw(animated: false) }
    connect()
    #if TESTING
    listenForTests()
    #endif
  }

  // Finds the local Claudius service, or starts it.
  func connect() {
    guard !starting else { return }
    starting = true; glass.show([]); size = NSSize(width: 90, height: 92); solid = App.first; place()
    let shade = "background:#0d1512e8;box-shadow:inset 0 0 0 .5px #ffffff2e,0 10px 22px -8px #0007"
    web.loadHTMLString("<body style='margin:30px 0 0;background:transparent;overflow:hidden;text-align:center;font:560 12.5px/26px -apple-system,system-ui;color:#a7b5ae;cursor:default;-webkit-user-select:none'><div style='margin:auto;width:60px;height:60px;border-radius:30px;\(shade)'></div><p style='margin:6px auto 0;width:90px;border-radius:13px;\(shade)'>Starting", baseURL: nil)
    DispatchQueue.global(qos: .userInitiated).async {
      var problem = "The setup file is missing. Run the installer again."
      var found = read("running.json", Run.self).flatMap { self.answers($0) ? $0 : nil }
      if found == nil, let s = read("app.json", Setup.self) {
        let p = Process(), out = Pipe(); p.executableURL = URL(fileURLWithPath: s.node); p.arguments = [s.launcher, "start", "--no-open"]
        var env = ProcessInfo.processInfo.environment; env["PATH"] = s.path; p.environment = env; p.standardOutput = out; p.standardError = out
        do { try p.run(); let text = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""; p.waitUntilExit()
          problem = text.trimmingCharacters(in: .whitespacesAndNewlines); found = read("running.json", Run.self).flatMap { self.answers($0) ? $0 : nil }
        } catch { problem = "Node could not be started. Run the installer again." }
      }
      DispatchQueue.main.async {
        self.starting = false
        if let found { self.run = found; self.told = nil; self.web.load(URLRequest(url: URL(string: "http://localhost:\(found.port)/bar#\(found.key)")!)) } else { self.failed(problem) }
      }
    }
  }
  func call(_ r: Run, _ path: String, _ method: String, wait: Double) -> Bool {
    var q = URLRequest(url: URL(string: "http://127.0.0.1:\(r.port)\(path)")!, timeoutInterval: wait); q.httpMethod = method; q.setValue(r.key, forHTTPHeaderField: "x-claudius-key")
    let done = DispatchSemaphore(value: 0); var ok = false
    URLSession.shared.dataTask(with: q) { _, a, _ in ok = (200..<300).contains((a as? HTTPURLResponse)?.statusCode ?? 0); done.signal() }.resume()
    _ = done.wait(timeout: .now() + wait + 0.5); return ok
  }
  func answers(_ r: Run) -> Bool { call(r, "/status", "GET", wait: 3) }
  func failed(_ why: String) {
    let a = NSAlert(); a.messageText = "Claudius could not start"; a.informativeText = why; a.addButton(withTitle: "Try again"); a.addButton(withTitle: "Quit")
    NSApp.activate(ignoringOtherApps: true); if a.runModal() == .alertFirstButtonReturn { connect() } else { leaving = true; NSApp.terminate(nil) }
  }

  // Messages from the page. Only Claudius's own page can load, so only it can send them.
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == "localhost", let b = m.body as? [String: Any], let what = b["do"] as? String else { return }
    switch what {
    case "copy": if let t = b["text"] as? String { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(t, forType: .string) }
    case "shape":
      guard let all = b["solid"] as? [[Double]], let w = b["w"] as? Double, let h = b["h"] as? Double, w > 40, h > 30 else { return }
      glass.show(b["glass"] as? [[Double]] ?? []); solid = all.filter { $0.count == 4 }.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
      let next = NSSize(width: min(w, 640), height: min(h, App.room.height - App.edge)); if next != size { size = next; place(gently: true) }; look()
    case "grab": shift = nil; place(); grab = (mouse(), spot.origin)
    case "move": drag()
    case "drop": grab = nil; look(); UserDefaults.standard.set(along, forKey: "along"); UserDefaults.standard.set(down, forKey: "down")
    case "keepQuiet": ear.keepQuiet()
    case "listen": b["cut"] as? Bool == true ? ear.drop() : b["on"] as? Bool == true ? ear.start() : ear.finish(send: b["send"] as? Bool == true)
    case "patience": if let s = b["seconds"] as? Double { ear.patience = s }
    case "raised": if panel.isKeyWindow || ProcessInfo.processInfo.systemUptime - keyLost < 1.5 { for d in [0.1, 0.4] { DispatchQueue.main.asyncAfter(deadline: .now() + d) { self.panel.makeKey() } } }      // you were typing in the bar: go on typing there
    case "hello": told = nil; roomTold = 0; place(); tellKeys(); if panel.isKeyWindow { focus() }; attend()       // the page is ready. It never "finishes loading": it keeps a line to the service open
    case "marks": board.show(b["marks"] as? [[String: Any]] ?? [])
    case "point": if b["gone"] as? Bool == true { light.leave() } else if let x = b["x"] as? Double, let y = b["y"] as? Double { light.go(x, y, b["ms"] as? Double ?? 0, b["press"] as? String, hidden: b["hidden"] as? Bool ?? false) }
    case "colours": if let k = b["back"] as? String, let t = b["text"] as? String { if k != board.back || t != board.ink { board.back = k; board.ink = t; board.draw(animated: false) } }
    case "busy": watchEscape(b["on"] as? Bool == true)
    case "shortcut": learnShortcut()
    case "show": if !panel.isVisible { show(typing: false) }
    case "restart": connect()
    case "quit": NSApp.terminate(nil)
    case "bye": leaving = true; DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { NSApp.terminate(nil) }
    default: break
    }
  }
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let u = a.request.url; decisionHandler(u?.scheme == "about" || (u?.host == "localhost" && u?.port == run?.port && u?.path == "/bar") ? .allow : .cancel)
  }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { connect() }
  func js(_ name: String, _ value: Any? = nil) { js(name, all: value.map { [$0] } ?? []) }
  func js(_ name: String, all: [Any]) {
    guard web.url?.host == "localhost" else { return }
    let arg = (try? JSONSerialization.data(withJSONObject: all)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
    web.evaluateJavaScript("window.native?.\(name)(...\(arg)); 0")
  }

  // Where it sits. `spot` is what can be seen of it; the window around it is larger.
  var spot: NSRect {
    let v = screen.visibleFrame, top = v.maxY - (down == 0 ? 6 : down), x = min(max(v.minX + v.width * along - size.width / 2, v.minX), v.maxX - size.width)
    return NSRect(x: x.rounded(), y: max(top - size.height, v.minY).rounded(), width: size.width, height: size.height)
  }
  func place(gently: Bool = false) {
    if !NSScreen.screens.contains(screen) { screen = NSScreen.main ?? NSScreen.screens[0] }
    let f = spot, to = NSPoint(x: (f.midX - App.room.width / 2).rounded(), y: f.maxY + App.edge - App.room.height), from = panel.frame.origin
    let h = Int(min(screen.visibleFrame.height - 12, App.room.height - App.edge - 24)); if h != roomTold { roomTold = h; js("room", h) }
    guard gently, grab == nil, panel.isVisible, !calm(), to != from else { shift = nil; panel.setFrameOrigin(to); return look() }
    var s = Spring(0, 0.36, 0.1); s.v = shift?.v ?? 0; s.to = 1; shift = s        // only near an edge of the screen: it slides to where it fits
    Ticker.shared.run("bar") { [weak self] dt in
      guard let self, self.shift != nil else { return false }
      self.shift!.step(dt); let k = self.shift!.at; self.panel.setFrameOrigin(NSPoint(x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k)); if self.shift!.still { self.shift = nil; self.look(); return false }; return true
    }
  }
  // The middle of the wreath, where the light lives. Counted from the top left of the main display.
  var nest: CGPoint? { panel.isVisible ? solid.first.map { CGPoint(x: panel.frame.minX + $0.midX, y: mainTop() - panel.frame.maxY + $0.midY) } : nil }
  func takes(_ p: CGPoint) -> Bool { solid.contains { $0.contains(p) } }
  // Only the shapes take the mouse. The rest of the window is not there for it.
  func look() {
    guard NSEvent.pressedMouseButtons == 0 || !panel.isVisible else { return }
    let m = mouse(), on = panel.isVisible && takes(CGPoint(x: m.x - panel.frame.minX, y: panel.frame.maxY - m.y))
    #if TESTING
    if BarPanel.apart, !pretend { return }
    #endif
    if panel.ignoresMouseEvents == on { panel.ignoresMouseEvents = !on }; if on != inside { inside = on; attend() }
  }
  func drag() {
    guard let (from, origin) = grab else { return }
    let now = mouse(); if let s = NSScreen.screens.first(where: { $0.frame.contains(now) }) { screen = s }
    let v = screen.visibleFrame, top = origin.y + size.height + now.y - from.y, middle = origin.x + size.width / 2 + now.x - from.x
    down = v.maxY - top < 24 ? 0 : min(v.maxY - top, v.height - 60); along = min(max((middle - v.minX) / v.width, 0), 1)
    if abs(along - 0.5) < 0.02 { along = 0.5 }
    place()
  }
  func show(typing: Bool = true) {
    if let s = NSScreen.screens.first(where: { $0.frame.contains(NSEvent.mouseLocation) }), !panel.isVisible { screen = s; place() }
    panel.orderFrontRegardless(); look(); if typing { panel.makeKey(); focus() }
    js("shown"); attend()
  }
  func focus() { panel.makeFirstResponder(web); js("focus") }
  #if TESTING
  var taps = 0        // counted only, in tests that must not take the keyboard
  #endif
  @objc func toggle() {
    #if TESTING
    if ProcessInfo.processInfo.environment["CLAUDIUS_NOFOCUS"] != nil { taps += 1; return }
    #endif
    if panel.isVisible && panel.isKeyWindow { panel.orderOut(nil); js("hidden"); look(); attend() } else { show() }
  }
  @objc func stopTask() { if pressed == .talking { pressed = .over; ear.letGo(send: false) }; js("stop") }

  // Tells the service when the bar itself is being used, so that this is not
  // mistaken for the person taking over the app Claudius is working in.
  func attend() { let on = pressed != .no || panel.isVisible && (panel.isKeyWindow || inside); if on != told { told = on; js("attending", on) } }
  func windowDidBecomeKey(_ n: Notification) { attend() }
  var keyLost = 0.0
  func windowDidResignKey(_ n: Notification) { keyLost = ProcessInfo.processInfo.systemUptime; attend() }
  @objc func mouseMoved(with e: NSEvent) { look() }
  @objc func mouseEntered(with e: NSEvent) { look() }
  @objc func mouseExited(with e: NSEvent) { look() }

  // Shortcuts that work in any app. These need no macOS permission.
  var hot: EventHotKeyRef?, keys = "", hotWorks = false, watching: [Any] = []
  // The shortcut for the bar shows or hides it, once for every press.
  var hotAt = 0.0
  func hotKey(_ down: Bool) { let now = ProcessInfo.processInfo.systemUptime, again = now - hotAt < 0.3; hotAt = down ? now : 0; if down, !again { toggle() } }

  // ⌃⌘ held down, without any other key: it listens until they are let go. macOS has no shortcuts without a letter, so this
  // looks at which modifier keys are down whenever that changes. ⌃⌘ also begins shortcuts of other apps, such as ⌃⌘F. Most
  // are over before the bar reacts, and without words nothing is sent. For slower ones, macOS tells that a key was pressed,
  // never which, and up to half a second late: then what was heard is dropped. A key within the first half second does not
  // count, because it may have been typed just before ⌃⌘, and then the words that follow would be lost.
  enum Pressed { case no, down, talking, over }
  #if TESTING
  let testing = true
  #else
  let testing = false
  #endif
  static let talk: CGEventFlags = [.maskControl, .maskCommand]
  var pressed = Pressed.no, pressedAt = 0.0, fresh = true, keyWatch: Timer?
  var flags: () -> CGEventFlags = { CGEventSource.flagsState(.hidSystemState) }
  var lastKey: () -> Double = { ProcessInfo.processInfo.systemUptime - CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: .keyDown) }
  #if TESTING
  var pretend = false        // a mouse that is only made believe, so that a test leaves the real one alone
  #endif
  // Where the mouse rested longest while the keys were held: that is what “this” means. Not over the bar itself.
  var mouse: () -> NSPoint = { NSEvent.mouseLocation }, rests: [(at: NSPoint, n: Int)] = [], aimed: [Double]?
  func rest() {
    let m = mouse(); if let l = rests.last, hypot(l.at.x - m.x, l.at.y - m.y) < 8 { rests[rests.count - 1] = (m, l.n + 1) } else { if rests.count > 300 { rests.removeFirst(150) }; rests.append((m, 1)) }
  }
  func aim() {
    aimed = nil; guard var best = rests.first else { return }; for r in rests where r.n >= best.n { best = r }
    let on = panel.isVisible && takes(CGPoint(x: best.at.x - panel.frame.minX, y: panel.frame.maxY - best.at.y)); if !on { aimed = [Double(best.at.x), Double(mainTop() - best.at.y)] }
  }
  func talkKeys() {
    let f = flags().intersection([.maskControl, .maskCommand, .maskAlternate, .maskShift]), now = ProcessInfo.processInfo.systemUptime
    if f.isEmpty { fresh = true } else if !f.subtracting(App.talk).isEmpty { fresh = false }        // ⇧⌃⌘ without the ⇧ is still not ⌃⌘
    if pressed == .no {
      guard f == App.talk, fresh, NSEvent.pressedMouseButtons == 0 || testing else { return }
      pressed = .down; pressedAt = now; rests = []; aimed = nil; rest(); ear.press(); attend(); keyWatch?.invalidate()
      keyWatch = Timer.scheduledTimer(withTimeInterval: 0.03, repeats: true) { [weak self] _ in self?.talkKeys() }; return
    }
    if !f.isSuperset(of: App.talk) {
      let was = pressed; if was == .talking { aim() }; pressed = .no; keyWatch?.invalidate(); keyWatch = nil
      if was != .over { ear.letGo(send: was == .talking) }; return attend()
    }
    if pressed != .over, !fresh || lastKey() > pressedAt + 0.5 || !testing && NSEvent.pressedMouseButtons != 0 { pressed = .over; fresh = false; return ear.letGo(send: false) }
    if pressed == .down, now - pressedAt >= 0.4 { pressed = .talking; ear.hold(); if !panel.isVisible { show(typing: false) } }
    if now - pressedAt > 120 { ear.full() } else { rest() }
  }

  func shortcuts() {
    var kinds = [kEventHotKeyPressed, kEventHotKeyReleased].map { EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32($0)) }
    InstallEventHandler(GetApplicationEventTarget(), { _, event, me in
      var id = EventHotKeyID(); GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
      let app = Unmanaged<App>.fromOpaque(me!).takeUnretainedValue(); let down = GetEventKind(event) == UInt32(kEventHotKeyPressed)
      if id.id == 1 { app.hotKey(down) } else if down { app.stopTask() }
      return noErr
    }, 2, &kinds, Unmanaged.passUnretained(self).toOpaque(), nil)
    for m in [NSEvent.addGlobalMonitorForEvents(matching: .flagsChanged) { [weak self] _ in self?.talkKeys() }, NSEvent.addLocalMonitorForEvents(matching: .flagsChanged) { [weak self] e in self?.talkKeys(); return e }] { if let m { watching.append(m) } }
    let d = UserDefaults.standard; hot = register(d.integer(forKey: "hotCode"), d.integer(forKey: "hotKeys"), 1); hotWorks = hot != nil
    keys = register(kVK_Escape, controlKey | optionKey, 2) != nil ? "Esc twice or ⌃⌥Esc stops it" : "Esc twice stops it"
  }
  func register(_ code: Int, _ held: Int, _ id: UInt32) -> EventHotKeyRef? {
    var ref: EventHotKeyRef?; return RegisterEventHotKey(UInt32(code), UInt32(held), EventHotKeyID(signature: 0x434c4455, id: id), GetApplicationEventTarget(), 0, &ref) == noErr ? ref : nil
  }
  func tellKeys() { js("keys", all: [keys + " · ⌘D talk or type", (UserDefaults.standard.string(forKey: "hotName") ?? "") + (hotWorks ? "" : " (taken)")]) }

  // The next key press with ⌃, ⌥ or ⌘ becomes the shortcut that shows the bar.
  var learning: Any?
  func learnShortcut() {
    guard learning == nil else { return }
    learning = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in self?.learned(e); return nil }
  }
  func learned(_ e: NSEvent) {
    let m = e.modifierFlags, code = Int(e.keyCode); defer { if let l = learning { NSEvent.removeMonitor(l) }; learning = nil; tellKeys() }
    if code == kVK_Escape { return }
    let parts: [(NSEvent.ModifierFlags, Int, String)] = [(.control, controlKey, "⌃"), (.option, optionKey, "⌥"), (.shift, shiftKey, "⇧"), (.command, cmdKey, "⌘")], held = parts.filter { m.contains($0.0) }
    guard held.contains(where: { $0.1 != shiftKey }) else { return js("note", "Use ⌃, ⌥ or ⌘ together with another key.") }
    let sum = held.reduce(0) { $0 | $1.1 }, new = register(code, sum, 1)
    guard let new else { return js("note", "Another app already uses that shortcut. Try a different one.") }
    if let hot { UnregisterEventHotKey(hot) }
    hot = new; hotWorks = true; let special = [kVK_Space: "Space", kVK_Return: "Return", kVK_Tab: "Tab"], name = held.map(\.2).joined() + (special[code] ?? (e.charactersIgnoringModifiers ?? "?").uppercased()), d = UserDefaults.standard
    d.set(code, forKey: "hotCode"); d.set(sum, forKey: "hotKeys"); d.set(name, forKey: "hotName")
  }

  // Esc twice within a second stops the task from any app. Only while it is
  // working, and only the Esc key is looked at.
  var escape: Timer?, escapeDown = false, escapeLast = 0.0
  func watchEscape(_ on: Bool) {
    escape?.invalidate(); escape = nil; escapeLast = 0; guard on else { return }
    escapeDown = CGEventSource.keyState(.combinedSessionState, key: CGKeyCode(kVK_Escape))
    escape = Timer.scheduledTimer(withTimeInterval: 0.03, repeats: true) { [weak self] _ in self?.escapeIs(CGEventSource.keyState(.combinedSessionState, key: CGKeyCode(kVK_Escape))) }
  }
  func escapeIs(_ down: Bool) {
    defer { escapeDown = down }; guard down, !escapeDown else { return }
    let now = ProcessInfo.processInfo.systemUptime; if now - escapeLast < 1 { escapeLast = 0; stopTask() } else { escapeLast = now }
  }
  @objc func talkOrType() { if !panel.isVisible || !panel.isKeyWindow { show() }; js("swap") }

  func menus() {
    let bar = NSMenu(), a = NSMenu(), e = NSMenu(title: "Edit")
    func item(_ m: NSMenu, _ t: String, _ s: Selector, _ k: String, _ target: AnyObject? = nil) { let i = m.addItem(withTitle: t, action: s, keyEquivalent: k); i.target = target }
    item(a, "Show or hide the bar", #selector(toggle), "", self); item(a, "Stop the current task", #selector(stopTask), "", self); item(a, "Switch between talking and typing", #selector(talkOrType), "d", self); a.addItem(.separator()); item(a, "Quit Claudius", #selector(NSApplication.terminate(_:)), "q")
    item(e, "Undo", Selector(("undo:")), "z"); item(e, "Redo", Selector(("redo:")), "Z"); e.addItem(.separator())
    item(e, "Cut", #selector(NSText.cut(_:)), "x"); item(e, "Copy", #selector(NSText.copy(_:)), "c"); item(e, "Paste", #selector(NSText.paste(_:)), "v"); item(e, "Select all", #selector(NSText.selectAll(_:)), "a")
    for m in [a, e] { let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
    NSApp.mainMenu = bar
  }
  func applicationDockMenu(_ s: NSApplication) -> NSMenu? { let m = NSMenu(); let i = m.addItem(withTitle: "Stop the current task", action: #selector(stopTask), keyEquivalent: ""); i.target = self; return m }
  func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { show(); return false }
  func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }
  // Quitting the app also closes the service, so nothing keeps running unseen.
  func applicationShouldTerminate(_ s: NSApplication) -> NSApplication.TerminateReply {
    guard !leaving, let run else { return .terminateNow }
    leaving = true; panel.orderOut(nil)
    DispatchQueue.global().async { _ = self.call(run, "/quit", "POST", wait: 3); DispatchQueue.main.async { NSApp.reply(toApplicationShouldTerminate: true) } }
    return .terminateLater
  }

  #if TESTING
  // A picture of this app's own windows on a background of its own. Nothing else on the screen is in it.
  static var grounds: [String: NSPanel] = [:]
  func picture(_ l: String) {
    let stay = l.hasPrefix("+"), p = l.drop { $0 == "+" }.split(separator: " ", maxSplits: 5).map(String.init), n = p[1...4].compactMap { Double($0) }, r = CGRect(x: n[0], y: n[1], width: n[2], height: n[3])
    let g = App.grounds[p[0]] ?? { let w = sheet(.zero); w.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1); App.grounds[p[0]] = w; return w }(); let f = NSRect(x: r.minX, y: mainTop() - r.maxY, width: r.width, height: r.height)
    if !g.isVisible || g.frame != f { g.setFrame(f, display: true); g.contentView?.layer?.contents = NSImage(size: f.size, flipped: true) { b in
      switch p[0] {
      case "white": NSColor.white.setFill(); b.fill(); for i in 0..<Int(b.height / 34) { ("The quick brown fox jumps over the lazy dog, row \(i). Prices from 25 to 90, places left: 6" as NSString).draw(at: NSPoint(x: 20, y: CGFloat(i) * 34 + 8), withAttributes: [.font: NSFont.systemFont(ofSize: 16), .foregroundColor: NSColor(white: 0.15, alpha: 1)]) }
      case "dark": NSColor(white: 0.1, alpha: 1).setFill(); b.fill(); for i in 0..<Int(b.height / 34) { ("let answer = rows.map { $0.price * \(i) }   // dark editor" as NSString).draw(at: NSPoint(x: 20, y: CGFloat(i) * 34 + 8), withAttributes: [.font: NSFont.monospacedSystemFont(ofSize: 14, weight: .regular), .foregroundColor: NSColor(white: 0.75, alpha: 1)]) }
      default: NSGradient(colors: [NSColor(srgbRed: 0.97, green: 0.78, blue: 0.55, alpha: 1), NSColor(srgbRed: 0.35, green: 0.6, blue: 0.65, alpha: 1), NSColor(srgbRed: 0.1, green: 0.25, blue: 0.22, alpha: 1)])!.draw(in: b, angle: 60)
      }
      return true
    }
    g.orderFrontRegardless(); CATransaction.flush(); RunLoop.current.run(until: Date() + 0.35) }        // with a “+” it stays, so that the next picture is taken at once
    typealias Shoot = @convention(c) (CGRect, CFArray, UInt32) -> Unmanaged<CGImage>?
    guard let f0 = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImageFromArray") else { return }
    let all = [light.panel, board.cross] + Seal.all.map(\.panel) + board.sheets + [panel, g], ids = all.filter { $0.isVisible }.sorted { $0.level.rawValue > $1.level.rawValue }.map { UnsafeRawPointer(bitPattern: UInt($0.windowNumber)) }; var list = ids
    if let i = unsafeBitCast(f0, to: Shoot.self)(r, CFArrayCreate(nil, &list, list.count, nil), 0)?.takeRetainedValue() { try? NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: p[5])) }
    if !stay { g.orderOut(nil) }
  }
  // Only in test builds, which are never installed.
  func listenForTests() {
    setvbuf(stdout, nil, _IONBF, 0)
    Thread.detachNewThread {
      while let l = readLine() {
        let s = DispatchSemaphore(value: 0)
        DispatchQueue.main.async {
          let done: (Any?) -> Void = { print("=> \($0 ?? "null")".replacingOccurrences(of: "\n", with: " ")); s.signal() }
          if l == "frame" { let v = self.screen.visibleFrame; done("frame \(self.panel.convertToScreen(NSRect(x: (App.room.width - self.size.width) / 2, y: App.room.height - App.edge - self.size.height, width: self.size.width, height: self.size.height))) visible \(self.panel.isVisible) key \(self.panel.isKeyWindow) level \(self.panel.level.rawValue) screen \(v) window \(self.panel.windowNumber) front \(NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "") keys \(self.keys) hot \(UserDefaults.standard.string(forKey: "hotName") ?? "")") }
          else if l == "toggle" { self.toggle(); done("ok") } else if l == "stop" { self.stopTask(); done("ok") } else if l == "reopen" { self.show(); done("ok") }
          else if l == "sound" { done(soundIsPlaying()) }
          else if l == "pointer" { let p = self.light; done("visible \(p.panel.isVisible && p.panel.alphaValue > 0.5) at \(Int(p.at.x)) \(Int(p.at.y)) presses \(p.presses) clicks \(!p.panel.ignoresMouseEvents)") }
          else if l.hasPrefix("over ") { let p = l.dropFirst(5).split(separator: " ").compactMap { Double($0) }; done(self.takes(CGPoint(x: p[0], y: p[1]))) }        // would a click there be for the bar?
          else if l.hasPrefix("hover ") || l.hasPrefix("pull ") {        // the make-believe mouse, in page coordinates: goes somewhere, or drags the bar from there. Says who would get a click
            let p = l.split(separator: " ").compactMap { Double($0) }, from = self.mouse(), pull = l.hasPrefix("pull "), at = pull ? NSPoint(x: from.x + p[0], y: from.y - p[1]) : NSPoint(x: self.panel.frame.minX + p[0], y: self.panel.frame.maxY - p[1]); self.pretend = true
            if pull { let a = self.spot; self.shift = nil; self.grab = (from, a.origin); self.mouse = { at }; self.drag(); self.grab = nil; let b = self.spot; done("moved \(Int((b.midX - a.midX).rounded())) \(Int((a.maxY - b.maxY).rounded()))") } else { self.mouse = { at }; self.look(); done("takes \(!self.panel.ignoresMouseEvents) inside \(self.inside)") }
          }
          else if l == "mouse" { done("takes \(!self.panel.ignoresMouseEvents) solid \(self.solid.count) nest \(self.nest.map { "\(Int($0.x)) \(Int($0.y))" } ?? "none")") }
          else if l.hasPrefix("look ") { self.picture(String(l.dropFirst(5))); done("ok") }        // "look <kind of background> <x> <y> <w> <h> <file>"
          else if l == "board" { let b = self.board; done("sheets \(b.sheets.filter { $0.isVisible }.count) clicks \(b.sheets.contains { !$0.ignoresMouseEvents }) shapes \(b.pieces) cross \(b.cross.isVisible) \(b.cross.frame)") }
          else if l == "cross" { (self.board.cross.contentView as? NSButton)?.performClick(nil); done("ok") }
          else if l.hasPrefix("escape ") { self.escapeIs(true); self.escapeIs(false); let gap = Double(l.dropFirst(7)) ?? 0; DispatchQueue.main.asyncAfter(deadline: .now() + gap) { self.escapeIs(true); self.escapeIs(false); done("ok") } }
          else if l == "taps" { done(self.taps) } else if l == "hide" { self.panel.orderOut(nil); self.js("hidden"); done("ok") }
          else if l.hasPrefix("key ") {        // "key down": ⌃⌘ are pressed. "key is up": they were let go, but no word of it came. "key other down": a letter as well, which macOS tells late. "key shift down": ⇧ as well.
            let p = l.split(separator: " ").map(String.init), d = p.last == "down"
            if p[1] == "other" { let at = ProcessInfo.processInfo.systemUptime; self.lastKey = { d && ProcessInfo.processInfo.systemUptime - at > 0.55 ? at : 0 } } else { let f: CGEventFlags = p[1] == "shift" ? (d ? [.maskControl, .maskCommand, .maskShift] : App.talk) : p[1] == "control" ? (d ? .maskControl : []) : d ? App.talk : []; self.flags = { f }; if p[1] != "is" { self.talkKeys() } }; done("ok \(self.pressed)")
          }
          else if l == "tap down" || l == "tap up" {        // the shortcut for the bar, as macOS reports it
            var e: EventRef?, id = EventHotKeyID(signature: 0x434c4455, id: 1); CreateEvent(nil, OSType(kEventClassKeyboard), UInt32(l == "tap down" ? kEventHotKeyPressed : kEventHotKeyReleased), 0, EventAttributes(kEventAttributeNone), &e)
            SetEventParameter(e, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), MemoryLayout<EventHotKeyID>.size, &id); let r = SendEventToEventTarget(e, GetApplicationEventTarget()); done(r == noErr ? "ok" : "error \(r)")
          }
          else if l.hasPrefix("points ") { let p = l.dropFirst(7).split(separator: " ").compactMap { Double($0) }; self.mouse = { NSPoint(x: p[0], y: Double(mainTop()) - p[1]) }; done("ok") }        // a mouse of its own, for the tests
          else if l.hasPrefix("says ") { setenv("CLAUDIUS_KEY_SOUND", String(l.dropFirst(5)), 1); done("ok") }
          else if l.hasPrefix("hear ") { self.ear.report(["text": String(l.dropFirst(5)), "done": true, "more": true]); done("ok") }
          else if l.hasPrefix("click ") {     // real mouse events, in page coordinates
            let p = l.dropFirst(6).split(separator: " ").compactMap { Double($0) }, at = NSPoint(x: p[0], y: self.panel.frame.height - p[1])
            for t in [NSEvent.EventType.leftMouseDown, .leftMouseUp] { self.panel.sendEvent(NSEvent.mouseEvent(with: t, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: self.panel.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!) }
            done("ok")
          } else if l.hasPrefix("press ") {   // real key events: "press <code> <characters> [cmd]"
            let p = l.split(separator: " ").map(String.init), cmd = p.count > 3, held: NSEvent.ModifierFlags = !cmd ? [] : p[3] == "cmd" ? .command : [.control, .option]; let ch = p[2] == "return" ? "\r" : p[2] == "esc" ? "\u{1b}" : p[2] == "space" ? " " : p[2]
            for t in [NSEvent.EventType.keyDown, .keyUp] { NSApp.postEvent(NSEvent.keyEvent(with: t, location: .zero, modifierFlags: held, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: self.panel.windowNumber, context: nil, characters: ch, charactersIgnoringModifiers: ch, isARepeat: false, keyCode: UInt16(p[1])!)!, atStart: false) }
            done("ok")
          }
          else if l.hasPrefix("at ") { let p = l.dropFirst(3).split(separator: " ").compactMap { Double($0) }; self.along = p[0]; self.down = p[1]; self.place(); done("ok") }
          else if l.hasPrefix("shot ") { let c = WKSnapshotConfiguration(); c.rect = CGRect(x: 0, y: 0, width: App.room.width, height: min(App.room.height, self.size.height + 60)); self.web.takeSnapshot(with: c) { i, e in try? NSBitmapImageRep(data: i!.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: String(l.dropFirst(5)))); done("shot") } }
          else { self.web.callAsyncJavaScript(l, arguments: [:], in: nil, in: .page) { r in switch r { case .success(let v): done(v); case .failure(let e): done("ERROR \(e)") } } }
        }
        s.wait()
      }
      DispatchQueue.main.async { NSApp.terminate(nil) }
    }
  }
  #endif
}

@main enum Main {
  static let delegate = App()
  static func main() {
    // Only one bar at a time: a second copy brings the first one forward.
    #if !TESTING
    let me = Bundle.main.bundleIdentifier ?? "", others = NSRunningApplication.runningApplications(withBundleIdentifier: me).filter { $0.processIdentifier != getpid() }
    if let first = others.first, !me.isEmpty { first.activate(); exit(0) }
    #endif
    let app = NSApplication.shared; app.setActivationPolicy(.regular); app.delegate = delegate; app.run()
  }
}
