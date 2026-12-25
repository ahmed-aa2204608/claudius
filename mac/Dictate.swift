// Dictation: hold ⌥ and ⌘ on the left side, talk, let go, and the words stand in the field with the cursor, in any app.
// Off until it is switched on in the settings. The keys on the right side are left alone, because Claude's own quick entry
// uses one of them. Here is only what the Mac has to do: watch the keys, listen, and pass the words on. The service joins
// and repairs them, looks whether there is a field that may be written in, and types.
import AppKit

final class Dictation {
  enum Stage { case no, down, talking, over }        // over: still held, but it no longer counts
  static let keys: CGEventFlags = [.maskAlternate, .maskCommand]
  unowned let app: App; var on = false { didSet { if !on, stage != .no { drop() } } }
  private(set) var stage = Stage.no; private var since = 0.0, fresh = true, watch: Timer?
  // Is one of the two held on the right side? The flags do not say it, the keys themselves do.
  var right: () -> Bool = { [0x36, 0x3D].contains { CGEventSource.keyState(.hidSystemState, key: $0) } }
  // The cursor is in the bar's own field. The app behind still counts as the one in front, but the words belong here.
  lazy var own: () -> Bool = { [unowned self] in self.app.panel.isKeyWindow }
  init(_ app: App) { self.app = app }

  func turn() {
    guard on || stage != .no else { return }
    let f = app.flags().intersection([.maskControl, .maskCommand, .maskAlternate, .maskShift]), now = ProcessInfo.processInfo.systemUptime
    if f.isEmpty { fresh = true } else if !f.subtracting(Self.keys).isEmpty || right() { fresh = false }
    if stage == .no {
      guard f == Self.keys, fresh, NSEvent.pressedMouseButtons == 0 || app.testing else { return }
      stage = .down; since = now; names(); app.ear.press(writes: true); watch?.invalidate()
      watch = Timer.scheduledTimer(withTimeInterval: 0.03, repeats: true) { [weak self] _ in self?.turn() }; return
    }
    if !f.isSuperset(of: Self.keys) { let was = stage; stage = .no; watch?.invalidate(); watch = nil; if was != .over { app.ear.letGo(send: was == .talking) }; return }
    // Another key or a mouse button: it was a shortcut, such as ⌥⌘Esc.
    if stage != .over, !fresh || app.lastKey() > since + 0.3 || !app.testing && NSEvent.pressedMouseButtons != 0 { return drop() }
    if stage == .down, now - since >= 0.4 {
      stage = .talking; let here = own(); app.ear.hold(); if !app.panel.isVisible { app.show(typing: false) }; let mine = since
      // Where a password goes, nothing is listened to.
      post("/write", here ? ["begin": true, "own": true] : ["begin": true]) { [weak self] a in guard let self, a?["stop"] as? Bool == true, self.since == mine, self.stage == .talking else { return }; self.drop() }
    }
    if now - since > 170 { app.ear.full() }
  }
  private func drop() { stage = .over; fresh = false; app.ear.letGo(send: false) }

  // What was heard. The bar shows it, the service gets the details.
  func heard(_ m: [String: Any]) {
    if let p = m["piece"] { return post("/write", ["piece": p]) }
    var shown = m; shown["words"] = nil; app.js("heard", shown); guard m["done"] != nil else { return }
    let text = m["text"] as? String ?? ""; post("/write", text.isEmpty ? ["dropped": true] : ["text": text, "words": m["words"] ?? [:]], wait: 20)
  }

  // Which names are likely now? Asked while the keys are only just down, so that the recogniser has them when it begins.
  func names() { post("/names", [:], wait: 2) { a in if let n = a?["names"] as? [String] { Ear.known = Array(n.prefix(100)) } } }
  private func post(_ path: String, _ body: [String: Any], wait: Double = 5, then: (([String: Any]?) -> Void)? = nil) {
    guard let r = app.run, let u = URL(string: "http://127.0.0.1:\(r.port)\(path)"), let d = try? JSONSerialization.data(withJSONObject: body) else { then?(nil); return }
    var q = URLRequest(url: u, timeoutInterval: wait); q.httpMethod = "POST"; q.httpBody = d; q.setValue(r.key, forHTTPHeaderField: "x-claudius-key"); q.setValue("application/json", forHTTPHeaderField: "content-type")
    URLSession.shared.dataTask(with: q) { d, _, _ in let a = d.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]; if let then { DispatchQueue.main.async { then(a) } } }.resume()
  }

  #if TESTING
  // The keys as the tests hold them: down, up, right (one on the right side), key (another key), own (the cursor is in the bar), is.
  func test(_ s: String) -> String {
    switch s {
    case "down": right = { false }; app.lastKey = { 0 }; app.flags = { Self.keys }; turn()
    case "right": right = { true }; app.lastKey = { 0 }; app.flags = { Self.keys }; turn()
    case "own": own = { true }
    case "key": let at = ProcessInfo.processInfo.systemUptime; app.lastKey = { at }
    case "up": app.lastKey = { 0 }; app.flags = { [] }; turn()
    default: break }
    return "ok \(stage) \(on) \(Ear.known.count)"
  }
  #endif
}
