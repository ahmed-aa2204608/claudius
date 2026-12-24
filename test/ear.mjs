// Is a sentence sent whole, and soon after it is over? Uses computer-made speech, also with noise. No microphone, no Claude.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), dir = mkdtempSync(path.join(os.tmpdir(), 'qh-ear-')), app = path.join(dir, 'ear'), checks = [], R = 22050
execFileSync('clang', ['-c', '-fobjc-arc', '-fobjc-arc-exceptions', '-mmacosx-version-min=14.0', path.join(here, '../mac/Safe.m'), '-o', path.join(dir, 'Safe.o')]); execFileSync('swiftc', [path.join(dir, 'Safe.o'), '-import-objc-header', path.join(here, '../mac/Safe.h'), '-parse-as-library', '-O', '-swift-version', '5', '-suppress-warnings', '-target', `${process.arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macosx14.0`, '-D', 'TESTING', path.join(here, '../mac/Ear.swift'), path.join(here, 'listen.swift'), '-o', app])
const plain = t => t.toLowerCase().replace(/1st/g, 'first').replace(/2nd/g, 'second').replace(/\b5\b/g, 'five').replace(/favourite/g, 'favorite').replace(/[^a-z' ]+/g, ' ').replace(/\b(um|uh)\b/g, ' ').replace(/\s+/g, ' ').trim()
// noise: how loud the room is, in decibels. The speech itself is around -20.
function sound(name, voice, text, { noise, volume = 1, end = 4 } = {}) {
  const f = path.join(dir, `${name}.wav`); execFileSync('say', ['-v', voice, '-o', f, `--data-format=LEI16@${R}`, text]); const b = readFileSync(f), at = b.indexOf('data') + 8, n = (b.length - at) >> 1, all = new Float32Array(n + end * R)
  for (let i = 0; i < n; i++) all[i] = b.readInt16LE(at + i * 2) / 32768 * volume
  let last = n - 1; while (last > 0 && Math.abs(all[last]) < 0.01 * volume) last--
  if (noise) { const g = 10 ** (noise / 20) * 3.2; let y = 0; for (let i = 0; i < all.length; i++) { y = y * 0.9 + (Math.random() * 2 - 1) * 0.55; all[i] += y * g * 0.55 } }
  const o = Buffer.alloc(44 + all.length * 2); b.copy(o, 0, 0, 44); o.write('RIFF', 0); o.writeUInt32LE(o.length - 8, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(R, 24); o.writeUInt32LE(R * 2, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(all.length * 2, 40)
  for (let i = 0; i < all.length; i++) o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(all[i] * 32767))), 44 + i * 2)
  writeFileSync(f, o); return { f, seconds: all.length / R, over: last / R }
}
const only = process.argv[2], times = +(process.argv[3] ?? 1)        // node test/ear.mjs noisy 4: only these, several times
const hear = (name, ...a) => only && !name.includes(only) ? null : Promise.all(Array.from({ length: times }, (_, i) => hearOnce(times > 1 ? `${name} ${i + 1}` : name, ...a)))
async function hearOnce(name, voice, text, want, { most = 4.4, patience, ...how } = {}) {
  const s = sound(name, voice, text, how), p = spawn(app, [String(s.seconds + 3)], { env: { ...process.env, CLAUDIUS_SOUND: s.f, ...(patience && { PATIENCE: String(patience) }) } }); let out = ''; p.stdout.on('data', d => { out += d }); await new Promise(r => p.once('exit', r))
  const all = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)), sent = all.filter(l => l.done && l.text), late = sent.length ? sent.at(-1).at - s.over : NaN
  const good = sent.length === want.length && want.every((w, i) => plain(sent[i].text) === plain(w)) && !(late >= most); checks.push(good)
  console.log(good ? 'PASS' : 'FAIL', name, `· sent ${late.toFixed(1)} s after the last word · ${sent.map(l => l.text).join(' | ')}`, all.find(l => l.error)?.error ?? '')
}
{ const r = execFileSync(app, ['check'], { encoding: 'utf8' }).trim(); checks.push(/rules ok$/.test(r)); console.log(/rules ok$/.test(r) ? 'PASS' : 'FAIL', 'joining pieces and noticing half sentences', /ok$/.test(r) ? '' : r) }
const P = n => `[[slnc ${n}]]`, long = `I want you to watch this video, and ${P(1900)} um, look at the first five minutes ${P(1300)} and then tell me what is your favorite scene.`, whole = ['I want you to watch this video and look at the first five minutes and then tell me what is your favorite scene.']
await Promise.all([
  hear('long pauses', 'Samantha', long, whole), hear('long pauses, British voice', 'Daniel', long, whole), hear('long pauses, noisy room', 'Samantha', long, whole, { noise: -48 }), hear('long pauses, quiet voice', 'Samantha', long, whole, { volume: 0.12 })
])
await Promise.all([
  hear('short order', 'Samantha', 'Open my calendar.', ['Open my calendar.'], { most: 3.2 }), hear('one word', 'Samantha', `Stop.`, ['Stop.'], { most: 3.6 }),
  hear('two orders, one after the other', 'Samantha', `Open the second link. ${P(5000)} No, go back to the first page.`, ['Open the second link.', 'No, go back to the first page.']), hear('steady loud fan', 'Samantha', `Please open the settings page and look for the language.`, ['Please open the settings page and look for the language.'], { noise: -34, most: 5 }),
  hear('sent quickly', 'Samantha', 'Open my calendar.', ['Open my calendar.'], { most: 2.6, patience: 1.1 }), hear('silence sends nothing', 'Samantha', P(6000), [], { noise: -50, most: Infinity })
].map(p => p?.catch(e => { console.log('ERROR', e.message); checks.push(false) })))
// The key held down. down and up: seconds, from the start of the sound; up can also be given from the last word.
const afters = []
const first = (name, voice, text) => key(name, voice, text, [`key: ${text}`])
async function key(name, voice, text, want, { open = false, keys, up = 0, ...how } = {}) {
  if (only && !name.includes(only) && !['key', 'first'].includes(only)) return
  for (let i = 1; i <= times; i++) {
    const s = sound(`key ${name} ${i}`.replace(/\W+/g, '-'), voice, text, how), p = spawn(app, [String(s.seconds + 1)], { env: { ...process.env, ...(open ? { CLAUDIUS_SOUND: s.f } : { CLAUDIUS_KEY_SOUND: s.f, KEY_ONLY: '1' }), KEYS: keys ?? `0-${(s.over + up).toFixed(3)}` } }); let out = ''; p.stdout.on('data', d => { out += d }); await new Promise(r => p.once('exit', r))
    const all = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)), sent = all.filter(l => l.done && !l.dropped), got = sent.map(l => (l.held ? 'key: ' : '') + plain(l.text)), late = Math.max(...sent.filter(l => l.held).map(l => l.after), 0); if (!open) afters.push(late)
    const good = JSON.stringify(got) === JSON.stringify(want.map(w => (w.startsWith('key: ') ? 'key: ' : '') + plain(w.replace('key: ', '')))) && late < 700; checks.push(good); console.log(good ? 'PASS' : 'FAIL', `key: ${name}`, `· sent ${late} ms after letting go · ${sent.map(l => (l.held ? 'key: ' : '') + l.text).join(' | ')}`, all.find(l => l.error)?.error ?? '')
  }
}
// Short first words, said the moment the key goes down.
if (!only || only === 'first') { const list = ['Put the stars in the right tray instead.', 'Go back to the first page.', 'Do not send the message yet.', 'No, use the other one.'], was = checks.length; for (const v of ['Samantha', 'Daniel']) await Promise.all(list.map((t, i) => first(`first word ${i + 1}, ${v}`, v, t))); const part = checks.slice(was); console.log(`first words kept: ${part.filter(Boolean).length} of ${part.length}`) }
const both = 'Open the second link and do not close the first one.'; if (only === 'first') { rmSync(dir, { recursive: true, force: true }); process.exit(checks.every(Boolean) ? 0 : 1) }
await Promise.all([
  key('a sentence, let go at the last word', 'Samantha', both, [`key: ${both}`]), key('let go while the last word still sounds', 'Daniel', both, [`key: ${both}`], { up: -0.12 }), key('one word', 'Samantha', 'Mute.', ['key: Mute.']), key('noisy room', 'Samantha', both, [`key: ${both}`], { noise: -40 })
])
await Promise.all([
  key('a long pause stays one message', 'Samantha', `Look at this page ${P(4000)} and tell me the price.`, ['key: Look at this page and tell me the price.']), key('nothing said', 'Samantha', P(2500), ['key: '], { keys: '0-1.5' }),
  key('talk before and after it does not count', 'Samantha', `We should have lunch at noon today. ${P(1200)} Open my calendar. ${P(1600)} That was very nice of him.`, ['key: Open my calendar.', 'That was very nice of him.'], { open: true, keys: '2.9-5.0' }), key('a tap changes nothing', 'Samantha', 'Please open my calendar for next week.', ['Please open my calendar for next week.'], { open: true, keys: '0.8-0.9' })
].map(p => p?.catch(e => { console.log('ERROR', e.message); checks.push(false) })))
if (!only || only === 'key') for (const l of execFileSync(app, ['older'], { encoding: 'utf8' }).trim().split('\n')) { checks.push(l.startsWith('ok')); console.log(l.startsWith('ok') ? 'PASS' : 'FAIL', 'key: older recognition,', l.replace(/^\w+ /, '')) }
if (afters.length) { afters.sort((a, b) => a - b); console.log(`key, from letting go to the finished words: middle ${afters[afters.length >> 1]} ms, slowest ${afters.at(-1)} ms, ${afters.length} times`) }
rmSync(dir, { recursive: true, force: true }); console.log(`ear: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
