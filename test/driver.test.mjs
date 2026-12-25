// The screen helper dies or hangs. With a stand-in for the driver: no screen, no permission.
import assert from 'node:assert'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const world = process.env.FAKE_WORLD = mkdtempSync(path.join(os.tmpdir(), 'qh-world-')); await import('./fake-driver.mjs')
const { ScreenDriver } = await import('../core/driver.mjs'), { Screen } = await import('../core/screen.mjs'), { Hands } = await import('../core/hands.mjs')
const mode = m => writeFileSync(path.join(world, 'mode'), m), wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { try { return readFileSync(path.join(world, 'presses.log'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) } catch { return [] } }
const skip = process.platform !== 'darwin' && 'macOS only'
async function set(t, limits) {
  for (const f of ['presses.log', 'mode', 'broken']) rmSync(path.join(world, f), { force: true })
  const driver = new ScreenDriver(), told = []; if (limits) Object.assign(driver.limits, limits); for (const e of ['revived', 'down', 'refused']) driver.on(e, () => told.push(e)); await driver.start(); t.after(() => { driver.close(); assert.equal(spawnSync('pgrep', ['-f', driver.dir], { encoding: 'utf8' }).stdout, '', 'nothing is left over') })
  const screen = new Screen({ driver, ask: async () => 'yes' }), hands = new Hands(screen); return { driver, told, screen, hands, act: (...steps) => screen.call('act', { app: 'Board', steps }, hands), look: () => screen.call('look', { app: 'Board' }, hands) }
}
test.after(() => rmSync(world, { recursive: true, force: true }))

test('gone before a look, and during one: the answer comes all the same', { skip }, async t => {
  const c = await set(t); assert.match((await c.look()).controls, /button "Add"/)
  process.kill(c.driver.servant, 'SIGKILL'); await wait(60); let r = await c.look(); assert.match(r.controls, /button "Add"/); assert.deepEqual(c.told, ['revived'])
  await wait(300); mode('die-look'); r = await c.look(); assert.match(r.controls, /button "Add"/); assert.deepEqual(c.told, ['revived', 'revived'])
})
test('the go-between is ended by a signal: noticed at once, not after the whole time limit', { skip }, async t => {
  const c = await set(t); await c.look(); c.screen.old = false; process.kill(c.driver.child.pid, 'SIGKILL'); await wait(60)
  let t0 = Date.now(); const r = await c.act({ do: 'click', name: 'Add' }); assert.equal(r.status, 'done', r.note); assert.ok(Date.now() - t0 < 4000, `${Date.now() - t0} ms`); assert.deepEqual(done().map(x => x.name), ['Add'])
  process.kill(c.driver.child.pid, 'SIGKILL'); await wait(60); t0 = Date.now(); assert.match((await c.look()).controls, /button "Add"/); assert.ok(Date.now() - t0 < 4000, `${Date.now() - t0} ms`)
})
test('during a press: it is never pressed twice, and Claude is told', { skip }, async t => {
  const c = await set(t)
  for (const [m, n] of [['die-before', 0], ['die-after', 1]]) {
    await c.look(); rmSync(path.join(world, 'presses.log'), { force: true }); mode(m); const r = await c.act({ do: 'click', name: 'Add' }, { do: 'click', name: 'Turn' })
    assert.equal(r.status, 'failed'); assert.match(r.note, /not known whether the step was done/); assert.deepEqual(done().map(x => x.name), Array(n).fill('Add')); assert.match(r.now.window, /Board/)
  }
  assert.equal((await c.act({ do: 'click', name: 'Turn' })).status, 'done'); assert.equal(done().at(-1).name, 'Turn')
})
test('words for whatever has the focus have no control number that could protect them: never typed twice either', { skip }, async t => {
  const c = await set(t); await c.look(); mode('die-after'); const r = await c.act({ do: 'type', text: 'one' }, { do: 'type', text: 'two' }); assert.equal(r.status, 'failed'); assert.match(r.note, /not known whether/); assert.deepEqual(done().map(x => x.text), ['one'])
})
test('gone between two steps: nothing was sent, so the window is read anew and the step is done once', { skip }, async t => {
  const c = await set(t); await c.look(); c.screen.old = false; process.kill(c.driver.servant, 'SIGKILL'); await wait(60)
  const r = await c.act({ do: 'click', name: 'Add' }, { do: 'click', name: 'Turn' }); assert.equal(r.status, 'done', r.note); assert.deepEqual(done().map(x => x.name), ['Add', 'Turn'])
})
test('the number of a control from before is not used with a new helper', { skip }, async t => {
  const c = await set(t), read = () => c.driver.call('get_window_state', { pid: 4242, window_id: 77 }), press = e => c.driver.call('run_steps', { pid: 4242, window_id: 77, steps: [{ tool: 'click', args: { element_token: e.element_token } }] })
  const old = (await read()).data.elements[2]; await c.driver.restart(); const r = await press(old); assert.equal(r.ok, false); assert.match(r.text, /stale/); assert.equal(done().length, 0); assert.ok((await press((await read()).data.elements[2])).ok); assert.equal(done().length, 1)
})
test('a press at a point, in a covered window, while the helper dies: no other way is tried after that', { skip }, async t => {
  process.env.FAKE_REFUSE = '1'; t.after(() => { delete process.env.FAKE_REFUSE }); const c = await set(t), at = { do: 'click_at', x: 100, y: 95 }
  for (const [m, want] of [[null, ['Add']], ['die-after', ['Add']], ['die-before', []]]) {
    await c.screen.call('look', { app: 'Board', picture: true }, c.hands); rmSync(path.join(world, 'presses.log'), { force: true }); if (m) mode(m)
    const r = await c.act(at); assert.deepEqual(done().map(x => x.name), want, m); assert.equal(r.status, m ? 'failed' : 'done', m); if (m) assert.match(r.note, /not known whether the step was done/)
  }
})
test('words that Claudius acts on by itself: a press that broke off is not taken for “nothing there”', { skip }, async t => {
  const c = await set(t); await c.look(); assert.deepEqual(await c.screen.quick('press', { name: 'Add' }), { did: 'Pressed Add.' }); assert.equal(await c.screen.quick('press', { name: 'Nowhere' }), null)
  mode('die-after'); assert.deepEqual(await c.screen.quick('press', { name: 'Add' }), { unknown: true }); assert.equal(done().length, 2)
})
test('Stop, or new words, after the yes and while the window is read once more: nothing is pressed', { skip }, async t => {
  for (const how of ['stop', 'steer', 'neither']) {
    const c = await set(t); let armed = false; const call = c.driver.call.bind(c.driver); c.driver.call = (...a) => { if (armed) { armed = false; if (how === 'stop') c.hands.stop(); if (how === 'steer') c.hands.steer('1') } return call(...a) }
    c.screen.ask = async q => { armed = q.kind === 'step'; return 'yes' }; const r = await c.act({ do: 'click', name: 'Send' }); assert.equal(armed, false); assert.deepEqual(done().map(x => x.name), how === 'neither' ? ['Send'] : [], how); assert.equal(r.status, { stop: 'stopped', steer: 'new_instruction', neither: 'done' }[how])
  }
})
test('one that hangs is ended after a while, and does not block for good', { skip }, async t => {
  const c = await set(t, { look: 700, act: 700 }); await c.look(); mode('hang'); const t0 = Date.now(), r = await c.look(); assert.match(r.controls, /button "Add"/); assert.ok(Date.now() - t0 < 4000)
})
test('it cannot be started: said once in plain words, without a flood of tries, and it comes back by itself', { skip }, async t => {
  const c = await set(t); await c.look(); writeFileSync(path.join(world, 'broken'), ''); process.kill(c.driver.servant, 'SIGKILL'); await wait(60); const r = await c.look().catch(e => e.message); assert.match(r, /does not start/); assert.doesNotMatch(r, /cua|terminal|permissions grant/i)
  for (let i = 0; i < 12; i++) await c.look().catch(() => {}); assert.ok(c.told.filter(e => e === 'down').length <= 5); assert.deepEqual(await c.driver.permissions(), { control: false, see: false, typingSecret: false })
  // A minute later the tries begin again. Here the clock is moved on instead of waiting.
  rmSync(path.join(world, 'broken'), { force: true }); const now = Date.now; t.after(() => { Date.now = now }); Date.now = () => now() + 61000; assert.equal((await c.driver.permissions()).control, true); assert.ok(c.told.at(-1) === 'revived')
})
test('an app that does not answer: Claude hears that, and not that it should search', { skip }, async t => {
  const c = await set(t); mode('mute'); let r = await c.look(); assert.match(r.partial, /Board does not answer/); assert.match(r.partial, /question from macOS/); assert.doesNotMatch(r.partial, /find/); assert.equal(r.controls, '')
  await wait(300); r = await c.look(); assert.equal(r.partial, undefined); assert.match(r.controls, /button "Add"/)
})
test('steps of the wrong shape are refused in plain words, and the points of a drag are a number', { skip }, async t => {
  const c = await set(t); for (const steps of [undefined, 10, 'x', {}, [null]]) { const r = await c.driver.call('run_steps', { pid: 4242, window_id: 77, steps }); assert.equal(r.ok, false); assert.match(r.text, /must be a list/) }
  assert.equal((await c.driver.call('drag', null)).ok, false); assert.equal(done().length, 0)
  const r = await c.driver.call('drag', { pid: 4242, window_id: 77, from_x: 1, from_y: 1, to_x: 5, to_y: 5, steps: 10 }); assert.doesNotMatch(r.text, /Nothing was sent/)
})
