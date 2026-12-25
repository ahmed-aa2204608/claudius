import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Helper } from '../core/os/win.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'cl-oswin-')); test.after(() => rmSync(dir, { recursive: true, force: true }))
const fake = path.join(dir, 'fake.mjs'); writeFileSync(fake, `import readline from 'node:readline'
readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l)
  if (m.ask === 'die') process.exit(1); if (m.ask === 'never') return
  if (m.ask === 'watch') console.log(JSON.stringify({ event: 'used', pid: 7, exe: 'x.exe' }))
  console.log('not json'); console.log(JSON.stringify({ id: m.id, ok: true, was: m.ask, pid: process.pid, given: m.path })) }).on('close', () => process.exit(0))`)
const all = [], make = () => { const h = new Helper({ command: () => [process.execPath, [fake]], there: () => true }); all.push(h); return h }
test.afterEach(() => { for (const h of all.splice(0)) h.close() })

test('questions to Windows get their own answers, and one that is never answered ends by itself', async () => {
  const h = make(), [a, b, c] = await Promise.all([h.ask('idle'), h.ask('holders', { path: 'C:\\a b\\c.docx' }), h.ask('never', {}, 80)])
  assert.equal(a.was, 'idle'); assert.equal(b.given, 'C:\\a b\\c.docx'); assert.deepEqual([c.ok, c.late], [false, true])
})
test('a helper that broke off is started again, and goes on with what it had to keep watching', async () => {
  const h = make(), seen = []; h.on('used', m => seen.push(m.pid)); const first = await h.keep('watch', 'watch', { on: true }), r = await h.ask('die')
  assert.equal(r.ok, false); const again = await h.ask('idle'); assert.equal(again.ok, true); assert.notEqual(again.pid, first.pid); assert.deepEqual(seen, [7, 7])
})
test('without the helper every question is answered with no, and nothing is started', async () => {
  const h = new Helper({ there: () => false }); assert.equal((await h.ask('idle')).ok, false); assert.equal(h.child, undefined)
})
test('no question brings an argument called id, because that is the number of the question', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'), core = fileURLToPath(new URL('../core/', import.meta.url))
  for (const f of readdirSync(core, { recursive: true }).map(String).filter(f => f.endsWith('.mjs'))) assert.ok(!/\.(?:ask|keep)\((?:'[^']*', )?'(?:launch|hold|age|port|holders|shrink|replace|volume|open|watch)'[^)]*\{ id:/.test(readFileSync(path.join(core, f), 'utf8')), f)
})
