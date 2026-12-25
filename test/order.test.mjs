// Every tool counts the slides in the order of the presentation, never by the names of the files in the archive.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-order-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Zip } = await import('../core/zip.mjs'), fresh = await import('../core/fresh.mjs')
const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '' }), at = path.join(docs, 'Order.pptx')
const pages = async () => { const l = []; for (let i = 1; ; i++) { const r = await files.call('read_file', { file: 'Order.pptx', pages: String(i) }); if (r.error) return l; l.push(r.text) } }, titles = async () => (await pages()).map(t => t.replace(/^\[page \d+\]\n/, '').replace(/^\(This slide is hidden\.\)\n/, '').split('\n')[0])
const seen = async () => [...(await change.call('outline_file', { file: 'Order.pptx' })).outline.matchAll(/^ {2}\[\d+\] (?:title|subtitle): (.*)$/gm)].map(m => m[1])

test('read, outline, change and find agree on the order after slides came and went', async () => {
  writeFileSync(at, fresh.deck({ slides: ['One', 'Two', 'Three', 'Four', 'Five'].map(t => ({ title: t, body: [`about ${t}`], notes: `say ${t}` })) })); files.give([at])
  const r = await change.call('change_file', { file: 'Order.pptx', steps: [{ do: 'slide', remove: 4 }, { do: 'slide', remove: 2 }, { do: 'slide', add: true, title: 'Last', body: ['the end'], notes: 'say Last' }] }); assert.ok(!r.error, r.error)
  assert.ok(Zip.open(readFileSync(at)).names.includes('ppt/slides/slide2.xml'), 'the name of a slide that is gone was used again'); const want = ['One', 'Three', 'Five', 'Last']; assert.deepEqual(await titles(), want); assert.deepEqual(await seen(), want)
  assert.match((await files.call('read_file', { file: 'Order.pptx', find: 'Last' })).places.join('\n'), /^page 4:/); assert.match((await pages())[3], /Notes: say Last/)
  await change.call('change_file', { file: 'Order.pptx', steps: [{ do: 'slide', move: 4, to: 1 }] }); assert.deepEqual(await titles(), ['Last', 'One', 'Three', 'Five']); assert.deepEqual(await seen(), await titles())
})
test('a hidden slide counts and is called hidden, everywhere alike', async () => {
  const z = Zip.open(readFileSync(at)); z.set('ppt/slides/slide1.xml', z.text('ppt/slides/slide1.xml').replace('<p:sld ', '<p:sld show="0" ')); writeFileSync(at, z.save())
  assert.deepEqual(await titles(), ['Last', 'One', 'Three', 'Five']); assert.match((await pages())[1], /This slide is hidden/); assert.match((await change.call('outline_file', { file: 'Order.pptx' })).outline, /Slide 2, hidden/); assert.match((await files.call('scan_files', { files: 'Order.pptx', find: 'about Three' })).in?.[0]?.places?.join('\n') ?? '', /Three/)
})
