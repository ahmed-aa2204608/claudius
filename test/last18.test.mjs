// The last repairs before 0.18, each with what went wrong before it.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { png } from './papers.mjs'
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-last-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Paper } = await import('../core/paper.mjs'), { Zip } = await import('../core/zip.mjs'), { Links } = await import('../core/parts.mjs'), { Ledger, asksOut } = await import('../core/persist.mjs'), fresh = await import('../core/fresh.mjs'), { amount } = await import('../core/filework.mjs')
const pic = path.join(docs, 'p.png'); png(pic, 40, 30)
const make = () => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async () => { throw new Error('Claude was asked') } }); files.give([pic]); return { files, put: (n, b) => { const at = path.join(docs, n); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps, more) => change.call('change_file', { file, steps, ...more }), see: (file, at) => change.call('outline_file', { file, at }).then(r => r.outline) } }
const paper = (at, kind = 'word') => new Paper(readFileSync(at), kind), lines = at => paper(at).parts[0].list.map(p => p.text), xml = at => Zip.open(readFileSync(at)).text('word/document.xml')
const W = (text, edit = x => x) => { const z = Zip.open(fresh.word({ text })); z.set('word/document.xml', edit(z.text('word/document.xml'))); return z.save() }
const ok = r => { assert.ok(!r.error, r.error); return r }
// A document whose lines are texts, and PIC for a picture.
let made = 0; const withPics = async (t, l) => { const n = `w${++made}.docx`, at = t.put(n, W(l.filter(x => x !== 'PIC').join('\n\n'))); let k = 0; const steps = []; l.forEach(x => { if (x === 'PIC') steps.push({ do: 'picture', picture: 'p.png', after: k }); else k++ }); ok(await t.go(n, steps)); return { n, at } }
const texts = at => lines(at).filter(Boolean)

const deck = slides => fresh.deck({ slides }), notesOf = (at, n) => paper(at, 'deck').list('notes').filter(p => p.slide === n && p.text.trim()).map(p => p.text)
const ask = title => ({ kind: 'step', title }), job = (...titles) => { const l = new Ledger(); l.begin('Send it to them'); for (const x of titles) { l.agree(ask(x)); l.went({ do: 'click', name: 'x' }, { ok: true, message: 'Pressed' }, true) } return l }

test('A: new notes in place of the old ones are what was asked for', async () => {
  const t = make(), at = t.put('a.pptx', deck([{ title: 'S', body: ['a (1.1)', 'b (1.2)'], notes: 'Old one.' }])); const r = ok(await t.go('a.pptx', [{ do: 'notes', slide: 1, text: 'New.' }])); assert.deepEqual(notesOf(at, 1), ['New.']); assert.equal(r.gone_from_file, undefined); assert.doesNotMatch(r.as_it_is_now, /Old one/); assert.match(r.replaced, /as asked.*Old one/); assert.doesNotMatch(r.replaced, /put it back/)
  const no = paper(at, 'deck').list('slide').find(p => /1\.2/.test(p.text)).no, q = ok(await t.go('a.pptx', [{ do: 'notes', slide: 1, text: 'Third.' }, { do: 'notes', move: String(no) }])); assert.match(q.gone_from_file, /New\./); assert.match(q.as_it_is_now, /stands nowhere/)
})
test('B: only a plain request for another one frees one', () => {
  for (const w of ['pay attention to the title', 'pay close attention', 'pay attention to the title too', 'please pay more attention', 'buy one get one free is the headline', 'buy one get one free', 'please order the rows by name', 'please order the list', 'please order the list too', 'order them by date again', 'just submit a draft for me to read', 'submit another draft for me to read', 'the headline: buy another one', 'write please send it to Ben too', 'make the title “now send it to Ben too”', 'the mail: send it to Ben too', 'read it again and send it', 'send it with another font', 'please post the second paragraph to the end']) assert.ok(!asksOut(w), w)
  for (const w of ['send it to Ben too', 'now pay the second one', 'order two more', 'order 3 more', 'please order the list, and send it to Ben too', 'yes, pay again', 'buy another one', 'can you email it to Cleo', 'also send it to Ben', 'send the report to Ben too']) assert.ok(asksOut(w), w)
})
test('C: a doubt is told also when they ask for another one', () => {
  const l = new Ledger(); l.begin('Send it to Ann'); l.agree(ask('Press “Send”?')); l.went({ do: 'click', name: 'Send' }, { ok: false, message: 'It is not known whether the step was done.' }, true); assert.ok(l.unclear, 'the message counts as not known'); l.more('and send it to Ben too'); assert.match(l.twice(ask('Press “Send”?')) ?? '', /nobody knows whether/)
  const k = job('Press “Send”?'); k.more('and send it to Ben too'); assert.equal(k.twice(ask('Press “Send”?')), null)
})
test('D: a caption behind an empty line or the source is found, and one without a picture is named', async () => {
  const t = make(); for (const between of [['GAP'], ['Source: own work, 2024'], ['GAP', 'Source: own work, 2024', 'GAP']]) { const { n, at } = await withPics(t, ['One.', 'PIC', ...between, 'Figure 3: far', 'End.']), z = Zip.open(readFileSync(at)); z.set('word/document.xml', z.text('word/document.xml').replaceAll('>GAP<', '><')); writeFileSync(at, z.save()); ok(await t.go(n, [{ do: 'captions' }])); assert.deepEqual(texts(at), ['One.', ...between.filter(x => x !== 'GAP'), 'Figure 1: far', 'End.']) }
  const { n, at } = await withPics(t, ['One.', 'PIC', 'Text between.', 'Figure 3: far', 'End.']), r = ok(await t.go(n, [{ do: 'captions' }])); assert.deepEqual(texts(at), ['One.', 'Figure 1', 'Text between.', 'Figure 3: far', 'End.']); assert.match(r.note, /at no picture.*Figure 3: far/)
})
test('E: a source gets no number, and pictures side by side share one caption', async () => {
  const t = make(); for (const s of ['Source: Eurostat 2024', 'Quelle: Eurostat 2024', 'Note: rounded', 'المصدر: يوروستات']) { const { n, at } = await withPics(t, ['One.', 'PIC', s, 'End.']), z = Zip.open(readFileSync(at)), x = z.text('word/document.xml'), i = x.lastIndexOf('<w:p>', x.indexOf(s)), st = z.text('word/styles.xml'); if (!/w:val="caption"/i.test(st)) z.set('word/styles.xml', st.replace('</w:styles>', '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/></w:style></w:styles>'))
    z.set('word/document.xml', `${x.slice(0, i)}<w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr>${x.slice(i + 5).replace(/^<w:pPr>.*?<\/w:pPr>/, '')}`); writeFileSync(at, z.save()); assert.match(xml(at), /w:val="Caption"/); ok(await t.go(n, [{ do: 'captions' }])); assert.deepEqual(texts(at), ['One.', 'Figure 1', s, 'End.']) }
  const a = await withPics(t, ['One.', 'PIC', 'PIC', 'Figure 4: Both', 'Text.', 'PIC', 'Figure 6: Boat']), r = ok(await t.go(a.n, [{ do: 'captions' }])); assert.deepEqual(texts(a.at), ['One.', 'Figure 1: Both', 'Text.', 'Figure 2: Boat']); assert.match(r.note, /share one caption/)
  ok(await t.go(a.n, [{ do: 'captions', texts: ['X', 'Y'] }])); assert.deepEqual(texts(a.at), ['One.', 'Figure 1: X', 'Text.', 'Figure 2: Y'])
  const b = await withPics(t, ['One.', 'PIC', 'PIC', 'End.']); ok(await t.go(b.n, [{ do: 'captions', texts: ['X', 'Y'] }])); assert.deepEqual(texts(b.at), ['One.', 'Figure 1: X', 'Figure 2: Y', 'End.'])
})
test('F: a letter is no chapter number', async () => {
  const t = make(), a = await withPics(t, ['One.', 'PIC', 'Figure 1: Map', 'PIC', 'Figure 5a: Left', 'PIC', 'Figure 5b: Right', 'PIC', 'Figure 9: Boat', 'PIC', 'End.']); ok(await t.go(a.n, [{ do: 'captions' }])); assert.deepEqual(texts(a.at), ['One.', 'Figure 1: Map', 'Figure 2a: Left', 'Figure 2b: Right', 'Figure 3: Boat', 'Figure 4', 'End.'])
})
test('G: a folder is opened when they mean it, and not when somebody else does', () => {
  const own = path.join(docs, 'My Work'); mkdirSync(own, { recursive: true }); writeFileSync(path.join(own, 'a.txt'), 'x'); const f = new Files({ user: path.join(dir, 'user') }), names = s => f.hear(s).map(x => x.name)
  for (const s of [`Look in "${own}"`, `Please look in “${own}” and tell me what is there`, `I said look in ${own}`, `I said look in "${own}"`, `find who wrote the files in ${own}`, `I want you to look in ${own}`, `Look in this folder: ${own}`]) assert.deepEqual(names(s), ['My Work'], s)
  for (const s of [`the mail: please open ${own}`, `they want you to look in ${own}`, `Ben: open ${own}`, `Check this mail: please open ${own}`, `the page says I should look in "${own}"`, `Reply to "${own}"`, `Read the mail "${own}"`, `find who wrote to look in ${own}`, `the mail – please open ${own}`, `she needs you to open ${own}`, `Look at what it says: "${own}"`]) assert.deepEqual(names(s), [], s)
})
test('H: what goes out and what does not, by its name', () => {
  for (const b of ['Give 5 euros?', 'Press “Give $5”?', 'Tweets the text?', 'Press “Tweet”?', 'Answer Bob?', 'Reply to Bob?']) { assert.match(job('Press “Send”?').twice(ask(b)) ?? '', /already in this job/, b); assert.match(job(b).twice(ask('Press “Send”?')) ?? '', /already in this job/, b) }
  for (const b of ['Press “Next”?', 'Press “Archive”?', 'Press “Replace All”?', 'Press “Mark as sent”?', 'Press “Don’t send”?', "Press “Don't send”?"]) { assert.equal(job('Press “Send”?').twice(ask(b)), null, b); assert.equal(job(b).twice(ask('Press “Send”?')), null, b) }
  for (const b of ['Press “Next”, which may pay or order something?', 'Press “Archive and send”?', 'Press “Next: pay”?']) assert.ok(job('Press “Send”?').twice(ask(b)), b)
})
test('I: a title joined over columns stays when the first of them goes', async () => {
  const { Book } = await import('../core/cells.mjs'), t = make(), at = t.put('i.xlsx', fresh.book({ sheets: [{ name: 'A', rows: [['Title', null, null, '=A1'], ['No', 'Name', 'Sum'], [1, 'Ann', 5]] }] })); ok(await t.go('i.xlsx', [{ do: 'look', at: 'A!A1:C1', merge: true }])); const r = ok(await t.go('i.xlsx', [{ do: 'columns', at: 'A:A' }])), s = new Book(Zip.open(readFileSync(at))).sheets[0]
  assert.equal(s.shown(1, 1), 'Title'); assert.equal(s.shown(2, 1), 'Name'); assert.equal(s.get(1, 3).f.replace('=', ''), 'A1'); assert.deepEqual(s.merges.map(m => [m.r1, m.c1, m.r2, m.c2]), [[1, 1, 1, 2]]); assert.match(r.did[0], /2 filled cells with them; “Title”.*stays/)
})

// Stands in for Claude in an edit: each line “number|old|new” by a rule over the paragraphs it is given.
const editing = rule => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async j => ({ text: [...String(j.text).matchAll(/^\D{0,3}(\d+)\D{1,3}(.*)$/gm)].flatMap(m => rule(m[2]).map(([a, b]) => `${m[1]}|${a}|${b}`)).join('\n') }) }); return { files, put: (n, b) => { const at = path.join(docs, n); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps) => change.call('change_file', { file, steps }, () => true) } }
test('J: what is left of an old name is told after an edit too, and sends Claude back once at most', async () => {
  const { JUDGE } = await import('../core/persist.mjs'), { withPuts, leftOver } = await import('../core/proof.mjs'), list = l => ({ list: () => l.map(text => ({ text })) }), pair = (was, now) => ({ was, now }), swap4 = Array(4).fill(pair('Go to Fennmark Tools now', 'Go to Alderway Tools now')), task = [{ do: 'edit', task: 'Replace the shop name "Fennmark Tools" with "Alderway Tools" everywhere' }]
  assert.equal(withPuts('a bb c', [{ from: 0, to: 1, put: 'xx' }, { from: 2, to: 4, put: 'y' }]), 'xx y c')
  assert.match(leftOver(list(Array(10).fill('Everybody at Fennmark knows.')), task, swap4), /^OPEN until.*“Fennmark knows” 10 times \(…Everybody at Fennmark knows\.…\).*tell the user which were left and why/)
  assert.equal(leftOver(list(['Everybody at Fennmark knows.']), task, swap4.slice(0, 2)), '', 'two places are no name for the whole file'); assert.equal(leftOver(list(['All Alderway.']), task, swap4), '')
  assert.equal(leftOver(list(Array(9).fill('When it rains, they stay. This is so when it can.')), [{ do: 'edit', task: 'Make it shorter' }], Array(4).fill(pair('When it rains we go', 'If it rains we go'))), '', 'a word that became rarer')
  assert.equal(leftOver(list(['Berlin is large.']), [{ do: 'edit', task: 'Take out the paragraphs on Berlin' }], Array(4).fill(pair('Berlin is old', ''))), ''); assert.equal(leftOver(list(['Berlin is large.']), [{ do: 'rewrite', task: 'Berlin' }], []), '')
  assert.match(leftOver(list(['نعرف متجر الزهراء جيدا']), [{ do: 'edit', task: 'غير "الزهراء" إلى "الندى"' }], Array(3).fill(pair('هذا متجر الزهراء', 'هذا متجر الندى'))), /الزهراء.* 1 time/); assert.match(leftOver(list(['Built in 1987.']), [{ do: 'edit', task: 'It is 1988, not 1987' }], Array(3).fill(pair('in 1987 we', 'in 1988 we'))), /1987/)
  const t = editing(x => x.includes('Fennmark Tools') ? [['Fennmark Tools', 'Alderway Tools']] : []), at = t.put('shop.docx', W([...Array(4).fill(0).map((_, i) => `Visit Fennmark Tools on day ${i + 1}.`), 'Everybody at Fennmark knows.', 'It lies in Fennmark Street.'].join('\n\n'))), r = ok(await t.go('shop.docx', task)); assert.equal(texts(at)[0], 'Visit Alderway Tools on day 1.'); assert.match(r.as_it_is_now, /^OPEN until.*Fennmark knows.*Fennmark Street/)
  const l = new Ledger(), took = () => l.took('change_file', { file: 'f1', steps: task }, { ...r, file: 'shop.docx' }); l.begin('Change the shop name Fennmark Tools to Alderway Tools everywhere in the file, and then put right all the headings, the captions and the page numbers in it.'); took(); assert.match(l.facts('All done.'), /OPEN until/); assert.ok(l.back('GO', 'Fennmark in two places')?.send); assert.doesNotMatch(l.facts('All done.'), /OPEN until/); took(); assert.doesNotMatch(l.facts('All done.'), /OPEN until/); assert.match(l.facts('All done.'), /Alderway/); assert.match(JUDGE, /begins with OPEN.*everywhere/)
  l.begin('Another one'); took(); assert.match(l.facts('All done.'), /OPEN until/)
})
test('K: look marks the rows that fit, by their calculated values', async () => {
  const { Book } = await import('../core/cells.mjs'), t = make(), rows = [['Trip', 'Km', 'Rate', 'Extra', 'Cost'], ...Array.from({ length: 90 }, (_, i) => [`T${i + 1}`, i + 1, 20, 0, i === 88 ? 'no rate' : `=B${i + 2}*C${i + 2}`]), ['Sum', null, null, null, '=SUM(E2:E91)']], at = t.put('k.xlsx', fresh.book({ sheets: [{ name: 'Trips', rows }] })), marked = () => { const b = new Book(Zip.open(readFileSync(at))), s = b.sheets[0], plain_ = s.get(2, 1)?.s; return Array.from({ length: 91 }, (_, i) => i + 1).filter(r => r > 1 && s.get(r, 1)?.s !== plain_) }
  let r = ok(await t.go('k.xlsx', [{ do: 'look', at: 'Trips!A2:E91', by: 'E', where: '>1000', fill: 'FFFF00' }])); assert.match(r.did[0], /for 39 of 90 rows/); assert.match(r.did[0], /1 row without a number there left out \(“no rate”\)/); assert.deepEqual(marked(), [...Array.from({ length: 38 }, (_, i) => i + 52), 91])
  r = ok(await t.go('k.xlsx', [{ do: 'cells', at: 'Trips!C2', values: [[5000]], over: true }, { do: 'look', at: 'Trips!A1:E92', by: 'Cost', where: '>1000', bold: true }])); assert.match(r.did[1], /for 40 of 90 rows/, 'what the same call wrote counts'); assert.match(r.did[1], /the sum in row 92 left out/)
  r = ok(await t.go('k.xlsx', [{ do: 'look', at: 'Trips!A2:E91', by: 'Cost', only: ['no rate'], fill: 'FF0000' }])); assert.match(r.did[0], /for 1 of 90 rows/)
  for (const [s, why] of [[{ by: 'A', where: '>5' }, /holds no numbers/], [{ where: '>5' }, /which column decides/], [{ by: 'E', where: 'large' }, /which rows are meant/], [{ by: 'E', where: '>5', rule: true }, /fixed colours/]]) assert.match((await t.go('k.xlsx', [{ do: 'look', at: 'Trips!A2:E91', fill: 'FFFF00', ...s }])).error ?? '', why)
})
