// The hands on Windows, tested anywhere: a stand-in answers as the driver for Windows does, and another one for the helper.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { ScreenDriver, sweep } from '../core/driver.mjs'
import { Field } from '../core/field.mjs'
import { blockedReason, isSecret, needsYes, unseen } from '../core/guard.mjs'
import { Hands } from '../core/hands.mjs'
import { realKeys } from '../core/os/winkeys.mjs'
import { Dialect } from '../core/os/windriver.mjs'
import { Screen } from '../core/screen.mjs'
import { TakeoverWatch } from '../core/takeover.mjs'
import { age, idle } from '../core/touch.mjs'
import { spawn } from 'node:child_process'

const dir = mkdtempSync(path.join(os.tmpdir(), 'cl-winhands-')); test.after(() => rmSync(dir, { recursive: true, force: true }))
const log = path.join(dir, 'sent.log'), sent = () => existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
const fake = path.join(dir, 'fake.mjs'); writeFileSync(fake, `import readline from 'node:readline'; import { appendFileSync } from 'node:fs'
const B = { x: 107, y: 100, width: 600, height: 393 }; let n = 0
const rows = [['Window', 'Notes'], ['Button', 'Add', ['invoke']], ['Edit', 'Note', ['set_value']], ['Document', 'Paper', ['text']], ['Edit', 'PIN', ['set_value']], ['MenuBar', 'Menu']]
const answer = (name, a) => {
  const ok = d => ({ structuredContent: d, content: [{ type: 'text', text: 'ok' }] }), no = (text, d = {}) => ({ isError: true, structuredContent: d, content: [{ type: 'text', text }] })
  if (name === 'check_permissions') return ok({ uia: true })
  if (name === 'list_apps') return ok({ processes: [{ pid: 42, name: 'notes.exe' }, { pid: 43, name: 'notes.exe' }, { pid: 9, name: 'svchost.exe' }], apps: [{ pid: 42, bundle_id: null, name: 'Notes', running: true, active: true, launch_path: 'C:\\\\Apps\\\\Notes.exe' }, { pid: 43, bundle_id: null, name: 'Notes', running: true, launch_path: 'C:\\\\Apps\\\\Notes.exe' }, { pid: 9, bundle_id: null, name: 'svchost.exe', running: true, launch_path: null }, { pid: 0, bundle_id: 'Shop_1', name: 'Shop', running: false, launch_path: 'shell:appsFolder\\\\Shop_1!App' }] })
  if (a.app) return no('unknown app')
  if (name === 'list_windows') return ok({ windows: !a.pid || a.pid === 42 ? [{ pid: 42, window_id: 7, app_name: 'notes.exe', title: 'Notes', layer: 0, z_index: 3, is_on_screen: true, bounds: { x: 100, y: 100, width: 614, height: 400 } }] : [] })
  if (name === 'get_window_state') { if (a.screenshot_format) return no('unknown argument'); n++
    return { ...ok({ window_bounds: B, elements: a.include_accessibility_tree === false ? [] : rows.map(([role, label, actions], i) => ({ role, label, actions, element_index: i, element_token: 's' + n + ':' + i, parent_index: i ? 0 : undefined, enabled: true, is_password: label === 'PIN', value: label === 'PIN' ? '1234' : undefined, frame: i ? { x: 120, y: 100 + i * 40, w: 200, h: 30 } : { x: 107, y: 100, w: 600, h: 393 } })), ...(a.include_screenshot && { screenshot_width: 300, screenshot_height: 196.5 }) }) } }
  appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name, ...a }) + '\\n')
  if (a.steps?.[0].args.key === 'f9') return no('UIA pixel click timed out for pid 42. No fallback input was sent. The click effect is unknown; inspect the target state before another action.', { code: 'background_unavailable' })
  return ok({ steps: a.steps?.map(() => ({ ok: true })) })
}
readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l); if (m.id === undefined) return
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'initialize' ? {} : answer(m.params.name, m.params.arguments) }) + '\\n') }).on('close', () => process.exit(0))`)

class Help extends EventEmitter {
  said = []; answers = { password: { ok: true, on: false, pid: 1 }, idle: { ok: true, ms: 99999 }, front: { ok: true, pid: 5, hwnd: 50, exe: 'word.exe' } }
  async ask(ask, args) { this.said.push([ask, args]); return this.answers[ask] ?? { ok: false } }
  keep(name, ask, args) { return this.ask(ask, args) }
  forget() {}
}
async function set(t) {
  rmSync(log, { force: true }); const helper = new Help(), driver = new ScreenDriver({ system: 'win32', helper }); driver.verify = async () => {}; driver.between = () => spawn(process.execPath, [fake], { stdio: ['pipe', 'pipe', 'ignore'] })
  await driver.start(); t.after(() => driver.close()); const asked = [], screen = new Screen({ driver, helper, system: 'win32', idle: async () => 99999, age: async () => Infinity, ask: async q => { asked.push(q.title); return 'yes' } }), hands = new Hands(screen)
  return { driver, helper, asked, screen, act: (...steps) => screen.call('act', { app: 'Notes', steps }, hands), look: () => screen.call('look', { app: 'Notes' }, hands) }
}
const steps = () => sent().filter(s => s.name === 'run_steps').flatMap(s => s.steps.map(x => ({ tool: x.tool, mode: s.delivery_mode, ...x.args })))

test('key names: cmd is ctrl, unknown names and what belongs to Windows are refused', () => {
  for (const [a, b] of [[['cmd', 's'], 'ctrl+s'], [['Meta', 'Shift', 'P'], 'ctrl+shift+p'], [['enter'], 'return'], [['option', 'F4'], 'alt+f4'], [['A'], 'shift+a'], [['ctrl', 'plus'], 'ctrl++']]) assert.equal(realKeys(a).keys.join('+'), b)
  for (const k of [['Entr'], ['foobar'], ['win', 'r'], ['é'], ['cmd'], ['alt', 'tab'], ['ctrl', 'shift', 'esc'], ['ctrl', 'foobar'], ['+'], ['a', 'b'], []]) assert.ok(realKeys(k).wrong, k.join('+'))
})
test('the guard judges the key that is really pressed', () => {
  const ask = (keys, app = { name: 'Notes' }) => needsYes({ do: 'key', keys }, '', app, undefined, 'win32')
  assert.equal(ask(['cmd', 's']), null); assert.match(ask(['cmd', 'q']), /Quit/); assert.match(ask(['alt', 'f4']), /Quit/); assert.match(ask(['shift', 'del']), /Delete/); assert.equal(ask(['delete']), null)
  assert.match(ask(['delete'], { name: 'File Explorer', bundle_id: 'explorer.exe' }), /Delete/); assert.match(ask(['return'], { bundle_id: 'explorer.exe' }), /start/); assert.match(ask(['alt', 's'], { name: 'Outlook' }), /Send/); assert.match(ask(['ctrl', 'enter'], { name: 'Outlook' }), /Return/)
  assert.equal(needsYes({ do: 'key', keys: ['alt', 'f4'] }, '', { name: 'Notes' }, undefined, 'darwin'), null)
})
test('off limits on Windows, by program file as well as by name', () => {
  for (const a of ['WindowsTerminal.exe', 'powershell.exe', 'pwsh', 'cmd.exe', 'regedit.exe', 'Taskmgr.exe', 'mmc.exe', 'services.msc', 'SystemSettings.exe', 'SecHealthUI.exe', 'consent.exe', 'Bitwarden.exe', 'KeePassXC.exe', 'msedge.exe', 'Code.exe', 'Registry Editor', 'Task Manager', 'Settings', 'Services', 'Windows Security', 'Credential Manager', 'Command Prompt', 'Run', 'Control Panel']) assert.ok(blockedReason({ name: a }, 'win32'), a)
  assert.ok(blockedReason({ name: 'Einstellungen', bundle_id: 'windows.immersivecontrolpanel_cw5n1h2txyewy' }, 'win32')); assert.ok(blockedReason({ name: 'Editor', exe: 'cmd.exe' }, 'win32'))
  for (const a of ['WINWORD.EXE', 'notepad.exe', 'explorer.exe', 'Calculator', 'Spotify']) assert.equal(blockedReason({ name: a }, 'win32'), null, a)
  assert.equal(blockedReason({ name: 'Services' }, 'darwin'), null); assert.equal(typeof unseen({ name: 'x' }), 'boolean')
})
test('controls get the names that the rest of Claudius knows, and a password is hidden', async t => {
  const c = await set(t), r = await c.driver.call('get_window_state', { pid: 42, window_id: 7 }), e = r.data.elements
  assert.deepEqual(e.map(x => x.role), ['AXWindow', 'AXButton', 'AXTextField', 'AXTextArea', 'AXTextField', 'AXMenuBar']); assert.ok(isSecret(e[4])); assert.equal(e[4].value, undefined); assert.deepEqual(e[1].actions, ['AXPress'])
  const l = await c.look(); assert.match(l.controls, /button "Add"/); assert.doesNotMatch(l.controls, /1234/)
})
test('open apps are those with a window, known by their program file, and Store apps by their own name', async t => {
  const c = await set(t), { data } = await c.driver.call('list_apps'); assert.deepEqual(data.apps.map(a => [a.bundle_id, a.running, a.pid]), [['notes.exe', true, 42], ['shop_1', false, undefined]])
  assert.equal((await c.driver.call('list_windows', { app: 'notes.exe' })).data.windows[0].app_name, 'notes')
  await c.driver.call('launch_app', { bundle_id: 'notes.exe', urls: ['C:\\a b.txt'] }); await c.driver.call('launch_app', { bundle_id: 'shop_1' }); assert.deepEqual(sent().map(s => [s.path, s.additional_arguments, s.aumid]), [['C:\\Apps\\Notes.exe', ['C:\\a b.txt'], undefined], [undefined, undefined, 'Shop_1!App']])
  assert.equal((await c.driver.call('launch_app', { bundle_id: 'other.exe' })).ok, false)
})
test('a press by name goes to the control, and a shortcut goes out as ctrl', async t => {
  const c = await set(t); await c.look(); const r = await c.act({ do: 'click', name: 'Add' }, { do: 'key', keys: ['cmd', 's'] }); assert.equal(r.status, 'done', r.note)
  assert.equal(steps()[0].tool, 'click'); assert.match(steps()[0].element_token, /:1$/); assert.deepEqual(steps()[1].keys, ['ctrl', 's'])
  const bad = await c.act({ do: 'key', keys: ['Entr'] }); assert.equal(bad.status, 'failed'); assert.match(bad.note, /no key called/); assert.equal(steps().length, 2)
})
test('a press at a point: only after a picture, and counted from its corner in its size', async t => {
  const c = await set(t), at = { x: 113, y: 100, coordinate_space: { width: 614, height: 400 } }, press = args => c.driver.call('run_steps', { pid: 42, window_id: 7, delivery_mode: 'background', steps: [{ tool: 'click', args }] })
  await c.driver.call('list_windows', { pid: 42 }); const no = await press(at); assert.match(no.text, /no screenshot/); assert.equal(steps().length, 0)
  await c.driver.call('get_window_state', { pid: 42, window_id: 7, include_screenshot: true, screenshot_format: 'jpeg' })
  assert.ok((await press(at)).ok); assert.deepEqual([steps()[0].x, steps()[0].y, steps()[0].coordinate_space], [53, 50, undefined])        // 113 less the rim of 7, at half the size
  const w = (await c.driver.call('list_windows', { pid: 42 })).data.windows[0]; assert.deepEqual(w.bounds, { x: 107, y: 100, width: 600, height: 393 })
  await press({ x: 106, y: 100, coordinate_space: { width: 600, height: 393 } }); assert.equal(steps()[1].x, 53); assert.match((await press({ x: 1, y: 1, coordinate_space: { width: 900, height: 393 } })).text, /no screenshot/)
})
test('line breaks and long texts go only into a field that takes them as a whole', async t => {
  const c = await set(t); const { data } = await c.driver.call('get_window_state', { pid: 42, window_id: 7 }), type = (args, delivery_mode = 'background') => c.driver.call('run_steps', { pid: 42, window_id: 7, delivery_mode, steps: [{ tool: 'type_text', args }] }), token = i => data.elements[i].element_token, long = 'a'.repeat(300)
  assert.ok((await type({ element_token: token(2), text: 'a\nb' })).ok); assert.ok((await type({ element_token: token(3), text: long })).ok)
  for (const [a, mode] of [[{ text: 'a\nb' }], [{ text: 'a\rb' }], [{ element_token: token(3), text: 'a\nb' }], [{ element_token: token(2), text: 'a\nb' }, 'foreground'], [{ text: long }], [{ element_token: token(2), text: long }, 'foreground']]) assert.match((await type(a, mode)).text, /Nothing was typed/)
  assert.equal(steps().length, 2)
})
test('typing where the cursor is stops when a password field is there or the helper is silent', async t => {
  const c = await set(t); await c.look(); const r = await c.act({ do: 'type', text: 'hello' }); assert.equal(r.status, 'failed'); assert.match(r.note, /password field/); assert.equal(steps().length, 0)
  c.helper.answers = {}; assert.equal((await c.driver.permissions()).typingSecret, true); assert.equal(await c.driver.secretBy(), null)
})
test('when the driver cannot say whether it pressed, nothing is tried a second time', async t => {
  const c = await set(t); await c.look(); const r = await c.act({ do: 'key', keys: ['f9'] }); assert.equal(r.status, 'failed'); assert.match(r.note, /not known whether/); assert.equal(steps().length, 1); assert.ok(!sent().some(s => s.name === 'bring_to_front'))
})
test('a menu comes to the front there, so it waits for the hands of the person', async t => {
  const c = await set(t); await c.look(); c.screen.quiet = async () => 0; const r = await c.act({ do: 'menu', path: ['File', 'Open'] }); assert.equal(r.status, 'failed'); assert.match(r.note, /using the mouse or keyboard/); assert.equal(sent().length, 0)
})
test('the driver starts only when it is the file that was installed', async () => {
  const exe = path.join(dir, 'cua-driver.exe'), sum = path.join(dir, 'cua-driver.sha256'), d = new ScreenDriver({ system: 'win32', exe, helper: new Help() })
  await assert.rejects(d.verify(), /missing/); writeFileSync(exe, 'program'); await assert.rejects(d.verify(), /not the one/); writeFileSync(sum, createHash('sha256').update('program').digest('hex').toUpperCase() + '  cua-driver.exe\r\n'); await d.verify()
  writeFileSync(exe, 'other'); await assert.rejects(d.verify(), /not the one/)
})
test('the driver ends with Claudius, but what it opened does not have to', async t => {
  const c = await set(t), first = c.driver.servant; assert.deepEqual(c.helper.said.find(s => s[0] === 'hold')[1], { pid: first, children: false })
  process.kill(first); await new Promise(r => setTimeout(r, 150)); assert.ok((await c.driver.call('list_apps')).ok); assert.notEqual(c.driver.servant, first); assert.deepEqual(c.helper.said.filter(s => s[0] === 'hold').at(-1)[1].pid, c.driver.servant)
})
test('folders of a Claudius that is gone are cleared away, others stay', () => {
  const temp = mkdtempSync(path.join(dir, 't-')), a = mkdtempSync(path.join(temp, 'claudius-')), b = mkdtempSync(path.join(temp, 'claudius-')); writeFileSync(path.join(a, 'owner'), '999999999'); writeFileSync(path.join(b, 'owner'), String(process.pid))
  assert.equal(sweep({ system: 'win32', temp }), 1); assert.ok(!existsSync(a) && existsSync(b))
})
test('idle, age and the clicks of the person come from the helper; without it they may be busy', async () => {
  const h = new Help(), system = 'win32'; h.answers.age = { ok: true, ms: 1200 }; assert.equal(await idle({ system, helper: h }), 99999); assert.equal(await age(1, { system, helper: h }), 1200); h.answers = {}; assert.equal(await idle({ system, helper: h }), 0); assert.equal(await age(1, { system, helper: h }), Infinity)
  const seen = [], w = new TakeoverWatch((id, pid) => seen.push([id, pid]), { system, helper: h }); w.start(); h.emit('used', { pid: 77, exe: 'Paint.EXE' }); w.close(); h.emit('used', { pid: 78, exe: 'x.exe' }); assert.deepEqual(seen, [['paint.exe', 77]])
})
test('dictation types nothing where nobody says which field has the cursor', async () => { const f = new Field({ driver: { call: () => assert.fail('asked') }, system: 'win32' }); assert.equal((await f.write(await f.find(), 'hello')).ok, false) })
test('pictures of the whole screen for real presses are never smaller copies', () => {
  const d = new Dialect(); assert.equal(d.out('get_desktop_state', { max_image_dimension: 1280 }).args.max_image_dimension, 0); assert.ok(d.out('click', { target: { kind: 'desktop' }, x: 1, y: 1, delivery_mode: 'foreground' }).no); assert.match(d.out('move_cursor', { target: { kind: 'window' }, x: 1, y: 1 }).no, /background/)
})

test('the long list of apps is made once; after that only what has a window is looked up', async () => {
  const d = new Dialect(), full = { ok: true, text: '', data: { processes: [{ pid: 42, name: 'notes.exe' }], apps: [{ pid: 42, name: 'Notes', running: true, launch_path: 'C:\\A\\Notes.exe' }, { name: 'Paint', launch_path: 'C:\\P\\paint.exe' }] } }, on = a => a.filter(x => x.running).map(x => [x.bundle_id, x.pid])
  assert.equal(d.quick([{ pid: 42, app_name: 'notes' }]), null); await d.back('list_apps', {}, full, async () => ({ windows: [{ pid: 42 }] }))
  let l = d.quick([{ pid: 42, app_name: 'notes' }]); assert.deepEqual(on(l), [['notes.exe', 42]]); assert.deepEqual(l.filter(a => !a.running).map(a => a.name), ['Paint']); assert.deepEqual(on(d.quick([{ pid: 42, app_name: 'notes' }, { pid: 50, app_name: 'notes' }, { pid: 51, app_name: 'paint' }])), [['notes.exe', 42], ['notes.exe', 50], ['paint.exe', 51]])
  // The number of Notes now belongs to a program that nobody knows: the list is made anew once, and then it stands there under its own name.
  assert.equal(d.quick([{ pid: 42, app_name: 'cmd' }]), null); l = d.quick([{ pid: 42, app_name: 'cmd' }]); assert.deepEqual(on(l), [['cmd.exe', 42]]); assert.ok(blockedReason(l[0], 'win32'))
  const more = ['one', 'two', 'three'].map((app_name, i) => ({ pid: 60 + i, app_name })); assert.equal(d.quick(more), null); assert.equal(d.quick(more).filter(a => a.running).length, 3, 'once for all three')
})
test('a second copy of the same program in front is not taken for a window that has just opened', async () => {
  const win = (pid, id, title, z) => ({ pid, window_id: id, app_name: 'Rig', title, layer: 0, z_index: z, is_on_screen: true, bounds: { x: 0, y: 0, width: 400, height: 300 } }), all = [win(1, 11, 'Trial window', 1), win(2, 22, 'Person writes here', 2)], pressed = []
  const driver = { call: async (name, a = {}) => {
    const ok = data => ({ ok: true, text: '', data }); if (name === 'list_apps') return ok({ apps: [1, 2].map(pid => ({ pid, name: 'Rig', bundle_id: 'rig.exe', running: true })) })
    if (name === 'list_windows') return ok({ windows: all.filter(w => !a.pid || w.pid === a.pid) }); if (name === 'get_window_state') return ok({ window_bounds: all[0].bounds, elements: [{ role: a.pid === 1 ? 'AXButton' : 'AXTextField', label: a.pid === 1 ? 'Press me' : 'Writing', element_index: 0, element_token: `t${a.pid}`, enabled: true, actions: ['AXPress'], frame: { x: 10, y: 60, w: 100, h: 30 } }] })
    if (name === 'run_steps') { for (const s of a.steps) pressed.push([a.pid, s.args.element_token]); return ok({ steps: a.steps.map(() => ({ ok: true })) }) } return ok({})
  } }, screen = new Screen({ driver, helper: new Help(), system: 'win32', idle: async () => 99999, age: async () => Infinity, ask: async () => 'yes' }), hands = new Hands(screen)
  const r = await screen.call('act', { app: 'Rig', window: 'Trial', steps: [{ do: 'click', name: 'Press me' }] }, hands); assert.equal(r.status, 'done', r.note); assert.deepEqual(pressed, [[1, 't1']])
})
