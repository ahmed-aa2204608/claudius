// Keeps a longer task honest. Claude lists its parts, and while a part is open
// the task does not end: Claudius sends Claude back to it, a few times.
import { EventEmitter } from 'node:events'

const LIMIT = 3, ALL = 10        // how often it is sent back without getting any further, and in one job at all. In a job the check at the end counts with it (see persist.mjs)
const HANDED = /\b(?:said no|off limits|closed|not allowed|password|sign|code|permission|user|robot|captcha|card)\b/i
export class Goals extends EventEmitter {
  parts = []; #sent = 0; #all = 0; #at = 0; #mark = 0; #pushed = new Set(); #loose = new Map()
  shared = null; moves = () => 0; steps = null        // how many steps got it further, and how many were tried at all (see persist.mjs)
  tools = [{ name: 'parts', description: 'For a task with several parts, or one that takes a while: list everything the user asked for, so that nothing is left out. Call it once at the start, together with your first other tool call, and again to mark parts done. A part is stuck only after you tried at least three really different ways, or when it is off limits or needs the user.', inputSchema: { type: 'object', properties: {
    list: { type: 'array', maxItems: 40, items: { type: 'string' }, description: 'All parts, a few words each. This replaces the old list.' },
    done: { type: 'array', items: { type: 'integer' }, description: 'Numbers of the parts that are completely finished, counted from 1.' },
    stuck: { type: 'array', items: { type: 'object', required: ['part', 'tried'], properties: { part: { type: 'integer' }, tried: { type: 'string', description: 'The different ways you tried, and what happened each time.' } } } } } } }]

  async call(name, { list, done = [], stuck = [] }) {
    if (list) { this.parts = this.#anew(list.map(text => String(text).slice(0, 200))); this.#mark = this.steps?.() ?? 0; this.#pushed.clear() }
    const wrong = [...done, ...stuck.map(s => s.part)].find(n => !this.parts[n - 1]); if (wrong !== undefined) return { error: `There is no part ${wrong}.` }
    // What the person crossed out stays crossed out, whatever Claude says of it.
    const out = new Set([...done, ...stuck.map(s => s.part)].filter(n => this.parts[n - 1].state === 'skipped'))
    if (done.some(n => !out.has(n) && this.parts[n - 1].state !== 'done')) this.shared?.gotOn()
    for (const n of done) if (!out.has(n)) this.parts[n - 1].state = 'done'
    for (const s of stuck) { if (String(s.tried ?? '').trim().length < 12) return { error: 'Say what you tried.' }
      // Given up without a single step since the list was changed last. Asked once for each part, because some things are really closed.
      if (this.steps && this.steps() === this.#mark && !this.#pushed.has(s.part) && !HANDED.test(s.tried)) { this.#pushed.add(s.part); return { error: `Nothing was tried for part ${s.part} since the list was changed last. Try a way now. If it is off limits or only the user can do it, say so in tried.` } }
      if (!out.has(s.part)) this.parts[s.part - 1].state = 'stuck' }
    if (done.length || stuck.length) { this.#sent = 0; this.#mark = this.steps?.() ?? 0 }
    this.emit('change', this.view); const open = this.#open()
    return { open: open.length ? open : 'none', ...(out.size && { crossedOut: `The user crossed out part ${[...out].join(' and ')}, so it does not count as done. If you did it before you knew that, tell them.` }) }
  }
  get open() { return this.#open().length + this.#loose.size }
  get count() { const all = this.parts.filter(p => p.state !== 'skipped'); return { done: all.filter(p => p.state !== 'open').length, all: all.length } }
  get view() { return { ...this.count, list: this.parts.map(({ text, state }) => ({ text, state })) } }
  // Claude may write its list anew. What the user crossed out stays crossed out, and what they added stays on it.
  #anew(list) {
    const same = t => t.trim().toLowerCase(), was = t => this.parts.find(p => same(p.text) === same(t)), next = list.map(text => { const p = was(text); return { text, state: p?.state === 'skipped' ? 'skipped' : 'open', added: !!p?.added } })
    return [...next, ...this.parts.filter(p => p.added && !next.some(n => same(n.text) === same(p.text)))]
  }
  // The user changes the list by hand: crosses out a step, puts one back, or adds one. Gives what Claude is told, and
  // whether it has to read that before it does anything else: always when a step goes, because Claude may have asked for several
  // steps at once already. Null if there is nothing to change.
  change({ skip, back, add }) {
    const n = Number(skip ?? back), p = this.parts[n - 1], text = typeof add === 'string' ? add.replace(/\s+/g, ' ').trim().slice(0, 200) : ''; let tell, atOnce = false
    if (text) { if (!this.parts.length || this.parts.length >= 40) return null; this.parts.push({ text, state: 'open', added: true }); tell = `the user added part ${this.parts.length} to the list: “${text}”. Do it as well, and mark it done like the others.` }
    else if (skip !== undefined && p?.state === 'open') { atOnce = true; p.state = 'skipped'; tell = `the user crossed out part ${n}, “${p.text}”. Leave it out from now on, without undoing anything.${this.#open().length ? ' Carry on with the parts that are still open.' : ' Nothing else is open, so finish here.'}` }
    else if (back !== undefined && p?.state === 'skipped') { p.state = 'open'; tell = `the user put part ${n} back on the list: “${p.text}”. Do it after all.` }
    else return null
    this.fresh(); this.emit('change', this.view); return { tell, atOnce }
  }
  #open() { return this.parts.map((p, i) => p.state === 'open' && `${i + 1}. ${p.text}`).filter(Boolean) }

  // The check at the end saw in the finished file that all is there. Then nobody is sent back only to tick it off.
  settle() { if (!this.open) return; for (const p of this.parts) if (p.state === 'open') p.state = 'done'; this.emit('change', this.view) }
  get torn() { return this.#loose.size > 0 }

  // Tools say so themselves when something was left half done, such as a video that broke off.
  loose(key, text) { if (text) this.#loose.set(key, text); else this.#loose.delete(key) }

  // Called when Claude thinks it is finished. Gives what to tell it, or null.
  unfinished() {
    const open = this.#open(), loose = [...this.#loose.values()]; if ((!open.length && !loose.length) || (this.shared ? this.shared.spent : this.#all >= ALL)) return null
    const now = this.moves(); if (now > this.#at) this.#sent = 0; this.#at = now; if (this.#sent >= LIMIT) return null        // a long job that gets on is never cut
    this.#sent++; this.#all++; this.shared?.sentBack(); this.#loose.clear()
    return `(From Claudius, not from the user: this is not finished yet.${open.length ? ` Still open: ${open.join('; ')}.` : ''}${loose.length ? ` ${loose.join(' ')}` : ''} Carry on from where you are and finish it. If a way did not work, use a different one. If something is done, mark it done with parts. If the user has said meanwhile to leave something, leave it. If it really cannot be done, mark it stuck with what you tried, and tell the user plainly.)`
  }
  clear() { this.parts = []; this.#sent = this.#all = this.#at = this.#mark = 0; this.#pushed.clear(); this.#loose.clear(); this.emit('change', this.view) }
  // The user said something new: the list stays, but the counting starts again.
  fresh() { this.#sent = this.#all = 0 }
}
