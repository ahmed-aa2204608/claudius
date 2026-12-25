// The whole way on a real Windows computer: the service, the bar if it is given, the real driver and the real helper, with a stand-in
// for Claude that makes exactly the calls it is told. So it needs no sign-in, and shows that a request goes from the bar to a button and back.
//   node test/win-whole.mjs <path of Rig.exe> [path of Claudius.exe]
// Everything lives in a folder of its own, which is gone afterwards. Only the trial window is used. It takes about a minute, and the mouse
// and the keyboard should be left alone. On another system it runs with a made-up app, to try this script.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const WIN = process.platform === 'win32', [rig, barExe] = process.argv.slice(2).map(p => path.resolve(p)), src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
if (WIN && !(rig && existsSync(rig)) || barExe && !existsSync(barExe)) { console.log('Say where Rig.exe is, and Claudius.exe if the bar should be there too: node test/win-whole.mjs <Rig.exe> [Claudius.exe]'); process.exit(3) }
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const r = await f(); if (r) return r } return null }
const checks = [], short = x => String(typeof x === 'string' ? x : JSON.stringify(x) ?? '').replace(/\s+/g, ' ').slice(0, 400), ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, short(extra)) }, tell_ = (n, x) => console.log('    ', n, short(x))
const base = mkdtempSync(path.join(os.tmpdir(), 'qh-whole-')), at = (...p) => path.join(base, ...p), lines = f => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)] } catch { return [] } }) } catch { return [] } }
const home = at('home'), port = 4797, app = WIN ? 'Rig' : 'Board', button = WIN ? 'Press me' : 'Add', field = WIN ? 'Chat message' : 'Note', ended = c => c.exitCode !== null || c.signalCode !== null, alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
for (const d of ['home', 'user', 'world', 'bin']) mkdirSync(at(d)); writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ access: 'ask', speed: 'medium' }))
// Claude Code is found the way a real one from npm is: a .cmd file that names a script.
const standin = `import(${JSON.stringify(pathToFileURL(path.join(src, 'test', 'fake-claude.mjs')).href)})\n`
if (WIN) { writeFileSync(at('bin', 'claude.mjs'), standin); writeFileSync(at('bin', 'claude.cmd'), '@ECHO off\r\n"%dp0%\\node.exe" "%dp0%\\claude.mjs" %*\r\n') } else writeFileSync(at('bin', 'claude'), `#!${process.execPath}\n${standin}`, { mode: 0o755 })
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k))), system = process.env.SystemRoot ?? 'C:\\Windows'
Object.assign(env, { PATH: WIN ? [at('bin'), path.join(system, 'System32'), system, path.join(system, 'System32', 'WindowsPowerShell', 'v1.0')].join(';') : `${at('bin')}:${process.env.PATH}`, CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), CLAUDIUS_NO_EVERYDAY: '1', CLAUDIUS_ONLY: app, FAKE_LOG: at('claude.log'), FAKE_WORLD: at('world'), ...(WIN && { USERPROFILE: at('user') }) })
const drivers = () => WIN ? String(spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Get-Process cua-driver -ErrorAction SilentlyContinue | ForEach-Object Id'], { encoding: 'utf8', windowsHide: true }).stdout ?? '').split(/\s+/).filter(Boolean).map(Number) : [], before = drivers()

const log = at('rig.log'), window_ = WIN ? spawn(rig, ['window', '--who', 'target', '--log', log, '--title', 'Trial window', '--at', '60,320,470,520'], { stdio: 'ignore' }) : null
const events = () => WIN ? lines(log) : lines(at('world', 'presses.log')), presses = () => WIN ? events().filter(e => e.what === 'press').length : events().filter(e => e.name === 'Add').length, wrote = () => WIN ? events().filter(e => e.what === 'text').at(-1)?.more.text ?? '' : JSON.stringify(events().at(-1) ?? '')
let service, bar = null, out = '', key, said = [], state = '', asked = [], reply = () => 'yes'
const post = async (p, b = {}) => (await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'x-claudius-key': key }, body: JSON.stringify(b), signal: AbortSignal.timeout(20000) })).status
const say = async text => { said = []; const s = await post('/tell', { text }); if (s >= 300) throw new Error(`the request was refused with ${s}`); return Date.now() }
const calls = (tool, args) => `Do this: calls ${tool} ${JSON.stringify(args)}`, act = (...steps) => calls('act', { app, ...(WIN && { window: 'Trial' }), steps, closing: '' }), click = { do: 'click', name: button }
const words = () => said.filter(m => m.type === 'words').map(m => m.text).join(' '), idle = () => until(() => ['ready', 'done', 'stopped'].includes(state) && !said.some(m => m.type === 'ask' && m.open), 15000), claude = () => lines(at('claude.log'))

try {
  if (WIN && !await until(() => events().some(e => e.what === 'shown'), 15000)) throw new Error('the trial window did not open')
  let t = Date.now(); service = spawn(process.execPath, [...(WIN ? [] : ['--import', path.join(src, 'test', 'fake-driver.mjs')]), path.join(src, 'start.mjs'), '--quiet', '--no-open'], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); for (const s of [service.stdout, service.stderr]) s.on('data', d => { out = (out + d).slice(-20000) })
  const run = await until(() => { try { return JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch { return ended(service) && { gone: true } } }, 20000); if (!run?.key) throw new Error(`the service did not start. ${out}`); key = run.key; ok('the service starts', true, `${Date.now() - t} ms`)
  const r = await fetch(`http://127.0.0.1:${port}/events`, { headers: { 'x-claudius-key': key } }); let live = false
  ;(async () => { let rest = ''; try { for await (const x of r.body.pipeThrough(new TextDecoderStream())) { const l = (rest + x).split('\n'); rest = l.pop(); for (const y of l) if (y) { const m = JSON.parse(y); said.push(m); if (m.type === 'live') live = true; if (m.type === 'state') state = m.state; if (m.type === 'ask') { asked.push(m.title); setTimeout(() => post('/answer', { id: m.id, reply: reply(m) }).catch(() => {}), 500) } } } } catch {} })(); ok('a bar can listen', await until(() => live))
  if (barExe) { bar = spawn(barExe, [], { env, stdio: 'ignore' }); await wait(4000); ok('the bar is open beside it', !ended(bar), bar.exitCode); await wait(1500) }

  console.log('\nNOW one request, all the way'); reply = m => new RegExp(`\\b${app}\\b`).test(m.title) ? 'yes' : 'no'
  let n = presses(); t = await say(act(click, { do: 'type', name: field, text: 'first line' })); const first = await until(() => presses() > n, 25000); ok('the button is pressed', first, `${Date.now() - t} ms after the request, with 500 ms for the question`); await until(() => /Done/.test(words()), 15000)
  ok('  once', presses() === n + 1, presses() - n); ok('  the words are in the field', /first line/.test(wrote()), wrote()); ok('  only that app was asked about', asked.length === 1 && asked[0].includes(app), asked); ok('  the answer arrives in the bar', /Done/.test(words()), words() || said.map(m => m.type)); tell_('Claude heard:', claude().filter(x => x.got).at(-1)); await idle(); await wait(1200)

  n = presses(); t = await say(act(click)); await until(() => presses() > n, 15000); ok('the second request is quicker, without a question', asked.length === 1 && presses() === n + 1, `${Date.now() - t} ms`); await until(() => /Done/.test(words())); await idle(); await wait(500)

  console.log('\nNOW Stop in the middle'); n = presses(); await say(act(...Array(25).fill(click))); await until(() => presses() >= n + 3, 15000); t = Date.now(); await post('/stop'); await wait(150); const was = presses(); await wait(1800)
  ok('Stop is heard at once', was - n >= 3 && was - n < 25 && presses() <= was, `${was - n} presses, ${presses() - was} after it`); await idle(); await wait(500)

  console.log('\nNOW Pause, and going on'); n = presses(); await say(act(...Array(12).fill(click))); await until(() => presses() >= n + 3, 15000); await post('/pause'); await wait(400); const held = presses(); await wait(1500); ok('nothing happens during the pause', presses() === held && held - n < 12, `${held - n} presses, state ${state}`)
  await post('/resume'); await until(() => presses() >= n + 12, 20000); await wait(900); ok('  all of it is done afterwards, and nothing twice', presses() === n + 12, `${presses() - n} of 12`); await until(() => /Done/.test(words())); await idle(); await wait(500)

  console.log('\nNOW Claude ends by itself'); await say('crash'); await wait(3500); ok('the service is still there', !ended(service)); tell_('the bar hears:', said.filter(m => !['usage', 'point', 'level'].includes(m.type)).slice(-3)); await post('/stop'); await idle(); await wait(500)
  n = presses(); await say(act(click)); ok('the next request works again', await until(() => presses() === n + 1, 20000), said.slice(-3)); await until(() => /Done/.test(words())); await idle()

  console.log('\nNOW closing'); const kids = [...new Set(claude().map(x => x.pid).filter(Boolean))], mine = drivers().filter(p => !before.includes(p)); if (bar) { spawnSync(barExe, ['quit'], { env, windowsHide: true, timeout: 10000 }); ok('the bar closes', await until(() => ended(bar), 10000)) }
  if (!ended(service)) await post('/quit').catch(() => {}); ok('the service closes', await until(() => ended(service), 15000), service.exitCode); await wait(1200); ok('  nothing of it is left', !kids.some(alive) && !mine.some(alive) && !existsSync(path.join(home, 'running.json')), { claude: kids.filter(alive), driver: mine.filter(alive) })
  const day = existsSync(path.join(home, 'logs')); tell_('there is a log of the day:', day ? 'yes' : 'no')
} catch (e) { ok(e.message, false, `${e.stack?.split('\n')[1] ?? ''} ${out.slice(-600)}`) } finally {
  if (bar && !ended(bar)) bar.kill(); if (service && !ended(service)) { service.kill(); await wait(1500) } window_?.kill(); await wait(500); try { rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) } catch { console.log('This folder could not be removed:', path.basename(base)) }
}
console.log(`\nwin-whole: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
