import assert from 'node:assert/strict'
import test from 'node:test'
import { everydayBrowser, mainProcess } from '../core/everyday.mjs'
import { Reach } from '../core/reach.mjs'

const P = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test('the person’s own copy is found among all that run', () => {
  const list = [`  11 ${P} --user-data-dir=/tmp/one --no-first-run`, `  12 ${P} --type=renderer --lang=en`, `  13 ${P} --headless=new`, `  14 ${P} Helper --type=gpu-process`, `  15 ${P} --restart`, '  16 /bin/zsh'].join('\n')
  assert.equal(mainProcess(list, P), 15); assert.equal(mainProcess(list.replace(/.*restart\n/, ''), P), null); assert.equal(mainProcess(`99 ${P}`, P), 99); assert.equal(mainProcess('', P), null)
})
test('a test without a browser of its own never gets the person’s', async () => {
  for (const env of [{ CLAUDIUS_NO_EVERYDAY: '1' }, { CLAUDIUS_FRESH: '1' }]) { Object.assign(process.env, env); assert.equal(await everydayBrowser(), null); for (const k of Object.keys(env)) delete process.env[k] }
})
test('opening goes to their own browser, without a look at it', async t => {
  const did = [], b = { name: 'Google Chrome', bundle_id: 'com.google.Chrome', process: async () => 5, open: async u => { did.push(u) }, front: async () => { did.push('front'); return true } }
  const driver = { call: async n => { did.push(n); return { ok: true, text: '', data: n === 'list_apps' ? { apps: [{ name: 'Google Chrome', bundle_id: 'com.google.Chrome', pid: 5 }] } : {} } } }
  let where = 'theirs', opened = []; const make = () => { const r = new Reach({ driver, ask: async () => 'yes', ownPort: 1, profile: null, browser: () => where, everyday: async () => b }); r.call = async (n, a) => { opened.push(a.url); return {} }; return r }
  const r = make(), go = async (...a) => { did.length = opened.length = 0; const x = await r.launch(a[0], {}, () => {}, a[1]); return [x?.did ?? null, did.filter(d => d !== 'list_apps').join(), opened.join()] }
  assert.deepEqual(await go('YouTube'), ['youtube.com is open in your browser.', 'https://www.youtube.com', '']); assert.deepEqual(await go('youtube', 'chrome'), ['youtube.com is open in your browser.', 'https://www.youtube.com', ''])
  assert.deepEqual(await go('youtube', 'safari'), [null, '', ''], 'another browser than theirs is for Claude to decide'); if (process.platform === 'darwin') for (const n of ['Chrome', 'my browser']) assert.deepEqual(await go(n), ['Google Chrome is open.', 'front', ''])
  where = 'separate'; assert.deepEqual(await go('youtube'), ['youtube.com is open in the Claudius browser.', '', 'https://www.youtube.com']); assert.deepEqual(await go('youtube', 'chrome'), ['youtube.com is open in your browser.', 'https://www.youtube.com', ''])
})
