// Saying something while a video talks: are orders heard, and are the video's own words left alone?
// Made voices, mixed together. The rules are the ones start.mjs uses. No microphone, no Claude.
// Usage: node test/over.mjs [how much louder you are than the video, in decibels]
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { called, order, spotted } from '../core/words.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), dir = mkdtempSync(path.join(os.tmpdir(), 'qh-over-')), app = path.join(dir, 'ear'), R = 22050, over = +(process.argv[2] ?? 6), checks = []
execFileSync('clang', ['-c', '-fobjc-arc', '-fobjc-arc-exceptions', '-mmacosx-version-min=14.0', path.join(here, '../mac/Safe.m'), '-o', path.join(dir, 'Safe.o')])
execFileSync('swiftc', [path.join(dir, 'Safe.o'), '-import-objc-header', path.join(here, '../mac/Safe.h'), '-parse-as-library', '-O', '-swift-version', '5', '-suppress-warnings', '-target', `${process.arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macosx14.0`, '-D', 'TESTING', path.join(here, '../mac/Ear.swift'), path.join(here, 'listen.swift'), '-o', app])
const STORY = 'A long time ago the four villages lived in peace, and the old miller told stories to the children every evening. Then one winter the river froze, and nobody could reach the market. The youngest of them took a lantern and walked over the ice. She did not know how far it was, but she kept walking until the morning came. On the other side stood a tall gate, and behind it a garden where it was already summer.'
let n = 0; const speech = (voice, text) => { const f = path.join(dir, `${n++}.wav`); execFileSync('say', ['-v', voice, '-o', f, `--data-format=LEI16@${R}`, text]); const b = readFileSync(f), at = b.indexOf('data') + 8, o = new Float32Array((b.length - at) >> 1); for (let i = 0; i < o.length; i++) o[i] = b.readInt16LE(at + i * 2) / 32768; return o }
const save = (f, all) => { const o = Buffer.alloc(44 + all.length * 2); o.write('RIFF', 0); o.writeUInt32LE(o.length - 8, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(R, 24); o.writeUInt32LE(R * 2, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(all.length * 2, 40); for (let i = 0; i < all.length; i++) o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(all[i] * 32767))), 44 + i * 2); writeFileSync(f, o) }
const story = speech('Daniel', STORY)
async function run(name, say, want, at = 6) {
  const all = Float32Array.from(story, v => v * 0.5 * 10 ** (-over / 20)), me = say ? speech('Samantha', say) : []; for (let i = 0; i < me.length; i++) all[i + at * R] = (all[i + at * R] ?? 0) + me[i] * 0.5
  const f = path.join(dir, `${n++}.wav`); save(f, all); const p = spawn(app, [String(all.length / R + 2)], { env: { ...process.env, CLAUDIUS_SOUND: f, LOUD: '1' } }); let out = ''; p.stdout.on('data', d => { out += d }); await new Promise(r => p.on('exit', r))
  const lines = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)); let found = null, when = 0, hush = null, text = ''
  for (const l of lines) { if (l.hush) hush ??= l.at; if (!l.text || found) continue; const c = called(l.text), o = c !== null ? order(c) ?? (c.split(' ').length > 3 ? `“${c}”` : null) : l.done ? order(l.text) ?? spotted(l.text) : spotted(l.text); if (o) { found = o; when = l.at; text = l.text } }
  const spoken = at + me.length / R, good = typeof want === 'function' ? want(found, hush) : found === want; checks.push(good)
  if (process.env.TRACE) console.log(out)
  console.log(good ? 'PASS' : 'FAIL', name, '·', found ? `${found}, ${(when - spoken).toFixed(1)} s after the last word` : 'no order', hush ? `· other sound off ${(hush - at).toFixed(1)} s after you began` : '', good ? '' : `· heard: ${(text || lines.findLast(l => l.text)?.text || '').slice(0, 400)}`)
}
const half = (list, k) => list.filter((_, i) => i % 2 === k), tests = [
  ['stop the video', 'Stop the video.', f => f === 'halt' || f === 'stop'], ['close the audio', 'Close the audio of the video.', 'mute'], ['stop', 'Stop. Stop!', 'stop'], ['mute', 'Mute the video.', 'mute'],
  ['by name', 'Claudius, stop the video.', f => f === 'halt' || f === 'stop'], ['by name, something else', 'Claudius, skip to the last minute.', (f, h) => /last minute/i.test(f ?? '') || h !== null], ['pause the video', 'Can you pause the video?', 'halt'], ['the story alone', '', null]]
for (const k of [0, 1]) await Promise.all(half(tests, k).map(t => run(...t)))
rmSync(dir, { recursive: true, force: true }); console.log(`over (${over} dB): ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
