// Starts the bundled cua-driver privately and talks to it over MCP.
// Usage statistics and update checks are off every time it starts.
import { execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const QUIET = { DO_NOT_TRACK: '1', CUA_DRIVER_RS_TELEMETRY_ENABLED: '0', CUA_TELEMETRY: '0', CUA_DRIVER_RS_UPDATE_CHECK: 'false', CUA_DRIVER_DISABLE_RUN_SCRIPT: '1' }
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'driver', 'CuaDriver.app')
const wait = ms => new Promise(r => setTimeout(r, ms))

// If Claudius was cut off suddenly, its screen helper can be left running.
// Closes only helpers whose own Claudius is gone, found by their private folder.
export function sweep() {
  if (process.platform !== 'darwin') return 0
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

export class ScreenDriver {
  #next = 1
  #waiting = new Map()

  async start() {
    if (process.platform !== 'darwin') throw new Error('Real screen control is only set up for macOS so far. Start with --practice instead.')
    if (!existsSync(APP)) throw new Error('The screen driver is missing from the driver folder.')
    await run('codesign', ['--verify', '--deep', '--strict', '-R=anchor apple generic and certificate leaf[subject.OU] = "YCK386LBJ7"', APP])
    sweep()
    this.dir = mkdtempSync('/tmp/claudius-')          // short path: sockets have a length limit
    writeFileSync(path.join(this.dir, 'owner'), String(process.pid))
    await this.#connect()
  }

  // Opening the app itself lets macOS tie the permissions to its signature.
  #open(name, ...extra) {
    const env = Object.entries(QUIET).flatMap(([k, v]) => ['--env', `${k}=${v}`])
    return run('open', ['-n', '-g', '-a', APP, ...env, '--args', 'serve', '--socket', path.join(this.dir, `${name}.sock`),
      '--pid-file', path.join(this.dir, `${name}.pid`), '--no-automation-prompts', ...extra])
  }

  // Ends only a copy started above: matched by this run's private folder.
  async #end(name) {
    const { stdout } = await run('pgrep', ['-f', path.join(this.dir, `${name}.sock`)]).catch(() => ({ stdout: '' }))
    for (const pid of stdout.split('\n').map(Number).filter(p => p > 1 && p !== process.pid)) try { process.kill(pid) } catch {}
    for (const end of ['sock', 'sock.lock', 'pid']) rmSync(path.join(this.dir, `${name}.${end}`), { force: true })
  }

  // The driver refuses to raise the macOS prompts when another program asks.
  // It does raise them itself when it starts, so a second copy is opened for that.
  async askMac() { await this.#end('ask'); await this.#open('ask', '--no-overlay') }
  doneAsking() { return this.#end('ask') }

  // macOS gives new permissions only to a freshly started copy.
  async restart() { const old = this.child; this.child = null; old?.stdin.end(); for (const w of this.#waiting.values()) w({ error: { message: 'The screen driver was restarted.' } }); this.#waiting.clear(); await this.#end('d'); await wait(200); await this.#connect() }

  async #connect() {
    const socket = path.join(this.dir, 'd.sock')
    await this.#open('d', '--no-permissions-gate')
    for (let i = 0; !existsSync(socket); i++) { if (i > 80) throw new Error('The screen driver did not start.'); await wait(100) }
    this.child = spawn(path.join(APP, 'Contents/MacOS/cua-driver'), ['mcp', '--socket', socket], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...QUIET } })
    const child = this.child
    child.on('exit', () => { if (this.child && this.child !== child) return; for (const w of this.#waiting.values()) w({ error: { message: 'The screen driver stopped.' } }); this.#waiting.clear() })
    this.child.stdin.on('error', () => {})
    readline.createInterface({ input: this.child.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l) } catch { return }
      this.#waiting.get(m.id)?.(m); this.#waiting.delete(m.id)
    })
    await this.#ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claudius', version: '0.2.0' } })
    this.child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  }

  #ask(method, params) {
    return new Promise(resolve => {
      if (!this.child || this.child.exitCode !== null) return resolve({ error: { message: 'The screen driver is not running.' } })
      const id = this.#next++
      this.#waiting.set(id, resolve)
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  // The driver takes one command at a time and refuses any other meanwhile, so they queue here.
  #tail = Promise.resolve()
  call(name, args = {}) { const job = this.#tail.then(() => this.#send(name, args)); this.#tail = job.catch(() => {}); return job }
  async #send(name, args) {
    const r = await this.#ask('tools/call', { name, arguments: args })
    if (r.error) return { ok: false, text: r.error.message, data: {} }
    const content = r.result.content ?? []
    return { ok: !r.result.isError, data: r.result.structuredContent ?? {},
      text: content.filter(c => c.type === 'text').map(c => c.text).join('\n'), image: content.find(c => c.type === 'image') }
  }

  async permissions() {
    const { data } = await this.call('check_permissions', { prompt: false })
    return { control: !!data.accessibility, see: !!data.screen_recording, typingSecret: !!data.secure_event_input_enabled }
  }

  // Which program hides its key presses now, and the one that started it. Null when that cannot be told.
  async secretBy() {
    try {
      const pid = Number(/kCGSSessionSecureInputPID"\s*=\s*(\d+)/.exec((await run('ioreg', ['-l', '-w', '0', '-d', '1'], { maxBuffer: 1 << 26 })).stdout)?.[1]); if (!pid) return null
      return [pid, Number((await run('ps', ['-o', 'ppid=', '-p', String(pid)]).catch(() => ({ stdout: '' }))).stdout) || 0]
    } catch { return null }
  }

  close() {
    this.child?.stdin.end()
    if (!this.dir) return
    // Matched by this run's private folder, so only the ones started above.
    const { stdout = '' } = spawnSync('pgrep', ['-f', this.dir], { encoding: 'utf8' })
    for (const pid of stdout.split('\n').map(Number).filter(p => p > 1 && p !== process.pid)) try { process.kill(pid) } catch {}
    rmSync(this.dir, { recursive: true, force: true })
  }
}
