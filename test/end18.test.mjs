// What the long tasks with the real Claude found at the very end, each with what went wrong before it.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { png } from './papers.mjs'
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-end-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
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

// Stands in for Claude in an edit: each line “number|old|new” by a rule over the paragraphs it is given.
const editing = rule => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async j => ({ text: [...String(j.text).matchAll(/^\D{0,3}(\d+)\D{1,3}(.*)$/gm)].flatMap(m => rule(m[2]).map(([a, b]) => `${m[1]}|${a}|${b}`)).join('\n') }) }); return { files, put: (n, b) => { const at = path.join(docs, n); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps) => change.call('change_file', { file, steps }, () => true) } }

const LONG = 'Change the shop name Fennmark Tools to Alderway Tools everywhere in the handbook, also at the top and bottom of the pages and in the footnotes, and put in all the new prices from the list.'
const parts = at => { const z = Zip.open(readFileSync(at)), L = new Links(z), ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', p = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`, T = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
  for (const [kind, xml] of [['header', `<w:hdr ${ns}>${p('Alderway Tools handbook')}</w:hdr>`], ['footer', `<w:ftr ${ns}>${p('Call 0555 0188')}</w:ftr>`], ['footnotes', `<w:footnotes ${ns}>${[1, 2, 3].map(n => `<w:footnote w:id="${n}">${p(`Note ${n} on ropes`)}</w:footnote>`).join('')}</w:footnotes>`]]) L.add('word/document.xml', kind, L.put(`word/${kind}1.xml`, `<?xml version="1.0"?>${xml}`, `${T}${kind}+xml`)); writeFileSync(at, z.save()) }
test('M: the finished file shows the top and bottom of its pages and its footnotes', async () => {
  const t = make(), at = t.put('m1.docx', W('One.\n\nTwo.')); parts(at); const r = ok(await t.go('m1.docx', [{ do: 'set', at: 1, text: 'First.' }])); assert.match(r.as_it_is_now, /header\): “Alderway Tools handbook”/); assert.match(r.as_it_is_now, /footer\): “Call 0555 0188”/); assert.match(r.as_it_is_now, /3 footnotes: “Note 1 on ropes”, “Note 2/)
})
test('M: a source is named as such, and the check does not send back for the same or for what is only not confirmed', () => {
  const l = new Ledger(), read = f => l.took('read_file', { file: 'f2' }, { file: f, text: 'x' }), wrote = f => l.took('change_file', { file: 'f1', steps: [{ do: 'set' }] }, { file: f, status: 'done', written: true, did: ['x'], as_it_is_now: 'y' }); l.begin(LONG); read('Prices 2027.xlsx'); assert.doesNotMatch(l.facts('x'), /ONLY READ/, 'nothing was changed yet, so nothing is excused'); read('Handbook.docx'); wrote('Handbook.docx'); assert.match(l.facts('x'), /ONLY READ, NOT CHANGED: Prices 2027\.xlsx\. /)
  const said = 'All is changed. I did not see a separate footer, so please check it once.'; l.heard(said); l.verdict({ said }); for (const w of ['the header and footer text, and whether Prices 2027.xlsx matches the new list, were not confirmed', 'confirmation of the header and footer', 'header text not verified']) assert.equal(l.back('GO', w), null, w)
  assert.ok(l.back('GO', 'the prices in the chapters')?.send); l.heard(said); assert.equal(l.back('GO', 'prices inside the chapters'), null, 'the same once more'); assert.ok(l.back('GO', 'three captions missing, header not confirmed')?.send, 'a real gap beside it'); wrote('Handbook.docx'); assert.ok(l.back('GO', 'prices in chapters 4 and 5')?.send, 'after work on it what is left may be named')
})
test('N: an old price that still stands in the text with the name of its row is told', async () => {
  const t = make(), at = t.put('n.docx', W('| Item | Price |\n|---|---|\n| Life jacket | 64 |\n| Rope | 12 |\n| 77 | 9 |\n\nLife jacket: one costs 64 euros in the shop.\n\nThe life jacket weighs 640 grams.\n\nWe have 64 boats.\n\nRope is 12.50 a piece.\n\nRoom 77 has 9 beds.')), no = s => paper(at).parts[0].list.find(p => p.text === s).no
  const r = ok(await t.go('n.docx', [['64', '71'], ['12', '15'], ['9', '8']].map(([a, b]) => ({ do: 'set', at: no(a), text: b })))), n = no('Life jacket: one costs 64 euros in the shop.'), open = r.as_it_is_now.split('\n').filter(l => /^OPEN until/.test(l)); assert.equal(open.length, 1); assert.match(open[0], new RegExp(`old value 64 of Life jacket still stands in paragraph ${n}: “Life jacket: one costs 64 euros`)); assert.equal(open[0].match(/old value/g).length, 1)
  const q = ok(await t.go('n.docx', [{ do: 'set', at: n, text: 'Life jacket: one costs 71 euros in the shop.' }, { do: 'set', at: no('71'), text: '72' }])); assert.match(q.as_it_is_now, /old value 71 of Life jacket/)
  const { oldValues } = await import('../core/proof.mjs'), doc = { list: () => Array.from({ length: 20 }, (_, i) => ({ text: `A rope ${i} costs 12.`, where: 'body', no: i })) }; const s = oldValues(doc, [{ name: 'Rope', was: '12.00', now: '15' }]); assert.equal(s.match(/old value/g).length, 12); assert.match(s, /and 8 more/); assert.equal(oldValues(doc, [{ name: 'Rope', was: '12.00', now: '12' }]), '')
})

test('a no holds until they ask again themselves, and what went out before stays known', () => {
  const l = new Ledger(); l.begin('Press Send message'); const q = { kind: 'step', title: 'Send this with “Send message”?' }
  l.no(q); assert.equal(l.settled(q), true); l.anew(); assert.equal(l.settled(q), false)
  l.acts.push({ title: q.title }); l.no(q); l.anew(); assert.ok(l.twice(q), 'what went out before is still told, and waits for a pressed yes')
})
