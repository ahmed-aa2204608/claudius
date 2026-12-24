// Watching a video in the player page, in a throwaway everyday browser, and orders while it plays. No Claude.
// Usage: FILM=<video of 7 minutes> node test/tube.mjs [seconds] [stall], with a stand-in player; or node test/tube.mjs real, with YouTube's own
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Reach } from '../core/reach.mjs'
import { spareChrome } from './spare.mjs'
import { standin } from './standin.mjs'

const [seconds = '300', how] = process.argv.slice(2), real = seconds === 'real', url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', film = process.env.FILM, checks = [], ok = (n, g, m = '') => { checks.push(!!g); console.log(g ? 'PASS' : 'FAIL', n, m) }, wait = ms => new Promise(r => setTimeout(r, ms))
const home = await spareChrome('about:blank'); process.on('SIGTERM', () => { home.close(); process.exit(2) }); 
const srv = await standin(film, { stall: how === 'stall' }), local = srv.base
const opened = [], open = async u => { opened.push(u); spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${home.dir}`, /youtube/.test(u) && !real ? `${local}/watch#t=${/t=(\d+)s/.exec(u)?.[1] ?? 0}` : u], { detached: true, stdio: 'ignore' }).unref() }
const d = new ScreenDriver(); await d.start(); const reach = new Reach({ driver: d, ask: async () => 'yes', ownPort: 4787, profile: null, everyday: async () => ({ bundle_id: 'com.google.Chrome', pid: home.pid, name: 'Google Chrome', open }) })
if (!real) { const { Viewer } = await import('../core/viewer.mjs'); reach.screen.viewer = new Viewer(`${local}/api.js`) }
const hands = new Hands(reach), v = reach.screen.viewer, doing = []; reach.on('doing', t => { doing.push(t); if (process.env.TRACE) console.log('  ', ((Date.now() - begun) / 1000).toFixed(1), t, JSON.stringify(v.now)) }); const begun = Date.now()
const at = t => { const [m, s] = String(t).replace('about ', '').split(':').map(Number); return m * 60 + s }, clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
try {
  let s = Date.now(), r = await reach.call('play_and_watch', { url, from: '0:00', to: clock(real ? 50 : +seconds) }, hands); const took = (Date.now() - s) / 1000, pics = r.images ?? [], different = new Set(pics.map(p => p.data)).size
  console.log('  ', JSON.stringify({ ...r, images: undefined }).slice(0, 600)); console.log('  ', pics.map(p => p.label).join(' ')); if (process.env.PIC && pics.length) { mkdirSync(process.env.PIC, { recursive: true }); for (const i of [1, Math.floor(pics.length / 2), pics.length - 1]) writeFileSync(path.join(process.env.PIC, `tube${i}.jpg`), Buffer.from(pics[i].data, 'base64')) }
  if (how === 'stall') {
    ok('notices that the player gets no more video', /goes on by itself on the video’s ordinary page/.test(r.note), `after ${took.toFixed(1)} s, seen ${r.watched}`); r = await reach.call('play_and_watch', { url, from: '0:53', to: '1:15' }, hands)
    ok('and goes on on the ordinary page', opened.length === 2 && /youtube\.com\/watch/.test(opened[1]) && r.pictures > 4, JSON.stringify({ ...r, images: undefined }).slice(0, 200)); throw 0
  }
  const S = real ? 50 : +seconds; ok(`${S} s of video watched`, pics.length >= 10 && at(pics.at(-1).label) >= S - 12, `in ${took.toFixed(1)} s, ${pics.length} pictures, ${different} different`); ok('without sound', v.now?.muted); ok('it stands still afterwards', await v.until(n => n.s === 2, 2000))
  const long = reach.call('play_and_watch', { url, from: real ? '0:05' : '1:00', to: real ? '0:55' : '6:00' }, hands); await wait(1500); s = Date.now(); const before = doing.length
  ok('says that something is playing', await v.until(n => n.s === 1, 3000) && await reach.sounding()); s = Date.now(); hands.steer?.(); const did = await reach.media('halt'); ok('“stop the video” stops it', did?.watched && await v.until(n => n.s === 2, 3000), `after ${Date.now() - s} ms`)
  r = await long; ok('and the watching ends', /stopped this or said something new/.test(JSON.stringify(r)), `${doing.length - before} more steps`)
  for (const [k, test] of [['play', n => n.s === 1], ['unmute', n => !n.muted], ['mute', n => n.muted]]) { s = Date.now(); await reach.media(k); ok(k, await v.until(test, 3000), `after ${Date.now() - s} ms`) }
  await reach.media('shut'); await wait(300); ok('close', !v.open)
} catch (e) { if (e) ok('no error', false, e.stack) }
await Promise.race([reach.close(), wait(4000)]); home.close(); srv.close(); console.log(`tube: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
