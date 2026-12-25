import test from 'node:test'; import assert from 'node:assert/strict'
import { Waker } from '../core/waker.mjs'
const win = (pid, app_name, z_index, more = {}) => ({ pid, window_id: pid * 10, app_name, z_index, layer: 0, is_on_screen: true, bounds: { width: 900, height: 700 }, ...more })
const all = [win(1, 'Slack', 3), win(2, 'Notes', 5), win(3, '1Password', 9), win(4, 'Google Chrome', 8), win(5, 'Mail', 2), win(6, 'Terminal', 7)]
function set({ slow = 0, may } = {}) { const read = []; return { read, waker: new Waker({ may, make: async () => ({ call: async (n, a) => { if (n === 'list_windows') return { ok: true, data: { windows: [...all, win(7, 'Unknown thing', 10)] } }; if (n === 'list_apps') return { ok: true, data: { apps: all.map(w => ({ pid: w.pid, name: w.app_name, bundle_id: w.pid === 6 ? 'com.apple.Terminal' : `com.example.${w.pid}` })) } }; read.push(a.pid); await new Promise(r => setTimeout(r, slow)); return { ok: true, data: { elements: [] } } } }) }) } }

test('while talking, the app in front and the last one are woken, never one that is off limits', async () => {
  const { read, waker } = set(); assert.deepEqual(await waker.wake({ last: 5 }), ['Notes', 'Mail']); assert.deepEqual(read, [2, 5])
})
test('the words say which app, as whole words, and it is woken only once', async () => {
  const { read, waker } = set(); assert.deepEqual(await waker.wake({ text: 'open a Slack DM and say good morning' }), ['Slack']); await new Promise(r => setTimeout(r, 320)); await waker.wake({ text: 'slack' }); assert.deepEqual(read, [1])
  const b = set(); await b.waker.wake({ text: 'read my mailbox and open 1Password' }); assert.deepEqual(b.read, [])
})
test('nothing is read without full access, and a look waits only for its own app', async () => {
  const none = set({ may: () => false }); await none.waker.wake({ text: 'slack' }); await none.waker.wake(); assert.deepEqual(none.read, [])
  const { waker } = set({ slow: 200 }), w = waker.wake({ text: 'slack' }); await new Promise(r => setTimeout(r, 50)); let t = Date.now(); await waker.pending(5); assert.ok(Date.now() - t < 50); await waker.pending(1); assert.ok(Date.now() - t > 100); await w
})
test('a helper that does not start does no harm', async () => { const w = new Waker({ make: async () => { throw new Error('no') } }); assert.deepEqual(await w.wake({ text: 'slack' }), []); w.close() })
test('the helper is closed at once when Claudius ends, also when it was only just starting', async () => {
  let closed = 0; const a = new Waker({ make: async () => ({ call: async () => null, close: () => closed++ }) }); await a.ready(); a.close(); assert.equal(closed, 1); assert.deepEqual(await a.wake({ text: 'slack' }), [])
  const b = new Waker({ make: async () => { await new Promise(r => setTimeout(r, 60)); return { close: () => closed++ } } }), p = b.ready(); b.close(); await p; await new Promise(r => setTimeout(r, 20)); assert.equal(closed, 2)
})
test('their browser is made ready once, by its first row only, for words about a website or when it is in front', async () => {
  const seen = [], list = [win(2, 'Notes', 5), win(4, 'Google Chrome', 3)], make = async () => ({ call: async (n, a) => n === 'list_windows' ? { data: { windows: list } } : n === 'list_apps' ? { data: { apps: [{ pid: 2, bundle_id: 'x.notes' }, { pid: 4, bundle_id: 'com.google.Chrome' }] } } : (seen.push([a.pid, a.max_elements]), { data: {} }) }), w = more => new Waker({ make, browser: async () => 4, ...more }), nap = () => new Promise(r => setTimeout(r, 310))
  let k = w(); await k.wake({ text: 'make the text bold' }); assert.deepEqual(seen, []); await nap(); await k.wake({ text: 'what does this page say' }); await nap(); await k.wake({ text: 'open gmail' }); assert.deepEqual(seen, [[4, 1]]); seen.length = 0
  k = w({ may: () => false }); await k.wake({ text: 'open gmail' }); assert.deepEqual(seen, []); list[1].z_index = 9; k = w(); await k.wake(); assert.deepEqual(seen.find(s => s[0] === 4), [4, 1])
})
