// Does it go on where it should, and stop where it has to? The code around Claude, without Claude and without a screen.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import './system.mjs'        // no real Windows helper
const home = mkdtempSync(path.join(os.tmpdir(), 'qh-persist-')); process.env.CLAUDIUS_HOME = home; test.after(() => rmSync(home, { recursive: true, force: true }))
const { Judge, Ledger, big, reasonOf, sounds, undone } = await import('../core/persist.mjs'), { Claudius } = await import('../core/claudius.mjs'), { Hands } = await import('../core/hands.mjs'), { Task } = await import('../core/task.mjs'), { Lesson } = await import('../core/lesson.mjs'), { Log, faults, read } = await import('../core/log.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), job = (text, more) => { const l = new Ledger(more); l.begin(text); return l }, act = (l, steps, r) => { l.took('web_act', { steps }, r); return r }, page = (title, controls = '', address = 'http://a.example/') => ({ status: 'done', now: { page: title, address, controls } })
const missing = { status: 'failed', note: 'There is no control called “Buy” here.', now: { page: 'Shop', address: 'http://a.example/', controls: '' } }

test('short talk is left alone, also when it sounds like a question', () => {
  for (const [asked, said] of [['Thanks!', 'You are welcome. Do you want anything else?'], ['How are you?', 'Fine! What can I do for you?'], ['What is the capital of Portugal?', 'Lisbon.'], ['Good night', 'Good night.'], ['I am tired', 'I cannot help with that, but sleep well.']]) { const v = job(asked).verdict({ said }); assert.ok(!v?.send, asked) }
  assert.equal(job('Thanks!').verdict({ said: 'You can’t imagine how glad I am. Shall I go on?' }), null); assert.equal(job('What is the capital of Portugal?').verdict({ said: 'Lisbon.' }), null)
})
test('a failed last step and words of giving up send it back, with what failed and what is untried', () => {
  const l = job('Buy nothing, only find the blue mug'); act(l, [{ do: 'click', name: 'Buy' }], { ...missing }); const v = l.verdict({ said: 'I could not find it. Do you want me to look elsewhere?' })
  assert.match(v.send, /^\(From Claudius, not from the user/); assert.match(v.send, /click “Buy” on a\.example \(not found\)/); assert.match(v.send, /Not tried yet: .*search engine/); assert.match(v.send, /never done twice/)
})
test('a finished task is not disturbed, and doubt goes to the quick check', () => {
  const l = job('Open the shop and press Sale'); act(l, [{ do: 'click', name: 'Sale' }], page('Sale')); assert.equal(l.verdict({ said: 'The sale page is open.' }), null); assert.equal(l.verdict({ said: '-' }), null); assert.ok(l.verdict({ said: 'It is open. Would you like the prices?' }).judge); assert.equal(l.verdict({ said: 'I could not do it.', closed: true }), null)
  assert.equal(l.back('DONE'), null); assert.equal(l.back('ASK'), null); assert.equal(l.back(null), null); assert.ok(l.back('GO').send)
})
test('when it says after being sent back that nothing more can be done, that counts', () => {
  const l = job('Find the mug'); act(l, [{ do: 'click', name: 'Buy' }], { ...missing }); assert.ok(l.verdict({ said: 'I could not find it.' }).send); assert.equal(l.verdict({ said: '-' }), null); assert.equal(l.verdict({ said: 'I still could not find it.' }), null)
})
test('three times without anything new, or too long without it, and it ends', () => {
  let now = 0; const l = job('Find the mug', { now: () => now }), again = () => { act(l, [{ do: 'click', name: 'Buy' }], { ...missing }); return l.verdict({ said: 'I could not find it.' }) }
  const all = [again(), again(), again(), again()].map(v => !!v?.send); assert.deepEqual(all, [true, true, true, false]); assert.equal(l.outcome({ said: 'I could not find it.' }), 'limit')
  const m = job('Find the mug', { now: () => now }); act(m, [{ do: 'click', name: 'Buy' }], { ...missing }); now += 301000; assert.equal(m.verdict({ said: 'I could not find it.' }), null)
  const n = job('Find it'); let sent = 0; for (let i = 0; i < 40; i++) { act(n, [{ do: 'click', name: 'x' }], page('p', '', `http://s${i}.example/`)); act(n, [{ do: 'click', name: 'Buy' }], { ...missing }); if (n.verdict({ said: 'I could not find it.' })?.send) sent++ } assert.equal(sent, 10, 'also with something new every time, there is an end')
})
test('a no ends it: no sending back, no second question, no other key for the same', async () => {
  const l = job('Post it'); act(l, [{ do: 'click', name: 'Post' }], { status: 'failed', note: 'The user said no to this step. Do not try it another way.', now: {} }); assert.equal(l.verdict({ said: 'I could not post it. Shall I try another way?' }), null)
  l.no({ kind: 'step', title: 'Press “Post”?' }); assert.ok(l.settled({ kind: 'step', title: 'Press “Share”?' })); assert.ok(!l.settled({ kind: 'app', title: 'Use Notes?' })); assert.match(l.stop({ do: 'key', keys: ['cmd', 'return'] }), /said no/); assert.equal(l.stop({ do: 'click', name: 'Next' }), null)
  l.more('Yes, do post it after all'); assert.ok(!l.settled({ kind: 'step', title: 'Press “Post”?' })); assert.equal(l.stop({ do: 'key', keys: ['return'] }), null)
  const d = Object.assign(new EventEmitter(), { tools: [], call: async () => ({}), perform: async () => ({ ok: true }) }), c = new Claudius({ driver: d }), asked = []; c.on('ask', q => { asked.push(q.title); setTimeout(() => c.answer(q.id, 'no'), 5) })
  assert.equal(await c.ask({ kind: 'step', title: 'Press “Post”?', detail: '' }), 'no'); assert.equal(await c.ask({ kind: 'step', title: 'Press “Share”?', detail: '' }), 'no'); assert.deepEqual(asked, ['Press “Post”?'], 'they are asked once')
})
test('a no from the job before does not reach into the next one', async () => {
  const d = Object.assign(new EventEmitter(), { tools: [], call: async () => ({}), perform: async () => ({ ok: true }) }), c = new Claudius({ driver: d }), q = { kind: 'step', title: 'Press “Post”?', detail: '' }; let open; c.on('ask', x => { open = x.id })
  const first = c.ask(q); await wait(5); c.ledger.begin('Something new'); c.answer(open, 'no'); assert.equal(await first, 'no'); assert.equal(c.ledger.refused, null); const next = c.ask(q); await wait(5); c.answer(open, 'yes'); assert.equal(await next, 'yes', 'they are asked again')
})
test('the same step that failed the same way twice is not done a third time', async () => {
  let n = 0, now = 0; const l = job('x', { now: () => now }), h = new Hands({ perform: async () => { n++; return { ok: false, message: 'There is no control called “Buy” here.' } } }); h.before = s => l.stop(s); h.after = (s, r) => l.went(s, r)
  const go = () => h.run([{ do: 'click', name: 'Buy' }]); await go(); await go(); const r = await go(); assert.equal(n, 2); assert.match(r.note, /failed the same way twice/); await h.run([{ do: 'click', name: 'Sell' }]); assert.equal(n, 3, 'another step is'); now += 31000; await go(); assert.equal(n, 4, 'and after a while the same one too')
  l.tool = 'web_program'; await go(); await go(); await go(); assert.equal(n, 7, 'a program may ask as often as it likes')
})
test('a step that sends is not repeated when nobody knows whether it was done', () => {
  const l = job('Send it'), s = { do: 'click', name: 'Send' }; l.went(s, { ok: false, message: 'broke off during this step, so it is not known whether the step was done.' }, true); assert.match(l.stop(s), /not known/); l.took('look', { app: 'Chat' }, { window: 'Chat', controls: '' }); assert.equal(l.stop(s), null, 'after a look it may be, with a new question')
})
test('failures name another way, and where a control stood before', () => {
  const l = job('x'); act(l, [{ do: 'click', name: 'Home' }], page('Home', '1 link "Our team"\n2 link "Jobs"', 'http://a.example/')); act(l, [{ do: 'click', name: 'Jobs' }], page('Jobs', '', 'http://a.example/jobs'))
  const r = act(l, [{ do: 'click', name: 'Our team' }], { status: 'failed', note: 'There is no control called “Our team” here.', now: { page: 'Jobs', address: 'http://a.example/jobs', controls: '' } }); assert.match(r.else, /Open http:\/\/a\.example\/ first/)
  assert.match(act(l, [{ do: 'click', name: 'Go' }], page('One moment', '· Confirm that you are not a robot.')).else, /leave the check alone/i); assert.match(act(l, [{ do: 'click', name: 'Go' }], page('Search', '· 0 results for “x”.')).else, /misheard/); assert.equal(act(l, [{ do: 'click', name: 'Go' }], page('Fine')).else, undefined)
  assert.equal(act(l, [{ do: 'click', name: 'Send' }], { status: 'failed', note: 'The user said no to this step.' }).else, undefined, 'never after a no')
})
test('a robot check is a reason to go around it, and a password to show the place', () => {
  const l = job('Look it up', { lessons: () => true }); act(l, [{ do: 'click', name: 'Search' }], page('One moment', '· I am not a robot')); const v = l.verdict({ said: 'Please tick the box yourself.' }); assert.match(v.send, /Leave the robot check alone/); assert.doesNotMatch(v.send, /leave them alone/)
  const p = job('How many points?', { lessons: () => true }); act(p, [{ do: 'click', name: 'x' }], page('Club', '1 textbox "Card number"')); assert.ok(p.verdict({ said: 'You need to sign in yourself. Tell me when you are done.' }).judge); assert.match(p.back('SHOW').send, /call lesson now/); p.took('lesson', {}, { status: 'waiting' }); assert.equal(p.verdict({ said: 'Please sign in where the box is. I could not go on.' }), null, 'they were shown it, and are away')
})
test('a page that is busy gets some patience, also when nothing on it changes', () => {
  const l = job('Get the number'), busy = act(l, [{ do: 'click', name: 'Load' }], page('Report', '· The server is busy. Nothing was loaded.')); assert.match(busy.else, /pass by itself.*ms:15000/); const v = l.verdict({ said: 'I could not get it. The server is busy.' }); assert.match(v.send, /wait of 20 seconds/)
  assert.match(act(l, [{ do: 'wait', until: 'visitors' }], { status: 'failed', note: '“visitors” did not appear within 20 s.', now: { page: 'Report', address: 'http://a.example/', controls: '' } }).else, /pass by itself/); assert.equal(act(l, [{ do: 'click', name: 'Load' }], page('Report', '· Loaded. Visitors: 12')).else, undefined)
})
test('a robot check is never answered, by name, by number, at a point or with a key', () => {
  const l = job('Look it up'); assert.match(l.stop({ do: 'click', name: 'I am not a robot' }), /robot check/); assert.equal(l.stop({ do: 'click_at', x: 5, y: 5 }), null)
  act(l, [{ do: 'click', name: 'Search' }], page('One moment', '6 checkbox "I am not a robot"', 'http://a.example/s')); for (const s of [{ do: 'click', on: 6 }, { do: 'click_at', x: 5, y: 5 }, { do: 'key', keys: ['space'] }]) assert.match(l.stop(s), /robot check/); l.tool = 'web_program'; assert.match(l.stop({ do: 'click', on: 6 }), /robot check/); assert.equal(l.stop({ do: 'click', name: 'Home' }), null); assert.equal(l.stop({ do: 'wait', until: 'not a robot' }), null)
  l.took('web_look', { find: 'x' }, { page: 'One moment', address: 'http://a.example/s', controls: '' }); assert.ok(l.stop({ do: 'click_at', x: 5, y: 5 }), 'a search in the page does not make it go away'); l.begin('Something else'); assert.ok(l.stop({ do: 'click_at', x: 5, y: 5 }), 'nor does a new job')
  l.took('web_open', { url: 'http://a.example/' }, { page: 'Home', address: 'http://a.example/', controls: '7 link "Shelves"' }); assert.equal(l.stop({ do: 'click_at', x: 5, y: 5 }), null)
})
test('a robot check is not handed to the person either, before other ways were tried', () => {
  const l = job('Look it up', { lessons: () => true }), ask = () => l.first('lesson', { steps: [{ say: 'Tick this.', name: 'I am not a robot' }] }); assert.equal(ask(), null); act(l, [{ do: 'click', name: 'Search' }], page('One moment', '· I am not a robot', 'http://a.example/s')); assert.match(ask().error, /Not yet/)
  for (const p of ['a', 'b', 'c', 'd', 'e']) act(l, [{ do: 'click', name: p }], page(p, '', `http://a.example/${p}`)); act(l, [{ do: 'click', name: 'Search' }], page('One moment', '· I am not a robot', 'http://a.example/s')); for (const p of ['a', 'b', 'c', 'd']) l.took('web_act', { steps: [{ do: 'click', name: p }] }, { status: 'done', now: { page: 'One moment', address: 'http://a.example/s', controls: '', note: 'Only what is new' } }); assert.equal(ask(), null)
})
test('a closing sentence that leaves the last press to the person is noticed', () => {
  for (const t of ['The number is entered. I have not pressed Save.', 'It is not saved yet.', 'Press Save on the page when you are ready.', 'I haven’t sent it.', 'The list is made. I did not open every note, so tell me if something is missing.', 'I haven’t compared all the pairs.', 'Tick the box yourself.']) assert.ok(undone(t), t)
  for (const t of ['The phone number is now 555-0142.', 'Saved.', 'The report is open.', 'I pressed Save, and the page says it is done.']) assert.ok(!undone(t), t)
})
test('a lesson wants a place to mark, and takes a browser as the page that is open', async () => {
  const r = room([P('one', '1 button "Go"')]); assert.match((await r.l.call('lesson', { title: 't', steps: [{ say: 'Do it.' }] }, r.hands)).error, /Nothing would be marked/); let done = r.l.call('lesson', { title: 't', steps: [{ say: 'Do it.' }] }, r.hands); await wait(60); r.l.press('next'); assert.equal((await done).status, 'done')
  r.l.reach.web.tab = 1; done = r.l.call('lesson', { title: 't', steps: [{ say: 'Press this.', app: 'Google Chrome', name: 'Go' }] }, r.hands); await wait(60); assert.equal(r.marks.calls.find(c => c.name)?.name, 'Go'); r.l.press('next'); await done
})
test('steps that were meant for another page than the open one are told', () => {
  const l = job('Flag them'); assert.match((() => { const r = page('Order 5'); l.took('web_act', { window: 'Order 2', steps: [{ do: 'click', name: 'Flag' }] }, r); return r.else })(), /done on “Order 5”.*not on “Order 2”/); const r = page('Order 2'); l.took('web_act', { window: 'Order 2', steps: [{ do: 'click', name: 'Flag' }] }, r); assert.equal(r.else, undefined)
})
test('a sign-in that is in view is shown without asking anybody', () => {
  const l = job('How many points do I have?', { lessons: () => true }); l.took('web_open', { url: 'http://a.example/' }, { page: 'Club', address: 'http://a.example/', controls: '1 textbox "E-mail"\n2 textbox "Password"\n3 button "Sign in"' }); assert.match(l.verdict({ said: 'Please sign in yourself, then tell me when you are done.' }).send, /call lesson now/)
})
test('reasons and sounds', () => {
  for (const [t, r] of [['Google Chrome is off limits because x', 'limits'], ['“Save” is disabled.', 'disabled'], ['The page did not open: net::ERR_NAME_NOT_RESOLVED', 'address'], ['That is a password field. Ask the user to fill it in.', 'private'], ['“x” did not appear within 5 s.', 'late'], ['whatever', 'other']]) assert.equal(reasonOf(t), r, t)
  assert.ok(sounds('Location Services is probably off, so the location is blocked.').guessing); assert.ok(!sounds('The report has 12 pages. The first is about water.').giving)
})
test('a job outlives the program, but no password gets into its file', async () => {
  const file = path.join(home, 'job.json'), secret = t => /password/i.test(t), t = new Task({ file, secret }); t.begin('Sort my list'); t.went({ parts: [{ text: 'one', state: 'done' }, { text: 'two', state: 'open' }], ledger: { did: ['click “One”', 'type password'], deeds: ['Sent “hi”'] } }); await wait(900)
  const kept = Task.left(file); assert.equal(kept.asked[0], 'Sort my list'); assert.deepEqual(kept.did, ['click “One”']); const u = new Task({ file, secret }); u.take(kept); assert.match(u.again(), /do not remember it.*Sort my list.*Finished parts: 1\. one.*Open parts: 2\. two.*never to be done again: Sent “hi”/s); assert.match(u.again(true), /broke off/)
  u.end(); assert.equal(Task.left(file), null); u.begin('My password is x'); await wait(900); assert.doesNotMatch(readFileSync(file, 'utf8'), /password/); assert.equal(Task.left(file), null); const v = new Task({ file }); v.begin('Nobody can tell'); await wait(900); assert.equal(Task.left(file), null)
})

// ---- lessons, on a made-up page
function room(pages, system = process.platform) {
  const said = [], state = { at: 0 }, web = { tab: null, call: async () => pages[state.at] }, marks = { calls: [], call: async a => { const m = a.marks[0]; if (!pages[state.at].controls.includes(m.name)) return { error: `There is no control called “${m.name}” here.` }; marks.calls.push(m); return { drawn: 1 } }, clear() { marks.calls.push('clear') }, put() {} }
  const l = new Lesson({ system, reach: { web, marks, screen: { call: async () => ({ error: 'Vault is off limits because it holds passwords. Tell the user.' }) }, driver: {} }, pace: 25, patience: 600, open: async a => { said.push(a) } }); l.on('lesson', m => said.push(m.at ? `${m.at}/${m.all} ${m.say}` : 'over')); return { l, said, state, marks, hands: { epoch: 1, pendingSteers: new Set() } }
}
const P = (page, controls, address = `http://a.example/${page}`) => ({ page, controls, address })
test('a lesson goes on by itself when the person has done the step', async () => {
  const r = room([P('one', '1 checkbox "News" (unchecked)\n2 button "Save"'), P('one', '1 checkbox "News" (checked)\n2 button "Save"'), P('two', '· Saved')]), done = r.l.call('lesson', { title: 'Settings', steps: [{ say: 'Tick this.', name: 'News' }, { say: 'Now save.', name: 'Save' }] }, r.hands)
  await wait(150); assert.deepEqual(r.said, ['1/2 Tick this.']); r.state.at = 1; await wait(150); assert.equal(r.said.at(-1), '2/2 Now save.'); r.state.at = 2; const x = await done; assert.equal(x.status, 'done'); assert.equal(x.now.page, 'two'); assert.equal(r.said.at(-1), 'over'); assert.equal(r.l.now, null); assert.equal(r.marks.calls.at(-1), 'clear')
})
test('typing into the last field is not the end of a lesson, the next page is', async () => {
  const r = room([P('in', '1 textbox "E-mail"\n2 button "Sign in"'), P('in', '1 textbox "E-mail" = "a@b"\n2 button "Sign in"'), P('home', '· Welcome')]); let x = null; r.l.call('lesson', { title: 't', steps: [{ say: 'Sign in here.', name: 'E-mail' }] }, r.hands).then(y => { x = y }); await wait(80); r.state.at = 1; await wait(250); assert.equal(x, null); r.state.at = 2; await wait(120); assert.equal(x.status, 'done')
})
test('a lesson ends with the time, with End, with Next, and with new words', async () => {
  const one = [P('one', '1 button "Go"')], start = () => { const r = room(one); return { ...r, done: r.l.call('lesson', { title: 't', steps: [{ say: 'Press this.', name: 'Go' }] }, r.hands) } }
  assert.equal((await start().done).status, 'waiting'); let r = start(); await wait(60); assert.ok(r.l.press('end')); assert.equal((await r.done).status, 'ended'); r = start(); await wait(60); r.l.press('next'); assert.equal((await r.done).status, 'done'); r = start(); await wait(60); r.hands.pendingSteers.add(1); assert.equal((await r.done).status, 'new_instruction'); assert.equal(r.l.press('next'), false)
})
test('where Claudius may not look it only says it, and only harmless pages of the settings open', async () => {
  let r = room([P('x', '')]), done = r.l.call('lesson', { title: 't', steps: [{ say: 'Unlock it.', app: 'Vault', name: 'Unlock' }] }, r.hands); await wait(120); assert.deepEqual(r.marks.calls, []); r.l.press('next'); assert.equal((await done).status, 'done')
  for (const [system, page] of [['darwin', /^x-apple\.systempreferences:.*LocationServices$/], ['win32', /^ms-settings:privacy-location$/]]) {
  r = room([P('x', '')], system); assert.match((await r.l.call('lesson', { title: 't', steps: [{ say: 'x', settings: 'full disk access' }] }, r.hands)).error, /no settings page/); r = room([P('x', '')], system); r.l.reach.driver.call = async () => ({ data: { windows: [] } }); done = r.l.call('lesson', { title: 't', steps: [{ say: 'Switch it on.', settings: 'location' }] }, r.hands); await wait(120); assert.match(r.said[0], page); r.l.press('next'); assert.equal((await done).status, 'done')
  }
})
test('causes are looked up, and what cannot be known is said to be unknown', async () => {
  // macOS gives each of the two rights by itself, and there is a page for it. Windows asks for none, so there it can only be the driver.
  for (const [system, apps, place] of [['darwin', /not let Claudius see the screen.*lesson/, 'mac_location'], ['win32', /screen does not answer.*start it again/, 'location_services']]) {
  const l = new Lesson({ system, reach: { web: { tab: 1, driver: { joined: true, call: async () => ({ data: { result: { result: { value: 'denied' } } } }) } }, marks: {}, screen: {}, driver: { permissions: async () => ({ control: true, see: false }) } }, net: async () => false }), r = await l.call('check', {}); assert.match(r.apps, apps); assert.match(r.internet, /does not answer/); assert.match(r.location, /refuses/); assert.match(r[place], /not known/)
  }
})

test('the log can be read, holds no secrets, and says where it went wrong', () => {
  const folder = path.join(home, 'logs'), log = new Log({ folder }), step = (note, ms = 1200) => log.step({ name: 'web_act', ms, args: { steps: [{ do: 'click', name: 'Buy' }] }, result: note ? { status: 'failed', note, now: { page: 'Shop' } } : page('Shop') })
  log.asked('Find the mug'); step('There is no control called “Buy” here.'); log.said('I could not find it.'); log.end('gaveUp'); log.asked('Open the shop'); step(); log.said('It is open.'); log.end('ok'); log.asked('No, I said the other shop'); step(); log.end('ok')
  log.asked('My password is hunter22'); step(); log.said('I typed hunter22.'); log.end('ok'); const all = readdirSync(folder).map(f => readFileSync(path.join(folder, f), 'utf8')).join(''); assert.doesNotMatch(all, /hunter22/); assert.match(all, /web_act: click “Buy” \(1\.2 s\) FAILED: failed\. There is no control/)
  assert.deepEqual(read(folder).map(j => j.end), ['gaveUp', 'wrong', 'ok', 'ok']); const t = faults(folder); assert.match(t, /4 pieces of work.*2 went through, 2 did not/); assert.match(t, /It gave up after something did not work: 1/); assert.match(t, /then you said: No, I said the other shop/)
  writeFileSync(path.join(folder, '2020-01-01.log'), 'old'); new Log({ folder }); assert.ok(!readdirSync(folder).includes('2020-01-01.log')); const off = new Log({ folder: path.join(home, 'none'), on: () => false }); off.asked('x'); assert.equal(faults(path.join(home, 'none')), 'There is nothing in the logs yet.'); log.clear(); assert.deepEqual(readdirSync(folder), [])
})
test('a file that only the person has may be asked for, but not when it was given', () => {
  const ask = 'I couldn’t find it. Could you drop the file onto the bar, or tell me its name or location?', failed = l => { act(l, [{ do: 'click', name: 'Report' }], { ...missing }); return l }
  assert.equal(job('Change the prices in my file').verdict({ said: ask }), null); assert.equal(failed(job('Change the prices in my file')).verdict({ said: ask }), null)
  assert.ok(failed(job('Change the prices in my file', { given: () => true })).verdict({ said: ask })?.send); assert.ok(failed(job('Find the mug')).verdict({ said: 'I could not find it. Could you open the file?' })?.send)
  assert.ok(failed(job('Write to Ann')).verdict({ said: 'There are two. Which one do you mean?' })?.judge)
})

// ---- longer jobs
const LONG = 'Make a short presentation from this report: a title, one slide for each chapter with three points, the picture from chapter two, and a last slide with next steps.'
test('a job with several parts is told from a short one', () => {
  for (const t of [LONG, 'There are some files twice in this folder. Keep the newest of each and throw the others away.', 'Collect everything I still have to buy from my notes into one new note called Shopping, nothing twice.', 'The total in this budget can’t be right. Find out why and repair it. Then save the file.', 'I start at the station and need the post office, the bakery and the library. Put pins on them in the order that makes the shortest way.']) assert.ok(big(t), t)
  for (const t of ['Open Notes', 'Set a timer for ten minutes and play some music', 'Change the price of the lamp to 49. Then save the file.', 'Hey, can you please open my notes and, um, tell me what I wrote about the trip to Italy last week', 'What is the nearest bakery to me? The map is at http://town.localhost:4', 'Close every tab', 'Which place did we agree on for the summer party, and who hasn’t answered yet?', 'I was at the market this morning and it was full of people, noise and very good cheese']) assert.ok(!big(t), t)
})
test('a longer job is compared with the request before it ends: one look, then the quick check, and what is missing goes back', () => {
  const l = job(LONG); act(l, [{ do: 'click', name: 'Add slide' }], page('Deck')); const v = l.verdict({ said: 'The deck is made.' }); assert.ok(v.review); assert.match(v.send, /^\(From Claudius, not from the user/); assert.equal(l.sent, 0)
  l.took('web_look', {}, page('Deck').now); const w = l.verdict({ said: 'The deck has six slides.' }); assert.match(w.judge, /several parts/); assert.match(l.back('GO', 'the picture from chapter two').send, /missing: “the picture from chapter two”/)
  act(l, [{ do: 'click', name: 'Insert picture' }], page('Deck')); assert.match(l.verdict({ said: 'Now all is there.' }).judge, /Insert picture/); assert.equal(l.verdict({ said: 'Now all is there.' }), null, 'looked at once for each round of work')
  const s = job('Press Sale'); act(s, [{ do: 'click', name: 'Sale' }], page('Sale')); assert.equal(s.verdict({ said: 'Done.' }), null, 'a short one ends as before')
  const d = job(LONG); act(d, [{ do: 'click', name: 'Add slide' }], page('Deck')); d.no({ kind: 'step', title: 'Press “Save”?' }); assert.equal(d.verdict({ said: 'I left it.' }), null, 'a no ends it')
})
test('a long job that gets on is not cut, and one that does not is', () => {
  const l = job(LONG); let n = 0; for (let i = 0; i < 60; i++) { act(l, [{ do: 'click', name: `x${i}` }], page('p', '', `http://s${i}.example/`)); act(l, [{ do: 'click', name: 'Buy' }], { ...missing }); if (l.verdict({ said: 'I could not find it.' })?.send) n++ } assert.equal(n, 10)
  const m = job(LONG); act(m, [{ do: 'click', name: 'a' }], page('p')); n = 0; for (let i = 0; i < 20; i++) { act(m, [{ do: 'click', name: 'Buy' }], { ...missing }); if (m.verdict({ said: 'I could not find it.' })?.send) n++ } assert.equal(n, 5)
  let now = 0; const r = job(LONG, { now: () => now }); for (let i = 0; i < 40; i++) { now += 60000; r.took('read_file', { file: `f${i}` }, { text: 'x' }) } act(r, [{ do: 'click', name: 'Buy' }], { ...missing }); assert.ok(r.verdict({ said: 'I could not find it.' })?.send, 'forty minutes of reading are no standstill'); now += 7200000; assert.equal(r.verdict({ said: 'I could not find it.' }), null, 'after two hours it is over')
})
test('a dash does not end a job whose own words said that it was not done, twice at most', () => {
  const l = job('Find the mug'), said = 'I could not find it.'; act(l, [{ do: 'click', name: 'Buy' }], { ...missing }); l.heard(said); assert.ok(l.verdict({ said }).send); l.heard('-'); const v = l.verdict({ said: '-' }); assert.match(v.judge, /LAST WORDS: I could not find it\./); assert.match(l.back('GO').send, /did no step since/); assert.ok(l.verdict({ said: '-' }).judge); assert.equal(l.verdict({ said: '-' }), null)
})
test('a question goes to the person only after it looked for the answer itself, but at once when only they decide', () => {
  const ask = (request, said) => { const l = job(request); act(l, [{ do: 'click', name: 'Use my location' }], page('Map')); l.verdict({ said }); return l }
  const l = ask('What is the nearest bakery to me?', 'The map could not get your location. Tell me your street and I’ll find it.'); assert.match(l.back('ASK').send, /See first whether it stands somewhere already.*Never guess it/); assert.equal(l.back('ASK'), null, 'the second time they are asked')
  for (const [r, s] of [['Write to Ann that I am late', 'I could not find Ann. Whom do you mean?'], ['Find the bill', 'I could not tell. Which one do you mean?'], ['Tidy the folder', 'I could not tell whether to delete it. Tell me.'], ['Open the bank', 'I could not go on. Tell me when you have typed your password.']]) assert.equal(ask(r, s).back('ASK'), null, r)
})
test('the quick check says what is missing, and an answer of one word still counts', async () => {
  const answer = text => new Judge({ make: () => Object.assign(new EventEmitter(), { alive: true, start() {}, close() {}, say() { setImmediate(() => { this.emit('words', text); this.emit('turnEnd') }) } }) })
  for (const [t, word, missing] of [['GO: the last two files', 'GO', 'the last two files'], ['GO', 'GO', ''], ['DONE', 'DONE', ''], ['DONE: all of it', 'DONE', ''], ['hm', null, '']]) { const j = answer(t); assert.equal(await j.ask('x'), word); assert.equal(j.missing, missing); j.close() }
})

test('the check hears what was said on the way, and the same complaint twice does not hold up a job that is done', () => {
  const l = job(LONG); act(l, [{ do: 'click', name: 'Add slide' }], page('Deck')); l.along('The two have the same text.'); assert.match(l.facts('All is there.'), /ON THE WAY: The two have the same text\./)
  l.heard('All is there.'); assert.ok(l.back('GO', 'proof that the first slide was compared')); assert.equal(l.back('GO', 'proof that the first slide was compared with it'), null); assert.ok(l.back('GO', 'the picture from chapter two'), 'something else is')
  l.heard('I could not find the picture.'); assert.ok(l.back('GO', 'the picture from chapter two'), 'and so is what it says itself was not done')
})

test('sent back because of an open part, a dash alone does not end a longer job without the check', () => {
  const l = job(LONG); act(l, [{ do: 'click', name: 'Add slide' }], page('Deck')); l.took('web_look', {}, page('Deck').now); l.heard('One slide is made.'); l.heard('-'); assert.match(l.verdict({ said: '-', parts: 3 }).judge, /LAST WORDS: One slide is made\./)
})

test('reading a file after it was sent back is a step, so the check looks once more', () => {
  const l = job(LONG); l.took('change_file', { file: 'f2', steps: [{ do: 'slide' }] }, { status: 'done', written: true }); l.took('outline_file', { file: 'f2' }, { slides: 6 }); l.heard('Six slides are made.'); assert.ok(l.verdict({ said: 'Six slides are made.' }).judge); assert.ok(l.back('GO', 'the picture from chapter two'))
  l.took('read_file', { file: 'f1' }, { text: 'x' }); const said = 'The picture is still missing. Send me the image.'; l.heard(said); assert.match(l.verdict({ said }).judge, /worked: read on f1/)
})

// ---- what a review of the longer jobs found
const CHANGE = 'Go through all the files, fix every total, rename them, and write a summary of each into the notes', ready = l => { l.heard('Ready.'); return l.verdict({ said: 'Ready.' }) }, did = (l, name) => act(l, [{ do: 'click', name }], page('Deck'))
test('after something was sent, only what sends nothing is finished, and a second one waits for a pressed yes', () => {
  const send = (l, title) => { l.agree({ title, kind: 'step' }); l.went({ do: 'click', name: 'Send' }, { ok: true, message: 'Pressed Send' }, true) }, l = job('Collect the three prices, compare them, and send a message about all of them to Ann'); send(l, 'Send the message to Ann?'); did(l, 'Next')
  assert.match(l.verdict({ said: 'I sent it to Ann.' }).judge, /not sent again/); assert.match(l.back('GO', 'the third price in the message').send, /Send the message to Ann”\. Send, post or pay nothing more now, also not a corrected one.*tell them plainly/)
  l.went({ do: 'type', name: 'Note', text: 'Prices 1, 2, 3' }, { ok: true, message: 'typed' }); for (const title of ['Send the message to Ann?', 'Sends the corrected message to Ann?', 'Post it on the board?']) assert.match(l.twice({ kind: 'step', title }), /already in this job/, title)
  assert.equal(l.twice({ kind: 'step', title: 'Deletes the draft of the message?' }), null); assert.match(l.twice({ kind: 'step', title: 'Pay 12 euros?' }), /already in this job/, 'sending and paying are one kind'); l.more('Send her the third one too'); assert.equal(l.twice({ kind: 'step', title: 'Send the message to Ann?' }), null, 'they have spoken')
  const d = job('Throw away the copies'); for (let i = 0; i < 2; i++) { assert.equal(d.twice({ kind: 'step', title: `Moves copy ${i} to the trash?` }), null); send(d, `Moves copy ${i} to the trash?`) } assert.doesNotMatch(d.back('GO', 'the last copy').send, /nothing more now/)
})
test('what only the person can say goes to them at once, also while parts are open', async () => {
  const c = new Claudius({ driver: Object.assign(new EventEmitter(), { tools: [] }) }), l = c.ledger; l.begin(CHANGE); await c.goals.call('parts', { list: ['numbers', 'mail'] })
  for (const t of ['The numbers are in. Which Sara should I send the mail to, Sara Klein or Sara Lund?', 'Do you agree to the terms?', 'Two are left. What colour do you want?', 'Should I cancel the subscription?']) assert.ok(l.theirs(t), t)
  for (const t of ['The first is done. Shall I go on with the second?', 'One more bit is done.', 'I sent it. What is left is the table.']) assert.ok(!l.theirs(t), t)
})
test('only a question for a fact that stands somewhere is sent back', () => {
  const asked = said => { const l = job(CHANGE); did(l, 'a'); l.heard(said); l.verdict({ said }); return l.back('ASK') }
  for (const t of ['I could not find it. Which account should I use?', 'I can’t tell which Sara it is. Should I take Sara Klein?', 'I have not pressed it yet: shall I submit the application?', 'I could not decide: should I cancel the subscription?', 'I have not accepted yet. Do you agree to the terms?', 'I could not go on. Shall I register you?', 'I could not tell. Should I call them?', 'I could not choose. What colour do you want?', 'I could not go on. Is that all right?']) assert.equal(asked(t), null, t)
  for (const t of ['I could not find the start. What is your address?', 'I could not see it. Where is the folder?', 'I could not find out the date. Can you tell me the date of the party?']) assert.match(asked(t).send, /See first whether it stands somewhere/, t)
})
test('what is left of a complaint is not the same complaint, but the same without a step is', () => {
  for (const [a, b] of [['totals in the files March, April and June', 'totals in the file June'], ['the picture on slide 3 and slide 5', 'the picture on slide 5'], ['the summary for each of the notes', 'summary for the last two notes']]) {
    const l = job(CHANGE); did(l, 'a'); ready(l); ready(l); assert.ok(l.back('GO', a)); did(l, 'b'); ready(l); assert.ok(l.back('GO', b), b); l.heard('Ready.'); assert.equal(l.back('GO', b), null, 'without a step') }
  const l = job(CHANGE); did(l, 'a'); l.heard('Ready.'); assert.ok(l.back('GO', 'the picture on slide 3')); did(l, 'b'); l.heard('Ready.'); assert.equal(l.back('GO', 'the picture on slide 3'), null, 'word for word the same, although it did something')
})
test('short requests and questions are no big jobs, in three languages', () => {
  for (const t of ['Open Spotify, turn the volume down a bit and then play the next song in my list please', 'Look up when the shop opens on Saturday, and tell me if it is open on every holiday', 'Read this page and tell me in one sentence what it says about the refund, the price and delivery.', 'Can you tell me what all of these buttons do, and which one I should turn on first?', 'Why did you change that? I only wanted to know what every sheet is for, short answer please.', 'What is the difference between a debit card, a credit card and a charge card, and which one is safest?', 'Search for a pasta recipe with tomatoes, garlic and basil, and open the first one you find.',
    'Öffne Spotify, mach die Musik ein bisschen leiser und spiel dann bitte das nächste Lied in der Liste', 'Kannst du mir sagen, wann der Bäcker aufmacht, und ob er an jedem Feiertag offen ist?', 'افتح سبوتيفاي واخفض الصوت قليلا ثم شغل الأغنية التالية في قائمتي من فضلك', 'ما هو أقرب مخبز إلى بيتي وهل هو مفتوح في كل أيام الأسبوع القادم؟']) assert.ok(!big(t), t)
  for (const t of [CHANGE, 'Put the numbers into the table, sort it by date, add a chart and write a heading above it', 'Öffne alle Dateien im Ordner, sammle die Zahlen, schreibe sie in eine neue Tabelle, sortiere sie nach Datum und lösche doppelte Zeilen', 'Mach aus dem Bericht eine kurze Präsentation: eine Titelfolie, eine Folie für jedes Kapitel mit drei Punkten, und danach eine Folie mit den nächsten Schritten.', 'افتح كل الملفات في المجلد واجمع الأرقام من كل ملف ثم ضعها في جدول جديد واحفظه وأرسل لي ملخصا قصيرا عن كل شهر', 'اجمع كل الأسعار من الملفات، ورتبها حسب التاريخ، ثم اكتب ملخصا لكل شهر في ملف جديد']) assert.ok(big(t), t)
})
test('a job that never satisfies the check ends soon, parts and check share one count, and a part that is done counts as getting on', async () => {
  let l = job(CHANGE), n = 0; for (let r = 0; r < 60; r++) { did(l, `x${r}`); const v = ready(l); if (!v) break; if (v.judge && !l.back('GO', ['picture', 'heading', 'footer', 'colour', 'margin'][r % 5] + ` thing ${r}`)) break; n++ } assert.ok(n <= 7, `${n}`)
  const c = new Claudius({ driver: Object.assign(new EventEmitter(), { tools: [] }) }), g = c.goals; l = c.ledger; l.begin(CHANGE); await g.call('parts', { list: Array.from({ length: 30 }, (_, i) => `part ${i}`) }); n = 0
  for (let i = 1; i <= 30; i++) { await g.call('parts', { done: [i] }); if (g.unfinished()) n++ } assert.equal(n, 10, 'with a part done each time'); assert.ok(l.spent); assert.equal(l.verdict({ said: 'I could not do it.' }), null)
  l.begin(CHANGE); g.clear(); await g.call('parts', { list: ['a', 'b'] }); n = 0; for (let i = 0; i < 20; i++) { did(l, `y${i}`); if (g.unfinished()) n++; if (l.back('GO', `thing ${i}`)) n++; if (l.spent) break } assert.ok(n <= 10, `${n}`)
})
test('two hours count for open parts as well, but not what was paused, and new words begin them anew', async () => {
  let now = 0; const c = new Claudius({ driver: Object.assign(new EventEmitter(), { tools: [] }) }), l = c.ledger; l.now = () => now; l.begin(CHANGE); await c.goals.call('parts', { list: ['a'] }); assert.ok(c.goals.unfinished()); now = 7300000; assert.equal(c.goals.unfinished(), null)
  l.more('and now also do the second folder'); c.goals.fresh(); did(l, 'a'); assert.ok(!l.spent); assert.ok(l.verdict({ said: 'I did the first file only, not the others.' }))
  const j = job(CHANGE, { now: () => now }); did(j, 'a'); j.hold(); j.hold(); now += 9000000; j.go(); assert.ok(!j.spent, 'still held'); j.go(); assert.ok(!j.spent); assert.ok(j.verdict({ said: 'I could not do the rest.' })); now += 7300000; assert.ok(j.spent)
})
test('after hundreds of steps the check still looks', () => {
  const l = job(CHANGE); for (let i = 0; i < 190; i++) did(l, `s${i}`); ready(l); assert.ok(ready(l).judge); l.back('GO', 'the chart'); for (let i = 0; i < 20; i++) did(l, `t${i}`); assert.ok(l.tries.length < 200); assert.match(ready(l).judge, /STEPS \(210\)/)
})
test('a question for a fact is not turned into a lesson, and a lesson that does not work is not asked for again and again', () => {
  const l = job('What is the nearest bakery to me?', { lessons: () => true }); act(l, [{ do: 'click', name: 'Use my location' }], page('Map')); const said = 'I could not get your location. Could you tell me your street?'; l.heard(said); assert.ok(l.verdict({ said }).judge); assert.doesNotMatch(l.back('ASK').send, /with lesson/); assert.equal(l.back('ASK'), null)
  assert.match(l.back('SHOW').send, /call lesson now/); l.took('lesson', { steps: [] }, { error: 'Not yet. This is a robot check.' }); for (let i = 0; i < 2; i++) { assert.ok(l.lessons()); l.took('lesson', { steps: [] }, { error: 'It could not be shown.' }) } assert.ok(!l.lessons()); l.begin('x'); assert.ok(l.lessons())
})
