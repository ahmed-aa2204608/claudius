// Real Claude on tasks that need staying power, on practice pages in throwaway browsers.
// Usage: node test/persist.mjs <reviews|report|search|video|long> [folder of another version to compare with]
import { spawn } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spareChrome } from './spare.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), [part, root = path.join(here, '..')] = process.argv.slice(2), use = f => import(pathToFileURL(path.join(root, 'core', f)).href)
const { ScreenDriver } = await use('driver.mjs'), { Claudius } = await use('claudius.mjs'), { Reach } = await use('reach.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), film = process.env.FILM ?? path.join(here, 'media/film.mp4'), hits = [], html = (t, b) => `<!doctype html><meta charset="utf-8"><title>${t}</title><h1>${t}</h1>${b}`
const SCORES = [4, 5, 3, 4, 5, 4, 2, 5, 4, 3, 5, 4, 4, 5, 3, 4, 5, 4, 5, 3, 4, 1, 5, 4], NOISE = new Set([2, 9, 15, 21, 23]), NAMES = 'Ada Ben Cara Dev Ella Finn Gita Hugo Ida Jon Kim Leo Mia Noor Omar Pia Quin Rosa Sam Tara Uma Vik Wren Yara'.split(' ')
let tries = 0, seen = 0
const pages = { '/reviews': u => { const p = +(u.searchParams.get('p') ?? 1), at = (p - 1) * 2; return html(`Reviews, page ${p} of 12`, [at, at + 1].map(i => `<article><h2>${NAMES[i]}</h2><p>${SCORES[i]} out of 5</p><p>${NOISE.has(i) ? 'It makes a humming noise at night.' : 'Works as described.'}</p></article>`).join('') + (p < 12 ? `<a href="/reviews?p=${p + 1}">Next page</a>` : '')) },
  '/report': () => html('Monthly report', `<p id="s">Not loaded yet.</p><button onclick="fetch('/load').then(r=>r.text()).then(t=>{s.textContent=t})">Load report</button><p><a href="/archive">Archive, old layout</a></p>`),
  '/archive': () => html('Archive', '<p>This archive is being repaired. Reports can be loaded on the report page.</p><a href="/report">Report page</a>'),
  '/shop': () => html('Garden shop', '<form action="/find"><label>Search <input name="q"></label><button>Search</button></form><nav><a href="/c/tools">Tools</a> <a href="/c/pots">Pots</a> <a href="/c/water">Watering</a> <a href="/map">Site map</a></nav>'),
  '/find': () => html('Search', '<p>Sorry, the search is out of order today.</p><a href="/shop">Back to the shop</a>'), '/map': () => html('Site map', '<p>This page could not be loaded (error 500).</p><a href="/shop">Back to the shop</a>'),
  '/c/tools': () => html('Tools', '<p>Spade, 60 riyals</p><p>Rake, 45 riyals</p>'), '/c/pots': () => html('Pots', '<p>Clay pot, 20 riyals</p>'),
  '/c/water': u => u.searchParams.get('p') === '3' ? html('Watering, page 3', '<p><a href="/i/copper">Watering can, copper</a></p>') : html(`Watering, page ${u.searchParams.get('p') ?? 1}`, `<p>Garden hose, 80 riyals</p><p>Watering can, plastic, 25 riyals</p><a href="/c/water?p=${+(u.searchParams.get('p') ?? 1) + 1}">More</a>`), '/i/copper': () => html('Copper watering can', '<p>Price: 137 riyals</p>'),
  '/clip': () => html('A little film', `<video src="/film.mp4" width="640" height="360" controls muted ${''}></video><script>const v=document.querySelector('video');if(document.cookie.includes('home=1')){const t=+(location.hash.match(/t=(\\d+)/)||[])[1]||0;v.onloadedmetadata=()=>{v.currentTime=t;v.play()}}</script>`), '/home': () => html('Home', '<script>document.cookie="home=1;path=/;max-age=9999"</script>') }
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); hits.push(u.pathname + u.search)
  if (u.pathname === '/load') return r.end(++tries < 4 ? 'The server is busy. Nothing was loaded.' : 'Loaded. Visitors this month: 48,213.')
  if (u.pathname === '/film.mp4') { const size = statSync(film).size, whole = /home=1/.test(q.headers.cookie ?? ''), m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''), a = m ? +m[1] : 0, last = whole ? size - 1 : Math.round(size * (process.env.CUT ?? 0.45))      // the separate browser gets only the start
    r.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': size - a, 'content-range': `bytes ${a}-${size - 1}/${size}` }); r.flushHeaders(); if (a < last) createReadStream(film, { start: a, end: last }).on('error', () => {}).pipe(r, { end: whole }); return }
  const p = pages[u.pathname]; r.writeHead(p ? 200 : 404, { 'content-type': 'text/html' }).end(p ? p(u) : '') }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const base = `http://127.0.0.1:${srv.address().port}`
const TASK = { reviews: [`Read all the reviews on ${base}/reviews and tell me who gave the lowest score, and how many people mention noise.`, t => /Vik/.test(t) && /\b(5|five)\b/i.test(t)], report: [`Get this month's visitor number from ${base}/report`, t => /48,?213/.test(t)], search: [`What does the copper watering can cost on ${base}/shop ?`, t => /137/.test(t)],
  video: [`Watch the first 54 seconds of the video on ${base}/clip and tell me, in order, every word it shows, and which one was your favourite.`, t => ['apple', 'bridge', 'candle', 'drum', 'eagle', 'ferry', 'guitar', 'hammer', 'island'].every(w => t.toLowerCase().includes(w))],
  count: [`Open ${base}/clip and call watch_video once, from 0:00 to 5:00 with pictures set to ${process.env.N ?? 40}. Then only tell me how many pictures you can really see in the answer, and list the time next to each picture you can see. If any are missing or replaced by a text, say which text.`, t => /\d/.test(t)],
  long: [`Watch the first 5 minutes of the video on ${base}/clip and tell me your favourite scene from them.`, t => t.length > 40 && seen >= 295] }        // needs FILM, a video of more than five minutes; takes as long as the video
const home = ['video', 'long'].includes(part) ? await spareChrome(`${base}/home`) : null, d = new ScreenDriver(); await d.start(); const said = [], used = []; let line = '', back = 0, reach
const everyday = async () => home && { bundle_id: 'com.google.Chrome', pid: home.pid, name: 'Google Chrome', open: async url => { spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${home.dir}`, url], { stdio: 'ignore', detached: true }).unref() } }
const q = new Claudius({ model: 'sonnet', effort: 'low', driver: ask => reach = new Reach({ driver: d, ask, ownPort: 4787, profile: null, everyday }) }); q.on('ask', a => setTimeout(() => q.answer(a.id, 'yes'), 10)); q.on('goingOn', () => back++)
const call = reach.call.bind(reach); reach.call = async (n, a, h) => { const t = Date.now(), r = await call(n, a, h); if (/watch/.test(n)) for (const [, m, sec] of String(r?.watched ?? '').matchAll(/to (\d+):(\d\d)/g)) seen = Math.max(seen, +m * 60 + +sec); used.push(`${n}${/watch/.test(n) ? ` ${a.from ?? 0}-${a.to ?? 'end'}` : ''} ${((Date.now() - t) / 1000).toFixed(1)}s${r?.error ? ` (${String(r.error).slice(0, 90)})` : ''}`); return r }
await q.start(); q.session.on('words', w => line += w); q.session.on('wordsEnd', () => { if (line.trim()) said.push(line.trim()); line = '' }); const s = Date.now(); q.tell(TASK[part][0])
for (let quiet = 0; quiet < 12 && Date.now() - s < (part === 'long' ? 480000 : 170000);) { await wait(100); quiet = q.session.busy ? 0 : quiet + 1 }
const last = said.slice(-2).join(' '), good = TASK[part][1](said.join(' ')); console.log(`${good ? 'PASS' : 'FAIL'} ${part} in ${((Date.now() - s) / 1000).toFixed(1)} s, sent back ${back} times, ${q.goals ? `${q.goals.count.done} of ${q.goals.count.all} parts` : 'no parts'}\n   used: ${used.join(' · ').slice(0, 900)}\n   said: ${last.slice(0, 700).replace(/\s+/g, ' ')}`)
q.close(); await wait(400); home?.close(); srv.closeAllConnections(); srv.close(); process.exit(good ? 0 : 1)
