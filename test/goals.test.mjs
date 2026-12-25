// Does it stay with a task, and understand spoken orders? No Claude, no screen.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Goals } from '../core/goals.mjs'
import { Pointer } from '../core/pointer.mjs'
import { side } from '../core/watch.mjs'
import { named, order, urgent } from '../core/words.mjs'

test('the user crosses out, puts back and adds steps', async () => {
  const g = new Goals(), seen = []; g.on('change', v => seen.push(v)); assert.equal(g.change({ add: 'x' }), null); await g.call('parts', { list: ['one', 'two', 'three'] })
  let r = g.change({ skip: 2 }); assert.equal(r.atOnce, true); assert.match(r.tell, /crossed out part 2, “two”/); assert.deepEqual(g.count, { done: 0, all: 2 }); assert.equal(seen.at(-1).list[1].state, 'skipped'); assert.equal(g.change({ skip: 2 }), null)
  r = g.change({ skip: 1 }); assert.equal(r.atOnce, true); assert.match(g.unfinished(), /3\. three/); assert.doesNotMatch(g.unfinished(), /1\. one|2\. two/)
  r = g.change({ back: 2 }); assert.equal(r.atOnce, false); assert.match(r.tell, /put part 2 back/); assert.equal(g.change({ back: 3 }), null); assert.equal(g.change({ add: '  ' }), null); assert.match(g.change({ add: ' four\n now ' }).tell, /part 4 to the list: “four now”/)
  await g.call('parts', { list: ['One', 'three', 'five'] }); assert.deepEqual(g.view.list.map(p => [p.text, p.state]), [['One', 'skipped'], ['three', 'open'], ['five', 'open'], ['four now', 'open']])
  await g.call('parts', { done: [2, 3, 4] }); assert.equal(g.unfinished(), null); assert.equal(g.change({ skip: 2 }), null); assert.equal(g.change({}), null); assert.equal(g.change({ skip: 'x' }), null)
})
test('what the person crossed out stays crossed out, also when Claude calls it done or stuck', async () => {
  const g = new Goals(); await g.call('parts', { list: ['one', 'two', 'three'] }); g.change({ skip: 2 }); const r = await g.call('parts', { done: [1, 2] }); assert.match(r.crossedOut, /crossed out part 2/); assert.deepEqual(g.view.list.map(p => p.state), ['done', 'skipped', 'open']); assert.deepEqual(g.count, { done: 1, all: 2 })
  assert.match((await g.call('parts', { stuck: [{ part: 2, tried: 'Search and the menu both gave errors.' }] })).crossedOut, /part 2/); assert.equal(g.view.list[1].state, 'skipped'); g.change({ back: 2 }); assert.equal((await g.call('parts', { done: [2] })).crossedOut, undefined); assert.equal(g.view.list[1].state, 'done')
})
test('open parts send Claude back, finished ones do not', async () => {
  const g = new Goals(); assert.equal(g.unfinished(), null)
  assert.deepEqual((await g.call('parts', { list: ['one', 'two', 'three'] })).open.length, 3); await g.call('parts', { done: [1] })
  const m = g.unfinished(); assert.match(m, /2\. two; 3\. three/); assert.doesNotMatch(m, /1\. one/); assert.match(m, /^\(From Claudius/)
  await g.call('parts', { done: [2, 3] }); assert.equal(g.unfinished(), null); assert.deepEqual(g.count, { done: 3, all: 3 })
})
test('it is sent back three times without progress, then left alone', async () => {
  const g = new Goals(); await g.call('parts', { list: ['a', 'b'] }); assert.deepEqual([1, 2, 3, 4].map(() => !!g.unfinished()), [true, true, true, false])
  await g.call('parts', { done: [1] }); assert.ok(g.unfinished()); g.fresh(); assert.deepEqual([1, 2, 3, 4].map(() => !!g.unfinished()), [true, true, true, false])
})
test('a part is stuck only with what was tried', async () => {
  const g = new Goals(); await g.call('parts', { list: ['a'] }); assert.match((await g.call('parts', { stuck: [{ part: 1, tried: 'no' }] })).error, /tried/); assert.ok(g.unfinished())
  await g.call('parts', { stuck: [{ part: 1, tried: 'Search, the menu and the site map all gave errors.' }] }); assert.equal(g.unfinished(), null); assert.match((await g.call('parts', { done: [7] })).error, /no part 7/)
})
test('half-watched videos count as unfinished, until the rest was seen', () => {
  const g = new Goals(); g.loose('video', 'Seen only up to 0:53.'); g.loose('video', null); assert.equal(g.unfinished(), null)
  g.loose('video', 'Seen only up to 0:53.'); assert.match(g.unfinished(), /0:53/); assert.equal(g.unfinished(), null); g.loose('video', 'x'); g.clear(); assert.equal(g.unfinished(), null)
})
test('a few spoken words act at once, longer sentences go to Claude', () => {
  for (const t of ['Stop.', 'stop it please', 'Okay, stop now', 'Claudius, stop.', 'um stop']) assert.equal(order(t), 'stop', t)
  for (const t of ['Wait.', 'Hold on a second']) assert.equal(order(t), 'pause', t)
  for (const t of ['Continue', 'keep going']) assert.equal(order(t), 'resume', t)
  for (const t of ['توقف', 'توقّف.', 'قف', 'أوقف المهمة', 'لا، توقف', 'كلاوديوس، توقف', 'توقف، توقف']) assert.equal(order(t), 'stop', t); for (const t of ['انتظر', 'لا، انتظر', 'انتظر لحظة', 'توقف مؤقتًا']) assert.equal(order(t), 'pause', t); for (const t of ['تابع', 'أكمل العمل']) assert.equal(order(t), 'resume', t)
  for (const t of ['لا تتوقف', 'لا توقف', 'توقف عن الكتابة', 'لا', 'انتظر حتى الغد', 'تابع القراءة ثم أرسلها', 'أوقف التنزيل']) assert.equal(order(t), null, t)
  for (const t of ['stop the download', 'Wait, open the other one', 'go on to the next page', 'do not stop until it is done']) assert.equal(order(t), null, t)
})
test('“no, wait” holds the work, ordinary words do not', () => {
  for (const t of ['No, wait', "Don't open that", 'Stop', 'Actually, use the red one', 'Not that one']) assert.ok(urgent(t), t)
  for (const t of ['لا، ليس هذا', 'انتظر', 'توقف عن الكتابة']) assert.ok(urgent(t), t); for (const t of ['لاحظ هذا', 'افتح البريد', 'قفل الباب']) assert.ok(!urgent(t), t)
  for (const t of ['Now open mail', 'note this down', 'Nothing else', 'open the no entry sign', '']) assert.ok(!urgent(t), t)
})
test('its name is heard at the start only', () => {
  assert.equal(named('كلاوديوس، افتح البريد'), 'افتح البريد'); assert.equal(named('يا كلوديوس توقف'), 'توقف'); assert.equal(named('افتح كلاوديوس'), null)
  assert.equal(named('Claudius, stop'), 'stop'); assert.equal(named('Hey Claudius open mail'), 'open mail'); assert.equal(named('Hey quick hand open mail'), null); assert.equal(named('open Claudius'), null)
})
test('the pointer waits until it has arrived, and does nothing when switched off', async () => {
  let on = true; const seen = [], p = new Pointer({ shows: () => on }); p.on('point', x => seen.push(x)); await p.go(10, 10); const t = Date.now(); await p.go(600, 400, 'click')
  assert.ok(Date.now() - t >= seen[1].ms - 5 && seen[1].ms >= 130 && seen[1].ms <= 260); assert.equal(seen[1].press, 'click'); on = false; await p.go(1, 1, 'click'); assert.equal(seen.length, 2)
})
test('all pictures of one answer fit into what Claude takes at once', () => {
  for (const n of [1, 10, 40]) for (const ratio of [16 / 9, 9 / 16, 1, 733 / 800]) { const long = side(n, ratio, 800), short = long * Math.min(ratio, 1 / ratio); assert.ok(n * long * short / 750 <= 20001 && long <= 800, `${n} ${ratio}`) }
  assert.equal(side(1, 1.6, 800), 800); assert.ok(side(40, 733 / 800, 800) > 600)
})

test('a job that gets on is sent back more often than three times, but not for ever', async () => {
  const g = new Goals(); let moves = 0; g.moves = () => moves; await g.call('parts', { list: ['a', 'b'] }); let n = 0; for (let i = 0; i < 30; i++) { moves++; if (g.unfinished()) n++ } assert.equal(n, 12); g.fresh(); assert.ok(g.unfinished())
})
test('a part is not stuck before a step was tried for it, unless it is closed or for the person', async () => {
  const g = new Goals(); let steps = 0; g.steps = () => steps; await g.call('parts', { list: ['a', 'b', 'c'] }); const no = (part, tried = 'It does not look possible to me.') => g.call('parts', { stuck: [{ part, tried }] })
  assert.match((await no(1)).error, /Nothing was tried/); assert.ok(!(await no(1)).error, 'asked once'); assert.ok(!(await no(2, 'It needs the password of the user.')).error); steps++; assert.ok(!(await no(3)).error)
})
