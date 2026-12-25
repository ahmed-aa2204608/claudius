// A step that Claudius does by itself, with no task running: “press Send message” on a page of our own. With full access it
// goes out after four seconds, unless the person says something. Through the whole service, with a stand-in for Claude that
// only opens the page, and the separate browser in a folder of its own. It opens a window in the background.
// node test/idle.mjs [part of a name]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = mkdtempSync(path.join(os.tmpdir(), 'qh-idle-')), home = path.join(base, 'home'), checks = [], wait = ms => new Promise(r => setTimeout(r, ms)), only = process.argv[2] ?? ''
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }
let sent = 0; const site = http.createServer((q, a) => { if (q.method === 'POST') { q.resume(); sent++; return a.writeHead(204).end() } a.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Letters</title><h1>Letters</h1><form action="/out" method="post"><label>Text <textarea name="t">Dear Nadia, see you on Friday.</textarea></label><button>Send message</button></form>') }); await new Promise(r => site.listen(0, '127.0.0.1', r))
mkdirSync(home); writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ access: 'full', browser: 'separate', suggest: false, speed: 'fast' }))
writeFileSync(path.join(base, 'claude'), `#!${process.execPath}
const fs=require('fs'),a=process.argv,say=m=>console.log(JSON.stringify(m)),hands=JSON.parse(fs.readFileSync(a[a.indexOf('--mcp-config')+1],'utf8')).mcpServers.hands.env
require('readline').createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);if(m.type!=='user')return;fs.appendFileSync(${JSON.stringify(path.join(base, 'heard'))},JSON.stringify(m.message)+'\\n');say({type:'user',isReplay:true,uuid:m.uuid});const over=()=>say({type:'result',subtype:'success',is_error:false,duration_ms:1})
if(!/Open the letters/.test(l))return over()
const s=require('net').connect(hands.CLAUDIUS_SOCKET);s.write(JSON.stringify({token:hands.CLAUDIUS_TOKEN})+'\\n');s.write(JSON.stringify({id:1,method:'call',params:{name:'web_open',arguments:{url:'http://127.0.0.1:${site.address().port}/'}}})+'\\n')
require('readline').createInterface({input:s}).on('line',()=>{s.end();over()})}).on('close',()=>process.exit(0))
`, { mode: 0o755 })
const port = 5120 + process.pid % 40, srv = spawn(process.execPath, [path.join(src, 'start.mjs'), '--quiet', '--no-open'], { env: { ...process.env, PATH: `${base}:${process.env.PATH}`, CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), CLAUDIUS_FRESH: '1', CLAUDIUS_NO_EVERYDAY: '1', CLAUDIUS_DIARY: path.join(home, 'diary.log') }, stdio: ['ignore', 'ignore', 'inherit'] })
const run = () => { try { return JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch { return null } }, until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const r = f(); if (r) return r } return null }
try {
  const r = await until(run); if (!r) throw new Error('It did not start.'); const headers = { 'x-claudius-key': r.key }, call = (where, body = {}) => fetch(`http://127.0.0.1:${r.port}${where}`, { method: 'POST', headers, body: JSON.stringify(body) }).then(x => x.status), list = []; let blank = 0
  const e = await fetch(`http://127.0.0.1:${r.port}/events`, { headers }); (async () => { let b = ''; const dec = new TextDecoder(); try { for await (const c of e.body) { b += dec.decode(c, { stream: true }); const l = b.split('\n'); b = l.pop(); for (const x of l) if (x) list.push(JSON.parse(x)); else blank++ } } catch {} })()
  await until(() => list.some(m => m.type === 'state')); await call('/tell', { text: 'Open the letters.' }); await until(() => list.findLast(m => m.type === 'state')?.state === 'working'); await until(() => list.findLast(m => m.type === 'state')?.state === 'ready', 30000)
  // Nothing works any more. Now the words that Claudius acts on by itself.
  const part = async (name, f) => {
    if (!name.includes(only)) return
    const n = list.length, had = sent, told = call('/tell', { text: 'Press Send message' }), q = await until(() => list.slice(n).find(m => m.type === 'ask'), 8000); if (!q) return ok(`${name}: it asks`, false, JSON.stringify(list.slice(n)).slice(0, 400))
    const it = { q, out: () => sent - had, reply: () => list.find(m => m.type === 'answered' && m.id === q.id)?.reply, new: () => list.slice(n), blank: blank }; if (q.ms !== 4000 || list.findLast(m => m.type === 'state').state !== 'ready') ok(`${name}: a countdown while nothing works`, false, JSON.stringify(q))
    await f(it); if (!it.reply()) await call('/answer', { id: q.id, reply: 'no' }); await told; await wait(700)
  }
  await part('nothing is said', async it => { await wait(3300); ok('it waits four seconds', !it.out()); await until(it.out, 4000); ok('and then sends it, once', it.out() === 1 && it.reply() === 'yes'); ok('the bar hears that it is at work meanwhile', blank > it.blank, `${blank - it.blank} signs of life`) })
  await part('⌃⌘ is held', async it => { await call('/hearing', { held: true }); await wait(6500); ok('⌃⌘ held for 6.5 seconds: nothing goes out', !it.out() && !it.reply()); await call('/hearing', { text: '' }); await until(it.out, 4000); ok('  let go without a word: it goes on', it.out() === 1) })
  await part('⌃⌘ and a no', async it => { await call('/hearing', { held: true }); await wait(4600); await call('/tell', { text: 'No.', heard: true, held: true, after: 100 }); await wait(2600); ok('⌃⌘ and “no”: it is not sent', !it.out() && it.reply() === 'no') })
  await part('typing', async it => { await call('/hearing', { held: true, ask: it.q.id }); await wait(6500); ok('typing under it for 6.5 seconds: nothing goes out', !it.out() && !it.reply()); await call('/hearing', { held: true }); await call('/hearing', { text: '' }); await wait(2600); ok('  nor when ⌃⌘ is let go meanwhile', !it.out()); await call('/hearing', { text: '', ask: it.q.id }); await until(it.out, 4000); ok('  the field is empty again: it goes on', it.out() === 1) })
  for (const [say, body] of [['No, wait', { heard: true }], ['stop', {}], ['Stop.', { heard: true, held: true }], ['توقف', { heard: true, held: true }], ['لا', {}]]) await part(`“${say}”`, async it => { if (body.heard) await call('/hearing', body.held ? { held: true } : { text: say }); await wait(1200); await call('/tell', { text: say, ...body }); await wait(4600); ok(`“${say}” ${body.held ? 'with ⌃⌘' : body.heard ? 'spoken' : 'typed'}: it is not sent`, !it.out() && it.reply() === 'no', it.reply()) })
  await part('other words', async it => { await wait(300); const heard = () => { try { return readFileSync(path.join(base, 'heard'), 'utf8') } catch { return '' } }; await call('/tell', { text: 'What is the weather like?' }); await wait(4600); ok('a new request instead: it is not sent, and the old words are not told once more', !it.out() && it.reply() === 'interrupted' && /weather/.test(heard()) && !/"[^"]*Press Send message[^"]*"/.test(heard().split('\n').findLast(Boolean).split('weather')[1] ?? ''), it.reply()) })
  await part('a last time', async it => { await until(it.out, 6000); ok('nothing is held longer than it should be: the next one goes out by itself', it.out() === 1) })
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
srv.kill('SIGTERM'); await new Promise(r => { srv.on('exit', r); setTimeout(r, 6000) }); site.close(); site.closeAllConnections(); await wait(500); rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); console.log(`idle: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
