// The browser, the apps and the volume on Windows, through a stand-in for the helper.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { door, program } from '../core/chrome.mjs'
import { windowsBrowser } from '../core/everyday.mjs'
import { Reach } from '../core/reach.mjs'

const none = { ask: async () => ({ ok: false }) }, says = (answers, did = []) => ({ did, ask: async (q, a = {}) => { did.push([q, a]); const r = answers[q]; return typeof r === 'function' ? r(a) : r ? { ok: true, ...r } : { ok: false } } })
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\L' }
test('Edge serves only when Chrome is missing', () => {
  const at = (...all) => program({ system: 'win32', env, there: f => all.includes(f) }); assert.equal(at(EDGE, CHROME), CHROME); assert.equal(at(EDGE), EDGE); assert.equal(at(), undefined)
})
test('nothing is connected when it is not certain that Chrome listens there', async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-door-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const at = w => door(dir, { system: 'win32', windows: w })
  assert.equal(await at(says({ port: { pid: 5, exe: 'chrome.exe' } })), null); writeFileSync(path.join(dir, 'DevToolsActivePort'), '9222\n/devtools/browser/abc-1')
  assert.deepEqual(await at(says({ port: { pid: 5, exe: 'Chrome.exe' } })), { address: 'ws://127.0.0.1:9222/devtools/browser/abc-1', pid: 5 }); assert.equal(await at(says({ port: { pid: 5, exe: 'other.exe' } })), null); assert.equal(await at(none), null)
})
const list = (...pids) => ({ list: [...pids.map(pid => ({ pid, exe: 'chrome.exe', path: CHROME.toLowerCase() })), { pid: 99, exe: 'x.exe', path: 'C:\\x.exe' }] })
test('the usual browser, and which running copy is theirs', async () => {
  assert.equal(await windowsBrowser({ windows: none }), null); const about = { browser: { exe: 'chrome.exe', path: CHROME, name: 'Google Chrome' }, launch: {}, open: {} }, of = (running, own = new Set()) => windowsBrowser({ windows: says({ ...about, running }), own })
  const b = await of(list(7, 8), new Set([8])); assert.equal(b.name, 'Google Chrome'); assert.equal(b.bundle_id, 'chrome.exe'); assert.ok(b.known); assert.equal(await b.process(), 7)
  assert.equal(await (await of(list(7, 8))).process(), null, 'two of them: nobody can say which'); assert.equal(await (await of(list())).process(), null)
  const w = says({ ...about, running: list(7) }), c = await windowsBrowser({ windows: w, own: new Set() }), seen = []; assert.equal(await c.front(async p => { seen.push(p); return true }), true); assert.deepEqual(seen, [7]); assert.ok(!w.did.some(([q]) => q === 'launch'))
  assert.equal(await c.front(async () => false), true); assert.ok(w.did.some(([q, a]) => q === 'launch' && a.path === CHROME)); await c.open('https://example.com/'); assert.deepEqual(w.did.at(-1), ['open', { url: 'https://example.com/' }])
  await assert.rejects((await windowsBrowser({ windows: says({ browser: about.browser }) })).open('https://example.com/'))
})
const reach = (windows, more) => new Reach({ system: 'win32', windows, driver: { call: async () => ({ ok: true, data: { windows: [] }, text: '' }) }, ask: async () => 'no', ownPort: 1, profile: null, everyday: async () => null, ...more })
test('the volume', async () => {
  let level = 40, mute = true; const w = says({ volume: a => { if (a.level !== undefined) level = a.level; if (a.mute !== undefined) mute = a.mute; return { ok: true, level, mute } } }), r = reach(w)
  assert.equal((await r.volume({ by: 10 })).did, 'Volume 50%.'); assert.equal(mute, false); assert.equal((await r.volume({ to: 0 })).did, 'The sound is all the way down.'); assert.equal((await r.volume({ by: -10 })).did, 'The sound is all the way down.'); assert.equal((await r.volume({ to: 100 })).did, 'Volume 100%.')
  const m = await r.media('mute', { sure: true }); assert.match(m.did, /sound of this PC is off/); assert.equal(mute, true); assert.equal(await reach(none).volume({ to: 5 }), null); assert.equal(await reach(none).media('mute', { sure: true }), null)
})
test('an app opens by its name, and one that is off limits does not', async () => {
  const w = says({ apps: { list: [{ name: 'Notepad', id: 'Microsoft.WindowsNotepad_x!App' }, { name: 'Microsoft Word', path: 'C:\\W\\WINWORD.EXE' }, { name: '1Password', id: 'a.1password' }] }, launch: {} }), r = reach(w), go = n => r.launch(n, {})
  assert.deepEqual(await go('notepad'), { did: 'Notepad is open.' }); assert.deepEqual(w.did.at(-1), ['launch', { app: 'Microsoft.WindowsNotepad_x!App' }]); assert.deepEqual(await go('Word'), { did: 'Microsoft Word is open.' }); assert.deepEqual(w.did.at(-1), ['launch', { path: 'C:\\W\\WINWORD.EXE' }])
  const n = w.did.filter(([q]) => q === 'launch').length; assert.equal(await go('1Password'), null); assert.equal(await go('Nothing Like It'), null); assert.equal(w.did.filter(([q]) => q === 'launch').length, n); assert.equal(await reach(none).launch('Notepad', {}), null)
})
