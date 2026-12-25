// A window of its own with one file on it that can be dragged away. For test/drop.mjs. Ends when its input ends.
import AppKit

final class Card: NSView, NSDraggingSource {
  let file = URL(fileURLWithPath: CommandLine.arguments[1])
  override var isFlipped: Bool { true }
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func draw(_ r: NSRect) { NSColor.white.setFill(); bounds.fill(); NSColor.systemTeal.setFill(); chip.fill(); (file.lastPathComponent as NSString).draw(at: NSPoint(x: chip.minX + 8, y: chip.minY + 30), withAttributes: nil) }
  let chip = NSRect(x: 60, y: 560, width: 120, height: 80); var going = false
  override func mouseDown(with e: NSEvent) { going = false; print("down") }
  override func mouseDragged(with e: NSEvent) {
    guard !going, chip.contains(convert(e.locationInWindow, from: nil)) else { return }; going = true; print("dragging")
    let i = NSDraggingItem(pasteboardWriter: file as NSURL); i.setDraggingFrame(chip, contents: NSWorkspace.shared.icon(forFile: file.path)); beginDraggingSession(with: [i], event: e, source: self)
  }
  func draggingSession(_ s: NSDraggingSession, sourceOperationMaskFor c: NSDraggingContext) -> NSDragOperation { .copy }
  func draggingSession(_ s: NSDraggingSession, endedAt p: NSPoint, operation o: NSDragOperation) { print("ended \(o.rawValue)") }
}
setvbuf(stdout, nil, _IONBF, 0)
let app = NSApplication.shared; app.setActivationPolicy(.accessory); let v = NSScreen.screens[0].visibleFrame
let w = NSWindow(contentRect: NSRect(x: v.midX - 450, y: v.maxY - 730, width: 900, height: 700), styleMask: [.titled], backing: .buffered, defer: false); w.title = "Drag test"; w.contentView = Card(); w.orderFrontRegardless()
print("window \(w.windowNumber) pid \(getpid()) high \(Int(w.frame.height)) top \(Int(NSScreen.screens[0].frame.maxY - w.frame.maxY)) left \(Int(w.frame.minX))")
Thread.detachNewThread { while readLine() != nil {}; exit(0) }
app.run()
