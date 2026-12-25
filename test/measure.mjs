// Measures the real Mac window: pictures a second, processor time, messages for each change, and memory.
// Usage: node test/measure.mjs <folder with "Claudius Test.app"> [folder with panel/]
// The service is a stand-in, so no Claude session is used. The bar shows for about a minute and takes neither the mouse nor the keyboard.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { real, wait } from './real.mjs'

const [folder, source] = process.argv.slice(2), out = {}, bar = await real(folder, { panel: source && path.join(path.resolve(source), 'panel') }), { js, probe, desk } = bar
const clock = pid => { try { const m = execFileSync('ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8' }).trim().split(':').map(Number); return m.reduce((a, b) => a * 60 + b, 0) } catch { return 0 } }
const memory = pid => { try { return +(/phys_footprint:\s+([\d.]+)\s+(KB|MB)/.exec(execFileSync('footprint', ['-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.slice(1).reduce((n, u) => u === 'KB' ? n / 1000 : +n) ?? 0) } catch { return 0 } }
const DISPLAY = +execFileSync('pgrep', ['-x', 'WindowServer'], { encoding: 'utf8' }).trim().split('\n')[0]
try {
  await wait(3000); const pids = await probe('pids')
  const load = async s => { const was = [pids.app, pids.web, pids.gpu, DISPLAY].map(clock), t = Date.now(); await wait(s * 1000); const n = (Date.now() - t) / 1000, now = [pids.app, pids.web, pids.gpu, DISPLAY].map(clock), p = now.map((x, i) => +((x - was[i]) / n * 100).toFixed(2)); return { app: p[0], page: p[1], drawing: p[2], bar: +(p[0] + p[1] + p[2]).toFixed(2), wholeDisplay: p[3] } }
  await js(`(()=>{const p=Object.getPrototypeOf(webkit.messageHandlers.claudius),f=p.postMessage;window.told={};p.postMessage=function(m){told[m.do]=(told[m.do]??0)+1;return f.call(this,m)};return 1})()`); const told = async () => { const t = await js('told'); await js('(window.told={},1)'); return t }
  await js(`(native.attending(true),1)`)        // as if somebody were at it, so that it does not draw back by itself
  // At rest: only the wreath, then with the field open.
  await js(`(document.body.dataset.kind==='full'||document.body.dataset.size==='open')&&(document.getElementById('tips').click(),1)`); await wait(1500); out.rest = await load(12); await js('(native.focus(),1)'); await wait(1500); out.open = await load(8)
  // Opening and closing a page. A strip 4 wide down the middle of the tablet shows how often its edge moves.
  await probe('ticks'); const page = () => js(`(document.getElementById('clock')?(native.open('settings'),1):(document.getElementById('menu').click(),1))`); await page(); await wait(600); await page(); await wait(600); await told(); out.move = []; const cost = [pids.app, pids.web, pids.gpu].map(clock)
  for (let i = 0; i < 6; i++) { const see = probe('see 337 140 4 440 0.7'); await wait(120); await js(`(window.pics=0,window.till=performance.now()+400,(function f(){pics++;if(performance.now()<till)requestAnimationFrame(f)})(),1)`); await page(); const m = await see; if (m.changes > 5) out.move.push(m) }
  out.moveCost = +([pids.app, pids.web, pids.gpu].map(clock).reduce((n, x, i) => n + x - cost[i], 0) / 6 * 1000).toFixed(0); out.moveTold = await told(); out.ticks = await probe('ticks')
  // Working: the leaves ripple and the words change.
  desk.say({ type: 'user', text: 'Find the cheapest flight' }, { type: 'state', state: 'working' }, { type: 'using', name: 'Chrome' }, { type: 'doing', text: 'Pressing “Search”' }); await wait(2500); out.wreath = await probe('see 310 30 60 60 2')
  let n = 0; const more = setInterval(() => desk.say({ type: 'step', text: `Reading page ${++n} of the results` }), 1500); out.working = await load(12); clearInterval(more)
  // Ten quick steps in two seconds.
  await wait(500); await told(); const quick = [pids.app, pids.web, pids.gpu].map(clock); for (let i = 0; i < 10; i++) { desk.say({ type: 'step', text: `Step ${i + 1}: ${'looking at one more thing '.repeat(i % 4 + 1)}` }); await wait(200) } await wait(300); out.tenSteps = { messages: await told(), milliseconds: +([pids.app, pids.web, pids.gpu].map(clock).reduce((n, x, i) => n + x - quick[i], 0) * 1000).toFixed(0) }
  // An answer of 90 words, written piece by piece.
  const text = Array.from({ length: 90 }, (_, i) => ['every', 'flight', 'leaves', 'before', 'noon', 'and', 'returns', 'late'][i % 8]).join(' ') + '.'; for (let i = 20; i < text.length; i += 24) { desk.say({ type: 'words', text: text.slice(0, i) }); await wait(40) } desk.say({ type: 'said', text }, { type: 'state', state: 'ready' }); await wait(1500); out.answer = await told()
  // The pointer flies over the screen.
  await probe('ticks'); for (let i = 0; i < 6; i++) { await js(`(webkit.messageHandlers.claudius.postMessage({do:'point',x:${300 + i % 2 * 500},y:${300 + i * 40},ms:350,press:'click'}),1)`); await wait(420) } out.pointer = await probe('ticks'); await js(`(webkit.messageHandlers.claudius.postMessage({do:'point',gone:true}),1)`); await wait(1500)
  out.memory = { app: memory(pids.app), page: memory(pids.web), drawing: memory(pids.gpu) }; console.log(JSON.stringify(out, null, 1))
} catch (e) { console.log('ERROR', e.stack) }
await bar.close(); process.exit(0)
