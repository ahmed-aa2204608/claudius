import assert from 'node:assert/strict'
import test from 'node:test'
import { Hands } from '../core/hands.mjs'
import { toPng } from '../core/play.mjs'
import { Screen } from '../core/screen.mjs'
import { differ, legs, plainly, strokes } from '../core/touch.mjs'
import './system.mjs'        // no real Windows helper

// A drawing program that is only a picture. deaf: what reaches it in the background does nothing, and nobody says so. refuses: the driver says so.
function drawing({ deaf = false, refuses = false, still = false, app = { name: 'Sketch', bundle_id: 'org.example.sketch' }, controls = [], quiet = async () => 1e6, reply = 'yes', seen = [], noText = false, onText = () => {}, age = async () => Infinity, pointer = { x: 5, y: 5 }, system = process.platform } = {}) {
  const log = [], asked = [], bounds = { x: 100, y: 50, width: 800, height: 600 }; let marks = 0, front = 9
  const elements = () => [{ role: 'AXWindow', label: 'W', frame: { x: 100, y: 50, w: 800, h: 600 } }, ...controls].map((e, i) => ({ ...e, element_index: i, element_token: `s:${i}` }))
  const image = () => { const b = Buffer.alloc(80 * 60 * 3, 255); for (let i = 0; i < marks * 60; i++) b[(i + 800) * 3] = 0; return { data: toPng(80, 60, b).toString('base64'), mimeType: 'image/png' } }
  const driver = { dir: '/tmp', permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ ...app, pid: 1, running: true }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'W', bounds: { ...bounds }, layer: 0, is_on_screen: true, z_index: front === 1 ? 10 : 5 }, ...(a.pid ? [] : [{ pid: 9, window_id: 90, title: 'Theirs', app_name: 'Theirs', bounds: { ...bounds }, layer: 0, is_on_screen: true, z_index: front === 9 ? 10 : 5 }])] } }
    if (name === 'get_window_state') return { ok: true, text: '', data: { elements: a.include_accessibility_tree === false ? undefined : elements(), observations: a.include_accessibility_tree === false ? undefined : seen.map(o => ({ ...o })), ...(a.include_screenshot && { screenshot_width: 800, window_bounds: { ...bounds } }) }, ...(a.include_screenshot && { image: image() }) }
    if (name === 'bring_to_front') { front = a.pid; log.push(`front ${a.pid}`); return { ok: true, data: {}, text: '' } }
    if (name === 'get_cursor_position') return { ok: true, data: { ...pointer }, text: '' }
    if (name !== 'run_steps') { log.push(name); return { ok: true, data: {}, text: '' } }
    const back = a.delivery_mode === 'background'; for (const s of a.steps) log.push(`${back ? 'back' : 'real'} ${s.tool} ${[s.args.x ?? s.args.from_x, s.args.y ?? s.args.from_y, s.args.to_x, s.args.to_y].filter(n => n !== undefined).map(Math.round).join()}${s.args.text ?? s.args.key ?? s.args.keys ?? ''}${s.args.count ? ` x${s.args.count}` : ''}${s.args.element_token ? ` ${s.args.element_token}` : ''}${s.args.modifier ? ` ${s.args.modifier}` : ''}`)
    if (back && refuses) return { ok: false, text: 'background_unavailable: this toolkit ignores background mouse events', data: { steps: [{ ok: false }] } }
    if (noText && a.steps.some(s => s.tool === 'type_text' && s.args.x === undefined)) return { ok: false, text: 'type_text ERROR (action): Background input refused (no_focused_text_input): the focused element in this window is not a text input', data: { steps: [{ ok: false }] } }
    for (const s of a.steps) onText(s, back)
    if (!still && !(back && deaf)) marks += a.steps.length
    return { ok: true, data: { steps: a.steps.map(() => ({ ok: true })) }, text: '' }
  } }
  const screen = new Screen({ driver, system, idle: quiet, age, ask: async q => { if (q.kind !== 'app') asked.push(q.title); return q.kind === 'app' ? 'yes' : reply } }), hands = new Hands(screen)
  return { screen, log, asked, bounds, look: () => screen.call('look', { app: app.name, picture: true }, hands), act: async (...steps) => { log.length = 0; return screen.call('act', { app: app.name, steps }, hands) } }
}
const f = (x, y, w = 80, h = 30) => ({ x: 100 + x, y: 50 + y, w, h }), button = (label, x, y, role = 'AXButton') => ({ role, label, parent_index: 0, frame: f(x, y) })

test('a step at a point is seen to work, and brings a picture', async () => {
  const d = drawing(); await d.look(); const r = await d.act({ do: 'click_at', x: 300, y: 200 }); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log, ['back click 300,200']); assert.ok(r.now.image)
})
test('where nothing arrives in the background, it is tried once in front, and the next time at once', async () => {
  const d = drawing({ deaf: true }); await d.look(); let r = await d.act({ do: 'click_at', x: 300, y: 200 }); assert.equal(r.status, 'done'); assert.deepEqual(d.log, ['back click 300,200', 'front 1', 'real click 300,200'])
  r = await d.act({ do: 'click_at', x: 310, y: 210 }); assert.deepEqual(d.log, ['real click 310,210']); d.screen.giveBack(); await new Promise(r => setTimeout(r, 60)); assert.equal(d.log.at(-1), 'front 9')       // and the window from before comes back
  const e = drawing({ refuses: true }); await e.look(); r = await e.act({ do: 'drag', from: [10, 100], to: [200, 100] }); assert.equal(r.status, 'done', r.note); assert.deepEqual(e.log, ['back drag 10,100,200,100', 'front 1', 'real drag 10,100,200,100'])
  await e.act({ do: 'drag', from: [10, 120], to: [200, 120] }); assert.deepEqual(e.log, ['real drag 10,120,200,120'])
})
test('never a second try for what was asked about, for a switch or in a chat app', async () => {
  const d = drawing({ deaf: true, controls: [button('Send', 200, 200), button('Loud', 400, 200, 'AXCheckBox')] }); await d.look(); let r = await d.act({ do: 'click_at', x: 220, y: 210 }); assert.deepEqual(d.asked, ['Press “Send”?']); assert.deepEqual(d.log, ['back click 220,210'])
  r = await d.act({ do: 'click_at', x: 420, y: 210 }); assert.deepEqual(d.log, ['back click 420,210']); assert.match(r.hint, /changed nothing/)
  const c = drawing({ deaf: true, app: { name: 'Slack', bundle_id: 'com.tinyspeck.slackmacgap' } }); await c.look(); await c.act({ do: 'click_at', x: 300, y: 300 }); assert.equal(c.asked.length, 1); assert.deepEqual(c.log, ['back click 300,300'])
})
test('a drag or a turn of the wheel that changes nothing is not called done', async () => {
  const d = drawing({ still: true }); await d.look(); let r = await d.act({ do: 'drag', from: [10, 100], to: [200, 100] }); assert.equal(r.status, 'failed'); assert.match(r.note, /changed nothing/)
  r = await d.act({ do: 'scroll', direction: 'down' }); assert.equal(r.status, 'failed'); assert.match(r.note, /Nothing moved/)
  assert.match((await d.act({ do: 'click_at', x: 10, y: 100 })).hint, /changed nothing/)
})
test('the wheel turns in the middle of the window when nothing is named, and no keys are pressed', async () => {
  const d = drawing(); await d.look(); const r = await d.act({ do: 'scroll', direction: 'down', amount: 60 }); assert.equal(r.status, 'done'); assert.deepEqual(d.log, ['back scroll 400,300', 'back scroll 400,300'])
  assert.match((await d.act({ do: 'scroll', with: ['cmd'], x: 5, y: 50 })).note, /cannot be turned while a key is held/)
})
test('drags from point to point go out together, and all of them count', async () => {
  const d = drawing(), go = [0, 1, 2, 3].map(i => ({ do: 'drag', x: 10, y: 100 + i * 20, x2: 200, y2: 100 + i * 20 })); await d.look(); const r = await d.act(...go); assert.equal(r.stepsDone, 4); assert.equal(r.stepsNotDone, 0); assert.equal(d.log.length, 4)
  const e = drawing({ controls: [button('Move to Trash', 500, 300)], reply: 'no' }); await e.look(); const s = await e.act(go[0], { do: 'drag', x: 10, y: 300, x2: 520, y2: 310 }, go[1]); assert.equal(s.stepsDone, 1); assert.equal(e.asked.length, 1); assert.equal(e.log.length, 1)
})
test('a line by hand is a chain of drags, and one that touches a risky button asks', async () => {
  const d = drawing({ controls: [button('Send', 500, 300)], reply: 'no' }); await d.look(); let r = await d.act({ do: 'drag', path: [[100, 100], [160, 160], [220, 100]], smooth: true }); assert.equal(r.status, 'done', r.note); assert.ok(d.log.length > 3); assert.match(d.log[0], /drag 100,100/); assert.match(d.log.at(-1), /,220,100$/)
  r = await d.act({ do: 'drag', path: [[100, 100], [520, 310], [100, 400]] }); assert.equal(d.asked.length, 1); assert.equal(d.log.length, 0); await d.act({ do: 'drag', from: [505, 310], to: [515, 310] }); assert.equal(d.asked.length, 2); assert.equal(d.log.length, 0)
})
test('a point counts only in a picture that still fits', async () => {
  const d = drawing(); let r = await d.act({ do: 'click_at', x: 300, y: 200 }); assert.equal(r.status, 'failed'); assert.ok(r.now.image); assert.equal(d.log.length, 0); assert.equal((await d.act({ do: 'click_at', x: 300, y: 200 })).status, 'done')
  d.bounds.width = 700; await new Promise(r => setTimeout(r, 200)); r = await d.act({ do: 'hover', name: 'x', x: 1, y: 1 }, { do: 'click_at', x: 300, y: 200 }); assert.equal(r.status, 'failed'); assert.match(r.note, /another size/); assert.ok(r.now.image)
})
test('keys can be held for a click, which needs the window in front', async () => {
  const d = drawing(); await d.look(); const r = await d.act({ do: 'click_at', x: 300, y: 200, with: ['shift', 'alt'] }); assert.equal(r.status, 'done'); assert.deepEqual(d.log, ['front 1', 'real click 300,200 shift,option'])
})
test('while the person is typing, no window comes forward', { timeout: 15000 }, async () => {
  const d = drawing({ quiet: async () => 20 }); await d.look(); const r = await d.act({ do: 'click_at', x: 300, y: 200, with: ['shift'] }); assert.equal(r.status, 'failed'); assert.match(r.note, /using the mouse or keyboard/); assert.deepEqual(d.log, [])
})
test('a point pressed several times is pressed only while the same thing is there', async () => {
  const list = [button('Next', 200, 200)], d = drawing({ controls: list }); await d.look(); assert.equal((await d.act({ do: 'click_at', x: 220, y: 210, times: 3 })).status, 'done'); assert.equal(d.log.length, 3)
  await d.look(); const inner = d.screen.driver.call; let n = 0; d.screen.driver.call = async (name, a) => { const r = await inner(name, a); if (name === 'run_steps' && ++n === 2) list[0].label = 'Send'; return r }
  const r = await d.act({ do: 'click', name: 'Next', times: 4 }); assert.equal(r.status, 'failed'); assert.match(r.note, /After 2 of 4 times/); assert.equal(d.log.length, 2)
})
test('the same spot pressed several times gets no press too many, though it looks the same after the first', async () => {
  const d = drawing(); await d.look(); const inner = d.screen.driver.call; let n = 0; d.screen.driver.call = async (name, a) => { if (name === 'run_steps' && ++n > 1) { d.log.push('back click'); return { ok: true, data: { steps: [{ ok: true }] }, text: '' } } return inner(name, a) }
  await d.act({ do: 'click_at', x: 300, y: 200, times: 3 }); assert.equal(n, 3); assert.ok(!d.log.some(l => /real|front/.test(l)))
})
test('a curve becomes few straight pieces that stay close to it', () => {
  const round = Array.from({ length: 11 }, (_, i) => [200 + 100 * Math.cos(i / 10 * 2 * Math.PI), 200 + 100 * Math.sin(i / 10 * 2 * Math.PI)]), l = legs(round, { smooth: true }); assert.ok(l.length < 20); for (const [a, b] of l) for (const p of [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]) assert.ok(Math.abs(Math.hypot(p[0] - 200, p[1] - 200) - 100) < 3.5)
  assert.deepEqual(l[0][0], round[0]); assert.deepEqual(l.at(-1)[1].map(Math.round), round[10].map(Math.round)); assert.equal(legs([[0, 0], [100, 0], [100, 50]]).length, 2)
})
test('two pictures are compared point by point', () => {
  const p = (w, n) => ({ w, h: 2, n: 3, data: Buffer.alloc(w * 6, n) }); assert.equal(differ(p(4, 9), p(4, 9)), 0); assert.equal(differ(p(4, 9), p(4, 90)), 8); assert.equal(differ(p(4, 9), p(5, 9)), Infinity); assert.ok(Number.isNaN(differ(null, p(4, 9))))
})

test('controls that come without a handle get a number, are used by their place, and still ask when they are risky', async () => {
  const text = (label, x, y) => ({ role: 'AXStaticText', label, value: label, frame: f(x, y) }), field = { role: 'AXUnknown', label: 'Columns:', value: '2', frame: f(300, 200) }
  const d = drawing({ seen: [text('Columns:', 200, 200), field, { role: 'AXButton', label: 'Erase Disk', frame: f(300, 300) }, text('Academic', 200, 400)], onText: s => { if (s.tool === 'type_text') field.value = s.args.text }, reply: 'no' })
  const r = await d.look(); assert.match(r.controls, /\d+ textfield "Columns:" = "2"/); assert.match(r.controls, /\d+ button "Erase Disk" \(perhaps disabled\)/); assert.match(r.controls, /· text "Academic"/)
  const s = await d.act({ do: 'set', name: 'Columns:', text: '3' }); assert.equal(s.status, 'done', s.note); assert.deepEqual(d.log, ['back click 340,215 x3', 'back type_text 3']); assert.match(s.now.controls, /"Columns:" = "3"/)
  assert.equal((await d.act({ do: 'click', name: 'Academic' })).status, 'done'); assert.deepEqual(d.log, ['back click 240,415'])
  assert.equal((await d.act({ do: 'click', name: 'Erase Disk' })).status, 'failed'); assert.deepEqual(d.asked, ['Press “Erase Disk”?']); assert.equal(d.log.length, 0)
})
test('new words go to the end of the paragraph that was named, and it is said when they land elsewhere', async () => {
  const part = (t, y) => ({ role: 'AXTextArea', label: t, value: t, parent_index: 0, frame: f(100, y, 500, 50) }), a = part('First paragraph here', 100), b = part('Last one', 300), put = (e, t) => { e.label = e.value = e.value + t }
  const d = drawing({ controls: [a, b], onText: s => { if (s.tool === 'type_text') put(a, s.args.text) } }); await d.look(); let r = await d.act({ do: 'type', name: 'First paragraph here', text: ' and more' }); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log, ['back click 596,140', 'back type_text  and more'])
  const c = part('First paragraph here', 100), e = part('Last one', 300), g = drawing({ controls: [c, e], onText: s => { if (s.tool === 'type_text') put(e, s.args.text) } }); await g.look(); r = await g.act({ do: 'type', name: 'First paragraph here', text: ' and more' }); assert.equal(r.status, 'failed'); assert.match(r.note, /went into “Last one and more”/)
})
test('where an app does not say which field has the cursor, text goes there key by key, but only after a press at that point', async () => {
  // On Windows a sign has no key that is the same on every keyboard, so there the whole text goes to the point that was pressed.
  for (const system of ['darwin', 'win32']) {
  const d = drawing({ noText: true, system }); await d.look(); let r = await d.act({ do: 'type', text: '45' }); assert.equal(r.status, 'failed'); assert.match(r.note, /Give the field itself/); assert.ok(!d.log.some(l => /press_key/.test(l)))
  r = await d.act({ do: 'click_at', x: 300, y: 200 }, { do: 'type', text: '4.5' }); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log, ['back click 300,200', 'back type_text 4.5', ...system === 'win32' ? ['back type_text 300,2004.5'] : ['back press_key 4', 'back press_key .', 'back press_key 5']])
  r = await d.act({ do: 'set', x: 300, y: 200, text: '7' }); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log.slice(0, 2), ['back click 300,200', 'back click 300,200 x3']); assert.equal(d.log.at(-1), 'back press_key 7')
  const e = drawing({ noText: true, system, controls: [button('Next', 200, 200)] }); await e.look(); r = await e.act({ do: 'click_at', x: 220, y: 210 }, { do: 'type', text: 'a b' }); assert.equal(r.status, 'failed'); assert.ok(!e.log.some(l => /press_key/.test(l)))
  }
})
test('text as single keys, and the driver’s words made plain', () => {
  assert.deepEqual(strokes('aB+').map(k => k.args), [{ key: 'a' }, { key: 'b', modifiers: ['shift'] }, { key: '=', modifiers: ['shift'] }]); assert.equal(strokes('é'), null); assert.equal(strokes('a\n'), null)
  assert.equal(plainly('run_steps: step 1 of 1 failed; 0 step(s) ran before it, 0 not run 1. click ERROR (action): It ignores this. Retry this action with delivery_mode:"foreground".'), 'It ignores this.')
})

test('a field is chosen only when the press before it is long enough ago, so that the presses are not counted together', async () => {
  const at = []; const d = drawing({ onText: s => { if (s.tool === 'click') at.push([s.args.count ?? 1, Date.now()]) } }); await d.look()
  const r = await d.act({ do: 'click_at', x: 300, y: 200 }, { do: 'set', x: 300, y: 200, text: '7' }); assert.equal(r.status, 'done', r.note); assert.ok(!r.hint?.includes('changed nothing')); assert.deepEqual(at.map(a => a[0]), [1, 1, 3]); assert.ok(at[2][1] - at[1][1] >= 1000, String(at[2][1] - at[1][1]))
})

test('a question of macOS that lies over the place is left alone: nothing else is tried there', async () => {
  const d = drawing({ controls: [button('Next', 200, 200)] }); await d.look(); const { driver } = d.screen, call = driver.call.bind(driver); let tries = 0
  driver.call = async (n, a) => { if (n === 'run_steps' || n === 'click') { tries++; return { ok: false, text: 'click ERROR (action): That window is a system security or consent prompt (UserNotificationCenter), so nothing was sent.', data: { steps: [{ ok: false }] } } } return call(n, a) }
  for (const step of [{ do: 'click_at', x: 500, y: 300 }, { do: 'click', name: 'Next' }]) { tries = 0; const r = await d.act(step); assert.equal(r.status, 'failed'); assert.match(r.note, /Only the user can answer/); assert.equal(tries, 1) }
})

test('a program that was started just now is given time to show its window', async () => {
  const slow = async (age, after) => { const d = drawing({ age: async () => age }), { driver } = d.screen, call = driver.call.bind(driver); let n = 0; driver.call = async (name, a) => name === 'list_windows' && (a.pid !== undefined || a.app !== undefined) && n++ < after ? { ok: true, data: { windows: [] } } : call(name, a); return d.look() }
  assert.equal((await slow(3000, 6)).window, 'W'); assert.match((await slow(3e6, 6)).error, /has no open window/); assert.match((await slow(3000, 1e9)).error, /still starting/)
})

test('a window that changes its size while a line is drawn ends the line, and that is said', async () => {
  let n = 0; const d = drawing({ onText: s => { if (s.tool === 'drag' && ++n === 2) d.bounds.height -= 6 } }); await d.look()
  const r = await d.act({ do: 'drag', path: [[200, 200], [300, 200], [300, 300], [200, 300], [200, 200], [400, 400], [500, 200]] }); assert.equal(r.status, 'failed'); assert.match(r.note, /^The window changed its size/); assert.equal(d.log.filter(l => /drag/.test(l)).length, 2)
})

test('while the real pointer rests over a window that draws itself, a press goes there with the real pointer, and that is not learned for later', async () => {
  const pointer = { x: 400, y: 300 }, d = drawing({ pointer }); await d.look(); let r = await d.act({ do: 'click_at', x: 600, y: 400 }); assert.equal(r.status, 'done', r.note); assert.ok(d.log.some(l => l.startsWith('real click'))); assert.ok(!d.log.some(l => l.startsWith('back click')))
  pointer.x = 5; r = await d.act({ do: 'click_at', x: 600, y: 400 }); assert.ok(d.log.some(l => l.startsWith('back click'))); assert.ok(!d.log.some(l => l.startsWith('real')))
  const e = drawing({ pointer: { x: 400, y: 300 }, controls: ['Open', 'Save', 'Copy', 'Paste', 'Next', 'Back', 'Help'].map((t, i) => button(t, 110 + i * 90, 100)) }); await e.look(); await e.act({ do: 'click_at', x: 600, y: 400 }); assert.ok(!e.log.some(l => l.startsWith('real')))
})

test('keys that are held go in front where a window draws itself, plain keys do not', async () => {
  const d = drawing(); await d.look(); await d.act({ do: 'key', keys: ['shift', 'a'] }); assert.ok(d.log.some(l => l.startsWith('real hotkey'))); assert.ok(!d.log.some(l => l.startsWith('back')))
  await d.act({ do: 'key', keys: ['g'] }); assert.deepEqual(d.log, ['back press_key g'])
  const e = drawing({ controls: ['Open', 'Save', 'Copy', 'Paste', 'Next', 'Back', 'Help'].map((t, i) => button(t, 110 + i * 90, 100)) }); await e.look(); await e.act({ do: 'key', keys: ['shift', 'a'] }); assert.ok(e.log.every(l => !l.startsWith('real')))
})

test('⌘A after a press in a window that draws itself comes with a word about set', async () => {
  for (const [system, says] of [['darwin', /^⌘A may.*use set with its x and y/], ['win32', /^Ctrl\+A may.*use set with its x and y/]]) { const d = drawing({ system }); await d.look(); assert.ok(!(await d.act({ do: 'key', keys: ['cmd', 'a'] })).hint); assert.match((await d.act({ do: 'click_at', x: 300, y: 200 }, { do: 'key', keys: ['cmd', 'a'] })).hint, says) }
})

test('text that only the picture shows counts as typed, and is not typed again', async () => {
  const e = { role: 'AXTextField', label: 'Time', value: '00:00', frame: f(300, 200) }, make = still => { const d = drawing({ controls: [{ ...e }], still }), { driver } = d.screen, call = driver.call.bind(driver)
    driver.call = async (n, a) => { const t = n === 'run_steps' && a.steps[0].tool; if (t === 'set_value') return { ok: false, text: 'AXTextField did not take keyboard focus', data: { steps: [{ ok: false }] } }; const r = await call(n, a); return t === 'type_text' ? { ok: false, text: 'type_text incomplete: delivered 0 of 5 character(s)', data: { steps: [{ ok: false }] } } : r }; return d }
  const d = make(false); await d.look(); const r = await d.act({ do: 'set', name: 'Time', text: '02:00' }); assert.equal(r.status, 'done', r.note); assert.equal(d.log.filter(l => /type_text/.test(l)).length, 1); assert.match(r.hint, /Check it in the picture/)
  const s = make(true); await s.look(); const q = await s.act({ do: 'set', name: 'Time', text: '02:00' }); assert.equal(q.status, 'failed'); assert.match(q.note, /nothing shows that it arrived/); assert.equal(s.log.filter(l => /type_text|press_key/.test(l)).length, 1)
})

test('once the driver has a way that carries the place with it, the real pointer no longer matters', async () => {
  const pointer = { x: 5, y: 5 }, d = drawing({ pointer }), { driver } = d.screen, call = driver.call.bind(driver); driver.call = async (n, a) => { const r = await call(n, a); return n === 'run_steps' ? { ...r, text: 'Posted click to pid 1 (posted as NSEvent-built mouse events)' } : r }
  await d.look(); await d.act({ do: 'click_at', x: 600, y: 400 }); pointer.x = 400; pointer.y = 300; await d.act({ do: 'click_at', x: 700, y: 420 }); assert.ok(d.log.every(l => !l.startsWith('real'))); assert.ok(d.log.some(l => l.startsWith('back click')))
})

test('a Return right after a field that went there by itself is left out, any other Return is not', async () => {
  const d = drawing({ controls: [{ role: 'AXComboBox', label: 'A1', value: 'A1', frame: f(300, 200) }] }), { driver } = d.screen, call = driver.call.bind(driver); driver.call = async (n, a) => { const r = await call(n, a); return n === 'run_steps' && a.steps[0].tool === 'set_value' ? { ...r, text: '1. set_value ok: ✅ Went to D42 through the Name Box.' } : r }
  await d.look(); const r = await d.act({ do: 'set', name: 'A1', text: 'D42' }, { do: 'key', keys: ['return'] }, { do: 'type', text: '5' }, { do: 'key', keys: ['return'] }); assert.equal(r.status, 'done', r.note); assert.equal(d.log.filter(l => /press_key return/.test(l)).length, 1); assert.match(r.hint, /needs no Return/); assert.match(d.log.at(-1), /return/)
})

test('a tool button that stays down gets a real press, and the usual one only when that does not arrive', async () => {
  const make = works => { const tool = { ...button('Crop (C)', 40, 200, 'AXCheckBox'), actions: ['AXPress', 'AXRaise'], value: '0' }; return drawing({ still: !works, controls: [tool], onText: s => { if (works && s.tool === 'drag') tool.value = '1' } }) }
  for (const step of [{ do: 'click', name: 'Crop (C)' }, { do: 'click_at', x: 80, y: 215 }]) { const d = make(true); await d.look(); const r = await d.act(step); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log, ['back drag 80,215,81,215']) }
  const e = make(false); await e.look(); await e.act({ do: 'click', name: 'Crop (C)' }); assert.deepEqual(e.log, ['back drag 80,215,81,215', 'back click  s:1'])
  const plain = drawing({ controls: [{ ...button('Bold', 40, 200, 'AXCheckBox'), actions: ['AXPress'] }] }); await plain.look(); await plain.act({ do: 'click', name: 'Bold' }); assert.deepEqual(plain.log, ['back click  s:1'])
})

test('click with a name that nothing has and a point goes to the point, and still asks there', async () => {
  const d = drawing({ controls: [button('Send', 200, 200)], reply: 'no' }); await d.look(); const r = await d.act({ do: 'click', name: 'Name Box', x: 60, y: 99 }); assert.equal(r.status, 'done', r.note); assert.deepEqual(d.log, ['back click 60,99'])
  await d.act({ do: 'click', name: 'Name Box', x: 220, y: 210 }); assert.equal(d.asked.length, 1); assert.equal(d.log.length, 0)
})
test('on Windows a known button under a point is pressed by itself, once, also when nothing changes to the eye', async () => {
  const save = { ...button('Save', 200, 200), actions: ['AXPress'] }, press = async more => { const d = drawing({ deaf: true, controls: [save], ...more }); await d.look(); const r = await d.act({ do: 'click_at', x: 220, y: 210 }); assert.equal(r.status, 'done', r.note); return d.log }
  assert.deepEqual(await press({ system: 'win32' }), ['back click  s:1']); assert.equal((await press({ system: 'darwin' }))[0], 'back click 220,210')
  const e = drawing({ deaf: true, controls: [save], system: 'win32' }); await e.look(); await e.act({ do: 'click_at', x: 500, y: 400 }); assert.equal(e.log[0], 'back click 500,400')        // where nothing is known, the place itself is pressed
})
