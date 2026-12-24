// Two questions at the same moment, through the whole service: a stand-in for Claude asks for two apps at once, and nothing
// is allowed, so no app is looked at. With its own folder and port. macOS only, needs the screen driver. No Claude involved.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = mkdtempSync(path.join(os.tmpdir(), 'qh-two-')), home = path.join(base, 'home'), checks = [], wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }
writeFileSync(path.join(base, 'claude'), `#!${process.execPath}
const fs=require('fs'),a=process.argv,say=m=>console.log(JSON.stringify(m)),hands=JSON.parse(fs.readFileSync(a[a.indexOf('--mcp-config')+1],'utf8')).mcpServers.hands.env
require('readline').createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);if(m.type!=='user')return;say({type:'user',isReplay:true,uuid:m.uuid})
const s=require('net').connect(hands.CLAUDIUS_SOCKET),got=[];s.write(JSON.stringify({token:hands.CLAUDIUS_TOKEN})+'\\n')
;['Calculator','Chess'].forEach((app,id)=>s.write(JSON.stringify({id,method:'call',params:{name:'look',arguments:{app}}})+'\\n'))
require('readline').createInterface({input:s}).on('line',l=>{got.push(l);if(got.length===2){fs.writeFileSync(${JSON.stringify(path.join(base, 'got'))},got.join('\\n'));s.end();say({type:'result',subtype:'success',is_error:false,duration_ms:1})}})}).on('close',()=>process.exit(0))
`, { mode: 0o755 })
const srv = spawn(process.execPath, [path.join(src, 'start.mjs'), '--quiet', '--no-open'], { env: { ...process.env, PATH: `${base}:${process.env.PATH}`, CLAUDIUS_HOME: home, CLAUDIUS_PORT: '5111', CLAUDIUS_FRESH: '1', CLAUDIUS_NO_EVERYDAY: '1' }, stdio: ['ignore', 'ignore', 'inherit'] })
const run = () => { try { return JSON.parse(readFileSync(path.join(home, 'running.json'), 'utf8')) } catch { return null } }, until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const r = f(); if (r) return r } return null }
try {
  const r = await until(run); if (!r) throw new Error('It did not start.'); const call = async (where, body) => (await fetch(`http://127.0.0.1:${r.port}${where}`, { method: 'POST', headers: { 'x-claudius-key': r.key }, body: JSON.stringify(body) })).status
  const events = async () => { const c = new AbortController(), e = await fetch(`http://127.0.0.1:${r.port}/events`, { headers: { 'x-claudius-key': r.key }, signal: c.signal }), rd = e.body.pipeThrough(new TextDecoderStream()).getReader(), list = []; let rest = ''; (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; const l = (rest + value).split('\n'); rest = l.pop(); for (const x of l) if (x) list.push(JSON.parse(x)) } } catch {} })(); return { list, end: () => c.abort() } }
  const bar = await events(), asks = () => bar.list.filter(m => m.type === 'ask'); await until(() => bar.list.some(m => m.type === 'live')); await call('/tell', { text: 'Look at both.' })
  await until(() => asks().length); await wait(1500); ok('only one of two questions is shown', asks().length === 1 && asks()[0].job === null, asks().map(a => a.title).join(' | ')); const first = asks()[0]
  const late = await events(); await until(() => late.list.some(m => m.type === 'live')); ok('a bar that joins now sees the same one', late.list.filter(m => m.type === 'ask').map(m => m.id).join() === first.id); late.end()
  ok('the first can be answered', await call('/answer', { id: first.id, reply: 'no' }) === 204 && await until(() => asks().length === 2), asks().at(-1).title); const second = asks()[1]; ok('then the other one is shown', second.id !== first.id && second.title !== first.title)
  ok('an answer to the one that is gone is refused', await call('/answer', { id: first.id, reply: 'yes' }) === 409); await call('/tell', { text: 'yes' }); await wait(100); ok('nor does a typed yes that was on its way', !bar.list.some(m => m.type === 'answered' && m.id === second.id) && bar.list.some(m => m.type === 'note' && /Type yes again/.test(m.text)))
  await call('/answer', { id: second.id, reply: 'yes' }); await wait(100); ok('a second press at once does not allow it', !bar.list.some(m => m.type === 'answered' && m.id === second.id))
  await call('/tell', { text: 'yes', heard: true }); await wait(100); ok('a spoken yes from an open microphone does not either', !bar.list.some(m => m.type === 'answered' && m.id === second.id) && bar.list.some(m => m.type === 'note' && /press the button/.test(m.text)))
  await call('/tell', { text: 'no' }); ok('a typed no answers it', await until(() => bar.list.some(m => m.type === 'answered' && m.id === second.id && m.reply === 'no'))); const both = await until(() => { try { return readFileSync(path.join(base, 'got'), 'utf8').split('\n') } catch { return null } }); ok('both calls got their no', both?.length === 2 && both.every(l => /did not allow/.test(l))); bar.end()
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
srv.kill('SIGTERM'); await new Promise(r => { srv.on('exit', r); setTimeout(r, 6000) }); rmSync(base, { recursive: true, force: true }); console.log(`questions: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
