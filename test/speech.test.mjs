// The word list, the field with the cursor, and what happens to spoken words. Nothing here listens, types or asks Claude.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Field } from '../core/field.mjs'
import { Mender } from '../core/mend.mjs'
import { Names, corrected, namesIn, retyped } from '../core/names.mjs'
import { Speech } from '../core/speech.mjs'
import { fits, isNo, isStop, isYes } from '../panel/talk.js'
import './system.mjs'        // no real Windows helper

const wait = ms => new Promise(r => setTimeout(r, ms)), said = (t, sure = 0.95, from = 0) => t.split(' ').map((w, i) => [w, from + i * 0.3, from + i * 0.3 + 0.28, sure]), fresh = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-names-')), 'names.json')

test('names in titles and messages, without files, dates and ordinary words', () => {
  assert.deepEqual(namesIn('Letter to Zainab.docx'), ['Zainab']); assert.deepEqual(namesIn('New Tab'), []); assert.deepEqual(namesIn('Grafana – Boards | Annika Lund').includes('Annika Lund'), true)
  assert.deepEqual(namesIn('Send this to Zainab on Slack. Then open Figma.', { alone: false }), ['Zainab', 'Slack', 'Figma'])
})
test('learns from what the person corrects, and only then', () => {
  assert.deepEqual(corrected('No, I said Inkscape.', 'Open Incscope and draw'), { word: 'Inkscape', heard: 'Incscope' }); assert.deepEqual(corrected('It is spelled K R I T A', 'Open critter'), { word: 'Krita', heard: 'critter' })
  for (const [t, b] of [['No, I mean the other window', 'Open the first window'], ['No, I meant Tuesday', 'Call me on Monday'], ['I said Berlin', 'Find a flight to Madrid'], ['No', 'Open Krita']]) assert.equal(corrected(t, b), null, t)
  assert.deepEqual(retyped('Open Inkscape and draw a house', 'Open Incscope and draw a house'), [{ heard: 'Incscope', word: 'Inkscape' }]); assert.deepEqual(retyped('Open the red file now', 'Open the blue file now'), []); assert.deepEqual(retyped('What is the weather in Oslo', 'Open Incscope and draw a house'), [])
})
test('the word list stays, without passwords, and brings up what was misheard before', () => {
  const file = fresh(), n = new Names({ file }); assert.equal(n.add('Inkscape', 'Incscope'), null); assert.match(n.add('password is hunter2'), /don’t keep/); assert.match(n.add('4111 1111 1111 1111'), /don’t keep|few words/); assert.ok(!/hunter|4111/.test(readFileSync(file, 'utf8')))
  const again = new Names({ file }); assert.deepEqual(again.known('Open incscope, please'), [{ heard: 'Incscope', name: 'Inkscape' }]); assert.equal(again.drop('inkscape'), true); assert.deepEqual(new Names({ file }).own, [])
})
test('names of open windows, but not of private ones, password apps or banks', async () => {
  const w = (pid, app_name, title, z) => ({ pid, app_name, title, layer: 0, z_index: z, bounds: { height: 500 } }), driver = { call: async n => ({ data: n === 'list_apps' ? { apps: [{ pid: 1, bundle_id: 'a.b', name: 'Notion' }, { pid: 2, bundle_id: 'com.1password.x', name: '1Password' }, { pid: 3, bundle_id: 'com.google.Chrome', name: 'Google Chrome' }] } : { windows: [w(1, 'Notion', 'Trip to Ljubljana', 5), w(2, '1Password', 'Vault Quentin', 4), w(3, 'Google Chrome', 'Balance Hartwell - MyBank', 3), w(3, 'Google Chrome', 'Gift for Oskar (Incognito)', 2)] } }) }
  const l = await new Names({ file: fresh(), driver }).likely(['Write to Siobhan about it']); assert.deepEqual(l.said_before, ['Siobhan']); assert.ok(l.open_windows.includes('Ljubljana')); assert.ok(!/Quentin|Hartwell|Oskar|1Password/.test(JSON.stringify(l)), JSON.stringify(l))
})

// A Mac with one window. focus: which field has the cursor. Its rules are tried on every system; on Windows itself nothing is written yet.
const mac = (o = {}) => { const m = { app: { pid: 7, active: true, name: 'Notion', bundle_id: 'notion.id' }, title: 'Trip', elements: [{ role: 'AXTextArea', label: 'Body', focused: true, value: '', frame: { x: 1, w: 9 } }], secure: false, typed: [], ...o }; m.driver = { permissions: async () => ({ typingSecret: m.secure }), secretBy: async () => null, call: async (n, a) => { if (n === 'type_text') m.typed.push(a); return { ok: true, text: '', data: n === 'list_apps' ? { apps: [m.app] } : n === 'list_windows' ? { windows: [{ window_id: 1, layer: 0, z_index: 1, title: m.title, bounds: { height: 500 } }] } : a.since ? { since_status: 'no_change', snapshot_id: 's2', diff_counts: { added: 0 }, elements: [], focused_element: m.elements.some(e => e.focused) ? `[${m.elements.findIndex(e => e.focused)}] AXAny` : undefined } : { snapshot_id: 's1', elements: m.elements.map(({ focused, ...e }, i) => ({ ...e, element_index: i })) } } } }; return m }
test('writes where the cursor is, without a line break, a new key or the clipboard', async () => {
  const m = mac(), f = new Field({ driver: m.driver, system: 'darwin' }), at = await f.find(); const r = await f.write(at, 'Dear Nadia,\nthank you for the photos.\r\n'); assert.equal(r.ok, true); assert.equal(m.typed.length, 1); assert.deepEqual(m.typed[0], { pid: 7, window_id: 1, text: 'Dear Nadia, thank you for the photos.', literal: true })
  m.elements[0].value = m.typed[0].text; await f.write(at, 'See you soon on Friday.'); assert.equal(m.typed[1].text, ' See you soon on Friday.')
  m.elements[0].value = `Hi. ${m.typed[0].text}${m.typed[1].text} Bye.`; await f.write(at, 'One more thing to say.'); assert.equal(m.typed[2].text, ' One more thing to say.', 'words of somebody else before it: the cursor is taken to stand after them'); m.elements[0].value = `${m.elements[0].value.replace(' Bye.', '')} One more thing to say. Bye.`; await f.write(at, 'And that is all of it.'); assert.equal(m.typed[3].text, ' And that is all of it.', 'also in the middle of a text')
})
test('on Windows nothing is written into other programs, and that is said', async () => {
  const m = mac(), f = new Field({ driver: m.driver, system: 'win32' }), at = await f.find(); assert.equal(at.no, 'unable'); const r = await f.write(at, 'hello there'); assert.equal(r.ok, false); assert.match(r.why, /other programs on Windows/); assert.equal(m.typed.length, 0)
})
test('dictated words fit between those that are there', async () => {
  for (const [before, text, after, want] of [['Write to Anna that', 'The table is booked.', '', ' the table is booked.'], ['Dear all,', 'The photos are here.', ' thanks.', ' the photos are here'], ['before', 'Yesterday evening', ' after', ' yesterday evening'], ['I think', 'Anna is here.', '', ' Anna is here.'], ['Hello. ', 'The boat is red.', '', 'The boat is red.'], ['Hello.', 'The boat is red.', '', ' The boat is red.'], ['Write to Ben:', 'The boat is red.', '', ' The boat is red.'], ['and', 'I am here.', '', ' I am here.'], ['(', 'Hello', '', 'Hello'], ['One\n', 'Then go.', '', 'Then go.'], ['', 'The boat', '', 'The boat'], ['the', 'IT is slow', '', ' IT is slow'], ['Is it', ', well, good?', '', ', well, good?'], ['The best is', 'May I come?', '', ' May I come?'], ['اكتب', 'مرحبا', 'هنا', ' مرحبا '], ['Then', 'A', 'little', ' a '], ['今日は', '晴れです', '', '晴れです']]) assert.equal(fits(text, before, after), want, `${before}|${after}`)
  const m = mac(), f = new Field({ driver: m.driver, system: 'darwin' }); Object.assign(m.elements[0], { value: 'Type a message', placeholder: 'Type a message' }); await f.write(await f.find(), 'The boat is red now.'); assert.equal(m.typed[0].text, 'The boat is red now.', 'a hint in an empty field is no text')
  for (const [value, want] of [['Write to Anna that', ' the boat is red now.'], ['Dear Anna,', ' The boat is red now.']]) { const m = mac(), f = new Field({ driver: m.driver, system: 'darwin' }); m.elements[0].value = value; await f.write(await f.find(), 'The boat is red now.'); assert.equal(m.typed[0].text, want, 'after a greeting a new line may stand that nobody can see') }
})
test('never into a password, a password app, a bank, or a page that says neither', async () => {
  const no = async o => { const m = mac(o), f = new Field({ driver: m.driver, system: 'darwin' }), at = await f.find({ within: 100 }), r = await f.write(at, 'hello there'); assert.equal(m.typed.length, 0); assert.equal(r.ok, false); return at.no }
  const el = x => [{ role: 'AXTextField', label: 'x', focused: true, frame: { x: 1, w: 9 }, ...x }], chrome = { pid: 7, active: true, name: 'Google Chrome', bundle_id: 'com.google.Chrome' }, page = u => [{ role: 'AXWebArea', url: u }, ...el({ in_web_content: true })]
  assert.equal(await no({ elements: el({ subrole: 'AXSecureTextField' }) }), 'secret'); assert.equal(await no({ elements: el({ label: 'Password' }) }), 'secret'); assert.equal(await no({ secure: true }), 'secret'); assert.equal(await no({ app: { pid: 7, active: true, name: '1Password', bundle_id: 'com.1password.1password' } }), 'off')
  assert.equal(await no({ app: chrome, elements: page('https://www.paypal.com/send') }), 'off'); assert.equal(await no({ app: chrome, elements: page('') }), 'none'); assert.equal(await no({ app: chrome, title: 'MyBank – Sign in', elements: page('https://example.com') }), 'off'); assert.equal(await no({ elements: [{ role: 'AXButton', focused: true }] }), 'none'); assert.equal(await no({ app: chrome, elements: [{ role: 'AXWebArea', url: 'https://example.com' }, { role: 'AXGroup', in_web_content: true, focused: true }] }), 'none')
  const m = mac({ app: chrome, elements: page('https://example.com/a') }), f = new Field({ driver: m.driver, system: 'darwin' }); assert.equal((await f.write(await f.find(), 'hello there you two')).ok, true)
})
test('the cursor went somewhere else meanwhile: nothing is written', async () => {
  const m = mac(), f = new Field({ driver: m.driver, system: 'darwin' }), at = await f.find(); m.elements = [{ role: 'AXTextField', label: 'To', focused: true, frame: { x: 1, w: 9 } }]; const r = await f.write(at, 'hello there'); assert.equal(r.ok, false); assert.equal(m.typed.length, 0); m.elements = [{ role: 'AXTextField', subrole: 'AXSecureTextField', focused: true }]; assert.match((await f.write(at, 'hello')).why, /password/)
})
test('the same box for somebody else, or for another question, is another place', async () => {
  const chrome = { pid: 7, active: true, name: 'Google Chrome', bundle_id: 'com.google.Chrome' }, text = (s, y, role = 'AXStaticText') => ({ role, label: s, in_web_content: true, frame: { x: 30, y, w: 90, h: 20 } })
  const chat = (who, url, lines, y = 280, title = 'Chat') => ({ title, elements: [{ role: 'AXWebArea', url, in_web_content: true, frame: { x: 0, y: 0, w: 700, h: 400 } }, text(who, 160, 'AXHeading'), ...lines.map((l, i) => text(l, 200 + i * 25)), { role: 'AXTextArea', label: 'Type a message', focused: true, in_web_content: true, value: '', frame: { x: 30, y, w: 180, h: 38 } }] })
  const go = async (a, b) => { const m = mac({ app: chrome, ...a }), f = new Field({ driver: m.driver, system: 'darwin' }), at = await f.find(); assert.ok(!at.no); Object.assign(m, b); const r = await f.write(at, 'For Ben only'); return r.ok ? m.typed.length : r.why }
  const ben = chat('Ben', 'https://example.com/ben', ['See you soon', 'Yes please'])
  assert.equal(await go(ben, ben), 1); assert.match(String(await go(ben, chat('Ben', 'https://example.com/anna', ['See you soon', 'Yes please']))), /somewhere else/, 'another address')
  assert.match(String(await go(ben, chat('Anna', 'https://example.com/ben', ['Lunch today?', 'No idea']))), /somewhere else/, 'the same address, another person'); assert.match(String(await go(ben, chat('Anna', 'https://example.com/ben', ['See you soon', 'Yes please']))), /somewhere else/, 'only the name is different')
  assert.match(String(await go(ben, chat('Ben', 'https://example.com/ben', ['See you soon', 'Yes please'], 280, 'Anna'))), /somewhere else/, 'another title'); assert.match(String(await go(ben, chat('Ben', 'https://example.com/ben', ['See you soon', 'Yes please'], 340))), /somewhere else/, 'the next field with the same name')
  assert.equal(await go({ ...ben, title: 'Chat' }, chat('Ben', 'https://example.com/ben', ['See you soon', 'Yes please', 'Are you there?'], 280, '(2) Chat')), 1, 'a new message and a counter do not matter')
})
test('on a page a long text goes in parts, and stops when the cursor goes away', async () => {
  const text = 'A sentence about the lake and the boat. '.repeat(8).trim(), one = { role: 'AXTextArea', label: 'Body', focused: true, in_web_content: true, value: '', frame: { x: 1, w: 9 } }, m = mac({ elements: [one] }), f = new Field({ driver: m.driver, system: 'darwin' }), at = await f.find()
  assert.equal((await f.write(at, text)).ok, true); assert.ok(m.typed.length >= 3 && m.typed.every(t => t.delivery_mode === 'foreground')); assert.equal(m.typed.map(t => t.text).join(''), text)
  const n = m.typed.length, call = m.driver.call; m.driver.call = async (k, a) => { const r = await call(k, a); if (k === 'type_text') m.elements = [{ ...one, role: 'AXTextField', subrole: 'AXSecureTextField' }]; return r }; const r = await f.write(at, text); assert.equal(r.ok, false); assert.equal(m.typed.length, n + 1); assert.match(r.why, /middle/)
})

// A small model that answers with a given sentence after some time.
const model = (answer, ms = 5) => { const all = []; return { all, make: () => { const s = new EventEmitter(); Object.assign(s, { start() {}, close() {}, child: { exitCode: 0 }, say(q) { all.push(JSON.parse(q)); setTimeout(() => { s.emit('words', JSON.stringify({ text: answer(JSON.parse(q).heard) })); s.emit('turnEnd', {}) }, ms) } }); return s } } }
const names = { likely: async () => ({ apps: ['Grafana'] }), known: () => [] }
test('a request goes to Claude at once, with what is doubtful, and the line in the bar is put right afterwards', async () => {
  const m = model(t => t.replace('bored', 'board'), 30), told = [], s = new Speech({ names, mender: new Mender({ make: m.make }), tell: (k, x) => told.push([k, x]) }); await s.begin()
  const heard = { lang: 'en-GB', a: said('Um, open the Grifana bored'), b: said('open the Grafana board', 0.9, 0.3) }, t0 = Date.now(), r = s.request('Um, open the Grifana bored', heard); assert.ok(Date.now() - t0 < 25); assert.equal(r.text, 'Open the Grafana bored'); assert.match(r.also, /“bored” may be “board”/); assert.equal(told.length, 0)
  assert.equal(await s.polish(r, r.text), 'Open the Grafana board'); assert.deepEqual(told[0], ['mended', { was: 'Open the Grafana bored', text: 'Open the Grafana board' }]); s.close()
  const plain = new Speech({ names, mender: new Mender({ make: m.make }) }); await plain.begin(); const p = plain.request('Close the window', { a: said('Close the window'), b: said('Close the window') }), asked = m.all.length; assert.equal(p.also, ''); await plain.polish(p, p.text); assert.equal(m.all.length, asked, 'nothing doubtful: Claude is not asked'); plain.close()
  assert.deepEqual([s.request('Hello', undefined).text, s.request('Hello', { a: 'x', b: [null, 3] }).text], ['Hello', 'Hello'])
})
test('dictation is repaired sentence by sentence and typed once; too slow a repair is not waited for, nor typed later', async () => {
  const run = async (ms, limit) => { const typed = [], told = [], field = { find: async () => ({ key: 1 }), write: async (at, t) => { typed.push(t); return { ok: true, app: 'Notion' } } }, m = model(t => t.replace(/Tuesday, no, /, ''), ms), s = new Speech({ names, field, limit, mender: new Mender({ make: m.make }), tell: (k, x) => told.push(x) })
    await s.begin(); assert.deepEqual(await s.start(), {}); const one = 'We met on Tuesday, no, Monday at the lake. ', two = 'Then um, we went home together.', a = said((one + two).trim()); s.piece({ lang: 'en', a: a.slice(0, 13), b: [] }); await wait(ms < 50 ? 30 : 5); const early = m.all.length; const r = await s.finish((one + two).trim(), { lang: 'en', a, b: [] }); await wait(ms + 20); s.close(); return { typed, told, r, early } }
  const quick = await run(5, 500); assert.equal(quick.early, 1, 'the first sentence did not wait for the end'); assert.deepEqual(quick.typed, ['We met on Monday at the lake. Then we went home together.']); assert.equal(quick.told.at(-1).state, 'typed')
  // Where something was taken back, the words as heard are surely wrong, so it gets the time once more. Other sentences do not.
  const longer = await run(60, 40); assert.deepEqual(longer.typed, ['We met on Monday at the lake. Then we went home together.']); assert.equal(longer.told.at(-1).state, 'typed')
  const slow = await run(150, 40); assert.deepEqual(slow.typed, ['We met on Tuesday, no, Monday at the lake. Then we went home together.']); assert.ok(slow.r.waited < 120); assert.equal(slow.told.at(-1).state, 'better'); assert.match(slow.told.at(-1).text, /^We met on Monday/)
})
test('only surely wrong sentences are waited for longer, and what is dictated comes in order', async () => {
  const typed = [], wrote = [], slow = { find: async () => ({ key: 1 }), write: async (at, t) => { typed.push(t); return { ok: true, app: 'Notion' } } }, s = new Speech({ names, field: slow, limit: 40, wrote: (t, was) => wrote.push([t, was]), mender: new Mender({ make: model(t => t.replace('bored', 'board').replace('red, no, ', ''), 60).make }) }); await s.begin()
  s.start(); const one = s.finish('Take the red, no, blue boat.', { lang: 'en', a: said('Take the red, no, blue boat.'), b: [] }); await wait(2); s.start(); const two = s.finish('Then come home.', { lang: 'en', a: said('Then come home.'), b: said('Then come home') }); await Promise.all([one, two]); assert.deepEqual(typed, ['Take the blue boat.', 'Then come home.'], 'the quick one waits for the one before')
  s.start(); const t0 = Date.now(), r = await s.finish('Open the bored', { lang: 'en', a: said('Open the bored'), b: said('Open the board', 0.9, 0.3) }); assert.ok(Date.now() - t0 < 58 && r.text === 'Open the bored', `${Date.now() - t0} ${r.text}`); await wait(60); assert.deepEqual(wrote.slice(-2), [['Open the bored', undefined], ['Open the board', 'Open the bored']]); s.close()
})
test('yes, no and stop are the same words for the bar and the service, in both languages', () => {
  for (const t of ['Yes', 'yes, please.', 'OK', 'نعم', 'نعم.', 'أجل', 'حسنًا', 'موافق', 'نَعَم']) assert.ok(isYes(t) && !isNo(t), t); for (const t of ['No', 'don’t', 'No thanks.', 'لا', 'لا.', 'كلا', 'لا، شكرًا', 'لا تفعل']) assert.ok(isNo(t) && !isYes(t), t); for (const t of ['stop', 'Stop!', 'توقف', 'توقّف', 'أوقف', 'قف']) assert.ok(isStop(t), t)
  for (const t of ['yes but later', 'no milk', 'stop the music', 'نعم ولكن', 'لا تتوقف', 'لا بأس', 'لا مانع', 'Yesterday', '']) assert.ok(!isYes(t) && !isNo(t) && !isStop(t), t)
})
test('a look-up that takes longer than the speech: nothing goes to Claude or stays in the bar before it is known', async () => {
  const run = async (at, ms, where, details = true) => { const told = [], typed = [], m = model(t => t.replace('blue, no, I mean a ', '')), text = 'My secret is a blue, no, I mean a purple monkey.', s = new Speech({ names, field: { find: async () => { await wait(ms); if (at instanceof Error) throw at; return at }, write: async (a, t) => a.no ? { ok: false, why: a.why } : (typed.push(t), { ok: true, app: 'Notion' }) }, mender: new Mender({ make: m.make }), tell: (k, x) => told.push(x) }); if (where) s.where = where
    await s.begin(); s.start(); if (details) s.piece({ lang: 'en', a: said(`${text} And more of it here.`), b: [] }); await wait(20); assert.equal(m.all.length + told.length, 0); const r = await s.finish(text, details ? { lang: 'en', a: said(text), b: said(text) } : { lang: 'en' }); await wait(30); s.close(); return { told, typed, asked: m.all.length, r } }
  for (const no of ['secret', 'off']) for (const details of [true, false]) { const x = await run({ no, why: 'I don’t write in password fields.' }, 90, 0, details); assert.equal(x.asked, 0); assert.equal(x.r, null); assert.ok(!/monkey/.test(JSON.stringify(x.told))); assert.deepEqual(x.told.map(t => t.state).sort(), ['gone', 'no']) }
  const fine = await run({ key: 1 }, 90); assert.equal(fine.typed.length, 1); assert.ok(fine.asked >= 1)
  for (const [at, ms] of [[{ key: 1 }, 200], [Error('gone'), 60]]) { const late = await run(at, ms, 80); assert.equal(late.asked, 0); assert.equal(late.typed.length, 0); assert.equal(late.told.at(-1).state, 'kept') }
})
test('with the cursor in the bar itself no other app is looked at or typed into, and the bar gets the repaired words', async () => {
  const told = [], used = [], s = new Speech({ names, field: { find: async () => { used.push('find'); return { key: 1 } }, write: async () => { used.push('write'); return { ok: true, app: 'Notion' } } }, mender: new Mender({ make: model(t => t.replace('bored', 'board')).make }), tell: (k, x) => told.push(x) }); await s.begin()
  assert.equal((await s.start({ own: true })).stop, undefined); await s.finish('Open the bored', { a: said('Open the bored'), b: said('Open the board', 0.9, 0.3) }); s.close()
  assert.deepEqual(used, []); assert.equal(told.at(-1).state, 'yours'); assert.match(told.at(-1).text, /^Open the board/)
})
test('a hold that was dropped does not disturb the next one', async () => {
  const told = [], places = [{ no: 'secret', why: 'x' }, { key: 1 }], typed = [], s = new Speech({ names, field: { find: async () => { const p = places.shift(); await wait(p.no ? 60 : 5); return p }, write: async (a, t) => (typed.push(t), { ok: true, app: 'Notion' }) }, mender: new Mender({ make: model(t => t).make }), tell: (k, x) => told.push(x) })
  s.start(); s.drop(); s.start(); await wait(90); await s.finish('Hello Nadia', { a: said('Hello Nadia'), b: said('Hello Nadia') }); assert.deepEqual(typed, ['Hello Nadia']); assert.ok(!told.some(t => t.state === 'no' || t.state === 'gone')); s.close()
})
test('Claude hears first of what matters: “not”, numbers, and words that only one of them heard', async () => {
  const s = new Speech({ names, mender: new Mender({ make: model(t => t).make }) }); await s.begin(); const go = (a, b) => s.request(a, { lang: 'en', a: said(a), b: said(b) }).also
  assert.match(go('Please tell the men I can come at four', 'Please tell the man I can not come at five'), /recognition[^“]*“four” may be “five”|“not” may be missing/); assert.match(go('I can come', 'I can not come'), /“not” may be missing/); assert.match(go('I can not come', 'I can come'), /“not” was heard only once/); assert.match(go('He can come', 'He can’t come'), /“can” may be “can’t”/); assert.equal(go('Open the big window', 'Open big window'), ''); s.close()
})
test('nothing is listened to where a password goes, and words without a field stay to be copied', async () => {
  const told = [], make = at => new Speech({ names, field: { find: async () => at, write: async a => ({ ok: false, why: a.why }) }, mender: new Mender({ make: model(t => t).make }), tell: (k, x) => told.push(x) }), a = make({ no: 'secret', why: 'I don’t write in password fields.' })
  assert.equal((await a.start()).stop, true); assert.equal(await a.finish('sunshine', { a: said('sunshine') }), null); assert.ok(!JSON.stringify(told).includes('sunshine')); a.close()
  const b = make({ no: 'none', why: 'Click into a text field first.' }); assert.equal((await b.start()).stop, undefined); await b.finish('Hello Nadia', { a: said('Hello Nadia'), b: said('Hello Nadia') }); assert.deepEqual([told.at(-1).state, told.at(-1).text], ['kept', 'Hello Nadia']); b.close()
})
