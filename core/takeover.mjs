// Notices when the person starts using the app Claudius is working in.
// Clicks, keys and scrolling count. Just moving the pointer does not. For apps that
// take nothing else, Claudius uses the real pointer itself; start.mjs leaves that out.
// Reads only how long ago the mouse or keyboard was used and which app is in
// front. It never sees what is typed.
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import { helper as windows } from './os/win.mjs'
import { idOf } from './os/windriver.mjs'

const WATCH = `ObjC.import('AppKit'); ObjC.import('CoreGraphics')
const out = $.NSFileHandle.fileHandleWithStandardOutput
const say = s => out.writeData($(s + '\\n').dataUsingEncoding(4))
let last = 0
for (;;) {
  $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.06))
  const idle = Math.min(...[1, 3, 6, 10, 22, 25].map(t => $.CGEventSourceSecondsSinceLastEventType(1, t)))
  const app = $.NSWorkspace.sharedWorkspace.frontmostApplication
  const now = Date.now()
  if (idle < 0.12) say('used ' + ObjC.unwrap(app.bundleIdentifier) + ' ' + app.processIdentifier)
  else if (now - last > 2000) { say('idle'); last = now }
}`

// Decides whether a click or key press means "I am taking over this app".
// Using Claudius's own bar never does, even when that app is in front.
export class Attention {
  constructor({ grace = 500, delay = 120 } = {}) { Object.assign(this, { grace, delay, here: false, last: -Infinity }) }
  bar(on) { this.here = on; this.last = Date.now() }
  get elsewhere() { return !this.here && Date.now() - this.last > this.grace }
  used(stillTrue, takeOver) {
    if (!stillTrue() || !this.elsewhere) return
    setTimeout(() => { if (stillTrue() && this.elsewhere) takeOver() }, this.delay)     // the bar may be about to say it was the one being used
  }
}

export class TakeoverWatch {
  constructor(onUse, { system = process.platform, helper = windows } = {}) { Object.assign(this, { onUse, system, helper }) }
  start() {
    if (this.system === 'win32') { this.heard = m => this.onUse(idOf(m.pid, m.exe), Number(m.pid)); this.helper.on('used', this.heard); this.helper.keep('watch', 'watch', { on: true }); return }
    if (this.system !== 'darwin') return
    this.child = spawn('osascript', ['-l', 'JavaScript', '-e', WATCH], { stdio: ['ignore', 'pipe', 'ignore'] })
    this.child.on('error', () => {})
    readline.createInterface({ input: this.child.stdout }).on('line', l => { if (l.startsWith('used ')) { const [, id, pid] = l.split(' '); this.onUse(id, Number(pid)) } })
  }
  close() { this.child?.kill(); if (this.heard) { this.helper.off('used', this.heard); this.helper.forget('watch') } }
}
