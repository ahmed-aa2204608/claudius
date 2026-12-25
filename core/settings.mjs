// The person's own choices, kept in one small private file on this computer.
import { EventEmitter } from 'node:events'
import path from 'node:path'
import { home } from './place.mjs'
import { load, save as store } from './store.mjs'
import { SECRET, plainName } from './words.mjs'

const ROOM = 2000        // letters of standing instructions
const EMPTY = new Set('i im ive my me we our you your that the a an to is am are be it its of in on for and or do dont please always never like want prefer about where what'.split(' '))
const content = s => { const all = String(s).toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.length > 3 ? w.replace(/s$/, '') : w), some = all.filter(w => !EMPTY.has(w)); return some.length ? some : all }

export const PLAIN = { text: '#f4f7f5', back: '#0d1512', size: 'normal' }, EARLIER = { text: '#f0f7f5', back: '#10201f' }        // the normal colours before the new look
// access: null until the person has chosen, then ask or full. browser: where websites open, in theirs or in a separate one.
// countdown: with full access, the seconds before a risky step is done by itself, or wait: never without a yes.
// history: what is asked and answered is kept for 90 days, see core/past.mjs. log: each step is written into a log for each day, and
// Claude Code keeps its own copy of the conversation, both for finding faults; see core/log.mjs.
// fast: works in theirs through Chrome's own connection, for which Chrome asks. It was called own before.
const START = { speed: 'fast', model: 'quick', instructions: '', access: null, countdown: 4, browser: 'theirs', fast: false, listen: false, dictate: false, show: true, suggest: true, history: true, log: true, patience: 'normal', ...PLAIN }
export const connects = s => s.browser === 'theirs' && s.fast
export const MODELS = { quick: 'haiku', balanced: 'sonnet', careful: 'opus' }
export const GAPS = { calm: 1100, medium: 350, fast: 0 }        // milliseconds of rest between steps
export const WAITS = { short: 1.1, normal: 2.2, long: 3.5 }        // seconds of silence before what was said is sent
const ONE_OF = { patience: Object.keys(WAITS), speed: Object.keys(GAPS), model: Object.keys(MODELS), size: ['small', 'normal', 'large'], access: ['ask', 'full'], countdown: [4, 10, 'wait'], browser: ['theirs', 'separate'] }

const light = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

export class Settings extends EventEmitter {
  #file = path.join(home, 'settings.json')
  // first: what counts instead until the person chooses. On Windows websites open in the separate browser, because pages in theirs can only be opened there.
  constructor(first = {}) { super(); this.now = { ...START, ...first }; const kept = load(this.#file); if (kept) try { if (kept.text === EARLIER.text && kept.back === EARLIER.back) Object.assign(kept, { text: PLAIN.text, back: PLAIN.back }); this.change(kept, false) } catch {} }

  get gap() { return GAPS[this.now.speed] }
  get wait() { return WAITS[this.now.patience] }

  // Keeps what is valid. Returns a reason if something was not.
  change(wish, save = true) {
    const next = { ...this.now }
    if (wish.plain === true) Object.assign(next, PLAIN)
    if (typeof wish.own === 'boolean') Object.assign(next, { browser: 'theirs', fast: wish.own })        // from an earlier version, and from the bar's switch
    for (const [k, list] of Object.entries(ONE_OF)) if (wish[k] !== undefined && wish[k] !== null) { if (!list.includes(wish[k])) return `${k} must be one of: ${list.join(', ')}.`; next[k] = wish[k] }
    for (const k of ['text', 'back']) if (wish[k] !== undefined) { if (!/^#[0-9a-f]{6}$/i.test(wish[k])) return 'Give colours like #1a2b3c.'; next[k] = wish[k].toLowerCase() }
    if (contrast(next.text, next.back) < 4) return 'Those two colours are too close to read. Pick a lighter or darker one.'
    for (const k of ['fast', 'listen', 'dictate', 'show', 'suggest', 'history', 'log']) if (typeof wish[k] === 'boolean') next[k] = wish[k]
    if (wish.instructions !== undefined) next.instructions = String(wish.instructions).trim().slice(0, ROOM)
    const old = this.now; this.now = next
    if (save) store(this.#file, next)
    this.emit('change', next, old)
    return null
  }

  // “Remember that ...” and “forget that ...”: a line more or less in the standing instructions, where the person can also
  // read and change it. Only their own words get there, never something Claude wrote. Gives what to tell them, or null.
  keep({ add, drop }) {
    const lines = this.now.instructions.split('\n').map(l => l.trim()).filter(Boolean), short = l => l.length > 90 ? `${l.slice(0, 88)}…` : l
    if (add) {
      if (SECRET.test(add)) return { no: 'I don’t save passwords, codes or card numbers. Nothing was kept.' }
      if (lines.some(l => plainName(l) === plainName(add))) return { did: `I already know: “${short(add)}”.` }
      if ([...lines, add].join('\n').length > ROOM) return { no: 'There is no room for more. Shorten the text under the three dots first.' }
      this.change({ instructions: [...lines, add].join('\n') }); return { did: `I’ll remember: “${short(add)}”.`, now: add }
    }
    const said = content(drop), fits = lines.map(l => { const have = content(l); return { l, n: said.filter(w => have.includes(w)).length } }).filter(f => said.length && f.n / said.length >= 0.6).sort((a, b) => b.n - a.n)
    if (!fits.length) return null
    if (fits[1]?.n === fits[0].n) return { no: `More than one thing fits: ${fits.filter(f => f.n === fits[0].n).slice(0, 3).map(f => `“${short(f.l)}”`).join(', ')}. Say a little more of it.` }
    this.change({ instructions: lines.filter(l => l !== fits[0].l).join('\n') }); return { did: `Forgotten: “${short(fits[0].l)}”.`, now: `no longer: ${fits[0].l}` }
  }

  // What Claude may change when asked. Standing instructions, the model,
  // full access and the use of their own Chrome stay with the person.
  tools = [{ name: 'adjust', description: 'Change how your text looks on the screen or how fast you work. Only when the user asks for it.', inputSchema: { type: 'object', properties: {
    text: { type: 'string', description: 'Text colour, such as #ffffff.' }, back: { type: 'string', description: 'Background colour.' }, size: { type: 'string', enum: ONE_OF.size, description: 'Text size.' },
    speed: { type: 'string', enum: ONE_OF.speed, description: 'calm is easy to follow with the eye.' }, show: { type: 'boolean', description: 'Whether the pointer shows where you click.' }, patience: { type: 'string', enum: ONE_OF.patience, description: 'How long to wait when the user pauses while talking.' }, plain: { type: 'boolean', description: 'Back to the normal colours and size.' } } } }]
  async call(name, { text, back, size, speed, plain, show, patience }) { const wrong = this.change({ text, back, size, speed, plain, show, patience }); return wrong ? { error: wrong } : { done: true } }
}
