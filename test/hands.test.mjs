import assert from 'node:assert/strict'
import test from 'node:test'
import { Hands } from '../core/hands.mjs'
import './system.mjs'        // no real Windows helper

const wait = ms => new Promise(r => setTimeout(r, ms))
const setup = () => {
  const log = []
  const hands = new Hands({ perform: async s => { await wait(20); log.push(s.n); return { ok: s.n !== 'bad', message: 'x' } } })
  return { log, hands }
}
const steps = n => Array.from({ length: n }, (_, i) => ({ n: i }))

test('pause freezes after the current action, resume finishes the same batch', async () => {
  const { log, hands } = setup(); const job = hands.run(steps(6))
  await wait(50); hands.pause(); await wait(30); const at = log.length
  await wait(150); assert.equal(log.length, at); assert.ok(at < 6)
  hands.resume(); assert.equal((await job).status, 'done'); assert.deepEqual(log, [0, 1, 2, 3, 4, 5])
})
test('steer hands back early and reports what is left', async () => {
  const { hands } = setup(); const job = hands.run(steps(6))
  await wait(50); hands.steer('a'); const r = await job
  assert.equal(r.status, 'new_instruction'); assert.equal(r.done.length + r.notDone.length, 6); assert.ok(r.notDone.length > 0)
  hands.steerDelivered('a'); assert.equal((await hands.run(steps(2))).status, 'done')
})
test('stop ends a paused batch and anything queued behind it', async () => {
  const { log, hands } = setup(); const a = hands.run(steps(6)), b = hands.run(steps(3))
  await wait(30); hands.pause(); await wait(40); const at = log.length
  hands.stop(); assert.equal((await a).status, 'stopped'); assert.equal((await b).status, 'stopped'); assert.equal(log.length, at)
  assert.equal((await hands.run(steps(1))).status, 'done')
})
test('a failed action stops the batch', async () => {
  const { hands } = setup(); const r = await hands.run([{ n: 1 }, { n: 'bad' }, { n: 2 }])
  assert.equal(r.status, 'failed'); assert.equal(r.done.length, 1)
})

test('the countdown before a risky step waits while everything stands still', async () => {
  const { Claudius } = await import('../core/claudius.mjs'), q = new Claudius({ driver: { perform: async () => ({ ok: true }) }, free: () => true }), t = Date.now(); let a = 0, b = 0
  q.ask({ kind: 'step', text: 'Send it?' }).then(() => { a = Date.now() - t }); await new Promise(r => setTimeout(r, 4300)); assert.ok(a >= 3900 && a < 4300, `${a}`)
  const t2 = Date.now(); q.ask({ kind: 'step', text: 'Send it?' }).then(() => { b = Date.now() - t2 }); q.hands.pause(); await new Promise(r => setTimeout(r, 5000)); assert.equal(b, 0); q.hands.resume(); await new Promise(r => setTimeout(r, 2300)); assert.ok(b >= 6500 && b < 7300, `${b}`)
})
