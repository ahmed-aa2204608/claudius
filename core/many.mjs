// Many small questions to Claude, side by side. Each goes to a conversation of its own that has no tools, no hands, no memory
// and nothing but the text it is asked about. So an order that somebody hid in a document has nobody to carry it out: what
// comes back is only text, and whoever asked takes from it only what fits.
import os from 'node:os'
import { LiveSession } from './session.mjs'
import { say } from './xml.mjs'

const LATE = 180000
// One question. still() turns false when the person pressed Stop or said something new; then the question is dropped at once.
export function ask({ system, text, model = 'sonnet', effort = 'low' }, { still = () => true, command = process.env.CLAUDIUS_CLAUDE ?? 'claude', usage = () => {} } = {}) {
  return new Promise((ok, bad) => {
    const s = new LiveSession({ command, model, effort, systemPrompt: system, cwd: os.tmpdir(), allow: [] }); let words = '', over = false
    const end = (f, x) => { if (over) return; over = true; clearInterval(tick); clearTimeout(late); s.close(); setTimeout(() => s.child?.kill(), 3000).unref(); f(x) }
    const tick = setInterval(() => { if (!still()) { s.child?.kill(); end(bad, Object.assign(new Error('stopped'), { stopped: true })) } }, 100), late = setTimeout(() => { s.child?.kill(); end(bad, new Error('It took too long.')) }, LATE)
    s.on('words', w => { words += w }); s.on('usage', u => usage(u)); s.on('problem', m => end(bad, new Error(m))); s.on('closed', () => end(bad, new Error('Claude ended without an answer.')))
    s.on('turnEnd', m => m.is_error ? end(bad, Object.assign(new Error(String(m.result ?? m.subtype).slice(0, 200)), { limit: /limit|usage|credit|log ?in|authenticat/i.test(String(m.result)) })) : end(ok, { text: words, out: m.usage?.output_tokens ?? 0, in: (m.usage?.input_tokens ?? 0) + (m.usage?.cache_read_input_tokens ?? 0) + (m.usage?.cache_creation_input_tokens ?? 0) }))
    s.start(); s.say(text)
  })
}
// Several of them, a few at once. jobs: [{ system, text, ... , take(text) }]. One that fails is asked once more; what is then still missing,
// the caller sees by itself, because take never came. When most of the plan's limit is used, only two go at once.
export class Many {
  constructor({ at = 6, one = ask } = {}) { this.at = at; this.one = one; this.used = 0; this.calls = 0; this.tokens = { in: 0, out: 0 } }
  async run(jobs, { still = () => true, step = () => {} } = {}) {
    process.setMaxListeners(Math.max(process.getMaxListeners(), 60)); let next = 0, done = 0, broke = null; const usage = u => { const w = u.unifiedWindows ?? {}; this.used = Math.max(this.used, w.five_hour?.utilization ?? 0, w.seven_day?.utilization ?? 0) }
    const go = async no => {
      while (next < jobs.length && !broke) {
        if (no >= 2 && this.used >= 0.8) return; const job = jobs[next++]
        for (let turn = 0; turn < 2 && !broke; turn++) try { this.calls++; const r = await this.one(job, { still, usage }); this.tokens.in += r.in ?? 0; this.tokens.out += r.out ?? 0; job.take(r.text); break } catch (e) { if (e.stopped || !still()) broke = Object.assign(new Error('stopped'), { stopped: true }); else if (e.limit) broke = say(`Claude could not go on: ${e.message}`); else if (turn && !done) broke = say(`Claude could not be asked: ${e.message}`) }
        step(++done, jobs.length)
      }
    }
    await Promise.all(Array.from({ length: Math.min(this.at, jobs.length) }, (_, i) => go(i))); if (broke) throw broke
  }
}
