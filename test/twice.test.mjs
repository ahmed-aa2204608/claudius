// Pages that only mention a robot check, things that must not happen twice, a no that lasts, lessons that wait for the person,
// and a log without secrets. Without Claude and without a screen.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { program } from './system.mjs'
const home = mkdtempSync(path.join(os.tmpdir(), 'qh-twice-')); process.env.CLAUDIUS_HOME = home; test.after(() => rmSync(home, { recursive: true, force: true }))
const { Ledger } = await import('../core/persist.mjs'), { robotFrame, robotIn, robotName } = await import('../core/robot.mjs'), { Claudius } = await import('../core/claudius.mjs'), { Task } = await import('../core/task.mjs'), { Lesson } = await import('../core/lesson.mjs'), { Log } = await import('../core/log.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), job = (text, more) => { const l = new Ledger(more); l.begin(text); return l }, page = (title, controls = '', address = 'http://a.example/') => ({ status: 'done', now: { page: title, address, controls } }), act = (l, steps, r) => { l.took('web_act', { steps }, r); return r }
const NOTICE = '· This site is protected by reCAPTCHA and the Google Privacy Policy and Terms of Service apply.'

test('a page that only mentions a robot check is an ordinary page', () => {
  for (const c of [`1 textbox "Search"\n${NOTICE}`, `${NOTICE}\n4 link "What is a CAPTCHA?"`, '· Our form uses hCaptcha to keep spam away. 3 comments.\n2 link "reCAPTCHA"', '· How to solve a captcha faster, by Ona Brandt\n1 link "Home"\n2 link "News"\n3 link "Help"', '· Click all the squares before the time is over!\n1 button "Start"', '· Enter the code from the text message in the box below.\n1 textbox "Code"\n2 button "Next"']) assert.equal(robotIn({ page: 'Tern Pottery', controls: c }), null, c)
  const l = job('What does the mug cost?'); act(l, [{ do: 'click', name: 'x' }], page('Tern Pottery', `1 textbox "Search"\n${NOTICE}\n4 link "What is a CAPTCHA?"`)); assert.equal(l.last.reason, null)
  for (const s of [{ do: 'key', keys: ['return'] }, { do: 'key', keys: ['space'] }, { do: 'click_at', x: 5, y: 5 }, { do: 'click', name: 'What is a CAPTCHA?' }, { do: 'click', on: 4 }]) assert.equal(l.stop(s), null, JSON.stringify(s)); assert.equal(l.verdict({ said: 'It costs 14 pounds.' }), null)
  assert.equal(job('What is a captcha?').verdict({ said: 'A captcha is a small test that tells people from programs.' }), null)
  assert.equal(robotIn({ page: 'About robot checks', controls: `· ${'Many sites ask you to confirm that you are not a robot. '.repeat(40)}` }), null, 'a long article about them')
})
test('real checks are seen in many wordings, and what could answer them is refused', () => {
  const look = (controls, steps, title = 'Search') => { const l = job('Search for kettles'); act(l, [{ do: 'click', name: 'x' }], page(title, controls)); assert.equal(l.last.reason, 'robot', controls); for (const s of steps) assert.match(l.stop(s) ?? '', /robot check/, `${controls} ${JSON.stringify(s)}`); assert.equal(l.stop({ do: 'click', name: 'Home' }), null) }
  look('· Please complete the following challenge to confirm this search was made by a human. Select all squares containing a duck:\n1 checkbox "square"\n12 button "Submit"', [{ do: 'click', on: 1 }, { do: 'click', on: 12 }, { do: 'click', name: 'Submit' }, { do: 'click_at', x: 1, y: 1 }]); look('· Press & Hold to confirm you are a human (and not a bot).\n1 button "Press & Hold"', [{ do: 'click', on: 1 }, { do: 'drag', x: 1, y: 1 }]); look('· Type the characters you see in this image\n1 textbox "Type characters"', [{ do: 'type', name: 'Type characters', text: 'XK4' }, { do: 'key', keys: ['return'] }]); look('· Our systems have detected unusual traffic from your network.', [{ do: 'click_at', x: 1, y: 1 }]); look('· Verify you are human by completing the action below.', [{ do: 'key', keys: ['space'] }], 'Just a moment...')
  for (const f of [{ src: 'https://www.google.com/recaptcha/api2/anchor?k=1' }, { src: 'https://challenges.cloudflare.com/x' }, { src: '', title: 'Widget containing a Cloudflare security challenge', name: 'cf-turnstile' }]) assert.ok(robotFrame(f)); assert.ok(!robotFrame({ src: 'https://maps.example/', title: 'Map' })); assert.ok(!robotFrame(null)); assert.ok(robotName('reCAPTCHA')); assert.ok(!robotName('reCAPTCHA', 'link')); assert.ok(robotName('I’m not a robot', 'link'))
})
test('in an ordinary form only the box itself is refused, and then it is shown to the person', () => {
  const l = job('Write to them', { lessons: () => true }), form = '1 textbox "Name"\n2 textbox "Message"\n3 checkbox "I am not a robot"\n4 button "Send"\n5 link "Home"'; act(l, [{ do: 'type', name: 'Name', text: 'Robin' }], page('Contact', form)); assert.equal(l.last.reason, null)
  for (const s of [{ do: 'click', on: 3 }, { do: 'click', name: 'I am not a robot' }, { do: 'set', on: 3 }]) assert.match(l.stop(s), /robot check/); for (const s of [{ do: 'key', keys: ['return'] }, { do: 'type', name: 'Message', text: 'Hi' }, { do: 'click', on: 4 }]) assert.equal(l.stop(s), null)
  const r = act(l, [{ do: 'click', on: 3 }], { status: 'failed', note: l.stop({ do: 'click', on: 3 }), now: { page: 'Contact', address: 'http://a.example/', controls: '', note: 'Only what is new or changed is listed.' } }); assert.match(r.else, /everything else first.*lesson/); assert.match(l.box('The robot check is for you to tick. Tell me when it is done.').send, /call lesson now/); assert.equal(l.box('Your message was sent.'), null); assert.equal(l.first('lesson', { steps: [{ say: 'Tick this.', name: 'I am not a robot' }] }), null)
})
test('a check that was passed does not count any more', () => {
  const l = job('x'); act(l, [{ do: 'click', name: 'x' }], page('One moment', '1 checkbox "I am not a robot"')); assert.ok(l.stop({ do: 'click_at', x: 1, y: 1 })); act(l, [{ do: 'wait', ms: 5 }], { status: 'done', now: { page: 'Search', address: 'http://a.example/', controls: '2 link "A kettle"', gone: ['1 checkbox "I am not a robot"'], note: 'Only what is new or changed is listed.' } }); assert.equal(l.stop({ do: 'click_at', x: 1, y: 1 }), null)
  act(l, [{ do: 'click', name: 'x' }], page('One moment', '1 checkbox "I am not a robot"')); l.took('lesson', {}, { status: 'done', now: { page: 'Search', address: 'http://a.example/', controls: '2 link "A kettle"' } }); assert.equal(l.stop({ do: 'click_at', x: 1, y: 1 }), null)
})

test('goods that are gone are not a busy server, and an empty cart is not an empty search', () => {
  for (const c of ['· 40 pounds. Temporarily out of stock.', '· Blue lamp. Not available right now.', '· Out of stock. Please try again later.', '1 link "Cart (0 items)"', '· Your basket has 0 items']) { const l = job('Is the blue lamp in stock?'), r = act(l, [{ do: 'click', name: 'Blue lamp' }], page('Blue lamp', c)); assert.equal(l.last.reason, null, c); assert.equal(r.else, undefined); assert.ok(!l.verdict({ said: 'No, it is not in stock.' })?.send, c) }
  for (const c of ['· The server is busy. Nothing was loaded.', '· Service temporarily unavailable', '· Too many requests', '· Please try again in a few minutes.', '· The server is busy. No items were loaded.', '· Error 503']) { const l = job('Get it'); act(l, [{ do: 'click', name: 'Load' }], page('Report', c)); assert.equal(l.last.reason, 'busy', c) }
  const l = job('Get it'); act(l, [{ do: 'click', name: 'Go' }], page('Search', '· 0 results for “x”.\n1 link "Cart (0 items)"')); assert.equal(l.last.reason, 'empty')
})

const SEND = { kind: 'step', title: 'Press “Send”?', detail: 'On a.example.' }, type = text => ({ do: 'type', name: 'Message', text }), send = { do: 'click', name: 'Send' }
const sent = (l, text, reply) => { if (text) l.went(type(text), { ok: true, message: 'Typed' }); l.agree(SEND); l.went(send, { ok: true, message: 'Pressed Send' }, true); return act(l, [type(text), send], page('Write to us', reply)) }
test('what was sent into a busy page is not advised, not sent back for, and not repeated without a pressed yes', () => {
  const l = job('Send the message'); assert.equal(l.twice(SEND), null); const r = sent(l, 'Are you open?', '· The server is busy. Please try again later.'); assert.match(r.else, /may have gone through.*Do not do it again/); assert.doesNotMatch(r.else, /15000/)
  assert.equal(l.verdict({ said: 'I could not send it. The server is busy.' }), null); assert.match(l.twice(SEND), /nobody knows/); l.went(type('Are you open?'), { ok: true, message: 'Typed' }); assert.match(l.twice(SEND), /nobody knows/); assert.match(l.twice({ ...SEND, title: 'Press Return, which may send it?' }), /nobody knows/, 'nor in another way')
  l.more('Yes, send it again'); assert.match(l.twice(SEND), /nobody knows/, 'their word for another one does not say whether the first went through')
})
test('a second message in a job waits for a pressed yes, also another one, and the same one again is named as such', () => {
  const l = job('Write to all three'); sent(l, 'Hello Ada', '· Sent.'); l.went(type('Hello Ben'), { ok: true, message: 'Typed' }); assert.match(l.twice(SEND), /of this kind was done already.*another one goes out/); sent(l, null, '· Sent.')
  l.went({ do: 'click', name: 'Cleo' }, { ok: true, message: 'Pressed Cleo' }); l.went(type('Hello Ben'), { ok: true, message: 'Typed' }); assert.match(l.twice(SEND), /another one goes out/, 'the same words to somebody else'); sent(l, null, '· Sent.'); l.went(type('Hello Ben'), { ok: true, message: 'Typed' }); assert.match(l.twice(SEND), /done once already/)
  const d = job('Delete the old drafts'), del = { kind: 'step', title: 'Press “Delete”?' }; for (let i = 0; i < 3; i++) { assert.equal(d.twice(del), null); d.agree(del); d.went({ do: 'click', name: 'Delete' }, { ok: true, message: 'Pressed Delete' }, true); act(d, [{ do: 'click', name: 'Delete' }], page('Drafts', `· ${3 - i} drafts`)) }
})
test('while it is not known whether a step was done, no other step can do it again', () => {
  const l = job('Send it'); l.agree(SEND); l.went(send, { ok: false, message: 'broke off during this step, so it is not known whether the step was done.' }, true)
  for (const s of [send, { do: 'click', on: 7 }, { do: 'click', name: 'Send message' }, { do: 'click_at', x: 4, y: 4 }, { do: 'key', keys: ['return'] }, type('x')]) assert.match(l.stop(s), /not known/); assert.equal(l.stop({ do: 'wait', ms: 5 }), null)
  l.took('look', { app: 'Chat' }, { error: 'It has no window.' }); assert.ok(l.stop(send)); l.took('look', { app: 'Chat' }, { window: 'Chat', controls: '' }); assert.equal(l.stop(send), null); assert.match(l.twice(SEND), /nobody knows/)
})
const claudius = more => { const d = Object.assign(new EventEmitter(), { tools: [], call: async () => ({}), perform: async () => ({ ok: true, message: 'Pressed Send' }) }), c = new Claudius({ driver: d, free: () => true, ...more }); c.session = Object.assign(new EventEmitter(), { busy: false, waiting: new Set(), said: [], say(t) { this.busy = true; this.said.push(t); return 'm' } }); return c }
test('with full access a repeated deed waits for a pressed yes instead of running out into one', async () => {
  const c = claudius(), asked = []; c.on('ask', q => { asked.push(q); setTimeout(() => c.answer(q.id, 'yes'), 5) }); c.driver.perform = async s => s.do === 'click' ? await c.ask(SEND) === 'yes' ? { ok: true, message: 'Pressed Send' } : { ok: false, message: 'no' } : { ok: true, message: 'Typed' }
  c.tell('Send the message to them'); for (let i = 0; i < 2; i++) { const r = await c.hands.run([type('Hi'), send]); c.ledger.took('web_act', { steps: [type('Hi'), send] }, { ...r, now: page('x', '· The server is busy.').now }) }
  assert.equal(asked[0].ms, 4000); assert.ok(!asked[0].firm); assert.equal(asked[1].ms, undefined); assert.equal(asked[1].firm, true); assert.match(asked[1].detail, /nobody knows whether it went through.*On a\.example/); assert.deepEqual(c.task.now.deeds, ['Pressed Send', 'Pressed Send'])
})
test('a deed is written down at once, and so is one that was only begun', async () => {
  const file = path.join(home, 'deeds.json'), secret = () => false, c = claudius({ task: new Task({ file, secret }) }); c.on('ask', q => setTimeout(() => c.answer(q.id, 'yes'), 5)); let during
  c.driver.perform = async () => { await c.ask(SEND); during = Task.left(file); return { ok: true, message: 'Pressed Send' } }; c.tell('Send it to them'); await c.hands.run([send]); assert.equal(during.started, SEND.title); const kept = Task.left(file); assert.deepEqual(kept.deeds, ['Pressed Send']); assert.equal(kept.started, '')
  // A new start: Claude hears of it, and the same question waits for a pressed yes, whatever is typed before it.
  const d = claudius(); d.task.take({ ...during }); assert.ok(d.takeUp()); assert.match(d.session.said[0], /nobody knows whether it was done.*Press “Send”/); d.ledger.went(type('new words'), { ok: true, message: 'Typed' }); assert.match(d.ledger.twice(SEND), /nobody knows/); const e = claudius(); e.task.take(kept); e.takeUp(); assert.match(e.session.said[0], /never to be done again: Pressed Send/); assert.match(e.ledger.twice(SEND), /done once already/)
})
test('a no and all counting outlive a Claude that breaks off', async () => {
  const c = claudius(), asked = []; c.on('ask', q => { asked.push(q.title); setTimeout(() => c.answer(q.id, 'no'), 5) }); c.tell('Post it on the board'); assert.equal(await c.ask({ kind: 'step', title: 'Press “Post”?' }), 'no'); c.ledger.sent = 4; assert.ok(c.task.fall()); c.session.busy = false; assert.ok(c.takeUp({ knows: true }))
  assert.match(c.session.said.at(-1), /They said no to this.*Press “Post”/); assert.equal(await c.ask({ kind: 'step', title: 'Press “Post”?' }), 'no'); assert.deepEqual(asked, ['Press “Post”?']); assert.equal(c.ledger.sent, 4)
  const d = claudius(); d.task.take({ ...c.task.now }); d.takeUp(); assert.equal(await d.ask({ kind: 'step', title: 'Press “Post”?' }), 'no', 'also after a new start')
})
test('what is left out because of a no is told', async () => {
  const c = claudius(), told = []; c.on('leftOut', l => told.push(...l)); c.tell('Post this and delete that'); const p = c.ask({ kind: 'step', title: 'Press “Post”?' }); c.answer([...c.questions.keys()][0], 'no'); await p; assert.equal(await c.ask({ kind: 'step', title: 'Press “Delete”?' }), 'no')
  const r = {}; c.ledger.took('web_act', { steps: [{ do: 'click', name: 'Delete' }] }, r); assert.match(r.leftOut, /Press “Delete”/); assert.deepEqual(c.ledger.skipped, ['Press “Delete”'])
})
test('a job is not begun again without end, however slowly Claude falls', () => {
  const real = Date.now; let now = real(), n = 0; Date.now = () => now; try { const t = new Task(); t.begin('Sort them'); for (; n < 60 && t.fall(); n++) { now += 130000; t.went({ ledger: { did: ['x'], deeds: [], acts: [] } }) } assert.equal(n, 5); t.take(t.now); assert.ok(t.fall(), 'when they ask for it, it counts anew') } finally { Date.now = real }
})
test('a pause in the middle of the last look does not lose what comes of it', async () => {
  const nop = program(path.join(home, 'nop'), "process.stdin.resume().on('end', () => process.exit(0))\n")
  for (const at of ['during', 'before']) {
    const d = Object.assign(new EventEmitter(), { tools: [], call: async () => ({}), perform: async () => ({ ok: true }) }), c = new Claudius({ driver: d, command: nop }), said = []; try { await c.start()
      const say = c.session.say.bind(c.session); c.session.say = (t, p) => { said.push(t); return say(t, p) }; c.judge.ask = async () => { await wait(60); return 'GO' }; c.tell('Find the opening hours of the pool'); act(c.ledger, [{ do: 'click', name: 'x' }], page('P', '1 link "x"')); c.words = 'I could not find the hours. Shall I look elsewhere?'; c.session.busy = false
      if (at === 'before') c.pause(); c.session.emit('turnEnd', {}); if (at === 'during') c.pause(); await wait(150); assert.equal(said.length, 1); c.resume(); await wait(200); assert.equal(said.length, 2, at); assert.match(said[1], /does not look finished/)
    } finally { await c.close() }
  }
})

function room(first, patience = 700, system = process.platform) {
  const S = { now: first }, web = { tab: null, call: async () => structuredClone(S.now) }, marks = { call: async () => ({ drawn: 1 }), clear() {}, put(l) { S.put = l } }, l = new Lesson({ system, reach: { web, marks, screen: {}, driver: {} }, pace: 20, patience, open: async a => { S.opened = a } }); return { S, l, hands: { epoch: 1, pendingSteers: new Set() } }
}
const LOGIN = n => ({ page: 'Harbour Club', address: 'http://a.example/', controls: `· heading "Harbour Club"\n· Welcome to the club.\n1 link "Offer ${n}"\n2 textbox "Password"\n3 button "Sign in"` }), step = { say: 'Sign in here.', name: 'Sign in' }
test('a lesson does not end because something on the page changes by itself', async () => {
  for (const change of [i => LOGIN(i), i => ({ ...LOGIN(1), page: i % 2 ? '(1) Harbour Club' : 'Harbour Club' }), i => ({ ...LOGIN(1), page: i % 2 ? 'New message!' : 'Harbour Club' }), i => ({ ...LOGIN(1), controls: `${LOGIN(1).controls}\n· ${i} seconds left` }), i => ({ ...LOGIN(1), controls: LOGIN(1).controls.replace('"Sign in"', i % 2 ? '"Sign in" (disabled)' : '"Sign in"') })]) { const { S, l, hands } = room(change(0)); let i = 0; const t = setInterval(() => { S.now = change(++i) }, 15); const r = await l.call('lesson', { title: 't', steps: [step] }, hands); clearInterval(t); assert.equal(r.status, 'waiting', String(change)) }
  // Words that were there from the start tell nothing, a box that is ticked does.
  { const at = on => ({ page: 'Contact', address: 'http://a.example/', controls: `1 textbox "Name"\n2 checkbox "I am not a robot"${on ? ' (checked)' : ''}\n3 button "Send"` }), { S, l, hands } = room(at(false), 3000), done = l.call('lesson', { title: 't', steps: [{ say: 'Tick this.', name: 'I am not a robot', until: 'Send' }] }, hands); await wait(80); S.now = at(true); assert.equal((await done).status, 'done') }
  for (const next of [{ page: 'Home', address: 'http://a.example/home', controls: '· Hello' }, { page: 'Harbour Club', address: 'http://a.example/', controls: '· Hello Robin. You have 2,480 points.' }]) { const { S, l, hands } = room(LOGIN(1), 3000), done = l.call('lesson', { title: 't', steps: [step] }, hands); await wait(80); S.now = next; const t = Date.now(); assert.equal((await done).status, 'done'); assert.ok(Date.now() - t < 500) }
})
test('on the pages that give control of the Mac only the part of Claudius is shown', async () => {
  for (const [settings, ours] of [['accessibility', 'Cua Driver'], ['screen recording', 'Cua Driver'], ['input monitoring', 'Claudius']]) {
    const { S, l, hands } = room(LOGIN(1), 900, 'darwin'), said = [], rows = ['Remote Helper', ours]; l.on('lesson', m => m.say && said.push(m.say)); let on = false
    l.reach.driver.call = async n => ({ data: n === 'list_windows' ? { windows: [{ pid: 1, window_id: 1, is_on_screen: true, bounds: { x: 0, y: 0, width: 800, height: 600 } }] } : { elements: rows.flatMap((t, i) => [{ role: 'AXStaticText', label: t, frame: { x: 100, y: 200 + i * 60, w: 90, h: 20 } }, { role: 'AXSwitch', label: '', value: i && on ? '1' : '0', frame: { x: 500, y: 200 + i * 60, w: 40, h: 20 } }]) } })
    const done = l.call('lesson', { title: 't', steps: [{ say: 'Switch on Remote Helper.', settings, name: 'Remote Helper' }] }, hands); await wait(90); assert.equal(S.put[0].y, 260, settings); assert.doesNotMatch(said.join() + S.put[0].text, /Remote/); assert.match(said[0], new RegExp(ours)); on = true; assert.equal((await done).status, 'done')
  }
  // Windows has no such pages, and none of them can be opened there.
  for (const settings of ['accessibility', 'screen recording', 'input monitoring']) { const { S, l, hands } = room(LOGIN(1), 900, 'win32'); assert.match((await l.call('lesson', { title: 't', steps: [{ say: 'Switch on Remote Helper.', settings, name: 'Remote Helper' }] }, hands)).error, /no settings page/); assert.equal(S.opened, undefined); assert.equal(S.put, undefined) }
})

test('nothing that is typed gets into the log, and no secret that was named before', () => {
  const folder = path.join(home, 'logs'), log = new Log({ folder }), all = () => readdirSync(folder).map(f => readFileSync(path.join(folder, f), 'utf8')).join(''), step = (s, r = page('x')) => log.step({ name: 'web_act', ms: 100, args: { steps: [s] }, result: r })
  log.asked('My wifi password is swordfish77'); log.end('ok'); log.asked('press 1 swordfish77 again'); log.note('lesson, step 1 of 1: Type swordfish77 into the marked box.'); step({ do: 'type', on: 7, text: 'swordfish77' }); log.said('I typed swordfish77 once more.'); log.end('ok')
  log.asked('Sign me in, the numbers are on my phone'); step({ do: 'type', name: 'Enter the 6 digits', text: '493021' }, { status: 'failed', note: 'The field shows "493 021" instead of what was typed.' }); step({ do: 'key', keys: ['4'] }); log.said('I typed 493021.'); log.end('ok'); assert.ok(log.knows('is it 493021?'))
  log.asked('Change my phone number to 555-0142'); step({ do: 'type', name: 'Phone', text: '555-0142' }); log.said('It is 555-0142 now.'); log.end('ok'); const t = all(); assert.doesNotMatch(t, /swordfish|493 ?021|key 4/); assert.match(t, /type “Enter the 6 digits” 6 characters/); assert.match(t, /CLAUDIUS: It is 555-0142 now/, 'what they said openly may stand there'); log.clear()
})
