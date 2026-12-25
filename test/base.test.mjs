// What the other parts stand on: questions of several tasks at once, no yes without anybody there, and settings of earlier versions.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Claudius } from '../core/claudius.mjs'
import { PIECES, PROMPT, instructionsFor } from '../core/prompt.mjs'
import { Questions } from '../core/questions.mjs'
import './system.mjs'        // no real Windows helper

const home = mkdtempSync(path.join(os.tmpdir(), 'qh-base-')); process.env.CLAUDIUS_HOME = path.join(home, 'home'); test.after(() => rmSync(home, { recursive: true, force: true }))
const { save } = await import('../core/store.mjs'), { Settings, connects } = await import('../core/settings.mjs'), file = path.join(home, 'home', 'settings.json')
const wait = ms => new Promise(r => setTimeout(r, ms)), driver = () => Object.assign(new EventEmitter(), { tools: [], call: async () => ({}), perform: async () => ({ ok: true }) })
const make = (o = {}) => new Claudius({ driver: driver(), free: () => true, ...o }), step = (title, more) => ({ kind: 'step', title, detail: '', ...more })
function desk(...all) { const shown = [], ended = [], q = new Questions(x => shown.push(x.title)); for (const c of all) q.of(c, a => ended.push(a.reply)); return { q, shown, ended } }

test('two questions at once can both be answered, the main task’s first', async () => {
  const main = make({ free: () => false }), helper = make({ job: 'j1', name: 'Hotels', attended: false }), { q, shown, ended } = desk(main, helper)
  const one = helper.ask(step('Send the list?')), two = helper.ask(step('Send it again?')); assert.equal(q.first.name, 'Hotels'); assert.equal(q.first.job, 'j1'); assert.equal(q.mine, null, 'words do not answer a helper')
  const three = main.ask(step('Delete the note?')), four = main.ask({ kind: 'app', title: 'Use Notes?', detail: '' }); assert.equal(q.mine.title, 'Delete the note?'); assert.equal(q.mine.job, null)
  await wait(420); assert.equal(q.answer(q.first.id, 'yes'), true); await wait(420); assert.equal(q.answer(q.first.id, 'no'), true); await wait(420); assert.equal(q.answer(q.first.id, 'yes'), true); await wait(420); assert.equal(q.answer(q.first.id, 'no'), true)
  assert.deepEqual(await Promise.all([three, four, one, two]), ['yes', 'no', 'yes', 'no']); assert.deepEqual(shown, ['Send the list?', 'Delete the note?', 'Use Notes?', 'Send the list?', 'Send it again?']); assert.equal(ended.length, 4); assert.equal(q.first, null)
  assert.equal(q.answer('gone', 'yes'), false)
})
test('a second press on the same spot does not approve the question that came after', async () => {
  const main = make({ free: () => false }), { q } = desk(main), a = main.ask(step('A')), b = main.ask(step('B')); assert.equal(q.answer(q.first.id, 'yes'), true, 'the first one can be pressed at once'); assert.equal(await a, 'yes')
  assert.equal(q.answer(q.first.id, 'yes'), null); assert.equal(q.mine.title, 'B'); await wait(420); assert.equal(q.answer(q.first.id, 'yes'), true); assert.equal(await b, 'yes')
  await wait(420); const c = main.ask(step('C')); main.ask(step('D')); q.answer(q.first.id, 'yes'); await c; assert.equal(q.answer(q.first.id, 'no'), true, 'a no always counts')
})
test('a late second press does not approve the next step of the same task either', async () => {
  const main = make({ free: () => false }), { q } = desk(main), a = main.ask(step('A')); assert.equal(q.answer(q.first.id, 'yes'), true); assert.equal(await a, 'yes'); assert.equal(q.first, null); await wait(60)
  const b = main.ask(step('B')); assert.equal(q.answer(q.first.id, 'yes'), null, 'nothing stood there for a moment in between'); await wait(420); assert.equal(q.answer(q.first.id, 'yes'), true); await b
  await wait(420); main.ask(step('C')); assert.equal(q.answer(q.first.id, 'yes'), true, 'long after the last one, it can be pressed at once')
})
test('a yes in words counts only for a question that stood there when it was begun', async () => {
  const main = make({ free: () => false }), { q } = desk(main); assert.equal(q.stood(Date.now()), false); main.ask(step('A')); await wait(50); const begun = Date.now(); assert.equal(q.stood(begun), true)
  main.ask(step('B')); q.answer(q.first.id, 'no'); assert.equal(q.mine.title, 'B'); assert.equal(q.stood(begun - 1), false, 'it was meant for A'); await wait(20); assert.equal(q.stood(Date.now()), true)
  const helper = make({ job: 'j1', attended: false }), other = desk(helper); helper.ask(step('C')); assert.equal(other.q.stood(Date.now() + 1000), false)
})
test('a countdown does not run while no bar could show it', async () => {
  let bar = false, r = null; const main = make({ seen: () => bar }); desk(main); main.ask(step('Send it?')).then(x => { r = x }); await wait(5000); assert.equal(r, null)
  bar = true; await wait(3500); assert.equal(r, null, 'then it runs in full'); await wait(900); assert.equal(r, 'yes')
})
test('a helper that nobody watches asks about apps too, also with full access', async () => {
  const helper = make({ attended: false, job: 'j1' }), { q } = desk(helper); let r = null; helper.ask({ kind: 'app', title: 'Use Notes?' }).then(x => { r = x }); await wait(20); assert.equal(r, null); q.allowApps(); await wait(20); assert.equal(r, null); assert.equal(q.answer(q.first.id, 'yes'), true); await wait(0); assert.equal(r, 'yes')
  const main = make({ free: () => false }), two = desk(main); const a = main.ask({ kind: 'app', title: 'Use Notes?' }); two.q.allowApps(); assert.equal(await a, 'yes')
})
test('new words drop only the main task’s questions', async () => {
  const main = make({ free: () => false }), helper = make({ job: 'j1', attended: false }), { q } = desk(main, helper); main.session = { busy: true, say: () => 'x' }
  const mine = main.ask(step('Mine')), theirs = helper.ask(step('Theirs')); main.tell('Do something else'); assert.equal(await mine, 'interrupted'); assert.equal(q.first.title, 'Theirs'); assert.equal(q.mine, null); helper.answer(q.first.id, 'no'); assert.equal(await theirs, 'no')
})
test('with somebody there, a risky step runs out into a yes, one after the other', async () => {
  const main = make(), { q, shown } = desk(main), t = Date.now(), at = []; assert.equal(main.attended, true)
  const a = main.ask(step('A')).then(r => at.push([r, Date.now() - t])), b = main.ask(step('B')).then(r => at.push([r, Date.now() - t])); assert.equal(q.first.ms, 4000); await Promise.all([a, b])
  assert.deepEqual(at.map(x => x[0]), ['yes', 'yes']); assert.ok(at[0][1] > 3900 && at[0][1] < 4400, at.join()); assert.ok(at[1][1] > 7900 && at[1][1] < 8700, 'the second is seen for just as long'); assert.deepEqual(shown, ['A', 'B'])
})
test('a firm question waits for a pressed yes, also with full access', async () => {
  const main = make(), { q } = desk(main); let r = null; main.ask(step('Pay 20?', { firm: true })).then(x => { r = x }); assert.equal(q.first.ms, undefined); assert.equal(q.first.firm, true)
  let app = null; main.ask({ kind: 'app', title: 'Upload?', firm: true }).then(x => { app = x }); q.allowApps(); await wait(5000); assert.equal(r, null); assert.equal(app, null); q.answer(q.first.id, 'yes'); await wait(0); assert.equal(r, 'yes')
  assert.equal(await main.ask({ kind: 'app', title: 'Use Notes?' }), 'yes', 'other apps are not asked about')
})
// With LONG=1 it waits a whole minute. Six seconds already are longer than the countdown.
test('with nobody there, a risky step waits for a press and is not done', { timeout: 90000 }, async () => {
  const did = [], d = driver(); let helper; d.perform = async (s, ctx) => { if (await helper.ask(step('Send it?')) !== 'yes' || !await ctx.ready()) return { ok: false, message: 'no' }; did.push(s); return { ok: true } }
  helper = make({ driver: d, attended: false, job: 'j1', name: 'Post' }); const { q } = desk(helper), run = helper.hands.run([{ do: 'click', name: 'Send' }]); await wait(process.env.LONG ? 60000 : 6000)
  assert.deepEqual(did, []); assert.equal(q.first.ms, undefined); helper.answer(q.first.id, 'no'); assert.equal((await run).status, 'failed'); assert.deepEqual(did, [])
})
test('settings of earlier versions still hold', () => {
  mkdirSync(path.dirname(file), { recursive: true }); const from = kept => { writeFileSync(file, typeof kept === 'string' ? kept : JSON.stringify(kept)); return new Settings() }
  let s = from({ own: false, model: 'balanced', listen: true, access: 'full', instructions: 'Short answers.' }); assert.equal(s.now.browser, 'theirs'); assert.equal(s.now.fast, false); assert.equal(connects(s.now), false); assert.ok(!('own' in s.now)); assert.deepEqual([s.now.model, s.now.listen, s.now.access, s.now.instructions], ['balanced', true, 'full', 'Short answers.'])
  s = from({ own: true }); assert.equal(s.now.browser, 'theirs'); assert.equal(connects(s.now), true)
  assert.equal(s.change({ own: false }), null); assert.equal(connects(s.now), false); const kept = JSON.parse(readFileSync(file, 'utf8')); assert.deepEqual([kept.browser, kept.fast, kept.own], ['theirs', false, undefined])
  { writeFileSync(file, '{}'); const w = new Settings({ browser: 'separate' }); assert.equal(w.now.browser, 'separate'); w.change({ browser: 'theirs' }); assert.equal(new Settings({ browser: 'separate' }).now.browser, 'theirs') }        // what they chose counts more than what it starts with
  s.change({ browser: 'separate', fast: true }); assert.equal(connects(s.now), false); assert.equal(new Settings().now.browser, 'separate'); assert.match(s.change({ browser: 'none' }), /browser must be/)
  s = from('{ half'); assert.deepEqual([s.now.browser, s.now.fast, s.now.listen, s.now.model, s.now.access], ['theirs', false, false, 'quick', null])
})
test('a settings file that is a link stays one', () => {
  const to = path.join(home, 'synced.json'), link = path.join(home, 'link.json'); writeFileSync(to, '{}'); symlinkSync(to, link); save(link, { a: 1 }); assert.ok(lstatSync(link).isSymbolicLink()); assert.equal(JSON.parse(readFileSync(to, 'utf8')).a, 1)
  const later = path.join(home, 'later.json'); symlinkSync('not yet.json', later); save(later, { a: 2 }); assert.ok(lstatSync(later).isSymbolicLink()); assert.equal(JSON.parse(readFileSync(path.join(home, 'not yet.json'), 'utf8')).a, 2)
})
test('the instructions come in pieces, each with a subject of its own', () => {
  for (const [name, text] of Object.entries(PIECES)) { assert.ok(text.trim().length > 40, name); assert.ok(PROMPT.includes(text), name); assert.equal(text, text.trim(), name) }
  assert.equal(new Set(Object.values(PIECES)).size, Object.keys(PIECES).length); assert.equal(instructionsFor(), PROMPT)
  const all = instructionsFor({ suggest: true, always: 'I live in Bern.' }); assert.ok(all.startsWith(PROMPT) && all.endsWith('I live in Bern.') && all.includes('»')); assert.ok(!instructionsFor({ base: 'You write files.' }).includes('Claudius'))
})
