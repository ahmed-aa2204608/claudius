// Starts the bundled cua-driver privately and talks to it over MCP.
// Usage statistics and update checks are off every time it starts.
import { execFile, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { helper as windows } from './os/win.mjs'
import { Dialect } from './os/windriver.mjs'

const run = promisify(execFile)
const QUIET = { DO_NOT_TRACK: '1', CUA_DRIVER_RS_TELEMETRY_ENABLED: '0', CUA_TELEMETRY: '0', CUA_DRIVER_RS_UPDATE_CHECK: 'false', CUA_DRIVER_DISABLE_RUN_SCRIPT: '1' }
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'driver', 'CuaDriver.app')
// On Windows the driver is one program. The installer checks where it comes from and writes down its SHA-256 beside it.
const EXE = path.join(path.dirname(APP), 'win', 'cua-driver.exe')
const wait = ms => new Promise(r => setTimeout(r, ms))
const running = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const ended = c => !c || c.exitCode !== null || c.signalCode !== null        // one that was killed has a signal and no exit code
const words = r => (r.result?.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n')
const snapshot = token => String(token).replace(/:[^:]*$/, '')        // the reading of a window that a control's number comes from
const REFUSED = /permissions?[_ ](?:pending|missing|required|denied)|(?:accessibility|screen recording)[^.]{0,40}(?:not (?:been )?(?:granted|allowed|trusted)|required|denied|missing)/i

// If Claudius was cut off suddenly, its screen helper can be left running.
// Closes only helpers whose own Claudius is gone, found by their private folder.
export function sweep({ system = process.platform, temp = os.tmpdir() } = {}) {
  if (system === 'win32') {        // there the driver ends with its Claudius. Only the folder can be left over
    let n = 0; for (const name of readdirSync(temp).filter(n => /^claudius-\w{6}$/.test(n))) { const dir = path.join(temp, name); try { const owner = Number(readFileSync(path.join(dir, 'owner'), 'utf8')); if (owner && !running(owner)) { rmSync(dir, { recursive: true, force: true }); n++ } } catch {} }
    return n
  }
  if (system !== 'darwin') return 0
  let closed = 0
  for (const name of readdirSync('/tmp').filter(n => /^claudius-\w{6}$/.test(n))) {
    const dir = `/tmp/${name}`
    try {
      if (statSync(dir).uid !== process.getuid()) continue
      const owner = Number(readFileSync(path.join(dir, 'owner'), 'utf8'))
      if (!owner) continue
      try { process.kill(owner, 0); continue } catch {}      // still in use
      for (const pid of spawnSync('pgrep', ['-f', dir], { encoding: 'utf8' }).stdout.split('\n').map(Number).filter(p => p > 1 && p !== process.pid)) try { process.kill(pid); closed++ } catch {}
      rmSync(dir, { recursive: true, force: true })
    } catch {}
  }
  return closed
}

// These only look. If the helper dies in the middle of one, it can simply be asked again. Nothing else ever is.
const LOOKS = new Set(['list_apps', 'list_windows', 'get_window_state', 'get_desktop_state', 'get_screen_size', 'get_cursor_position', 'check_permissions'])
// What the go-between says when the helper behind it is gone.
const GONE = /reconnecting to daemon|no cua driver daemon|daemon (?:is not running|endpoint exists but|closed|disconnected|connection ended|lost|control)|waiting for daemon response/i
const BROKE = 'The part of Claudius that works the screen broke off during this step, so it is not known whether the step was done.', AGAIN = 'It runs again now. Look first, and repeat the step only if it was not done.'
const DOWN = 'The part of Claudius that works the screen does not start, so nothing in apps can be seen or pressed now. Do not try to repair it. Tell the user in one sentence to close Claudius and start it again if it does not come back within a minute.'

let made = 0
// Events: 'revived' when the helper was gone and runs again, 'down' when it could not be started, 'refused' when macOS may not allow it any more.
export class ScreenDriver extends EventEmitter {
  #next = 1
  #waiting = new Map()
  #renewing = null; #falls = []; #known = new Set()
  #name = `driver ${++made}`
  constructor({ system = process.platform, exe = EXE, helper = windows } = {}) { super(); Object.assign(this, { system, exe, helper, win: system === 'win32' }); if (this.win) this.dialect = new Dialect() }
  round = 0            // goes up each time the helper is started anew
  limits = { look: 25000, act: 60000 }        // milliseconds without an answer, not counting the time that typing and dragging take by themselves

  async start() {
    if (!['darwin', 'win32'].includes(this.system)) throw new Error('Real screen control is only set up for macOS and Windows so far. Start with --practice instead.')
    await this.verify()
    sweep({ system: this.system })
    this.dir = mkdtempSync(this.win ? path.join(os.tmpdir(), 'claudius-') : '/tmp/claudius-')          // short path: sockets have a length limit
    writeFileSync(path.join(this.dir, 'owner'), String(process.pid))
    await this.#connect(); if (this.win) this.call('list_apps').catch(() => {})        // so that the first look does not have to wait for it
  }

  // The three places that touch the driver app itself. Tests put a stand-in there.
  async verify() {
    if (this.win) {
      if (!existsSync(this.exe)) throw new Error('The screen driver is missing from the driver folder.')
      let want = ''; try { want = /^\ufeff?\s*([0-9a-f]{64})(?![0-9a-f])/i.exec(readFileSync(path.join(path.dirname(this.exe), 'cua-driver.sha256'), 'utf8'))?.[1].toLowerCase() ?? '' } catch {}
      if (!want || createHash('sha256').update(readFileSync(this.exe)).digest('hex') !== want) throw new Error('The screen driver is not the one that was installed, so it is not started. Install Claudius again.')
      return
    }
    if (!existsSync(APP)) throw new Error('The screen driver is missing from the driver folder.')
    await run('codesign', ['--verify', '--deep', '--strict', '-R=anchor apple generic and certificate leaf[subject.OU] = "YCK386LBJ7"', APP])
  }
  // Opening the app itself lets macOS tie the permissions to its signature.
  open(name, ...extra) {
    const env = Object.entries(QUIET).flatMap(([k, v]) => ['--env', `${k}=${v}`])
    return run('open', ['-n', '-g', '-a', APP, ...env, '--args', 'serve', '--socket', path.join(this.dir, `${name}.sock`),
      '--pid-file', path.join(this.dir, `${name}.pid`), '--no-automation-prompts', ...extra])
  }
  // On Windows there is no go-between: the program itself answers, and it ends when its input is closed. Only with --legacy-mcp does it offer
  // the tools used here; without it there are others. Its autostart is never used, because that would run with the highest rights.
  between(socket) { return this.win ? spawn(this.exe, ['mcp', '--legacy-mcp'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: { ...process.env, ...QUIET } }) : spawn(path.join(APP, 'Contents/MacOS/cua-driver'), ['mcp', '--socket', socket], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...QUIET } }) }

  // Ends only a copy started above: matched by this run's private folder. One that hangs does not hear a polite request.
  async #end(name, old) {
    if (this.win) { if (!ended(old)) { old.kill(); for (let i = 0; i < 20 && !ended(old); i++) await wait(25) } return }
    const find = async () => (await run('pgrep', ['-f', path.join(this.dir, `${name}.sock`)]).catch(() => ({ stdout: '' }))).stdout.split('\n').map(Number).filter(p => p > 1 && p !== process.pid), all = await find()
    for (const pid of all) try { process.kill(pid) } catch {}
    for (let i = 0, left = all; left.length && i < 8; i++) { await wait(50); left = left.filter(running); if (i === 7) for (const pid of left) try { process.kill(pid, 'SIGKILL') } catch {} }
    for (const end of ['sock', 'sock.lock', 'pid']) rmSync(path.join(this.dir, `${name}.${end}`), { force: true })
  }

  // The driver refuses to raise the macOS prompts when another program asks.
  // It does raise them itself when it starts, so a second copy is opened for that.
  async askMac() { if (this.win) return; await this.#end('ask'); await this.open('ask', '--no-overlay') }
  doneAsking() { return this.#end('ask') }

  // macOS gives new permissions only to a freshly started copy.
  restart() { return this.#renew() }
  #renew() {
    return this.#renewing ??= (async () => {
      const old = this.child; this.child = null; old?.stdin.end(); this.#drop('The screen driver was restarted.')
      await this.#end('d', old); await wait(100); if (this.closed) throw new Error('Claudius is closing.'); this.round++; this.#known.clear(); this.dialect?.forget(); await this.#connect(); if (this.closed) this.close()
    })().finally(() => { this.#renewing = null })
  }
  // Is it there? If not, it is started once more. A helper that falls again and again is left alone for a while.
  get alive() { return !ended(this.child) && !this.child.killed && (!this.servant || running(this.servant)) }
  async #up() {
    if (this.closed) return false
    if (!this.#renewing) { const now = Date.now(); this.#falls = this.#falls.filter(t => now - t < 60000); if (this.#falls.length >= 5) return false; this.#falls.push(now) }
    try { await this.#renew(); this.emit('revived'); return true } catch (e) { if (!this.closed) this.emit('down', e.message); return false }
  }
  #drop(message, child) { for (const [id, w] of this.#waiting) if (!child || w.child === child) { this.#waiting.delete(id); w.done({ gone: true, error: { message } }) } }

  async #connect() {
    const socket = path.join(this.dir, 'd.sock')
    if (!this.win) await this.open('d', '--no-permissions-gate')
    if (!this.win) for (let i = 0; !existsSync(socket); i++) { if (i > 80) throw new Error('The screen driver did not start.'); await wait(100) }
    const child = this.child = this.between(socket)
    child.on('error', () => this.#drop('The screen driver stopped.', child)); child.on('exit', () => this.#drop('The screen driver stopped.', child))
    child.stdin.on('error', () => {})
    // The driver has to end when Claudius does, but a Word that it opened for the person must not: its children stay out of that.
    if (this.win && child.pid) this.helper.keep(this.#name, 'hold', { pid: child.pid, children: false }).catch(() => {})
    readline.createInterface({ input: child.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l) } catch { return }
      const w = this.#waiting.get(m.id); if (w) { this.#waiting.delete(m.id); w.done(m) }
    })
    const r = await this.#ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claudius', version: '0.2.0' } }, 15000); if (r.gone) throw new Error('The screen driver did not answer.')
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    if (this.win) { this.servant = child.pid ?? null; return }
    try { this.servant = Number(readFileSync(path.join(this.dir, 'd.pid'), 'utf8')) || null } catch { this.servant = null }
  }

  #ask(method, params, limit) {
    return new Promise(resolve => {
      const child = this.child; if (ended(child)) return resolve({ gone: true, error: { message: 'The screen driver is not running.' } })
      const id = this.#next++, late = setTimeout(() => { if (this.#waiting.delete(id)) resolve({ gone: true, late: true, error: { message: 'The screen driver did not answer.' } }) }, limit)
      this.#waiting.set(id, { child, done: r => { clearTimeout(late); resolve(r) } })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  // The driver takes one command at a time and refuses any other meanwhile, so they queue here.
  #tail = Promise.resolve()
  call(name, args = {}) { const job = this.#tail.then(() => this.#send(name, args)); this.#tail = job.catch(() => {}); return job }
  async #send(name, args) {
    const no = (text, more) => ({ ok: false, text, data: {}, ...more }), list = name === 'run_steps', bad = args === null || typeof args !== 'object' || Array.isArray(args) || list && !(Array.isArray(args.steps) && args.steps.every(s => s && typeof s === 'object'))
    if (bad) return no(`Nothing was sent: ${list ? 'steps must be a list of steps' : 'what was given does not have the right form'}.`)
    if (this.dialect && name === 'list_apps') {
      const { fresh, ...rest } = args; args = rest; if (!fresh) { const w = await this.#send('list_windows', {}), apps = w.ok ? this.dialect.quick(w.data.windows) : null; if (apps) return { ok: true, data: { apps }, text: '' } }
    }
    const meant = args; if (this.dialect) { const o = this.dialect.out(name, args); if (o.no) return no(o.no); args = o.args }
    const steps = [args, ...(list ? args.steps : []).map(s => s.args ?? {})]        // elsewhere steps is a number, as the points of a drag
    if (this.#renewing) await this.#renewing.catch(() => {})
    if (!this.alive && !await this.#up()) return no(DOWN)
    // The numbers of the controls belong to the helper that gave them out. A new one could mean something else by the same number.
    if (this.round) for (const t of steps.map(s => s.element_token).filter(Boolean)) if (!this.#known.has(snapshot(t))) return no('This is stale: the window has to be read again first, so nothing was sent.')
    const looks = LOOKS.has(name), limit = looks ? this.limits.look : this.limits.act + steps.reduce((n, s) => n + (Number(s.duration_ms) || 0) + String(s.text ?? s.value ?? '').length * 60, 0)
    const ask = async () => { const r = await this.#ask('tools/call', { name, arguments: args }, limit), said = r.error?.message ?? (r.result?.isError ? words(r) : ''); return r.gone || GONE.test(said.slice(0, 200)) ? null : r }
    const round = this.round; let r = await ask()
    if (!r) {        // it broke off
      if (this.#renewing) await this.#renewing.catch(() => {})
      const up = this.round !== round && this.alive || await this.#up()
      if (!looks) return no(up ? `${BROKE} ${AGAIN}` : `${BROKE} ${DOWN}`, { unknown: true })        // unknown: it may have been done, so no other way may be tried
      if (!up || !(r = await ask())) return no(up ? `The screen could not be read, twice in a row. The app may be busy, or ${this.win ? 'Windows' : 'macOS'} may be asking the user something. Tell them, and look again in a moment.` : DOWN)
    }
    if (r.error) return no(r.error.message)
    const content = r.result.content ?? [], data = r.result.structuredContent ?? {}, text = words(r)
    if (this.round) for (const e of data.elements ?? []) if (e.element_token) this.#known.add(snapshot(e.element_token)); if (this.#known.size > 5000) this.#known = new Set([...this.#known].slice(-2500))
    if (!this.win && r.result.isError && REFUSED.test(text)) this.emit('refused')
    const answer = { ok: !r.result.isError, data, text, image: content.find(c => c.type === 'image') }
    return this.dialect ? this.dialect.back(name, meant, answer, async (tool, more) => { const x = await this.#ask('tools/call', { name: tool, arguments: more }, this.limits.look); return x.gone || x.error || x.result?.isError ? null : x.result?.structuredContent ?? null }) : answer
  }

  async permissions() {
    const { ok, data } = await this.call('check_permissions', { prompt: false })
    // Windows asks for no permission. Whether a password is being typed only the helper can tell. When it does not, it counts as yes.
    if (this.win) { const p = await this.helper.ask('password'); return { control: ok, see: ok, typingSecret: !p.ok || !!p.on } }
    return { control: !!data.accessibility, see: !!data.screen_recording, typingSecret: !!data.secure_event_input_enabled }
  }

  // Which program hides its key presses now, and the one that started it. Null when that cannot be told.
  async secretBy() {
    if (this.win) { const p = await this.helper.ask('password'); return p.ok && p.pid ? [p.pid] : null }
    try {
      const pid = Number(/kCGSSessionSecureInputPID"\s*=\s*(\d+)/.exec((await run('ioreg', ['-l', '-w', '0', '-d', '1'], { maxBuffer: 1 << 26 })).stdout)?.[1]); if (!pid) return null
      return [pid, Number((await run('ps', ['-o', 'ppid=', '-p', String(pid)]).catch(() => ({ stdout: '' }))).stdout) || 0]
    } catch { return null }
  }

  close() {
    this.closed = true; this.child?.stdin.end(); this.#drop('Claudius is closing.')
    if (!this.dir) return
    if (this.win) { this.helper.forget(this.#name); if (!ended(this.child)) this.child.kill(); try { rmSync(this.dir, { recursive: true, force: true }) } catch {} return }
    // Matched by this run's private folder, so only the ones started above. One that hangs is ended for certain.
    const all = () => (spawnSync('pgrep', ['-f', this.dir], { encoding: 'utf8' }).stdout ?? '').split('\n').map(Number).filter(p => p > 1 && p !== process.pid)
    let left = all(); for (const pid of left) try { process.kill(pid) } catch {}
    for (let i = 0; i < 12 && (left = left.filter(running)).length; i++) spawnSync('sleep', ['0.04'])
    for (const pid of left) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(this.dir, { recursive: true, force: true })
  }
}
