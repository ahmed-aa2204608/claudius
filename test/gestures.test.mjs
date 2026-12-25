import assert from 'node:assert'
import test from 'node:test'
import { bits, dated, dayOf, number, pointed, tame, way } from '../core/gestures.mjs'
import { runProgram } from '../core/program.mjs'
import { aim, check, target } from '../core/pick.mjs'
import { changes, shifted } from '../core/play.mjs'
import { windows } from './system.mjs'

test('every way of writing a pointer step means the same', () => {
  const s = x => tame(x).step
  assert.equal(s({ do: 'click', x: 1, y: 2 }).do, 'click_at'); assert.equal(s({ do: 'click_at', name: 'Save' }).do, 'click'); assert.equal(s({ do: 'click', name: 'Save', x: 1, y: 2 }).do, 'click'); assert.equal(s({ do: 'click', x: 1, y: 2, button: 'right' }).do, 'right_click')
  for (const held of [{ with: ['shift', 'command'] }, { with: 'Shift+Cmd' }, { keys: ['shift', 'meta'] }, { keys: ['shift+cmd'] }]) assert.deepEqual(s({ do: 'click_at', x: 1, y: 2, ...held }).with, ['shift', 'cmd'])
  assert.equal(bits(['shift', 'cmd']), 12); assert.equal(bits(['alt', 'ctrl']), 3)
  assert.deepEqual([s({ do: 'drag', from: [1, 2], to: [3, 4] })].map(({ x, y, x2, y2, to }) => [x, y, x2, y2, to])[0], [1, 2, 3, 4, undefined]); const d = s({ do: 'drag', from: 'Card', to: 'Bin' }); assert.equal(d.name, 'Card'); assert.equal(d.to, 'Bin')
  const p = s({ do: 'drag', name: 'x', path: [[1, 2], { x: 5, y: 6 }, [7, 8]], smooth: true }); assert.deepEqual([p.x, p.y, p.x2, p.y2, p.path[1], p.name], [1, 2, 7, 8, [5, 6], undefined]); assert.ok(pointed(p)); assert.ok(!pointed({ name: 'x' }))
})
test('what cannot be meant is refused, not left out', () => {
  for (const x of [{ do: 'click_at', x: 1, y: 2, with: ['hyper'] }, { do: 'click_at', x: 1, y: 2, keys: ['a'] }, { do: 'type', text: 'a', with: ['shift'] }, { do: 'key', keys: ['a'], with: ['cmd'] }, { do: 'key', keys: ['shift'] }, { do: 'drag', path: [[1, 2]] }, { do: 'drag', path: [[1, 2], ['a', 3]] }, { do: 'drag', x: 1, y: 2, smooth: true, x2: 3, y2: 4 }, { do: 'drag', to: {} }, { do: 'hover', x: 1, y: 2, button: 'middle' }, { do: 'click', x: 1, y: 2, button: 'fourth' }]) assert.ok(tame(x).wrong, JSON.stringify(x))
  assert.deepEqual(tame({ do: 'key', keys: ['cmd+a'] }).step.keys, ['cmd', 'a'])
})
test('a curve goes through its points and has no corners', () => {
  const ring = Array.from({ length: 9 }, (_, i) => [300 + 100 * Math.cos(i * Math.PI / 4), 300 + 100 * Math.sin(i * Math.PI / 4)]), l = way(ring, { smooth: true }), off = l.map(([x, y]) => Math.abs(Math.hypot(x - 300, y - 300) - 100))
  assert.ok(Math.max(...off) < 3); for (const p of ring) assert.ok(l.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01)); assert.deepEqual(l[0], ring[0])
  const z = way([[0, 0], [100, 0], [100, 50]]); assert.ok(z.some(([x, y]) => x === 100 && y === 0) && z.every(([x, y]) => y === 0 || x === 100)); assert.ok(way([[0, 0], [9000, 0]]).length <= 262); assert.equal(way([[5, 5], [5, 5]]).length, 2)
})
test('dates, times and numbers', () => {
  assert.equal(dated('date', '3 March 2027'), '2027-03-03'); assert.equal(dated('date', 'March 3rd, 2027'), '2027-03-03'); assert.equal(dated('date', '3/4/2027'), '3/4/2027'); assert.equal(dated('date', '2027-04-03'), '2027-04-03'); assert.equal(dated('month', 'May 2027'), '2027-05'); assert.equal(dated('time', '12 am'), '00:00'); assert.equal(dated('time', '9:05'), '09:05')
  assert.equal(number('€1,200.50'), 1200.5); assert.equal(number('-3'), -3); assert.ok(Number.isNaN(number('high')))
})
test('which day is meant, and nothing but a day', () => {
  for (const t of ['7 March 2027', 'Sunday, March 7th, 2027', '2027-03-07', 'the 7th of March 2027']) assert.deepEqual(dayOf(t), [2027, 3, 7], t)
  for (const t of ['Invoice 7 March 2027', 'Departure: 7 March 2027', '3/7/2027', 'March 2027', '7 March', 'May', '', undefined, 'Send']) assert.equal(dayOf(t), null, String(t))
})
const view = (...l) => ({ items: new Map(l.map(([role, label], i) => [i + 1, { role, label }])) })
test('typing means what one can type into', () => {
  const v = view(['button', 'Search'], ['searchbox', 'Search the web'], ['button', 'Name'], ['textbox', 'Name'])
  assert.equal(target({ do: 'type', name: 'Search' }, v).el.role, 'searchbox'); assert.equal(target({ do: 'click', name: 'Search' }, v).el.role, 'button'); assert.equal(target({ do: 'set', name: 'Name' }, v).el.role, 'textbox')
})
test('a number alone is enough only for what was read and is harmless', () => {
  const v = view(['button', 'Open'], ['button', 'Send'], ['button', 'Later']); assert.ok(target({ do: 'click', on: 1 }, v).wrong); v.said = new Map([[1, 'Open'], [2, 'Send'], [3, 'Now']])
  assert.equal(target({ do: 'click', on: 1 }, v).el.label, 'Open'); assert.ok(target({ do: 'click', on: 2 }, v).wrong); assert.ok(target({ do: 'click', on: 3 }, v).wrong)
})
test('a point counts where the name says nothing, but a wrong number never passes', () => {
  const v = view(['button', 'Pick'], ['button', 'Pick']); assert.ok(target({ do: 'drag', name: 'Pick' }, v).wrong); assert.deepEqual(aim({ do: 'drag', name: 'Pick', x: 1, y: 2 }, v), {}); assert.equal(check([{ do: 'drag', name: 'Pick', x: 1, y: 2 }], v), null); assert.ok(aim({ do: 'click', on: 9, x: 1, y: 2 }, v).wrong)
  assert.match(target({ do: 'click', name: 'Contry' }, view(['combobox', 'Country'], ['button', 'Send'])).missing, /“Country”/)
})
test('two pictures: what changed, and where', () => {
  const pic = (...dots) => ({ w: 40, h: 20, at: (x, y) => dots.some(([a, b]) => a === x && b === y) ? [0, 0, 0] : [255, 255, 255] })
  assert.equal(changes(pic(), pic()), null); assert.equal(changes(pic(), pic([3, 3], [3, 4])), null); assert.deepEqual(changes(pic(), pic([10, 5], [11, 5], [19, 9])), { x: 0.25, y: 0.25, w: 0.25, h: 0.25 }); assert.ok(changes(pic(), null))
})
test('a name without its state, and a whole line from the list, but never for something risky', () => {
  const v = view(['button', 'Departure: Choose a date'], ['button', 'Send: all'], ['combobox', 'Where to?'], ['button', 'Size: S'], ['button', 'Size: L'])
  assert.equal(target({ do: 'click', name: 'Departure' }, v).el.label, 'Departure: Choose a date'); assert.ok(target({ do: 'click', name: 'Send' }, v).missing); assert.ok(target({ do: 'click', name: 'Size' }, v).missing)
  assert.equal(target({ do: 'click', name: '1 combobox "Where to?"' }, v).el.role, 'combobox'); assert.ok(target({ do: 'click', name: 'button "Nothing"' }, v).missing)
})
// The tests that run a program have nothing to run on Windows. That it is refused there is checked in winfiles.test.mjs, on every system.
const skip = windows && 'small programs do not run on Windows, because nothing there would lock them in'
const run = (code, more = {}) => runProgram({ code, seconds: 10, ready: async () => true, api: { key: async () => {}, wait: async ms => new Promise(k => setTimeout(k, ms)), read: async () => [{ text: '7' }], cells: async (x, y, w, h, rows, cols) => Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ c: '#ffffff', ink: 0, mark: '' }))) }, ...more })
test('a program without await is told so at once, and with it all goes on as before', { skip }, async () => {
  for (const code of ["return read('p').filter(e => e.text)", "return Object.keys(read('p'))", "for (const e of read('p')) say(e)", "return { all: read('p') }", "return cells(0,0,9,9,1,1).map(r => r)", "return `${read('p')}`"]) { const r = await run(code); assert.equal(r.status, 'failed', code); assert.match(r.error, /needs await in front/, code) }
  for (const code of ["return (await read('p'))[0].text", "const [a, b] = await Promise.all([read('p'), read('p')]); return b[0].text", "return read('p').then(l => l[0].text)", "const go = () => read('p'); return (await go())[0].text"]) assert.equal((await run(code)).value, '7', code)
})
test('a board is not waited for when nothing was pressed', { skip }, async () => {
  const board = 'const g = grid(0, 0, 40, 40, 1, 2, [[0, 0]], [2]);', none = await run(board + 'return await g.look([[2, 0]], 0)'); assert.equal(none.status, 'failed'); assert.match(none.error, /Nothing was pressed/)
  assert.deepEqual((await run(board + "await key('left'); return await g.look([[0, 0]], 0)")).value, [[0, 0]]); assert.deepEqual((await run(board + 'await g.look(); return await g.look()')).value, [[0, 0]])
  assert.match((await run(board + "await key('left'); await g.look([[0, 0]], 0); return await g.look([[0, 0]], 1)")).error, /Nothing was pressed/); assert.deepEqual((await run(board + 'return await g.look([[0, 0]], 0)')).value, [[0, 0]])
})
test('what cannot be given back ends the program with a word, not with its time', { skip }, async () => {
  for (const code of ['const a = {}; a.a = a; return a', 'return 10n', 'memory.a = 10n; return 1']) { const r = await run(code); assert.equal(r.status, 'failed', code); assert.ok(r.error && r.seconds < 5) }
  assert.equal((await run('return undefined')).status, 'done')
})
test('the start board is looked at before the first move, whatever the program does first', { skip }, async () => {
  let moved = false; const api = { key: async () => { moved = true }, cells: async () => { const m = moved; await new Promise(r => setTimeout(r, 60)); return [[{ c: '#ffffff', ink: 0, mark: '' }, { c: '#ff0000', ink: 0, mark: '' }]].map(r => m ? [...r].reverse() : r) } }
  const r = await run("const g = grid(0, 0, 40, 20, 1, 2, [[0, 2]], [4]); await key('left'); return await g.look([[2, 0]], 0)", { api }); assert.deepEqual(r.value, [[2, 0]], r.error)
})
test('a view that moved, and a shape that came', () => {
  const pic = (dx, extra) => ({ w: 160, h: 80, at: (x, y) => extra && x > 100 && x < 112 && y > 40 && y < 52 ? [200, 0, 0] : ((x + dx) * 7 + y * 13) % 29 < 4 ? [0, 0, 0] : [255, 255, 255] }), all = [0, 0, 1, 1]
  assert.equal(shifted(pic(0), pic(0), all), false); assert.equal(shifted(pic(0), pic(0, true), all), false); assert.equal(shifted(pic(0), pic(5), all), true); assert.equal(shifted(null, pic(0), all), false)
})
test('a program that presses the same without any effect is ended, and one that waits or gets somewhere is not', { skip }, async () => {
  let r = await run("for (;;) { await key('down'); await wait(60); await read('p') }", { seconds: 9 }); assert.equal(r.status, 'failed'); assert.match(r.error, /nothing on the page changed/); assert.ok(r.seconds < 8)
  let n = 0; const api = { key: async () => {}, wait: async ms => new Promise(k => setTimeout(k, ms)), read: async () => [{ text: String(Math.floor(n++ / 20)) }] }
  r = await run("for (;;) { await key('down'); await wait(60); await read('p') }", { seconds: 7, api }); assert.equal(r.status, 'time_up'); r = await run("await key('go'); for (;;) { await wait(60); await read('p') }", { seconds: 7 }); assert.equal(r.status, 'time_up')
})
