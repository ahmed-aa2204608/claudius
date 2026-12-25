// Does a file that is dragged with the real mouse reach the bar? Usage: node test/drop.mjs <folder with "Claudius Test.app">
// It moves the real mouse for a few seconds, over a window of its own. So it runs only when nobody has touched the Mac for two minutes.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { ScreenDriver } from '../core/driver.mjs'
import { real, wait } from './real.mjs'

const folder = process.argv[2], dir = mkdtempSync(path.join(os.tmpdir(), 'qh-drop-')), file = path.join(dir, 'prices.csv'), checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }
const idle = () => +/HIDIdleTime"? = (\d+)/.exec(execFileSync('ioreg', ['-c', 'IOHIDSystem'], { encoding: 'utf8' }))[1] / 1e9
if (idle() < 120) { console.log(`Somebody used the Mac ${Math.round(idle())} s ago. Not now.`); process.exit(2) }
writeFileSync(file, 'a,b\n1,2\n'); execFileSync('swiftc', ['-o', path.join(dir, 'drag'), new URL('./drag.swift', import.meta.url).pathname.replaceAll('%20', ' ')], { stdio: 'ignore' })
const driver = new ScreenDriver(); await driver.start(); const may = await driver.permissions(); if (!may.control) { console.log('The driver may not use the mouse here.'); driver.close(); process.exit(2) }
const source = spawn(path.join(dir, 'drag'), [file], { stdio: ['pipe', 'pipe', 'ignore'] }), said = []; let mine = 0; readline.createInterface({ input: source.stdout }).on('line', l => said.push(l)); for (let i = 0; i < 60 && !said.length; i++) await wait(50); const [id, pid, high, top, left] = said[0].match(/\d+/g).map(Number)
try {
  for (const [name, env] of [['without watching for it', { CLAUDIUS_NO_CATCH: '1' }], ['on the wreath', {}], ['on the open tablet', {}]]) {
    const b = await real(folder, { env: { ...env, CLAUDIUS_ALONG: '0.5' } }); await b.fresh({ also: [{ type: 'files', list: [] }] }); if (/open/.test(name)) { await b.js('(native.attending(true),native.focus(),1)'); await wait(500) } else { await b.js(`(document.body.dataset.kind==='full'&&document.getElementById('tips').click(),1)`); await wait(500) }
    const [x, y] = (await b.ask('mouse')).match(/nest (-?\d+) (-?\d+)/).slice(1).map(Number), to = /open/.test(name) ? [x - 60, y + 58] : [x, y], bar = high - 700; said.length = 1; if (idle() < (mine ? (Date.now() - mine) / 1000 - 1 : 100)) throw new Error('Somebody came back.')        // its own drag counts as use too, so only what came after that
    const look = await driver.call('get_window_state', { pid, window_id: id, include_screenshot: true }), k = (look.data.screenshot_width ?? 900) / 900
    const r = await driver.call('drag', { pid, window_id: id, from_x: 120 * k, from_y: (600 + bar) * k, to_x: (to[0] - left) * k, to_y: (to[1] - top) * k, duration_ms: 1600, steps: 60, delivery_mode: 'foreground' }); mine = Date.now(); await wait(700)
    const got = b.desk.posts.find(p => p.path === '/files')?.body; console.log('   ', r.ok, r.text.slice(0, 200).replaceAll('\n', ' '), said.slice(1).join(', '), JSON.stringify(got ?? null))
    if (/without/.test(name)) ok('a window that lets the mouse through never gets the drop', !got); else ok(`dropped ${name}, the file arrives as a path`, got?.add?.[0]?.endsWith('/prices.csv') && Object.keys(got).length === 1, `kind ${await b.js('document.body.dataset.kind')}`); await b.close(); if (r.text.includes('unavailable')) break
  }
} catch (e) { console.log('ERROR', e.message); checks.push(false) }
source.stdin.end(); driver.close(); rmSync(dir, { recursive: true, force: true }); console.log(`drop: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
