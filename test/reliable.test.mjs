// What counts as an order, what may be said to be done, what cuts the work, and what is said when Claude cannot answer.
import assert from 'node:assert'
import test from 'node:test'
import { LOOK, asks, bySight, sentence, unsure } from '../core/closing.mjs'
import { sayOf, trouble, trying } from '../core/trouble.mjs'
import { changes, retried, usageAsked, usageSaid } from '../core/words.mjs'
import { Claudius } from '../core/claudius.mjs'
import { Flow } from '../core/early.mjs'
import { Hands } from '../core/hands.mjs'
import './system.mjs'        // no real Windows helper

test('“Can you ...?” with something to do is an order', () => {
  for (const t of ['Can you open my notes app?', 'Could you send Anna a hello?', 'Hey Claudius, can you please draw a house?', 'Would you turn on dark mode?', 'Can you play the next song? Thanks!', 'can you open the settings']) assert.ok(!asks(t), t)
  for (const t of ['Can you hear me?', 'Can you tell me the time?', 'Can you open Notes? What is in it?', 'Is Notes open?', 'Could you see if the shop is open?', 'Can you find out the price?', 'What is this?', 'Would you like that?', 'Can you still work?']) assert.ok(asks(t), t)
})
const act = (text, controls, now = {}, args = {}) => unsure({ status: 'done', now: { window: 'Lena Novak – Chat', controls, ...now } }, { text, name: 'act', args: { app: 'Chat', steps: [{ do: 'click', name: 'Lena' }], ...args } })
test('“... is open” only when its name can be seen, and never for a window that did not change', () => {
  assert.equal(act('The conversation with Lena Novak is open.', '12 button "Call"'), null); assert.equal(act('I opened Lena’s chat.', '12 button "Call"'), null)
  assert.match(act('The conversation with Marco is open.', '12 button "Call"'), /“Marco” does not stand/); assert.match(act('I opened the settings.', '12 button "Call"'), /“settings” does not stand/i)
  for (const t of ['The conversation with Lena Novak is open.', 'The chat is open now.', 'I’ve opened Lena.', 'You are now in Lena’s chat.']) assert.match(act(t, '') ?? '', /nothing changed/, t)
  assert.equal(act('The conversation with Marco is open.', '12 row "Marco" (selected)'), null); assert.equal(act('Marco’s chat is open.', '12 heading "Marco"'), null); assert.ok(act('Marco’s chat is open.', '12 button "Marco"'))
  const opened = (text, r, args = {}) => unsure(r, { text, name: 'open_app', args, only: true })
  assert.equal(opened('Notes is open.', { window: 'Shopping', controls: '' }, { app: 'Notes' }), null); assert.equal(opened('Your calendar is open.', { window: 'December', controls: '' }, { app: 'Calendar' }), null); assert.ok(opened('The note “Travel” is open.', { window: 'Shopping', controls: '' }, { app: 'Notes' }))
  const site = (text, r) => unsure(r, { text, name: 'web_open', args: { url: 'https://www.wikipedia.org' }, only: true }); assert.equal(site('Wikipedia is open.', { page: 'Wikipedia', address: 'https://www.wikipedia.org/', controls: '' }), null); assert.ok(site('The page about Berlin is open.', { page: 'Wikipedia', address: 'https://www.wikipedia.org/', controls: '' }))
  assert.equal(act('The timer is set for ten minutes.', '4 button "Stop"'), null)
})
test('what can only be seen is not said before somebody has looked', () => {
  const click = [{ do: 'click', name: 'Add' }]
  for (const [t, steps] of [['I dropped a pin on the station.', click], ['Both yellow triangles are selected and lined up.', click], ['I drew a smooth circle.', click], ['The house is drawn.', click], ['Done.', [{ do: 'drag', x: 1, y: 2, x2: 3, y2: 4 }]], ['It is there.', [{ do: 'click_at', x: 1, y: 2 }]], ['The map is zoomed in.', click]]) assert.equal(unsure({ status: 'done', now: { controls: '1 button "X"' } }, { text: t, name: 'web_act', args: { steps } }), LOOK, t)
  for (const t of ['The timer is set.', 'I added “Milk”.', 'Dark mode is on.']) assert.ok(!bySight(t, 'act', { steps: click }), t)
  assert.ok(!bySight('Berlin is selected.', 'web_act', { steps: click }, { now: { controls: '4 combobox "City" = "Berlin"' } })); assert.ok(bySight('Berlin is selected.', 'web_act', { steps: click }, { now: { controls: '4 button "Go"' } }))
  assert.ok(!bySight('I drew a circle around it.', 'draw', {})); assert.match(unsure({ status: 'failed', now: { controls: '' } }, { text: 'I drew it.', name: 'act', args: { steps: click } }), /not everything worked/)
  const app = new Claudius({ driver: { tools: [], on() {} } }); app.owed = { ok: true, text: 'I drew it.', unseen: true }; assert.match(app.owes('-'), /could not check how it looks/); app.owed = { ok: true, text: 'I drew it.', unseen: false }; assert.equal(app.owes('-'), 'I drew it.')
})
test('talk in the room does not cut the work, a clear change does', () => {
  for (const t of ['Did you see that?', 'Yes, tomorrow at eight.', 'No way!', 'I have no idea.', "Don't worry, it is fine.", 'She wants the red car.', 'Let us eat pizza instead.', 'We should stop at the shop.', 'I hope not.', 'He told me not to go.', 'It is not here.', 'The train is not coming.', 'It never stops.', 'Not really.', 'I mean, it was fun.', 'What is wrong with him?', 'The one over there is mine.', 'You can come at eight.', 'Only when he calls.', 'Maybe later.', 'Look at that dog.', 'No problem.']) assert.ok(!changes(t), t)
  for (const t of ['No, wait.', 'Stop.', 'No, the blue one.', 'Not that one.', 'Actually, make it green.', 'Use the green one instead.', 'Take the other one instead.', 'Go back.', 'Undo that.', 'Never mind.', 'Forget it.', 'Only four.', 'Make it bigger.', "Don't send it.", "That's wrong.", 'I meant Friday.', 'Claudius, wait.', 'Hold on.', 'Cancel it.', 'Leave the last one out.', 'Oh stop!', 'You should stop.', 'Can you stop?', 'That’s enough.', 'Abort.', 'Quit it.', 'Not to Ann, to Bob.', 'Not Ann, Bob.', 'Send it to Bob, not Ann.', 'Send it to Bob not Ann', 'Blue, not green.', 'I mean Bob.', 'To Bob, I mean.', 'That’s the wrong one.', 'Use red.', 'The other one.', 'Delete that.', 'But only two of them.', 'Sorry, not that one.', 'I said the blue one.', 'I said blue.']) assert.ok(changes(t), t)
})
test('names are compared as whole words, and an address that was only asked for proves nothing', () => {
  const at = (window, controls = '1 button "OK"') => ({ status: 'done', now: { window, controls } }), say = (text, r) => unsure(r, { text, name: 'act', args: { app: 'Chat' } })
  for (const [t, w] of [['The chat with Ann is open.', 'Channel planning'], ['Your conversation with Al is open.', 'Calendar'], ['Order 12 is open.', 'Order 4123'], ['The report from march is open.', 'report from May'], ['Opened the chat with Ann.', 'Bob'], ['Now showing the chat with Ann.', 'Bob'], ['Switched to Ann.', 'Bob']]) assert.match(say(t, at(w)) ?? '', /does not stand in the title/, t)
  for (const [t, w] of [['The chat with Ann is open.', 'Ann – Chat'], ['Opened Ann’s chat.', 'Ann, 2 new'], ['Order 12 is open.', 'Order 12'], ['The weekly planning board is open.', 'Weekly planning']]) assert.equal(say(t, at(w)), null, t)
  const site = (text, url, page, address) => unsure({ page, address, controls: '' }, { text, name: 'web_open', args: { url }, only: true })
  assert.ok(site('Ann’s page is open.', 'https://example.com/people/ann', 'Sign in', 'https://example.com/login')); assert.ok(site('Ann’s page is open.', 'https://example.com/people/ann', 'Sign in', 'https://example.com/login?next=/people/ann'))
  assert.equal(site('Ann’s page is open.', 'https://example.com/people/ann', 'Profile', 'https://example.com/people/ann'), null); assert.equal(site('Stack Overflow is open.', 'https://stackoverflow.com', 'Newest questions', 'https://stackoverflow.com/questions'), null)
})
test('an honest “not finished” never becomes “Done.”', () => {
  const app = new Claudius({ driver: { tools: [], on() {} } }); app.owed = { ok: true, text: '', unfinished: true }; assert.match(app.owes('-'), /cannot say whether all of it is finished/); app.owed = { ok: true, text: '' }; assert.equal(app.owes('-'), 'Done.'); app.owed = { ok: true, text: '', unwritten: 'The change to “a.docx” was not made.' }; assert.match(app.owes('-'), /was not made/)
})
test('a pause that outlives its job: what was left of it is not done afterwards', async () => {
  const did = [], hands = new Hands({ perform: async s => { did.push(s.name); return { ok: true, message: '' } } }), flow = new Flow(); flow.add([{ name: 'one' }, { name: 'two' }]); hands.on('action', () => { if (did.length === 1) hands.pause() })
  const job = hands.run(flow); await new Promise(r => setTimeout(r, 30)); flow.drop(); hands.resume(); await job; assert.deepEqual(did, ['one'])
})
test('how much of the limit is used', () => {
  for (const t of ['How much have I used?', 'Claudius, how much have I used?', 'What’s my usage?', 'How much of my limit have I used already?', 'How much of my weekly limit is left?', 'Show me my usage.', 'How much Claude do I have left?']) assert.ok(usageAsked(t), t)
  for (const t of ['How much battery is left?', 'How much money do I have left?', 'How much have I used the car?', 'What is my name?', 'How much is this?', 'How much have I spent?']) assert.ok(!usageAsked(t), t)
  assert.match(usageSaid({ hours: { used: 0.42, resets: Date.now() / 1000 + 60 }, week: { used: 0.18 } }), /^You have used 42% of your 5-hour limit, which opens again .+, and 18% of your weekly limit\.$/); assert.match(usageSaid(null), /do not know/)
})
test('words about work that still goes on are not an ending', () => {
  for (const t of ['I have not finished yet, so no closing message.', 'I’m going to check the result.', "I'll look at the page first.", 'Not done yet.', 'Next, I’ll verify the total.', 'Not done yet, I’ll check the total first.', 'No closing sentence yet.', 'I haven’t finished yet. Next I will look at the page.']) assert.equal(sentence(t), '', t)
  for (const t of ['The timer is set.', 'The draft is saved. It has not been sent.', 'I’ll be here if you need more.', 'The report is not finished, but the first page is saved.', 'I put the closing date in the last row.', 'I am not done: the page still wants your password.', 'I have not finished the second part, because the file is locked.', 'Not done: Ann has no such number.', 'I am not finished because the shop is closed.', 'The closing sentence of the letter is corrected.', 'I will check back tomorrow.', 'I’ll see you at eight, sent to Ann.']) assert.equal(sentence(t), t, t)
})
test('when Claude cannot answer: one plain sentence, whatever the reason', () => {
  const end = x => trouble({ is_error: true, subtype: 'success', ...x }).kind        // as the real Claude Code 2.1 gave them
  assert.equal(end({ api_error_status: 429, api_error_type: 'rate_limit_error', result: 'API Error: Request rejected (429)' }), 'limit'); assert.equal(end({ result: "You've hit your weekly limit · resets Dec 26 at 9am" }), 'limit')
  assert.equal(end({ api_error_status: null, api_error: 'no_credential', result: 'Not logged in · Please run /login' }), 'signin'); assert.equal(end({ api_error_status: 401, result: 'API Error: 401' }), 'signin'); assert.equal(end({ api_error_status: 400, result: 'Credit balance is too low' }), 'credit')
  assert.equal(end({ api_error: 'connection_failed', result: "API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)" }), 'offline'); assert.equal(end({ api_error_status: 529, result: 'API Error: 529 Overloaded.' }), 'busy'); assert.equal(end({ subtype: 'error_during_execution' }), 'other')
  for (const k of ['offline', 'signin', 'credit', 'busy', 'other', 'limit']) { assert.match(sayOf(k), /Try again/); assert.doesNotMatch(sayOf(k), /API|error|\d{3}/i) }
  assert.match(sayOf('limit', Date.now() / 1000 + 3600), /opens again/); assert.doesNotMatch(sayOf('limit', 5), /opens again/)
  assert.equal(trying({ attempt: 2, error_status: null }), null); assert.match(trying({ attempt: 3, error_status: null, error: 'unknown' }).say, /no connection/); assert.ok(trying({ attempt: 4, error_status: 401, error: 'authentication_failed' }).hopeless)
  for (const t of ['Try again.', 'try it again', 'Retry', 'Claudius, try again please']) assert.ok(retried(t), t); assert.ok(!retried('Try again with the red one'))
})
