// Checks the launcher from start to shutdown, with its own folder and port, so
// it never disturbs a Claudius that is already open.
// Parts: basics, recovery, idle, real (real = with the screen driver, macOS).
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const part = process.argv[2] ?? 'basics', app = process.argv[3] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), wait = ms => new Promise(r => setTimeout(r, ms))
const home = path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-test-')), 'home'), run = path.join(home, 'running.json'), port = { basics: 4811, recovery: 4831, idle: 4851, real: 4871 }[part], checks = []
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }
const go = (args, { env = {}, input } = {}) => { const r = spawnSync(process.execPath, [path.join(app, 'launch.mjs'), ...args], { encoding: 'utf8', input, env: { ...process.env, CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), ...env } }); return (r.stdout + r.stderr).trim() }
const start = (o, ...more) => go(['start', '--no-open', ...(part === 'real' ? [] : ['--practice']), ...more], o), info = () => JSON.parse(readFileSync(run, 'utf8')), alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const helpers = () => spawnSync('pgrep', ['-f', path.join(app, 'driver', 'CuaDriver.app')], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean), others = new Set(helpers())     // leave an open Claudius's helper out of it
const mine = () => helpers().filter(p => !others.has(p)).join(' ')
const get = (i, where, key = i.key, limit = 3000) => fetch(`http://127.0.0.1:${i.port}${where}`, { headers: { 'x-claudius-key': key }, signal: AbortSignal.timeout(limit) })
const family = pid => { try { return execFileSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).trim().split('\n').map(Number) } catch { return [] } }
const gone = async (pids, ms = 6000) => { for (const e = Date.now() + ms; Date.now() < e; await wait(100)) if (!pids.some(alive)) return true; return false }
try {
  if (part === 'basics' || part === 'real') {
    ok('says when it is not running', /not running/.test(go(['status']))); const t = Date.now(), said = start({ input: 'Just say hello, do nothing else.' }, '--say'), i = info()
    ok('starts and keeps running after the command ends', /is running/.test(said) && alive(i.pid), `${Date.now() - t} ms: ${said.replace(/\n/g, ' ')}`)
    ok('its key file is private and the key is not in the log', (statSync(run).mode & 0o777) === 0o600 && !readFileSync(path.join(home, 'claudius.log'), 'utf8').includes(i.key))
    ok('a second start reuses the first', /already running/.test(start()) && info().pid === i.pid); ok('a wrong key is refused', (await get(i, '/status', 'x'.repeat(48))).status === 401)
    const names = execFileSync('ps', ['eww', '-o', 'command=', '-p', String(i.pid)], { encoding: 'utf8' }); ok('settings of the calling session are not passed on', !/\bCLAUDECODE=|CLAUDE_CODE_SESSION_ID=|CLAUDE_CODE_MESSAGING_TOKEN=/.test(names))
    let reply = ''; for (let n = 0; n < 60 && !/"said"/.test(reply); n++) { await wait(250); const c = new AbortController(), r = await fetch(`http://127.0.0.1:${i.port}/events`, { headers: { 'x-claudius-key': i.key }, signal: c.signal }), rd = r.body.getReader(); reply = ''; while (!reply.includes('"live"')) reply += new TextDecoder().decode((await rd.read()).value); c.abort() }
    ok('the first request arrives and Claude answers', /Just say hello/.test(reply) && /"said"/.test(reply), reply.split('\n').find(l => /"said"/.test(l)))
    if (part === 'real') { const s = await (await get(i, '/status')).json(); ok('the installed copy has the macOS permissions', s.permissions.control && s.permissions.see && !s.practice) }
    const all = [i.pid, ...family(i.pid)], last = (await get(i, '/events', i.key, 60000)).text()        /* read only after the starts below, which hold up this process */, q = Date.now(); ok('stop closes it', /is closed/.test(go(['stop'])) && !existsSync(run), `${Date.now() - q} ms`); if (part === 'basics') { start(); ok('a restart straight after a stop keeps its port', go(['stop']) && start() && info().port === port); go(['stop']) } ok('the panel is told that it closed', /Claudius is closed/.test(await last.catch(() => ''))); ok('nothing is left running', await gone(all), `${all.length} processes checked`)
    if (part === 'real') { let left = ''; for (let n = 0; n < 30; n++) { left = mine(); if (!left) break; await wait(100) } ok('the screen driver is gone too', !left)
      start(); const j = info(), helper = mine; process.kill(j.pid, 'SIGKILL'); await wait(800); const before = helper(); const m = go(['stop']); await wait(600); ok('cleans up the screen driver after a crash', before && !helper(), m) }
  }
  if (part === 'recovery') {
    const other = http.createServer((q, r) => r.end('{"state":"ready"}')).listen(port, '127.0.0.1'); await wait(100)
    start(); let i = info(); ok('moves to another port when its own is taken', i.port !== port && alive(i.pid), `${port} -> ${i.port}`)
    process.kill(i.pid, 'SIGKILL'); await wait(300); ok('notices a crash', /not running/.test(go(['status'])) && !existsSync(run)); ok('starts again after a crash', /is running/.test(start()) && alive(info().pid)); const kids = [info().pid, ...family(info().pid)]
    process.kill(info().pid, 'SIGTERM'); ok('closes properly when told to by the system', await gone(kids) && !existsSync(run)); other.close(); other.closeAllConnections()
    mkdirSync(home, { recursive: true }); writeFileSync(run, 'not json'); ok('ignores a damaged file', /not running/.test(go(['status'])) && /is running/.test(start())); go(['stop'])
  }
  if (part === 'idle') {
    start({ env: { CLAUDIUS_IDLE_MS: '4000' } }); const i = info(), c = new AbortController(); const r = await fetch(`http://127.0.0.1:${i.port}/events`, { headers: { 'x-claudius-key': i.key }, signal: c.signal }); r.body.getReader().read()
    await wait(7000); ok('stays on while the panel is open', alive(i.pid)); c.abort(); const t = Date.now(); ok('closes itself after the panel is closed', await gone([i.pid], 12000) && !existsSync(run), `${Date.now() - t} ms with a 4 s limit`)
  }
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
if (existsSync(run)) go(['stop']); rmSync(path.dirname(home), { recursive: true, force: true })
console.log(`${part}: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
