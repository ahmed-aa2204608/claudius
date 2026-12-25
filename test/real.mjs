// The real Mac window with a stand-in for the service: no Claude session, nothing real is touched. The bar takes neither
// the mouse nor the keyboard, and keeps its settings and pictures in a folder of its own.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { service, wait } from './stage.mjs'

export async function real(folder, { panel, env = {}, start = {}, seen = {} } = {}) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'qh-real-')), home = path.join(base, 'home'), it = { start, home }, desk = await service(panel, () => it.start)
  mkdirSync(home); writeFileSync(path.join(home, 'running.json'), JSON.stringify({ pid: process.pid, port: desk.port, key: 'made-up-key' }))
  const bar = spawn(path.join(folder, 'Claudius Test.app/Contents/MacOS/Claudius'), { env: { ...process.env, CLAUDIUS_HOME: home, CLAUDIUS_NOFOCUS: '1', ...env }, stdio: ['pipe', 'pipe', 'ignore'] }), answers = []; let over = false
  bar.on('exit', () => { over = true; answers.splice(0).forEach(a => a('closed')) }); bar.stdin.on('error', () => {}); readline.createInterface({ input: bar.stdout }).on('line', l => l.startsWith('=> ') && answers.shift()?.(l.slice(3)))
  const ask = l => over ? Promise.resolve('closed') : new Promise(r => { answers.push(r); bar.stdin.write(l.replaceAll('\n', ' ') + '\n') }), js = async c => { const r = await ask(`return JSON.stringify(${c})`); try { return JSON.parse(r) } catch { return r } }
  Object.assign(it, { desk, ask, js, probe: async l => JSON.parse(await ask(`probe ${l}`)), over: () => over, say: desk.say, click: q => js(`(document.querySelector(${JSON.stringify(q)}).click(),1)`),
    // Opens the page anew, with what the service says first, and what the page remembers.
    async fresh(more = {}, kept = {}) { it.start = more; desk.posts.length = 0; desk.refuse.clear(); await js(`(localStorage.clear(),sessionStorage.removeItem('claudius.after'),Object.entries(${JSON.stringify({ first: 'done', hint: '4', theme: 'dark', lang: 'en', ...kept })}).forEach(([k,v])=>localStorage.setItem('claudius.'+k,v)),1)`); desk.hangUp(); await js('(setTimeout(()=>location.reload(),0),1)'); for (let i = 0; i < 100 && !desk.here(); i++) await wait(30); await wait(500) },
    // A picture of the app's own windows on a ground of its own. A “+” before the ground leaves it there for the next one.
    async photo(ground, file, high = 620) { const [x, y] = (await ask('mouse')).match(/nest (-?\d+) (-?\d+)/).slice(1).map(Number); await ask(`look ${ground} ${x - 340} ${y - 60} 680 ${high} ${file}`) },
    async close() { bar.stdin.end(); for (let i = 0; i < 30 && !over; i++) await wait(50); if (!over) bar.kill(); desk.close(); rmSync(base, { recursive: true, force: true }) } })
  for (let i = 0; i < 200 && !desk.here(); i++) await wait(50); await wait(600); return it
}
export { wait }
