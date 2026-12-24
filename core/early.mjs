// Begins with the first steps of a job while Claude is still writing the later ones.
// Every step goes through the hands as always. What is new is only when it starts.
import { EventEmitter } from 'node:events'

const EARLY = { act: ['app'], web_act: [] }        // the tools this works for, and what has to be known before the first step

// Picks the finished parts out of a tool call that is still being written.
export class Reader {
  #text = ''; #at = 0; #deep = 0; #quoted = false; #skip = false; #from = 0; #key = null; #inSteps = false
  known = {}; steps = []
  push(piece) {
    this.#text += piece
    for (; this.#at < this.#text.length; this.#at++) {
      const c = this.#text[this.#at]
      if (this.#quoted) { if (this.#skip) this.#skip = false; else if (c === '\\') this.#skip = true; else if (c === '"') this.#quoted = false; continue }
      if (c === '"') { this.#quoted = true; continue }
      if (c === '{' || c === '[') { this.#deep++; if (this.#deep === 1) this.#from = this.#at + 1; if (this.#deep === 2 && this.#key === 'steps' && c === '[') this.#inSteps = true; if (this.#deep === 3 && this.#inSteps) this.#from = this.#at; continue }
      if (c === '}' || c === ']') {
        if (this.#deep === 3 && this.#inSteps) this.steps.push(JSON.parse(this.#text.slice(this.#from, this.#at + 1)))
        if (this.#deep === 2 && this.#inSteps) { this.#inSteps = false; this.#key = null; this.#from = this.#at + 1 }
        if (this.#deep === 1) this.#value(); this.#deep--; continue
      }
      if (this.#deep !== 1) continue
      if (c === ':') { this.#key = JSON.parse(this.#text.slice(this.#from, this.#at)); this.#from = this.#at + 1 }
      if (c === ',') { this.#value(); this.#from = this.#at + 1 }
    }
    return this
  }
  #value() { if (this.#key === null) return; this.known[this.#key] = JSON.parse(this.#text.slice(this.#from, this.#at)); this.#key = null }
}

// A list of steps that is still growing. The hands take them one by one and wait for the next.
export class Flow {
  flow = true; open = true; cut = false; list = []; #shape = s => s
  add(steps) { this.list.push(...steps) }
  end() { this.open = false; this.ended?.() }
  drop() { this.cut = true; this.end() }              // the rest will never come, and nothing more of it is done
  map(shape) { this.#shape = shape; return this }
  get(i) { return i < this.list.length ? this.#shape(this.list[i]) : undefined }
  get length() { return this.list.length }
  slice(n) { return this.list.slice(n) }
  whole() { return this.open ? this.wholly ??= new Promise(r => { this.ended = r }) : Promise.resolve() }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const brief = s => `${s.do ?? ''} ${s.name ?? s.text ?? s.to ?? (s.x !== undefined ? `${s.x},${s.y}` : '')}`.trim().slice(0, 80)

export class Early extends EventEmitter {
  #now = null        // the job that has begun and that Claude Code has not asked for yet
  #writing = null; #lost = null; #busy = 0
  constructor({ begin, may = () => true }) { super(); Object.assign(this, { begin, may }) }

  // What Claude is writing, piece by piece.
  message() { this.#writing = null; this.lose(); this.first = true }
  tool(id, name) {
    this.#writing = this.first && EARLY[name] && !this.#busy && !this.#now && !this.#lost ? { id, name, reader: new Reader(), taken: 0 } : null
    if (name !== 'parts') this.first = false           // only the first job of a message: a second one has to wait for it
  }
  piece(text) {
    const w = this.#writing; if (!w) return
    try { w.reader.push(text) } catch { this.#writing = null; return }          // not readable: the ordinary way then, or what is left of it
    const { steps, known } = w.reader
    if (!w.job && steps.length && EARLY[w.name].every(k => known[k] !== undefined) && this.may()) {
      const flow = new Flow(), args = { ...known, steps: flow }, job = w.job = this.#now = { name: w.name, args, flow, at: Date.now() }
      job.taken = new Promise(r => { job.take = r })
      flow.add(steps); w.taken = steps.length
      job.result = Promise.resolve().then(() => this.begin(w.name, args)).catch(e => ({ error: e.message })); this.emit('began', w.name)
    } else if (w.job && steps.length > w.taken) { w.job.flow.add(steps.slice(w.taken)); w.taken = steps.length }
  }

  // Claude Code asks for a job. Gives the one that already runs when it is the same, or null.
  take(name, args) {
    const j = this.#now; if (!j || j.name !== name) { this.lose(); return null }
    const n = j.flow.length, steps = Array.isArray(args.steps) ? args.steps : []
    if (!same(steps.slice(0, n), j.flow.list) || EARLY[name].some(k => !same(args[k], j.args[k]))) { this.lose(); return null }
    this.#now = this.#writing = null; j.flow.add(steps.slice(n)); Object.assign(j.args, { ...args, steps: j.flow }); j.flow.end(); j.take(true)
    return j
  }

  // The message broke off, so nobody will ask for this job. It ends, and Claude is told what was done.
  lose() {
    const j = this.#now; if (!j) return; this.#now = null; this.#writing = null; j.flow.drop(); j.take(false)
    this.#lost = j.result.then(() => { if (!j.flow.did) this.#lost = null; return j.flow })
  }
  // What was done of a job that broke off. Told once.
  async left() {
    const flow = await this.#lost; this.#lost = null; if (!flow?.did) return null
    return `An earlier message of yours broke off while its steps were already being carried out. Done: ${flow.list.slice(0, flow.did).map((s, i) => `${i + 1}. ${brief(s)}`).join('; ')}.`
  }
  get losing() { return !!this.#lost }
  // A step that needs a yes waits until it is certain that Claude really asks for it.
  get open() { return !!this.#now }
  certain() { return this.#now ? this.#now.taken : Promise.resolve(true) }
  busy(n) { this.#busy += n }
}
