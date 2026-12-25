// What the hands need for pointer steps in Mac apps: long lines cut into straight pieces, two pictures of a window compared,
// and how long the person has left mouse and keyboard alone.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { way } from './gestures.mjs'
import { helper as windows } from './os/win.mjs'
const run = promisify(execFile)

// The screen driver can only press, move straight and let go, and takes half a second for that. So a line by hand becomes a chain of
// straight drags, as few as possible: each goes on for as long as the line stays close to it, closer in a small drawing than in a
// large one. No piece is so short that two presses in a row would look like a double click.
export function legs(points, { smooth = false, least = 9 } = {}) {
  const p = way(points, { smooth, gap: smooth ? 4 : 1e9 }), far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), wide = i => Math.max(...p.map(q => q[i])) - Math.min(...p.map(q => q[i]))
  const off = Math.min(2.5, Math.max(0.7, Math.hypot(wide(0), wide(1)) * 0.008)), from = (a, b, q) => { const d = far(a, b); return d < 1 ? far(a, q) : Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / d }
  const out = [p[0]]; for (let i = 0; i < p.length - 1;) { let j = i + 1; while (j < p.length - 1 && p.slice(i + 1, j + 1).every(q => from(p[i], p[j + 1], q) <= off)) j++; out.push(p[j]); i = j }
  const line = out.filter((q, i) => !i || i === out.length - 1 || far(out[i - 1], q) >= least); if (line.length > 2 && far(line.at(-2), line.at(-1)) < least) line.splice(-2, 1)
  return line.slice(1).map((q, i) => [line[i], q])
}

// How many points of two pictures differ clearly. A blinking cursor is a few, a new line many. Infinity when the size changed.
// skip: rows at the top that do not count, because a title bar changes its look as soon as its window is used.
export function differ(a, b, skip = 0) {
  if (!a || !b) return NaN
  if (a.w !== b.w || a.h !== b.h) return Infinity
  let n = 0; for (let i = skip * a.w * a.n, j = skip * b.w * b.n; i < a.data.length; i += a.n, j += b.n) if (Math.abs(a.data[i] - b.data[j]) > 18 || Math.abs(a.data[i + 1] - b.data[j + 1]) > 18 || Math.abs(a.data[i + 2] - b.data[j + 2]) > 18) n++
  return n
}
export const SAME = 2, CLEAR = 40        // up to SAME points nothing changed; from CLEAR on it was more than a blinking cursor

// Milliseconds since the mouse or keyboard was last used. What the driver does with the real pointer counts as well.
export async function idle({ system = process.platform, helper = windows } = {}) {
  if (system === 'win32') { const r = await helper.ask('idle'); return r.ok && Number.isFinite(r.ms) ? r.ms : 0 }        // without an answer they may be typing right now, so nothing comes to the front
  try { const m = /"HIDIdleTime" = (\d+)/.exec((await run('ioreg', ['-c', 'IOHIDSystem', '-d', '4', '-r'], { maxBuffer: 1 << 26 })).stdout); return m ? Number(m[1]) / 1e6 : Infinity } catch { return Infinity }
}
// Milliseconds since a program was started. A large one can take half a minute until it shows its window.
export async function age(pid, { system = process.platform, helper = windows } = {}) {
  if (system === 'win32') { const r = await helper.ask('age', { pid }); return r.ok && Number.isFinite(r.ms) ? r.ms : Infinity }
  try { const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec((await run('ps', ['-o', 'etime=', '-p', String(pid)])).stdout.trim()); return m ? ((((+(m[1] ?? 0)) * 24 + +(m[2] ?? 0)) * 60 + +m[3]) * 60 + +m[4]) * 1000 : Infinity } catch { return Infinity }
}

// Single keys for text, for programs that do not say which of their fields has the cursor: the driver lets no text through there, but it does let keys.
// Null when the text has a letter that no key of its own stands for. The keyboard is the one the driver goes by, whatever language is set.
const UPPER = Object.fromEntries([...'~!@#$%^&*()_+{}|:"<>?'].map((c, i) => [c, "`1234567890-=[]\\;',./"[i]])), NAMED = { bracketleft: '[', bracketright: ']', plus: '+', minus: '-', hyphen: '-', period: '.', dot: '.', comma: ',', slash: '/', backslash: '\\', equal: '=', equals: '=', semicolon: ';', quote: "'", apostrophe: "'", grave: '`', backtick: '`', asterisk: '*', underscore: '_', percent: '%' }
export function stroke(c) {
  c = NAMED[String(c).toLowerCase()] ?? c; if (c === ' ') return { tool: 'press_key', args: { key: 'space' } }
  if (/^[a-z0-9`\-=[\]\\;',./]$/.test(c)) return { tool: 'press_key', args: { key: c } }
  const low = /^[A-Z]$/.test(c) ? c.toLowerCase() : UPPER[c]; return low ? { tool: 'press_key', args: { key: low, modifiers: ['shift'] } } : null
}
export const strokes = (text, most = 120) => { const l = [...String(text)]; if (!l.length || l.length > most) return null; const out = l.map(stroke); return out.every(Boolean) ? out : null }

// What the driver says is meant for programmers. Claude gets the part of it that says what is wrong, and none of the driver's own switches, which it cannot use.
export function plainly(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').replace(/^run_steps: step \d+ of \d+ failed;.*?not run /, '').replace(/(^|\s)\d+\. \w+ (ok|ERROR)( \([\w ]+\))?: /g, ' ').trim()
  if (/no_focused_text_input|not a text input/.test(t)) return 'Nothing was typed: this app does not say that one of its fields has the cursor. Give the field itself: its name, or x and y of it in the picture.'
  if (/Unknown key name/.test(t)) return `There is no key called “${/Unknown key name: (.*?)\. Use/.exec(t)?.[1] ?? ''}”. Use names such as return, tab, escape, space, delete, up, down, home, f1, or one letter, digit or sign.`
  const out = t.split(/(?<=[.!?…])\s+/).filter(l => !/delivery_mode|element_token|window_id|cua.?driver|get_window_state|foreground|run_steps|\bpid\b.*;|\(reason:/i.test(l)).join(' ').trim(); return out || t
}
