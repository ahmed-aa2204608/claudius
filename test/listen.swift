// Runs the listening part on a sound file and prints what it would send, and when. Never uses the microphone.
import Foundation
import AVFoundation
import Speech
// LOUD: as if a video were playing.
func soundIsPlaying() -> Bool { ProcessInfo.processInfo.environment["LOUD"] != nil }
@main struct Drive { static func main() { setvbuf(stdout, nil, _IONBF, 0)
  if CommandLine.arguments[1] == "check" {
    // What recognition reported, in order: text, final or a guess, and from when to when. Partly taken from real runs.
    typealias P = (String, Bool, Double, Double)
    let list: [(String, [P])] = [
      ("Move them in single steps to the left tray.", [("Move them in single steps.", true, 0, 3.4), ("To the left tray.", false, 4.5, 7), (". to...", true, 4.5, 6.5)]),
      ("Move them to the left tray. Then stop.", [("Move them to the left tray.", false, 0, 7), ("Move them to...", true, 0, 5), ("the left tray. Then", false, 5, 8), (" the left tray. Then stop.", true, 5, 9)]),
      ("Move them to the left tray. Then stop.", [("Move them to the left tray.", false, 0, 7), ("Move them to...", true, 0, 5), ("Then", false, 8, 9), (" Then stop.", true, 8, 9.5)]),
      ("No, go back to the page", [("No, go back to the page", false, 0, 3), (". go back to the page.", true, 0, 3)]),
      ("Don't, Go to the 1st page.", [("Don't go to the first page", false, 0, 3), ("Go to the 1st page.", true, 0, 3)]),
      ("Look at the first five minutes", [("Look at the first five minutes", false, 0, 3), ("Look at the in.", true, 0, 3)]),
      ("Look at the 1st 5 minutes.", [("Look at the first five minutes", false, 0, 3), ("Look at the 1st 5 minutes.", true, 0, 3)]),
      ("Watch this video and look at it.", [("Watch this video and.", true, 0, 2), ("look at it", false, 4, 5), (".. look at it.", true, 4, 5)]),
      ("Open mail. Then close it.", [("Open mail.", true, 0, 1), (" Then close it.", true, 1, 2)]), ("Wait", [("Wait", false, 0, 1), (".", true, 0, 1)]), ("What is it?", [("What is it", true, 0, 1), ("?", true, 1, 1)]), ("Open mail", [("Open", false, 0, 1), ("Open mail", false, 0, 1)])
    ]
    var bad = 0; for (want, all) in list { var p = Pieces(); for x in all { p.take(x.0, final: x.1, from: x.2, to: x.3) }; if p.text != want { bad += 1; print("joined wrongly:", p.text, "instead of", want) } }
    let more = ["I want you to look at the.", "and then", "No, wait.", "Um", "so open the…", "tell me what is your"], end = ["Open my calendar.", "Stop.", "What is it?", "No, not that one.", "Go back."]
    for t in more where !Ear.unfinished(t) { bad += 1; print("taken as finished:", t) }; for t in end where Ear.unfinished(t) { bad += 1; print("taken as unfinished:", t) }
    print("rules \(bad == 0 ? "ok" : "wrong")"); exit(0)
  }
  // What the two recognisers make of sound files, as fast as they can: hear <names.json> <files…>. REAL: at the speed of speech.
  if CommandLine.arguments[1] == "hear" {
    let a = CommandLine.arguments, real = ProcessInfo.processInfo.environment["REAL"] != nil; Ear.known = (try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: a[2])))) as? [String] ?? []
    Task {
      for p in a[3...] { 
        guard let f = try? AVAudioFile(forReading: URL(fileURLWithPath: p)) else { print("{\"file\":\"\(p)\",\"error\":1}"); continue }
        let h = await Ear.both(), t0 = ProcessInfo.processInfo.systemUptime, clock = { ProcessInfo.processInfo.systemUptime }; var pieces: [[String: Any]] = [], fed = 0.0; let lock = NSLock()
        h.piece = { [weak h] in lock.lock(); pieces.append(["at": clock() - t0, "words": h?.details ?? [:]]); lock.unlock() }
        if let wrong = await h.open(f.processingFormat) { print("{\"error\":\"\(wrong)\"}"); continue }; let opened = clock() - t0
        let q = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(f.processingFormat.sampleRate / 4))!; q.frameLength = q.frameCapacity; h.add(q)
        while let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: 2205), (try? f.read(into: b, frameCount: 2205)) != nil, b.frameLength > 0 { h.add(b); fed += Double(b.frameLength) / b.format.sampleRate; if real { let late = t0 + opened + fed - clock(); if late > 0 { try? await Task.sleep(for: .seconds(late)) } } }
        let e = clock(), t = await h.last(), end = clock() - e, d = h.details; h.close()
        print(String(data: try! JSONSerialization.data(withJSONObject: ["file": (p as NSString).lastPathComponent, "text": t, "words": d, "end": Int(end * 1000), "opened": Int(opened * 1000), "seconds": fed, "pieces": ProcessInfo.processInfo.environment["PIECES"] != nil ? pieces : []] as [String: Any], options: [.sortedKeys]), encoding: .utf8)!)
      }; exit(0)
    }; RunLoop.main.run()
  }
  // The older recognition, with a stand-in for Apple's part: its last words come only some time after the sound has ended.
  if CommandLine.arguments[1] == "older" {
    let f = AVAudioFormat(standardFormatWithSampleRate: 22050, channels: 1)!, b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: 2205)!; b.frameLength = 2205
    Task {
      for (name, late, want) in [("last words 0.6 s late", 0.6, "Open the second link."), ("nothing comes any more", 60, "Open the second")] {
        let h = OlderHearing(); h.recognise = { [weak h] _, _, say in
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { say("Open the second", false) }
          Thread.detachNewThread { while h?.ending == false { Thread.sleep(forTimeInterval: 0.01) }; Thread.sleep(forTimeInterval: late); say("Open the second link.", true) }; return nil }
        h.wake(); h.add(b); try? await Task.sleep(for: .milliseconds(300)); let t = ProcessInfo.processInfo.systemUptime, got = await h.last()
        print(got == want ? "ok" : "wrong", name, "·", got, String(format: "· %.1f s", ProcessInfo.processInfo.systemUptime - t))
      }; exit(0)
    }; RunLoop.main.run()
  }
  if let l = ProcessInfo.processInfo.environment["LEAD"].flatMap(Double.init) { Held.lead = l }
  let e = Ear(); var t0 = 0.0; let now = { ProcessInfo.processInfo.systemUptime }; if let p = ProcessInfo.processInfo.environment["PATIENCE"].flatMap(Double.init) { e.patience = p }
  e.hush = { on in print("{\"at\":\(now() - t0),\"hush\":\(on)}"); return true }
  e.report = { m in guard m["level"] == nil else { return }; if m["ready"] != nil { t0 = now(); return }
    let o: [String: Any] = ["at": now() - t0, "text": m["text"] ?? "", "done": m["done"] != nil, "held": m["held"] != nil, "dropped": m["dropped"] != nil, "after": m["after"] ?? -1, "error": m["error"] ?? "", "write": m["write"] != nil, "words": m["words"] ?? [:]]; print(String(data: try! JSONSerialization.data(withJSONObject: o), encoding: .utf8)!) }
  // KEYS: when the key goes down and up, in seconds. KEY_ONLY: the open microphone is off.
  let keys = (ProcessInfo.processInfo.environment["KEYS"] ?? "").split(separator: ",").map { $0.split(separator: "-").compactMap { Double($0) } }
  func plan() { for k in keys { DispatchQueue.main.asyncAfter(deadline: .now() + k[0]) { e.press() }; if k[1] - k[0] >= 0.25 { DispatchQueue.main.asyncAfter(deadline: .now() + k[0] + 0.27) { e.hold() } }; DispatchQueue.main.asyncAfter(deadline: .now() + k[1]) { e.letGo(send: k[1] - k[0] >= 0.25) } } }
  let was = e.report; e.report = { m in was(m); if m["ready"] != nil { plan() } }
  if ProcessInfo.processInfo.environment["KEY_ONLY"] != nil { t0 = now(); plan() } else { e.start() }; DispatchQueue.main.asyncAfter(deadline: .now() + Double(CommandLine.arguments[1])!) { exit(0) }; RunLoop.main.run()
} }
