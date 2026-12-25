// Words about the page in front, and “open Chrome and …”, through the whole service with real Claude. A throwaway Chrome stands in
// for the browser the person uses every day. Costs a little Claude usage. It opens windows, so nobody should be using the Mac.
// Usage: node test/frontpage.mjs [tries]
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = mkdtempSync(path.join(os.tmpdir(), 'qh-page-')), home = path.join(base, 'home'), dir = mkdtempSync(path.join(os.tmpdir(), 'qh-chrome-')), checks = [], wait = ms => new Promise(r => setTimeout(r, ms)), tries = Number(process.argv[2] ?? 3)
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }, until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const r = f(); if (r) return r } return null }
const page = (t, b) => `<!doctype html><meta charset=utf-8><title>${t}</title><h1>${t}</h1>${b}<script>const say=(...v)=>navigator.sendBeacon('/say',JSON.stringify(v))</script>`, said = []
const PAGES = { '/pool': page('Swimming pool Westfield', '<p>The pool opens at 7:30 and closes at 21:15. On Tuesdays it is closed for cleaning.</p><p>A day ticket is 4.80.</p>'), '/club': page('Join the club', `<label>First name <input id=a></label><label>Town <input id=b></label><label>Course <select id=c><option>Beginners<option>Advanced</select></label><button onclick="say(a.value,b.value,c.value)">Check my entries</button>`) }
const web = http.createServer((q, r) => { if (q.url === '/say') { let b = ''; return q.on('data', c => { b += c }).on('end', () => { said.push(b); r.end() }) } r.writeHead(PAGES[q.url] ? 200 : 404, { 'content-type': 'text/html' }).end(PAGES[q.url]) }); await new Promise(r => web.listen(0, '127.0.0.1', r)); const site = `http://pages.localhost:${web.address().port}`
// Claude itself, with a copy of what it says, so that its calls can be counted.
const real = execFileSync('/usr/bin/which', ['claude'], { encoding: 'utf8' }).trim(), log = path.join(base, 'log'); writeFileSync(path.join(base, 'claude'), `#!/bin/bash\n"${real}" "$@" | /usr/bin/tee -a "${log}"\n`, { mode: 0o755 }); writeFileSync(log, '')
const calls = from => readFileSync(log, 'utf8').slice(from).split('\n').flatMap(l => { try { const m = JSON.parse(l); return m.type === 'assistant' ? m.message.content.filter(c => c.type === 'tool_use').map(c => c.name.replace('mcp__hands__', '')) : [] } catch { return [] } })
execFileSync('open', ['-n', '-g', '-a', 'Google Chrome', '--args', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--mute-audio', '--window-size=1200,860', `${site}/pool`])
let pid; for (let i = 0; i < 100 && !pid; i++) { await wait(100); pid = Number(spawnSync('pgrep', ['-o', '-f', `Google Chrome --user-data-dir=${dir}`], { encoding: 'utf8' }).stdout.trim()) }
const srv = spawn(process.execPath, [path.join(src, 'start.mjs'), '--quiet', '--no-open'], { env: { ...process.env, PATH: `${base}:${process.env.PATH}`, CLAUDIUS_HOME: home, CLAUDIUS_PORT: '5117', CLAUDIUS_FRESH: '1', CLAUDIUS_EVERYDAY: JSON.stringify({ dir, pid }), CLAUDIUS_CHROME_DIR: path.join(base, 'none') }, stdio: ['ignore', 'ignore', 'inherit'] })
let over = false; const end = async () => { if (over) return; over = true; srv.kill('SIGTERM'); await new Promise(r => { srv.on('exit', r); setTimeout(r, 6000) }); try { process.kill(pid) } catch {} await wait(1500); for (const d of [base, dir]) try { rmSync(d, { recursive: true, force: true }) } catch {} web.close(); web.closeAllConnections() }
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => end().then(() => process.exit(1)))
try {
  const r = await until(() => { try { return JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch { return null } }); if (!r) throw new Error('It did not start.')
  const post = async (where, body) => (await fetch(`http://127.0.0.1:${r.port}${where}`, { method: 'POST', headers: { 'x-claudius-key': r.key }, body: JSON.stringify(body) })).status, list = [], rd = (await fetch(`http://127.0.0.1:${r.port}/events`, { headers: { 'x-claudius-key': r.key } })).body.pipeThrough(new TextDecoderStream()).getReader(); let rest = ''
  ;(async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; const l = (rest + value).split('\n'); rest = l.pop(); for (const x of l) if (x) list.push(JSON.parse(x)) } } catch {} })()
  await post('/settings', { access: 'full' }); await wait(2500)
  const ask = async text => { const at = list.length, from = readFileSync(log, 'utf8').length, t = Date.now(); await post('/tell', { text }); await until(() => list.slice(at).some(m => m.type === 'state' && m.state === 'working')); await until(() => { const l = list.slice(at).filter(m => m.type === 'state'); return l.length > 1 && l.at(-1).state === 'ready' }, 60000); await wait(150); return { s: ((Date.now() - t) / 1000).toFixed(1), calls: calls(from), said: list.slice(at).filter(m => ['said', 'note'].includes(m.type)).map(m => m.text).join(' / ') } }
  let good = 0; for (let i = 0; i < tries; i++) { const a = await ask(['What does this page say?', 'When does it close, according to this page?', 'Summarize this page'][i % 3]); if (!a.calls.length && /21:15|9:15/.test(a.said)) good++; console.log(`  ${a.s} s, calls: ${a.calls.join(', ') || 'none'} | ${a.said.slice(0, 160)}`) }
  ok(`words about the page in front are answered in one round, without a call: ${good} of ${tries}`, good === tries)
  good = 0; for (let i = 0; i < tries; i++) { said.length = 0; const a = await ask(`Can you open Chrome and go to ${site}/club, then put in Mira from Oslo for the advanced course and press Check my entries?`), fine = said.at(-1) === JSON.stringify(['Mira', 'Oslo', 'Advanced']); if (fine && !/off limits|permission|not allowed/i.test(a.said)) good++; console.log(`  ${a.s} s, calls: ${a.calls.join(', ')} | ${a.said.slice(0, 160)} | ${said.at(-1)}`) }
  ok(`“open Chrome and go to …” is done there, in full: ${good} of ${tries}`, good === tries)
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
await end(); console.log(`page: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
