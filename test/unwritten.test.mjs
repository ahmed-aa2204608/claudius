// A change that a file did not take is not forgotten when the next file takes its own. The calls come over the same line as those
// of Claude, and the files are real ones in a folder of this test.
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-unwritten-'))), user = path.join(dir, 'user'), docs = path.join(user, 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); after(() => rmSync(dir, { recursive: true, force: true })); for (const d of ['Documents', 'Desktop', 'Downloads']) mkdirSync(path.join(user, d), { recursive: true })
const { Claudius } = await import('../core/claudius.mjs'), { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs')

const nop = path.join(dir, 'nop'); writeFileSync(nop, `#!${process.execPath}\nprocess.stdin.resume().on('end', () => process.exit(0))\n`, { mode: 0o755 })
const running = [], lines = []; after(() => { for (const l of lines) l.destroy(); return Promise.all(running.map(a => a.close())) })
// The app with two or three small files, and the line on which Claude calls. seen: what the window of the app shows after a step.
const make = async (...names) => {
  const files = new Files({ user }), change = new Change({ files, look: async () => '' }), seen = { window: 'Calculator', controls: '' }
  for (const n of names) { writeFileSync(path.join(docs, n), 'old words\n'); files.give([path.join(docs, n)]) }
  const answer = { act: () => ({ status: 'done', now: { ...seen } }), web_act: () => ({ status: 'done', now: { page: 'Shop', controls: '' } }), open_app: () => ({ ...seen }) }
  const driver = Object.assign(new EventEmitter(), { tools: Object.keys(answer).map(name => ({ name, inputSchema: { properties: {} } })), call: async name => answer[name]() }), app = new Claudius({ driver, extras: [change], free: () => true, command: nop }), shown = []; app.on('closing', t => shown.push(t))
  await app.start(); running.push(app); const open = new Map(), line = net.connect(app.socketPath); let id = 0, rest = ''; await once(line, 'connect'); line.on('data', c => { rest += c; const l = rest.split('\n'); rest = l.pop(); for (const m of l.map(t => JSON.parse(t))) open.get(m.id)?.(m) }); line.write(`${JSON.stringify({ token: app.token })}\n`); lines.push(line)
  const call = (name, args) => new Promise((ok, no) => { open.set(++id, m => m.error ? no(new Error(m.error)) : ok(m.result)); line.write(`${JSON.stringify({ id, method: 'call', params: { name, arguments: args } })}\n`) })
  // no: a step that the file cannot take. same: one that changes nothing in it.
  return { app, call, seen, shown, good: file => call('change_file', { file, steps: [{ do: 'swap', words: [{ from: 'old', to: 'new' }] }] }), no: file => call('change_file', { file, steps: [{ do: 'set', at: 99, text: 'x' }] }), show: closing => call('act', { app: 'Notes', steps: [{ do: 'click', name: 'OK' }], closing }) }
}
const text = n => readFileSync(path.join(docs, n), 'utf8')

test('the second file takes its change, the first one did not: no “done” for both', async () => {
  const { call, good, no, show, shown, app } = await make('one.txt', 'two.txt'); assert.ok((await no('one.txt')).error); const r = await good('two.txt'); assert.equal(r.written, true); assert.equal(text('two.txt'), 'new words\n'); assert.equal(text('one.txt'), 'old words\n')
  assert.match(JSON.stringify(r), /one\.txt/, 'Claude is reminded of it with the next file'); await call('open_app', { app: 'Notes', closing: 'Both files are changed.' }); assert.equal(app.owes('-'), 'The change to “one.txt” was not made.')
  // Steps in another window: nobody knows what they did to that file, so that is what is said.
  const o = await show('Both files are changed.'); assert.deepEqual(shown, []); assert.match(o.closing, /“one\.txt”/); assert.match(app.owes('-'), /could not change “one\.txt” directly/)
})
test('one file alone that did not take its change: the sentence about it is not shown either', async () => {
  const { no, show, shown, app } = await make('one.txt'); await no('one.txt'); assert.match((await show('The file is changed.')).closing, /“one\.txt”/); assert.deepEqual(shown, []); assert.match(app.owes('-'), /“one\.txt”/)
})
test('made good after all, or tried again in the app itself: then the sentence is shown', async () => {
  const a = await make('one.txt', 'two.txt'); await a.no('one.txt'); await a.good('two.txt'); assert.doesNotMatch(JSON.stringify(await a.good('one.txt')), /two\.txt/); await a.show('Both files are changed.'); assert.deepEqual(a.shown, ['Both files are changed.'])
  const b = await make('one.txt', 'two.txt'); await b.no('one.txt'); await b.good('two.txt'); b.seen.window = 'one.txt – Edited'; await b.call('act', { app: 'Notes', steps: [{ do: 'click', name: 'Save' }] }); b.seen.window = 'Notes'; await b.show('Both files are changed.'); assert.deepEqual(b.shown, ['Both files are changed.'])
})
test('steps in the window of the other file, on a website, or that failed, do not make it good', async () => {
  for (const [name, window] of [['act', 'two.txt'], ['web_act', '']]) { const { good, no, call, seen, show, shown, app } = await make('one.txt', 'two.txt'); await no('one.txt'); await good('two.txt'); if (window) seen.window = window; await call(name, { app: 'Notes', steps: [{ do: 'click', name: 'OK' }] }); seen.window = 'Notes'; await show('Both files are changed.'); assert.deepEqual(shown, [], name); assert.match(app.owes('-'), /“one\.txt”/, name) }
})
test('two that did not take it are both named, a wrong name of a file is forgotten with the right one, and a new task starts clean', async () => {
  const { app, call, good, no, shown } = await make('one.txt', 'two.txt', 'three.txt'); await no('one.txt'); await no('two.txt'); await good('three.txt'); await call('open_app', { app: 'Notes' }); assert.equal(app.owes('-'), 'The changes to “one.txt” and “two.txt” were not made.')
  const b = await make('one.txt'); assert.ok((await b.good('onne.txt')).error); assert.equal((await b.good('one.txt')).written, true); await b.show('The file is changed.'); assert.deepEqual(b.shown, ['The file is changed.'])
  assert.ok(app.unwritten.size); app.session.say = () => {}; app.tell('Open my notes.'); assert.equal(app.unwritten.size, 0); assert.deepEqual(shown, [])
})
test('nothing was different in a file: that is said of a file that was never changed, not of one that has its change already', async () => {
  const a = await make('one.txt', 'two.txt'); const same = f => a.call('change_file', { file: f, steps: [{ do: 'set', at: 1, text: 'old words' }] }); const r = await same('one.txt'); assert.equal(r.status, 'done'); assert.ok(!r.written); await a.good('two.txt'); await a.show('Both files are changed.'); assert.deepEqual(a.shown, []); assert.match(a.app.owes('-'), /one\.txt/)
  const b = await make('one.txt', 'two.txt'), again = f => b.call('change_file', { file: f, steps: [{ do: 'set', at: 1, text: 'new words' }] }); await b.good('one.txt'); assert.ok(!(await again('one.txt')).written); await b.good('two.txt'); await b.show('Both files are changed.'); assert.deepEqual(b.shown, ['Both files are changed.'])
})
test('two files with one name in two folders are two files, and “Report 2” is not “Report”', async () => {
  const { AT, Unwritten } = await import('../core/unwritten.mjs'), u = new Unwritten(), r = (at, more) => Object.defineProperty({ file: path.basename(at), ...more }, AT, { value: at }), win = window => u.took('act', {}, { status: 'done', now: { window } })
  u.took('change_file', {}, r('/a/Report.docx', { error: 'no' })); u.took('change_file', {}, r('/b/Report.docx', { status: 'done', written: true })); assert.equal(u.size, 1); u.clear(); assert.equal(u.size, 0)
  u.took('change_file', {}, r('/a/Report.docx', { error: 'no' })); u.took('change_file', {}, r('/a/Report 2.docx', { status: 'done', written: true })); win('Report 2.docx'); assert.equal(u.size, 1); win('Reporting'); assert.equal(u.size, 1); win('Report — Edited'); assert.equal(u.size, 0)
  u.took('change_file', {}, r('/a/Report.docx', { error: 'no' })); u.took('act', {}, { status: 'done', now: { window: 'Find & Replace', otherWindows: ['Report.docx'] } }); assert.equal(u.size, 0, 'a small window in front of it')
  u.took('change_file', { try: true }, r('/a/Report.docx', { status: 'done' })); assert.equal(u.size, 0); u.took('change_file', {}, r('/a/Report.docx', { status: 'stopped' })); assert.equal(u.words, 'The last change to the file was not made.'); assert.equal(u.why(), '')
})
