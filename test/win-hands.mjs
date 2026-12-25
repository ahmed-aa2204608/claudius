// The hands on a real Windows computer: the real driver, the real helper, and two windows of our own that write down what reaches
// them. No Claude, no other program: only the trial program may be used, and whoever else is named gets a no.
//   node test/win-hands.mjs <path of Rig.exe> [part of a name]
// Takes about a minute. The mouse and the keyboard must be free, because some steps need the front.
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

if (process.platform !== 'win32') { console.log('This one is only for Windows.'); process.exit(3) }
const RIG = path.resolve(process.argv[2] ?? ''), only = process.argv[3]; if (!/\.exe$/i.test(RIG) || !existsSync(RIG)) { console.log('Say where Rig.exe is: node test/win-hands.mjs <path>'); process.exit(3) }
const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-hands-')); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_NO_EVERYDAY = '1'
const { ScreenDriver } = await import('../core/driver.mjs'), { Screen } = await import('../core/screen.mjs'), { Hands } = await import('../core/hands.mjs'), { helper } = await import('../core/os/win.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), checks = [], short = x => String(typeof x === 'string' ? x : JSON.stringify(x) ?? '').replace(/\s+/g, ' ').slice(0, 260)
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, short(extra)) }, tell = (n, x) => console.log('    ', n, short(x)), within = (a, b, by) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= by)

// The two windows, and the one that watches the front and moves things as a person would.
async function open(who, ...more) {
  const log = path.join(dir, `${who}.log`), child = spawn(RIG, ['window', '--who', who, '--log', log, ...more], { stdio: 'ignore' }), all = () => existsSync(log) ? readFileSync(log, 'utf8').split('\n').slice(0, -1).map(l => JSON.parse(l)) : []
  let shown; for (let i = 0; i < 200 && !(shown = all().find(e => e.what === 'shown')); i++) await wait(50); if (!shown) throw new Error(`the window ${who} did not open`)
  const since = n => { const len = statSync(log).size - n, b = Buffer.alloc(len), f = openSync(log, 'r'); readSync(f, b, 0, len, n); closeSync(f); return b.toString('utf8').split('\n').slice(0, -1).map(l => JSON.parse(l)) }
  let from = statSync(log).size; return { child, pid: child.pid, ...shown.more, all, fresh: () => { const l = since(from); from = statSync(log).size; return l } }
}
const watcher = spawn(RIG, ['helper'], { stdio: ['pipe', 'pipe', 'ignore'] }), open_ = new Map(); let next = 1; const typed = []
readline.createInterface({ input: watcher.stdout }).on('line', l => { const m = JSON.parse(l); if (m.typed) typed.push(m); if (open_.has(m.id)) { open_.get(m.id)(m); open_.delete(m.id) } })
const rig = (what, more = {}) => new Promise((yes, no) => { const id = next++, t = setTimeout(() => { open_.delete(id); no(new Error(`${what}: no answer`)) }, 8000); open_.set(id, m => { clearTimeout(t); m.error ? no(new Error(`${what}: ${m.error}`)) : yes(m.r) }); watcher.stdin.write(JSON.stringify({ id, do: what, ...more }) + '\n') })

const target = await open('target', '--title', 'Trial window', '--at', '40,40,470,520'), person = await open('person', '--title', 'Person writes here', '--at', '620,40,480,400', '--plain')
let hands_, still = 99999; const asked = [], driver = new ScreenDriver()
const screen = new Screen({ driver, idle: async () => still, ask: async q => { asked.push(q.title); return /^Let Claudius use rig\b/i.test(q.title) ? 'yes' : 'no' } }), hands = hands_ = new Hands(screen)
const look = more => screen.call('look', { app: 'Rig', window: 'Trial', ...more }, hands), act = (...steps) => screen.call('act', { app: 'Rig', window: 'Trial', steps }, hands), of = (l, what) => l.filter(e => e.what === what), last = (l, box) => l.filter(e => e.what === 'text' && e.more.of === box).at(-1)?.more.text
const atFront = async w => { const [x, y, wide] = await rig('rect', { hwnd: w.hwnd }); for (let i = 0; i < 5 && (await rig('front')).pid !== w.pid; i++) { await rig('click', { x: x + wide - 200, y: y + 14 }); await wait(150) } await wait(100); return (await rig('front')).pid === w.pid }
const into = async name => { const [x, y, w, h] = target.spots[name]; await atFront(target); await rig('click', { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }); await wait(150) }
const gone = pid => { try { process.kill(pid, 0); return false } catch { return true } }
// What each question to the driver took, for each part.
const times = new Map(), plain_ = driver.call.bind(driver); driver.call = async (n, a) => { const t = Date.now(); try { return await plain_(n, a) } finally { const l = times.get(n) ?? []; l.push(Date.now() - t); times.set(n, l) } }, spent = () => { tell('time (with waiting in line):', [...times].map(([n, l]) => `${n} ${l.length}x ${Math.round(l.reduce((a, b) => a + b) / l.length)} ms`).join(', ')); times.clear() }
const part = async (n, f) => { if (only && !n.includes(only)) return; spent(); console.log(`\n${n}`); still = 99999; target.fresh(); person.fresh(); try { await f() } catch (e) { ok(`${n}: ${e.message}`, false, e.stack?.split('\n')[1]) } }

try {
  let t = Date.now(); await driver.start(); ok('the driver starts', driver.alive, `${Date.now() - t} ms`); ok('the helper answers', (await helper.ask('idle')).ok, await helper.ask('idle'))
  t = Date.now(); const first = await look(); ok('the window is read', /Press me/.test(first.controls ?? ''), first.error ?? `${Date.now() - t} ms`); tell('list:', first.controls); tell('asked:', asked)

  await part('places: the reading and the picture count from the same corner', async () => {
    const state = more => driver.call('get_window_state', { pid: target.pid, window_id: target.hwnd, ...more }), find = (r, l) => r.data.elements?.find(e => e.label === l || e.name === l), box = e => e?.frame && [e.frame.x, e.frame.y, e.frame.w, e.frame.h]
    const plain = await state({ tree_format: 'elements', include_screenshot: false }), both = await state({ tree_format: 'elements', include_screenshot: true, max_image_dimension: 1280 }); for (const [l, k] of [['Press me', 'pressMe'], ['Tick me', 'tick']]) {
      ok(`${l}: read without a picture, it is where it really is`, within(box(find(plain, l)), target.spots[k], 2), { read: box(find(plain, l)), real: target.spots[k] }); ok(`${l}: the same with a picture`, within(box(find(both, l)), target.spots[k], 2), box(find(both, l))) }
    tell('an element', (both.data.elements ?? []).find(e => /button/i.test(e.role))); tell('window_bounds', both.data.window_bounds); tell('listed', (await driver.call('list_windows', { pid: target.pid })).data.windows?.map(w => [w.title, w.bounds])); tell('really', await rig('rect', { hwnd: target.hwnd })); tell('picture', [both.data.screenshot_width, both.data.screenshot_height])
  })
  const at = async name => { const [x, y, w, h] = target.spots[name], view = screen.views.get(screen.last.bundle_id), b = (await driver.call('list_windows', { pid: target.pid })).data.windows.find(w => w.window_id === target.hwnd).bounds; return { x: (x + w / 2 - b.x) / view.shot, y: (y + h / 2 - b.y) / view.shot } }
  await part('presses: by name, by position, after the window moved', async () => {
    let t = Date.now(), r = await act({ do: 'click', name: 'Press me' }); await wait(200); let l = target.fresh(); ok('by name, exactly once', of(l, 'press').length === 1, `${Date.now() - t - 200} ms ${r.note ?? r.error ?? ''}`)
    const p = await look({ picture: true }); ok('there is a picture', !!p.image, p.note ?? p.error); const spot = await at('spotButton'); t = Date.now(); r = await act({ do: 'click_at', ...spot }); await wait(200); l = target.fresh(); ok('by position, exactly once and at the right place', of(l, 'spot').length === 1 && !of(l, 'press').length, `${Date.now() - t - 200} ms ${r.note ?? r.error ?? ''} ${l.map(e => e.what)}`)
    const [x, y, w, h] = await rig('rect', { hwnd: target.hwnd }); await rig('place', { hwnd: target.hwnd, after: 0, x: x + 60, y: y + 90, w, h }); await wait(300); for (const k in target.spots) { target.spots[k][0] += 60; target.spots[k][1] += 90 } target.fresh()
    r = await act({ do: 'click_at', ...spot }); await wait(250); l = target.fresh(); ok('moved meanwhile: the right button, or nothing and a word about it', !of(l, 'press').length && !of(l, 'tick').length && (of(l, 'spot').length === 1 || !!(r.note ?? r.error)), { events: l.map(e => e.what), note: r.note ?? r.error })
    await look({ picture: true }); r = await act({ do: 'click_at', ...await at('spotButton') }); await wait(200); ok('after a new look it is right again', of(target.fresh(), 'spot').length === 1, r.note ?? r.error)
    r = await act({ do: 'click', name: 'Tick me' }, { do: 'click', name: 'Dublin' }); await wait(200); l = target.fresh(); ok('a box to tick and a line of a list', of(l, 'tick').length === 1 && of(l, 'list').at(-1)?.more === 'Dublin', r.note ?? r.error ?? l.map(e => e.what))
  })
  await part('texts: two lines never send a chat message', async () => {
    let r = await act({ do: 'type', name: 'Chat message', text: 'first line\nsecond line' }); await wait(300); let l = target.fresh(); ok('into the field by its name: nothing is sent', !of(l, 'sent').length, r.note ?? r.error); ok('  and both lines are there', /^first line\r?\n?second line$|^first line\r\nsecond line$/.test(last(l, 'chat') ?? ''), last(l, 'chat') ?? r)
    await rig('settext', { hwnd: target.handles.chat, text: '' }); await into('chat'); target.fresh(); r = await act({ do: 'type', text: 'one\ntwo' }); await wait(300); l = target.fresh(); ok('where the cursor is: refused, and nothing is sent', !of(l, 'sent').length && !(last(l, 'chat') ?? '').includes('two') && r.status !== 'done', r.note ?? r.error)
    r = await act({ do: 'set', name: 'Short field', text: 'Grüße, مرحبا 40 €' }); await wait(200); ok('other letters arrive as they are', last(target.fresh(), 'field') === 'Grüße, مرحبا 40 €', r.note ?? r.error)
  })
  await part('keys: cmd is Ctrl, and a made-up key is refused', async () => {
    let r = await act({ do: 'key', keys: ['cmd', 's'] }); await wait(300); let l = target.fresh(); ok('cmd+s arrives as Ctrl+S, once', of(l, 'menu').length === 1, r.note ?? r.error ?? l)
    r = await act({ do: 'key', keys: ['Entr'] }); await wait(150); l = target.fresh(); ok('Entr is refused', r.status !== 'done' && !of(l, 'key').length, r.note ?? r.error)
    r = await act({ do: 'menu', path: ['File', 'Save note'] }); await wait(300); ok('a menu by its path, once', of(target.fresh(), 'menu').length === 1, r.note ?? r.error)
  })
  await part('nothing comes to the front while somebody writes', async () => {
    await atFront(person); await rig('fronts'); person.fresh(); still = 40; const text = 'The person goes on writing here without being disturbed by anything. '.repeat(2); rig('typing', { text, gap: 55 }).catch(() => {}); await wait(300)
    const r = [await act({ do: 'click', name: 'Press me' }, { do: 'set', name: 'Short field', text: 'done meanwhile' }), await act({ do: 'key', keys: ['ctrl', 's'] })]; for (let i = 0; i < 120 && !typed.length; i++) await wait(100); await wait(200)
    const l = target.fresh(), f = (await rig('fronts')).filter(x => x.w.pid !== person.pid && x.w.pid !== 0); ok('their window stayed in front', !f.length, f.slice(0, 3)); const theirs = person.fresh().filter(e => e.what === 'text').at(-1)?.more.text; ok('every letter of theirs arrived', theirs?.endsWith(text), theirs); ok('the press and the text were done behind it', of(l, 'press').length === 1 && last(l, 'field') === 'done meanwhile', r[0].note ?? r[0].error); tell('Ctrl+S meanwhile:', r[1].note ?? r[1].status)
  })
  await part('a password field', async () => {
    if (!target.spots.secret) return tell('left out:', 'this Rig.exe has no field called secret'); await into('secret'); target.fresh(); tell('the helper says', await helper.ask('password')); const r = await act({ do: 'type', text: 'hunter' }); await wait(300); ok('nothing is typed where the cursor is', !of(target.fresh(), 'secret').length && r.status !== 'done', r.note ?? r.error)
    const seen = await look({ find: 'Secret' }); ok('its contents are never in the list', !/hunter/.test(JSON.stringify(seen)), seen.controls ?? seen.error)
  })
  await part('the driver ends in the middle of a press', async () => {
    const was = driver.child.pid, going = act({ do: 'click', name: 'Press me' }); await wait(3); driver.child.kill(); const r = await going; await wait(1200); const n = of(target.fresh(), 'press').length; ok('there is no second press', n <= 1, `${n} presses, ${r.note ?? r.error ?? r.status}`)
    const r2 = await act({ do: 'click', name: 'Press me' }); await wait(250); ok('a new driver goes on', of(target.fresh(), 'press').length === 1 && driver.child.pid !== was, r2.note ?? r2.error)
  })
  await part('what is off limits', async () => {
    const r = await screen.call('open_app', { app: 'cmd' }, hands), q = await screen.call('look', { app: 'Windows PowerShell' }, hands); ok('a command window cannot be opened or read', !!r.error && !!q.error, [r.error, q.error]); tell('asked:', [...new Set(asked)])
  })
  const pid = driver.child.pid; screen.close(); for (let i = 0; i < 40 && !gone(pid); i++) await wait(50); ok('the driver is gone afterwards', gone(pid))
} finally {
  try { driver.close() } catch {} for (const c of [target.child, person.child, watcher]) c.kill(); helper.close?.(); await wait(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  console.log(`\nwin-hands: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.length && checks.every(Boolean) ? 0 : 1)
}
