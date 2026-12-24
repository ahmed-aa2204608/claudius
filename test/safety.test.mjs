import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedReason, blockedSite, needsYes, needsYesOnWeb } from '../core/guard.mjs'
import { Hands } from '../core/hands.mjs'
import { Claudius } from '../core/claudius.mjs'
import { Attention } from '../core/takeover.mjs'
import { Screen } from '../core/screen.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
const APPS = [['Notes', 'com.apple.Notes'], ['Mail', 'com.apple.mail'], ['Terminal', 'com.apple.Terminal'], ['Google Chrome', 'com.google.Chrome'], ['1Password', 'com.1password.1password'], ['System Settings', 'com.apple.systempreferences'], ['Claude', 'com.anthropic.claudefordesktop'], ['Archive Utility', 'com.apple.archiveutility']]
const app = n => ({ name: n, bundle_id: APPS.find(a => a[0] === n)[1] })
function setup(replies = 'yes', elements) {
  const did = [], asked = []
  const driver = { permissions: async () => ({ typingSecret: false }), call: async (name, args) => {
    if (name === 'list_apps') return { ok: true, data: { apps: APPS.map(([name, bundle_id]) => ({ name, bundle_id, running: true })) } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 7, window_id: 9, title: 'Main', layer: 0, bounds: { width: 800, height: 600 } }] } }
    if (name === 'get_window_state') return { ok: true, data: { elements: elements ?? [
      { element_index: 1, element_token: 's1:1', role: 'AXButton', label: 'New note' }, { element_index: 2, element_token: 's1:2', role: 'AXButton', label: 'Delete' },
      { element_index: 3, element_token: 's1:3', role: 'AXTextField', subrole: 'AXSecureTextField', label: 'Code', value: 'hunter2' }, { element_index: 4, element_token: 's1:4', role: 'AXTextField', label: 'Title' }] } }
    did.push(args.steps?.[0].tool ?? name); await wait(10); return { ok: true, text: '', data: {} }
  } }
  const screen = new Screen({ driver, ask: async q => { asked.push(q.title); return typeof replies === 'function' ? replies(q) : replies } })
  const hands = new Hands(screen)
  return { did, asked, hands, screen, act: (app, steps) => screen.call('act', { app, steps }, hands), look: app => screen.call('look', { app }, hands) }
}

test('dangerous kinds of app are always refused, without even asking', async () => {
  const s = setup()
  for (const n of ['Terminal', 'Google Chrome', '1Password', 'System Settings', 'Claude']) assert.match((await s.look(n)).error, /off limits/)
  assert.deepEqual(s.asked, []); assert.equal(blockedReason(app('Archive Utility')), null); assert.equal(blockedReason(app('Notes')), null)
})
test('each app is approved once, and a no is respected', async () => {
  const s = setup(); await s.look('Notes'); await s.look('Notes'); assert.equal(s.asked.length, 1)
  const n = setup('no'); assert.match((await n.look('Notes')).error, /did not allow/); assert.deepEqual(n.did, [])
})
test('deleting asks first, and no means nothing is pressed', async () => {
  const s = setup(q => q.kind === 'app' ? 'yes' : 'no'); await s.look('Notes')
  const r = await s.act('Notes', [{ do: 'click', name: 'New note' }, { do: 'click', name: 'Delete' }, { do: 'click', name: 'New note' }])
  assert.equal(r.status, 'failed'); assert.deepEqual(s.did, ['click']); assert.match(s.asked[1], /Delete/)
})
test('passwords are never typed or shown', async () => {
  const s = setup(); const v = await s.look('Notes'); assert.ok(!JSON.stringify(v).includes('hunter2'))
  assert.match((await s.act('Notes', [{ do: 'type', name: 'Code', text: 'x' }])).note, /password field/); assert.deepEqual(s.did, [])
})
test('stop while a question is open presses nothing, even if yes comes later', async () => {
  let say; const s = setup(q => q.kind === 'app' ? 'yes' : new Promise(r => { say = r })); await s.look('Notes')
  const job = s.act('Notes', [{ do: 'click', name: 'Delete' }]); await wait(40); s.hands.stop(); say('yes')
  assert.equal((await job).status, 'stopped'); assert.deepEqual(s.did, [])
})
test('yes while paused waits for resume', async () => {
  let say; const s = setup(q => q.kind === 'app' ? 'yes' : new Promise(r => { say = r })); await s.look('Notes')
  const job = s.act('Notes', [{ do: 'click', name: 'Delete' }]); await wait(40); s.hands.pause(); say('yes'); await wait(60)
  assert.deepEqual(s.did, []); s.hands.resume(); assert.equal((await job).status, 'done'); assert.deepEqual(s.did, ['click'])
})
test('risky steps in other shapes also ask', () => {
  const mail = app('Mail'), notes = app('Notes')
  for (const [step, label, a, view] of [[{ do: 'click' }, 'Send', mail], [{ do: 'key', keys: ['return'] }, '', mail], [{ do: 'key', keys: ['cmd', 'shift', 'd'] }, '', mail], [{ do: 'click' }, '', mail],
    [{ do: 'menu', path: ['File', 'Move to Trash'] }, '', notes], [{ do: 'key', keys: ['Command', 'Delete'] }, '', notes], [{ do: 'click' }, 'OK', notes, { text: 'Delete this note?' }],
    [{ do: 'key', keys: ['return'] }, '', notes, { text: 'button "Delete"', dialog: true }], [{ do: 'click', risky: 'Publishes the page' }, 'Go', notes], [{ do: 'click' }, "Don’t Save", notes]])
    assert.ok(needsYes(step, label, a, view), JSON.stringify([step, label]))
  for (const [step, label] of [[{ do: 'click' }, 'Bold'], [{ do: 'type', text: 'hello\nthere' }, 'Body'], [{ do: 'key', keys: ['return'] }, ''], [{ do: 'key', keys: ['cmd', 's'] }, '']]) assert.equal(needsYes(step, label, notes), null)
})
test('using the bar is not mistaken for taking over the app', async () => {
  const a = new Attention({ grace: 60, delay: 20 }); let paused = 0; const use = () => a.used(() => true, () => paused++)
  use(); await wait(40); assert.equal(paused, 1)                       // a real takeover pauses
  a.bar(true); use(); await wait(40); assert.equal(paused, 1)          // typing in the bar does not
  a.bar(false); use(); await wait(40); assert.equal(paused, 1)         // nor does the click that leaves it
  await wait(60); use(); a.bar(true); await wait(40); assert.equal(paused, 1)      // the shortcut that opens the bar
  a.bar(false); await wait(80); use(); await wait(40); assert.equal(paused, 2)
})

test('the user\u2019s own browser can be watched after a yes, and nothing more', async () => {
  const t = setup(); assert.match((await t.look('Google Chrome')).error, /off limits/); assert.match((await t.act('Google Chrome', [{ do: 'key', keys: ['a'] }])).error, /off limits/); assert.equal(t.asked.length, 0)
  await t.screen.call('watch_app', { app: 'Google Chrome', seconds: 1, pictures: 2 }, t.hands); assert.deepEqual(t.asked, ['Let Claudius watch your Google Chrome window?'])
  assert.match((await t.act('Google Chrome', [{ do: 'key', keys: ['a'] }])).error, /off limits/); assert.match((await t.screen.call('watch_app', { app: '1Password' }, t.hands)).error, /off limits/); assert.equal(t.did.length, 0)
})

test('full access asks nothing, and gives a few seconds before a risky step', async () => {
  let free = false; const shown = [], q = new Claudius({ driver: { tools: [] }, free: () => free }); q.on('ask', a => shown.push(a))
  const asks = q.ask({ kind: 'app', title: 'A' }); assert.equal(shown.length, 1); assert.equal(shown[0].ms, undefined); q.answer(shown[0].id, 'no'); assert.equal(await asks, 'no')
  free = true; assert.equal(await q.ask({ kind: 'app', title: 'B' }), 'yes'); assert.equal(shown.length, 1)
  const s = Date.now(), one = q.ask({ kind: 'step', title: 'Send?' }), two = q.ask({ kind: 'step', title: 'Delete?' }); assert.equal(shown[1].ms, 4000); q.answer(shown[2].id, 'no'); assert.equal(await two, 'no'); assert.ok(Date.now() - s < 500)
  assert.equal(await one, 'yes'); assert.ok(Date.now() - s >= 3900)
})

test('in the person\u2019s own Chrome more pages are off limits and more steps ask', () => {
  for (const u of ['https://accounts.google.com/x', 'https://login.microsoftonline.com', 'https://team.okta.com', 'https://portal.azure.com', 'https://eu-west-1.console.aws.amazon.com']) { assert.ok(blockedSite(u, 4787, true), u); assert.equal(blockedSite(u, 4787), null, u) }
  for (const u of ['https://github.com', 'https://docs.google.com', 'https://notokta.example.com']) assert.equal(blockedSite(u, 4787, true), null, u)
  for (const u of ['https://claude.ai', 'https://www.paypal.com', 'chrome://settings', 'file:///etc/hosts', 'http://localhost:4787/']) assert.ok(blockedSite(u, 4787, true), u)
  const v = { text: '', dialog: false }, save = f => needsYesOnWeb({ do: 'click' }, 'Save', 'x.com', v, { role: 'button', ...f }); assert.equal(save({}), null); assert.match(save({ signedIn: true }), /Save/)
  const enter = f => needsYesOnWeb({ do: 'key', keys: ['return'] }, '', 'x.com', v, f); assert.equal(enter({ signedIn: true }), null); assert.match(enter({ signedIn: true, long: true }), /send or post/)
})
