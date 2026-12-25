// Runs a small program that Claude wrote, so that a hundred steps need one answer
// from Claude and not a hundred. The program sits in a separate, locked process
// (see sandbox.mjs). Everything it wants to do comes back here as a request.
import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const ROOM = fileURLToPath(new URL('./sandbox.mjs', import.meta.url))
// Two walls: Node's own limits, and on a Mac the system's: no network, no writing, no other programs, none of your files.
function command() {
  const node = realpathSync(process.execPath), room = realpathSync(ROOM), args = ['--permission', `--allow-fs-read=${room}`, '--max-old-space-size=256', room]
  if (process.platform !== 'darwin') return [node, args]
  const q = s => JSON.stringify(s), home = realpathSync(os.homedir()), up = p => { const l = []; for (let d = path.dirname(p); d !== '/'; d = path.dirname(d)) l.push(`(literal ${q(d)})`); return l.join(' ') }
  return ['/usr/bin/sandbox-exec', ['-p', `(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny process-exec*)(allow process-exec* (literal ${q(node)}))(deny file-read* (subpath ${q(home)}))(allow file-read* (subpath ${q(path.dirname(path.dirname(node)))}) (literal ${q(room)}))(allow file-read-metadata ${up(room)} ${up(node)})(allow file-write* (literal "/dev/null") (literal "/dev/dtracehelper"))`, node, ...args]]
}

// On Windows there is no second wall, and Node says itself that its own is none against a program that means harm. So there they do not run.
export const OFF = 'Small programs cannot run on Windows, because nothing there would keep them away from the files and the network. Do the steps one by one with your other tools.'
// api: what the program may ask for, by name. moved: has anything on the page changed since this was last asked? ready: waits while paused; false once the work must end.
export async function runProgram({ code, memory = {}, data = {}, seconds = 120, api, ready, moved = async () => false, say = () => {}, system = process.platform }) {
  if (system === 'win32') return { status: 'failed', error: OFF, steps: 0, seconds: 0, memory }
  const [file, args] = command(), child = spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'], env: {}, cwd: '/' }), t0 = Date.now()
  // The same press again and again while all that the program looks at stays as it is: its plan may be wrong, and it would never
  // notice. But perhaps it only looks for an error. So then the page itself is compared, twice.
  const stuck = { step: '', same: 0, looks: new Map(), since: Date.now(), asked: false }, PRESS = ['key', 'click', 'type', 'drag', 'path', 'scroll', 'hover']
  const idle = async (call, args, result) => {
    const a = JSON.stringify([call, args])
    if (PRESS.includes(call)) { if (a !== stuck.step) Object.assign(stuck, { step: a, same: 0, since: Date.now(), asked: false }); stuck.same++; return false }
    if (call !== 'read' && call !== 'cells') return false
    const now = JSON.stringify(result); if (stuck.looks.get(a) !== now) { if (stuck.looks.size > 40) stuck.looks.clear(); stuck.looks.set(a, now); stuck.same = 0; stuck.since = Date.now(); stuck.asked = false }
    if (!stuck.asked) { if (stuck.same >= 4) { stuck.asked = true; stuck.since = Date.now(); stuck.same = 0; await moved() } return false }
    if (stuck.same < 12 || Date.now() - stuck.since < 5000) return false
    if (await moved()) { stuck.same = 0; stuck.since = Date.now(); return false } return true
  }
  let steps = 0, bad = 0, over = false, errors = '', lasting = memory
  child.stdin.on('error', () => {}); child.stderr.on('data', d => { errors = (errors + d).slice(-600) })
  const send = m => { if (!over) child.stdin.write(JSON.stringify(m) + '\n') }
  return new Promise(resolve => {
    const end = r => { if (over) return; over = true; clearInterval(tick); child.kill('SIGKILL'); resolve({ ...r, steps, seconds: (Date.now() - t0) / 1000, memory: lasting }) }
    const tick = setInterval(async () => { if (Date.now() - t0 > seconds * 1000) end({ status: 'time_up' }); else if (!await ready()) end({ status: 'cut' }) }, 100)
    child.on('error', e => end({ status: 'failed', error: `Programs cannot run here: ${e.message}` }))
    child.on('exit', c => end({ status: 'failed', error: errors.includes('heap') ? 'The program used too much memory.' : `The program could not run (${c}). ${errors.split('\n').find(l => /error|denied|not permitted/i.test(l)) ?? ''}`.trim() }))
    readline.createInterface({ input: child.stdout }).on('line', async line => {
      let m; try { m = JSON.parse(line) } catch { return }
      if (over) return
      if (m.say !== undefined) return say(String(m.say).slice(0, 120))
      if (m.memory && JSON.stringify(m.memory).length < 100000) lasting = m.memory
      if ('done' in m) return end({ status: 'done', value: m.done })
      if ('failed' in m) { const row = /program:(\d+)/.exec(m.at)?.[1]; return end({ status: 'failed', error: `${m.failed}${row ? ` (line ${row})` : ''}` }) }
      if (!Object.hasOwn(api, m.call)) return send({ id: m.id, error: `There is no ${m.call}.` })
      if (!await ready()) return end({ status: 'cut' })
      try { const result = await api[m.call](...(Array.isArray(m.args) ? m.args : [])); bad = 0; if (PRESS.includes(m.call)) steps++; if (await idle(m.call, m.args, result)) return end({ status: 'failed', error: `The same step, ${m.call === 'read' || m.call === 'cells' ? stuck.step.slice(1, 80).replace(/\]$/, '') : m.call}, was done ${stuck.same} times in a row, and nothing on the page changed. Look at a picture: that step may do nothing here, or the program reads the page in a wrong way.` }); send({ id: m.id, result: result ?? null }) }
      catch (e) { if (++bad >= 25) return end({ status: 'failed', error: `It kept failing: ${e.message}` }); send({ id: m.id, error: e.message }) }
    })
    send({ code: String(code), memory, data })
  })
}
