// What was not done, not filled or not seen is said, and never covered by a “Done.” or a black picture.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import './system.mjs'        // no real Windows helper
const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'qh-honest-'))), docs = path.join(dir, 'user', 'Documents'); process.env.CLAUDIUS_HOME = path.join(dir, 'home'); process.env.CLAUDIUS_SHELL = path.join(dir, 'none.exe'); mkdirSync(docs, { recursive: true }); after(() => rmSync(dir, { recursive: true, force: true }))
const { Claudius } = await import('../core/claudius.mjs'), { Ledger } = await import('../core/persist.mjs'), { unsure } = await import('../core/closing.mjs'), { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), fresh = await import('../core/fresh.mjs')
const { Screen } = await import('../core/screen.mjs'), { Hands } = await import('../core/hands.mjs'), { onlyColour, png, toPng } = await import('../core/play.mjs')

test('after an answer that something was not done, a dash is never “Done.”', () => {
  const app = new Claudius({ driver: { tools: [], on() {} } }), l = app.ledger, owe = text => { app.owed = { ok: true, text }; return app.owes('-') }
  for (const t of ['I couldn’t find the code, so I have not typed anything. If you can read it, tell me and I’ll enter it.', 'The map could not get your location.', 'Which one of the two do you mean? Tell me which.', 'The form is filled in, but not sent yet.']) {
    l.begin('Type the code'); assert.equal(owe(''), 'Done.'); assert.equal(l.heard(t), t); assert.equal(l.heard('-'), t, 'a dash takes nothing back'); assert.equal(owe(''), null, t); assert.equal(owe('The code is in the field.'), 'The code is in the field.', 'its own later words count') }
  l.heard('The code is in the field.'); assert.equal(owe(''), 'Done.'); l.heard('I could not do it.'); l.more('Try the other one'); assert.equal(owe(''), 'Done.'); l.heard('I could not do it.'); l.begin('Something else'); assert.equal(owe(''), 'Done.')
  assert.equal(new Ledger().admitted, '')
})

const book = async (rows, name) => { const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files, look: async () => '', one: async () => { throw new Error('Claude was asked') } }), at = path.join(docs, name); writeFileSync(at, fresh.book({ sheets: [{ name: 'List', rows }] })); files.give([at]); return { go: steps => change.call('change_file', { file: name, steps }, new Hands({ perform: async () => ({ ok: true }) })), outline: at => change.call('outline_file', { file: name, at }) } }
const names = n => [['Name', 'Clean', 'Town'], ...Array.from({ length: n }, (_, i) => [`name ${i + 2}`, null, null])], vals = n => Array.from({ length: n }, (_, i) => [`Name ${i + 2}`])
test('a column that was not filled to the end is told, and nothing is told where all is well', async () => {
  let b = await book(names(20), 'a.xlsx'), r = await b.go([{ do: 'cells', at: 'B2:B20', values: vals(19) }]); assert.ok(r.written, r.error); assert.match(r.still_empty, /List!B: 19 rows filled, but 1 row with something beside it has nothing here: row 21 \(beside it “name 21”\)/); assert.match(unsure(r, { text: 'All names are clean.', name: 'change_file' }), /still empty/)
  r = await b.go([{ do: 'cells', at: 'B21', values: 'Name 21' }]); assert.ok(r.written); assert.equal(r.still_empty, undefined)
  b = await book(names(20), 'b.xlsx'); assert.match((await b.outline('A1:B20')).outline, /not all: these columns go on to row 21/); assert.doesNotMatch((await b.outline('A1:B21')).outline, /not all/)
  r = await b.go([{ do: 'cells', at: 'B2:B10', values: vals(9) }, { do: 'cells', at: 'B11:B21', fill: '=UPPER(A11)' }]); assert.ok(r.written, r.error); assert.equal(r.still_empty, undefined, 'two steps together fill it')
  b = await book(names(20), 'c.xlsx'); r = await b.go([{ do: 'cells', at: 'B5:B6', values: vals(2) }]); assert.equal(r.still_empty, undefined, 'a few cells are meant to be a few')
  b = await book(names(20), 'd.xlsx'); r = await b.go([{ do: 'cells', at: 'B3:B21', values: vals(19) }]); assert.match(r.still_empty, /row 2 /, 'also the row above')
})

const plain = v => toPng(320, 200, Buffer.alloc(320 * 200 * 3, v)).toString('base64'), drawn = () => { const b = Buffer.alloc(320 * 200 * 3, 0); b.fill(200, 30000, 30300); return toPng(320, 200, b).toString('base64') }
const window = ({ pic, asks = false, system = process.platform }) => {
  let shots = 0; const driver = { permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Paper', bundle_id: 'com.example.paper', running: true, pid: 1 }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'Letter', app_name: 'Paper', is_on_screen: true, bounds: { x: 0, y: 0, width: 640, height: 400 } }, ...(asks && !a.pid ? [{ pid: 9, window_id: 9, app_name: 'UserNotificationCenter', is_on_screen: true, bounds: { x: 0, y: 0, width: 300, height: 200 } }] : [])] } }
    if (name !== 'get_window_state') return { ok: true, data: {}, text: '' }
    const data = a.include_screenshot ? pic(a.screenshot_format === 'jpeg' ? ++shots : shots) : null; return { ok: true, data: { elements: [{ role: 'AXButton', label: 'Save', element_index: 0, element_token: 's:0', frame: { x: 5, y: 5, w: 50, h: 20 } }], window_bounds: { width: 640 }, screenshot_width: 1280, screenshot_height: 800 }, image: data && { data, mimeType: 'image/jpeg' } }
  } }
  const screen = new Screen({ driver, system, ask: async () => 'yes', shows: () => false }); return { look: () => screen.call('look', { app: 'Paper', picture: true }, new Hands(screen)), shots: () => shots }
}
test('a picture of one colour is no picture, and a window gets a moment to paint', async () => {
  for (const [v, want] of [[0, 'black'], [255, 'white'], [120, 'one plain colour']]) assert.equal(onlyColour(png(Buffer.from(plain(v), 'base64'))), want); assert.equal(onlyColour(png(Buffer.from(drawn(), 'base64'))), null)
  let w = window({ pic: () => plain(0) }), r = await w.look(); assert.equal(r.image, undefined); assert.match(r.noPicture, /no picture: what came was only black.*not have drawn itself/); assert.match(r.controls, /Save/); assert.equal(w.shots(), 3)
  for (const [system, says] of [['darwin', /question from macOS is on the screen/], ['win32', /question from Windows is on the screen/]]) { w = window({ pic: () => plain(0), asks: true, system }); assert.match((await w.look()).noPicture, says) }
  w = window({ pic: n => n < 2 ? plain(0) : drawn() }); r = await w.look(); assert.ok(r.image); assert.equal(r.noPicture, undefined); assert.equal(w.shots(), 2)
  w = window({ pic: () => drawn() }); assert.ok((await w.look()).image); assert.equal(w.shots(), 1)
})
