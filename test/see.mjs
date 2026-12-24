// Watching, pointing, dragging and drawing, on practice pages and a practice window. No Claude involved.
// Usage: node test/see.mjs <watch|pointer|draw|app> [folder for pictures]. The parts can run side by side.
import { execFileSync, spawn } from 'node:child_process'
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Reach } from '../core/reach.mjs'
import { spareChrome } from './spare.mjs'

const [part, pictures] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url)), film = path.join(here, 'media/film.mp4'), checks = [], t0 = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }
const WORDS = ['APPLE', 'BRIDGE', 'CANDLE', 'DRUM', 'EAGLE', 'FERRY', 'GUITAR', 'HAMMER', 'ISLAND', 'KETTLE']
const clock = s => `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.000`
const page = (title, body) => `<!doctype html><title>${title}</title><style>body{margin:0;font:16px sans-serif}</style><h1>${title}</h1>${body}`
const PAGES = {
  '/film': page('Film', '<video id="v" src="/film.mp4" width="480" height="270" controls><track kind="captions" srclang="en" src="/words.vtt"></video>'),
  '/cut': page('Film that stops loading', '<video src="/cut.mp4" width="480" height="270" controls preload="auto"><track kind="captions" srclang="en" src="/words.vtt"></video>'),
  '/quiet': page('Quiet film', '<div id="h"></div><script>h.attachShadow({mode:"open"}).innerHTML=`<video src="/film.mp4" width="480" height="270" preload="none"></video>`</script>'),
  '/far': page('Film from elsewhere', '<p style="height:900px">Scroll</p><video src="http://localhost:PORT/film.mp4" width="480" height="270" preload="auto"></video>'),
  '/none': page('No film', '<p>Nothing here</p>'),
  '/moving': page('Moving', '<h2 id="n">0</h2><script>let i=0;setInterval(()=>{n.textContent=++i;n.style.background=`hsl(${i*40},80%,70%)`},300)</script>'),
  '/play': page('Play', `<p id="out">start</p><canvas id="c" width="600" height="300" style="background:#eee;display:block"></canvas>
    <button id="b">Hold on</button><button onclick="log('deleted')">Delete all</button><input aria-label="Say" id="say">
    <ul id="list"><li draggable="true" id="one">Card one</li></ul><button id="slot" style="width:200px;height:60px">Drop here</button><div style="height:1200px"></div><button id="low">Low button</button>
    <script>const log=t=>{out.textContent=t};const x=c.getContext('2d');let bx=60,by=60,held=null;const d=()=>{x.clearRect(0,0,600,300);x.fillStyle='#c33';x.fillRect(bx-20,by-20,40,40);x.strokeRect(450,180,100,80)};d()
    c.onmousedown=e=>{const r=c.getBoundingClientRect(),px=e.clientX-r.x,py=e.clientY-r.y;if(Math.abs(px-bx)<20&&Math.abs(py-by)<20)held=1;else log('canvas '+Math.round(px)+','+Math.round(py))}
    onmousemove=e=>{if(held&&e.buttons){const r=c.getBoundingClientRect();bx=e.clientX-r.x;by=e.clientY-r.y;d()}};onmouseup=()=>{if(held){held=null;log(bx>450&&bx<550&&by>180&&by<260?'box in frame':'box outside')}}
    b.onmouseenter=()=>log('hovered');b.ondblclick=()=>log('double');b.oncontextmenu=e=>{e.preventDefault();log('right')}
    let down={};onkeydown=e=>{if(!e.repeat)down[e.key]=Date.now();if(e.key==='ArrowUp')log('ups '+(window.u=(window.u||0)+1))};onkeyup=e=>{if(e.key==='ArrowRight')log('held '+(Date.now()-down[e.key]))}
    one.ondragstart=e=>e.dataTransfer.setData('text','card one');slot.ondragover=e=>e.preventDefault();slot.ondrop=e=>{e.preventDefault();log('dropped '+e.dataTransfer.getData('text'))}</script>`)
}
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0]
  if (u === '/words.vtt') return r.writeHead(200, { 'content-type': 'text/vtt' }).end('WEBVTT\n\n' + WORDS.map((w, i) => `${clock(i * 6)} --> ${clock(i * 6 + 5)}\nThis part is about a ${w.toLowerCase()}.\n`).join('\n'))
  if (u === '/cut.mp4') {        // sends the first half, then nothing more
    const size = statSync(film).size, m = /bytes=(\d+)-/.exec(q.headers.range ?? ''), a = m ? +m[1] : 0, half = Math.round(size / 2)
    r.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': size - a, 'content-range': `bytes ${a}-${size - 1}/${size}` }); r.flushHeaders()
    if (a < half) createReadStream(film, { start: a, end: half - 1 }).pipe(r, { end: false }); return
  }
  if (u === '/film.mp4') { const size = statSync(film).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''), a = m ? +m[1] : 0, b = m?.[2] ? +m[2] : size - 1; r.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m && { 'content-range': `bytes ${a}-${b}/${size}` }) }); return createReadStream(film, { start: a, end: b }).pipe(r) }
  PAGES[u] ? r.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[u].replaceAll('PORT', srv.address().port)) : r.writeHead(404).end()
}); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`

const asked = [], drawn = [], points = [], said = []; let say = () => 'yes', hide = false, raised = 0
const d = new ScreenDriver(); await d.start()
const reach = new Reach({ driver: d, ownPort: 4787, profile: null, draws: () => true, shows: () => ['pointer', 'app'].includes(part) && !hide, ask: async q => { asked.push(q.title); return say(q) } }), hands = new Hands(reach), spare = process.env.OWN ? await spareChrome() : null; if (spare) reach.useOwn(true)
reach.on('marks', m => drawn.push(m)); reach.on('point', p => points.push({ ...p, t: Date.now() })); reach.on('raised', () => raised++); reach.on('doing', t => said.push(t))
const call = (n, a = {}) => reach.call(n, a, hands), act = (...steps) => call('web_act', { steps }), out = async () => (await call('web_look', { find: 'start|canvas|box|hovered|double|right|held|ups|dropped|deleted' })).controls
const keep = (n, r) => { if (pictures) (r.images ?? [r.image]).filter(Boolean).forEach((p, i) => writeFileSync(path.join(pictures, `${n}-${i}.jpg`), Buffer.from(p.data, 'base64'))) }
try {
  let r, s
  if (part === 'watch') {
    await call('web_open', { url: `${base}/film` }); s = Date.now(); r = await call('watch_video', { pictures: 10 }); keep('film', r)
    ok('watches a whole film', r.pictures === 10 && r.length === '1:00', `${Date.now() - s} ms for 10 pictures of a 60 s film, ${Math.round(r.images?.reduce((a, p) => a + p.data.length, 0) / 1366)} KB`)
    ok('each picture is a different moment', new Set(r.images?.map(p => p.data)).size === 10 && r.images[0].label === '0:03' && r.images[9].label === '0:57', r.images?.map(p => p.label).join(' ')); ok('reads the captions', r.spoken?.length === 10 && /0:06 .*bridge/.test(r.spoken[1]), r.spoken?.[1])
    r = await call('watch_video', { from: '0:12', to: '0:24', pictures: 4 }); ok('watches only the part asked for', r.watched === '0:12 to 0:24' && r.images.every(p => p.label >= '0:12' && p.label <= '0:24') && !JSON.stringify(r.spoken).includes('apple'), JSON.stringify(r.spoken))
    r = await call('watch_video', { from: '5:00' }); ok('says so when the time is past the end', /1:00 long/.test(r.error), r.error)
    setTimeout(() => hands.stop(), 60); s = Date.now(); r = await call('watch_video', { pictures: 24 }); ok('Stop ends the watching at once', r.images.length < 24 && /stopped/.test(r.note), `${r.images.length} of 24 pictures, ${Date.now() - s} ms`)
    setTimeout(() => hands.steer('m'), 60); r = await call('watch_video', { pictures: 24 }); ok('so does a new instruction', r.images.length < 24, `${r.images.length} of 24`); hands.steerDelivered('m')
    await call('web_open', { url: `${base}/quiet` }); r = await call('watch_video', { pictures: 5 }); ok('finds a video inside a custom player, without captions', r.pictures === 5 && /No captions/.test(r.spoken), r.error ?? r.spoken)
    await call('web_open', { url: `${base}/far` }); r = await call('watch_video', { pictures: 5 }); keep('far', r); ok('watches a video that comes from another site', r.pictures === 5 && new Set(r.images.map(p => p.data)).size === 5, r.error)
    if (part === 'watch') { await call('web_open', { url: `${base}/cut` }); s = Date.now(); r = await call('watch_video', { pictures: 10 }); keep('cut', r); ok('says where a video stopped loading, and shows no old picture for later', r.pictures > 1 && r.pictures < 9 && new Set(r.images.map(p => p.data)).size === r.pictures && /only$/.test(r.watched) && /stopped sending/.test(r.note) && r.spoken.length === 10, `${r.error ?? r.watched}, ${r.pictures} pictures, ${Date.now() - s} ms`) }
    await call('web_open', { url: `${base}/film` }); await reach.call('web_act', { steps: [{ do: 'wait', seconds: 0.2 }] }, hands); await reach.web.driver.call('browser_cdp', { session: `web-${process.pid}`, target_id: reach.web.target, tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { expression: 'document.title="Practice film 7731";const v=document.querySelector("video");v.muted=true;v.playbackRate=6;v.play()' } }); await wait(400)
    r = await call('watch_app', { app: 'Google Chrome', window: 'Practice film 7731', seconds: 4, pictures: 8 }); keep('own', r); ok('watches a video in an ordinary browser window', r.pictures >= 6 && /Let Claudius watch your/.test(asked.at(-1)), r.error ?? `${r.pictures} pictures of ${r.window}`)
    await call('web_open', { url: `${base}/none` }); r = await call('watch_video'); ok('says so when there is no video', /no video/.test(r.error)); r = await call('watch_video', { live: 1 }); ok('says so when nothing moves', /Nothing moved/.test(r.note))
    await call('web_open', { url: `${base}/moving` }); r = await call('watch_video', { live: 3, pictures: 8 }); keep('moving', r); ok('watches a live page', r.pictures >= 6, `${r.pictures} pictures: ${r.images.map(p => p.label).join(', ')}`)
    const n = asked.length; r = await call('watch_file', { file: film, pictures: 6 }); keep('file', r); ok('watches a video file, after asking', r.pictures === 6 && asked[n] === 'Let Claudius watch this video file?', r.error ?? r.video)
    say = () => 'no'; ok('will not open other files', /Only video files/.test((await call('watch_file', { file: '/etc/hosts' })).error)); ok('no means no', /did not allow/.test((await call('watch_file', { file: '/tmp/other.mp4' })).error))
  }
  if (part === 'pointer') {
    await call('web_open', { url: `${base}/play` }); r = await call('web_look', { picture: true }); keep('play', r); const { ratio: k, left = 0, top: head = 0 } = reach.web.shot
    ok('the picture is a size Claude sees exactly', r.image.w <= 1200, `${r.picture} (${k.toFixed(2)} page points each)`)
    const top = await reach.web.driver.call('browser_cdp', { session: `web-${process.pid}`, target_id: reach.web.target, tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { expression: 'document.getElementById("c").getBoundingClientRect().y', returnByValue: true } }).then(x => x.data.result.result.value), at = (x, y) => ({ x: (x + left) / k, y: (y + top + head) / k })
    r = await act({ do: 'click_at', ...at(300, 100) }); const got = (await out()).match(/canvas (\d+),(\d+)/); ok('presses the exact point', got && Math.abs(got[1] - 300) <= 1 && Math.abs(got[2] - 100) <= 1, got?.[0] ?? r.note)
    const a = at(60, 60), b = at(500, 220); r = await act({ do: 'drag', ...a, x2: b.x, y2: b.y }); ok('drags inside a drawing', /box in frame/.test(await out()), r.note)
    r = await act({ do: 'drag', name: 'Card one', to: 'Drop here' }); if (r.status !== 'done') { const c = await reach.web.driver.call('browser_cdp', { session: `web-${process.pid}`, target_id: reach.web.target, tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { expression: '(r=>[r.x+20,r.y+8])(document.getElementById("one").getBoundingClientRect())', returnByValue: true } }).then(x => x.data.result.result.value); r = await act({ do: 'drag', x: (c[0] + left) / k, y: (c[1] + head) / k, to: 'Drop here' }) } ok('drags and drops a card', /dropped card one/.test(await out()), r.note)
    r = await act({ do: 'hover', name: 'Hold on' }); ok('points without pressing', /hovered/.test(await out()), r.note); r = await act({ do: 'double_click', name: 'Hold on' }); ok('double-clicks', /double/.test(await out()), r.note); r = await act({ do: 'right_click', name: 'Hold on' }); ok('right-clicks', /right/.test(await out()), r.note)
    r = await act({ do: 'key', keys: ['right'], ms: 600 }); const h = (await out()).match(/held (\d+)/); ok('holds a key down', h && Math.abs(h[1] - 600) < 120, h?.[0] ?? r.note); r = await act({ do: 'key', keys: ['up'], times: 7 }); ok('presses a key several times', /ups 7/.test(await out()), r.note)
    setTimeout(() => hands.stop(), 500); s = Date.now(); r = await act({ do: 'key', keys: ['right'], ms: 8000 }); ok('Stop lets go of a held key', Date.now() - s < 1500, `${Date.now() - s} ms`)
    const q = asked.length, del = await reach.web.driver.call('browser_cdp', { session: `web-${process.pid}`, target_id: reach.web.target, tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { expression: '(r=>[r.x+20,r.y+8])([...document.querySelectorAll("button")].find(b=>/Delete/.test(b.textContent)).getBoundingClientRect())', returnByValue: true } }).then(x => x.data.result.result.value)
    say = () => 'no'; await call('web_look', { picture: true }); r = await act({ do: 'click_at', x: (del[0] + left) / k, y: (del[1] + head) / k }); ok('pressing a risky button by its position still asks', asked.length === q + 1 && !/deleted/.test(await out()), asked.at(-1)); ok('tells the bar where it is working', points.length >= 5 && points.every(p => p.x > 0 && p.y > 0), `${points.length} points`)
    const run = e => reach.web.driver.call('browser_cdp', { session: `web-${process.pid}`, target_id: reach.web.target, tab_id: reach.web.tab, method: 'Runtime.evaluate', params: { expression: e, returnByValue: true, awaitPromise: true } }).then(x => x.data.result.result.value); say = () => 'yes'
    await act({ do: 'scroll', direction: 'up' }); await run('window.hits=[],addEventListener("mousedown",e=>hits.push({t:Date.now(),x:e.screenX,y:e.screenY}),true),1'); points.length = 0; await act({ do: 'click', name: 'Hold on' }, { do: 'click', name: 'Drop here' }, { do: 'click', name: 'Hold on' }); const hits = await run('hits'), seen = points.filter(p => p.press)
    ok('the pointer is where it presses', hits.length === 3 && seen.length === 3 && hits.every((h, i) => Math.abs(h.x - seen[i].x) <= 2 && Math.abs(h.y - seen[i].y) <= 2), JSON.stringify(hits.map((h, i) => [h.x - seen[i]?.x, h.y - seen[i]?.y])))
    ok('it arrives before the press', hits.every((h, i) => h.t >= seen[i].t + seen[i].ms - 3 && h.t < seen[i].t + seen[i].ms + 400), hits.map((h, i) => `${seen[i].ms} ms on the way, pressed after ${h.t - seen[i].t}`).join(', '))
    points.length = 0; await act({ do: 'type', name: 'Say', text: 'hello' }); ok('it also goes to a box before typing', points.some(p => p.press === 'type'))
    s = Date.now(); await act(...Array(20).fill({ do: 'click', name: 'Hold on' })); console.log('    twenty presses in one place', Date.now() - s, 'ms'); s = Date.now(); await act(...Array(10).fill([{ do: 'click', name: 'Hold on' }, { do: 'click', name: 'Drop here' }]).flat()); console.log('    twenty presses going back and forth', Date.now() - s, 'ms')
    const other = await reach.web.driver.window(); await wait(300); const slow = act(...Array(12).fill({ do: 'hover', name: 'Hold on' }), { do: 'key', keys: ['right'], ms: 4500 }); await wait(900); const before = points.at(-1)?.hidden; points.length = 0; await reach.web.driver.show(other); await wait(2200); ok('it hides when another window lies over the place', (points.at(-1)?.hidden ?? before) === true, before ? 'it was hidden already: a window of someone else lies over the test window' : JSON.stringify(points.at(-1) ?? 'nothing changed')); await slow
    raised = 0; await act({ do: 'hover', name: 'Hold on' }); ok('a covered window stays covered during a task', raised === 0); reach.begin(); points.length = 0; await act({ do: 'hover', name: 'Hold on' }); ok('a new task brings its window into view once', raised === 1 && points.at(-1)?.hidden === false, `${raised}`); points.length = 0; reach.finish(); ok('it leaves when the work is over', points.at(-1)?.gone === true)
    hide = true; points.length = 0; r = await act({ do: 'click', name: 'Hold on' }); ok('it can be switched off', r.status === 'done' && points.length === 0)
  }
  if (part === 'draw') {
    await call('web_open', { url: `${base}/play` }); r = await call('draw', { marks: [{ shape: 'circle', name: 'Hold on', text: '1. Click here' }, { shape: 'arrow', name: 'Delete all', text: 'Not this one' }] }); ok('draws at controls by name', r.drawn === 2 && drawn.at(-1)?.length === 2, r.error ?? JSON.stringify(drawn.at(-1)[0]))
    const y0 = drawn.at(-1)[0].y; r = await act({ do: 'scroll', direction: 'down' }); if (r.status !== 'done') console.log(JSON.stringify(r).slice(0, 300)); await wait(1300); const m = drawn.at(-1)[0]; ok('follows when the page scrolls', m.hidden || m.y < y0 - 50, m.hidden ? 'scrolled away, so hidden' : `${y0} -> ${m.y}`)
    await act({ do: 'scroll', direction: 'up' }); const up = Date.now(), home = () => !drawn.at(-1)[0].hidden && Math.abs(drawn.at(-1)[0].y - y0) < 3; while (!home() && Date.now() - up < 4000) await wait(50); const last = drawn.at(-1)[0]; ok('comes back', home(), home() ? `after ${Date.now() - up} ms` : last.hidden && last.w ? 'found again, but hidden because another window lies over the test window: run it when the Mac is not in use' : JSON.stringify(last)); r = await call('draw', { marks: [{ shape: 'circle', name: 'Low button' }] }); ok('scrolls to something further down', r.drawn === 1 && drawn.at(-1).length === 1)
    r = await call('draw', { marks: [{ shape: 'circle', name: 'Not there' }] }); ok('refuses a control that is not there', /no control/.test(r.error), r.error); await call('draw', { marks: [{ shape: 'box', name: 'Low button' }] }); await call('web_open', { url: `${base}/none` }); await wait(2500); ok('disappears when the page is gone', drawn.at(-1).length === 0)
    r = await call('draw', { clear: true }); ok('can be cleared', r.cleared); reach.marks.draws = () => false; r = await call('draw', { marks: [{ shape: 'note', x: 1, y: 1, text: 'x' }] }); ok('says so when there is nothing to draw with', /only on the Mac/.test(r.error))
  }
  if (part === 'app') {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-win-')), app = path.join(dir, 'Practice Window.app'), name = 'Practice Window'; mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true })
    writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.practice.window</string><key>CFBundleName</key><string>${name}</string><key>CFBundleExecutable</key><string>Practice</string><key>CFBundlePackageType</key><string>APPL</string><key>NSHighResolutionCapable</key><true/></dict></plist>`)
    execFileSync('swiftc', ['-swift-version', '5', '-suppress-warnings', path.join(here, 'media/window.swift'), '-o', path.join(app, 'Contents/MacOS/Practice')]); execFileSync('codesign', ['--force', '-s', '-', app], { stdio: 'ignore' }); execFileSync('open', ['-g', app]); await wait(1200)
    s = Date.now(); r = await call('watch_app', { app: name, seconds: 5, pictures: 8 }); keep('app', r); ok('watches an app window', r.pictures === 8, r.error ?? `${r.pictures} pictures in ${Date.now() - s} ms`)
    r = await call('look', { app: name, picture: true }); keep('window', r); ok('picture and list', !!r.image && /Save/.test(r.controls)); const v = reach.screen.views.get('local.practice.window').shot
    // The box starts 40..90 across and 30..80 down in the drawing, which begins 32 points under the top of the window.
    r = await call('act', { app: name, steps: [{ do: 'drag', x: 65 / v, y: (32 + 55) / v, x2: 460 / v, y2: (32 + 55) / v }] }); await wait(300); ok('drags in an app', /in the frame/.test((await call('look', { app: name })).controls), r.note || r.error)
    r = await call('act', { app: name, steps: [{ do: 'click_at', x: 385 / v, y: (412 - 36) / v }] }); if (r.status !== 'done') console.log(JSON.stringify(r).slice(0, 400)); await wait(200); r = await call('look', { app: name }); ok('presses a point in an app', /pressed Green/.test(r.controls), r.controls.split('\n').filter(l => /pressed|frame/.test(l)).join()); points.length = 0; await call('act', { app: name, steps: [{ do: 'click', name: 'Save' }] }); const button = [...reach.screen.views.get('local.practice.window').items.values()].find(e => e.label === 'Save').frame, tip = points.find(p => p.press); ok('the pointer goes to the button in an app', tip && Math.abs(tip.x - button.x - button.w / 2) <= 2 && Math.abs(tip.y - button.y - button.h / 2) <= 2, JSON.stringify([tip, button])); await call('act', { app: name, steps: [{ do: 'click_at', x: 385 / v, y: (412 - 36) / v }] })
    r = await call('watch_app', { app: name, until: 'pressed Save', seconds: 2 }); ok('gives up waiting in time', r.found === false, r.note); setTimeout(() => call('act', { app: name, steps: [{ do: 'click', name: 'Save' }] }), 900); r = await call('watch_app', { app: name, until: 'pressed Save', seconds: 20 }); ok('waits for words to appear', r.found === true, r.note)
    r = await call('draw', { app: name, marks: [{ shape: 'circle', name: 'Save', text: 'Save it here' }] }); const m = drawn.at(-1)?.[0], f = [...reach.screen.views.get('local.practice.window').items.values()].find(e => e.label === 'Save').frame; ok('draws on an app window', r.drawn === 1 && Math.abs(m.x - f.x) < 2 && Math.abs(m.y - f.y) < 2, r.error ?? JSON.stringify(m)); reach.marks.clear()
    say = () => 'no'; r = await call('see_screen'); ok('the whole screen needs a yes', /does not want/.test(r.error), asked.at(-1)); execFileSync('pkill', ['-f', path.join(app, 'Contents/MacOS/Practice')])
  }
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
console.log(`${part}: ${checks.filter(Boolean).length}/${checks.length} in ${Math.round((Date.now() - t0) / 1000)} s`)
await reach.web.close(); spare?.close(); d.close(); srv.close(); process.exit(checks.every(Boolean) ? 0 : 1)
