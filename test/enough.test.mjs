// When is it enough? The rules at the end of a turn, where the other tests leave gaps: how often and how long Claude is sent back, what counts
// as getting further, the quick check when it says nothing, and the list of parts. No Claude, no screen, some milliseconds.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { sentence, unsure } from '../core/closing.mjs'
import { Goals } from '../core/goals.mjs'
import { Jobs } from '../core/jobs.mjs'
import { Judge, Ledger } from '../core/persist.mjs'
import './system.mjs'        // no real Windows helper

const wait = ms => new Promise(r => setTimeout(r, ms)), job = (text, more) => { const l = new Ledger(more); l.begin(text); return l }
const lost = (l, name = 'Buy') => l.took('web_act', { steps: [{ do: 'click', name }] }, { status: 'failed', note: `There is no control called “${name}” here.`, now: { page: 'Shop', address: 'http://a.example/', controls: '' } })
const works = (l, name) => l.took('web_act', { steps: [{ do: 'click', name }] }, { status: 'done', now: { page: name, address: 'http://a.example/', controls: '' } })

test('a job that gets further each time is sent back more often than one that stands still, but not for ever', () => {
  const l = job('Find the mug'), stands = job('Find the mug'), often = (l, step) => { let n = 0; while (n < 50) { step(n); if (!l.verdict({ said: 'I could not find it.' })?.send) break; n++ } return n }
  const further = often(l, n => { works(l, `Page ${n}`); lost(l) }), still = often(stands, () => lost(stands)); assert.ok(still >= 2 && further > still, `${further} and ${still}`); assert.ok(further < 50)
})
test('a long list gets more time without anything new, up to a bound', () => {
  let now = 0; const l = job('Find the mugs', { now: () => now }); assert.ok(l.room(10) > l.room(0)); assert.equal(l.room(1000), l.room(100000)); lost(l); now = l.room(0) + 1000
  assert.equal(l.verdict({ said: 'I could not find it.' }), null); assert.ok(l.verdict({ said: 'I could not find it.', parts: 10 })?.send)
})
test('a change in a file counts as getting further, a failed one does not', () => {
  let now = 0; const l = job('Change the names in the report', { now: () => now }); l.idle = 2; now = 5000; l.took('change_file', { file: 'f1', steps: [{ do: 'swap' }] }, { error: 'There is no paragraph 900.' }); assert.equal(l.idle, 2); assert.equal(l.moved, 0); assert.equal(l.stuck, true)
  l.took('change_file', { file: 'f1', steps: [{ do: 'swap' }] }, { file: 'Report.docx', written: true, did: ['swap: 3 changes'] }); assert.equal(l.idle, 0); assert.equal(l.moved, 5000); assert.equal(l.stuck, false)
})
test('the same call in a file that fails twice is not made a third time, another one is', () => {
  const l = job('Change the report'), no = { error: 'There is no paragraph 900.' }, a = { file: 'f1', steps: [{ do: 'set', at: 900, text: 'x' }] }; for (let i = 0; i < 2; i++) { assert.equal(l.first('change_file', a), null); l.took('change_file', a, { ...no }) }
  assert.match(l.first('change_file', a).error, /failed the same way twice/); assert.equal(l.first('change_file', { ...a, steps: [{ do: 'set', at: 90, text: 'x' }] }), null)
})
test('new words from the person begin the counting anew', () => {
  const l = job('Find the mug'); for (let i = 0; i < 3; i++) { lost(l); l.verdict({ said: 'I could not find it.' }) } lost(l); assert.equal(l.verdict({ said: 'I could not find it.' }), null); l.more('Try the other shop'); lost(l); assert.ok(l.verdict({ said: 'I could not find it.' })?.send)
})
test('in an app of the Mac it is told the ways of an app, not of a website', () => {
  const l = job('Turn on the grid'); l.took('act', { app: 'Pad', steps: [{ do: 'click', name: 'Grid' }] }, { status: 'failed', note: 'There is no control called “Grid” here.', now: { window: 'Pad', controls: '' } }); assert.ok(l.untried.includes('the menu')); assert.ok(!l.untried.some(x => /this site/.test(x)))
})
test('what the check reads stays short, and keeps the request, the end of the steps and the last words', () => {
  const l = job('Find the mug '.repeat(200)); for (let i = 0; i < 80; i++) works(l, `Page ${i}`); const f = l.facts('Here it is.'); assert.ok(f.length < 12000, String(f.length)); assert.match(f, /ASKED: Find the mug/); assert.match(f, /Page 79/); assert.doesNotMatch(f, /Page 3\b/); assert.match(f, /LAST WORDS: Here it is/)
})

// A quick Claude that says what the test wants, or nothing.
class Quick extends EventEmitter { alive = true; constructor(says) { super(); this.says = says } start() {} say(t) { this.got = t; setImmediate(() => this.says(this)) } close() { this.alive = false } }
const answer = t => s => { s.emit('words', t); s.emit('turnEnd', {}) }
test('the check: one word counts, also inside a sentence, and anything else is no answer', async () => {
  for (const [says, word] of [['GO', 'GO'], ['I think: SHOW.', 'SHOW'], ['done', null], ['', null], ['GONE', null]]) { const j = new Judge({ make: () => new Quick(answer(says)) }); assert.equal(await j.ask('x'), word, says); j.close() }
})
test('the check never holds a job up: silence, an end and a fault all give no answer', async () => {
  const quiet = new Judge({ make: () => new Quick(() => {}), patience: 30 }), t = Date.now(); assert.equal(await quiet.ask('x'), null); assert.ok(Date.now() - t < 1500); for (const e of ['closed', 'problem']) { const j = new Judge({ make: () => new Quick(s => s.emit(e, new Error('x'))) }); assert.equal(await j.ask('x'), null); j.close() }
})
test('a second question to the check lets go of the first, and it begins anew after a silence', async () => {
  let made = 0; const j = new Judge({ make: () => { made++; return new Quick(made === 1 ? () => {} : answer('DONE')) }, patience: 40 }), first = j.ask('one'), second = j.ask('two'); assert.equal(await first, null); assert.equal(await second, null); assert.equal(await j.ask('three'), 'DONE'); assert.equal(made, 2); j.close()
})

test('a part that is done after it was sent back often enough lets it be sent back again', async () => {
  const g = new Goals(); await g.call('parts', { list: ['a', 'b', 'c'] }); let n = 0; while (g.unfinished() && n < 50) n++; assert.ok(n > 0 && n < 50); assert.equal(g.unfinished(), null); await g.call('parts', { done: [1] }); assert.match(g.unfinished(), /2\. b; 3\. c/)
})
test('a wrong number changes nothing, and the parts say how far it is', async () => {
  const g = new Goals(); await g.call('parts', { list: ['a', 'b'] }); assert.match((await g.call('parts', { done: [1, 3] })).error, /no part 3/); assert.deepEqual(g.count, { done: 0, all: 2 }); await g.call('parts', { done: [1], stuck: [{ part: 2, tried: 'the menu, the keyboard and a press at the point' }] }); assert.deepEqual(g.count, { done: 2, all: 2 }); assert.equal(g.unfinished(), null)
})
test('the closing sentence waits while parts are open, after a question, and after half a success', () => {
  const ok = { status: 'done', now: { window: 'Plan', controls: '1 button "Save"' } }, told = { text: 'The plan is saved.', name: 'act' }; assert.equal(unsure(ok, told), null); assert.match(unsure(ok, { ...told, open: 2 }), /still open/); assert.match(unsure(ok, { ...told, asked: true }), /asked/); assert.match(unsure({ ...ok, status: 'failed' }, told), /not everything/); assert.match(unsure({ ...ok, now: { ...ok.now, popup: 'Save?' } }, told), /popped up/)
  assert.equal(sentence('I have not finished yet.'), ''); assert.equal(sentence('Let me check the rest.'), ''); assert.equal(sentence('I could not save the plan.'), 'I could not save the plan.')
})
test('a helper that cannot be made ends as a fault with words, and the next one works', async () => {
  let n = 0; class Stand extends EventEmitter { driver = new EventEmitter(); goals = new EventEmitter(); session = Object.assign(new EventEmitter(), { busy: false }); hands = Object.assign(new EventEmitter(), { paused: false }); task = {}; ledger = { deeds: [], outcome: () => 'ok' }; questions = new Map(); options = {}; files = { job: [], known: '', give() {}, along: () => '', begins() {} }; async start() {} tell() { this.session.busy = true } tellLater() {} async stop() {} async close() {} }
  const jobs = new Jobs({ make: () => { if (!n++) throw new Error('no room'); return new Stand() } }); const a = jobs.start({ name: 'A', task: 'Find A things.' }).job; await wait(20); assert.ok(!['working', 'waiting'].includes(a.state), a.state); assert.ok(a.result); const b = jobs.start({ name: 'B', task: 'Find B things.' }).job; await wait(20); assert.equal(b.state, 'working'); await jobs.close()
})
