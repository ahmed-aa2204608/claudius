// Questions to Windows. JavaScript cannot see what app is in front, or who has a file open, so on Windows the shell program
// (win/, Claudius.exe) answers such things. It runs as a helper: one line of JSON for each question, one for each answer.
// When it is not there, every question gets { ok: false }, and each place that asks has to stay on the safe side by itself.
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

export const isWindows = process.platform === 'win32'
export const shell = () => process.env.CLAUDIUS_SHELL ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'win', 'app', 'Claudius.exe')
const ended = c => !c || c.exitCode !== null || c.signalCode !== null

// Events: 'used' { pid, exe } when the person clicks, types or scrolls.
export class Helper extends EventEmitter {
  #next = 1; #waiting = new Map(); #falls = []; #asked = new Map()
  constructor({ command = () => [shell(), ['helper']], there = () => existsSync(shell()) } = {}) { super(); Object.assign(this, { command, there }) }
  get up() { return !ended(this.child) }
  #start() {
    if (this.up) return true
    const now = Date.now(); this.#falls = this.#falls.filter(t => now - t < 60000); if (this.closed || !this.there() || this.#falls.length >= 5) return false
    this.#falls.push(now); const [file, args] = this.command(), child = this.child = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    child.unref(); child.stdin.unref?.(); child.stdout.unref?.()        // a test, or the starter, may end although the helper is still there: it ends by itself then
    const gone = () => { for (const [id, w] of this.#waiting) if (w.child === child) { this.#waiting.delete(id); w.done({ ok: false, why: 'The helper stopped.' }) } }
    child.on('error', gone); child.on('exit', gone); child.stdin.on('error', () => {})
    readline.createInterface({ input: child.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l) } catch { return }
      if (m.event) return this.emit(String(m.event), m)
      const w = this.#waiting.get(m.id); if (w) { this.#waiting.delete(m.id); w.done(m) }
    })
    // What has to go on for as long as Claudius runs is asked for once more after a new start: the watch, and the programs that must end with us.
    for (const [ask, args] of this.#asked.values()) child.stdin.write(JSON.stringify({ id: this.#next++, ask, ...args }) + '\n')
    return true
  }
  ask(ask, args = {}, ms = 4000) {        // id is the number of the question, so no argument may be called that
    if (!this.#start()) return Promise.resolve({ ok: false, why: 'The Windows helper is not there.' })
    return new Promise(done => {
      const id = this.#next++, child = this.child, late = setTimeout(() => { if (this.#waiting.delete(id)) done({ ok: false, late: true, why: 'Windows did not answer.' }) }, ms)
      this.#waiting.set(id, { child, done: r => { clearTimeout(late); done(r) } }); child.stdin.write(JSON.stringify({ ...args, id, ask }) + '\n')
    })
  }
  // As ask, and again whenever the helper had to be started anew. name: what it replaces when it is asked a second time.
  keep(name, ask, args = {}) { const r = this.ask(ask, args); this.#asked.set(name, [ask, args]); return r }        // asked first, so that a helper that starts just now does not hear it twice
  forget(name) { this.#asked.delete(name) }
  close() { this.closed = true; this.child?.stdin.end(); this.#asked.clear() }
}
export const helper = new Helper()
