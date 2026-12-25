// Steps that begin while Claude is still writing, and the closing line. No Claude, no screen.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asks, sentence, offered, repeats, unsure } from '../core/closing.mjs'
import { Claudius } from '../core/claudius.mjs'
import { Early, Flow, Reader } from '../core/early.mjs'
import { Hands } from '../core/hands.mjs'
import './system.mjs'        // no real Windows helper

const wait = ms => new Promise(r => setTimeout(r, ms))
const CALL = { app: 'Notes', steps: [{ do: 'click', name: 'New "note" {1}' }, { do: 'key', keys: ['cmd', 'a'] }, { do: 'type', text: 'milk, [eggs]\n\\ “tea” }' }], picture: true, closing: 'Saved, {done}.' }

test('steps are read as soon as each is complete, however the text is cut', () => {
  for (const cut of [1, 2, 3, 7, 1000]) for (const space of [undefined, 2]) {
    const r = new Reader(), text = JSON.stringify(CALL, null, space), counts = []
    for (let i = 0; i < text.length; i += cut) { r.push(text.slice(i, i + cut)); counts.push(r.steps.length) }
    assert.deepEqual(r.steps, CALL.steps); assert.deepEqual(r.known, { app: 'Notes', picture: true, closing: 'Saved, {done}.' }); if (cut === 1) assert.ok(new Set(counts).size === 4)
  }
  const last = new Reader().push(JSON.stringify({ picture: false, steps: [{ do: 'back' }] })); assert.equal(last.steps.length, 1); assert.equal(last.known.picture, false)
  assert.deepEqual(new Reader().push('{}').known, {}); assert.deepEqual(new Reader().push('{"steps":[]}').steps, [])
})

const desk = ({ slow = 30, fail, ask } = {}) => {
  const log = [], driver = { tools: [{ name: 'web_act', inputSchema: { properties: {} } }], close() {}, perform: async (s, ctx) => { if (ask && s.risky) { const a = await ask({ kind: 'step', title: s.risky }); if (a !== 'yes') return { ok: false, message: `answer: ${a}` } } if (!await ctx.ready()) return { ok: false, message: 'cut' }; await wait(slow); log.push(s.name); return { ok: s.name !== fail, message: s.name } }, call: async (n, a, hands) => { const r = await hands.run(a.steps, s => s.name === 'bad' ? 'There is no bad.' : null); return { status: r.status, note: r.note, stepsDone: r.done.length, stepsNotDone: r.notDone.length, picture: a.picture } } }
  return { log, driver }
}
const step = name => ({ do: 'click', name }), names = a => a.map(step)
function begin(o = {}) { const d = desk(o), hands = new Hands(d.driver), early = new Early({ begin: (n, a) => d.driver.call(n, a, hands) }); return { ...d, hands, early } }
const write = (early, name, args, from = 0, to = 1) => { const t = JSON.stringify(args), a = Math.round(t.length * from), b = Math.round(t.length * to); if (!from) early.tool('t1', name); for (let i = a; i < b; i += 5) early.piece(t.slice(i, Math.min(b, i + 5))) }

test('the first step is done before the last one is written, and each only once', async () => {
  const { early, log } = begin(), args = { steps: names(['a', 'b', 'c', 'd']), picture: true }
  early.message(); write(early, 'web_act', args, 0, 0.5); await wait(80); assert.equal(log[0], 'a'); assert.ok(log.length < 4)
  write(early, 'web_act', args, 0.5, 1); const job = early.take('web_act', args); assert.ok(job); const r = await job.result
  assert.deepEqual(log, ['a', 'b', 'c', 'd']); assert.deepEqual(r, { status: 'done', note: '', stepsDone: 4, stepsNotDone: 0, picture: true }); assert.equal(early.open, false)
})
test('a call that comes before all of it was read is completed from the call', async () => {
  const { early, log } = begin(), args = { steps: names(['a', 'b', 'c']) }; early.message(); write(early, 'web_act', args, 0, 0.6)
  const r = await early.take('web_act', args).result; assert.equal(r.stepsDone, 3); assert.deepEqual(log, ['a', 'b', 'c'])
})
test('a step that fails ends it, and the rest is counted as not done', async () => {
  const { early, log } = begin({ fail: 'b' }), args = { steps: names(['a', 'b', 'c', 'd']) }; early.message(); write(early, 'web_act', args, 0, 0.7); await wait(120)
  write(early, 'web_act', args, 0.7, 1); const r = await early.take('web_act', args).result; assert.deepEqual([r.status, r.stepsDone, r.stepsNotDone], ['failed', 1, 3]); assert.deepEqual(log, ['a', 'b'])
})
test('a slip further on stops it as soon as it is written', async () => {
  const { early, log } = begin({ slow: 60 }), args = { steps: names(['a', 'b', 'c', 'bad']) }; early.message(); write(early, 'web_act', args); const r = await early.take('web_act', args).result
  assert.equal(r.status, 'failed'); assert.match(r.note, /Step 4: There is no bad/); assert.ok(log.length <= 1)
})
test('stop and new words end it at once', async () => {
  for (const how of ['stop', 'steer']) {
    const { early, hands, log } = begin(), args = { steps: names(['a', 'b', 'c', 'd', 'e']) }; early.message(); write(early, 'web_act', args, 0, 0.5); await wait(45)
    how === 'stop' ? hands.stop() : hands.steer('x'); const n = log.length; await wait(150); assert.ok(log.length <= n + 1); write(early, 'web_act', args, 0.5, 1)
    const r = await early.take('web_act', args).result; assert.equal(r.status, how === 'stop' ? 'stopped' : 'new_instruction'); assert.ok(log.length <= n + 1)
  }
})
test('a pause holds it, also between two steps', async () => {
  const { early, hands, log } = begin(), args = { steps: names(['a', 'b', 'c']) }; early.message(); write(early, 'web_act', args, 0, 0.4); await wait(60); hands.pause(); write(early, 'web_act', args, 0.4, 1)
  const job = early.take('web_act', args), n = log.length; await wait(200); assert.ok(log.length <= n + 1); hands.resume(); assert.equal((await job.result).stepsDone, 3)
})
test('a message that broke off: nothing more is done, and Claude hears what was', async () => {
  const { early, log } = begin(), args = { steps: names(['a', 'b', 'c', 'd']) }; early.message(); write(early, 'web_act', args, 0, 0.6); await wait(50); early.message(); await wait(150); const n = log.length; assert.ok(n < 4)
  early.tool('t2', 'web_act'); early.piece(JSON.stringify(args)); assert.equal(early.open, false); assert.equal(early.take('web_act', args), null)       // not begun a second time
  assert.equal(early.losing, true); assert.match(await early.left(), /broke off.*1\. click a/); assert.equal(await early.left(), null); assert.equal(log.length, n)
})
test('only the first job of a message begins early, and never beside another one', async () => {
  const { early, log } = begin(), args = { steps: names(['a']) }; early.message(); early.tool('1', 'web_open'); write(early, 'web_act', args); await wait(60); assert.equal(log.length, 0)
  early.message(); early.tool('1', 'parts'); write(early, 'web_act', args); await wait(60); assert.equal(log.length, 1); await early.take('web_act', args).result
  early.busy(1); early.message(); write(early, 'web_act', args); await wait(60); assert.equal(log.length, 1); early.busy(-1)
  early.message(); early.tool('1', 'act'); early.piece('{"steps":[{"do":"click","name":"z"}],'); await wait(40); assert.equal(early.open, false)        // the app is not known yet
})
test('a step that needs a yes waits until Claude really asks for it', async () => {
  let shown = []; const d = desk({ ask: q => app.ask(q) }), app = new Claudius({ driver: d.driver, free: () => true }); app.on('ask', q => shown.push(q)); app.early = new Early({ begin: (n, a) => d.driver.call(n, a, app.hands) })
  const args = { steps: [step('a'), { ...step('b'), risky: 'Send it' }] }; app.early.message(); write(app.early, 'web_act', args, 0, 0.98); await wait(120); assert.deepEqual([d.log.length, shown.length], [1, 0])
  const job = app.early.take('web_act', args); await wait(20); assert.equal(shown.length, 1); app.answer(shown[0].id, 'yes'); assert.equal((await job.result).stepsDone, 2)
  app.early.message(); write(app.early, 'web_act', args, 0, 0.98); await wait(120); app.early.lose(); await wait(60); assert.equal(shown.length, 1); assert.deepEqual(d.log, ['a', 'b', 'a'])
})
test('an ordinary flow behaves like a list', async () => { const f = new Flow(); f.add([1, 2]); f.end(); await f.whole(); assert.deepEqual([f.length, f.get(1), f.get(2), f.slice(1)], [2, 2, undefined, [2]]) })

test('the closing line is shown only when nothing speaks against it', () => {
  const fine = { status: 'done', now: { page: 'Shop', controls: '· 1 item in your basket\n4 button "Undo"' } }; assert.equal(unsure(fine), null); assert.equal(unsure({ page: 'Wiki', controls: '· Errors in physics: a page about error and failure' }), null)
  for (const [r, o] of [[{ error: 'x' }], [{ status: 'failed', now: {} }], [{ status: 'new_instruction', now: {} }], [{ ...fine, now: { popup: 'Rate us' } }], [{ ...fine, now: { error: 'off limits' } }], [fine, { asked: true }], [fine, { open: 2 }], [fine, { wants: true }],
    [{ status: 'done', now: { controls: '· Please enter a valid email' } }], [{ status: 'done', now: { controls: '· Your message could not be sent' } }], [{ status: 'done', now: { controls: "· That didn't work" } }], [{ status: 'done', now: { controls: '· alertdialog "Leave?"' } }], [null]]) assert.ok(unsure(r, o), JSON.stringify(r))
  const t = offered([{ name: 'web_act', inputSchema: { type: 'object', properties: { steps: {} } } }, { name: 'look', inputSchema: { properties: {} } }]); assert.deepEqual(Object.keys(t[0].inputSchema.properties), ['steps', 'closing']); assert.deepEqual(t[0].inputSchema.required, ['closing']); assert.equal(t[1].inputSchema.properties.closing, undefined)
  assert.ok(repeats('The timer is', 'The timer is set.')); assert.ok(repeats('The timer is set', 'The timer is set.')); assert.ok(!repeats('The timer did not start.', 'The timer is set.'))
})
test('a dash alone never leaves the person without an answer', () => {
  const app = new Claudius({ driver: desk().driver }); assert.equal(app.owes('-'), null)
  for (const [owed, words, want] of [[{ ok: true, text: 'The tree is drawn.' }, '-', 'The tree is drawn.'], [{ ok: true, text: '' }, '', 'Done.'], [{ ok: true, text: '-' }, '-', 'Done.'], [{ ok: false, text: 'Saved.' }, '-', 'The last step did not work.'], [{ ok: true, text: 'Saved.' }, 'It is saved.', null]]) { app.owed = owed; assert.equal(app.owes(words), want); assert.equal(app.owed, null) }
})
test('who asks to be told something never gets a sentence that was written before the result', () => {
  for (const t of ['Open example.com and tell me what the page is for', 'Is the shop open?', 'Find out the price', 'Watch the first five minutes', 'Open my mail and summarise it']) assert.ok(asks(t), t)
  for (const t of ['Start the ten minute timer', 'Open the timer page', 'Draw a small tree beside it', 'Close this tab', 'Turn on dark mode', 'Join the newsletter with ann@example.com']) assert.ok(!asks(t), t)
})
test('an empty closing line is never shown, however it was written', () => {
  for (const t of [undefined, '', ' ', '""', "''", '“”', '-', '(empty)', 'None', 'n/a', '">']) assert.equal(sentence(t), '', String(t))
  assert.equal(sentence('">I have drawn it.'), 'I have drawn it.'); assert.equal(sentence('"The timer is set."'), 'The timer is set.'); assert.equal(sentence('“Heron” is open and “Crane” is closed'), '“Heron” is open and “Crane” is closed'); assert.equal(sentence('“Heron” and “Crane”'), '“Heron” and “Crane”'); assert.equal(sentence('None of the lamps is on.'), 'None of the lamps is on.')
})
