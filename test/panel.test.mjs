// The two parts of the bar that need no page: answers cut into paragraphs, lists, tables and links, and the fixed phrases.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { address, aloud, headline, inline, parse, roomy, rtl, words } from '../panel/answer.js'
import { both, KEYS, phrase, plain, question, speak, stepping, t } from '../panel/words.js'

const kinds = s => parse(s).map(b => b.kind).join(' '), panel = f => readFileSync(new URL(`../panel/${f}`, import.meta.url), 'utf8')
test('paragraphs, lists, tables and code are told apart', () => {
  assert.equal(kinds('One.\n\nTwo.\n\n- a\n- b\n\n1. c\n2. d\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\nx\n```'), 'p p list list table code')
  const [l] = parse('3. c\n4. d'); assert.equal(l.ordered, true); assert.equal(l.from, 3); assert.deepEqual(l.items, ['c', 'd'])
  const [a] = parse('| Name | Price |\n|---|---:|\n| Sun Air | 420 |\n| Blue \\| Wing | 1,455 |'); assert.deepEqual(a.rows, [['Sun Air', '420'], ['Blue | Wing', '1,455']]); assert.deepEqual(a.end, [false, true])
  assert.equal(kinds('## A heading'), 'p'); assert.equal(kinds('this | that'), 'p')
})
test('a table row that is still being written is held back', () => {
  assert.equal(parse('| A | B |\n|---|---|\n| 1 | 2 |\n| 3', false)[0].rows.length, 1); assert.equal(parse('| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |')[0].rows.length, 2); assert.deepEqual(parse('Here:\n\n| A | B', false).map(b => b.kind), ['p'])
})
test('only ordinary addresses become links', () => {
  for (const s of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'x-apple.systempreferences:a', 'https://user:pw@example.com', '//example.com', 'about:blank']) assert.equal(address(s), null, s)
  for (const s of ['https://example.com/a?b=c', 'http://example.com', 'mailto:sam@example.com']) assert.ok(address(s), s)
  assert.deepEqual(inline('[Click](javascript:alert(1)) now').map(x => x.kind), ['text']); const [l] = inline('[All flights](https://www.example.com/x)'); assert.equal(l.site, 'example.com'); assert.equal(l.href, 'https://www.example.com/x')
  const [a, b, c] = inline('See https://example.com/list.'); assert.equal(a.text, 'See '); assert.equal(b.href, 'https://example.com/list'); assert.equal(c.text, '.')
  assert.equal(inline('**bold** and `code` and 2 * 3 * 4').map(x => x.kind).join(' '), 'bold text code text')
})
test('odd and hostile text stays quick and stays text', () => {
  for (const s of ['|'.repeat(20000), '**'.repeat(20000), '['.repeat(20000), '`'.repeat(20001), '| a '.repeat(5000), '-'.repeat(30000), '1. '.repeat(9000), ' '.repeat(30000) + 'x', '|--'.repeat(8000), `# a${' '.repeat(30000)}b`, `# ${'#'.repeat(30000)}x`, `|a|\n|${' '.repeat(30000)}x`, `|a|\n${'-'.repeat(30000)}x`, `|a|\n${'--|'.repeat(9000)}x`, '[a]('.repeat(6000), 'http://a'.repeat(3000), `- ${' '.repeat(30000)}x`, `https://a${'.'.repeat(30000)}`]) { const at = Date.now(); const b = parse(s); b.forEach(x => inline(x.text ?? '')); assert.ok(Date.now() - at < 400, `${s.slice(0, 6)} took ${Date.now() - at} ms`) }
  assert.equal(parse('<img src=x onerror=alert(1)>')[0].text, '<img src=x onerror=alert(1)>')
})
test('copying gives plain text, and a table as cells', () => { assert.equal(words(parse('**Three** flights:\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | [x](https://example.com/) |')), 'Three flights:\n\n• one\n• two\n\nA\tB\n1\tx (https://example.com/)') })
test('sizes and direction', () => {
  assert.ok(headline(parse('It opens at nine.'))); assert.ok(!headline(parse('a'.repeat(91)))); assert.ok(!headline(parse('- a'))); assert.ok(roomy(parse('| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |'))); assert.ok(roomy(parse('word '.repeat(130)))); assert.ok(!roomy(parse('| A | B |\n|---|---|\n| 1 | 2 |')))
  assert.ok(rtl('الرحلة الأولى مع Sun Air')); assert.ok(!rtl('The word سلام means peace')); assert.ok(!rtl('12 of 40'))
})
test('every phrase has two languages with the same gaps, and every phrase used exists', () => {
  const holes = s => [...s.matchAll(/\{\d\}/g)].map(m => m[0]).sort().join(); for (const k of KEYS) { const p = both(k); assert.equal(p.length, 2, k); assert.ok(p[0] && p[1], k); assert.equal(holes(p[0]), holes(p[1]), k) }
  const used = new Set([...panel('bar.html').matchAll(/data-[tlp]="(\w+)"/g), ...panel('bar.js').matchAll(/\bt\('(\w+)'/g), ...panel('bar.js').matchAll(/key: '(\w+)'/g), ...panel('answer.js').matchAll(/\bt\('(\w+)'/g)].map(m => m[1])); used.delete('hint'); for (const k of used) assert.ok(both(k), `“${k}” has no words`)
  const all = panel('bar.js') + panel('bar.html') + panel('answer.js') + panel('words.js').split('export const KEYS')[1], idle = KEYS.filter(k => !new RegExp(`['"\`]${k}['"]`).test(all) && !/^hint\d$|^(press|send|pay|delete|post)(Ask|In|Say)$/.test(k)); assert.deepEqual(idle, [], 'phrases nobody uses')
})
test('what the service says becomes a short phrase and one way to mend it', () => {
  speak('en'); const say = s => { const n = plain(s); return [n.kind, phrase(n), n.act ?? null] }
  assert.deepEqual(say('You started using Notes, so I paused. Press Resume when you want me to carry on.'), ['over', 'Paused while you use Notes', null]); assert.deepEqual(say('Claude could not finish: error_max_turns'), ['fault', t('unfinished'), 'again']); assert.deepEqual(say('Could not start Claude Code: spawn ENOENT'), ['fault', 'Claude Code did not start.', 'restart']); assert.equal(plain('Could not start Claude Code: spawn ENOENT').more, 'spawn ENOENT')
  assert.equal(say('Your Claude usage limit is reached. It resets at 21:10.')[1], 'Your Claude limit is reached. It starts again at 21:10.'); assert.equal(say('The Claude session ended. Type /claudius in Claude Code to start again.')[0], 'closed'); assert.deepEqual(say('Something new'), ['tell', 'Something new', null])
})
test('the sentences of the service are still the ones known here', () => { const s = readFileSync(new URL('../start.mjs', import.meta.url), 'utf8'); for (const part of ['so I paused', 'You have used ', 'Another question came up just now', 'To say yes, press the button']) assert.ok(s.includes(part), part) })
test('a heading becomes a bold line, whatever is in it', () => { assert.equal(parse('## Prices ##')[0].text, '**Prices**'); assert.equal(parse('# About C#')[0].text, '**About C#**'); assert.equal(parse('### **Bold** already')[0].text, '**Bold already**') })
const asked = (title, detail = '', kind = 'step', ms = 4000) => { const q = question({ kind, ms, title, detail }); return [q.head, q.count?.(4) ?? null, q.where, q.quote, q.yes, q.no] }
test('a question says who acts, the place, the words, and a verb on each button', () => {
  speak('en'); assert.deepEqual(asked('Press “Send message”?', 'On example.com. Text: “See you at nine.”'), ['Send this message?', 'Sending this message in 4 s', 'On example.com, with “Send message”', 'See you at nine.', 'sendNow', 'dontSend'])
  assert.deepEqual(asked('Press “Next”?', 'On example.com.'), ['May I press “Next”?', 'I’ll press “Next” in 4 s', 'On example.com.', '', 'doNow', 'dont']); assert.deepEqual(asked('Press “Pay 120”?', 'On example.com.').slice(0, 3), ['Pay for this?', 'Paying for this in 4 s', 'On example.com, with “Pay 120”'])
  assert.deepEqual(asked('Let Claudius use Notes?', 'It can read and click there.', 'app'), ['Use Notes?', null, 'I can read and click there.', '', 'allow', 'dontAllow'])
  assert.deepEqual(asked('Pay 120?', '', 'step', 0).slice(4), ['payNow', 'dontPay']); assert.deepEqual(asked('Go on?', '', 'step', 0).slice(4), ['yesDo', 'no'])
})
test('a question never calls a button something it is not, and always names it', () => {
  speak('en'); for (const [b, text] of [['Send money', 'Text: “5”'], ['Subscribe', ''], ['Remove', ''], ['Send', ''], ['Payment history', ''], ['Orders', ''], ['Postpone', '']]) { const [head, count] = asked(`Press “${b}”?`, `On example.com. ${text}`); assert.equal(head, `May I press “${b}”?`); assert.equal(count, `I’ll press “${b}” in 4 s`) }
  assert.equal(asked('Press “Send money”?')[4], 'payNow'); assert.equal(asked('Press “Subscribe”?')[4], 'doNow')
  const [head, , where, , yes] = asked('Press “OK” (“Delete” is mentioned in this window)?', 'In Files.'); assert.equal(head, 'May I press “OK”?'); assert.match(where, /“Delete” is mentioned/); assert.equal(yes, 'doNow')
  for (const lang of ['en', 'ar']) { speak(lang); for (const b of ['Send message', 'Buy now', 'Delete all', 'Publish', 'Next']) { const q = question({ kind: 'step', ms: 4000, title: `Press “${b}”?`, detail: 'On example.com. Text: “x”' }); assert.ok(`${q.head} ${q.where}`.includes(b), `${lang}: ${b}`) } } speak('en')
})
test('every form of question the service has says who acts', () => {
  const src = ['guard.mjs', 'mac.mjs', 'browser.mjs'].map(f => { try { return readFileSync(new URL(`../core/${f}`, import.meta.url), 'utf8') } catch { return '' } }).join('\n'); assert.ok(/Press “/.test(src))
  speak('en'); for (const s of ['Choose “Large” in “Size”?', 'Drag “A” to “B”?', 'Submit this form with “Go”?', 'Quit Files?', 'Confirm this dialog with the keyboard, which may press “Erase”?', 'Press a button that has no name?', 'Click a spot on the screen it cannot name?']) { const [head, count] = asked(s); assert.match(head, /^May I [a-z].*\?$/, s); assert.match(count, /^I’ll [a-z].* in 4 s$/, s); assert.ok(!/\bit cannot\b/.test(head)) }
})
test('in an Arabic sentence, names and keys keep their own order', () => {
  speak('ar'); assert.equal(t('of', 2, 4).replace(/[^\u2068\u2069]/g, '').length, 4); assert.match(asked('Press “Next”?', 'On example.com.')[0], /«\u2068Next\u2069»/); assert.ok(/[\u0600-\u06ff]/.test(stepping('Pressing “Search”')) && stepping('Pressing “Search”').includes('Search')); speak('en'); assert.equal(stepping('Pressing “Search”'), 'Pressing “Search”'); assert.equal(t('of', 2, 4), '2 of 4')
})
test('the direction of an answer is that of its first words', () => {
  assert.equal(rtl('وجدت الرحلة الأرخص. [All flights on Thursday from the airport](https://www.example.com/a/very/long/address/in/latin/letters)'), true); assert.equal(rtl('الملف هنا: \`/a/long/path/to/some/file/in/latin/letters.txt\`'), true); assert.equal(rtl('The word is مرحبا.'), false); assert.equal(rtl('420'), false)
})
test('a screen reader hears how an answer begins, and what else is there', () => { speak('en'); const say = aloud(parse('Sun Air is the cheapest. See [the list](https://www.example.com/x).\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |')); assert.equal(say, 'Sun Air is the cheapest. See the list. And a table with 2 rows.') })
test('no phrase is written twice', () => { const src = panel('words.js'), keys = [...src.slice(src.indexOf('const ALL'), src.indexOf('export const KEYS')).matchAll(/(?<=[{,\n]\s*)(\w+): \['/g)].map(m => m[1]); assert.ok(keys.length > 100); assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []) })
