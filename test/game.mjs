// Real Claude playing games on practice pages in a throwaway browser. The page itself counts the moves.
// Usage: node test/game.mjs <2048|site|lights|snake|rows> [seconds] [folder of another version to compare with]
import http from 'node:http'
import path from 'node:path'
import { writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pages } from './games.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), [part = '2048', most = '100', root = path.join(here, '..')] = process.argv.slice(2), use = f => import(pathToFileURL(path.join(root, 'core', f)).href)
const { ScreenDriver } = await use('driver.mjs'), { Claudius } = await use('claudius.mjs'), { Reach } = await use('reach.mjs'), wait = ms => new Promise(r => setTimeout(r, ms))
const TASK = { 2048: u => `Open ${u}/2048 and play the game. Get as far as you can.`, site: () => 'Can you open 2048 and start playing the game, like start to solve the puzzle?', lights: u => `Open ${u}/lights and solve the puzzle.`, snake: u => `Open ${u}/snake and play it. Get as many dots as you can.`, rows: u => `On ${u}/rows tick everyone who has to be ticked.` }
let now = {}, first = 0, lastAt = 0; const marks = []
const srv = http.createServer(async (q, r) => { if (q.url === '/tell') { let b = ''; for await (const c of q) b += c; now = JSON.parse(b); first ||= Date.now(); lastAt = Date.now(); marks.push([(Date.now() - s) / 1000, now]); return r.end() } r.writeHead(pages[q.url] ? 200 : 404, { 'content-type': 'text/html' }).end(pages[q.url]) }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r))
const d = new ScreenDriver(); await d.start(); let reach, line = ''; const said = [], used = []
const q = new Claudius({ model: process.env.MODEL ?? 'sonnet', effort: 'low', driver: ask => reach = new Reach({ driver: d, ask, ownPort: 4787, profile: null, draws: () => true, shows: () => true }) }); q.on('ask', a => setTimeout(() => q.answer(a.id, 'yes'), 10))
let keys = 0, s = Date.now(); const says = []; reach.on('doing', t => says.push(`${((Date.now() - s) / 1000).toFixed(0)} s ${t}`))
const call = reach.call.bind(reach); reach.call = async (n, a, h) => { const t = Date.now(), r = await call(n, a, h); used.push(`${((t - s) / 1000).toFixed(1)}-${((Date.now() - s) / 1000).toFixed(1)} s ${n}${r?.steps !== undefined ? ` ${r.steps} steps ${r.status}` : ''}${r?.value !== undefined ? ` ${JSON.stringify(r.value).slice(0, 200)}` : ''}${r?.problem ? ` ${r.problem}` : ''}${a.code ? ` (${a.code.length} characters)` : ''}`); if (a.code && process.env.CODE) writeFileSync(process.env.CODE, a.code); return r }
const web = reach.web.driver, send = web.call.bind(web); web.call = (n, a) => { if (a?.method === 'Input.dispatchKeyEvent' && a.params.type !== 'keyUp') { keys++; if (part === 'site') { first ||= Date.now(); lastAt = Date.now() } } return send(n, a) }
await q.start(); q.session.on('words', w => line += w); q.session.on('wordsEnd', () => { if (line.trim()) said.push(`${((Date.now() - s) / 1000).toFixed(0)} s ${line.trim()}`); line = '' })
s = Date.now(); q.tell(TASK[part](`http://127.0.0.1:${srv.address().port}`), { heard: true })
for (let quiet = 0; quiet < 12 && Date.now() - s < +most * 1000;) { await wait(100); quiet = q.session.busy ? 0 : quiet + 1 }
const took = (Date.now() - s) / 1000; if (part === 'site') { const r = await web.call('browser_cdp', { tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { returnByValue: true, expression: 'document.body.innerText.replace(/\\s+/g," ").slice(0,160)' } }); now = { moves: keys, page: r.data.result?.result?.value }; const p = await web.call('browser_cdp', { tab_id: reach.web.tab, method: 'Page.captureScreenshot', params: { format: 'jpeg', quality: 60 } }); if (process.env.PIC) writeFileSync(process.env.PIC, Buffer.from(p.data.result.data, 'base64')) }
if (process.env.AGAIN) {        // the same game once more, by a Claudius that has just been started and knows only what was kept
  const one = (first - s) / 1000; await q.stop(); const l = new Claudius({ model: 'sonnet', effort: 'low', driver: ask => reach = new Reach({ driver: d, ask, ownPort: 4787, profile: null, draws: () => true, shows: () => true }) }); l.on('ask', a => setTimeout(() => l.answer(a.id, 'yes'), 10)); await l.start()
  const w2 = reach.web.driver, send2 = w2.call.bind(w2); w2.call = (n, a) => { if (a?.method === 'Input.dispatchKeyEvent' && a.params.type !== 'keyUp') first ||= Date.now(); return send2(n, a) }; const used2 = [], c2 = reach.call.bind(reach); reach.call = async (n, a, h) => { const t = Date.now(), r = await c2(n, a, h); used2.push(`${((t - s) / 1000).toFixed(1)}-${((Date.now() - s) / 1000).toFixed(1)} s ${n}${a.use ? ' use ' + a.use : ''}${r?.steps !== undefined ? ` ${r.steps} steps ${r.status} ${r.problem ?? ''}` : ''}`); return r }
  first = 0; now = {}; s = Date.now(); l.tell(TASK[part](`http://127.0.0.1:${srv.address().port}`), { heard: true }); for (let quiet = 0; quiet < 12 && Date.now() - s < 32000;) { await wait(100); quiet = l.session.busy ? 0 : quiet + 1 }
  await l.stop(); console.log(`first move after ${one.toFixed(1)} s the first time, ${((first - s) / 1000).toFixed(1)} s the second. ${JSON.stringify(now)}\n  ${used2.join('\n  ')}`); l.close()
}
await q.stop(); const play = (lastAt - first) / 1000
console.log(`${part}: ${JSON.stringify(now)} after ${took.toFixed(0)} s. First move after ${((first - s) / 1000).toFixed(1)} s, then ${((now.moves ?? 0) / Math.max(play, 0.1)).toFixed(1)} moves a second.\n  ${used.join('\n  ')}\n  said: ${said.map(t => t.replace(/\s+/g, ' ').slice(0, 260)).join('\n        ')}\n  showed: ${says.slice(0, 4).join(' | ')} … ${says.slice(-3).join(' | ')}`)
q.close(); await wait(500); srv.closeAllConnections(); srv.close(); process.exit(0)
