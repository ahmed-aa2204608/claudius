// A stage for the bar's page: the real files of panel/, a stand-in for the service, and a hidden throwaway Chrome.
// Everything on it is made up. Nothing appears on the screen, no Claude session is used, and nothing makes a sound.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PANEL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'panel'), CHROME = process.env.CLAUDIUS_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const canStage = existsSync(CHROME), wait = ms => new Promise(r => setTimeout(r, ms))
const PLAIN = { text: '#f4f7f5', back: '#0d1512', size: 'normal' }
export const SETTINGS = { type: 'settings', speed: 'fast', model: 'quick', instructions: '', access: 'full', browser: 'theirs', fast: false, listen: false, show: true, suggest: true, countdown: 4, patience: 'normal', wait: 2.2, ...PLAIN, plain: PLAIN }
// What the page may stand over: a white document, a dark editor, a colourful picture.
export const GROUNDS = {
  white: '#fff', editor: '#1a1a1a',
  colour: 'radial-gradient(60% 40% at 80% 12%,#ffd9a0,transparent),radial-gradient(50% 45% at 12% 55%,#d8567a,transparent),radial-gradient(70% 50% at 90% 85%,#1f7a5c,transparent),linear-gradient(120deg,#f8c78c,#5a99a6 55%,#1a4038)'
}
const BEHIND = { white: ['#262626', '16px/34px -apple-system', i => `The quick brown fox jumps over the lazy dog, row ${i}. Prices from 25 to 90, places left: 6`], editor: ['#bfbfbf', '14px/34px Menlo', i => `let answer = rows.map { $0.price * ${i} }   // a dark editor, line ${i}`] }

// A clock that is moved by hand, so that a movement can be looked at in steps of 16 ms, however long a picture takes.
const HAND = `(()=>{const real=window.requestAnimationFrame.bind(window);let at=1000,n=0,frames=[],timers=new Map();const day=Date.now();performance.now=()=>at;Date.now=()=>day+at;window.requestAnimationFrame=f=>(frames.push([++n,f]),n);window.cancelAnimationFrame=i=>{frames=frames.filter(x=>x[0]!==i)}
const set=(f,ms=0,every)=>(timers.set(++n,{f,at:at+Math.max(1,+ms||0),every}),n);window.setTimeout=(f,ms)=>set(f,ms);window.setInterval=(f,ms)=>set(f,ms,ms);window.clearTimeout=window.clearInterval=i=>timers.delete(i)
const seen=new WeakSet(),hold=()=>{for(const a of document.getAnimations())if(!seen.has(a)){seen.add(a);a.pause();a.currentTime=0}};(function held(){hold();real(held)})()
window.stepClock=(ms=16)=>{hold();at+=ms;for(const[i,t]of[...timers].sort((a,b)=>a[1].at-b[1].at))if(t.at<=at&&timers.has(i)){t.every?t.at=at+t.every:timers.delete(i);t.f()}const now=frames;frames=[];for(const[,f]of now)f(at);for(const a of document.getAnimations())if(seen.has(a)&&a.playState==='paused'){const end=a.effect.getComputedTiming().endTime,to=(a.currentTime??0)+ms;to>=end?a.finish():a.currentTime=to}hold()}})();`

// A stand-in for the service: hands out the page, and says what it is told to say. `start` is what a new viewer hears first.
export async function service(panel = PANEL, start = () => ({})) {
  let viewer = null; const it = { system: process.env.STAGE_SYSTEM }, posts = [], refuse = new Set(), slow = new Set(),        // refuse: says no to these. slow: never answers these. gives: what is answered in words, if anything. system: win32 for the page as it is on Windows. hears: somebody who gets every message too
     types = { css: 'text/css', js: 'text/javascript', html: 'text/html' }
  const srv = http.createServer((q, r) => {
    const at = new URL(q.url, 'http://x').pathname
    if (at === '/status') return r.writeHead(refuse.has(at) ? 500 : 200, { 'content-type': 'application/json' }).end('{}')
    if (at === '/events') { r.writeHead(200, { 'content-type': 'application/x-ndjson' }); viewer = r; const { before = [], settings = {}, state = 'ready', practice = false, allowed = { control: true, see: true }, also = [] } = start()
      return r.write([...before, { type: 'mode', practice, version: '0.0.0' }, { type: 'state', state }, { type: 'permissions', ...allowed }, { type: 'using', name: null }, { type: 'parts', done: 0, all: 0, list: [] }, { ...SETTINGS, ...settings }, { type: 'chrome', state: 'off' }, { type: 'marks', marks: [] }, ...also, { type: 'live' }].map(m => JSON.stringify(m) + '\n').join('')) }
    if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d }).on('end', () => { const p = { path: at, ...(b && { body: JSON.parse(b) }) }; posts.push(p); if (slow.has(at)) return; it.hears?.(p); const back = !refuse.has(at) && it.gives?.(p); if (back) return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(back)); r.writeHead(refuse.has(at) ? 500 : 204).end() }); return }
    const name = at === '/bar' ? 'bar.html' : at === '/' ? 'index.html' : path.basename(at); try { let d = readFileSync(path.join(panel, name)); if (name.endsWith('.html') && it.system === 'win32') d = String(d).replace('<html ', '<html data-system="win32" ')        // as start.mjs does it there
      r.writeHead(200, { 'content-type': `${types[name.split('.').pop()]}; charset=utf-8`, 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'" }).end(d) } catch { r.writeHead(404).end() }
  }); await new Promise(r => srv.listen(0, '127.0.0.1', r))
  return Object.assign(it, { port: srv.address().port, posts, refuse, slow, here: () => !!viewer, say: (...m) => { viewer.write(m.map(x => JSON.stringify(x) + '\n').join('') + '\n') }, hangUp: () => { viewer?.end(); viewer = null }, close: () => { srv.closeAllConnections(); srv.close() } })
}

export async function stage({ width = 680, height = 900 } = {}) {
  let start = {}; const desk = await service(PANEL, () => start), { port, posts, refuse } = desk
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-chrome-')), child = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=BackForwardCache', '--use-mock-keychain', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const ws = await new Promise((ok, bad) => { let s = ''; child.stderr.on('data', d => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]) }); setTimeout(() => bad(new Error('Chrome did not start')), 20000).unref() })
  const tab = (await (await fetch(`http://${new URL(ws).host}/json/list`)).json()).find(t => t.type === 'page'), s = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { s.onopen = r })
  let n = 0, script = null; const open = new Map(), problems = []
  s.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)?.(m); open.delete(m.id) } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map(a => a.description ?? a.value).join(' ')) }
  const cdp = (method, params = {}) => new Promise(r => { open.set(++n, m => r(m.result ?? m)); s.send(JSON.stringify({ id: n, method, params })) })
  for (const d of ['Page', 'Runtime', 'Performance']) await cdp(`${d}.enable`); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }); await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const js = async code => { const r = await cdp('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result?.value }
  const it = {
    cdp, js, posts, problems, refuse, slow: desk.slow, desk, port,
    // Opens the page anew. shell: as in the Mac app. kept: what it remembers from before. session: the same, for as long as the window is open.
    async open({ shell = true, ground = 'white', theme = 'dark', lang = 'en', calm = false, more = false, byHand = false, kept = {}, session = {}, page = '/bar', ...more_ } = {}) {
      start = more_; posts.length = 0; refuse.clear(); desk.slow.clear(); desk.hears = desk.gives = null; if (script) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: script })
      const seen = { 'claudius.first': 'done', 'claudius.lang': lang, 'claudius.theme': theme, 'claudius.hint': '4', ...Object.fromEntries(Object.entries(kept).map(([k, v]) => [`claudius.${k}`, v])) }
      const look = shell ? `html{background:${GROUNDS[ground]}!important}#ground,#tips::before{backdrop-filter:blur(24px) saturate(1.5)}` : ''        // the Mac app's glass, as well as a browser can do it
      script = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `${byHand ? HAND : ''}if(location.host){localStorage.clear();sessionStorage.clear();for(const [k,v] of Object.entries(${JSON.stringify(seen)}))if(v!==null)localStorage.setItem(k,v);for(const [k,v] of Object.entries(${JSON.stringify(session)}))sessionStorage.setItem(k,v)}${shell ? `window.sent=[];Object.defineProperty(window,'webkit',{value:{messageHandlers:{claudius:{postMessage:m=>window.sent.push(m)}}}});` : ''}addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(look)};document.head.append(s);const b=${JSON.stringify(shell && BEHIND[ground] ? { words: Array.from({ length: 26 }, (_, i) => BEHIND[ground][2](i)).join('\n'), css: `position:fixed;inset:0;z-index:-1;margin:0;padding:0 18px;white-space:pre;overflow:hidden;color:${BEHIND[ground][0]};font:${BEHIND[ground][1]}` } : null)};if(b){const p=document.createElement('pre');p.textContent=b.words;p.style.cssText=b.css;p.setAttribute('aria-hidden','true');document.body.append(p)}})` })).identifier
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : '' }, { name: 'prefers-contrast', value: more ? 'more' : '' }] }); desk.hangUp()        // an old page would keep its connection, and Chrome allows only six
      await cdp('Page.navigate', { url: 'about:blank' }); await cdp('Page.navigate', { url: `http://localhost:${port}${page}#made-up-key` }); for (let i = 0; i < 100 && !desk.here(); i++) await wait(20)
      if (page === '/bar') for (let i = 0; i < 100 && !await js("document.body?.dataset.state!=='connecting'").catch(() => false); i++) await wait(20)
    },
    say: desk.say,
    step: (ms = 16) => js(`stepClock(${ms})`),        // only with byHand
    hangUp: desk.hangUp,
    // Real key presses and clicks, as the page gets them from a person.
    async key(name, held = 0, times = 1) { if (desk.system === 'win32' && held & 4) held = held & ~4 | 2;        // Ctrl is there what ⌘ is here
      const [code, vk, text] = { Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowRight: ['ArrowRight', 39], Tab: ['Tab', 9], ' ': ['Space', 32, ' '], x: ['KeyX', 88, 'x'], '.': ['Period', 190, '.'], ',': ['Comma', 188, ','], y: ['KeyY', 89, 'y'], '[': ['BracketLeft', 219, '['], ']': ['BracketRight', 221, ']'], z: ['KeyZ', 90, 'z'] }[name], p = { key: name, code, windowsVirtualKeyCode: vk, modifiers: held, ...(text && !(held & 4) && { text }) }; for (let i = 0; i < times; i++) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...p, autoRepeat: i > 0 }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...p }) },
    type: text => cdp('Input.insertText', { text }),
    // A button that still moves is not pressed yet: it would be somewhere else by the time the press arrives.
    async click(what, button = 'left') { let b, was, calm = false; for (const t = Date.now(); !calm && Date.now() - t < 1500; await wait(calm ? 0 : 30)) { was = b; b = await js(`(e=>{if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,t=document.elementFromPoint(x,y);return{x,y,hit:!!t&&(e===t||e.contains(t))}})(document.querySelector(${JSON.stringify(what)}))`); calm = !!b?.hit && !!was?.hit && Math.hypot(b.x - was.x, b.y - was.y) < 0.5 } if (!b?.hit) return false; for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button, clickCount: 1 }); return true },
    async can(what) { for (const t = Date.now(); ; await wait(40)) { const yes = await js(`(e=>{if(!e||e.disabled)return false;const b=e.getBoundingClientRect(),t=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.width>0&&!!t&&(e===t||e.contains(t))&&+getComputedStyle(e).opacity>0.3&&getComputedStyle(e).visibility==='visible'})(document.querySelector(${JSON.stringify(what)}))`); if (yes || Date.now() - t > 500) return yes } },        // could a person press it? A movement may take a moment to end
    text: what => js(`document.querySelector(${JSON.stringify(what)})?.textContent??null`),
    async until(code, ms = 4000) { for (const t = Date.now(); Date.now() - t < ms;) { if (await js(`!!(${code})`)) return Date.now() - t; await wait(25) } return null },
    async shot(clip) { return Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip && { clip: { x: 0, y: 0, width, height, scale: 1, ...clip } }) })).data, 'base64') },
    metric: async () => Object.fromEntries((await cdp('Performance.getMetrics')).metrics.map(m => [m.name, m.value])),
    async close() { try { await Promise.race([cdp('Browser.close'), wait(1500)]) } catch {} child.kill(); desk.close(); await wait(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) }
  }
  return it
}
// A sheet: many pictures side by side with their names.
export async function sheet(s, file, items, { columns = 5, wide = 400, high, dark }) {
  const gap = 10, width = columns * (wide + gap) + gap, rows = Math.ceil(items.length / columns), tall = rows * (high + 28) + gap
  await s.cdp('Page.navigate', { url: 'about:blank' }); await s.cdp('Emulation.setDeviceMetricsOverride', { width, height: tall, deviceScaleFactor: 1, mobile: false }); const { frameTree } = await s.cdp('Page.getFrameTree')
  await s.cdp('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<body style="margin:0;padding:${gap}px 0 0 ${gap}px;background:${dark ? '#333' : '#888'};font:12px/18px -apple-system;color:#fff;display:flex;flex-wrap:wrap;gap:${gap}px;align-content:start">${items.map(([n, png]) => `<div style="width:${wide}px">${n}<img style="display:block;width:${wide}px;height:${high}px;object-fit:cover;object-position:top" src="data:image/png;base64,${png.toString('base64')}"></div>`).join('')}</body>` })
  await s.js('Promise.all([...document.images].map(i=>i.decode()))'); writeFileSync(file, Buffer.from((await s.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); await s.cdp('Emulation.setDeviceMetricsOverride', { width: 680, height: 900, deviceScaleFactor: 2, mobile: false })
}
