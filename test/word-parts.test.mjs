// What a long file has beside its words, and how it stands after a change: headings, contents, captions, tables at the end, points
// that move into the notes. And the check at the end of a job goes by the file, not by what is said of it.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { png } from './papers.mjs'
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-parts-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Paper } = await import('../core/paper.mjs'), { Zip } = await import('../core/zip.mjs'), { Links } = await import('../core/parts.mjs'), { Ledger } = await import('../core/persist.mjs'), fresh = await import('../core/fresh.mjs')
const make = one => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: one ?? (async () => { throw new Error('Claude was asked') }) }); return { files, put: (n, b) => { const at = path.join(docs, n); writeFileSync(at, b); files.give([at]); return at }, go: (file, steps) => change.call('change_file', { file, steps }), see: file => change.call('outline_file', { file }).then(r => r.outline) } }
const paper = (at, kind = 'word') => new Paper(readFileSync(at), kind), lines = at => paper(at).parts[0].list.map(p => p.text)
const LONG = 'The boat was painted and the rope was mended, and nobody could say who had done it. '.repeat(3).trim()
// Titles that only look like headings: bold and as large as the real ones.
const report = () => { const z = Zip.open(fresh.word({ text: `# The year\n\n## One\n\n${LONG}\n\nFAKE Two\n\n${LONG}\n\n## Three\n\n${LONG}\n\n| Place | Cost |\n|---|---|\n| Mill | 4 |\n| Total |  |\n\n${LONG}` })), x = z.text('word/document.xml'), st = z.text('word/styles.xml'), size = /w:styleId="Heading1"[\s\S]*?<w:sz w:val="(\d+)"/.exec(st)[1]; z.set('word/document.xml', x.replace(/<w:r>(?:<w:rPr>[\s\S]*?<\/w:rPr>)?(<w:t[^>]*>)FAKE Two/, `<w:r><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr>$1Two`)); return z.save() }
const footnoted = b => { const z = Zip.open(b), L = new Links(z), W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', f = L.put('word/footnotes.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ${W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote></w:footnotes>`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml'); L.add(L.main(), 'footnotes', f); return z.save() }

test('nothing is put into the footnotes or the footer by a number that is one too high', async () => {
  const { put, go } = make(), at = put('a.docx', footnoted(fresh.word({ text: 'One.\n\nTwo.' }))), old = readFileSync(at), table = [['Who', 'What'], ['Ann', 'paint']]
  const r = await go('a.docx', [{ do: 'insert', after: 2, texts: ['Decisions'] }, { do: 'insert', after: 3, table }]); assert.match(r.error, /footnotes, not in the text.*last paragraph of the text is 2.*"new"/); assert.ok(readFileSync(at).equals(old))
  const s = await go('a.docx', [{ do: 'insert', after: 2, texts: ['Decisions'] }, { do: 'insert', after: 'new', table }, { do: 'insert', after: 'new', texts: ['End.'] }]); assert.ok(!s.error, s.error); assert.deepEqual(lines(at).filter(Boolean), ['One.', 'Two.', 'Decisions', 'Who', 'What', 'Ann', 'paint', 'End.']); assert.match(s.as_it_is_now, /Table 1, .*2 rows: first Who \| What; last Ann \| paint/)
  const u = await go('a.docx', [{ do: 'insert', after: 1, texts: ['Head'], table }]); assert.match(u.did[0], /1 new paragraph and a new table behind paragraph 1/); assert.equal(lines(at)[1], 'Head'); assert.equal(lines(at)[2], 'Who')
})
test('behind a table at the very end a paragraph can still be taken out', async () => {
  const { put, go } = make(), at = put('b.docx', fresh.word({ text: 'One.\n\nTwo.\n\nThree.' })); const r = await go('b.docx', [{ do: 'insert', after: 3, table: [['A', 'B'], ['1', '2']] }, { do: 'remove', at: 2 }]); assert.ok(!r.error, r.error); assert.deepEqual(lines(at), ['One.', 'Three.', 'A', 'B', '1', '2', ''])
})
test('edit takes out a paragraph it has emptied, and does not pretend to make a table', async () => {
  const { put, go } = make(async ({ text }) => ({ text: [...text.matchAll(/^(\d+)\| (Internal.*)$/gm)].map(m => `${m[1]}|${m[2]}|`).join('\n') || '-' })), at = put('c.docx', fresh.word({ text: 'One.\n\nInternal: hush.\n\nThree.' }))
  assert.match((await go('c.docx', [{ do: 'edit', task: 'At the very end add a heading Decisions and then a table with who and what.' }])).error, /cannot put in.*insert/s); const r = await go('c.docx', [{ do: 'edit', task: 'Delete the paragraphs marked Internal. Add a full stop where one is missing.' }]); assert.ok(!r.error, r.error); assert.deepEqual(lines(at), ['One.', 'Three.']); assert.match(r.did[0], /1 paragraph with nothing left in it taken out/)
})
test('titles that only look like headings are told and made real, with contents, captions and an empty cell', async () => {
  const { files, put, go, see } = make(), at = put('d.docx', report()); png(path.join(docs, 'p.png'), 40, 30); files.give([path.join(docs, 'p.png')]); let o = await see('d.docx'); assert.match(o, /Only look like headings[^\n]*Two/); assert.match(o, /Table of contents: none/); const cell = /Empty cells: \[(\d+)\] in the row “Total”/.exec(o)?.[1]; assert.ok(cell, o)
  const l = paper(at).parts[0].list, body = l.filter(p => p.text === LONG).map(p => p.no); let r = await go('d.docx', [{ do: 'contents' }, { do: 'headings' }, { do: 'set', at: cell, text: '4' }, { do: 'picture', picture: 'p.png', after: body[0], caption: 'Figure 7: Boat' }, { do: 'picture', picture: 'p.png', after: body[1] }, { do: 'captions', texts: ['Boat', 'Rope'] }]); assert.ok(!r.error, r.error)
  assert.match(r.as_it_is_now, /a real one/); assert.match(r.as_it_is_now, /“Figure 1: Boat”.*“Figure 2: Rope”/); assert.ok(!/Only look like headings|Empty cells/.test(r.as_it_is_now), r.as_it_is_now)
  const x = paper(at).parts[0].xml, toc = x.slice(x.indexOf('TOC \\o'), x.indexOf('fldCharType="end"')); for (const t of ['One', 'Two', 'Three']) assert.ok(toc.includes(`>${t}<`), t); assert.match((await go('d.docx', [{ do: 'contents' }])).error, /already/)
})
test('points go into the notes letter for letter, behind what stands there', async () => {
  const { put, go } = make(), at = put('e.pptx', fresh.deck({ slides: [{ title: 'S' }, { title: 'T', body: ['a (1.1)', '**b** & - c (1.2)'.replaceAll('*', ''), 'd (1.3)'], notes: 'Old one.' }] })), p = paper(at, 'deck'), n = p.list('slide').filter(q => /\(1\.[23]\)/.test(q.text)).map(q => q.no)
  const r = await go('e.pptx', [{ do: 'notes', move: `${n[0]}-${n[1]}`, text: 'New one.' }]); assert.ok(!r.error, r.error); const q = paper(at, 'deck'); assert.deepEqual(q.list('notes').map(k => k.text).filter(Boolean), ['Old one.', 'b & - c (1.2)', 'd (1.3)', 'New one.']); assert.ok(!q.list('slide').some(k => /\(1\.[23]\)/.test(k.text))); assert.match(r.as_it_is_now, /2\. T: 1 line, notes of/)
})
test('the check at the end reads the finished file, and nobody is asked to look at it once more', () => {
  const BIG = 'Put this report right for me: all chapter titles should be real headings, it needs a table of contents at the front, page numbers at the bottom, and a caption under every picture.', job = () => { const l = new Ledger(); l.begin(BIG); return l }, did = { file: 'R.docx', status: 'done', written: true, did: ['5 titles made real headings'] }
  const l = job(); l.took('change_file', { file: 'f1', steps: [{ do: 'headings' }] }, { ...did, as_it_is_now: 'Table of contents: none' }); const v = l.verdict({ said: 'All is done.' }); assert.ok(!v.review && v.judge, JSON.stringify(v)); assert.match(v.judge, /THE FILE AS IT IS NOW[^\n]*R\.docx[^\n]*\nTable of contents: none/); assert.ok(!JSON.stringify([l.tries, l.did]).includes('Table of contents'))
  l.took('change_file', { file: 'f1', steps: [{ do: 'contents' }] }, { ...did, as_it_is_now: 'Table of contents: a real one' }); const w = l.verdict({ said: 'Now it is done.' }); assert.ok(!/contents: none/.test(w.judge) && /a real one/.test(w.judge))
  const k = job(); k.took('change_file', { file: 'f1', steps: [{ do: 'headings' }] }, did); assert.ok(k.verdict({ said: 'All is done.' }).review, 'without that look one is asked for, as before')
})
test('what is left of an old name is told with its places', async () => {
  const { put, go } = make(), at = put('f.docx', fresh.word({ text: 'Smith Tools sells ropes.\n\nEverybody at Smith knows this.\n\nCome to Smith Street 4.' }))
  const r = await go('f.docx', [{ do: 'swap', words: [{ from: 'Smith Tools', to: 'Miller Tools' }] }]); assert.match(r.as_it_is_now, /still stand.*“Smith knows” 1 time.*“Smith Street” 1 time/); assert.ok(!/still stand/.test((await go('f.docx', [{ do: 'swap', words: [{ from: 'ropes', to: 'nets' }] }])).as_it_is_now)); assert.equal(lines(at)[0], 'Miller Tools sells nets.')
})
test('a part that is not ticked off is no reason to be sent back when the file shows it', () => {
  const l = new Ledger(); l.begin('Put this report right for me: all chapter titles should be real headings, it needs a table of contents at the front, page numbers at the bottom, and a caption under every picture.'); assert.ok(!l.proven('All is done.'))
  l.took('change_file', { file: 'f1', steps: [{ do: 'headings' }] }, { file: 'R.docx', status: 'done', written: true, did: ['x'], as_it_is_now: 'y' }); assert.ok(l.proven('All is done.')); assert.ok(!l.proven('All but the captions is done. I could not do those.')); assert.ok(!l.proven('-')); l.took('change_file', { file: 'f1', undo: true }, { file: 'R.docx', status: 'done', written: true, outcome: 'back' }); assert.ok(!l.proven('All is done.'))
})
test('what was only tried is not asked again for the real run, and an answer is not kept after that', async () => {
  let asked = 0; const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async () => { asked++; return { text: '1|red|blue' } } }), at = path.join(docs, 'g.docx'); writeFileSync(at, fresh.word({ text: 'A red boat.\n\nEnd.' })); files.give([at])
  const steps = [{ do: 'edit', task: 'Make the boat blue.' }], t = await change.call('change_file', { file: 'g.docx', steps, try: true }), n = asked; assert.ok(!t.error, t.error); assert.ok(n > 0); assert.equal(lines(at)[0], 'A red boat.')
  const r = await change.call('change_file', { file: 'g.docx', steps: [...steps, { do: 'insert', after: 2, texts: ['More.'] }] }); assert.ok(!r.error, r.error); assert.equal(asked, n); assert.deepEqual(lines(at), ['A blue boat.', 'End.', 'More.'])
  await change.call('change_file', { file: 'g.docx', undo: true }); await change.call('change_file', { file: 'g.docx', steps: [...steps, { do: 'insert', after: 1, texts: ['Other.'] }] }); assert.ok(asked > n)
})
