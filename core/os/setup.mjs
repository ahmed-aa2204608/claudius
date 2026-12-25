// Installs Claudius on Windows, for this user only and without administrator rights. install.mjs calls it.
// The new version is made ready beside the old one. Only when it is complete the running one is closed and the two change places,
// and the old one comes back if anything goes wrong after that. Settings are in another folder and always stay.
// Everything it does to Windows goes through run and get, so that tests can put a stand-in there.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { home as ourHome } from '../place.mjs'
import { load, save } from '../store.mjs'
import { MISSING, claudeCode, knowsUs, old } from './claude.mjs'

export const DRIVER = { version: '0.85.0', from: 'https://github.com/trycua/cua/releases/download/cua-driver-rs-v0.85.0/',
  x64: ['cua-driver-rs-0.85.0-windows-x86_64.zip', '1e351a02c6166c6199ecbf11faf32b44e99482b0cd6d9c1e9f76d5edd39a13bc'], arm64: ['cua-driver-rs-0.85.0-windows-arm64.zip', 'a8d874d09995f4d12ad3dc3dac460925e009ee046bca3b552b604e8c0b404a4a'] }
const PARTS = ['core', 'panel', 'start.mjs', 'launch.mjs', 'install.mjs', 'package.json', 'command.md', 'LICENSE'], MARK = '.claudius-install.json'
const wait = ms => new Promise(r => setTimeout(r, ms)), sum = data => createHash('sha256').update(data).digest('hex'), stop = m => { throw new Error(m) }
const find = (dir, name) => { for (const f of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) { const p = path.join(dir, f.name), hit = f.isDirectory() ? find(p, name) : f.name.toLowerCase() === name ? p : null; if (hit) return hit } return null }
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

export class Setup {
  // from: the folder with the new version. to: where the program goes. menu: the Start menu of this user. skill: the command for Claude Code.
  constructor({ from, env = process.env, node = process.execPath, home = ourHome, user = os.homedir(), local = env.LOCALAPPDATA ?? path.join(user, 'AppData', 'Local'),
    to = path.join(local, 'Programs', 'Claudius'), menu = path.join(env.APPDATA ?? path.join(user, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    skill = path.join(env.CLAUDE_CONFIG_DIR ?? path.join(user, '.claude'), 'skills', 'claudius'), claude = () => claudeCode({ system: 'win32', env, home: user }), patience = 8000,
    run = (file, args, o = {}) => spawnSync(file, args, { encoding: 'utf8', windowsHide: true, ...o, env: { ...env, ...o.env } }), get = u => fetch(u), log = console.log,
    open = exe => { const c = spawn(exe, [], { cwd: path.dirname(exe), env, detached: true, stdio: 'ignore' }); c.on('error', () => {}); c.unref() } }) {
    Object.assign(this, { from, env, node, home, to, claude, patience, run, get, log, skill, open }); this.link = path.join(menu, 'Claudius.lnk'); this.setup = path.join(home, 'setup.json')
    this.fresh = `${to}.new`; this.old = `${to}.old`; this.system = env.SystemRoot ?? 'C:\\Windows'
  }
  get #ours() { return existsSync(path.join(this.to, MARK)) }
  // The two folders beside it are only cleared away when they are ours too, or empty. The mark goes last, so that one that is left half cleared is still known.
  #foreign(l = [this.old, this.fresh]) { return l.find(d => existsSync(d) && !existsSync(path.join(d, MARK)) && readdirSync(d).length) }
  #clear(d) { if (!existsSync(d)) return; const gone = f => rmSync(f, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); if (!lstatSync(d).isSymbolicLink()) for (const f of readdirSync(d).filter(f => f !== MARK)) gone(path.join(d, f)); gone(d) }
  #sys(...p) { return path.win32.join(this.system, 'System32', ...p) }
  // Values go along in the environment and never inside the command, so that no sign in a path can change its meaning.
  #powershell(text, values = {}) { return this.run(this.#sys('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', text], { env: values }) }

  async install() {
    if (path.resolve(this.from) === path.resolve(this.to)) stop('Run the installer from the source folder, not from the installed copy.')
    const other = this.#foreign(); if (other) stop(`There is already something else at ${other}. Nothing was changed.`)
    if (existsSync(this.old) && !existsSync(this.to)) renameSync(this.old, this.to)        // it was cut off in the middle last time
    if (existsSync(this.to) && !this.#ours) stop(`There is already something else at ${this.to}. Nothing was changed.`)
    const code = this.claude(); if (!code) stop(`${MISSING} Then run this again. Nothing was changed.`)
    const help = this.run(code.file, [...code.first, '--help']); if (!help.error && !help.status && !knowsUs(String(help.stdout ?? ''))) stop(`${old('win32')} Then run this again. Nothing was changed.`)
    let was = false        // was it open? Then the new one is opened again
    try {
      this.#clear(this.fresh); mkdirSync(this.fresh, { recursive: true }); writeFileSync(path.join(this.fresh, MARK), '{}')
      for (const p of PARTS) if (existsSync(path.join(this.from, p))) cpSync(path.join(this.from, p), path.join(this.fresh, p), { recursive: true, preserveTimestamps: true })
      this.#shell(); await this.#driver()
      writeFileSync(path.join(this.fresh, MARK), JSON.stringify({ installed: new Date().toISOString(), version: JSON.parse(readFileSync(path.join(this.from, 'package.json'), 'utf8')).version, driver: DRIVER.version }))
      const run = load(path.join(this.home, 'running.json')); if (existsSync(this.to)) { was = !!run?.pid && alive(run.pid); await this.#close() }
    } catch (e) { rmSync(this.fresh, { recursive: true, force: true }); throw new Error(`${e.message} ${this.#ours ? 'The version you have was not changed.' : 'Nothing was installed.'}`) }
    await this.#swap(code)
    this.#command(); const linked = this.#shortcut(); if (was) this.open(path.join(this.to, 'win', 'app', 'Claudius.exe'))
    this.log(was ? 'Installed, and Claudius is open again.' : linked ? 'Installed. Open Claudius from the Start menu, or type /claudius in Claude Code.' : `Installed, but the entry in the Start menu could not be made. Open ${path.join(this.to, 'win', 'app', 'Claudius.exe')}, or type /claudius in Claude Code.`)
  }

  // The bar: a finished one is taken, otherwise it is built here.
  #shell() {
    const ready = path.join(this.from, 'win', 'app'), out = path.join(this.fresh, 'win', 'app')
    if (existsSync(path.join(ready, 'Claudius.exe'))) return cpSync(ready, out, { recursive: true, preserveTimestamps: true })
    const source = path.join(this.from, 'win'); if (!existsSync(source) || !readdirSync(source).some(f => f.endsWith('.csproj'))) stop('The bar for Windows is missing: there is neither win\\app\\Claudius.exe nor its source.')
    const v = this.run('dotnet', ['--version']); if (v.error || v.status) stop('The bar has to be built, and for that the .NET SDK is needed, which was not found. Install it from https://dotnet.microsoft.com/download, then run this again.')
    this.log('Building the bar. This can take a few minutes.')
    const r = this.run('dotnet', ['publish', path.join(this.from, 'win'), '-c', 'Release', '-o', out, '--nologo', '-v', 'q'])
    if (r.error || r.status || !existsSync(path.join(out, 'Claudius.exe'))) stop(`The bar could not be built. ${String(r.error?.message ?? `${r.stdout ?? ''}\n${r.stderr ?? ''}`).trim().split('\n').slice(-3).join(' ')}`)
  }

  // The screen driver, in driver/win. One that is there already is used again when it is unchanged. Its checksum is written beside it, and
  // Claudius compares that at each start.
  async #driver() {
    const out = path.join(this.fresh, 'driver', 'win'), exe = path.join(out, 'cua-driver.exe'), note = 'cua-driver.sha256'
    const whole = d => { try { return sum(readFileSync(path.join(d, 'cua-driver.exe'))) === readFileSync(path.join(d, note), 'utf8').trim().split(/\s/)[0].toLowerCase() } catch { return false } }
    const same = load(path.join(this.to, MARK))?.driver === DRIVER.version, had = [path.join(this.from, 'driver', 'win'), ...(same ? [path.join(this.to, 'driver', 'win')] : [])].find(whole)
    if (had) cpSync(had, out, { recursive: true, preserveTimestamps: true })
    else {
      const chip = /arm/i.test(`${this.env.PROCESSOR_ARCHITEW6432 ?? ''} ${this.env.PROCESSOR_ARCHITECTURE ?? ''}`) ? 'arm64' : 'x64', [name, hash] = DRIVER[chip]; this.log(`Fetching the screen driver (about 33 MB): ${name}`)
      let data; try { const r = await this.get(DRIVER.from + name); if (!r.ok) throw new Error(String(r.status)); data = Buffer.from(await r.arrayBuffer()) } catch (e) { stop(`The screen driver could not be fetched: ${e.message}.`) }
      if (sum(data) !== hash) stop('The checksum of the screen driver is different from the published one, so it was thrown away.')
      const box = path.join(this.fresh, 'unpack'), zip = path.join(this.fresh, 'driver.zip'); mkdirSync(box); writeFileSync(zip, data)
      const r = this.run(this.#sys('tar.exe'), ['-xf', zip, '-C', box]), got = find(box, 'cua-driver.exe'); if (r.error || r.status || !got) stop('The screen driver could not be unpacked.')
      cpSync(path.dirname(got), out, { recursive: true }); rmSync(box, { recursive: true, force: true }); rmSync(zip, { force: true })
    }
    const s = String(this.#powershell('$s = Get-AuthenticodeSignature -LiteralPath $env:CLAUDIUS_FILE; "$($s.Status)|$($s.SignerCertificate.Subject)"', { CLAUDIUS_FILE: exe }).stdout ?? '').trim()
    if (!s.startsWith('Valid|')) stop(`The screen driver is not validly signed (${s.split('|')[0] || 'no answer'}), so it is not used.`)
    if (!/(?:^Valid\||, )(?:CN|O)=(?:"Cua AI, Inc\."|Cua AI, Inc\.)(?=,|$)/.test(s)) stop('The screen driver is signed by somebody else than its makers, so it is not used.')
    this.signer = s.slice(6); writeFileSync(path.join(out, note), `${sum(readFileSync(exe))}\n`)
  }

  // Closes a running Claudius the polite way: the bar, then the service through /quit. Nobody is ended by force, because it may be at work.
  async #close(where = this.to) {
    const run = load(path.join(this.home, 'running.json')), launch = path.join(where, 'launch.mjs'), bar = path.join(where, 'win', 'app', 'Claudius.exe')
    if (existsSync(bar)) this.run(bar, ['quit'], { timeout: 10000 })        // first, because the bar would start a service that is gone anew
    if (existsSync(launch)) this.run(this.node, [launch, 'stop'], { timeout: 20000 })
    if (run?.pid && existsSync(path.join(this.home, 'running.json')) && alive(run.pid)) stop('Claudius is still running and did not close. Close it from its icon beside the clock, then run this again.')
  }
  // A program that has just ended can hold its folder for a moment.
  async #move(a, b) { for (const end = Date.now() + this.patience; ; await wait(250)) try { return renameSync(a, b) } catch (e) { if (!['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(e.code) || Date.now() > end) throw e } }

  async #swap(code) {
    const kept = existsSync(this.setup) ? readFileSync(this.setup, 'utf8') : null; let away = false
    try {
      this.#clear(this.old); if (existsSync(this.to)) { await this.#move(this.to, this.old); away = true }
      await this.#move(this.fresh, this.to)
      // The bar starts the service with this, as on the Mac. It may not know the PATH of a terminal, so the folders are named.
      const search = [...new Set([code.at, path.dirname(this.node), this.#sys(), this.system, this.#sys('Wbem'), this.#sys('WindowsPowerShell', 'v1.0')].filter(Boolean))].join(';')
      save(this.setup, { node: this.node, launcher: path.join(this.to, 'launch.mjs'), path: search })
    } catch (e) {
      let back = !away; try { if (away) { rmSync(this.to, { recursive: true, force: true }); await this.#move(this.old, this.to); back = true } } catch {}
      try { if (kept === null) rmSync(this.setup, { force: true }); else save(this.setup, kept) } catch {}
      try { rmSync(this.fresh, { recursive: true, force: true }) } catch {}
      throw new Error(`The new version could not be put in its place: ${e.message}. ${away ? back ? 'The old one is back.' : `The old one is at ${this.old}. Run this again to put it back.` : this.#ours ? 'The version you have was not changed.' : 'Nothing was installed.'}`)
    }
    try { this.#clear(this.old) } catch {}        // goes with the next update otherwise
  }

  // /claudius in Claude Code. Somebody else's command of that name stays.
  #command() {
    const mark = path.join(this.skill, MARK), text = path.join(this.from, 'command.md'); if (!existsSync(text) || existsSync(this.skill) && !existsSync(mark)) return
    try { mkdirSync(this.skill, { recursive: true }); writeFileSync(mark, '{}'); writeFileSync(path.join(this.skill, 'SKILL.md'), readFileSync(text, 'utf8').replaceAll('${CLAUDE_SKILL_DIR}/app', () => this.to.replaceAll('\\', '/'))) } catch (e) { this.log(`The command /claudius could not be added: ${e.message}`) }
  }
  #shortcut() {
    mkdirSync(path.dirname(this.link), { recursive: true }); const exe = path.join(this.to, 'win', 'app', 'Claudius.exe')
    const r = this.#powershell('$ErrorActionPreference = "Stop"; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:CLAUDIUS_LINK); $s.TargetPath = $env:CLAUDIUS_EXE; $s.WorkingDirectory = $env:CLAUDIUS_DIR; $s.Description = "Claudius"; $s.Save()', { CLAUDIUS_LINK: this.link, CLAUDIUS_EXE: exe, CLAUDIUS_DIR: path.dirname(exe) })
    return !r.error && !r.status && existsSync(this.link)
  }

  async remove() {
    if (existsSync(this.to) && !this.#ours) stop(`What is at ${this.to} was not put there by Claudius. Nothing was changed.`)
    const gone = d => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    if (existsSync(this.to)) {
      await this.#close(); for (const f of readdirSync(this.to).filter(f => f !== MARK)) gone(path.join(this.to, f))        // the mark goes last, so that this can be run again if it breaks off
      gone(path.join(this.to, MARK)); try { gone(this.to) } catch {}        // the empty folder stays when a terminal stands in it
    }
    for (const d of [this.old, this.fresh]) if (!this.#foreign([d])) this.#clear(d)
    rmSync(this.link, { force: true }); rmSync(this.setup, { force: true }); if (existsSync(path.join(this.skill, MARK))) rmSync(this.skill, { recursive: true, force: true })
    // The switch “Open at sign-in” writes this entry. Without it there is nothing to take away, and the error is of no interest.
    this.run(this.#sys('reg.exe'), ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'Claudius', '/f'])
    this.log(`Claudius was removed. Your settings are still in ${this.home}.`)
  }
}
