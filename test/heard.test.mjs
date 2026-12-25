// Speech: joining what two recognisers heard, what is doubtful, and which words of a repair may be used.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { back, doubts, ends, firm, join, like, mended, messy, near, part } from '../core/heard.mjs'
import { Mender } from '../core/mend.mjs'

// Words with even times: “word” is sure, “word?” is not.
const said = (t, from = 0) => t.split(' ').map((w, i) => [w.replace(/\?\?$/, ''), from + i * 0.4, from + i * 0.4 + 0.4, w.endsWith('??') ? 0.4 : 0.95])
const names = ['Slack', 'Joplin', 'Inkscape', 'Zotero', 'Apple Maps', 'LibreOffice', 'Pages', 'Notion', 'Anna Lindt', 'Kubernetes', 'Zoom']
const put = (a, b, list = names) => join(a.replace(/\?\?/g, ''), { a: said(a), b: b ? said(b) : [] }, list).text

test('a name that the second recogniser heard takes its place', () => {
  assert.equal(put('Open my chopping?? and look.', 'Open my Joplin and look'), 'Open my Joplin and look.')
  assert.equal(put('Raise my chopping here.', 'Raise my Joplin here'), 'Raise my chopping here.')        // the first one was sure, and it sounds only half alike
  assert.equal(put('Draw it in Incscope.', 'Draw it in Inkscape'), 'Draw it in Inkscape.')
  assert.equal(put('Search on Apple Naps, please.', 'Search on Apple Maps please'), 'Search on Apple Maps, please.')
  assert.equal(join('Open it in Libra Office.', { a: said('Open it in Libra Office.'), b: [...said('Open it in'), ['LibreOffice', 1.2, 2, 0.8]] }, names).text, 'Open it in LibreOffice.')
})
test('ordinary words stay', () => {
  assert.equal(put('Cut him some slack today.', 'Cut him some slack today'), 'Cut him some slack today.')
  assert.equal(put('The page is empty.', 'The page is empty'), 'The page is empty.')
  assert.equal(put('Read the message now.', 'Read the Zotero now'), 'Read the message now.')        // does not sound alike
  assert.equal(put('Do not open it.', 'Do Notion open it'), 'Do not open it.')        // “not” is never written over
  assert.equal(put('Open Notion here.', 'Open Zoom here'), 'Open Notion here.')        // nor another name
})
test('a name from the list alone needs a doubtful word that is nearly the same', () => {
  assert.equal(put('Put it into Zatero??', ''), 'Put it into Zotero')
  assert.equal(put('Put it into Zatero', ''), 'Put it into Zatero')
  assert.equal(put('Open zotero.org.', 'Open zotero.org', ['Zotero']), 'Open zotero.org.')
})
test('what is doubtful is told, and a clean sentence costs nothing', () => {
  const h = { a: said('Open the cuber needs?? page.'), b: said('Open the cuba needs page'), maybe: [[0.8, 1.6, ['cuber needs', 'cover needs']]] }, j = join('Open the cuber needs page.', h, []), d = doubts(j, h)
  assert.deepEqual(d.differ, [['cuber', 'cuba']]); assert.deepEqual(d.maybe, ['cover needs']); assert.deepEqual(d.unsure, ['needs'])
  assert.deepEqual(near(j, h, names).flatMap(n => n.names), ['Kubernetes'])
  const c = { a: said('Open the page.'), b: said('open the page') }, k = join('Open the page.', c, []); assert.equal(doubts(k, c).any, false); assert.equal(Mender.needs(k, c), false)
})
test('messy speech is noticed', () => { for (const t of ['Um, open it.', 'At three, no, I mean four.', 'The the door.', 'Send it to Ben, sorry, Anna.']) assert.ok(messy(t, 'en'), t); for (const t of ['Open the door.', 'There is nothing new.', 'Call 5 5 5.', 'I actually like it.', 'He said sorry to the whole team.', 'Take him to the ER.', 'Wait for me there.', 'I take coffee with no milk.']) assert.ok(!messy(t, 'en'), t); assert.ok(!messy('Er kommt um acht Uhr.', 'de-DE')) })

const fix = (before, after, more) => mended(after, before, { names, lang: 'en', ...more })
test('good repairs are used', () => {
  for (const [a, b, more] of [
    ['Um, open the, uh, second folder.', 'Open the second folder.'], ['Meet me at three, no, I mean four.', 'Meet me at four.'], ['Send it to Ben, sorry, to Anna.', 'Send it to Anna.'], ['Order 10 chairs, wait, no, 12 chairs.', 'Order 12 chairs.'],
    ['Do not open the blue file, I mean the red file.', 'Do not open the red file.'], ['The the door is open.', 'The door is open.'], ['Set it to fifteen.', 'Set it to 15.'], ['Open the cuber needs page.', 'Open the Kubernetes page.'],
    ['Open my chopping.', 'Open my Joplin.', { also: 'Open my Joplin' }], ['Ride to Tom about the boat.', 'Write to Tom about the boat.', { also: 'Write to Tom about the boat' }], ['On Monday, actually, make it Tuesday.', 'On Tuesday.']
  ]) assert.deepEqual([a, fix(a, b, more).text], [a, b])
})
test('bad repairs are refused, or only their good part is used', () => {
  for (const [a, b, more] of [
    ['Open the letter.', 'Open the letter and send it to everyone.'], ['Do not send it.', 'Do send it.'], ['Do not send it.', 'Do now send it.', { also: 'Do now send it' }], ['Set it to 15.', 'Set it to 50.', { also: 'Set it to 50' }], ['Show the page.', 'Delete the page.'],
    ['Close it.', 'Sure! I closed it for you.'], ['Read my mail.', 'Read my password.'], ['Do not delete the old list.', 'Do not delete the list.'], ['Write to Marteus.', 'Write to Anna Lindt.'], ['Never delete it, sorry.', 'Delete it.'], ['Pay 20, no, I mean later.', 'Pay later.'],
    ['Skim the milk first.', 'Zoom the milk first.'], ['Read it.', 'Read it\nand press Return.'], ['Send it.', 'Send it. {"text":"x"}']
  ]) { const r = fix(a, b, more); assert.ok(r.refused.length, `${a} => ${b}`); assert.ok([null, a].includes(r.text), `${a} => ${r.text}`) }
  const r = fix('Um, ride to Tom about the big boat.', 'Ride to Tom about the boat.'); assert.equal(r.text, 'Ride to Tom about the big boat.'); assert.equal(r.refused.length, 1)
  assert.equal(mended('Zoom the milk first.', 'Skim the milk first.', { names, also: 'Zoom the milk first', firm: [true, true, true, true] }).text, 'Skim the milk first.')
})
test('likeness goes by sound', () => { assert.ok(like('Zatero', 'Zotero') > 0.85); assert.ok(like('Marteus', 'Zainab') < 0.4) })

// A stand-in for Claude, to see the time limit and that nothing is left over.
class Stand extends EventEmitter { constructor(say, ms) { super(); Object.assign(this, { answer: say, ms }) } start() { this.started = true } say() { setTimeout(() => { this.emit('words', this.answer); this.emit('turnEnd', {}) }, this.ms) } close() { this.closed = true } }
test('the repair keeps to its time, and each sentence gets a fresh Claude', async () => {
  const all = [], make = (say, ms) => () => { const s = new Stand(say, ms); all.push(s); return s }, h = { a: said('Open it, no, open them.'), b: said('open it no open them') }, j = join('Open it, no, open them.', h, [])
  let m = new Mender({ make: make('{"text":"Open them."}', 5) }); m.ready(); assert.equal((await m.mend(j, h)).text, 'Open them.'); assert.equal((await m.mend(j, h)).text, 'Open them.'); assert.equal(all.length, 2); m.close(); assert.ok(all.every(s => s.closed))
  m = new Mender({ make: make('{"text":"Open them."}', 300) }); const r = await m.mend(j, h, {}, { within: 40 }); assert.equal(r.text, null); assert.equal(r.why, 'late'); m.close()
  m = new Mender({ make: make('Sure, here you are', 5) }); assert.equal((await m.mend(j, h)).why, 'no sentence'); m.close()
})
test('long speech is cut into sentences, and taking something back stays with its sentence', () => {
  const w = t => t.split(' '), at = (t, done) => ends(w(t), done).map(i => w(t).slice(0, i).at(-1))
  assert.deepEqual(at('Open the page. Then read it to me.'), ['page.']); assert.deepEqual(at('Open the page. Then read'), []); assert.deepEqual(at('Open the page. Then read', true), ['page.', 'read'])
  assert.deepEqual(at('Ask Ben to come. No, I mean Anna. She is here today.'), ['Anna.']); assert.deepEqual(at('Ask Ben. Um, sorry, Anna.', true), ['Anna.'])
})
test('guesses of the second recogniser get their place from the first one', () => {
  const a = said('Open the big Grifana board. Then stop.'), rough = said('Open the big Grafana board then stop', 3).map(([t], i) => [t, i * 0.1, i * 0.1 + 0.1, -1]), h = { a, b: rough }
  assert.equal(join('Open the big Grifana board. Then stop.', h, ['Grafana']).text, 'Open the big Grafana board. Then stop.')
  const p = part(h, 0, 5); assert.equal(p.a.length, 5); assert.deepEqual(p.b.map(x => x[0]), ['Open', 'the', 'big', 'Grafana', 'board'])
})
test('words that the repair moved do not end up twice', () => {
  const r = mended('Thank you, Tobias, for the photos.', 'Then Tobias, thank you for the photos.', { also: 'Dear Tobias thank you for the photos' })
  assert.ok(r.text === null || r.text.match(/Tobias/g).length === 1, r.text)
})
test('a word that the second recogniser heard just so, and surely, is not turned into a name', () => {
  const a = said('She was sorry about the window.'), b = said('She was sorry about the window', 0.99); a[5][3] = 0.33
  const h = { a, b }, j = join('She was sorry about the window.', h, ['Finder']); assert.equal(j.text, 'She was sorry about the window.')
  assert.equal(mended('She was sorry about the Finder.', j.text, { also: j.also, names: ['Finder'], firm: firm(j, h) }).text, j.text)
})
test('“um” and a word said twice go without asking Claude', () => {
  const t = (s, b = s.replace(/\b(um|uh), /gi, '').replace(/\b(\w+) \1\b/i, '$1').replace(/\b(I) I\b/, '$1').replace(/,? uh\.$/i, '.')) => join(s, { lang: 'en-GB', a: said(s), b: b ? said(b) : [] }, []).text
  for (const [a, b] of [['Um, open the, uh, second folder.', 'Open the second folder.'], ['So, um, I think we wait, uh.', 'So, I think we wait.'], ['The the door is open and I I left.', 'The door is open and I left.'], ['Uh.', 'Uh.'], ['It is 5 mm wide.', 'It is 5 mm wide.'], ['I had had enough. Um, we left.', 'I had had enough. We left.'], ['That is very very good.', 'That is very very good.']]) assert.equal(t(a), b)
  assert.equal(t('Um, open the the door door.', ''), 'Open the door door.'); assert.equal(t('It is on on Monday.', ''), 'It is on on Monday.')        // only one recogniser
})
test('words that only look like “um”, and correct doubles, stay', () => {
  for (const [s, lang] of [['Take him to the ER now.', 'en-US'], ['The width is given in MM. Please check it.', 'en-GB'], ['It is 5 mm wide.', 'en'], ['Please turn it on on Monday.', 'en'], ['Log in in the morning.', 'en'], ['What it is is a mistake.', 'en'], ['Er kommt morgen um acht Uhr.', 'de-DE'], ['Um carro e um barco.', 'pt-PT'], ['Um, er kommt um acht.', undefined]]) assert.equal(join(s, { lang, a: said(s), b: said(s) }, []).text, s)
  assert.equal(join('Er kommt um acht Uhr.', { lang: 'de-DE', a: said('Er kommt um acht Uhr.'), b: said('kommt acht Uhr') }, []).text, 'Er kommt um acht Uhr.')
  const both = (a, z) => mended(z, a, { lang: 'en', firm: a.split(' ').map(() => true) }); for (const [a, z] of [['Please turn it on on Monday.', 'Please turn it on Monday.'], ['Take him to the ER now.', 'Take him to the now.'], ['The width is given in MM.', 'The width is given in.']]) assert.equal(both(a, z).text, a)
  assert.equal(fix('Oh, the lunch to Wednesday, sorry, to Thursday.', 'The lunch to Thursday.').text, 'Oh, the lunch to Thursday.', 'a word that stays does not leave a capital behind it')
  assert.equal(both('We we need the the big table.', 'We need the big table.').text, 'We need the big table.')
})
test('no repair turns a sentence into its opposite', () => {
  for (const [a, z] of [['They hadn’t paid.', 'They had paid.'], ['She hasn\'t agreed, so we can sign.', 'She has agreed, so we can sign.'], ['We weren’t told in time.', 'We were told in time.'], ['I wouldn’t love to come.', 'I would love to come.'], ['He could come.', 'He couldn’t come.'], ['You mustn’t open it.', 'You must open it.'], ['It is legal here.', 'It is illegal here.'], ['It is legal here.', 'It illegal here.'], ['I disagree with you.', 'I agree with you.'], ['Include the first page.', 'Exclude the first page.'], ['Increase the price.', 'Decrease the price.'], ['Disable the alarm.', 'Enable the alarm.'], ['We are able to pay.', 'We are unable to pay.'], ['The map was useful.', 'The map was useless.'], ['Er hat kein Geld.', 'Er hat ein Geld.'], ['لا تفتح الملف', 'تفتح الملف'], ['ما فتحت الملف', 'فتحت الملف']]) for (const also of ['', z]) { const r = fix(a, z, { also }); assert.ok(r.refused.length && [null, a].includes(r.text), `${a} => ${r.text}`) }
  assert.equal(fix('Um, he couldn’t just ride to Tom.', 'He could just write to Tom.', { also: 'he could just write to Tom' }).text, 'He couldn’t just write to Tom.', 'the good part of the repair is still used')
})
test('“sorry”, “wait” and “actually” take something back only where they stand for that', () => {
  for (const [a, z] of [['The parcel was actually sent on Friday, so nothing is lost.', 'The parcel was sent on Friday, so nothing is lost.'], ['I actually paid that bill last week.', 'I paid that bill last week.'], ['Please tell him I am sorry about the delay and thank him for the book.', 'Please tell him about the delay and thank him for the book.'], ['Wait for me at the station and call Ben.', 'Call Ben.'], ['She would rather walk home with him.', 'She would walk home with him.'], ['He said sorry to the whole team.', 'He said to the whole team.'], ['I take tea with no milk today.', 'I take tea today.'], ['Tell me what I mean by that.', 'Tell me by that.'], ['It is late, actually, so we go.', 'It is late so we go.']]) { const r = fix(a, z); assert.ok(r.refused.length && [null, a].includes(r.text), `${a} => ${r.text}`) }
  for (const [a, z] of [['Set the meeting to 3. No, I mean 4 o’clock.', 'Set the meeting to 4 o’clock.'], ['Order 10 chairs. Wait, no, 12 chairs.', 'Order 12 chairs.'], ['Order 10 chairs, wait no 12 chairs.', 'Order 12 chairs.'], ['Send it to Tobias. Sorry, to Siobhan.', 'Send it to Siobhan.'], ['Let us meet on Monday, actually, make it Tuesday.', 'Let us meet on Tuesday.'], ['Paint the door, green, no, I mean blue.', 'Paint the door blue.'], ['At six, make it seven.', 'At seven.'], ['Call Ben or rather Anna.', 'Call Anna.'], ['افتح الملف الأول، قصدي الملف الثاني', 'افتح الملف الثاني']]) assert.equal(fix(a, z).text, z)
  assert.equal(back('No, I mean the other window.'.split(' '), 1), false, 'nothing was said before it')
})
test('what was taken back goes also without a comma, before “for”, and with a word that is said once for both', () => {
  for (const [a, z] of [['Please book the table for three. Sorry, for four people on Saturday.', 'Please book the table for four people on Saturday.'], ['We need 400 no, 500 chairs for the concert.', 'We need 500 chairs for the concert.'], ['I will bring two cakes, actually make it three, to the party.', 'I will bring three cakes to the party.'], ['It costs twenty no thirty euros.', 'It costs thirty euros.'], ['This is for Laura, sorry, for Nadia.', 'This is for Nadia.'], ['I need the red chairs, no the blue chairs, on Friday.', 'I need the blue chairs on Friday.'], ['We meet on Monday no Tuesday at the lake.', 'We meet on Tuesday at the lake.'], ['Put it in the kitchen, no in the garage.', 'Put it in the garage.'], ['Tell her about the boat, sorry, about the car.', 'Tell her about the car.']]) assert.equal(fix(a, z).text, z)
  for (const [a, z] of [['There is no 5 on the list.', 'There is 5 on the list.'], ['Room 12 has no 14 chairs.', 'Room 14 chairs.'], ['I am sorry for the delay, it was late.', 'It was late.'], ['He has the key, no the door is open.', 'The door is open.'], ['We have milk, no the shop is shut.', 'The shop is shut.'], ['Is it Monday? No, Tuesday is better for me.', 'Is it Tuesday is better for me.'], ['Bring two cakes, no more.', 'Bring more.'], ['We are late, sorry, but the train was slow.', 'The train was slow.'], ['Buy three apples, no pears for the cake.', 'Buy three pears for the cake.'], ['She said no 3 times.', 'She said 3 times.'], ['Give me 10 minutes, no 1 minute less.', 'Give me 1 minute less.']]) { const r = fix(a, z); assert.ok([null, a].includes(r.text), `${a} => ${r.text}`) }
  for (const [a, z] of [['It takes 20 minutes, no, 30 minutes by bus.', 'It takes 20 minutes by bus.'], ['Call Ben, sorry, Anna.', 'Call Ben.'], ['At six, make it seven, please.', 'At six, please.'], ['Paint the fence white, or rather grey.', 'Paint the fence white.']]) assert.ok([null, a].includes(fix(a, z).text), `${a}: the new words may not go instead of the old ones`)
  assert.equal(fix('It takes 20 minutes, no, 30 minutes by bus.', 'It takes 30 minutes by bus.').text, 'It takes 30 minutes by bus.')
  assert.equal(fix('I will bring two cakes, actually make it three, to the party.', 'I will bring three pies to the party.').text, null, 'never half of it')
})
test('Arabic: sounds without a meaning go, a first “ah” may be a yes', () => {
  assert.equal(fix('افتح ملف اه grafana الآن', 'افتح ملف Grafana الآن').text, 'افتح ملف Grafana الآن'); assert.equal(fix('اه افتح الملف', 'افتح الملف').text, 'اه افتح الملف')
  assert.equal(fix('احجز لاثنين لا لثلاثة أشخاص', 'احجز لاثنين').text, 'احجز لاثنين لا لثلاثة أشخاص')
})
test('an app whose name is an ordinary word is taken only when it was heard as a name', () => {
  const apps = ['Messages', 'Notes', 'Pages', 'Numbers', 'Mail', 'Slack', 'Maps']
  assert.equal(put('Mail him the nose.', 'mail him the notes', apps), 'Mail him the notes.'); assert.equal(put('Send her a message??', 'send her a message', apps), 'Send her a message'); assert.equal(put('Send her a message??', 'send her a Messages', apps), 'Send her a message')
  assert.equal(put('Open nose.', 'Open Notes', apps), 'Open Notes.'); assert.equal(put('Put it into Snack.', 'Put it into Slack', apps), 'Put it into Slack.')
  assert.equal(mended('Send her a Messages.', 'Send her a message.', { names: apps, lang: 'en', also: 'send her a messages' }).text, 'Send her a message.')
  const same = { a: said('They paid the bill??'), b: said('they paid the bill??') }; assert.deepEqual(near(join('They paid the bill', same, apps), same, apps), [], 'both heard the same ordinary word')
  const h = { a: said('Send her a message??'), b: said('send her a message??') }; assert.deepEqual(near(join('Send her a message', h, apps), h, apps).flatMap(n => n.names).filter(n => n === 'Messages'), [])
})
