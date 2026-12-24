// Times the ordinary work in Claudius's own browser. No Claude involved.
import { createReadStream, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Reach } from '../core/reach.mjs'

const film = path.join(path.dirname(fileURLToPath(import.meta.url)), 'media/film.mp4')
const page = `<!doctype html><title>Speed</title><button onclick="n.textContent=+n.textContent+1">Add one</button> <b id=n>0</b>${Array.from({ length: 150 }, (_, i) => `<p>Line ${i} <a href="#${i}">Link ${i}</a></p>`).join('')}`
const srv = http.createServer((q, r) => {
  if (q.url !== '/film.mp4') return r.writeHead(200, { 'content-type': 'text/html' }).end(q.url === '/film' ? '<!doctype html><title>Film</title><video src="/film.mp4" width=640 controls preload=auto></video>' : page)
  const size = statSync(film).size, [, a, b] = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? 'bytes=0-'), end = b ? +b : size - 1
  r.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${end}/${size}`, 'content-length': end - a + 1 }); createReadStream(film, { start: +a, end }).pipe(r)
}); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`
const d = new ScreenDriver(); await d.start(); const reach = new Reach({ driver: d, ownPort: 4787, profile: null, ask: async () => 'yes' }), hands = new Hands(reach), call = (n, a) => reach.call(n, a, hands), out = {}
const time = async (name, f) => { const s = performance.now(), r = await f(); out[name] = Math.round(performance.now() - s); if (r?.error || r?.status === 'failed') out[name] = r.error ?? r.note; return r }
const press = n => call('web_act', { steps: Array.from({ length: n }, () => ({ do: 'click', name: 'Add one' })) })
await time('start and open a page', () => call('web_open', { url: base })); await time('open another page', () => call('web_open', { url: `${base}/?2` }))
await press(1); await time('1 press and the result', () => press(1)); await time('20 presses and the result', () => press(20)); await time('read the page', () => call('web_look', {})); await time('picture of the page', () => call('web_look', { picture: true }))
const n = (await call('web_look', {})).controls.match(/\b22\b/) ? 22 : 0; out.counted = n; await call('web_open', { url: `${base}/film` }); await call('web_act', { steps: [{ do: 'wait', ms: 700 }] }); await time('10 pictures of a film', () => call('watch_video', { pictures: 10 }))
console.log(JSON.stringify(out)); await reach.web.close(); d.close(); srv.close(); process.exit(0)
