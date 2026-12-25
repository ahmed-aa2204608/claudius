// Counts what the bar really shows, in test builds only. It looks at nothing but the app's own window.
#if TESTING
import AppKit
import WebKit

enum Probe {
  // The programs that draw the page: "probe pids". They belong to macOS and carry its names, so nobody else can tell whose they are.
  static func pids(_ web: WKWebView) -> String {
    let n = ["_webProcessIdentifier", "_gpuProcessIdentifier"].map { web.responds(to: Selector(($0))) ? (web.value(forKey: $0) as? NSNumber)?.intValue ?? 0 : 0 }
    return "{\"app\":\(getpid()),\"web\":\(n[0]),\"gpu\":\(n[1])}"
  }
  // How often a part of the window changes on the screen: "probe see <x> <y> <w> <h> <seconds>", from the top left of the window.
  // It takes a small picture again and again on a thread of its own, and compares each with the one before.
  static func see(_ w: NSWindow, _ p: [Double], _ done: @escaping (String) -> Void) {
    typealias Shoot = @convention(c) (CGRect, CFArray, UInt32) -> Unmanaged<CGImage>?
    guard p.count == 5, let f0 = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImageFromArray") else { return done("null") }
    let shoot = unsafeBitCast(f0, to: Shoot.self), r = CGRect(x: w.frame.minX + p[0], y: mainTop() - w.frame.maxY + p[1], width: p[2], height: p[3]), id = UnsafeRawPointer(bitPattern: UInt(w.windowNumber))
    let t = Thread {
      var list = [id], was = 0, at: [Double] = [], shots = 0; let t0 = CACurrentMediaTime(), ids = CFArrayCreate(nil, &list, 1, nil)!
      while CACurrentMediaTime() - t0 < p[4] {
        autoreleasepool {
          let from = CACurrentMediaTime(); guard let d = shoot(r, ids, 0)?.takeRetainedValue().dataProvider?.data else { return }
          var h = Hasher(); h.combine(bytes: UnsafeRawBufferPointer(start: CFDataGetBytePtr(d), count: CFDataGetLength(d))); let now = h.finalize(); if now != was { if shots > 0 { at.append(from - t0) }; was = now }; shots += 1
        }
        Thread.sleep(forTimeInterval: 0.001)
      }
      let gaps = zip(at.dropFirst(), at).map { $0 - $1 }.sorted(), span = (at.last ?? 0) - (at.first ?? 0)
      let s = "{\"shots\":\(shots),\"changes\":\(at.count),\"span\":\(String(format: "%.3f", span)),\"perSecond\":\(String(format: "%.1f", span > 0 ? Double(at.count - 1) / span : 0)),\"middleGap\":\(Int((gaps.isEmpty ? 0 : gaps[gaps.count / 2]) * 1000)),\"longestGap\":\(Int((gaps.last ?? 0) * 1000))}"
      DispatchQueue.main.async { done(s) }
    }
    t.qualityOfService = .userInitiated; t.start()
  }
  // How evenly the display's clock ran while things moved: "probe ticks" gives what was counted, and begins anew.
  static var ticks: [Double] = []
  static func tick(_ dt: Double) { if ticks.count < 20000 { ticks.append(dt) } }
  static func counted() -> String { let t = ticks.sorted(); ticks = []; return "{\"ticks\":\(t.count),\"middle\":\(String(format: "%.1f", (t.isEmpty ? 0 : t[t.count / 2]) * 1000)),\"longest\":\(String(format: "%.1f", (t.last ?? 0) * 1000)),\"late\":\(t.filter { $0 > 0.025 }.count)}" }

  // nil when the line is not for it.
  static func take(_ l: String, _ w: NSWindow, _ web: WKWebView, _ done: @escaping (Any?) -> Void) -> Bool {
    guard l.hasPrefix("probe ") else { return false }; let p = l.split(separator: " ").map(String.init)
    switch p[1] { case "pids": done(pids(web)); case "see": see(w, p.dropFirst(2).compactMap(Double.init), done); case "ticks": done(counted()); default: done("null") }
    return true
  }
}
#endif
