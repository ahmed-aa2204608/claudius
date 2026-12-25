// The three tools for files, from end to end on small files, with a stand-in for Claude and for the programs of the Mac.
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { story, wordFile } from './change-text.mjs'
import { png } from './papers.mjs'
import { onlyMine } from './system.mjs'

const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-change-'))), user = path.join(dir, 'user'), docs = path.join(user, 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none'); after(() => rmSync(dir, { recursive: true, force: true })); for (const d of ['Documents', 'Desktop', 'Downloads']) mkdirSync(path.join(user, d), { recursive: true })
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Live } = await import('../core/live.mjs'), { Paper } = await import('../core/paper.mjs'), { Book } = await import('../core/cells.mjs'), { Zip } = await import('../core/zip.mjs'), { Keep } = await import('../core/keep.mjs'), { inFront, opened } = await import('../core/opened.mjs'), fresh = await import('../core/fresh.mjs')
// Answers like Claude: for each place a letter. pick says which, from the text around the place.
const answers = pick => async ({ text }) => ({ text: [...text.matchAll(/^(\d+) (.*)$/gm)].map(m => `${m[1]}${pick(m[2])}`).join(' ') + ' ' + [...text.matchAll(/(.{0,30})\[(\d+):(\w+)\](.{0,30})/g)].map(m => `${m[2]}${pick(`${m[1]}[${m[3]}]${m[4]}`)}`).join(' ') })
const make = (more = {}) => { const files = new Files({ user }), change = new Change({ files, look: async () => '', one: async () => { throw new Error('Claude was asked') }, ...more }); return { files, change, put: (name, b) => { const at = path.join(docs, name); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps, o = {}) => change.call('change_file', { file, steps, ...o }) } }
const words = at => new Paper(readFileSync(at), 'word').list('all').map(p => p.text), sheet = (at, n = 0) => new Book(Zip.open(readFileSync(at))).sheets[n]
const rows = [['Item', 'Kind', 'Price', 'Number', 'Total'], ['Pen', 'office', 2, 10, '=C2*D2'], ['Rug', 'home', 50.5, 1, '=C3*D3'], ['Ink', 'office', 4, 5, '=C4*D4'], ['Total', null, null, '=SUM(D2:D4)', '=SUM(E2:E4)']]

test('a story of 4000 words from he to she: every place, and nothing else', async () => {
  const s = story({ words: 4000, seed: 11 }), { put, go } = make({ one: answers(t => { const w = /\[(\w+)\]/.exec(t)[1].toLowerCase(); return /\[his\] or her|\[he\]\/she|with \[He\]/.test(t) ? 'x' : w === 'he' ? 'a' : w === 'himself' ? 'd' : w === 'his' && /\[his\](?:\W*$|\W*[.;,]| by right| was the)|of \[his\]/i.test(t) ? 'c' : 'b' }) }), at = put('Story.docx', wordFile(s.paras)), before = words(at), r = await go('Story.docx', [{ do: 'swap', words: [{ from: 'lantern', to: 'oil lamp' }, { from: 'lamp', to: 'light' }] }]); assert.ok(!r.error, r.error)
  assert.deepEqual(words(at), before.map(t => t.replace(/\b(lantern|lamp)\b/g, w => w === 'lamp' ? 'light' : 'oil lamp'))); const u = await go('Story.docx', undefined, { undo: true }); assert.match(u.outcome, /as it was/); assert.deepEqual(words(at), before)
  const p = await go('Story.docx', [{ do: 'pronouns', from: 'he', to: 'she' }]); assert.ok(!p.error, p.error); const want = new Map(s.paras.map(q => [q.was, q.now])); assert.deepEqual(words(at), before.map(t => want.get(t) ?? t)); assert.equal(p.not_decided, undefined); assert.ok(p.left_on_purpose.places.length > 5 && !/\b(?:him|he)\b(?!\]|\/)/.test(p.left_on_purpose.places.join().replace(/\[He\]/g, '')))
})
test('a refused step leaves the file alone, and trying writes nothing', async () => {
  const { put, go } = make(), at = put('a.docx', fresh.word({ text: '# One\n\nTwo words.' })), old = readFileSync(at)
  assert.match((await go('a.docx', [{ do: 'set', at: 2, text: 'x' }, { do: 'set', at: 99, text: 'y' }])).error, /Step 2 .*nothing was written.*no paragraph 99/); assert.ok(readFileSync(at).equals(old)); assert.match((await go('a.docx', [{ do: 'fly' }])).error, /nothing that can be done/)
  assert.match((await go('a.docx', [{ do: 'set', at: 2, text: 'x' }], { try: true })).outcome, /Nothing was written/); assert.ok(readFileSync(at).equals(old)); assert.match((await go('a.docx', [{ do: 'pronouns', from: 'he', to: 'they' }])).error, /use edit/)
  // Trying and then doing the same asks Claude only once.
  let asked = 0; const m = make({ one: async j => { asked++; return answers(() => 'a')(j) } }), b = m.put('a2.docx', fresh.word({ text: 'He is here.' })), step = [{ do: 'pronouns', from: 'he', to: 'she' }]; await m.go('a2.docx', step, { try: true }); const n = asked; assert.ok(n); assert.match((await m.go('a2.docx', step)).outcome, /Saved/); assert.equal(asked, n); assert.deepEqual(words(b), ['She is here.'])
})
test('paragraphs: another text, new ones, tables, looks, page numbers, tracked', async () => {
  const { put, go, change } = make(), at = put('b.docx', fresh.word({ text: '# Title\n\nFirst **bold** text.\n\n## Part\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |' }))
  const r = await go('b.docx', [{ do: 'set', at: 2, text: 'First bold and *new* text.' }, { do: 'insert', after: 5, texts: ['three'] }, { do: 'insert', after: 8, row: ['3', '4'] }, { do: 'look', at: 3, color: 'red' }, { do: 'pages', at: 'bottom right' }, { do: 'remove', at: 4 }]); assert.ok(!r.error, r.error); assert.deepEqual(words(at).filter(Boolean), ['Title', 'First bold and new text.', 'Part', 'two', 'three', 'A', 'B', '1', '2', '3', '4', '1'])
  const x = new Paper(readFileSync(at), 'word').parts[0].xml; assert.match(x, /<w:b\/><w:bCs\/><\/w:rPr><w:t[^>]*>bold/); assert.match(x, /<w:i\/><w:iCs\/><\/w:rPr><w:t[^>]*>new</); const o = await change.call('outline_file', { file: 'b.docx' }); assert.match(o.outline, /\(heading 1\) Part/)
  const t = await go('b.docx', [{ do: 'swap', words: [{ from: 'text', to: 'story' }] }], { track: true }); assert.match(t.did[0], /tracked/); const y = new Paper(readFileSync(at), 'word').parts[0].xml; assert.match(y, /<w:del [^>]*>.*<w:delText[^>]*>text<\/w:delText>/s); assert.match(y, /<w:ins [^>]*>.*story/s)
})
test('spreadsheets: rows, cells, sorting, sums, charts; filled cells are not written over', async () => {
  const { put, go, change } = make(), at = put('c.xlsx', fresh.book({ sheets: [{ name: 'Sales', rows }] })); assert.equal(sheet(at).get(5, 5).v, 90.5)
  assert.match((await go('c.xlsx', [{ do: 'cells', at: 'C2', values: 3 }])).error, /not empty.*over: true/); const r = await go('c.xlsx', [{ do: 'rows', at: '5:5', insert: 1 }, { do: 'cells', at: 'A5:E5', values: [['Cup', 'home', 7, 2, '=C5*D5']] }, { do: 'cells', at: 'C2', values: 3, over: true }, { do: 'sort', at: 'Sales', by: 'Total', desc: true }, { do: 'summary', from: 'Sales', by: 'Kind', value: 'Total' }, { do: 'summary', from: 'Sales', by: 'Kind', value: 'Price', how: 'max', to: 'Most' }, { do: 'chart', from: 'Summary', title: 'By kind' }]); assert.ok(!r.error, r.error)
  const b = new Book(Zip.open(readFileSync(at))), s = b.sheets[0]; assert.deepEqual([2, 3, 4, 5, 6].map(i => [s.get(i, 1).v, s.get(i, 5).v]), [['Rug', 50.5], ['Pen', 30], ['Ink', 20], ['Cup', 14], ['Total', 114.5]]); assert.equal(s.get(6, 5).f, 'SUM(E2:E5)'); assert.equal(s.get(3, 5).f, 'C3*D3'); assert.deepEqual([2, 3, 4].map(i => [b.sheet('Summary').get(i, 1).v, b.sheet('Summary').get(i, 2).v]), [['home', 64.5], ['office', 50], ['Total', 114.5]])
  // Younger functions have a sign before their name in the file, and nobody has to see it.
  assert.match(b.sheet('Most').get(2, 2).f, /^_xlfn\.MAXIFS/); assert.match((await change.call('outline_file', { file: 'c.xlsx', at: 'Most!A1:B3' })).outline, /=MAXIFS\(/); assert.match(b.xml, /fullCalcOnLoad="1"/); assert.match((await go('c.xlsx', [{ do: 'cells', at: 'H1', values: '=UNIQUE(A1:A5)' }])).error, /fills several cells/)
})
test('texts in cells: once for all that share it, or only where it was meant', async () => {
  const { put, go } = make({ one: async ({ text }) => ({ text: [...text.matchAll(/\((.*?)\) .*?\[(\d+):open\]/g)].map(m => `${m[2]}${/Pen/.test(m[1]) ? 'a' : 'x'}`).join(' ') }) }), list = () => fresh.book({ sheets: [{ name: 'S', rows: [['Name', 'State'], ['Pen', 'open'], ['Rug', 'open'], ['Ink', 'opened'], ['Sum', '=COUNTIF(B2:B4,"open")']] }] })
  let at = put('d.xlsx', list()), r = await go('d.xlsx', [{ do: 'swap', words: [{ from: 'open', to: 'free' }] }]); assert.match(r.did[0], /2 places/); assert.deepEqual([2, 3, 4, 5].map(i => sheet(at).get(i, 2).v), ['free', 'free', 'opened', 0]); assert.match(r.note, /formula S!B5/); assert.match(r.also_there, /opened \(1\)/)
  at = put('e.xlsx', list()); r = await go('e.xlsx', [{ do: 'swap', words: [{ from: 'open', to: 'free' }], who: 'only for the pen' }]); assert.ok(!r.error, r.error); assert.deepEqual([2, 3, 5].map(i => sheet(at).get(i, 2).v), ['free', 'open', 1])
})
test('slides: new, copied, moved, with notes and a picture', async () => {
  const { put, go, change } = make(), at = put('f.pptx', fresh.deck({ slides: [{ title: 'Start', subtitle: 'x' }, { title: 'Two', body: ['a', '  b'], notes: 'hello' }] })), png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from('0000000a00000005', 'hex'), Buffer.alloc(9)]); put('p.png', png)
  const r = await go('f.pptx', [{ do: 'slide', copy: 2 }, { do: 'slide', add: true, title: 'New', body: 'c', picture: 'p.png', after: 0 }, { do: 'slide', move: 1, to: 4 }, { do: 'notes', slide: 1, text: 'first' }, { do: 'slide', remove: 2 }]); assert.ok(!r.error, r.error); const p = new Paper(readFileSync(at), 'deck'), of = n => p.parts.filter(x => x.slide === n).flatMap(x => x.list.map(q => q.text)); assert.deepEqual([1, 2, 3].map(of), [['Start', 'x', 'first'], ['Two', 'a', 'b', 'hello'], ['New', 'c']]); assert.equal(p.zip.names.filter(n => /media/.test(n)).length, 1); assert.match((await change.call('outline_file', { file: 'f.pptx' })).outline, /Slide 3.*\n.*New/)
  assert.match((await go('f.pptx', [{ do: 'slide', add: 'Nothing', title: 'x' }])).error, /There are: Title Slide/)
})
test('a file that is open is not written, a copy is; the program saves it itself only when that is allowed', async () => {
  const at = path.join(docs, 'g.docx'), look = async (cmd, args) => /lsof/.test(cmd) && args.includes(at) ? 'p1\ncMicrosoft\\x20Word\n' : '', { put, go } = make({ look }); put('g.docx', fresh.word({ text: 'One.' })); const old = readFileSync(at), step = [{ do: 'set', at: 1, text: 'Two.' }]
  assert.match((await go('g.docx', step)).error, /open in Microsoft Word.*Cmd\+S/s); assert.ok(readFileSync(at).equals(old)); assert.match((await go('g.docx', step, { copy: true })).outcome, /g \(changed\)\.docx/); assert.ok(readFileSync(at).equals(old)); assert.deepEqual(words(path.join(docs, 'g (changed).docx')), ['Two.'])
  const did = []; let open = true; const live = (on, system = 'darwin') => new Live({ system, on: () => on, run: async (s, a) => { did.push(a.at(-1)); if (a.length === 1) return '0'; open = false; return '{"found":1,"saved":true}' }, open: async (id, f) => did.push(`open ${path.basename(f)}`) }), seen = async (c, a) => open ? look(c, a) : ''
  const off = make({ look: seen, live: live(false) }); off.files.give([at]); assert.match((await off.go('g.docx', step)).error, /open in/); assert.deepEqual(did, []); const on = make({ look: seen, live: live(true) }); on.files.give([at]); assert.match((await on.go('g.docx', step)).outcome, /Saved/); assert.deepEqual(did, ['com.microsoft.Word', 'close', 'open g.docx'])
  // On Windows no program is told to save and close, also when the setting is on.
  open = true; did.length = 0; const win = make({ look: seen, live: live(true, 'win32') }); win.files.give([at]); assert.match((await win.go('g.docx', step)).error, /open in/); assert.deepEqual(did, [])
})
test('the way back: kept only for this user, beside it when somebody else changed the file, and nothing is lost when it was changed meanwhile', async () => {
  const { put, go } = make(), at = put('h.txt', 'one\r\ntwo\r\n'); assert.match((await go('h.txt', [{ do: 'set', at: 2, text: 'drei' }])).outcome, /Saved/); assert.equal(readFileSync(at, 'utf8'), 'one\r\ndrei\r\n'); const box = path.join(process.env.CLAUDIUS_HOME, 'before'); onlyMine(path.join(box, readdirSync(box)[0]))
  writeFileSync(at, 'by hand'); const u = await go('h.txt', undefined, { undo: true }); assert.match(u.outcome, /h \(before\)\.txt/); assert.equal(readFileSync(at, 'utf8'), 'by hand'); assert.equal(readFileSync(path.join(docs, 'h (before).txt'), 'utf8'), 'one\r\ntwo\r\n'); assert.match((await go('h.txt', undefined, { undo: true })).error, /no earlier/)
  await assert.rejects(new Keep().put(at, Buffer.from('x'), { mark: '1/2/3' }), /in the meantime/); assert.equal(readFileSync(at, 'utf8'), 'by hand'); chmodSync(at, 0o444); await assert.rejects(new Keep().put(at, Buffer.from('x')), /locked/); chmodSync(at, 0o644)
})
test('files that were not given, that hold passwords, or that are links stay closed', async () => {
  const { put, go, change, files } = make(); writeFileSync(path.join(docs, 'secret.txt'), 'x'); assert.match((await go('secret.txt', [{ do: 'set', at: 1, text: 'y' }])).error, /not given you this file/); put('i.csv', 'username,password,url\na,b,c'); assert.match((await go('i.csv', [{ do: 'set', at: 1, text: 'y' }])).error, /keys or passwords/); assert.match((await change.call('outline_file', { file: 'i.csv' })).error, /keys or passwords/)
  try { symlinkSync(path.join(docs, 'secret.txt'), path.join(docs, 'link.txt')) } catch (e) { if (process.platform !== 'win32') throw e } files.give([path.join(docs, 'link.txt')]); assert.match((await go('link.txt', [{ do: 'set', at: 1, text: 'y' }])).error, /not given/); assert.match((await change.call('make_file', { name: '../../.zshrc', text: 'x' })).error, /endings/); assert.match((await change.call('make_file', { name: 'passwords.txt', text: 'x' })).error, /keys or passwords/); assert.ok(!existsSync(path.join(docs, 'passwords.txt')))
})
test('a new file never takes the place of another', async () => {
  const { change } = make(), a = await change.call('make_file', { name: 'Plan.docx', text: '# Plan\n\nText of it' }), b = await change.call('make_file', { name: 'Plan.docx', text: '# Quite another plan' }); assert.match((await change.call('make_file', { name: 'Try.docx', text: 'x' })).error, /Nothing was made/); assert.equal(a.name, 'Plan.docx'); assert.equal(b.name, 'Plan 2.docx'); assert.deepEqual(words(path.join(docs, 'Plan.docx')), ['Plan', 'Text of it']); assert.ok(!(await change.call('change_file', { file: a.file, steps: [{ do: 'set', at: 2, text: 'New' }] })).error)
})
test('the document in front counts only when the user speaks of it', async () => {
  const at = path.join(docs, 'Letter.docx'), windows = async () => [{ app_name: 'Slack', title: 'x', pid: 3, z_index: 9 }, { app_name: 'Microsoft Word', title: 'Letter.docx', pid: 7, z_index: 5 }], look = async (cmd, a) => a.includes('-p') ? `p7\nn/usr/lib/x\nn${at}\n` : '', m = make({ windows, look }); writeFileSync(at, fresh.word({ text: 'Dear all.' }))
  assert.equal((await inFront(windows, { look })).at, at); assert.match((await m.go('front', [{ do: 'set', at: 1, text: 'Hi.' }])).error, /did not speak/); m.files.hear('what is the weather'); assert.equal(m.files.open, false); m.files.hear('make this document shorter'); assert.ok(!(await m.go('front', [{ do: 'set', at: 1, text: 'Hi.' }])).error); assert.deepEqual(words(at), ['Hi.']); assert.equal(await opened(at, { look: async () => 'p5\ncmdworker\n' }), null)
})
test('Stop while words are being changed: nothing is written', async () => {
  const hands = { epoch: 1, pendingSteers: new Set(), ready: async () => true }, { put, change } = make({ one: async (j, { still }) => { hands.epoch = 2; if (!still()) throw Object.assign(new Error('stopped'), { stopped: true }); return { text: '' } } }), at = put('k.docx', wordFile(story({ words: 600 }).paras)), old = readFileSync(at)
  const r = await change.call('change_file', { file: 'k.docx', steps: [{ do: 'pronouns', from: 'he', to: 'she' }] }, hands); assert.equal(r.status, 'stopped'); assert.match(r.note, /Nothing was written/); assert.ok(readFileSync(at).equals(old))
})
test('an area without a sheet means the sheet of the step before, and the first sheet stays as it is', async () => {
  const { put, go } = make(), at = put('sheets.xlsx', fresh.book({ sheets: [{ name: 'Sales', rows }] })), style = n => sheet(at, n).get(3, 1)?.s, was = style(0)
  const r = await go('sheets.xlsx', [{ do: 'sheet', add: 'Sums' }, { do: 'cells', at: 'A1:B3', values: [['Kind', 'Sum'], ['office', '=Sales!E2+Sales!E4'], ['All', '=B2']] }, { do: 'look', at: 'A3:B3', bold: true }]); assert.ok(!r.error, r.error)
  assert.equal(sheet(at).get(3, 1).v, 'Rug'); assert.equal(style(0), was); assert.equal(sheet(at, 1).get(3, 1).v, 'All'); assert.notEqual(style(1), sheet(at, 1).get(2, 1).s)
  assert.ok(!(await go('sheets.xlsx', [{ do: 'sheet', at: 'Sums', rename: 'All' }, { do: 'cells', at: 'D9', values: [['here']] }])).error); assert.equal(sheet(at, 1).get(9, 4)?.v, 'here'); assert.notEqual(sheet(at).get(9, 4)?.v, 'here')
  await go('sheets.xlsx', [{ do: 'cells', at: 'A2', values: [['Pencil']], over: true }]); assert.equal(sheet(at).get(2, 1).v, 'Pencil')
})
test('slides: the points that are there go side by side, and none gets lost', async () => {
  const { put, go } = make(), at = put('cols.pptx', fresh.deck({ slides: [{ title: 'Start' }, { title: 'Who', body: ['Cats & dogs', 'A bird', 'A cow'] }] })), of = () => new Paper(readFileSync(at), 'deck').parts.find(p => p.slide === 2)
  assert.match((await go('cols.pptx', [{ do: 'slide', at: 2, columns: [['Cats & dogs'], ['A bird']] }])).error, /in no column: “A cow”/)
  const r = await go('cols.pptx', [{ do: 'slide', at: 2, columns: [['Big', 'A cow'], ['Cats & dogs', 'A bird']] }]); assert.ok(!r.error, r.error); assert.deepEqual(of().list.map(p => p.text), ['Who', 'Big', 'A cow', 'Cats & dogs', 'A bird'])
  const x = of().xml, off = [...x.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)"/g)].map(m => m.slice(1).map(Number)).slice(-2), ids = [...x.matchAll(/<p:cNvPr\b[^>]*?\sid="(\d+)"/g)].map(m => m[1]); assert.ok(off[0][0] + off[0][2] < off[1][0] && off[0][1] === off[1][1]); assert.equal(new Set(ids).size, ids.length)
})
test('slides: a point that stands twice is not lost when it is given once', async () => {
  const { put, go } = make(), at = put('twice.pptx', fresh.deck({ slides: [{ title: 'Who', body: ['Open', 'A bird', 'Open'] }] })), old = readFileSync(at)
  assert.match((await go('twice.pptx', [{ do: 'slide', at: 1, columns: [['Open'], ['A bird']] }])).error, /more than once.*“Open”/); assert.ok(readFileSync(at).equals(old))
  assert.ok(!(await go('twice.pptx', [{ do: 'slide', at: 1, columns: [['Open'], ['A bird', 'Open']] }])).error)
})
test('slides: points out of two boxes go side by side, and none of them stands twice', async () => {
  const { put, go } = make(), two = [['Cats', 'A bird'], ['A cow', 'Fish']], at = put('boxes.pptx', fresh.deck({ slides: [{ title: 'Who', body: two }] })), old = readFileSync(at), of = f => new Paper(readFileSync(f), 'deck').parts.find(p => p.slide === 1), texts = f => of(f).list.map(p => p.text), boxes = x => [...x.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/g)].map(m => m.slice(1).map(Number)).filter(b => b[2])
  assert.deepEqual(texts(at), ['Who', ...two.flat()]); const r = await go('boxes.pptx', [{ do: 'slide', at: 1, columns: [['A cow', 'Cats'], ['Fish', 'New', 'A bird']] }]); assert.ok(!r.error, r.error); assert.deepEqual(texts(at), ['Who', 'A cow', 'Cats', 'Fish', 'New', 'A bird'])
  // They take the room of both, beside each other, and every box has a number of its own.
  const x = of(at).xml, b = boxes(x).slice(-2), ids = [...x.matchAll(/<p:cNvPr\b[^>]*?\sid="(\d+)"/g)].map(m => m[1]); assert.ok(b[0][0] + b[0][2] < b[1][0] && b[0][1] === b[1][1]); assert.ok(b[1][0] + b[1][2] - b[0][0] > 9e6, 'as wide as both were'); assert.equal(new Set(ids).size, ids.length)
  assert.ok(!(await go('boxes.pptx', undefined, { undo: true })).error); assert.ok(readFileSync(at).equals(old))
  // What stands in the second box and is in no column is named, and nothing is written.
  assert.match((await go('boxes.pptx', [{ do: 'slide', at: 1, columns: [['Cats', 'A bird'], ['Fish']] }])).error, /in no column: “A cow”/); assert.ok(readFileSync(at).equals(old))
  // When all of them stand in one box, the other box stays as it is, also with a word that is in both.
  const f = put('own.pptx', fresh.deck({ slides: [{ title: 'Who', body: [['Cats', 'Birds', 'Fish'], ['Fish', 'Note']] }] })); assert.ok(!(await go('own.pptx', [{ do: 'slide', at: 1, columns: [['Cats'], ['Birds', 'Fish']] }])).error); assert.deepEqual(texts(f).sort(), ['Birds', 'Cats', 'Fish', 'Fish', 'Note', 'Who'])
  // A box that an animation moves cannot simply go.
  const z = Zip.open(old), name = 'ppt/slides/slide1.xml', last = ids => ids.at(-1)[1], id = last([...z.text(name).matchAll(/<p:cNvPr\b[^>]*?\sid="(\d+)"/g)]); z.set(name, z.text(name).replace('</p:sld>', `<p:timing><p:tnLst><p:par><p:cTn id="1"><p:childTnLst><p:anim><p:cBhvr><p:cTn id="2"/><p:tgtEl><p:spTgt spid="${id}"/></p:tgtEl></p:cBhvr></p:anim></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>`))
  const m = put('moves.pptx', z.save()), was = readFileSync(m); assert.match((await go('moves.pptx', [{ do: 'slide', at: 1, columns: [['A cow', 'Cats'], ['Fish', 'A bird']] }])).error, /animation/); assert.ok(readFileSync(m).equals(was))
})
test('a step that was written into one text is read when it is clear, and else refused with a word on how to write it', async () => {
  const { put, go } = make(), at = put('text.xlsx', fresh.book({ sheets: [{ name: 'Sales', rows }] }))
  const r = await go('text.xlsx', [{ do: 'sheet, add: "Sums, all"' }, { do: '{"do":"cells","at":"A1:B1","values":[["add: this","x"]]}' }, { do: 'look, at: "A1:B1", bold: true' }]); assert.ok(!r.error, r.error); assert.equal(sheet(at, 1).name, 'Sums, all'); assert.equal(sheet(at, 1).get(1, 1).v, 'add: this')
  const old = readFileSync(at); for (const d of ['sheet add More', 'cells, at: "A1", values: [[1', '{"do":"fly","at":"A1"}']) assert.match((await go('text.xlsx', [{ do: d }])).error, /do as one word/, d); assert.ok(readFileSync(at).equals(old))
})

test('pictures inside a document are named, can be seen, and go onto a slide or into another document', async () => {
  const { change, files, put, go } = make(), pic = at => { png(at, 40, 20); return readFileSync(at) }, a = path.join(docs, 'boat.png'), b = path.join(docs, 'house.png'); pic(a); writeFileSync(b, Buffer.concat([pic(b)]))
  put('Report.docx', fresh.word({ text: '# The year\n\nHello there.\n\n## Boats\n\nThey came in May.\n\n![a red boat](a)\n\n## The house\n\nIt got a roof.\n\n![the old house](b)\n\nThe end.', pictures: x => readFileSync(x === 'a' ? a : b) }))
  const o = await change.call('outline_file', { file: 'Report.docx' }), r = await files.call('read_file', { file: 'Report.docx' }); for (const l of [o.pictures, r.pictures]) { assert.match(l[0], /^f1#1: .*under “Boats”.*it shows: “a red boat”, 40 × 20/); assert.match(l[1], /^f1#2: .*under “The house”, after “It got a roof\.”, before “The end\.”/) } assert.match(o.pictures[1], /in paragraph \d+/); assert.match(r.note, /f1#1/)
  assert.equal((await files.call('read_file', { file: 'f1#2' })).images?.length, 1); assert.match((await files.call('read_file', { file: 'f1#3' })).error, /has 2 pictures/); assert.match((await files.call('read_file', { file: 'f9#1' })).error, /not given/)
  // The folder for new files is not there: it is made.
  rmSync(path.join(user, 'Desktop'), { recursive: true }); const m = await change.call('make_file', { name: 'Talk.pptx', folder: 'Desktop', slides: [{ title: 'The year' }, { title: 'The house', body: ['a', 'b', 'c'], picture: 'f1#2', about: 'the old house' }] }); assert.ok(!m.error, m.error)
  const deck = await change.call('outline_file', { file: m.file }); assert.match(deck.pictures[0], /#1: on slide 2, under “The house”, it shows: “the old house”/); assert.ok(new Paper(readFileSync(path.join(user, 'Desktop/Talk.pptx')), 'deck').zip.names.some(n => /media\/image/.test(n)))
  put('Other.docx', fresh.word({ text: '# Other\n\nSome words are here.' })); assert.ok(!(await go('Other.docx', [{ do: 'picture', picture: 'f1#1', after: 2 }])).error); assert.equal((await files.call('read_file', { file: 'Other.docx' })).pictures.length, 1)
  const w = await change.call('make_file', { name: 'New.docx', text: '# New\n\nThree words here.\n\n![boat](Report.docx#1)' }); assert.ok(!w.error, w.error); assert.match((await change.call('make_file', { name: 'No.docx', text: '# New\n\nThree words here.\n\n![x](secret.docx#1)' })).error, /not given you this file/)
  assert.match((await go('Other.docx', [{ do: 'picture', picture: 'Report.docx', after: 1 }])).error, /has 2 pictures/); assert.match((await change.call('make_file', { name: 'A.pptx', slides: [{ title: 'x', picture: 'New.docx' }] })).outcome, /Made/, 'the only one in it')
})

test('an empty document that came with the request is filled, before a second one is made', async () => {
  const { change, files, put } = make(), deck = { name: 'Fresh.pptx', slides: [{ title: 'One' }, { title: 'Two', body: ['a'] }] }; mkdirSync(path.join(user, 'Desktop'), { recursive: true }); put('Blank.pptx', fresh.deck({ slides: [{ title: '' }] })); put('Full.docx', fresh.word({ text: '# Full\n\nWith words in it.' })); files.begins(files.waiting)
  assert.match((await change.call('make_file', deck)).error, /empty file of this kind, f1 “Blank\.pptx”/); assert.ok(!existsSync(path.join(docs, 'Fresh.pptx'))); assert.match((await change.call('make_file', deck)).outcome, /Made/, 'told once'); assert.match((await change.call('make_file', { name: 'Two.docx', text: '# Two\n\nAnd three words.' })).outcome, /Made/)
})
