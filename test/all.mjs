// Runs all the tests with one command, and shows one table at the end: npm run test:all
//   node test/all.mjs [--screen] [--claude] [--only page,side] [--list] [--app <folder with "Claudius Test.app">]
// Without options: everything that needs neither the screen nor the real Claude. Each script gets a folder and a port of its own, and four run side by
// side. Those that measure time run one after another beside the others.
// --screen adds the ones that open windows. They run one after another, and each waits until nobody has used the Mac for two minutes. To share the screen
// with other programs, name a script that takes turns in CLAUDIUS_WITH_SCREEN: it is called as  node <script> --front -- <command>.
// --claude adds the ones with the real Claude. They use your Claude limit.
// It ends with 1 when anything has failed. What was not run is listed with the reason.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), wait = ms => new Promise(r => setTimeout(r, ms)), a = process.argv.slice(2), has = n => a.includes(`--${n}`), val = n => has(n) ? a[a.indexOf(`--${n}`) + 1] : undefined
const mac = process.platform === 'darwin', HIDDEN = { CLAUDIUS_HIDDEN: '1' }
// name, what is run, and: clock (it measures time, so only one of these at once), port (the script takes it from CLAUDIUS_PORT), limit in seconds
const T = (name, more = {}) => ({ name, run: name.split(' '), limit: 300, ...more })
const QUIET = [
  T('unit', { run: null, limit: 180 }), T('page', { clock: true, limit: 600 }), T('reliable', { clock: true, port: true, limit: 600 }), T('questions', { clock: true, mac: true, driver: true }), T('dictate page', { clock: true }),
  T('side', { port: true, limit: 420 }), T('crossed', { port: true }), T('staying', { port: true }), T('filejobs', { port: true }), T('routes', { port: true }), T('lease', { env: HIDDEN }), T('gestures'), T('rules'),
  ...['reading', 'forms', 'moving', 'live', 'slow'].map(p => T(`web ${p}`, { env: HIDDEN, driver: true })), ...['one', 'two'].map(p => T(`overlays ${p}`, { env: HIDDEN, driver: true })), ...['rules', 'board'].map(p => T(`program ${p}`, { env: HIDDEN, driver: true })),
  ...['basics', 'recovery', 'idle'].map(p => T(`launch ${p}`)), T('install', { mac: true }), T('soak', { run: ['soak', '2', '7'], limit: 420 })
]
const SCREEN = [T('keep', { driver: true }), T('own', { driver: true }), T('idle', { driver: true }), T('overlays theirs', { driver: true }), T('popups app', { driver: true }), ...['watch', 'draw', 'pointer', 'app'].map(p => T(`see ${p}`, { driver: true })), T('field own', { driver: true }), T('pointer', { driver: true }), T('shut', { driver: true }), T('theirs', { run: ['theirs', '2'], driver: true, limit: 900 })]
const CLAUDE = [T('live'), T('session'), T('change-service'), T('change-hard', { limit: 600 }), T('change-live', { run: ['change-live', 'he', 'she', '8000'], limit: 600 }), T('remember', { limit: 600 }), T('spoken'), T('obstacles', { run: ['obstacles', '--tries', '1'], limit: 1800 }), T('aside', { run: ['aside', 'haiku', '--tries', '1'], limit: 900 }),
  ...['find', 'form', 'steer', 'trick1', 'trick2'].map(p => T(`weblive ${p}`, { run: ['weblive', p, 'haiku'], env: HIDDEN, driver: true })), ...['reviews', 'report', 'search', 'long'].map(p => T(`persist ${p}`, { env: HIDDEN, driver: true, limit: 900 }))]
const APP = [...['hold', 'steps', 'steer', 'text', 'board', 'listen', 'voice', 'show', 'free', 'window', 'keys', 'life', 'ask', 'glass'].map(p => T(`bar ${p}`, { app: true })), T('mac', { app: true }), T('drop', { app: true }), T('measure', { app: true }), T('dictate keys', { app: true })]
// Scripts that are never part of this, and why.
const LEFT = {
  accuracy: 'counts wrong presses over many rounds with the real Claude, to compare versions', direct: 'real Claude and windows together, by parts', frontpage: 'real Claude and windows together', orders: 'needs a video of seven minutes, real Claude and windows', tube: 'needs a video of seven minutes', game: 'real Claude playing, to compare versions',
  speed: 'only measures, nothing can fail', ear: 'uses the speech recognition of macOS, which may ask for permission', over: 'uses the speech recognition of macOS, which may ask for permission', harmless: 'its list is checked in the unit tests',
  'dictate whole': 'the real Claude, a test build and windows together', 'launch real': 'needs the permissions of an installed Claudius', 'persist video': 'needs a video', 'win-hands': 'only on Windows, with the trial window', 'win-files': 'only on Windows', 'win-whole': 'on Windows, with the trial window; elsewhere only to try the script',
  'web … own': 'the same checks again in a second browser, by hand', 'theirs, all tries': 'here with 2 tries of each, by hand with 10'
}
const HELPERS = ['all', 'board', 'change-text', 'fake-claude', 'fake-driver', 'games', 'pad', 'papers', 'pretend', 'real', 'room', 'service', 'spare', 'stage', 'standin']

const only = val('only')?.split(','), fits = t => !only || only.some(o => t.name === o || t.name.split(' ')[0] === o), skipped = [], jobs = []
const driver = existsSync(path.join(root, 'driver')), add = (l, on, why) => { for (const t of l.filter(fits)) { const no = on ? t.mac && !mac ? 'only on a Mac' : t.driver && !driver ? 'the screen driver is not there (folder driver/)' : null : why; if (no) skipped.push([t.name, no]); else jobs.push(t) } }
add(QUIET, true); add(SCREEN.map(t => ({ ...t, screen: true })), has('screen') && mac, mac ? 'opens windows: --screen' : 'only on a Mac'); add(CLAUDE.map(t => ({ ...t, claude: true })), has('claude'), 'real Claude: --claude'); add(APP.map(t => ({ ...t, screen: true, run: [...t.run, path.resolve(val('app') ?? '.')] })), has('screen') && !!val('app'), 'needs a test build of the bar and the screen: --screen --app <folder>')
if (!only) for (const [n, why] of Object.entries(LEFT)) skipped.push([n, why])
// A new script that nobody has put into a list must not be forgotten without a word.
const known = new Set([...QUIET, ...SCREEN, ...CLAUDE, ...APP].map(t => t.name.split(' ')[0]).concat(Object.keys(LEFT), HELPERS)), lost = readdirSync(here).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs')).map(f => f.slice(0, -4)).filter(n => !known.has(n))
if (only) for (const o of only) if (![...jobs, ...skipped.map(([name]) => ({ name }))].some(t => t.name === o || t.name.split(' ')[0] === o)) { console.error(`There is no test called ${o}.`); process.exit(64) }
if (has('list')) { for (const t of jobs) console.log(t.name); console.log(`\nNot run:\n${skipped.map(([n, w]) => `  ${n}: ${w}`).join('\n')}`); process.exit(0) }

const running = new Set(), end = k => { try { process.kill(-k.pid, 'SIGTERM') } catch {} setTimeout(() => { try { process.kill(-k.pid, 'SIGKILL') } catch {} }, 4000).unref() }
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { for (const k of running) end(k); setTimeout(() => process.exit(130), 1500) })
let port = 5300 + process.pid % 200 * 5
async function run(t) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'claudius-all-')), env = { ...process.env, ...t.env }; for (const k of ['CLAUDIUS_PORT', 'CLAUDIUS_HOME', 'CLAUDIUS_ONLY', 'CLAUDIUS_EVERYDAY', 'CLAUDIUS_CHROME_DIR']) delete env[k]
  env.CLAUDIUS_HOME = path.join(base, 'home'); if (t.port) env.CLAUDIUS_PORT = String(port += 5)
  let cmd = t.run ? [path.join(here, `${t.run[0]}.mjs`), ...t.run.slice(1)] : ['--test', ...readdirSync(here).filter(f => f.endsWith('.test.mjs')).map(f => path.join(here, f))]; if (t.screen && process.env.CLAUDIUS_WITH_SCREEN) cmd = [process.env.CLAUDIUS_WITH_SCREEN, '--front', '--', process.execPath, ...cmd]
  const from = Date.now(); let out = '', late = false; const k = spawn(process.execPath, cmd, { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); running.add(k); for (const s of [k.stdout, k.stderr]) s.on('data', d => { out += d })
  const stop = setTimeout(() => { late = true; end(k) }, (t.limit + (t.screen && process.env.CLAUDIUS_WITH_SCREEN ? 1800 : 0)) * 1000), code = await new Promise(r => { k.on('error', e => { out += e.message; r(127) }); k.on('exit', c => r(c ?? 143)) }); clearTimeout(stop); await wait(150); running.delete(k); end(k); rmSync(base, { recursive: true, force: true, maxRetries: 3 })
  return { t, code, late, out, seconds: Math.round((Date.now() - from) / 1000), ...count(out) }
}
// How many checks passed. Each script says it in its last lines, node --test in its own way.
function count(out) {
  const n = k => Number(new RegExp(`^(?:#|ℹ) ${k} (\\d+)`, 'm').exec(out)?.[1] ?? 0); if (n('tests')) return { passed: n('pass'), of: n('tests') - n('skipped') - n('todo'), skipped: n('skipped') + n('todo') }
  const lines = out.match(/^(?:PASS|FAIL)\b/gm) ?? [], m = [...out.matchAll(/^[^:\n]{1,60}: (\d+)(?:\/| of )(\d+)\b/gm)].at(-1); return lines.length ? { passed: lines.filter(l => l === 'PASS').length, of: lines.length } : m ? { passed: +m[1], of: +m[2] } : { passed: null, of: null }
}
const failed = r => r.late || r.code !== 0 || (r.of !== null && r.passed < r.of) || /^(?:FAIL|ERROR)\b/m.test(r.out)
const away = () => { try { return Number(/"HIDIdleTime" = (\d+)/.exec(execFileSync('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4', '-r'], { encoding: 'utf8', maxBuffer: 1e8 }))?.[1] ?? 0) / 1e9 } catch { return 0 } }

const results = [], began = Date.now(), note = r => { results.push(r); console.log(`${failed(r) ? 'FAIL' : 'ok  '} ${r.t.name}${r.of === null ? '' : `, ${r.passed} of ${r.of}`}, ${r.seconds} s`) }
const lane = async l => { for (let t; (t = l.shift());) note(await run(t)) }, still = jobs.filter(t => !t.screen && !t.claude), light = still.filter(t => !t.clock)
await Promise.all([lane(still.filter(t => t.clock)), lane(light), lane(light), lane(light)])
await lane(jobs.filter(t => t.claude))
for (const t of jobs.filter(t => t.screen)) {
  if (!process.env.CLAUDIUS_WITH_SCREEN) { const until = Date.now() + 1800000; if (away() < 120) console.log(`     ${t.name} waits until nobody has used the Mac for two minutes`); while (away() < 120 && Date.now() < until) await wait(5000); if (away() < 120) { skipped.push([t.name, 'somebody was using the Mac for half an hour']); continue } }
  const r = await run(t); if (r.code === 75) { skipped.push([t.name, 'the screen was not free in time']); continue } note(r)
}

const bad = results.filter(failed), w = Math.max(6, ...results.map(r => r.t.name.length)), row = (n, p, s, x = '') => console.log(`${n.padEnd(w)}  ${String(p).padStart(12)}  ${String(s).padStart(7)}  ${x}`)
for (const r of bad) { const unit = !r.t.run, l = r.out.trimEnd(), lines = l.split('\n'), some = unit ? l.slice(Math.max(0, l.search(/failing tests:/))) : lines.length <= 60 ? l : [...lines.filter(x => /^(?:FAIL|ERROR|WRONG)\b/.test(x)), '…', ...lines.slice(-25)].join('\n'); console.log(`\n===== ${r.t.name}: ${r.late ? `stopped after ${r.t.limit} s` : `ended with ${r.code}`}\n${some}`) }
console.log(); row('Test', 'Passed', 'Seconds'); for (const r of results.sort((x, y) => jobs.indexOf(x.t) - jobs.indexOf(y.t))) row(r.t.name, r.of === null ? '–' : `${r.passed} of ${r.of}`, r.seconds, failed(r) ? (r.late ? 'FAILED, too slow' : 'FAILED') : r.skipped ? `${r.skipped} skipped inside` : '')
const sum = k => results.reduce((n, r) => n + (r[k] ?? 0), 0); row('All', `${sum('passed')} of ${sum('of')}`, Math.round((Date.now() - began) / 1000), bad.length ? `${bad.length} FAILED: ${bad.map(r => r.t.name).join(', ')}` : '')
if (skipped.length) console.log(`\nNot run (${skipped.length}):\n${skipped.map(([n, why]) => `  ${n}: ${why}`).join('\n')}`)
if (lost.length) console.log(`\nIn no list of test/all.mjs, so nobody runs them: ${lost.join(', ')}`)
process.exit(bad.length || lost.length || !results.length ? 1 : 0)
