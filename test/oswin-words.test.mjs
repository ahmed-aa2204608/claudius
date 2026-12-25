// What is said on Windows: no word, key or place of the Mac is left, and on the Mac nothing changes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { Lesson } from '../core/lesson.mjs'
import { forSystem, PIECES, toolFor } from '../core/prompt.mjs'
import { KEYS, both, keyed, plain, speak, systemIs, t } from '../panel/words.js'

const MAC = /\bMac\b|macOS|[⌘⌥⌃⇧↩]|Finder|System Settings|menu bar|Homebrew|Cua Driver|\bApple\b|\bReturn\b|إعدادات النظام|Privacy, /
after(() => { systemIs(process.platform); speak('en') })
test('the bar speaks of Windows in both languages', () => {
  systemIs('darwin'); assert.equal(t('hello'), 'Hello. I use your Mac for you.'); assert.equal(t('ask'), 'Ask, or hold ⌃⌘ and talk')
  systemIs('win32'); for (const k of KEYS) for (const s of both(k)) assert.ok(!MAC.test(s) || k === 'hint4', `${k}: ${s}`)
  assert.equal(t('hello'), 'Hello. I use your PC for you.'); assert.match(t('webs'), /separate browser/); assert.equal(plain('Use Ctrl, Alt or Shift together with another key.').key, 'keyNeeds')
  speak('ar'); assert.ok(t('ask').includes('\u2066Right Ctrl\u2069')); speak('en')
})
test('its keys are drawn as caps', () => {
  const made = () => ({ append(...c) { this.kids = c }, replaceChildren(...c) { this.kids = c } }), had = globalThis.document; globalThis.document = { createElement: made }
  const caps = text => { const e = made(); keyed(e, text); return e.kids.filter(k => k.className === 'keys').map(k => k.kids.map(i => i.textContent).join('|')) }
  try {
    systemIs('win32'); assert.deepEqual(caps('Hold Right Ctrl and say'), ['Right Ctrl']); assert.deepEqual(caps('Enter change this · Alt+Enter after this'), ['Enter', 'Alt|Enter']); assert.deepEqual(caps('Ctrl+Alt+Space (taken)'), ['Ctrl|Alt|Space']); assert.deepEqual(caps('Ctrl+,'), ['Ctrl|,']); assert.deepEqual(caps('Esc twice stops it'), ['Esc'])
    systemIs('darwin'); assert.deepEqual(caps('Hold ⌃⌘ and talk, Enter'), ['⌃|⌘'])
  } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had }
})
test('what Claude is told names the right system', () => {
  for (const [k, v] of Object.entries(PIECES)) { assert.ok(!/\bMac\b|macOS|Finder|Reminders app/.test(forSystem(v, 'win32')), k); assert.equal(forSystem(v, 'darwin'), v) }
  assert.equal(forSystem('Press ⌘A on this Mac, in the Finder', 'win32'), 'Press Ctrl+A on this PC, in the File Explorer')
  const tool = { name: 'x', description: 'On the Mac', inputSchema: { properties: { a: { enum: ['Mac'], description: 'macOS' } } } }; assert.equal(toolFor(tool, 'darwin'), tool); assert.deepEqual(toolFor(tool, 'win32'), { name: 'x', description: 'On the PC', inputSchema: { properties: { a: { enum: ['Mac'], description: 'Windows' } } } })
})
test('a lesson opens the pages of Windows and marks nothing there', async () => {
  const opened = [], hands = { epoch: 1, pendingSteers: new Set() }, calls = [], reach = { marks: { clear() {} }, driver: { call: async n => { calls.push(n); return { data: {} } }, permissions: async () => ({ control: true, see: true }) } }
  const l = new Lesson({ reach, system: 'win32', open: async a => { opened.push(a); return true }, pace: 5, net: async () => true }), pages = l.tools[0].inputSchema.properties.steps.items.properties.settings.enum
  assert.ok(pages.includes('microphone') && !pages.includes('accessibility') && !pages.includes('screen recording')); assert.ok(!MAC.test(JSON.stringify(l.tools)))
  l.on('lesson', m => m.at && setTimeout(() => l.press('next'), 10)); const r = await l.call('lesson', { title: 'Microphone', steps: [{ settings: 'microphone', say: 'Switch it on.', name: 'Microphone access' }] }, hands)
  assert.equal(r.status, 'done'); assert.deepEqual(opened, ['ms-settings:privacy-microphone']); assert.deepEqual(calls, [])
  const c = await l.call('check'); assert.ok(!MAC.test(JSON.stringify(c))); assert.ok(c.location_services)
  assert.match((await new Lesson({ reach, system: 'win32', open: async () => false, pace: 5 }).call('lesson', { title: 'x', steps: [{ settings: 'sound', say: 'x' }] }, hands)).error, /could not be opened/)
})
test('the page carries the system, and hides what Windows does not have', () => {
  const page = f => readFileSync(new URL(`../panel/${f}`, import.meta.url), 'utf8'); for (const f of ['bar.html', 'index.html']) assert.ok(page(f).includes('<html '), 'the service writes it there')
  for (const id of ['macControl', 'macSee', 'macRow', 'toDictate', 'writeRow', 'startWriteRow']) assert.match(page('bar.html'), new RegExp(`id="${id}"[^>]*onmac|onmac[^>]*id="${id}"`)); assert.match(page('bar.css'), /\[data-system=win32\] \.onmac/)
})
