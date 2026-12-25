// The whole service with a stand-in for Claude and one for the screen driver, in a folder and at a port of its own. For tests.
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const wait = ms => new Promise(r => setTimeout(r, ms)), src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// real: the true Claude Code instead of the stand-in. Its sign-in belongs to the real home folder, everything else stays in the made-up one.
export async function service({ port, access = 'ask', real = null, env = {}, base = mkdtempSync(path.join(os.tmpdir(), 'qh-svc-')) }) {        // base: the folder of an earlier run, to start again in it
  const at = n => path.join(base, n), home = at('home'), read = f => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) } catch { return [] } }
  for (const d of [home, at('world'), at('tmp')]) mkdirSync(d, { recursive: true }); rmSync(path.join(home, 'running.json'), { force: true }); if (!existsSync(path.join(home, 'settings.json'))) writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ access })); writeFileSync(at('claude'), real ? `#!/bin/sh\nHOME='${os.homedir()}' exec '${real}' "$@"\n` : `#!${process.execPath}\nimport(${JSON.stringify(path.join(src, 'test/fake-claude.mjs'))})\n`, { mode: 0o755 })
  const child = spawn(process.execPath, ['--import', path.join(src, 'test/fake-driver.mjs'), path.join(src, 'start.mjs'), '--quiet', '--no-open'], { env: { ...process.env, PATH: `${base}:${process.env.PATH}`, TMPDIR: at('tmp'), CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), CLAUDIUS_NO_EVERYDAY: '1', FAKE_WORLD: at('world'), FAKE_LOG: at('claude.log'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; child.stdout.on('data', d => { out += d }); child.stderr.on('data', d => { out += d; if (out.length > 1e6) out = out.slice(-1e5) }); let ended = null; child.on('exit', (c, s) => { ended = `${c ?? s}` })
  const gone = () => { const bye = () => { rmSync(base, { recursive: true, force: true }); process.exit(1) }; if (ended !== null) return bye(); child.once('exit', bye); child.kill('SIGTERM'); setTimeout(() => { child.kill('SIGKILL'); bye() }, 6000) }; for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, gone)        // a test that is stopped takes its service along
  let run; for (let i = 0; i < 200 && !run && child.exitCode === null; i++) { await wait(50); try { run = JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch {} } if (!run) throw new Error(`It did not start. ${out}`)
  const S = { base, child, get ended() { return ended }, get out() { return out }, presses: () => read(path.join(base, 'world/presses.log')), claude: () => read(at('claude.log')), mode: m => writeFileSync(at('world/mode'), m), broken: on => on ? writeFileSync(at('world/broken'), '') : rmSync(at('world/broken'), { force: true }),
    post: async (p, b = {}, ms = 20000) => (await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'x-claudius-key': run.key }, body: JSON.stringify(b), signal: AbortSignal.timeout(ms) })).status,
    status: async () => (await fetch(`http://127.0.0.1:${port}/status`, { headers: { 'x-claudius-key': run.key }, signal: AbortSignal.timeout(5000) })).json(),
    // One bar: all that it was told, with the time.
    async bar() {
      const c = new AbortController(), r = await fetch(`http://127.0.0.1:${port}/events`, { headers: { 'x-claudius-key': run.key }, signal: c.signal }), b = { got: [], live: false, open: null, state: '', close: () => { b.live = false; c.abort() } }; let rest = ''
      ;(async () => { try { for await (const x of r.body.pipeThrough(new TextDecoderStream())) { const l = (rest + x).split('\n'); rest = l.pop(); for (const y of l) if (y) { const m = { ...JSON.parse(y), at: Date.now() }; if (m.type === 'live') b.live = true; if (m.type === 'state') b.state = m.state; if (m.type === 'ask') b.open = m; if (m.type === 'answered' && b.open?.id === m.id) b.open = null; b.got.push(m); b.on?.(m) } } } catch {} b.live = false })()
      for (let i = 0; i < 200 && !b.live; i++) await wait(10); return b },
    // Every process that belongs to this run, by its folders.
    left: () => { const dirs = [base, ...spawnSync('sh', ['-c', 'grep -l "^' + child.pid + '$" /tmp/claudius-*/owner 2>/dev/null'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(f => path.dirname(f))]; S.dirs = [...new Set([...S.dirs ?? [], ...dirs])]; return S.dirs.flatMap(d => spawnSync('pgrep', ['-fl', d], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)) },
    note: x => appendFileSync(at('notes'), `${x}\n`),
    async close() { S.left(); child.kill('SIGTERM'); for (let i = 0; i < 140 && !S.ended; i++) await wait(50); await wait(300); const left = S.left(); if (!S.ended) child.kill('SIGKILL'); for (const l of left) try { process.kill(Number(l.split(' ')[0]), 'SIGKILL') } catch {} rmSync(base, { recursive: true, force: true }); return left } }
  return S
}
export const until = async (f, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(10)) { const r = await f(); if (r) return r } return null }
