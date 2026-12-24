// No pictures of protected pages, with the real screen helper and a throwaway Chrome window. No Claude involved.
// The helper is fenced in here: it sees the windows of that one Chrome only, and a picture of the whole screen is never taken.
import http from 'node:http'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Screen } from '../core/screen.mjs'
import { spareChrome } from './spare.mjs'

const checks = [], wait = ms => new Promise(r => setTimeout(r, ms)), ok = (name, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', name, extra) }
const srv = http.createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta charset=utf-8><title>Practice ${q.url}</title><h1>Practice page</h1>${q.url === '/advert' ? `<iframe src="http://mybank.com/inner" width=400 height=200></iframe>` : ''}${q.url === '/long' ? '<p><a href="/x">A line of a long page</a></p>'.repeat(4000) : ''}`)); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, base = `http://127.0.0.1:${port}`
const spare = await spareChrome(`--host-resolver-rules=MAP mybank.com 127.0.0.1:${port}`, '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2', `${base}/work`), real = new ScreenDriver(); await real.start()
let shots = 0, reads = [], screens = 0
const fenced = { dir: real.dir, permissions: () => real.permissions(), call: async (name, a = {}) => {
  if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Google Chrome', bundle_id: 'com.google.Chrome', pid: spare.pid, running: true }] } }
  if (name === 'get_desktop_state') { screens++; return { ok: false, data: {}, text: 'no picture of the screen in this test' } }
  if (name === 'list_windows') { const { app, ...rest } = a, r = await real.call(name, { ...rest, pid: spare.pid }); r.data.windows = (r.data.windows ?? []).filter(w => w.pid === spare.pid); return r }
  if (name !== 'get_screen_size' && a.pid !== spare.pid) throw new Error(`${name} would leave the test window`)
  const t = Date.now(), r = await real.call(name, a); if (name === 'get_window_state') { if (a.include_screenshot) shots++; else reads.push(Date.now() - t) } return r
} }
const screen = new Screen({ driver: fenced, ownPort: 4787, ask: async () => 'yes', avoid: () => null, free: () => true }), hands = new Hands(screen), watch = () => screen.call('watch_app', { app: 'Google Chrome', seconds: 1, pictures: 2 }, hands)
// The throwaway Chrome is steered through its own door, so that nothing has to be typed.
const go = async url => { const { readFileSync } = await import('node:fs'), at = readFileSync(`${spare.dir}/DevToolsActivePort`, 'utf8').split('\n')[0], tab = (await (await fetch(`http://127.0.0.1:${at}/json/list`)).json()).find(t => t.type === 'page'), s = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((y, n) => { s.onopen = y; s.onerror = n }); s.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url } })); await new Promise(r => { s.onmessage = r }); s.close(); await wait(900) }
try {
  let r = await watch(); ok('an ordinary page can be watched', !r.error && r.pictures > 0, r.error); console.log('     first reading of the address:', reads.join(', '), 'ms')
  const spot = async () => { const w = (await fenced.call('list_windows')).data.windows.find(w => w.title && w.bounds.height > 200); return [w.bounds.x + w.bounds.width / 2, w.bounds.y + w.bounds.height / 2] }
  r = await screen.under(...await spot(), true); ok('pointing at it gives a picture', !!r?.image, r?.note); r = await screen.call('see_screen', {}, hands); ok('the screen may be shown', screens === 1, r.error)
  let good = 0; const slow = []; for (let i = 0; i < 10; i++) { await go(`http://mybank.com/${i}`); shots = 0; reads = []; r = await watch(); slow.push(...reads); if (/handles money/.test(r.error) && !shots) good++; await go(`${base}/work`) } ok(`a bank page is not watched, ${good} of 10`, good === 10, r.error)
  console.log('     reading the address:', slow.sort((a, b) => a - b).join(', '), 'ms')
  await go('http://mybank.com/'); shots = screens = 0; r = await screen.under(...await spot(), true); ok('pointing at it gives no picture', !r?.image && !shots && /handles money/.test(r?.note), r?.note); r = await screen.call('see_screen', {}, hands); ok('the screen is not shown', !screens && /in view/.test(r.error), r.error)
  await go('chrome://settings/'); shots = 0; r = await watch(); ok('nor the settings of the browser', !!r.error && !shots, r.error); await go(`${base}/advert`); r = await watch(); ok('a frame of a bank inside another page does not count', !r.error, r.error)
  await go(`${base}/long`); reads = []; r = await watch(); ok('a very long page', !r.error, `${r.error ?? ''} ${reads.join(', ')} ms`); await go('about:blank'); r = await watch(); ok('an empty page', !r.error, r.error)
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
console.log(`shut: ${checks.filter(Boolean).length}/${checks.length}`); real.close(); spare.close(); srv.close(); process.exit(checks.every(Boolean) ? 0 : 1)
