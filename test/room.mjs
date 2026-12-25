// Starts the whole service with the practice desk, in a folder of its own, for tests. It opens no window and touches no app.
// claude: a program that stands in for Claude Code; without it, the real one is used.
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms))
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)) }) })
export async function room({ pretend = true, settings = {} } = {}) {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-service-'))), user = path.join(base, 'user'), home = path.join(base, 'home'), bin = path.join(base, 'bin'); for (const d of [home, bin, ...['Downloads', 'Desktop', 'Documents'].map(d => path.join(user, d))]) mkdirSync(d, { recursive: true })
  writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ access: 'full', ...settings })); if (pretend) { chmodSync(path.join(here, 'pretend.mjs'), 0o755); symlinkSync(path.join(here, 'pretend.mjs'), path.join(bin, 'claude')) }
  return { base, user, home, close: () => rmSync(base, { recursive: true, force: true }), start: async () => {
    const port = await free(), child = spawn(process.execPath, [path.join(here, '..', 'start.mjs'), '--practice', '--no-open', '--quiet'], { env: { ...process.env, CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), ...(pretend && { HOME: user, PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin` }) }, stdio: ['ignore', 'ignore', 'inherit'] })
    let run; for (let i = 0; i < 200 && run?.port !== port; i++) { await wait(50); try { run = JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch {} } if (run?.port !== port) { child.kill(); throw new Error('The service did not start.') }
    const got = [], stop = new AbortController(), url = p => `http://127.0.0.1:${port}${p}`, post = async (p, b = {}, key = run.key) => (await fetch(url(p), { method: 'POST', headers: { 'x-claudius-key': key }, body: JSON.stringify(b) })).status
    const watch = async list => { const r = await fetch(url('/events'), { headers: { 'x-claudius-key': run.key }, signal: stop.signal }); (async () => { let s = ''; for await (const c of r.body.pipeThrough(new TextDecoderStream())) { s += c; const l = s.split('\n'); s = l.pop(); for (const x of l) if (x) list.push(JSON.parse(x)) } })().catch(() => {}); await until(() => list.some(m => m.type === 'live')); return list }
    const until = async (test, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(15)) { const x = test(); if (x) return x } throw new Error(`Nothing came: ${test}`) }
    await watch(got)
    // Says something and waits for the whole answer.
    const tell = async (text, ms, how = {}) => { const n = got.length; await post('/tell', { text, ...how }); await until(() => got.slice(n).some(m => m.type === 'state' && m.state === 'ready'), ms); return got.slice(n).filter(m => m.type === 'said').map(m => m.text).join('\n') }
    return { got, post, watch, until, tell, last: type => got.findLast(m => m.type === type), quit: async () => { stop.abort(); const gone = new Promise(r => child.once('exit', r)); child.kill('SIGTERM'); await gone } }
  } }
}
