// Two helpers and the main task in one separate browser without a window: nobody sees or reaches the tab of another, also for
// pages that open by themselves, and the browser goes when the last page has gone. Made-up pages, an empty profile.
//   node test/lease.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { ClaudiusChrome } from '../core/chrome.mjs'
import { Hands } from '../core/hands.mjs'
import { Jobs, Side, staff } from '../core/jobs.mjs'
import { Web } from '../core/web.mjs'
process.env.CLAUDIUS_HIDDEN = '1'
let good = 0, all = 0; const check = (what, ok, more = '') => { all++; if (ok) good++; console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : more) }, wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const r = await f(); if (r) return r } return null }
const page = (t, b) => `<!doctype html><meta charset="utf-8"><title>${t}</title><h1>${t}</h1>${b}`, saved = []
const server = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/save') { saved.push([u.searchParams.get('who'), u.searchParams.get('v')]); return r.end('ok') }
  const who = u.pathname.slice(1); r.writeHead(200, { 'content-type': 'text/html' }).end(who === 'shop' ? page('Shop', ['Send', 'Pay now'].map(b => `<button onclick="fetch('/save?who=${b}&v=x')">${b}</button>`).join(' ')) : who.startsWith('more') ? page(who, `<p>Second page of ${who}</p>`) : page(`Page of ${who}`, `<label>Name <input id="n"></label> <button onclick="fetch('/save?who=${who}&v='+n.value);d.textContent='Kept '+n.value">Keep</button><p id="d"></p><a target="_blank" rel="noopener" href="/more-${who}">More ${who}</a> <button onclick="window.open('/more-${who}-js')">Popup ${who}</button><video id="v"></video>`)) })
await new Promise(r => server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${server.address().port}`
const chrome = new ClaudiusChrome({ call: async () => ({ ok: false, data: {}, text: 'no screen' }) }, { lasting: false }), asked = []; const ask = who => async q => { asked.push([who, q.title]); return 'yes' }, no = () => false
const main = new Web({ driver: chrome, ask: ask('main'), ownPort: 1, draws: no, shows: no }), a = new Side({ chrome, ask: ask('a'), ownPort: 1 }), b = new Side({ chrome, ask: ask('b'), ownPort: 1, sites: [new URL(at).host] })
const hm = new Hands(main), ha = new Hands(a), hb = new Hands(b), J = x => JSON.stringify(x), out = {}
try {
  // All three at once: a new window each, so that the names Chrome gives them cross.
  const t = Date.now(), [rm, ra, rb] = await Promise.all([main.call('web_open', { url: `${at}/main` }, hm), a.call('web_open', { url: `${at}/a` }, ha), b.call('web_open', { url: `${at}/b` }, hb)]); out.open = Date.now() - t
  check('each opened its own page', /Page of main/.test(J(rm)) && /Page of a/.test(J(ra)) && /Page of b/.test(J(rb)), J([rm, ra, rb]).slice(0, 400)); const pid = chrome.pid
  check('only a site that the person named goes without a question', asked.some(x => x[0] === 'main') && asked.some(x => x[0] === 'a') && !asked.some(x => x[0] === 'b'), J(asked))
  const steps = v => ({ steps: [{ do: 'set', name: 'Name', text: v }, { do: 'click', name: 'Keep' }] }); const r3 = await Promise.all([main.call('web_act', steps('one'), hm), a.call('web_act', steps('two'), ha), b.call('web_act', steps('three'), hb)]); await wait(300)
  check('three forms at the same time, each with its own words', J(saved.sort()) === J([['a', 'two'], ['b', 'three'], ['main', 'one']]), J([saved, r3]).slice(0, 700))
  const tabs = async o => (await (o ? o.web.driver.call('get_browser_state', {}) : chrome.call('get_browser_state'))).data.tabs.map(t => new URL(t.url).pathname).sort()
  check('nobody sees the tab of another', J([await tabs(), await tabs(a), await tabs(b)]) === J([['/main'], ['/a'], ['/b']]), J([await tabs(), await tabs(a), await tabs(b)]))
  const na = await a.call('web_act', { steps: [{ do: 'click', name: 'More a' }] }, ha); await wait(700); await b.call('web_act', { steps: [{ do: 'click', name: 'Popup b' }] }, hb); await wait(700)
  check('a page that a link opened belongs to the one who pressed it', J([await tabs(), await tabs(a), await tabs(b)]) === J([['/main'], ['/a', '/more-a'], ['/b', '/more-b-js']]), J([await tabs(), await tabs(a), await tabs(b), na]).slice(0, 500))
  const foreign = (await b.web.driver.call('get_browser_state', {})).data.tabs[0].tab_id; const x = await a.web.driver.call('browser_cdp', { tab_id: foreign, method: 'Runtime.evaluate', params: { expression: '1' } }), y = await chrome.call('browser_cdp', { tab_id: foreign, method: 'Runtime.evaluate', params: { expression: '1' } })
  check('and cannot be reached with its number either', !x.ok && !y.ok, J([x, y])); check('a helper reaches nothing else through the browser', !(await a.web.driver.call('click', {})).ok && !(await a.web.driver.call('launch_app', { name: 'Notes' })).ok)
  const mute = await a.web.driver.call('browser_cdp', { tab_id: (await a.web.driver.call('get_browser_state', {})).data.tabs.find(t => /\/a$/.test(t.url)).tab_id, method: 'Runtime.evaluate', params: { expression: 'v.play().catch(()=>{}),v.muted', returnByValue: true } }); check('its pages make no sound', /true/.test(J(mute.data)), J(mute).slice(0, 200))
  const own = await main.call('web_act', { steps: [{ do: 'click', name: 'More main' }] }, hm); check('the main task moves on to its own new page', /more-main/.test(J(own)), J(own).slice(0, 300))
  const s = Date.now(); await a.close(); out.close = Date.now() - s; await wait(300); check('the tabs of a helper close with it, the others stay', J([await tabs(a), await tabs(b)]) === J([[], ['/b', '/more-b-js']]) && (await tabs()).includes('/main'), J([await tabs(), await tabs(a), await tabs(b)]))
  await b.close(); await wait(5600); check('while the main task has a page, the browser stays', chrome.joined && chrome.pid === pid)
  // A browser in which only helpers work: it goes after the last one, and the next one starts it again, also in the middle of that.
  await chrome.end(); const c = new Side({ chrome, ask: ask('c'), ownPort: 1 }); await c.call('web_open', { url: `${at}/c` }, new Hands(c)); await c.close(); await wait(4500); const was = chrome.joined; await wait(450); const d = new Side({ chrome, ask: ask('d'), ownPort: 1 }), rd = await d.call('web_open', { url: `${at}/d` }, new Hands(d)); check('the next one gets a page, also while the browser is going', was && /Page of d/.test(J(rd)), J(rd).slice(0, 300))
  await d.close(); await wait(7000); check('and after the last one the browser goes', !chrome.joined && !chrome.child); const e = new Side({ chrome, ask: ask('e'), ownPort: 1 }), re = await e.call('web_open', { url: `${at}/e` }, new Hands(e)); check('and comes back when it is needed', /Page of e/.test(J(re)), J(re).slice(0, 300)); await e.close()
  // The real helper, only without a Claude: what sends or pays is a question that waits, also when the main task has full access.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-nop-')), nop = path.join(dir, 'nop'); writeFileSync(nop, `#!${process.execPath}\nprocess.stdin.resume().on('end', () => process.exit(0))\n`, { mode: 0o755 })
  let c1; const jobs = new Jobs({ make: staff({ model: () => 'haiku', command: nop, browser: () => chrome, ownPort: 1, keep: null }) }); jobs.on('open', x => { c1 = x }); const j = jobs.start({ name: 'Order', task: 'Look at the shop.', sites: [new URL(at).host] }).job; await until(() => c1?.server, 3000)
  await c1.driver.call('web_open', { url: `${at}/shop` }, c1.hands); for (const [name, i] of [['Send', 0], ['Pay now', 1]]) {
    const q0 = c1.questions.size, go = c1.driver.call('web_act', { steps: [{ do: 'click', name }] }, c1.hands), q = await until(() => c1.questions.size > q0 && [...c1.questions][0], 8000); check(`“${name}” is a question`, q && j.state === 'asking', J([j.state])); await wait(6000); check('… that waits, and nothing has happened', c1.questions.size === 1 && !saved.some(x => x[0] === name), J(saved)); c1.answer(q[0], i ? 'no' : 'yes'); await go; await wait(300); check(i ? 'a no leaves it' : 'a pressed yes does it', saved.some(x => x[0] === name) === !i, J(saved)) }
  await jobs.close(); rmSync(dir, { recursive: true, force: true })
} catch (e) { check('no error', false, e.stack) } finally { await chrome.end(); server.close(); server.closeAllConnections() }
console.log(J(out)); console.log(`lease: ${good}/${all}`); process.exit(good === all ? 0 : 1)
