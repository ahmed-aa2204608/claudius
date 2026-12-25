// A window of our own for test/field.mjs: a line, a password field, a large field. Writes what is in them to a file. Of the clipboard only how often it changed.
import AppKit
let out = CommandLine.arguments[1], start = CommandLine.arguments.count > 2 ? CommandLine.arguments[2] : "line"
let app = NSApplication.shared; app.setActivationPolicy(CommandLine.arguments.count > 3 ? .regular : .accessory)
let w = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 420, height: 300), styleMask: [.titled, .closable], backing: .buffered, defer: false); w.title = "Claudius typing test"
let line = NSTextField(frame: NSRect(x: 20, y: 250, width: 380, height: 24)), secret = NSSecureTextField(frame: NSRect(x: 20, y: 210, width: 380, height: 24)), scroll = NSTextView.scrollableTextView(); scroll.frame = NSRect(x: 20, y: 20, width: 380, height: 170); let area = scroll.documentView as! NSTextView
line.setAccessibilityLabel("Name"); secret.setAccessibilityLabel("Secret"); area.setAccessibilityLabel("Notes"); area.string = "Dear all, thanks."; line.stringValue = "before after"
for v in [line, secret, scroll] { w.contentView!.addSubview(v) }
var returns = 0; class T: NSObject { @objc func go() { returns += 1 } }; let t = T(); line.target = t; line.action = #selector(T.go)
func focus(_ s: String) { if s == "none" { w.makeFirstResponder(nil) } else { let v: NSView = s == "secret" ? secret : s == "area" ? area : line; w.makeFirstResponder(v); if s == "line" { line.currentEditor()?.selectedRange = NSRange(location: 6, length: 0) }; if s == "area" { area.setSelectedRange(NSRange(location: 9, length: 0)) } } }
if CommandLine.arguments.count > 3 { w.makeKeyAndOrderFront(nil); app.activate() } else { w.orderFrontRegardless() }        // a third word: in front of everything
DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { focus(start) }
Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in let d: [String: Any] = ["line": line.stringValue, "secret": secret.stringValue, "area": area.string, "returns": returns, "front": app.isActive, "clips": NSPasteboard.general.changeCount]; try? JSONSerialization.data(withJSONObject: d).write(to: URL(fileURLWithPath: out)) }
Thread.detachNewThread { while let l = readLine() { DispatchQueue.main.async { focus(l) } }; DispatchQueue.main.async { app.terminate(nil) } }
app.run()
