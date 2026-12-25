import assert from 'node:assert/strict'
import test from 'node:test'
import { Hands } from '../core/hands.mjs'
import { Numbers } from '../core/numbers.mjs'
import { Screen } from '../core/screen.mjs'
import './system.mjs'        // no real Windows helper

const b = (label, more = {}) => ({ role: 'AXButton', label, parent_index: 0, ...more })
const index = list => [{ role: 'AXWindow', label: 'W' }, ...list].map((e, i) => ({ ...e, element_index: i, element_token: `s:${i}` }))
const num = (map, label) => [...map].find(([, e]) => e.label === label)?.[0]

test('numbers stay with their control when others appear or go', () => {
  const n = new Numbers(), keys = ['All Clear', '3', '5', 'Multiply', 'Equals'].map(l => b(l))
  const one = n.assign(index(keys)), two = n.assign(index([b('Delete'), b('Clear'), ...keys.slice(1)])), three = n.assign(index(keys))
  for (const k of ['3', '5', 'Multiply', 'Equals']) { assert.equal(num(one, k), num(two, k)); assert.equal(num(one, k), num(three, k)) }
  assert.ok(!two.has(num(one, 'All Clear'))); assert.ok(![...one.keys()].includes(num(two, 'Delete')))
})
test('rows with the same button never swap numbers', () => {
  const rows = names => names.flatMap((name, i) => [{ role: 'AXRow', parent_index: 0 }, { role: 'AXStaticText', label: name, parent_index: 1 + i * 3 }, b('Remove', { parent_index: 1 + i * 3, frame: { x: 0, y: i * 20, w: 9, h: 9 } })])
  const of = (map, list, name) => [...map].find(([, e]) => e.label === 'Remove' && list[e.parent_index + 1].label === name)?.[0]
  const n = new Numbers(), l1 = index(rows(['Ann', 'Bob', 'Cy'])), l2 = index(rows(['Bob', 'Cy'])), one = n.assign(l1), two = n.assign(l2)
  assert.equal(of(one, l1, 'Bob'), of(two, l2, 'Bob')); assert.ok(!two.has(of(one, l1, 'Ann')))
})
test('identical controls get new numbers when one of them goes', () => {
  const at = ys => index(ys.map(y => b('Remove', { frame: { x: 0, y, w: 9, h: 9 } })))
  const n = new Numbers(), one = n.assign(at([0, 20, 40])), same = n.assign(at([0, 20, 40])), two = n.assign(at([0, 20]))
  assert.deepEqual([...one.keys()], [...same.keys()])
  for (const [k, e] of two) if (e.label === 'Remove') assert.ok(!one.has(k))
})
test('a calculator that shifts its buttons mid-task still gets the right presses', async () => {
  let digits = '', snap = 0, live = new Map(); const pressed = []
  const tree = () => { snap++; const l = index([...(digits ? [b('Delete'), b('Clear')] : [b('All Clear')]), ...'0123456789'.split('').map(d => b(d)), b('Multiply'), b('Equals')]).map(e => ({ ...e, element_token: `s${snap}:${e.element_index}` })); live = new Map(l.map(e => [e.element_token, e.label])); return l }
  const driver = { permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Calculator', bundle_id: 'com.apple.calculator', running: true }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'Calculator', bounds: { width: 300, height: 500 } }] } }
    if (name === 'get_window_state') return { ok: true, data: { elements: tree() } }
    const label = live.get(a.steps[0].args.element_token); if (!label) return { ok: false, text: 'stale', data: {} }
    pressed.push(label); digits = /clear/i.test(label) ? '' : digits + label; return { ok: true, data: {}, text: '' }
  } }
  const screen = new Screen({ driver, ask: async () => 'yes' }), hands = new Hands(screen)
  const { controls } = await screen.call('look', { app: 'Calculator' }, hands), n = l => Number(controls.split('\n').find(x => x.endsWith(`"${l}"`)).split(' ')[0])
  const first = Object.fromEntries(['1', '2', '3', '5', 'Multiply', 'Equals', 'All Clear'].map(l => [l, n(l)])), go = (...l) => screen.call('act', { app: 'Calculator', steps: l.map(x => ({ do: 'click', on: first[x], name: x })) }, hands)
  const r = await go('1', '2', '3'); assert.match(r.now.controls, /"Clear"/); assert.match(r.now.gone.join(), /All Clear/)
  await go('3', '5', 'Multiply', '1', '2', 'Equals')
  assert.deepEqual(pressed, ['1', '2', '3', '3', '5', 'Multiply', '1', '2', 'Equals'])
  assert.equal((await go('All Clear')).status, 'failed'); assert.equal(pressed.length, 9)
})
test('a press already under way when Stop is hit is still reported', async () => {
  const seen = [], hands = new Hands({ perform: async s => { await new Promise(r => setTimeout(r, 40)); return { ok: true, message: s.n } } })
  hands.on('action', a => seen.push(a.message)); const job = hands.run([{ n: 1 }, { n: 2 }, { n: 3 }]); setTimeout(() => hands.stop(), 60)
  const r = await job; assert.equal(r.status, 'stopped'); assert.deepEqual(seen, [1, 2]); assert.equal(r.done.length, 2)
})

test('a name and number that disagree stop the whole batch before the first press', async () => {
  const pressed = [], list = index(['Point', 'Equals', 'Remove', 'Remove'].map((l, i) => b(l, { frame: { x: i, y: 0, w: 1, h: 1 } }))); let late = false
  const driver = { permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Calculator', bundle_id: 'com.apple.calculator', running: true }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'Calculator', bounds: { width: 300, height: 500 } }] } }
    if (name === 'get_window_state') return { ok: true, data: { elements: late ? index(['Point', 'Equals', 'Later'].map(l => b(l))) : list } }
    pressed.push(a.steps[0].args.element_token); late = true; return { ok: true, data: {}, text: '' }
  } }
  const screen = new Screen({ driver, ask: async () => 'yes' }), hands = new Hands(screen), act = (...steps) => screen.call('act', { app: 'Calculator', steps }, hands)
  const { controls } = await screen.call('look', { app: 'Calculator' }, hands), n = l => Number(controls.split('\n').find(x => x.endsWith(`"${l}"`)).split(' ')[0])
  const click = (name, on) => ({ do: 'click', ...(name && { name }), ...(on && { on }) })
  for (const [bad, why] of [[click('Equals', n('Point')), /not “Equals”/], [click(null, n('Remove')), /Give its name/], [click('Remove'), /Several controls/], [click('Equals', 999), /no control 999/]]) {
    const r = await act(click('Equals'), bad); assert.equal(r.status, 'failed'); assert.match(r.note, why); assert.match(r.note, /Nothing was done/)
  }
  assert.deepEqual(pressed, [])
  assert.equal((await act(click('Equals'), click('Later'))).status, 'done'); assert.deepEqual(pressed, ['s:2', 's:3'])
  assert.match((await act(click('Never there'))).note, /no control called/)
})
