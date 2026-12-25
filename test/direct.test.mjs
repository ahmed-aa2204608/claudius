import assert from 'node:assert'
import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { apart, direct, kept, order, points, siteFor, small } from '../core/words.mjs'
process.env.CLAUDIUS_HOME = mkdtempSync(path.join(os.tmpdir(), 'qh-keep-')); const { Settings } = await import('../core/settings.mjs')

test('what to remember', () => {
  for (const [t, w] of [['Remember that I like short answers.', 'I like short answers'], ['Claudius, please remember my office is in Oslo.', 'My office is in Oslo'], ['remember that Sara is my sister', 'Sara is my sister'], ['From now on, answer in Arabic.', 'Answer in Arabic'], ["Don't forget that we use metric units, please.", 'We use metric units'], ['Can you remember that my day starts at 9?', null], ['Could you please remember that my day starts at 9.', 'My day starts at 9'], ['Remember to always use dark mode', 'Always use dark mode'], ['Keep in mind that I am colour blind', 'I am colour blind']]) assert.equal(kept(t)?.add ?? null, w, t)
  for (const t of ['Remember that video?', 'Remember that red button', 'Remember this.', 'remember that', 'Remember when we went to Paris?', 'Remember to buy milk', 'Remember that I have a meeting tomorrow at 5.', 'I remember that my office is in Oslo', 'Do you remember my name?', 'Never mind.', 'Forget it.', 'Open the page and remember that I like cats', 'Remember that I need the report in ten minutes']) assert.equal(kept(t), null, t)
  assert.equal(kept('Forget that I like short answers.').drop, 'I like short answers'); assert.equal(kept('Forget about my office in Oslo').drop, 'About my office in Oslo')
})
test('it is kept in the person’s own words, and can be dropped again', () => {
  const s = new Settings(), file = () => JSON.parse(readFileSync(path.join(process.env.CLAUDIUS_HOME, 'settings.json'), 'utf8')).instructions
  s.change({ instructions: 'Use simple words' }); assert.match(s.keep({ add: 'I like short answers' }).did, /remember/); s.keep({ add: 'My office is in Oslo' }); assert.equal(file(), 'Use simple words\nI like short answers\nMy office is in Oslo')
  assert.match(s.keep({ add: 'i like short answers' }).did, /already/); assert.match(s.keep({ drop: 'Where my office is in Oslo' }).did, /Forgotten: “My office/); assert.equal(file(), 'Use simple words\nI like short answers')
  s.keep({ add: 'I want every price in Swedish kronor' }); assert.match(s.keep({ drop: 'I want prices in kronor' }).did, /Forgotten: “I want every price/);
  assert.equal(s.keep({ drop: 'About the red car' }), null); s.keep({ add: 'I like short films' }); assert.match(s.keep({ drop: 'I like short things' })?.no ?? 'none', /More than one|none/); assert.match(s.keep({ drop: 'I like short answers' }).did, /answers/)
  for (const t of ['My password is hunter2', 'My PIN is 4321', 'My card number is 4111 1111 1111 1111', 'The code 4111111111111111 is mine']) { assert.ok(s.keep({ add: t }).no, t); assert.doesNotMatch(file(), /hunter|4321|4111/) }
  assert.ok(s.keep({ add: 'I forget my passwords a lot' }).did); assert.match(s.keep({ add: `I like ${'x'.repeat(1990)}` }).no, /no room/)
  assert.equal(new Settings().now.instructions, file()); assert.equal(new Settings().now.suggest, true)
})
test('small talk', () => {
  for (const t of ['Hi', 'Hello!', 'Thanks, that is all.', 'thank you so much', 'OK great', 'Good morning, Claudius', 'That’s all for now, thanks']) assert.ok(small(t), t)
  for (const t of ['Hi, open Spotify', 'What is 17 times 23?', 'Is that all?', 'Good films from 1990', 'no, the left one']) assert.ok(!small(t), t)
})
test('the volume', () => {
  for (const [t, w] of [['Volume to 50%.', { to: 50 }], ['Set the volume to fifty percent', { to: 50 }], ['volume 30', { to: 30 }], ['Turn the volume up to 80', { to: 80 }], ['Turn it down to 20%', { to: 20 }], ['Set volume to max', { to: 100 }], ['50 percent volume please', { to: 50 }], ["Claudius, set my Mac's volume to 5", { to: 5 }], ['Turn the volume down.', { by: -15 }], ['turn down the sound', { by: -15 }], ['Volume up a little', { by: 6 }], ['Louder.', { by: 15 }], ['Make it a bit quieter', { by: -6 }], ['Can you turn the volume up a lot?', { by: 30 }], ['Lower the volume', { by: -15 }], ['turn it up', { by: 15 }]]) { const d = direct(t); assert.equal(d?.kind, 'volume', t); assert.deepEqual(w.to !== undefined ? { to: d.to } : { by: d.by }, w, t) }
  for (const t of ['Turn Spotify down to 50%', 'Set the volume to 300', 'Turn the volume up when the song starts', 'What is the volume of a sphere?', 'Turn down the offer', 'Zoom to 50%', 'Turn it down and open Mail', 'What does volume 3 say?', 'Turn the lights down']) assert.notEqual(direct(t)?.kind, 'volume', t)
  assert.equal(order('Turn the volume down.'), null); assert.equal(order('Turn the sound off.'), 'mute'); assert.equal(order('Shut down the sound'), 'mute')
})
test('opening an app or a site', () => {
  for (const [t, w] of [['Open Spotify.', 'Spotify'], ['open the Calculator app', 'Calculator'], ['Can you launch Notes for me?', 'Notes'], ['Can you open Spotify?', 'Spotify'], ['Can you launch Notes for me', 'Notes'], ['Switch to Google Chrome', 'Google Chrome'], ['Claudius, go to YouTube please.', 'YouTube'], ['open github.com', 'github.com'], ['Open up Hacker News', 'Hacker News']]) assert.equal(direct(t)?.what ?? null, w, t)
  for (const [t, what, where] of [['Open my Gmail', 'Gmail'], ['Open YouTube in Chrome.', 'YouTube', 'chrome'], ['Can you open github.com in a new tab, please?', 'github.com'], ['open the YouTube website in my browser', 'YouTube'], ['Open my Gmail in Google Chrome', 'Gmail', 'chrome'], ['open reddit in Safari', 'reddit', 'safari']]) assert.deepEqual(direct(t), { kind: 'open', what, ...(where && { where }) }, t)
  for (const t of ['Open my Notes', 'Open Spotify in a new window', 'Open YouTube in the kitchen', 'Open my Gmail and read the first one']) assert.equal(direct(t), null, t)
  for (const t of ['Open it', 'Open my mail', 'Open the first link', 'Open Spotify and play jazz', 'Open a new tab', 'Open the settings in Chrome', 'Go to the next page on this site', 'Opening hours', 'Open']) assert.equal(direct(t), null, t)
  for (const t of ['open my browser', 'Open the browser please', 'open my web browser']) assert.deepEqual(direct(t), { kind: 'open', what: 'browser' }, t)
  assert.equal(siteFor('You Tube'), 'https://www.youtube.com'); assert.equal(siteFor('github.com'), 'https://github.com'); assert.equal(siteFor('bbc dot com'), 'https://bbc.com'); assert.equal(siteFor('www.example.org'), 'https://www.example.org')
  for (const t of ['report.pdf', 'constructor', 'Bananas', 'notes.txt', 'javascript.com/x', 'a b.com', '..com']) assert.equal(siteFor(t), null, t)
})
test('pointing at something', () => {
  for (const t of ["What's this?", 'What is that?', 'Click that.', 'Explain this error', 'Move it over here', 'no, this one', 'What am I looking at', 'What’s under my mouse?', 'Translate these', 'Not that one']) assert.ok(points(t), t)
  for (const t of ['Tell me that you are done', 'What happened this week?', 'Open Spotify', 'What is the weather', 'The one that I like', 'I think that is all', 'Sort the cards by colour']) assert.ok(!points(t), t)
})
test('suggested next steps', () => {
  assert.deepEqual(apart('Done. It costs 25 riyals.\n» Book it » Compare with Friday'), { text: 'Done. It costs 25 riyals.', next: ['Book it', 'Compare with Friday'] }); assert.deepEqual(apart('Two.\n\n» 1. Open the first\n» Save both.\n» C3\n» Four'), { text: 'Two.', next: ['Open the first', 'Save both', 'C3'] })
  for (const t of ['He said «yes» and left.', 'Just text.', 'A » B is an arrow', '-']) assert.deepEqual(apart(t), { text: t, next: [] }); assert.deepEqual(apart('Done.\n»'), { text: 'Done.', next: [] }); assert.deepEqual(apart('Done.\n'), { text: 'Done.\n', next: [] })
})
