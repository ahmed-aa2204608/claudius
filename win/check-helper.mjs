// Asks Claudius.exe helper every question once and checks the answers. Changes nothing outside a folder of its own:
// the loudness is only read, nothing is opened in a browser, and launch and hold use programs that this script starts.
// Usage: node win/check-helper.mjs [path to Claudius.exe]
import { spawn, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, openSync, closeSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), exe = path.resolve(process.argv[2] ?? path.join(here, 'app', 'Claudius.exe'))
const dir = mkdtempSync(path.join(process.env.CLAUDIUS_HOME ?? os.tmpdir(), 'helper-check-')), wait = ms => new Promise(r => setTimeout(r, ms))
let failed = 0; const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }

function helper() {
  const child = spawn(exe, ['helper'], { stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map(), events = []; let next = 1
  readline.createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); if (m.event) events.push(m); else if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id) } })
  const ask = (ask, more = {}, limit = 20000) => new Promise((res, rej) => { const id = next++, t = setTimeout(() => rej(new Error(`${ask}: no answer`)), limit); waiting.set(id, m => { clearTimeout(t); res(m) }); child.stdin.write(JSON.stringify({ id, ask, ...more }) + '\n') })
  return { child, ask, events, end: () => new Promise(r => { child.on('exit', r); child.stdin.end() }) }
}

const h = helper(), t0 = Date.now()
let r = await h.ask('idle'); check('idle', r.ok && Number.isFinite(r.ms) && r.ms >= 0, `ms ${r.ms}, first answer after ${Date.now() - t0} ms`)
r = await h.ask('front'); check('front', r.ok && r.pid > 0 && typeof r.exe === 'string' && 'title' in r, `exe ${r.exe}`)
r = await h.ask('age', { pid: process.pid }); check('age', r.ok && r.ms > 0 && r.ms < 10 * 60000, `ms ${r.ms}`)
r = await h.ask('age', { pid: 999999 }); check('age of nobody is refused', !r.ok && r.why, r.why)
r = await h.ask('password'); check('password', r.ok && typeof r.on === 'boolean', `on ${r.on}`)
r = await h.ask('places'); check('places', r.ok && ['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'].every(k => typeof r[k] === 'string' && existsSync(r[k])) && Array.isArray(r.onedrive), `onedrive ${r.onedrive?.length}`)
r = await h.ask('browser'); check('browser', r.ok && r.exe?.endsWith('.exe') && existsSync(r.path), `${r.name} (${r.exe})`)
let t = Date.now(); r = await h.ask('apps', {}, 60000); check('apps', r.ok && r.list.length > 10 && r.list.every(a => a.name && a.id), `${r.list?.length} apps, ${r.list?.filter(a => a.path).length} with a path, ${Date.now() - t} ms`)
check('apps finds Word when it is installed', !existsSync('C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE') || r.list.some(a => /winword/i.test(a.id) || /^word$/i.test(a.name)))
r = await h.ask('running'); check('running', r.ok && r.list.length > 0 && r.list.every(p => p.pid && 'exe' in p && 'name' in p && !('title' in p)), `${r.list?.length} programs with a window`)
r = await h.ask('volume'); check('volume, only read', r.ok && r.level >= 0 && r.level <= 100 && typeof r.mute === 'boolean', `level ${r.level}, mute ${r.mute}`)
r = await h.ask('open', { url: 'file:///C:/Windows/win.ini' }); check('open refuses file:', !r.ok, r.why)
r = await h.ask('open', { url: 'javascript:alert(1)' }); check('open refuses javascript:', !r.ok, r.why)
r = await h.ask('nonsense'); check('an unknown question is refused', !r.ok && /unknown/.test(r.why), r.why)
h.child.stdin.write('not json\n'); await wait(200)

// A port that this script listens on.
const server = http.createServer((_, res) => res.end()); await new Promise(res => server.listen(0, '127.0.0.1', res))
r = await h.ask('port', { port: server.address().port }); check('port', r.ok && r.pid === process.pid && /node/i.test(r.exe), `pid ${r.pid} ${r.exe}`); server.close()
r = await h.ask('port', { port: 1 }); check('port where nobody listens is refused', !r.ok, r.why)

// A file that this script holds open.
const held = path.join(dir, 'held.txt'); writeFileSync(held, 'x'); const fd = openSync(held, 'r+')
r = await h.ask('holders', { path: held }); check('holders', r.ok && r.list.some(p => p.pid === process.pid), JSON.stringify(r.list)); closeSync(fd)
r = await h.ask('holders', { path: held }); check('holders after closing', r.ok && !r.list.some(p => p.pid === process.pid))

// Shrinking a picture.
for (const kind of ['png', 'jpeg']) { const to = path.join(dir, `small.${kind}`); r = await h.ask('shrink', { from: path.join(here, '..', 'mac', 'icon-512.png'), to, width: 200, kind, quality: 70 }); check(`shrink to ${kind}`, r.ok && r.w === 200 && r.h === 200 && existsSync(to), `${r.w}x${r.h}, ${existsSync(to) ? readFileSync(to).length : 0} bytes`) }

// Replacing a file keeps its place and its permissions.
const at = path.join(dir, 'at.txt'), from = path.join(dir, 'from.txt'); writeFileSync(at, 'old'); writeFileSync(from, 'new')
// The owner and the entries count. ReplaceFile may mark the list as inherited automatically ("AI"), which changes no permission.
const acl = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Acl -LiteralPath '${at}').Sddl`], { encoding: 'utf8' }).trim().replace(/D:[A-Z]*\(/, 'D:('), before = acl()
r = await h.ask('replace', { at, from }); check('replace', r.ok && readFileSync(at, 'utf8') === 'new' && !existsSync(from) && acl() === before, r.why ?? '')

// launch: this shell itself, which then must be ended with "quit". hold: a program that ends when the helper ends.
r = await h.ask('launch', { path: exe }); check('launch by path', r.ok, `pid ${r.pid}`); await wait(1500)
const running = () => { if (!r.pid) return false; try { process.kill(r.pid, 0); return true } catch { return false } }
const launched = r.pid; check('the launched shell runs', running())
try { execFileSync(exe, ['quit']) } catch { } await wait(1500); r = { pid: launched }; check('"quit" ends it', !running())
r = await h.ask('launch', { path: path.join(dir, 'nothing.exe') }); check('launch of nothing is refused', !r.ok, r.why)
r = await h.ask('launch', {}); check('launch without app or path is refused', !r.ok, r.why)
const sleeper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: true }); await wait(300)
r = await h.ask('hold', { pid: sleeper.pid, children: false }); check('hold', r.ok, r.why ?? '')
r = await h.ask('watch', { on: true }); check('watch on', r.ok && r.on === true)
r = await h.ask('watch', { on: false }); check('watch off', r.ok && r.on === false)
const at2 = Date.now(); await h.end(); check('it ends when stdin closes', true, `${Date.now() - at2} ms`)
await wait(800); let alive = true; try { process.kill(sleeper.pid, 0) } catch { alive = false } check('a held program ends with the helper', !alive)
if (alive) sleeper.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0)
