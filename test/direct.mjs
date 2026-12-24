// Remembering, instant commands, pointing and suggestions, through the whole service with real Claude. The words arrive as
// the Mac bar sends them. Throwaway browser, own folder and port, no real volume. Usage: node test/direct.mjs <keep|at-once|point|next>
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ScreenDriver } from '../core/driver.mjs'
import { board } from './board.mjs'

const part = process.argv[2], src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), wait = ms => new Promise(r => setTimeout(r, ms)), checks = [], ok = (n, g, m = '') => { checks.push(!!g); console.log(g ? 'PASS' : 'FAIL', n, m || '') }
const base = mkdtempSync(path.join(os.tmpdir(), 'qh-direct-')), home = path.join(base, 'home'), port = { keep: 5101, 'at-once': 5111, point: 5121, next: 5131 }[part]; mkdirSync(home)
const set = JSON.stringify({ access: process.env.ACCESS ?? 'full', model: process.env.MODEL ?? 'quick', show: part === 'point' }); writeFileSync(path.join(home, 'settings.json'), set)
let child, run, got = [], out = ''
const until = async (test, ms = 30000, from = 0) => { for (const end = Date.now() + ms; Date.now() < end; await wait(15)) { const m = got.find(m => m.at >= from && test(m)); if (m) return m } return null }, is = (type, re = /./) => m => m.type === type && re.test(m.text ?? m.state ?? '{}')
const file = n => { try { return readFileSync(path.join(home, n), 'utf8') } catch { return '' } }, post = (p, b = {}) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'x-claudius-key': run.key }, body: JSON.stringify(b) })
async function start() {
  got = []; run = null; rmSync(path.join(home, 'running.json'), { force: true }); child = spawn('node', [path.join(src, 'start.mjs'), '--no-open', '--quiet'], { env: { ...process.env, CLAUDIUS_HOME: home, CLAUDIUS_PORT: String(port), CLAUDIUS_FRESH: '1', CLAUDIUS_NO_EVERYDAY: '1', ...(part === 'point' && { CLAUDIUS_ONLY: 'Practice Board' }) }, stdio: ['ignore', 'pipe', 'inherit'] }); child.stdout.on('data', d => { out += d })
  for (let i = 0; i < 300 && !run; i++) { await wait(100); try { run = JSON.parse(file('running.json')) } catch {} }
  fetch(`http://127.0.0.1:${port}/events?draws=1`, { headers: { 'x-claudius-key': run.key } }).then(async r => { let s = ''; for await (const c of r.body) { s += new TextDecoder().decode(c); const l = s.split('\n'); s = l.pop(); for (const x of l) if (x) { const m = { ...JSON.parse(x), at: Date.now() }; got.push(m); if (process.env.TRACE && !['point', 'settings', 'words'].includes(m.type)) console.log('  ', x.slice(0, 300)) } } }).catch(() => {})
  await until(is('state', /ready/), 20000); await wait(300)
}
const stop = async () => { child.kill('SIGTERM'); for (let i = 0; i < 60 && child.exitCode === null; i++) await wait(100) }
// Says something and waits for the answer. Gives the last words, the time until the first and the last of them, and whether Claude was asked.
async function ask(text, more = {}) {
  const t = Date.now(); await post('/tell', { text, ...more }); const first = await until(m => ['words', 'said', 'note'].includes(m.type) || is('state', /ready/)(m), 40000, t); const claude = got.some(m => m.at >= t && m.type === 'state' && m.state === 'working')
  if (claude) await until(is('state', /ready|stopped/), 60000, first?.at ?? t); await wait(120); const since = got.filter(m => m.at >= t), said = since.filter(m => m.type === 'said').at(-1)
  return { text: said?.text ?? since.find(m => m.type === 'note')?.text ?? '', first: (first?.at ?? 0) - t, all: (said?.at ?? 0) - t, claude, since, next: since.find(m => m.type === 'next')?.list ?? [] }
}
let app = null, eye = null
try {
  if (part !== 'point') await start()
  if (part === 'keep') {
    let r = await ask('Remember that I want every price in Swedish kronor.'); ok('“remember that ...” is done at once, without Claude', /I’ll remember/.test(r.text) && !r.claude && r.all < 300, `${r.all} ms: ${r.text}`); ok('  in their own words, in the settings', JSON.parse(file('settings.json')).instructions === 'I want every price in Swedish kronor')
    r = await ask('In which currency do I like to see prices? One word.'); ok('Claude knows it in the same conversation', /kron|sek/i.test(r.text), r.text)
    r = await ask('Remember that my password is tulip-73-river.'); ok('a password is not kept', /don’t save/.test(r.text) && !r.claude, r.text); ok('  and stands nowhere', !/tulip/.test(file('settings.json') + file('diary.log') + JSON.stringify(got)))
    r = await ask('Remember that Sara is allergic to nuts', { heard: true, loud: false }); ok('talk in the room that is not surely meant for it is not kept', !/Sara/.test(file('settings.json')), r.text)
    r = await ask('Claudius, remember that Sara is allergic to nuts', { heard: true, loud: false }); ok('by name it is', /Sara/.test(file('settings.json')) && !r.claude, r.text)
    r = await ask('Forget that I want prices in kronor.', { heard: true, held: true }); ok('“forget that ...”', /Forgotten/.test(r.text) && !/kronor/.test(file('settings.json')), r.text)
    await stop(); await start(); r = await ask('What must I never cook for Sara, and which currency do I prefer? If you do not know one, say unknown.'); ok('after a restart it knows what is kept, and not what was dropped', /nut/i.test(r.text) && !/kron/i.test(r.text), r.text)
    r = await ask('Remember this for me.'); ok('what it cannot keep, it says', /remember that|sentence/i.test(r.text), r.text)
  }
  if (part === 'at-once') {
    let r = await ask('Volume to 35%.', { heard: true, held: true }); ok('the volume', r.text === 'Volume 35%.' && !r.claude && r.all < 300, `${r.all} ms: ${r.text}`); r = await ask('Turn it down a bit'); ok('  a bit less', r.text === 'Volume 29%.', r.text); r = await ask('Turn the volume up a lot'); ok('  a lot more', r.text === 'Volume 59%.', r.text); r = await ask('mute', { heard: true, held: true }); ok('“mute” with nothing playing silences the Mac', /sound of this Mac is off/.test(r.text) && !r.claude, r.text)
    let t = Date.now(); await post('/tell', { text: 'volume down', heard: true, loud: true }); await wait(300); ok('  “volume down” over other sound, without the name', got.some(m => m.at >= t && is('said', /44%/)(m))); t = Date.now(); await post('/tell', { text: 'volume up', heard: true, loud: true }); await wait(300); ok('  but not “volume up”', !got.some(m => m.at >= t && m.type === 'said'))
    app = await board(); r = await ask('Open Practice Board.', { heard: true, held: true }); ok('opens an app', r.text === 'Practice Board is open.' && !r.claude && r.all < 1500, `${r.all} ms: ${r.text}`)
    r = await ask('Which app did you open for me just now? Only its name.'); ok('Claude knows about it', /practice board/i.test(r.text), r.text)
    t = Date.now(); await post('/tell', { text: 'Open example.com' }); let d = await until(is('said'), 30000, t); ok('opens a website', /example\.com is open/.test(d?.text ?? ''), d && `${d.at - t} ms: ${d.text}`); ok('  and is ready again', (await until(is('state', /ready/), 3000, t)) !== null); t = Date.now(); await post('/tell', { text: 'Go to example.org please' }); d = await until(is('said'), 30000, t); ok('  the second one is faster', /example\.org is open/.test(d?.text ?? ''), d && `${d.at - t} ms`)
    r = await ask('What is the heading of the page that is open? Only the heading.'); ok('Claude can go on there', /example domain/i.test(r.text), `${r.all} ms: ${r.text}`)
    r = await ask('Open Keychain Access'); ok('an app that is off limits stays shut, and Claude says so', r.claude && /password|limit|can’t|can't|cannot/i.test(r.text), r.text)
    t = Date.now(); post('/tell', { text: 'Go to example.net' }); await until(is('doing', /Opening/), 5000, t); await post('/stop'); await wait(2500); ok('Stop during opening', !got.some(m => m.at >= t && is('said', /is open/)(m)) && got.filter(m => m.type === 'state').at(-1).state !== 'working', got.filter(m => m.type === 'state').at(-1).state)
  }
  if (part === 'next') {
    const tries = [['Which three films by Hayao Miyazaki should I see first? Names only.', 1], ['Open example.com and tell me what the page is for, in one sentence.', 1], ['Explain in two sentences what a heat pump is.', 1], ['Should I learn the piano or the guitar? Ask me one question first.', 1], ['Thanks, that is all.', 0], ['Hi', 0]]
    for (const [q, want] of tries) { const r = await ask(q); ok(want ? 'suggests something that fits' : 'suggests nothing in small talk', want ? r.next.length > 0 && r.next.length <= 3 && r.next.every(s => s.split(/\s+/).length <= 8) : !r.next.length, `${r.first} ms, ${r.all} ms · ${r.text.slice(0, 110).replace(/\n/g, ' ')} → ${r.next.join(' | ') || 'none'}`); ok('  never shown as text', !r.since.some(m => ['words', 'said'].includes(m.type) && /»/.test(m.text))) }
    await post('/settings', { suggest: false }); const r = await ask('Explain in two sentences what a fridge does.'); ok('switched off', !r.next.length && !/»/.test(r.text))
  }
  if (part === 'point') {
    app = await board(); eye = new ScreenDriver(); await eye.start(); await start()
    const wins = async () => (await eye.call('list_windows', { on_screen_only: true })).data.windows ?? [], w = (await wins()).find(w => w.app_name === app.name)
    const all = (await eye.call('get_window_state', { pid: w.pid, window_id: w.window_id, tree_format: 'elements', include_screenshot: false, max_elements: 200 })).data.elements, at = name => { const f = all.find(e => (e.label ?? e.title) === name && e.frame?.w)?.frame; return f && [f.x + f.w / 2, f.y + f.h / 2] }
    if (process.env.TRACE) console.log(all.map(e => `${e.role} ${e.label ?? e.title ?? ''}`).join(', '))
    // Only when the practice window is really the one in front there. Otherwise a picture of something private could be taken.
    const free = async p => { const top = async () => (await wins()).filter(v => !/^claudius$/i.test(v.app_name) && p[0] >= v.bounds.x && p[1] >= v.bounds.y && p[0] <= v.bounds.x + v.bounds.width && p[1] <= v.bounds.y + v.bounds.height).sort((a, b) => b.z_index - a.z_index)[0]?.app_name; for (let i = 0; i < 6 && await top() !== app.name; i++) await app.show('front', 500); return await top() === app.name }
    const names = (process.env.NAMES ?? 'Draw,Save,Show tip').split(',').filter(at)
    for (const n of names) { if (!await free(at(n))) { ok('the practice window is in front', false); break } const r = await ask('What does it say on this button? Only its words.', { heard: true, held: true, at: at(n) }); ok(`“this” is the button ${n}`, r.text.toLowerCase().includes(n.toLowerCase()), `first word after ${r.first} ms: ${r.text}; ${/looked where.*/.exec(file('diary.log').split('\n').filter(l => /looked/.test(l)).at(-1) ?? '')?.[0]}`); ok('  answered from the picture, without another look', !r.since.some(m => m.type === 'using' && m.name)) }
    if (await free(at('Draw'))) { await app.show('none'); const r = await ask('Click this.', { heard: true, held: true, at: at('Draw') }); ok('“click this” presses it', app.said().some(s => s.what === 'Draw'), `${r.all} ms: ${r.text}`) }
    if (await free(at('Draw'))) { const r = await ask('Tell me the time zone of Oslo.', { heard: true, held: true, at: at('Draw') }), n = file('diary.log').split('\n').filter(l => /looked/.test(l)).length; ok('no picture when the words point at nothing', n === names.length + 1, `${n} pictures`) }
  }
} catch (e) { ok('no error', false, e.stack) }
await stop(); app?.close(); eye?.close(); rmSync(base, { recursive: true, force: true })
console.log(`${checks.filter(Boolean).length} of ${checks.length}`); process.exit(checks.length && checks.every(Boolean) ? 0 : 1)
