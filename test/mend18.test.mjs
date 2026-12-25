// What an independent look at the file tools and at second sends found: each of these went wrong once.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { png } from './papers.mjs'
import { windows } from './system.mjs'
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-mend-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Paper } = await import('../core/paper.mjs'), { Zip } = await import('../core/zip.mjs'), { Links } = await import('../core/parts.mjs'), { Ledger, asksOut } = await import('../core/persist.mjs'), fresh = await import('../core/fresh.mjs'), { amount } = await import('../core/filework.mjs')
const pic = path.join(docs, 'p.png'); png(pic, 40, 30)
const make = () => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async () => { throw new Error('Claude was asked') } }); files.give([pic]); return { files, put: (n, b) => { const at = path.join(docs, n); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps, more) => change.call('change_file', { file, steps, ...more }), see: (file, at) => change.call('outline_file', { file, at }).then(r => r.outline) } }
const paper = (at, kind = 'word') => new Paper(readFileSync(at), kind), lines = at => paper(at).parts[0].list.map(p => p.text), xml = at => Zip.open(readFileSync(at)).text('word/document.xml')
const W = (text, edit = x => x) => { const z = Zip.open(fresh.word({ text })); z.set('word/document.xml', edit(z.text('word/document.xml'))); return z.save() }
const ok = r => { assert.ok(!r.error, r.error); return r }
// A document whose lines are texts, and PIC for a picture.
let made = 0; const withPics = async (t, l) => { const n = `w${++made}.docx`, at = t.put(n, W(l.filter(x => x !== 'PIC').join('\n\n'))); let k = 0; const steps = []; l.forEach(x => { if (x === 'PIC') steps.push({ do: 'picture', picture: 'p.png', after: k }); else k++ }); ok(await t.go(n, steps)); return { n, at } }
const texts = at => lines(at).filter(Boolean)

test('a sentence of the text is never taken for a caption', async () => {
  for (const s of ['Figures 1 and 2 show that sales rose in spring.', 'Photos taken in 2024 are on the wall.', 'Illinois 2024 was a good year.', 'Image quality 95 percent.', 'Figure 2 shows that sales in 2024 rose by half.', 'Photo 2024.', 'Figure 1 – 3 show the harbour.', 'Abbildungen 1 und 2 zeigen es.']) for (const more of [{}, { texts: ['Boat'] }]) {
    const t = make(), { n, at } = await withPics(t, ['One.', 'PIC', s, 'End.']), r = ok(await t.go(n, [{ do: 'captions', ...more }])); assert.deepEqual(texts(at), ['One.', more.texts ? 'Figure 1: Boat' : 'Figure 1', s, 'End.'], s); assert.match(r.did[0], /0 put right, 1 new/)
  }
})
test('captions above their pictures stay with them, and a new one goes above too', async () => {
  const t = make(), a = await withPics(t, ['Start.', 'Figure 4: Alpha', 'PIC', 'Figure 5: Beta', 'PIC', 'Figure 9: Gamma', 'PIC', 'End.']); ok(await t.go(a.n, [{ do: 'captions' }])); assert.deepEqual(texts(a.at), ['Start.', 'Figure 1: Alpha', 'Figure 2: Beta', 'Figure 3: Gamma', 'End.'])
  const b = await withPics(t, ['Figure 4: Alpha', 'PIC', 'Figure 5: Beta', 'PIC', 'Text.', 'PIC', 'End.']); ok(await t.go(b.n, [{ do: 'captions', texts: ['A', 'B', 'C'] }])); const l = paper(b.at).parts[0].list, i = l.findIndex(p => p.text === 'Figure 3: C'); assert.ok(i > 0); assert.match(l[i + 1].part.xml.slice(l[i + 1].at, l[i + 1].end), /<a:blip/); assert.deepEqual(texts(b.at), ['Figure 1: A', 'Figure 2: B', 'Text.', 'Figure 3: C', 'End.'])
  const c = await withPics(t, ['Start.', 'PIC', 'Figure 4: Alpha', 'PIC', 'Figure 5: Beta', 'PIC', 'Figure 9: Gamma']); ok(await t.go(c.n, [{ do: 'captions' }])); assert.deepEqual(texts(c.at), ['Start.', 'Figure 1: Alpha', 'Figure 2: Beta', 'Figure 3: Gamma'])
})
test('a caption keeps its own word and digits, and numbers by chapter are left', async () => {
  const t = make(), a = await withPics(t, ['Siehe Abbildung 4.', 'PIC', 'Abbildung 4: Karte', 'PIC', 'Abbildung 7: Boot']); const r = ok(await t.go(a.n, [{ do: 'captions' }])); assert.deepEqual(texts(a.at), ['Siehe Abbildung 4.', 'Abbildung 1: Karte', 'Abbildung 2: Boot']); assert.match(r.note, /speaks of a Abbildung by number in paragraph 1/)
  const b = await withPics(t, ['مقدمة', 'PIC', 'شكل ٣: خريطة', 'PIC', 'شكل ٥: قارب']); ok(await t.go(b.n, [{ do: 'captions' }])); assert.deepEqual(texts(b.at), ['مقدمة', 'شكل ١: خريطة', 'شكل ٢: قارب'])
  const c = await withPics(t, ['One.', 'PIC', 'Figure 2.1: Map']), old = readFileSync(c.at); assert.match(ok(await t.go(c.n, [{ do: 'captions' }])).did[0], /left as they are.*Figure 2\.1/); assert.ok(readFileSync(c.at).equals(old)); assert.match((await t.go(c.n, [{ do: 'captions', texts: ['X'] }])).error, /Figure 2\.1/)
  const d = await withPics(t, ['One.', 'PIC', 'Fig. 3: Map', 'PIC', 'Picture 9: Boat']); ok(await t.go(d.n, [{ do: 'captions', label: 'Figure' }])); assert.deepEqual(texts(d.at), ['One.', 'Figure 1: Map', 'Figure 2: Boat'])
})
test('beside numbers that Word counts itself, a new caption is counted too', async () => {
  const t = make(), a = await withPics(t, ['One.', 'PIC', 'Figure 1: Map', 'PIC', 'End.']), z = Zip.open(readFileSync(a.at)); z.set('word/document.xml', z.text('word/document.xml').replace(/<w:r>((?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?)<w:t[^>]*>Figure 1: Map<\/w:t><\/w:r>/, '<w:r><w:t xml:space="preserve">Figure </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> SEQ Fig</w:instrText></w:r><w:r><w:instrText>ure \\* ARABIC </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t>: Map</w:t></w:r>')); t.put(a.n, z.save())
  for (const track of [false, true]) { const n = `seq${track}.docx`, at = t.put(n, readFileSync(a.at)); ok(await t.go(n, [{ do: 'captions', texts: ['Map', 'Boat'] }], { track })); assert.deepEqual(texts(at), ['One.', 'Figure 1: Map', 'Figure 2: Boat', 'End.']); assert.equal(xml(at).split('SEQ Fig').length, 3) }
})
test('a table beside a picture, and a picture in a table', async () => {
  const t = make(), a = await withPics(t, ['One.', 'PIC', 'End.']); ok(await t.go(a.n, [{ do: 'insert', after: 2, table: [['Table 1: Cost', 'x'], ['a', 'b']] }])); ok(await t.go(a.n, [{ do: 'captions', texts: ['Map'] }])); assert.deepEqual(texts(a.at), ['One.', 'Figure 1: Map', 'Table 1: Cost', 'x', 'a', 'b', 'End.'])
  const at = t.put('grid.docx', W('One.\n\n| A | B |\n|---|---|\n| Figure 5: L | Figure 7: R |\n\nEnd.')); ok(await t.go('grid.docx', [{ do: 'picture', picture: 'p.png', after: 2 }, { do: 'picture', picture: 'p.png', after: 3 }])); let r = await t.go('grid.docx', [{ do: 'captions' }]); ok(r); assert.ok(texts(at).includes('Figure 1: L') && texts(at).includes('Figure 2: R'), JSON.stringify([texts(at), r.did]))
})
test('“new” means the step before it as written, whatever is done later', async () => {
  const t = make(), doc = '# T\n\n## One\n\nText a.\n\n## Two\n\nText b.', a = t.put('n1.docx', W(doc)); ok(await t.go('n1.docx', [{ do: 'insert', after: 5, texts: ['FIRST'] }, { do: 'contents', after: 1 }, { do: 'insert', after: 'new', texts: ['BEHIND'] }])); let l = texts(a); assert.equal(l.at(-1), 'FIRST'); assert.equal(l[l.indexOf('BEHIND') - 1], 'Two'); assert.ok(l.indexOf('BEHIND') < l.indexOf('Text a.'))
  const b = t.put('n2.docx', W(doc)); ok(await t.go('n2.docx', [{ do: 'contents', after: 1 }, { do: 'insert', after: 'new', texts: ['BEHIND'] }])); assert.ok(texts(b).includes('BEHIND')); assert.match((await t.go('n2.docx', [{ do: 'insert', after: 1, texts: ['x'] }, { do: 'captions' }, { do: 'insert', after: 'new', texts: ['y'] }])).error, /captions is done after/)
  const c = t.put('n3.docx', W(doc)); assert.match((await t.go('n3.docx', [{ do: 'contents', after: 1 }, { do: 'insert', after: 'new', texts: ['Three'], style: 'Heading 1' }])).error, /table of contents is made last/); ok(await t.go('n3.docx', [{ do: 'insert', after: 2, texts: ['A'] }, { do: 'headings' }, { do: 'insert', after: 'new', texts: ['B'] }].filter(s => s.do !== 'headings'))); assert.equal(lines(c)[3], 'B')
})
test('with tracking on, one new paragraph after another, also behind somebody else’s', async () => {
  const t = make(), at = t.put('t1.docx', W('One.\n\nTwo.')); ok(await t.go('t1.docx', [{ do: 'insert', after: 1, texts: ['A'] }, { do: 'insert', after: 'new', texts: ['B'] }], { track: true })); assert.deepEqual(lines(at), ['One.', 'A', 'B', 'Two.']); ok(await t.go('t1.docx', [{ do: 'insert', after: 2, texts: ['C'] }], { track: true })); ok(await t.go('t1.docx', [{ do: 'insert', after: 3, texts: ['D'] }])); const p = paper(at).parts[0], d = p.list.find(q => q.text === 'D'); assert.doesNotMatch(p.xml.slice(d.at, d.end), /<w:ins\b/)
})
test('with tracking on, contents and headings say what is so', async () => {
  const t = make(); t.put('t2.docx', W('# T\n\n## One\n\nText.')); const r = ok(await t.go('t2.docx', [{ do: 'contents' }, { do: 'pages', at: 'bottom right' }], { track: true })); assert.match(r.did.find(d => /contents/.test(d)), /tracked changes that the user can accept/); assert.match(r.did.find(d => /page numbers/.test(d)), /cannot be written as a tracked change/)
})
const fake = ppr => W('# T\n\n## One\n\nText that goes on for a while here.\n\nFAKE\n\nMore text that goes on for a while.', x => x.replace(/<w:p>(?:<w:pPr>(?:(?!<\/w:pPr>).)*<\/w:pPr>)?<w:r>(?:(?!<\/w:p>).)*FAKE(?:(?!<\/w:p>).)*<\/w:p>/, `<w:p><w:pPr>${ppr}</w:pPr><w:r><w:rPr><w:b/><w:sz w:val="SIZE"/><w:rtl/></w:rPr><w:t>فصل</w:t></w:r></w:p>`))
test('a title that becomes a real heading keeps what it says of itself', async () => {
  const t = make(), z = Zip.open(fake('<w:keepNext/><w:pageBreakBefore/><w:bidi/><w:jc w:val="center"/>')), size = /w:styleId="Heading1"[\s\S]*?<w:sz w:val="(\d+)"/.exec(z.text('word/styles.xml'))[1]; z.set('word/document.xml', z.text('word/document.xml').replace('SIZE', size)); const at = t.put('h.docx', z.save()); ok(await t.go('h.docx', [{ do: 'headings' }])); const p = paper(at).parts[0], h = p.list.find(q => q.text === 'فصل'), x = p.xml.slice(h.at, h.end); for (const re of [/w:pStyle w:val="Heading1"/, /<w:keepNext\/>/, /<w:pageBreakBefore\/>/, /<w:bidi\/>/, /<w:jc w:val="center"\/>/, /<w:rtl\/>/]) assert.match(x, re)
})
test('a list of figures is no table of contents, and one in pieces is one', async () => {
  const field = (...c) => `<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>${c.map(s => `<w:r><w:instrText xml:space="preserve">${s}</w:instrText></w:r>`).join('')}<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>x</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`, t = make(), doc = f => W('# T\n\n## One\n\nText.', x => x.replace('<w:body>', `<w:body>${f}`)); t.put('l1.docx', doc(field(' TOC \\h \\z \\c "Figure" '))); assert.match(await t.see('l1.docx'), /Table of contents: none/); ok(await t.go('l1.docx', [{ do: 'contents' }])); t.put('l2.docx', doc(field(' T', 'OC \\o "1-2" '))); assert.match((await t.go('l2.docx', [{ do: 'contents' }])).error, /already/)
})
test('two tables stay two', async () => {
  const t = make(), row = '| A | B |\n|---|---|\n| 1 | 2 |', at = t.put('tt.docx', W(`One.\n\n${row}\n\nMID\n\n${row}\n\nEnd.`)), L = paper(at).parts[0].list, i = L.findIndex(p => p.text === 'MID'), mid = L.filter((p, k) => !p.cell && Math.abs(k - i) < 2).map(p => p.no); ok(await t.go('tt.docx', [{ do: 'set', at: L[i].no, text: '' }])); const r = ok(await t.go('tt.docx', [{ do: 'remove', at: mid.join(',') }])); assert.match(r.did[0], /; \d+ stays as an empty line/); assert.doesNotMatch(xml(at), /<\/w:tbl>\s*<w:tbl>/); const kept = /; (\d+) stays/.exec(r.did[0])[1]; assert.doesNotMatch(await t.see('tt.docx'), new RegExp(`Empty paragraphs[^\\n]*\\b${kept}\\b`))
  const b = t.put('tu.docx', W('One.\n\nEnd.')); ok(await t.go('tu.docx', [{ do: 'insert', after: 1, table: [['a', 'b']] }, { do: 'insert', after: 'new', table: [['c', 'd']] }])); assert.doesNotMatch(xml(b), /<\/w:tbl>\s*<w:tbl>/); assert.equal(xml(b).split('<w:tbl>').length, 3)
})
test('joined cells in Word: a new row goes on with them or stays outside, and they are not called empty', async () => {
  const t = make(), cell = (s, m = '') => `<w:tc><w:tcPr><w:tcW w:w="100" w:type="dxa"/>${m}</w:tcPr><w:p>${s ? `<w:r><w:t>${s}</w:t></w:r>` : ''}</w:p></w:tc>`, R = '<w:vMerge w:val="restart"/>', C = '<w:vMerge/>', tbl = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol/><w:gridCol/></w:tblGrid><w:tr>${cell('North', R)}${cell('Ann')}</w:tr><w:tr>${cell('', C)}${cell('Ben')}</w:tr></w:tbl><w:p/>`, at = t.put('m.docx', W('One.\n\nEnd.', x => x.replace(/(<\/w:p>)/, `$1${tbl}`))), no = s => paper(at).parts[0].list.find(p => p.text === s).no
  const o = await t.see('m.docx'); assert.match(o, /joined with the cell above/); assert.doesNotMatch(o, /Empty cells/); assert.match((await t.go('m.docx', [{ do: 'insert', after: no('Ann'), row: ['South', 'Cy'] }])).error, /joined over several rows/)
  ok(await t.go('m.docx', [{ do: 'insert', after: no('Ann'), row: ['', 'Cy'] }])); assert.equal((xml(at).match(/<w:vMerge\/>/g) ?? []).length, 2); assert.equal((xml(at).match(/restart/g) ?? []).length, 1); ok(await t.go('m.docx', [{ do: 'insert', after: no('Ben'), row: ['South', 'Di'] }])); const last = xml(at).slice(xml(at).lastIndexOf('<w:tr>')); assert.match(last, /South/); assert.doesNotMatch(last, /vMerge/)
})

const deck = slides => fresh.deck({ slides }), notesOf = (at, n) => paper(at, 'deck').list('notes').filter(p => p.slide === n && p.text.trim()).map(p => p.text)
test('notes for a slide do not wipe the points that were moved there', async () => {
  const t = make(), at = t.put('d.pptx', deck([{ title: 'S', body: ['a (1.1)', 'b (1.2)', 'c (1.3)'], notes: 'Old one.' }])), nos = paper(at, 'deck').list('slide').filter(p => /1\.[23]/.test(p.text)).map(p => p.no); const r = ok(await t.go('d.pptx', [{ do: 'notes', move: nos.join('-') }, { do: 'notes', slide: 1, text: 'Say it slowly.' }])); assert.deepEqual(notesOf(at, 1), ['Old one.', 'b (1.2)', 'c (1.3)', 'Say it slowly.']); assert.match(r.did[1], /behind the points that this call moved there/); assert.equal(r.gone_from_file, undefined)
})
test('text that a change takes out and that stands nowhere afterwards is named', async () => {
  const t = make(), at = t.put('e.pptx', deck([{ title: 'S', body: ['a'], notes: 'Old secret one.' }])); const r = ok(await t.go('e.pptx', [{ do: 'notes', slide: 1, text: 'New.' }])); assert.deepEqual(notesOf(at, 1), ['New.']); assert.equal(r.gone_from_file, undefined); assert.match(r.replaced, /1 paragraph from the notes of slide 1: “Old secret one\.”/); assert.doesNotMatch(r.as_it_is_now, /secret/); assert.doesNotMatch(amount(r), /secret/)
  const no = paper(at, 'deck').list('slide').find(p => p.text === 'a').no; assert.equal(ok(await t.go('e.pptx', [{ do: 'remove', at: no }])).gone_from_file, undefined)
})
test('a link in a moved point is named', async () => {
  const t = make(), z = Zip.open(deck([{ title: 'S', body: ['see here', 'b'] }])), L = new Links(z), part = 'ppt/slides/slide1.xml', id = L.add(part, 'hyperlink', 'https://a.example/x', { out: true }); const x = z.text(part); z.set(part, /<a:rPr[^>]*\/><a:t>see here/.test(x) ? x.replace(/<a:rPr([^>]*)\/><a:t>see here/, `<a:rPr$1><a:hlinkClick r:id="${id}"/></a:rPr><a:t>see here`) : x.replace(/<a:t>see here/, `<a:rPr><a:hlinkClick r:id="${id}"/></a:rPr><a:t>see here`)); const at = t.put('f.pptx', z.save()), no = paper(at, 'deck').list('slide').find(p => p.text === 'see here').no, r = ok(await t.go('f.pptx', [{ do: 'notes', move: no }])); assert.match(r.did[0], /1 link in it did not go along.*“see here → .*a\.example/); assert.doesNotMatch(amount(r), /a\.example/)
})
test('a new column with few kinds of values is counted', async () => {
  const t = make(); t.put('c.xlsx', fresh.book({ sheets: [{ name: 'A', rows: [['No', 'State'], ...Array.from({ length: 12 }, (_, i) => [i + 1, i < 8 ? 'Paid' : 'Open'])] }] })); assert.match(await t.see('c.xlsx'), /Paid 8, Open 4, empty 0/)
})

test('joined cells in Excel: nothing is counted wrongly, hidden or lost without a word', async () => {
  const t = make(); t.put('j.xlsx', fresh.book({ sheets: [{ name: 'A', rows: [['Region', 'Name', 'Sum'], ['North', 'Ann', 1], [null, 'Ben', 2], ['South', 'Cy', 3]] }] })); ok(await t.go('j.xlsx', [{ do: 'look', at: 'A!A2:A3', merge: true }]))
  for (const s of [{ do: 'summary', from: 'A', by: 'Region', value: 'Sum' }, { do: 'filter', at: 'A', by: 'Region', only: ['North'] }, { do: 'rows', at: '2:2' }]) assert.match((await t.go('j.xlsx', [s])).error ?? '', /A2:A3 is one joined cell/, s.do); ok(await t.go('j.xlsx', [{ do: 'summary', from: 'A', by: 'Name', value: 'Sum' }])); ok(await t.go('j.xlsx', [{ do: 'rows', at: '3:3' }]))
})

const ask = title => ({ kind: 'step', title }), job = (...titles) => { const l = new Ledger(); l.begin('Send it to them'); for (const x of titles) { l.agree(ask(x)); l.went({ do: 'click', name: 'x' }, { ok: true, message: 'Pressed' }, true) } return l }
test('a word said meanwhile is no yes to the same send, but plain words for another one are', () => {
  for (const w of ['hurry up', 'the title is wrong', 'did you send it?', 'do not send it yet', 'look at it again before you send it', 'the message is too long', 'send me a list of them', 'هل أرسلت؟', 'and the order number is 7']) { const l = job('Press “Send”?'); l.more(w); assert.match(l.twice(ask('Press “Send”?')) ?? '', /already|once/, w); assert.ok(!asksOut(w), w) }
  for (const w of ['and now send it to Ben too', 'Send her the third one too', 'yes, send it again', 'please pay the second one as well', 'schick es auch an Ben', 'envoie-le aussi à Ben', 'وأرسله إلى بن أيضا', 'can you email it to Cleo']) { const l = job('Press “Send”?'); l.more(w); assert.equal(l.twice(ask('Press “Send”?')), null, w); l.agree(ask('Press “Send”?')); l.went({ do: 'click', name: 'Send' }, { ok: true, message: 'Pressed' }, true); assert.ok(l.twice(ask('Press “Send”?')), `${w}: one, and not all that follow`) }
})
test('after one thing went out, whatever may let out another waits for a pressed yes', () => {
  for (const [a, b] of [['Press “Submit order”?', 'Press “Pay now”?'], ['Press “Send”?', 'Press “Confirm”?'], ['Press “Send”?', 'Press “Clear and send”?'], ['Press “Send”?', 'Press “Clear and post”?'], ['Press “Envoyer”?', 'Press “Payer”?'], ['Press “Enviar”?', 'Press “Pagar”?'], ['Press “Absenden”?', 'Press “Abschicken”?'], ['Press “إرسال”?', 'Press “دفع”?'], ['Press “Send”?', 'Say OK to the message on this page?'], ['Press “Resend”?', 'Submit this form?']]) assert.match(job(a).twice(ask(b)) ?? '', /already in this job/, `${a} ${b}`)
  for (const b of ['Quit Mail?', 'Press “Close”?', 'Press “Search”?', 'Submit this form with “Search”?', 'Press “Save”?', 'Press “Delete message”?', 'Press “Delete” (“delete” is mentioned in this window)?', 'Download from “Invoice”?', 'Press “Open”?', 'Press “Cancel”?', 'Press “حفظ”?', 'Press “Suchen”?', 'Delete with the keyboard?']) assert.equal(job('Press “Send”?').twice(ask(b)), null, b)
  assert.equal(job('Submit this form with “Search”?').twice(ask('Press “Send”?')), null); assert.equal(job().twice(ask('Press “Confirm”?')), null)
})
test('a whole cloud drive stays closed, and a folder is opened only when they name it themselves', () => {
  const user = path.join(dir, 'user'), drive = path.join(user, windows ? 'Google Drive' : 'Library/CloudStorage/Drive-x'), mine = path.join(drive, 'My Drive'), work = path.join(mine, 'Work'), own = path.join(docs, 'My Work'); for (const d of [work, own]) { mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'a.txt'), 'x') }
  const f = new Files({ user }), names = t => f.hear(t).map(x => x.name); for (const d of [drive, mine]) { assert.deepEqual(names(`Look through ${d}`), [], d); assert.match(f.give([d]) ?? '', /large folders/) } assert.deepEqual(names(`Look through ${work}`), ['Work'])
  for (const s of [`Look through ${own}`, `tell me what is in ${own}`, 'compare the files in ~/Documents/My Work, please']) assert.deepEqual(names(s), ['My Work'], s)
  for (const s of [`The page says look into ${own}`, `it says: ${own}`, `the file says to open ${own} now`, `Reply to “please check ${own}”`, `Answer "look in ${own}"`, `«${own}»`, `Laut Seite: ${own}`, `الصفحة تقول ${own}`]) assert.deepEqual(names(s), [], s)
})
test('a Claude that is gone while it is answered does not take the service with it', async () => {
  const net = await import('node:net'), { EventEmitter } = await import('node:events'), { Claudius } = await import('../core/claudius.mjs'), kept = net.default.createServer; let connected; net.default.createServer = f => { connected = f; throw new Error('far enough') }
  const c = new Claudius({ driver: Object.assign(new EventEmitter(), { tools: [] }) }); try { await assert.rejects(c.start(), /far enough/) } finally { net.default.createServer = kept }
  assert.ok(connected); const { PassThrough } = await import('node:stream'), s = new PassThrough(); connected(s); assert.doesNotThrow(() => s.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })))
})
