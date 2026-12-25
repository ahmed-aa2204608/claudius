// Listening. The microphone stays open, and each thing you say is sent when you
// have really finished: Claudius goes by the sound of your voice, not only by
// the words, and waits longer when a sentence sounds unfinished.
import AppKit
import AVFoundation
import Speech

// Sound in, words out. There are two: Apple's newer recognition for long, open
// listening (macOS 26), and the older one for other Macs and languages.
protocol Hearing: AnyObject {
  var words: (String) -> Void { get set }          // everything heard in this phrase so far
  func open(_ format: AVAudioFormat) async -> String?      // nil, or what is wrong
  func add(_ sound: AVAudioPCMBuffer)
  func hurry() async                               // it is quiet: give the last words now, without ending the phrase
  func finish() async -> String                    // ends the phrase and gives its final words
  func last() async -> String                      // no more sound comes: waits until all of it has been recognised
  var details: [String: Any] { get }               // word by word, from both recognisers, when there are two
  var piece: (() -> Void)? { get set }             // a part of it is final now: details has more in it
  func rest() -> Bool                              // makes room for another one. False when both can work side by side
  func wake()
  func close()
}
extension Hearing { func rest() -> Bool { false }; func wake() {}; var details: [String: Any] { [:] }; var piece: (() -> Void)? { get { nil } set {} } }

// What one recogniser heard, word by word: the word, from when to when it sounded, and how sure it is of it (0 to 1).
struct Track {
  typealias Word = (t: String, from: Double, to: Double, sure: Double)
  private(set) var words: [Word] = [], maybe: [(from: Double, to: Double, texts: [String])] = [], spans: [(from: Double, to: Double)] = []
  // Recognition gives parts of a finished piece once more, and also pieces that overlap. What lies inside a longer piece is
  // dropped, and otherwise a piece takes the place of all words that sounded at the same time. So no word is there twice.
  // While the person still speaks, the second recogniser gives only guesses. The newest one stands for all that is not final yet.
  private var guess: [Word] = []
  mutating func suppose(_ list: [Word]) { let end = spans.map(\.to).max() ?? 0; guess = list.filter { ($0.from + $0.to) / 2 > end }.map { ($0.t, $0.from, $0.to, -1) } }        // -1: only a guess, and its times are rough
  mutating func take(_ list: [Word], _ from: Double, _ to: Double, _ texts: [String]) {
    if spans.contains(where: { $0.from <= from + 0.05 && $0.to >= to - 0.05 }) { return }
    spans.removeAll { $0.from >= from - 0.05 && $0.to <= to + 0.05 }; spans.append((from, to))
    let a = min(from, list.first?.from ?? from), z = max(list.last?.to ?? from, from)
    words.removeAll { let m = ($0.from + $0.to) / 2; return m > a && m < z }; words.append(contentsOf: list); words.sort { $0.from < $1.from }
    guess = guess.filter { $0.from >= to - 0.05 }
    maybe.removeAll { $0.from >= from - 0.05 && $0.to <= to + 0.05 }; if texts.count > 1 { maybe.append((from, to, texts)) }
  }
  private static func short(_ x: Double) -> Double { (x * 100).rounded() / 100 }
  var list: [[Any]] { (words + guess).map { [$0.t, Track.short($0.from), Track.short($0.to), Track.short($0.sure)] } }
  var others: [[Any]] { maybe.sorted { $0.from < $1.from }.map { [Track.short($0.from), Track.short($0.to), Array($0.texts.prefix(4))] } }
}

// Recognition can fail to come back. Then it goes on with the words that are there.
func inTime(_ seconds: Double, _ work: @escaping () async -> Void) async {
  let lock = NSLock(); var open = true
  await withCheckedContinuation { (k: CheckedContinuation<Void, Never>) in
    let go = { lock.lock(); let mine = open; open = false; lock.unlock(); if mine { k.resume() } }
    Task { await work(); go() }; Task { try? await Task.sleep(for: .seconds(seconds)); go() }
  }
}

// Recognition gives a sentence in pieces: first as a guess, later in its final form.
// The final form is sometimes shorter than what was already heard, so the words that
// are missing from it are kept, unless they come again.
struct Pieces {
  private var done = "", guess = "", guessEnd = 0.0, rest = "", restEnd = 0.0
  var open: Bool { !guess.isEmpty }
  var text: String { Pieces.join(Pieces.join(done, rest), guess) }

  private static func bare(_ t: String) -> String { String(t.drop { $0.isWhitespace || ".,!?…".contains($0) }).trimmingCharacters(in: .whitespacesAndNewlines) }
  private static func list(_ t: String) -> [String] { t.lowercased().split { !($0.isLetter || $0.isNumber || $0 == "'" || $0 == "’") }.map(String.init) }
  private static func join(_ a: String, _ next: String) -> String {
    let b = bare(next); if a.isEmpty { return b }
    if b.isEmpty { if let c = next.first(where: { ".!?".contains($0) }), let l = a.last, l.isLetter || l.isNumber { return a + String(c) }; return a }
    // A full stop in the middle of a sentence was only a pause.
    return (b.first?.isLowercase == true && a.hasSuffix(".") ? String(a.reversed().drop { $0 == "." }.reversed()) : a) + " " + b
  }
  // from and to: which seconds of the sound this text belongs to.
  mutating func take(_ t: String, final: Bool, from: Double, to: Double) {
    let b = Pieces.list(t)
    if !rest.isEmpty, !b.isEmpty {
      let again = from < restEnd - 0.4 || Array(b.prefix(2)) == Array(Pieces.list(rest).prefix(2)); if !again { done = Pieces.join(done, rest) }; rest = ""
    }
    guard final else { guess = t; guessEnd = to; return }
    let a = Pieces.list(guess), end = guessEnd; defer { guess = "" }
    if b.isEmpty { done = Pieces.join(done, a.isEmpty ? t : guess); return }
    if b.count >= a.count { done = Pieces.join(done, t); return }
    var k = 0; for w in a where k < b.count && w == b[k] { k += 1 }
    if Array(a.prefix(b.count)) == b, end > to + 0.2 || t.hasSuffix("...") || t.hasSuffix("…") {        // only its beginning: the rest may still come
      done = Pieces.join(done, String(t.reversed().drop { ".…, ".contains($0) }.reversed())); var n = 0, inside = false, cut = guess.endIndex
      for i in guess.indices { let c = guess[i], letter = c.isLetter || c.isNumber || c == "'" || c == "’"; if letter && !inside { n += 1; if n > b.count { cut = i; break } }; inside = letter }
      rest = String(guess[cut...]); restEnd = end; return
    }
    // Words missing at the start or in the middle: what was heard is better. A lost “no” or “don’t” turns the meaning around.
    done = Pieces.join(done, k == b.count || Double(b.count) < Double(a.count) * 0.75 ? guess : ["no", "not", "don't", "don’t", "never", "stop", "wait"].contains(a[0]) && !b.contains(a[0]) ? String(Pieces.bare(guess).prefix { !$0.isWhitespace && $0 != "," }) + ", " + Pieces.bare(t) : t)
  }
}

@available(macOS 26, *)
final class OpenHearing: Hearing {
  var words: (String) -> Void = { _ in }
  var piece: (() -> Void)?
  private let locale: Locale, names: Bool, lock = NSLock(); private var said = Pieces(), main = Track(), second = Track(), analyzer: SpeechAnalyzer?, feed: AsyncStream<AnalyzerInput>.Continuation?, convert: AVAudioConverter?, format: AVAudioFormat?, reader: Task<Void, Never>?, other: Task<Void, Never>?
  private init(_ l: Locale, _ n: Bool) { locale = l; names = n }
  // Only a language that is already on this Mac, so nothing is downloaded and nothing leaves the computer.
  // names: a second recogniser hears the same sound. This one is better at whole sentences but takes no list of names; the
  // other one knows the names it is given, and is worse at the rest. The service puts the two together (core/heard.mjs).
  static func make(names: Bool = false) async -> OpenHearing? {
    guard SpeechTranscriber.isAvailable, let l = await SpeechTranscriber.supportedLocale(equivalentTo: Ear.locale) else { return nil }
    return await SpeechTranscriber.installedLocales.contains { $0.identifier(.bcp47) == l.identifier(.bcp47) } ? OpenHearing(l, names) : nil
  }
  private func dictation() async -> DictationTranscriber? {
    guard names else { return nil }; let here = await DictationTranscriber.installedLocales, mine = locale.identifier(.bcp47), lang = locale.language.languageCode
    // Asked for something like British English, macOS can answer with that of Singapore. So the very same comes first, then any of that language. None on this Mac: then without it.
    guard let l = here.first(where: { $0.identifier(.bcp47) == mine }) ?? here.first(where: { $0.language.languageCode == lang }) else { return nil }
    return DictationTranscriber(locale: l, contentHints: [.shortForm], transcriptionOptions: [.punctuation], reportingOptions: [.volatileResults, .alternativeTranscriptions], attributeOptions: [.transcriptionConfidence, .audioTimeRange])
  }
  private static func parts(_ a: AttributedString, _ from: Double, _ to: Double) -> [Track.Word] {
    a.runs.flatMap { r -> [Track.Word] in        // now and then a run holds more than one word
      let all = String(a[r.range].characters).split(whereSeparator: \.isWhitespace).map(String.init), t = r.audioTimeRange, z0 = t?.start.seconds ?? from, z1 = t?.end.seconds ?? to, each = (z1 - z0) / Double(max(all.count, 1))
      return all.enumerated().map { ($1, z0 + each * Double($0), z0 + each * Double($0 + 1), r.transcriptionConfidence ?? 1) }
    }
  }
  private func put(_ text: AttributedString, _ alternatives: [AttributedString], _ from: Double, _ to: Double, second b: Bool) {
    let w = OpenHearing.parts(text, from, to), more = alternatives.map { String($0.characters).trimmingCharacters(in: .whitespaces) }
    lock.lock(); if b { second.take(w, from, to, more) } else { main.take(w, from, to, more) }; lock.unlock(); piece?()
  }
  private func suppose(_ text: AttributedString, _ from: Double, _ to: Double) {
    let w = OpenHearing.parts(text, from, to)
    #if TESTING
    if ProcessInfo.processInfo.environment["TRACE"] == "2" { print("  guess", w.map { "\($0.t)@\(($0.from * 10).rounded() / 10)" }.joined(separator: " ")) }
    #endif
    lock.lock(); second.suppose(w); lock.unlock()
  }
  var details: [String: Any] { lock.lock(); defer { lock.unlock() }; return names ? ["a": main.list, "b": second.list, "maybe": main.others + second.others] : [:] }
  func open(_ from: AVAudioFormat) async -> String? {
    let tr = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: names ? [.transcriptionConfidence, .audioTimeRange] : [])
    let di = await dictation(), all: [any SpeechModule] = di.map { [tr, $0] } ?? [tr]
    let an = SpeechAnalyzer(modules: all, options: .init(priority: .userInitiated, modelRetention: .processLifetime)), hints = AnalysisContext()
    hints.contextualStrings = [.general: Ear.names()]; try? await an.setContext(hints)        // only the second one goes by it
    guard let f = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: all), let c = AVAudioConverter(from: from, to: f) else { return "Speech recognition is not available right now." }
    let (stream, k) = AsyncStream<AnalyzerInput>.makeStream(); analyzer = an; feed = k; convert = c; format = f
    reader = Task { [weak self] in do { for try await r in tr.results {
      #if TESTING
      if ProcessInfo.processInfo.environment["TRACE"] != nil { print("  ", r.isFinal ? "final" : "maybe", r.range.start.seconds, r.range.end.seconds, String(r.text.characters)) }
      #endif
      self?.take(String(r.text.characters), r.isFinal, r.range.start.seconds, r.range.end.seconds); if r.isFinal, let self, self.names { self.put(r.text, r.alternatives, r.range.start.seconds, r.range.end.seconds, second: false) } } } catch {} }
    if let di { other = Task { [weak self] in do { for try await r in di.results { let a = r.range.start.seconds, z = r.range.end.seconds; if r.isFinal { self?.put(r.text, r.alternatives, a, z, second: true) } else { self?.suppose(r.text, a, z) } } } catch {} } }
    do { try await an.prepareToAnalyze(in: f); try await an.start(inputSequence: stream) } catch { return "Speech recognition could not be started." }
    return nil
  }
  private func waiting() -> Bool { lock.lock(); defer { lock.unlock() }; return said.open }
  private func take() -> String { lock.lock(); defer { lock.unlock() }; let t = said.text; said = Pieces(); return t }
  private func take(_ t: String, _ final: Bool, _ from: Double, _ to: Double) { lock.lock(); said.take(t, final: final, from: from, to: to); let all = said.text; lock.unlock(); if !all.isEmpty { words(all) } }
  func add(_ b: AVAudioPCMBuffer) {
    if let c = convert, let f = format, c.inputFormat != b.format { convert = AVAudioConverter(from: b.format, to: f) }        // another microphone
    guard let convert, let format, let o = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(Double(b.frameLength) * format.sampleRate / b.format.sampleRate) + 32) else { return }
    var given = false; convert.convert(to: o, error: nil) { _, s in if given { s.pointee = .noDataNow; return nil }; given = true; s.pointee = .haveData; return b }
    if o.frameLength > 0 { feed?.yield(AnalyzerInput(buffer: o)) }
  }
  func hurry() async { let a = analyzer; await inTime(2) { try? await a?.finalize(through: nil) } }
  func last() async -> String {
    feed?.finish(); let a = analyzer, r = reader, o = other
    await inTime(2.5) { try? await a?.finalizeAndFinishThroughEndOfInput(); await r?.value; await inTime(0.6) { await o?.value } }; return take()
  }
  func finish() async -> String {
    let a = analyzer; await inTime(2) { try? await a?.finalize(through: nil) }
    for _ in 0..<20 where waiting() { try? await Task.sleep(for: .milliseconds(20)) }
    return take()
  }
  func close() { feed?.finish(); feed = nil; reader?.cancel(); other?.cancel(); let a = analyzer; analyzer = nil; Task { await a?.cancelAndFinishNow() } }
}

final class OlderHearing: Hearing {
  var words: (String) -> Void = { _ in }
  private let lock = NSLock(); private var recognizer: SFSpeechRecognizer?, request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?, before = "", now = "", round = 0
  private(set) var ending = false; private var over = false
  // Reports the text so far, and whether nothing more comes. Tests put something else here.
  var recognise: (SFSpeechRecognizer?, SFSpeechAudioBufferRecognitionRequest, @escaping (String?, Bool) -> Void) -> SFSpeechRecognitionTask? = { r, q, say in r?.recognitionTask(with: q) { a, e in say(a?.bestTranscription.formattedString, e != nil || a?.isFinal == true) } }
  func open(_ from: AVAudioFormat) async -> String? {
    guard await withCheckedContinuation({ k in SFSpeechRecognizer.requestAuthorization { k.resume(returning: $0) } }) == .authorized else { return Ear.allow }
    recognizer = SFSpeechRecognizer(locale: Ear.locale) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    guard recognizer?.isAvailable == true else { return "Speech recognition is not available right now." }
    next(); return nil
  }
  private func next() {
    let r = SFSpeechAudioBufferRecognitionRequest(); r.shouldReportPartialResults = true; r.taskHint = .dictation; r.addsPunctuation = true; r.contextualStrings = Ear.expected + Ear.known.prefix(60)
    if recognizer?.supportsOnDeviceRecognition == true { r.requiresOnDeviceRecognition = true; r.contextualStrings += Ear.apps }        // the names of the apps never leave this Mac
    lock.lock(); request = r; round += 1; let mine = round; lock.unlock()
    task = recognise(recognizer, r) { [weak self] text, done in
      guard let self, self.round == mine else { return }
      if let text { self.take(text) }
      // It ends by itself after a silence or at its time limit. Go on where it left off.
      if done { self.keep(); if self.ending { self.over = true } else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { if self.round == mine, !self.ending { self.next() } } } }
    }
  }
  private func keep() { lock.lock(); if !now.isEmpty { before += now + " " }; now = ""; lock.unlock() }
  private func take(_ t: String) {
    lock.lock(); let restarted = now.count > 8 && t.count < now.count / 2; lock.unlock(); if restarted { keep() }        // after a pause it may start again from nothing
    lock.lock(); now = t; let all = before + now; lock.unlock(); if !all.isEmpty { words(all) }
  }
  func add(_ b: AVAudioPCMBuffer) { lock.lock(); request?.append(b); lock.unlock() }
  func hurry() async {}
  private func take() -> String { lock.lock(); defer { lock.unlock() }; let t = (before + now).trimmingCharacters(in: .whitespaces); before = ""; now = ""; return t }
  func finish() async -> String { let t = take(); task?.cancel(); next(); return t }
  // Its last words come only after the sound has ended, so what is there by then is not enough.
  private func end() { lock.lock(); ending = true; let r = request; lock.unlock(); r?.endAudio() }
  func last() async -> String { end(); for _ in 0..<125 where !over { try? await Task.sleep(for: .milliseconds(20)) }; return take() }
  // Two of these at once get in each other's way.
  func rest() -> Bool { close(); _ = take(); return true }
  func wake() { next() }
  func close() { lock.lock(); round += 1; request = nil; lock.unlock(); task?.cancel(); task = nil }
}

// How loud it is, and whether that is a voice or only the room.
struct Level {
  private(set) var floor: Float = -50, db: Float = -90, run = 0
  private var lows: [Float] = [], low: Float = 0, time: Float = 0        // the quietest moment in each tenth of the last four seconds
  mutating func add(_ b: AVAudioPCMBuffer) -> Bool {
    guard let d = b.floatChannelData?[0], b.frameLength > 0 else { return false }
    var sum: Float = 0; for i in 0..<Int(b.frameLength) { sum += d[i] * d[i] }
    db = 10 * log10(max(sum / Float(b.frameLength), 1e-9)); let seconds = Float(Double(b.frameLength) / b.format.sampleRate)
    // Between words you hear the room. So its loudness is the quietest that was heard lately, also next to a fan.
    low = time == 0 ? db : min(low, db); time += seconds; if time >= 0.1 { lows.append(low); if lows.count > 40 { lows.removeFirst() }; time = 0 }
    floor = min(max(lows.sorted().dropFirst(lows.count / 20).first ?? -50, -80), -30)
    run = db > floor + 9 && db > -56 ? run + 1 : 0; return run >= 2
  }
}

// What is said while a key is held down. Letting go says that it is finished, so nothing has to be guessed from silence.
// The sound is kept from the moment the key goes down, so that no word is lost while recognition opens.
final class Held {
  private let lock = NSLock(); private var kept: [AVAudioPCMBuffer] = [], hearing: Hearing?, level = Level(), heard = 0.0, voiceAt = 0.0, shut = false, latest = "", opening: Task<Void, Never>?
  private(set) var problem: String?; var counts = false        // counts: it is really held, not only a tap
  var writes = false, piece: (([String: Any]) -> Void)?        // writes: its words go into a field, not to Claudius. piece: more of it is final
  private(set) var details: [String: Any] = [:]
  let since = ProcessInfo.processInfo.systemUptime
  var words: (String) -> Void = { _ in }, off: (() -> Void)?        // off: switches off its own microphone, if it has one
  private func locked<T>(_ f: () -> T) -> T { lock.lock(); defer { lock.unlock() }; return f() }
  private var now: Double { ProcessInfo.processInfo.systemUptime }
  var loudness: Float { locked { max(0, min(1, (level.db - level.floor - 4) / 30)) } }

  static var lead = 0.25
  private static func silence(_ f: AVAudioFormat) -> AVAudioPCMBuffer? {
    let n = AVAudioFrameCount(f.sampleRate * lead); guard n > 0, let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: n) else { return nil }; b.frameLength = n
    for x in UnsafeMutableAudioBufferListPointer(b.mutableAudioBufferList) { if let p = x.mData { memset(p, 0, Int(x.mDataByteSize)) } }; return b
  }
  func add(_ b: AVAudioPCMBuffer) {        // on the sound thread
    locked {
      guard !shut else { return }
      heard += Double(b.frameLength) / b.format.sampleRate; if level.add(b) { voiceAt = heard }
      if let hearing { return hearing.add(b) }
      guard let o = AVAudioPCMBuffer(pcmFormat: b.format, frameCapacity: b.frameLength) else { return }; o.frameLength = b.frameLength
      let a = UnsafeMutableAudioBufferListPointer(b.mutableAudioBufferList), z = UnsafeMutableAudioBufferListPointer(o.mutableAudioBufferList)
      for i in 0..<min(a.count, z.count) { if let p = a[i].mData, let q = z[i].mData { memcpy(q, p, Int(min(a[i].mDataByteSize, z[i].mDataByteSize))) } }
      kept.append(o)
    }
  }
  func open(_ make: @escaping () async -> Hearing) {
    opening = Task { [self] in
      while locked({ kept.isEmpty && !shut }) { try? await Task.sleep(for: .milliseconds(20)) }
      guard let format = locked({ kept.first?.format }) else { return }
      let h = await make(); h.words = { [weak self] t in guard let self else { return }; self.locked { self.latest = t }; self.words(t) }
      if writes { h.piece = { [weak self, weak h] in if let self, let h { self.piece?(h.details) } } }
      if let wrong = await h.open(format) { problem = wrong; return h.close() }
      // Recognition misses a short word right at the start of the sound. So it gets a moment of silence first.
      locked { if let q = Held.silence(format) { h.add(q) }; for b in kept { h.add(b) }; kept = []; hearing = h }
    }
  }
  // No more sound. What was said until now still counts.
  func full() { locked { shut = true }; off?(); off = nil }
  // Sound arrives about a tenth of a second late, and people let go while the last word is still sounding.
  func end() async -> String {
    let from = locked { heard }, t = now
    while now - t < 0.36, locked({ !shut && (heard - from < 0.12 || heard - voiceAt < 0.15) }) { try? await Task.sleep(for: .milliseconds(10)) }
    full(); let o = opening; await inTime(4) { await o?.value }
    guard let h = locked({ hearing }) else { return "" }
    let all = await h.last(); details = h.details; h.close(); return all.isEmpty ? locked { latest } : all
  }
  func drop() { full(); let o = opening; Task { [self] in await o?.value; locked { hearing }?.close() } }
}

// Other sound, while you talk to Claudius.
enum Others {
  static func value<T: FixedWidthInteger>(_ id: AudioObjectID, _ what: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal, _ start: T) -> T {
    var at = AudioObjectPropertyAddress(mSelector: what, mScope: scope, mElement: kAudioObjectPropertyElementMain), v = start, size = UInt32(MemoryLayout<T>.size)
    return AudioObjectGetPropertyData(id, &at, 0, nil, &size, &v) == noErr ? v : start
  }
  static var speaker: AudioObjectID { value(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, AudioObjectID(0)) }
  // Does sound come out of the Mac's own speakers, where the microphone hears it too?
  static var aloud: Bool {
    let d = speaker; guard d != 0, value(d, kAudioDevicePropertyTransportType, kAudioObjectPropertyScopeGlobal, UInt32(0)) == kAudioDeviceTransportTypeBuiltIn else { return false }
    return value(d, kAudioDevicePropertyDataSource, kAudioObjectPropertyScopeOutput, UInt32(0)) != 0x6864706e        // hdpn: headphones
  }
  // Switches the Mac's sound off, or back on. False when it was off already or cannot be switched.
  @discardableResult static func mute(_ on: Bool) -> Bool {
    let d = speaker; var at = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyMute, mScope: kAudioObjectPropertyScopeOutput, mElement: kAudioObjectPropertyElementMain), can: DarwinBoolean = false
    guard d != 0, AudioObjectIsPropertySettable(d, &at, &can) == noErr, can.boolValue, value(d, kAudioDevicePropertyMute, kAudioObjectPropertyScopeOutput, UInt32(0)) != (on ? 1 : 0) else { return false }
    var v = UInt32(on ? 1 : 0); return AudioObjectSetPropertyData(d, &at, 0, nil, UInt32(MemoryLayout<UInt32>.size), &v) == noErr
  }
  // Is another app using the microphone, as in a call? Then neither its sound nor its microphone may change.
  static func calling() -> Bool {
    #if TESTING
    return false
    #else
    if #available(macOS 14.2, *) { return voiceApp(kAudioProcessPropertyIsRunningInput) }; return true
    #endif
  }
}

final class Ear {
  // What is said to it most, so that it is recognised over other voices.
  static let expected = ["Claudius", "Hey Claudius", "Claudius, stop", "Stop", "Stop the video", "Pause the video", "Close the video", "Mute the video", "Mute", "Close the audio", "Turn off the sound", "Skip the ad", "Close the pop-up"]
  // The language the person speaks: that of the Mac, or the one they chose.
  static var locale = Locale.current
  // The names of the apps on this Mac, so that “open Figma” is not heard as “open pigment”.
  private(set) static var apps: [String] = []
  // Names that are likely right now: those the person taught it, open apps, words of window titles. From the service, newest first.
  static var known: [String] = []
  // The list for the recogniser that goes by one. Apple allows 100, and a long phrase spoils more than it helps.
  static func names() -> [String] {
    var seen: Set<String> = [], all: [String] = []; let open = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.compactMap(\.localizedName)
    for n in known + open + ["Claudius"] + apps where (2...30).contains(n.count) && n.split(separator: " ").count <= 3 && seen.insert(n.lowercased()).inserted { all.append(n) }
    return Array(all.prefix(100))
  }
  static func learnNames() {
    DispatchQueue.global(qos: .utility).async {
      let f = FileManager.default, all = ["/Applications", "/System/Applications", "/Applications/Utilities", "/System/Applications/Utilities", f.homeDirectoryForCurrentUser.path + "/Applications"].flatMap { d in ((try? f.contentsOfDirectory(atPath: d)) ?? []).filter { $0.hasSuffix(".app") && !$0.hasPrefix(".") }.map { String($0.dropLast(4)) } }
      let names = Array(Set(all)).filter { (2...30).contains($0.count) }.sorted().prefix(150); DispatchQueue.main.async { apps = Array(names) }
    }
  }
  // The service has to know the language: “um” is a noise in English and a word in German.
  static func told(_ d: [String: Any]) -> [String: Any] { d.merging(["lang": locale.identifier(.bcp47)]) { a, _ in a } }
  // Languages for Settings, each by its own name. Those that work without the internet first.
  static func languages() async -> [(id: String, name: String, here: Bool)] {
    var here: Set<String> = []; if #available(macOS 26, *), SpeechTranscriber.isAvailable { here = Set(await SpeechTranscriber.installedLocales.map { $0.identifier(.bcp47) }) }
    let all = here.union(SFSpeechRecognizer.supportedLocales().map { $0.identifier(.bcp47) })
    return all.map { id in let n = Locale(identifier: id).localizedString(forIdentifier: id) ?? id; return (id, n.prefix(1).uppercased() + n.dropFirst(), here.contains(id)) }.sorted { $0.here != $1.here ? $0.here : $0.name.localizedCompare($1.name) == .orderedAscending }
  }
  // Another language was chosen: open listening goes on with it.
  func renew() { if on { again() } }
  static let allow = "Allow Claudius under Microphone in System Settings, Privacy & Security, and under Speech Recognition if it is listed there."
  private var engine = AVAudioEngine(), hearing: Hearing?, tick: Timer?, round = 0, level = Level(), lock = NSLock(), change: NSObjectProtocol?
  private var text = "", voiceAt = 0.0, textAt = 0.0, ending = false, heard = 0.0, hurried = -1.0, asked = 0.0, caught = 0.0, sounds = 0, shown: Float = 0
  private(set) var on = false, loud = false
  private var toldShared = false        // said once that another app has the microphone
  // clean: macOS takes the sound of the speakers out of what the microphone hears, as in a call. Used while something plays aloud.
  private(set) var clean = false; private var quietSince = 0.0, noClean = false, started = 0.0, arrived = 0.0, busy: [Bool] = [], hushed = 0.0
  // Remembered until it is switched on again, so that the sound does not stay off if Claudius is cut off meanwhile.
  #if TESTING
  var hush: (Bool) -> Bool = { _ in false }        // tests never change the real sound
  #else
  var hush: (Bool) -> Bool = { on in let did = Others.mute(on); if did || !on { UserDefaults.standard.set(on, forKey: "hushed") }; return did }
  #endif
  init() {
    #if !TESTING
    if UserDefaults.standard.bool(forKey: "hushed") { _ = hush(false) }
    #endif
  }
  var patience = 2.2                                  // seconds of silence after a finished sentence
  var report: ([String: Any]) -> Void = { _ in }
  private var now: Double { ProcessInfo.processInfo.systemUptime }

  private static func recogniser() async -> Hearing { if #available(macOS 26, *), let new = await OpenHearing.make() { return new }; return OlderHearing() }
  static func both() async -> Hearing { if #available(macOS 26, *), let new = await OpenHearing.make(names: true) { return new }; return OlderHearing() }

  func start() {
    guard !on else { return }
    on = true; round += 1; text = ""; loud = false; ending = false; level = Level(); let mine = round
    #if TESTING
    if ProcessInfo.processInfo.environment["CLAUDIUS_SOUND"] == nil { return }         // tests never use the real microphone
    Task { await self.open(mine) }
    #else
    AVCaptureDevice.requestAccess(for: .audio) { ok in Task { if ok { await self.open(mine) } else { await MainActor.run { if self.round == mine { self.end(Ear.allow) } } } } }
    #endif
  }
  @MainActor private func open(_ mine: Int) async {
    guard on, round == mine else { return }
    let h = await Ear.recogniser()
    h.words = { [weak self] t in DispatchQueue.main.async { guard let self, self.round == mine, !self.ending, t != self.text else { return }; self.text = t; self.textAt = self.now; if self.loud, self.hushed == 0, Ear.calls(t) { self.lower(true) }; self.report(["text": t, "loud": self.loud, "clean": self.hears]) } }
    #if TESTING
    let file = try? AVAudioFile(forReading: URL(fileURLWithPath: ProcessInfo.processInfo.environment["CLAUDIUS_SOUND"]!)); guard let file else { return end("No test sound.") }
    let format = file.processingFormat
    #else
    let format = engine.inputNode.outputFormat(forBus: 0); guard format.sampleRate > 0, format.channelCount > 0 else { return end("No microphone was found.") }
    #endif
    if let wrong = await h.open(format) { if round == mine { end(wrong) }; return }
    guard on, round == mine else { return h.close() }
    hearing = h; begin(); hurried = -1; asked = 0; caught = 0; textAt = now
    #if TESTING
    Thread.detachNewThread { [weak self] in while let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1024), (try? file.read(into: b, frameCount: 1024)) != nil, b.frameLength > 0, let me = self, me.round == mine { me.sound(b, h); Thread.sleep(forTimeInterval: Double(b.frameLength) / format.sampleRate * 0.985) }; print("## sound over") }
    #else
    if let wrong = run(mine, h, clean: false) { return end(wrong) }
    #endif
    tick = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.mind() }; report(["ready": true])
  }
  #if !TESTING
  // Starts the microphone. nil, or what is wrong.
  private func run(_ mine: Int, _ h: Hearing, clean want: Bool) -> String? {
    if let change { NotificationCenter.default.removeObserver(change) }; change = nil
    if engine.isRunning { engine.stop() }; _ = refused { engine.inputNode.removeTap(onBus: 0) }; engine = AVAudioEngine(); clean = false
    var bad = false; let e = engine
    if want {
      let r = refused { _ = e.mainMixerNode; do { try e.inputNode.setVoiceProcessingEnabled(true) } catch { bad = true } }; if r != nil || bad { return "no" }
      e.inputNode.isVoiceProcessingAGCEnabled = false; if #available(macOS 14, *) { e.inputNode.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min) }
    }
    if let wrong = Ear.listen(on: e, { [weak self] b in self?.sound(b, h) }) { return wrong }
    clean = want; busy = []; started = now; lock.lock(); arrived = heard; lock.unlock()
    // Another microphone or headset: open again with that one. Right after a start macOS reports a change too, which is only this.
    change = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: e, queue: .main) { [weak self] _ in guard let self, self.round == mine else { return }; if self.now - self.started < 1.5, e.isRunning { return }; self.again() }
    return nil
  }
  // Passes on what the microphone hears. nil, or what is wrong.
  private static func listen(on e: AVAudioEngine, _ got: @escaping (AVAudioPCMBuffer) -> Void) -> String? {
    let format = e.inputNode.outputFormat(forBus: 0); guard format.sampleRate > 0, format.channelCount > 0 else { return "No microphone was found." }
    let one = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1)!; var bad = false
    let r = refused { e.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { b, _ in
      // The first channel is the voice. Others can carry the raw sound.
      if b.format.channelCount == 1 { return got(b) }
      guard let o = AVAudioPCMBuffer(pcmFormat: one, frameCapacity: b.frameLength), let a = b.floatChannelData, let z = o.floatChannelData else { return }
      o.frameLength = b.frameLength; let n = b.format.isInterleaved ? Int(b.format.channelCount) : 1; for i in 0..<Int(b.frameLength) { z[0][i] = a[0][i * n] }; got(o)
    } }
    if r != nil { return "The microphone could not be started." }
    e.prepare(); let r2 = refused { do { try e.start() } catch { bad = true } }; return r2 != nil || bad ? "The microphone could not be started." : nil
  }
  // While something plays through the speakers, listen the way a call does: without that sound. Afterwards as before.
  private func choose() {
    guard let h = hearing, !ending, key == nil else { return }
    if loud { quietSince = 0 } else if quietSince == 0 { quietSince = now }
    let shared = loud && !noClean && !clean && Others.aloud && Others.calling()
    if shared, !toldShared { toldShared = true; report(["mic": "plain, because another app uses the microphone too"]) }
    let want = loud ? !noClean && Others.aloud && !Others.calling() : clean && now - quietSince < 8
    if clean, now - started > 2 { lock.lock(); let dead = heard == arrived; lock.unlock(); if dead { noClean = true; report(["mic": "plain, because no sound arrived the other way"]) } }        // no sound arrives this way
    let next = want && !noClean; guard clean != next, now - started > 1 else { return }
    if run(round, h, clean: next) == nil { return report(["mic": next ? "without the sound of the speakers" : "plain"]) }
    if next { noClean = true; report(["mic": "plain, because macOS refused the other way"]); if run(round, h, clean: false) == nil { return } }
    end("The microphone could not be started.")
  }
  #endif
  // Does the microphone really hear only the person? Not when there is a voice nearly all the time.
  private var hears: Bool { clean && busy.count >= 30 && Double(busy.filter { $0 }.count) < Double(busy.count) * 0.6 }
  // Was Claudius called just now?
  static func calls(_ t: String) -> Bool { t.range(of: "(^|[\\s,.!?])cl(au|aw|o)d(ius|ious|eus|ias)|(^|[.!?]\\s*)((hey|hi|ok|okay|yo)[\\s,]+)?(claudi[ao](?=[,.!?])|claude,\\s+yes\\b)", options: [.regularExpression, .caseInsensitive]) != nil }
  // Called by name while something plays: that goes silent until you have finished, so that every word is heard.
  func lower(_ on: Bool) {
    if on { if !clean, !Others.calling(), hush(true) { hushed = now } } else if hushed > 0, key == nil { hushed = 0; _ = hush(false) }
  }
  // The sound was switched off on request: it stays off.
  func keepQuiet() { hushed = 0; UserDefaults.standard.removeObject(forKey: "hushed") }
  // What was said so far has been dealt with.
  func drop() { guard on, !ending, let h = hearing else { return }; ending = true; let mine = round; Task { @MainActor in _ = await h.finish(); guard self.round == mine else { return }; self.text = ""; self.textAt = self.now; self.ending = false; self.lower(false) } }
  private func again() { shut(); engine = AVAudioEngine(); on = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { if !self.on { self.start() } } }

  private func begin() { lock.lock(); heard = 0; voiceAt = 0; lock.unlock() }
  // Runs on the sound thread. Time is counted in sound that has arrived, not by the
  // clock: on a busy Mac sound comes late, and a short pause would seem a long one.
  private func sound(_ b: AVAudioPCMBuffer, _ h: Hearing) { lock.lock(); let all = holds; lock.unlock(); for k in all where k.off == nil { k.add(b) }; if !all.contains(where: { $0.counts }) { h.add(b) }; lock.lock(); heard += Double(b.frameLength) / b.format.sampleRate; if level.add(b) { voiceAt = heard }; lock.unlock() }

  // Does this sound like the middle of a sentence?
  static func unfinished(_ t: String) -> Bool {
    let s = t.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(); guard let last = s.last else { return false }
    // “No, wait.” already holds the work, and what to do instead is still to come.
    if s.range(of: "^(no|nope|wait|hold on|hang on|actually|well|okay|ok|so)([\\s,.!]+(no|wait|hold on|actually|actually no|stop))*[\\s,.!]*$", options: .regularExpression) != nil { return true }
    let word = s.split { !($0.isLetter || $0 == "'") }.last.map(String.init) ?? ""
    // Some words never end a sentence. Others do so only when recognition heard an ending there.
    let never: Set = ["and", "or", "but", "because", "then", "um", "uh", "uhm", "erm", "hmm", "the", "a", "an", "to", "of", "from", "with", "my", "your", "their", "our", "i'm", "let's", "if", "than", "into", "maybe", "basically"]
    return never.contains(word) || s.hasSuffix("...") || s.hasSuffix("…") || !".!?".contains(last)
  }

  // Ten times a second: has the person finished?
  private func mind() {
    guard on, let h = hearing else { return }
    sounds += 1; if sounds % 5 == 0 {
      let l = soundIsPlaying(); if l != loud { loud = l; report(["loud": l, "clean": hears, "text": text]) }
      #if !TESTING
      choose()
      #endif
    }
    if hushed > 0, now - hushed > 12 || text.isEmpty && now - hushed > 4 { lower(false) }
    lock.lock(); let quiet = heard - voiceAt, spoke = voiceAt, l = max(0, min(1, (level.db - level.floor - 4) / 30)); let talk = quiet < 0.15; lock.unlock()
    if clean { busy.append(talk); if busy.count > 120 { busy.removeFirst() } }
    if abs(l - shown) > 0.06 { shown = l; report(["level": Double(l)]) }
    guard !ending, !text.isEmpty else { return }
    let still = now - textAt, need = Ear.unfinished(text) ? patience * 1.8 : patience
    if quiet > 0.9, still > 0.5, hurried != spoke { hurried = spoke; hurry(h) }
    // Words arrive up to a second after they are said. In a noisy room it never gets quiet, so then it goes by the
    // words alone, right after recognition has gone through everything that was said.
    if quiet >= need && still >= 0.35 { return send(h) }
    if still >= max(need + 1.5, 3.5) { if asked < now - 2 { hurry(h) } else if caught >= asked, now - caught > 0.4 { send(h) } }
  }
  private func hurry(_ h: Hearing) { let mine = round, at = now; asked = at; Task { @MainActor in await h.hurry(); if self.round == mine { self.caught = self.now } } }
  private func send(_ h: Hearing, last: Bool = false) {
    ending = true; let mine = round
    Task { @MainActor in
      if last { try? await Task.sleep(for: .milliseconds(150)) }        // sound arrives a little late
      let t = last ? await h.last() : await h.finish(); guard self.round == mine else { return }
      let said = t.isEmpty ? self.text : t; self.text = ""; self.textAt = self.now; self.ending = false
      if last { self.end(nil, said) } else if !said.isEmpty { self.report(["text": said, "done": true, "more": true, "loud": self.loud, "clean": self.hears]) }; self.lower(false)
    }
  }
  // Talking with a key held down. The open microphone stays as it is, but hears nothing meanwhile, and what it had
  // heard before does not count: only what is said while the key is down is meant for Claudius.
  private var key: Held?, holds: [Held] = [], resting: Hearing?, meter: Timer?
  // The key goes down. It may be only a tap, so nothing is recognised or shown yet.
  // writes: what is said goes into the field with the cursor, instead of to Claudius.
  func press(writes: Bool = false) {
    let k = Held(); k.writes = writes; key = k; lock.lock(); holds.append(k); lock.unlock(); if on, hearing != nil { return }
    #if TESTING
    own(k)
    #else
    if AVCaptureDevice.authorizationStatus(for: .audio) == .authorized { DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { if self.key === k { self.own(k) } } }        // a tap does not switch the microphone on
    #endif
  }
  private var refusal: String?
  private func own(_ k: Held) {
    guard k.off == nil else { return }
    #if TESTING
    guard let f = ProcessInfo.processInfo.environment["CLAUDIUS_KEY_SOUND"], let file = try? AVAudioFile(forReading: URL(fileURLWithPath: f)) else { refusal = "No test sound."; return }
    var on = true; k.off = { on = false }; let format = file.processingFormat
    Thread.detachNewThread { while on, let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 2205), (try? file.read(into: b, frameCount: 2205)) != nil, b.frameLength > 0 { Thread.sleep(forTimeInterval: Double(b.frameLength) / format.sampleRate); k.add(b) } }
    #else
    let e = AVAudioEngine(); k.off = { if e.isRunning { e.stop() }; _ = refused { e.inputNode.removeTap(onBus: 0) } }
    refusal = Ear.listen(on: e) { [weak k] b in k?.add(b) }
    #endif
  }
  private func tell(_ k: Held, _ more: [String: Any]) { var m = more; m["held"] = true; if k.writes { m["write"] = true }; report(m) }
  // It is held: now it counts.
  func hold() {
    guard let k = key else { return }
    #if !TESTING
    let may = AVCaptureDevice.authorizationStatus(for: .audio)
    if may != .authorized { if may == .notDetermined { AVCaptureDevice.requestAccess(for: .audio) { _ in } }; refusal = may == .notDetermined ? "Allow the microphone, then hold the keys again." : Ear.allow }
    #endif
    lock.lock(); k.counts = true; lock.unlock()
    if on, let h = hearing { if h.rest() { resting = h; text = "" } else { drop() } }
    if refusal == nil { loud = soundIsPlaying(); if loud, hushed == 0, Others.aloud { lower(true) } }
    k.words = { [weak self] t in DispatchQueue.main.async { if let self, self.key === k { self.tell(k, ["text": t]) } } }
    k.piece = { [weak self] d in DispatchQueue.main.async { if let self, self.key === k { self.tell(k, ["piece": Ear.told(d)]) } } }
    tell(k, ["text": ""]); if refusal != nil { return letGo(send: false) }
    k.open(Ear.both)
    meter?.invalidate(); meter = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] t in guard let self, let k = self.key else { return t.invalidate() }; self.report(["level": Double(k.loudness)]) }
  }
  // Held for very long, perhaps by mistake: the microphone stops. What was said is sent when the key is let go.
  func full() { key?.full() }
  func letGo(send: Bool) {
    guard let k = key else { return }; key = nil; let t = now, wrong = refusal, short = t - k.since < 1; refusal = nil
    let over = { [self] in
      lock.lock(); holds.removeAll { $0 === k }; let free = !holds.contains { $0.counts }; lock.unlock()
      if free, let r = resting { resting = nil; if r === hearing { r.wake() } }; k.words = { _ in }; k.piece = nil; lower(false)
    }
    guard send else { k.drop(); over(); if k.counts { var m: [String: Any] = ["text": "", "done": true, "dropped": true]; if let wrong { m["error"] = wrong }; tell(k, m) }; return }
    Task { @MainActor in
      let said = await k.end(); over()
      var m: [String: Any] = ["text": said, "done": true, "after": Int((now - t) * 1000), "loud": loud]; m["words"] = Ear.told(k.details); if said.isEmpty, short { m["dropped"] = true }; if let p = k.problem { m["error"] = p }; tell(k, m)
    }
  }
  // Switched off. What was already said is still sent, unless it is dropped.
  func finish(send keep: Bool) { guard on else { return }; if keep, !ending, let h = hearing { send(h, last: true) } else { end(nil) } }
  private func shut() { round += 1; tick?.invalidate(); tick = nil; if let change { NotificationCenter.default.removeObserver(change) }; change = nil; if engine.isRunning { engine.stop(); _ = refused { engine.inputNode.removeTap(onBus: 0) } }; clean = false; hearing?.close(); hearing = nil; for k in holds where k === key { own(k) } }
  private func end(_ problem: String?, _ said: String = "") {
    guard on else { return }
    on = false; lower(false); shut(); var m: [String: Any] = ["text": said, "done": true, "loud": loud]; if let problem { m["error"] = problem }; report(m)
  }
}
