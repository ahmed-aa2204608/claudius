// What is special about working in the person's own Chrome. Uses a throwaway Chrome. No Claude involved.
import { spawnSync } from 'node:child_process'
import http from 'node:http'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Reach } from '../core/reach.mjs'
import { spareChrome } from './spare.mjs'

const checks = [], wait = ms => new Promise(r => setTimeout(r, ms)), ok = (name, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', name, extra) }
const page = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title><h1>${title}</h1>${body}`
const PAGES = { '/mine': page('My own tab', '<input aria-label="Draft" value="half written"><button onclick="document.title=\'pressed in my tab\'">Press me</button>'), '/other': page('Another tab of mine', ''),
  '/work': page('Work page', '<button onclick="n.textContent=\'saved\'">Save</button><button onclick="n.textContent=\'opened\'">Show</button><textarea aria-label="Message"></textarea><input aria-label="Find"><p id=n></p><a href="/child" target="_blank">Child</a><div style="height:900px"></div><h2>MIDDLE OF THE PAGE</h2><div style="height:2100px"></div><button>Low down</button>'), '/child': page('Child page', '') }
const srv = http.createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[q.url] ?? page('Nothing', ''))); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`
const asked = []; let say = () => 'yes', full = false
const spare = await spareChrome(`${base}/mine`, `${base}/other`), d = new ScreenDriver(); await d.start()
const reach = new Reach({ driver: d, ownPort: 4787, profile: null, draws: () => true, free: () => full, ask: async q => { asked.push(q.title); return say(q) } }), hands = new Hands(reach), call = (n, a = {}) => reach.call(n, a, hands), act = (...steps) => call('web_act', { steps })
const marks = []; reach.on('marks', m => marks.push(m))
try {
  let r = await call('chrome_tabs'); ok('does nothing in it until it is switched on', /separate Claudius browser/.test(r.error) && !reach.chrome.joined)
  reach.useOwn(true); r = await call('web_open', { url: `${base}/work` }); const wide = (await d.call('list_windows', { pid: spare.pid })).data.windows.filter(w => (w.layer ?? 0) === 0 && w.bounds.height > 300); ok('opens a tab of its own beside mine, not a window', r.page === 'Work page' && r.tabs === undefined && wide.length === 1, r.error ?? `${wide.length} windows, ${asked.join()}`)
  const all = await reach.chrome.tabs(); ok('my tabs are still as they were', ['My own tab', 'Another tab of mine'].every(t => all.some(x => x.title === t)) && all.length === 3, all.map(t => t.title).join(', '))
  let n = asked.length; await act({ do: 'click', name: 'Show' }); ok('ordinary buttons need no question', asked.length === n); say = q => /Save|Return/.test(q.title) ? 'no' : 'yes'
  r = await act({ do: 'click', name: 'Save' }); ok('Save asks, because it saves in my name', asked.at(-1) === 'Press “Save”?' && r.status === 'failed', asked.at(-1)); r = await act({ do: 'type', name: 'Message', text: 'hi' }, { do: 'click', name: 'Message' }, { do: 'key', keys: ['return'] }); ok('Return in a message box asks', /may send or post/.test(asked.at(-1)) && r.status === 'failed', asked.at(-1))
  n = asked.length; r = await act({ do: 'type', name: 'Find', text: 'x' }, { do: 'key', keys: ['return'] }); ok('Return in a search box does not', asked.length === n && r.status === 'done', r.note); full = true; say = () => 'yes'; r = await act({ do: 'click', name: 'Save' }); ok('with full access Save just happens', asked.length === n && r.status === 'done'); full = false
  r = await act({ do: 'click', name: 'Child' }); ok('follows a tab its own page opened', r.now?.page === 'Child page' && r.now.tabs.length === 2, JSON.stringify(r.now?.tabs))
  r = await call('chrome_tabs'); ok('lists my tabs after asking', /which tabs/.test(asked.at(-1)) && r.tabs?.length === 4, r.error ?? r.tabs?.join(' | ')); const no = r.tabs.findIndex(t => t.includes('My own tab')) + 1
  r = await call('chrome_tabs', { use: no }); ok('works in my tab when told to', r.page === 'My own tab' && /half written/.test(r.controls), r.error); r = await act({ do: 'click', name: 'Press me' }); ok('and presses there', r.now?.page === 'pressed in my tab')
  await call('web_open', { url: `${base}/other` }); const kept = (await reach.chrome.tabs()).find(t => t.title === 'pressed in my tab'); ok('opening a page leaves my tab alone', !!kept)
  for (const u of ['https://accounts.google.com/', 'https://login.microsoftonline.com/x', 'https://example.okta.com', 'https://claude.ai', 'chrome://settings', 'http://localhost:4787/']) { const n = asked.length; r = await call('web_open', { url: u }); ok(`refuses ${u}`, /off limits/.test(r.error) && asked.length === n) }
  ok('cannot be used for other Chrome commands', /not allowed/.test((await reach.chrome.call('browser_cdp', { tab_id: reach.mine.tab, method: 'Network.getAllCookies' })).text))
  await call('web_open', { url: `${base}/work` }); r = await call('draw', { marks: [{ shape: 'circle', name: 'Show', text: 'Here' }] }); const m = marks.at(-1)?.[0], place = await reach.chrome.place(reach.mine.tab); ok('draws on its page', r.drawn === 1 && m.x > place.window.bounds.x && m.y > place.window.bounds.y + 60 && m.y < place.window.bounds.y + 260, JSON.stringify(r)); reach.marks.clear()
  r = await call('web_look', { picture: true }); ok('takes a picture of the page', r.image?.w <= 1200 && Buffer.from(r.image.data, 'base64').length > 3000, r.picture); await act({ do: 'scroll', direction: 'down' }); r = await call('web_look', { picture: true }); if (process.argv[2]) { const { writeFileSync } = await import('node:fs'); writeFileSync(process.argv[2], Buffer.from(r.image.data, 'base64')) }
  const job = act({ do: 'wait', ms: 1200 }); await wait(300); ok('knows whether its window is the one in front', typeof await reach.busyElsewhere() === 'boolean'); await job
  spawnSync('pkill', ['-f', spare.dir]); await wait(900); r = await call('web_look'); ok('says so when Chrome is closed', reach.chrome.state === 'closed' && !!r.error, r.error); r = await call('web_open', { url: `${base}/work` }); ok('and what to do about it', /remote debugging/.test(r.error), reach.chrome.state)
  reach.useOwn(false); ok('switching it off ends it and forgets every OK', !reach.chrome.joined && !reach.mine.approved.size)
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
console.log(`own: ${checks.filter(Boolean).length}/${checks.length}`); await reach.close(); spare.close(); srv.close(); process.exit(0)
