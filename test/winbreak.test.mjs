// Ways around the safety rules on Windows that once worked, tried on any system. Stand-ins answer for the driver, the disk and Windows.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { blockedReason, messages, needsYes } from '../core/guard.mjs'
import { Hands } from '../core/hands.mjs'
import { opened } from '../core/opened.mjs'
import * as place from '../core/place.mjs'
import { Screen } from '../core/screen.mjs'
import { Setup } from '../core/os/setup.mjs'
import { Web } from '../core/web.mjs'

const NOTES = { name: 'Notes', bundle_id: 'notes.exe' }, FILES = { name: 'File Explorer', bundle_id: 'explorer.exe' }, ask = (step, label = '', app = NOTES, view) => needsYes(step, label, app, view, 'win32')
const key = (...keys) => ({ do: 'key', keys }), box = { text: 'Delete this file?', dialog: true, buttons: ['Yes', 'No'] }

test('a letter presses a button in a question, with Alt or alone', () => {
  for (const s of [key('y'), key('alt', 'y'), { do: 'type', text: 'y' }]) assert.ok(ask(s, '', NOTES, box), JSON.stringify(s))
  assert.ok(ask(key('y'), '', NOTES, { ...box, text: '删除', buttons: ['是(Y)', '否(N)'] })); assert.ok(ask(key('alt', 'd'), '', NOTES, { text: '', dialog: true, field: true, buttons: ['Delete', 'Cancel'] }))
  for (const s of [key('n'), key('ctrl', 'y'), key('left')]) assert.equal(ask(s, '', NOTES, { ...box, text: 'Hello', buttons: ['Yes', 'No'] }), null)
  assert.equal(ask(key('y'), '', NOTES, { ...box, field: true }), null); assert.equal(ask(key('r'), '', NOTES, { text: '', dialog: true, buttons: ['Restart'] }), null); assert.equal(needsYes(key('y'), '', NOTES, box, 'darwin'), null)
})
test('buttons and menus in the words of Windows ask as they do on a Mac', () => {
  for (const l of ['是(Y)', 'はい(Y)', '예(Y)', 'Yes to All', '&Yes']) assert.ok(ask({ do: 'click' }, l, NOTES, { text: 'Delete 删除 削除 삭제', dialog: true }), l)
  for (const l of ['Exit', 'E&xit', 'De&lete', 'Move to Recycle Bin', 'Recycle', 'Papierkorb leeren', 'Vider la Corbeille', 'Run as administrator', 'Als Administrator ausführen', 'Run with PowerShell', 'Open in Terminal']) { assert.ok(ask({ do: 'click' }, l), l); assert.ok(ask({ do: 'menu', path: ['File', l] }), l) }
  for (const l of ['Exit full screen', 'Save & Close', 'Recycle Bin', 'Terminal 2', 'OK']) assert.equal(ask({ do: 'click' }, l), null, l); assert.equal(needsYes({ do: 'click' }, 'Exit', NOTES, undefined, 'darwin'), null)
})
test('Ctrl+D deletes a mail in Outlook', () => { assert.match(ask(key('ctrl', 'd'), '', { name: 'Outlook', bundle_id: 'outlook.exe' }), /Delete/); assert.equal(ask(key('ctrl', 'd')), null) })
test('programs for messages are known by their Windows names', () => {
  for (const a of [{ bundle_id: 'line.exe', name: 'LINE' }, { bundle_id: 'element.exe', name: 'Element' }, { bundle_id: 'microsoft.yourphone_8wekyb3d8bbwe', name: 'x' }, { bundle_id: 'phoneexperiencehost.exe', name: 'Smartphone-Link' }, { bundle_id: 'microsoft.windowscommunicationsapps_8wekyb3d8bbwe', name: 'البريد' }]) { assert.ok(messages(a), a.bundle_id); assert.ok(ask(key('return'), '', a), a.bundle_id) }
  for (const a of ['online.exe', 'notepad.exe', 'winword.exe']) assert.ok(!messages({ bundle_id: a, name: a }), a)
})
test('programs are not started from the list of files without a question', () => {
  for (const l of ['cmd.exe', 'setup.exe', 'x.bat', 'x.lnk', 'Command Prompt']) { assert.ok(ask({ do: 'double_click' }, l, FILES), l); assert.ok(ask({ do: 'click' }, l, FILES, { text: '', dialog: false, opens: true }), l) }
  assert.equal(ask({ do: 'double_click' }, 'Plan.docx', FILES), null); assert.equal(ask({ do: 'click' }, 'setup.exe', FILES), null)
})
test('more programs and boxes that are off limits, also in other languages', () => {
  for (const n of ['git-bash.exe', 'git-cmd.exe', 'VSCodium.exe', 'Windsurf.exe', 'rustrover64.exe', 'Ausführen', 'Exécuter', 'Ejecutar', 'Systemsteuerung', 'Panneau de configuration', 'Panel de control', 'Anmeldeinformationsverwaltung', 'Windows Tools', 'Programs and Features', 'User Accounts']) assert.ok(blockedReason({ name: n }, 'win32'), n)
  for (const n of ['explorer.exe', 'Documents', 'Tools', 'Running times']) assert.equal(blockedReason({ name: n }, 'win32'), null, n)
})

// A program with one window. what: { exe, title, rows }, and it may be changed while steps run. sent: what reached it.
function desk(what, folder) {
  const sent = [], B = { x: 0, y: 0, width: 600, height: 400 }, asked = [], driver = { dir: os.tmpdir(), on() {}, async call(name, a) {
    const ok = data => ({ ok: true, data, text: '' }), id = what.exe
    if (name === 'list_apps') return ok({ apps: [{ bundle_id: id, name: what.name, pid: 42, running: true, launch_path: `C:\\${id}` }] })
    if (name === 'list_windows') return ok({ windows: [{ pid: 42, window_id: 7, app_name: id, title: what.title, layer: 0, z_index: 3, is_on_screen: true, bounds: B }] })
    if (name === 'get_window_state') return ok({ window_bounds: B, elements: [['AXWindow', what.title], ...what.rows].map(([role, label], i) => ({ role, label, element_index: i, element_token: `s:${i}`, parent_index: i ? 0 : undefined, enabled: true, actions: ['AXPress'], frame: { x: 10, y: 10 + i * 30, w: 200, h: 20 } })) })
    if (name === 'permissions') return ok({}); sent.push({ name, ...a }); what.after?.(sent); return ok({ steps: a.steps?.map(() => ({ ok: true })) }) },
    async permissions() { return { typingSecret: false } }, async secretBy() { return null } }
  const helper = { ask: async q => q === 'front' ? { ok: true, pid: 42, hwnd: 7, exe: what.exe } : { ok: false } }
  const screen = new Screen({ driver, helper, system: 'win32', folder, idle: async () => 99999, age: async () => Infinity, everyday: async () => null, ask: async q => { asked.push(q.title); return 'yes' } }), hands = new Hands(screen)
  return { sent, asked, look: () => screen.call('look', { app: what.name }, hands), act: (...steps) => screen.call('act', { app: what.name, steps }, hands), open: file => screen.call('open_app', { app: what.name, file }, hands) }
}
test('the button pressed last keeps the focus, so the space bar presses it again', async () => {
  const d = desk({ exe: 'notes.exe', name: 'Notes', title: 'Notes', rows: [['AXButton', 'Delete'], ['AXButton', 'Add']] }); await d.look()
  await d.act({ do: 'click', name: 'Delete' }); assert.equal(d.asked.filter(t => /“Delete”/.test(t)).length, 1); await d.act({ do: 'key', keys: ['space'] }); assert.equal(d.asked.filter(t => /“Delete”/.test(t)).length, 2, d.asked.join('; '))
  const n = d.asked.length; await d.act({ do: 'click', name: 'Add' }, { do: 'key', keys: ['space'] }); assert.equal(d.asked.length, n)
})
test('the Explorer starts no program or document as a file to open', async () => {
  const d = desk({ exe: 'explorer.exe', name: 'File Explorer', title: 'Home', rows: [['AXButton', 'New']] }, at => at === 'C:\\work')
  for (const f of ['C:\\Windows\\System32\\cmd.exe', 'C:\\work\\a.html']) assert.ok((await d.open(f)).error, f); assert.ok(!d.sent.some(s => s.name === 'launch_app')); await d.open('C:\\work'); assert.equal(d.sent.filter(s => s.name === 'launch_app').length, 1)
})
test('a file to open has no sign in it that could end its name', async () => { const d = desk({ exe: 'notes.exe', name: 'Notes', title: 'Notes', rows: [] }); for (const f of ['C:\\a.txt" "/x', 'C:\\a.txt:hidden']) assert.ok((await d.open(f)).error, f); assert.ok(!d.sent.some(s => s.name === 'launch_app')) })
test('when the window of the Explorer becomes one that is off limits, the steps end there', async () => {
  const what = { exe: 'explorer.exe', name: 'File Explorer', title: 'Home', rows: [['AXButton', 'Up']], after: () => { what.title = 'Systemsteuerung – Explorer' } }, d = desk(what); await d.look()
  const r = await d.act({ do: 'click', name: 'Up' }, { do: 'key', keys: ['down'] }, { do: 'key', keys: ['a'] }); assert.ok(!d.sent.some(s => s.steps?.some(x => /key/.test(x.tool))), JSON.stringify(d.sent)); assert.notEqual(r.status, 'done')
})

test('the panel opens at the number of this computer, with the browser of Windows itself', () => {
  const [cmd, args] = place.opener({ port: 4767, key: 'k' }, { system: 'win32', env: { SystemRoot: 'D:\\Windows' } }); assert.equal(cmd, 'D:\\Windows\\explorer.exe'); assert.deepEqual(args, ['http://127.0.0.1:4767/#k'])
  assert.deepEqual(place.opener({ port: 1, key: 'k' }, { system: 'darwin' }), ['open', ['http://localhost:1/#k']])
})
test('a video on another computer is not even looked for', async () => {
  let asked = 0; const web = new Web({ driver: { on() {} }, ask: async () => { asked++; return 'yes' }, system: 'win32' }); web.files = { add: async () => { throw new Error('looked') } }
  for (const file of ['//server/share/a.mp4', '\\\\server\\share\\a.mp4', 'C:\\a.mp4:b.mp4']) assert.ok((await web.call('watch_file', { file }, {})).error, file); assert.equal(asked, 0)
})
test('a file in a OneDrive folder of another name counts as one that Office may hold online', async () => {
  const ask = async q => q === 'holders' ? { ok: true, list: [] } : { ok: true, list: [{ exe: 'WINWORD.EXE' }] }
  assert.deepEqual(await opened('D:\\Firm\\Plan.docx', { system: 'win32', ask, clouds: ['D:\\Firm'] }), { app: 'Microsoft Word', unsure: true }); assert.equal(await opened('D:\\Firmly\\Plan.docx', { system: 'win32', ask, clouds: ['D:\\Firm'] }), null)
})

function setup(t, signed = 'Valid|CN="Cua AI, Inc.", O="Cua AI, Inc."') {
  const base = mkdtempSync(path.join(os.tmpdir(), 'qh-break-')); t.after(() => rmSync(base, { recursive: true, force: true })); const at = (...p) => path.join(base, ...p), put = (f, s) => { mkdirSync(path.dirname(at(f)), { recursive: true }); writeFileSync(at(f), s) }
  put('source/package.json', '{"version":"1"}'); put('source/win/app/Claudius.exe', 'bar'); put('source/driver/win/cua-driver.exe', 'd'); put('source/driver/win/cua-driver.sha256', '18ac3e7343f016890c510e93f935261169d9e3f565436429830faf0934f4f8e4')
  const run = (f, a, o = {}) => ({ status: 0, stdout: a.at(-1) === '--help' ? '--restricted "manual"' : o.env?.CLAUDIUS_FILE ? signed : '' }); return { at, put, make: () => new Setup({ from: at('source'), env: {}, home: at('home'), user: at('user'), local: at('local'), claude: () => ({ file: 'c', first: [], at: 'C:\\claude' }), patience: 100, run, get: () => assert.fail('fetched'), log() {} }) }
}
test('folders beside the program that somebody else made are not deleted', async t => {
  for (const n of ['Claudius.old', 'Claudius.new']) { const w = setup(t); w.put(`local/Programs/${n}/mine.txt`, 'x'); await w.make().install().catch(() => {}); assert.ok(existsSync(w.at(`local/Programs/${n}/mine.txt`)), `install, ${n}`); await w.make().remove().catch(() => {}); assert.ok(existsSync(w.at(`local/Programs/${n}/mine.txt`)), `remove, ${n}`) }
})
test('what an installation that broke off left behind is cleared away', async t => {
  const w = setup(t); await w.make().install(); w.put('local/Programs/Claudius.new/.claudius-install.json', '{}'); w.put('local/Programs/Claudius.new/core/a', 'x'); await w.make().install(); assert.ok(!existsSync(w.at('local/Programs/Claudius.new'))); assert.ok(existsSync(w.at('local/Programs/Claudius/package.json')))
})
test('the name of the signer has to be the whole name', async t => { await assert.rejects(setup(t, 'Valid|CN="Not Cua AI, Inc.", O=Other').make().install(), /somebody else/); await assert.rejects(setup(t, 'Valid|CN=Other, OU="x Cua AI, Inc."').make().install(), /somebody else/); const w = setup(t); await w.make().install(); assert.ok(existsSync(w.at('local/Programs/Claudius'))) })
