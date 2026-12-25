// Programs on their own, without Claude: is what they see the truth, how fast are they, and does everything stop them?
// Usage: node test/program.mjs <board|rules> [seconds]
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { ScreenDriver } from '../core/driver.mjs'
import { Hands } from '../core/hands.mjs'
import { Reach } from '../core/reach.mjs'
import { Shelf } from '../core/play.mjs'
import { pages } from './games.mjs'

const [part = 'rules', most = '40'] = process.argv.slice(2), wait = ms => new Promise(r => setTimeout(r, ms)); let now = {}, bad = 0, n = 0
const check = (name, good, more = '') => { n++; if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', name, more) }
const srv = http.createServer(async (q, r) => { if (q.url === '/tell') { let b = ''; for await (const c of q) b += c; now = JSON.parse(b); return r.end() } r.writeHead(pages[q.url] ? 200 : 404, { 'content-type': 'text/html' }).end(pages[q.url]) }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const base = `http://127.0.0.1:${srv.address().port}`
const d = new ScreenDriver(); await d.start(); const asked = [], reach = new Reach({ driver: d, ownPort: 4787, profile: null, ask: async a => { asked.push(a.title); return /send/i.test(a.title) ? 'no' : 'yes' } }), hands = new Hands(reach), web = reach.web; web.shelf = new Shelf('/dev/null/none')
const call = (name, args = {}) => reach.call(name, args, hands), js = async expression => (await web.driver.call('browser_cdp', { tab_id: web.tab, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })).data.result?.result?.value
const run = (code, more = {}) => call('web_program', { code, ...more })

if (part === 'board') {
  await call('web_open', { url: `${base}/2048` }); const look = await call('web_look', { picture: true }), shot = web.shot, box = await js('(()=>{const r=c.getBoundingClientRect();return [r.x+scrollX,r.y+scrollY,r.width,r.height]})()'), start = await js('b')
  // The edges as Claude reads them from the picture: a few points off.
  const off = Number(process.env.OFF ?? 3), B = [(box[0] - shot.sx) / shot.ratio + off, (box[1] - shot.sy) / shot.ratio - off, box[2] / shot.ratio, box[3] / shot.ratio].map(Math.round)
  const wrong = []; let looks = 0, times = [], last = 0; const cdp = web.driver.call.bind(web.driver); web.driver.call = async (name, a) => { if (a?.method === 'Input.dispatchKeyEvent' && a.params.type !== 'keyUp') { const t = performance.now(); if (last) times.push(t - last); last = t }; if (a?.method === 'Page.captureScreenshot') looks++; return cdp(name, a) }
  // Compares what the program believes with the board itself, before each press.
  const code = readFileSync(new URL('./media/2048.js', import.meta.url), 'utf8').replace('BOX', B.join()).replace('START', JSON.stringify([0, 4, 8, 12].map(i => start.slice(i, i + 4)))).replace('await key(m);', 'say("B" + JSON.stringify(b.flat())); await wait(0); await key(m);')
  reach.on('doing', async t => { if (!t.startsWith('B')) return; const real = JSON.stringify(await js('b')); if (real !== t.slice(1)) wrong.push(`${t.slice(1)} is really ${real}`) })
  const r = await run(code, { seconds: +most }); await wait(300); times.sort((a, b) => a - b)
  console.log(JSON.stringify({ status: r.status, value: r.value, problem: r.problem, steps: r.steps, seconds: r.seconds, page: now }), `\n${(r.steps / r.seconds).toFixed(1)} moves a second; a move takes ${times[times.length >> 1]?.toFixed(0)} ms (middle), ${times[times.length * 0.9 | 0]?.toFixed(0)} ms (slow ones); ${(looks / r.steps).toFixed(1)} looks each`)
  check('what it sees is the real board', !wrong.length, `${wrong.length} of ${r.steps} wrong ${wrong.slice(0, 3).join('\n   ')}`); check('plays on without getting stuck', r.status === 'time_up' || r.value?.over)
}
if (part === 'rules') {
  pages['/rules'] = `<!doctype html><title>Rules</title><p id="n">0</p><button onclick="n.textContent=+n.textContent+1">Add</button> <button onclick="n.textContent='sent'">Send message</button> <label>Name <input id="who" value="Ada"></label> <label>Password <input type="password" value="hunter-two"></label> <label>Card number <input name="cardnumber" autocomplete="cc-number" value="4000 0000 0000 0002"></label><a href="http://localhost:${srv.address().port}/lights">Elsewhere</a><script>onkeydown=e=>{if(e.key==='k')n.textContent=+n.textContent+1}</script>`
  const open = () => call('web_open', { url: `${base}/rules` }).then(() => call('web_look', { picture: true })), count = () => js('n.textContent'), going = async (code, more) => { const p = run(code, more); await wait(1800); return p }
  await open(); let r = await run('for (let i = 0; i < 20; i++) await click("Add"); await type("Name", data.who + "!"); return (await read("#n"))[0].text', { data: { who: 'Bea' } }); check('presses, types and reads', r.status === 'done' && r.value === '20' && await js('who.value') === 'Bea!', JSON.stringify(r.value ?? r.problem))
  r = await run('return await read("input")'); check('private fields stay hidden', r.value?.length === 3 && !/hunter|4000/.test(JSON.stringify(r)) && /Bea/.test(JSON.stringify(r)))
  r = await run('await type("Password", "x"); return "typed"'); check('cannot fill in a password', r.status === 'failed' && await js('document.querySelector("[type=password]").value') === 'hunter-two', r.problem?.slice(0, 90))
  asked.length = 0; r = await run('await click("Send message"); return "sent"'); check('sending is asked first, and a no counts', asked.length === 1 && await count() !== 'sent' && r.status !== 'done', JSON.stringify(asked))
  for (const [name, code] of [['no page', 'return typeof document + typeof window + typeof fetch + typeof process + typeof require'], ['no imports', 'return await import("node:fs").then(() => "in", () => "out")'], ['no way out through an object', 'try { return key.constructor.constructor("return typeof process")() } catch { return "out" }']]) { r = await run(code); check(name, /^(undefined)+$|^out$/.test(r.value ?? '') || r.status === 'failed', JSON.stringify(r.value ?? r.problem).slice(0, 80)) }
  let t = Date.now(); r = await run('while (true) {}', { seconds: 5 }); check('an endless loop is ended', r.status === 'time_up' || r.status === 'failed', `${((Date.now() - t) / 1000).toFixed(1)} s`)
  const loop = 'memory.n = memory.n || 0; for (;;) { await key("k"); memory.n++ }'
  await open(); let p = run(loop); await wait(1800); t = Date.now(); hands.stop(); r = await p; const a = +await count(); await wait(400); check('Stop ends it at once', r.status === 'stopped' && a > 5 && +await count() === a, `${r.status} ${a} ${await count()} after ${Date.now() - t - 400} ms, ${a} presses in 1.8 s`)
  p = run(loop); await wait(1200); hands.pause(); await wait(200); const b = +await count(); await wait(600); const still = +await count() === b; hands.resume(); await wait(700); check('Pause holds it, and it goes on', still && +await count() > b, `${b}, then ${await count()}`)
  t = Date.now(); hands.steer('x'); r = await p; check('something new said ends it', r.status === 'new_instruction', `${JSON.stringify({ ...r, now: 0 }).slice(0, 200)} after ${Date.now() - t} ms`); hands.pendingSteers.clear()
  r = await run('await click("Elsewhere"); await wait(1200); await read("button"); return "there"'); check('it stays on its site', r.status === 'failed' || asked.some(x => /localhost/.test(x)), r.problem?.slice(0, 90) ?? JSON.stringify(asked))
  pages['/seldom'] = `<!doctype html><title>Seldom</title><p id="n">0</p><p id="t"></p><button onclick="n.textContent=+n.textContent+1">Add</button> <button onclick="let i=0;const k=setInterval(()=>{t.textContent='Working '+ ++i;if(i>14){clearInterval(k);const b=document.createElement('button');b.textContent='Yes, go on';b.onclick=()=>{n.textContent='went on'};document.body.append(b)}},100)">Slow</button>`
  await call('web_open', { url: `${base}/seldom` }); await call('web_look', { picture: true }); r = await run(`const out = [], ask = async () => { const t = Date.now(); try { await click('Yes, go on'); return 'there' } catch { return Date.now() - t } }; for (let i = 0; i < 4; i++) { await click('Add'); out.push(await ask()) } const t = Date.now(), had = await has('Yes, go on'), add = await has('Add'), ms = Date.now() - t; await click('Slow'); return { out, had, add, ms, late: await ask() }`); const v = r.value ?? {}
  check('a name looked for in vain is waited for briefly the next times', v.out?.[0] > 1500 && v.out.slice(1).every(x => x < 1300), JSON.stringify(v)); check('has says at once what is there', v.had === false && v.add === true && v.ms < 1000); check('while the page still changes, it is waited for as before', v.late === 'there' && await count() === 'went on', JSON.stringify(r.problem ?? v.late))
  await open(); r = await run('await click("Add"); return data.k', { data: { k: 7 }, save: 'adder' }); const o = await call('web_open', { url: `${base}/rules` }), u = await call('web_program', { use: 'adder', data: { k: 8 } }); check('kept, offered and used again', r.kept === 'adder' && o.keptPrograms?.[0]?.name === 'adder' && u.value === 8)
}
console.log(`${part}: ${n - bad}/${n} checks passed`); await reach.close(); srv.closeAllConnections(); srv.close(); process.exit(bad ? 1 : 0)
