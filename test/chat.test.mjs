// What went wrong in a chat app, so that it cannot come back: slow detours, and above all a message to the wrong person.
import test from 'node:test'; import assert from 'node:assert/strict'
import { says, target, report } from '../core/pick.mjs'; import { opens, unsure } from '../core/closing.mjs'; import { Screen } from '../core/screen.mjs'; import { Hands } from '../core/hands.mjs'
import './system.mjs'        // no real Windows helper
const el = (role, label, more = {}) => ({ role: `AX${role}`, label, frame: { x: 10, y: 10, w: 80, h: 20 }, ...more })
const view = (...e) => ({ items: new Map(e.map((x, i) => [i + 1, { ...x, role: x.role.slice(2).toLowerCase(), n: i + 1 }])) })

// A small chat app. go(name) is what a press on a row does; late: the switch is seen only some readings later.
function chat({ late = 0, dead = false, stubborn = false, yes = () => {} } = {}) {
  let to = 'Design', text = '', reads = 0, due = null, focus = false; const sent = [], log = []
  const now = () => [el('Window', `${to} - Chat`), el('Link', 'marco'), el('StaticText', 'Lena', { frame: { x: 10, y: 60, w: 80, h: 20 } }), el('TextArea', `Write to ${to}`, { value: text, frame: { x: 200, y: 300, w: 300, h: 40 } }), ...sent.map(([, t]) => el('StaticText', t))].map((e, i) => ({ ...e, element_index: i, parent_index: i ? 0 : undefined, element_token: `s:${i}` }))
  const go = name => { due = [name, reads + late] }
  const driver = { permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Slack', bundle_id: 'com.example.slack', running: true, pid: 1 }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: `${to} - Chat`, is_on_screen: true, bounds: { x: 0, y: 0, width: 600, height: 400 } }] } }
    if (name === 'get_window_state') { reads++; if (due && reads > due[1]) { to = due[0]; due = null } return { ok: true, data: { elements: now(), window_bounds: { width: 600 }, screenshot_width: 600 } } }
    if (name !== 'run_steps') return { ok: true, data: {}, text: '' }
    const { tool, args } = a.steps[0], e = args.element_token && now()[Number(args.element_token.slice(2))]; log.push(`${tool} ${e ? e.label : args.x !== undefined ? `${args.x},${args.y}` : args.key ?? args.text ?? ''}`)
    if (tool === 'click') { const row = e?.label ?? (args.y < 40 ? 'marco' : args.y < 90 ? 'Lena' : 'field'); if (row === 'marco') go('marco'); else if (row === 'Lena') { if (!dead || args.x !== undefined) go('Lena') } else focus = true }
    if (tool === 'type_text') { if (stubborn && (args.element_token || !focus)) return { ok: false, data: { steps: [{ ok: false }] }, text: 'background_unavailable' }; text += args.text }
    if (tool === 'press_key' && args.key === 'return') { sent.push([to, text]); text = '' }
    return { ok: true, data: {}, text: '' }
  } }
  const asked = [], screen = new Screen({ driver, ask: async q => { asked.push(q); if (q.kind === 'step') yes(); return 'yes' }, shows: () => false }), hands = new Hands(screen)
  return { sent, log, asked, act: (...steps) => screen.call('act', { app: 'Slack', steps }, hands), look: a => screen.call('look', { app: 'Slack', ...a }, hands), go, set: (t, x) => { to = t; text = x ?? text } }
}

test('words are found when others stand between them, in the same order only', () => {
  assert.ok(says('5 textarea "Message to Islam"', 'message islam')); assert.ok(!says('5 textarea "Message to Islam"', 'islam message')); assert.ok(!says('Message to Islam', 'message isla')); assert.ok(!says('anything', ''))
})
test('a nearly right name is enough for a harmless control, never for one that deletes or sends', () => {
  assert.equal(target({ name: 'Message Lena' }, view(el('TextArea', 'Message to Lena'))).el.n, 1)
  assert.equal(target({ name: 'design reviews' }, view(el('Link', 'design reviews public channel'), el('Link', 'design public channel'))).el.n, 1)
  assert.equal(target({ name: 'Home' }, view(el('Link', 'Home Contains 9 notes'), el('Link', 'Work Contains 11 notes'))).el.n, 1); assert.equal(target({ name: 'Body', role: 'text field' }, view(el('TextArea', 'Body'))).el.n, 1)
  assert.ok(target({ name: 'Mark' }, view(el('Button', 'Mark all as read'))).missing); assert.ok(target({ name: 'Home' }, view(el('Link', 'Home 9 notes'), el('Link', 'Home 3 notes'))).missing); assert.ok(target({ name: 'Trash' }, view(el('Button', 'Trash 3 items'))).missing)
  assert.ok(target({ name: 'old messages' }, view(el('Button', 'Delete old messages'))).missing)
  assert.ok(target({ name: 'Delete messages' }, view(el('Button', 'Delete all messages'))).missing)
  assert.ok(target({ name: 'lena f' }, view(el('Link', 'lena f one'), el('Link', 'lena f two'))).missing)
})
test('in a long window the middle is left out, never the end', () => {
  const r = report({}, { shown: Array.from({ length: 500 }, (_, i) => `${i} statictext "line ${i}"`), items: new Map() }); assert.match(r.controls, /"line 0"/); assert.match(r.controls, /"line 499"/); assert.match(r.controls, /280 lines left out/); assert.match(r.cut, /280 lines from the middle/)
})
test('a message goes to the one who was meant, also when the window changes late', async () => {
  const c = chat({ late: 3 }); await c.look(); const r = await c.act({ do: 'click', name: 'marco' }); assert.match(JSON.stringify(r.now), /Write to marco/)
  const s = await c.act({ do: 'click', name: 'Write to marco' }, { do: 'type', text: 'good morning' }, { do: 'key', keys: ['return'] }); assert.equal(s.status, 'done'); assert.deepEqual(c.sent, [['marco', 'good morning']]); assert.match(s.sent, /good morning/); assert.match(c.asked.at(-1).detail, /“good morning” in “Write to marco”/)
})
test('nothing is sent when the window has moved on to someone else', async () => {
  const c = chat(); await c.look(); c.set('marco'); let s = await c.act({ do: 'click', name: 'Write to Design' }, { do: 'type', text: 'hello' }, { do: 'key', keys: ['return'] }); assert.equal(s.status, 'failed'); assert.deepEqual(c.sent, []); assert.match(s.note, /Write to marco/)
  const d = chat({ late: 3 }); await d.look(); s = await d.act({ do: 'click', name: 'Write to Design' }, { do: 'type', text: 'hello' }, { do: 'click', name: 'marco' }, { do: 'wait', ms: 900 }, { do: 'key', keys: ['return'] }); assert.equal(s.status, 'failed'); assert.match(s.note, /Return was not pressed/); assert.deepEqual(d.sent, [])
})
test('words typed right after a press wait until the window has followed', async () => {
  const c = chat({ late: 3 }); await c.look(); const r = await c.act({ do: 'click', name: 'marco' }, { do: 'type', text: 'good morning' }, { do: 'key', keys: ['return'] }); assert.equal(r.status, 'done', r.note); assert.deepEqual(c.sent, [['marco', 'good morning']])
})
test('nothing is sent when the window changes while the countdown runs', async () => {
  const c = chat({ yes: () => c.set('Lena') }); await c.look(); const r = await c.act({ do: 'click', name: 'Write to Design' }, { do: 'type', text: 'hello' }, { do: 'key', keys: ['return'] }); assert.equal(r.status, 'failed'); assert.match(r.note, /Return was not pressed/); assert.deepEqual(c.sent, [])
})
test('a row that takes a press without doing anything gets a real click', async () => {
  const c = chat({ dead: true }); await c.look(); const r = await c.act({ do: 'click', name: 'Lena' }); assert.equal(r.status, 'done'); assert.match(JSON.stringify(r.now), /Write to Lena/); assert.equal(c.log.length, 2)
  const d = chat(); await d.look(); await d.act({ do: 'click', name: 'Lena' }); assert.equal(d.log.length, 1)          // one press is enough where it works
})
test('where typing is refused, the field is clicked first', async () => {
  const c = chat({ stubborn: true }); await c.look(); const r = await c.act({ do: 'type', name: 'Write to Design', text: 'hi there' }); assert.equal(r.status, 'done', r.note); assert.deepEqual(c.log.map(l => l.split(' ')[0]), ['type_text', 'click', 'type_text'])
})

test('“done” is never said for a task of which only the first bit is done', () => {
  const sure = (text, name, args, result, only = false) => unsure(result, { text, name, args, only }) === null, seen = { window: 'X', controls: '1 button "Add"' }
  assert.ok(!sure('I added the task "Order salt".', 'open_app', { app: 'Tasks' }, seen)); assert.ok(!sure('Slack is open.', 'open_app', { app: 'Slack' }, seen)); assert.ok(sure('Slack is open.', 'open_app', { app: 'Slack' }, seen, true))
  assert.ok(!sure('I added the task “Order salt”.', 'act', { steps: [{ do: 'click', name: 'Add' }] }, { status: 'done', now: seen })); assert.ok(sure('I added the task “Order salt”.', 'act', { steps: [{ do: 'type', text: 'Order salt' }] }, { status: 'done', now: seen }))
  assert.ok(!sure('I sent Marco the message.', 'act', { steps: [{ do: 'click', name: 'Marco' }] }, { status: 'done', now: seen })); assert.ok(sure('I sent Marco the message.', 'act', { steps: [] }, { status: 'done', sent: 'yes', now: seen })); assert.ok(sure('The text is there, but not sent yet.', 'act', { steps: [] }, { status: 'done', now: seen }))
})
test('only a plain request to open something ends when it is open', () => {
  for (const t of ['Open Slack', 'Hey Claudius, open the Notes app', 'can you launch Calculator?', 'go to wikipedia.org', 'Show my calendar']) assert.ok(opens(t), t)
  for (const t of ['Open Slack and send good morning', 'open a Slack DM, say hi', 'Open Notes. Write milk', 'open the DM with Lena then write hello', 'Add a task called open the window', 'Start a timer for ten minutes with a bell', 'open Music to play jazz']) assert.ok(!opens(t), t)
})

test('a press on words inside a link goes to the link, and what was pressed is not pressed again', async () => {
  const log = [], rows = [['AXWindow', 'Notes'], ['AXLink', 'Travel Contains 9 notes', 0, ['AXPress']], ['AXStaticText', 'Travel', 1, ['AXShowMenu']], ['AXRow', 'Work', 0, ['AXPress']], ['AXStaticText', 'Loose words', 0, ['AXShowMenu']], ['AXStaticText', 'Travel', 0, ['AXShowMenu']]].map(([role, label, parent_index, actions], i) => ({ role, label, parent_index, actions, element_index: i, element_token: `s:${i}`, frame: { x: 10, y: 10 + i * 40, w: 100, h: 20 } }))
  rows[2].frame = { x: 20, y: 52, w: 40, h: 12 }
  const driver = { permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Notes', bundle_id: 'com.example.notes', running: true, pid: 1 }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'Notes', is_on_screen: true, bounds: { x: 0, y: 0, width: 600, height: 400 } }] } }
    if (name === 'get_window_state') return { ok: true, data: { elements: rows, window_bounds: { width: 600 }, screenshot_width: 600 } }
    if (name !== 'run_steps') return { ok: true, data: {}, text: '' }
    const { args } = a.steps[0]; log.push(args.element_token ?? `${args.x},${args.y}`); return args.element_token === 's:3' ? { ok: false, data: { steps: [{ ok: false }] }, text: 'AX action failed: coordinate click did not produce a stable AXSelected transition; last_readback=Some((false, true)); retry after a fresh snapshot' } : { ok: true, data: {}, text: '' }
  } }
  const screen = new Screen({ driver, ask: async () => 'yes', shows: () => false }), hands = new Hands(screen), click = name => { log.length = 0; return screen.call('act', { app: 'Notes', steps: [{ do: 'click', name }] }, hands) }
  await screen.call('look', { app: 'Notes' }, hands); assert.equal((await click('Travel')).status, 'done'); assert.deepEqual(log, ['s:1'])
  assert.equal((await click('Work')).status, 'done'); assert.deepEqual(log, ['s:3']); assert.equal((await click('Loose words')).status, 'done'); assert.deepEqual(log, ['60,180'])
})
