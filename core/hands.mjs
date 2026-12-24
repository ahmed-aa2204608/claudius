// The hands: every action passes through here, so pause, steer and stop work
// instantly and do not depend on the model choosing to obey.
import { EventEmitter } from 'node:events'

// Goes on when nothing speaks against it. A pause is not a stop: it is waited out, and the time does not count.
// Gives the milliseconds of the pause, or null when the user stopped this or said something new.
export async function onward(ctx) { if (ctx.still()) return 0; const t = Date.now(); return await ctx.ready() ? Date.now() - t : null }

// Their words come right after this result. Without the second half, Claude at times took “only four, not ten” for a remark.
export const NEWS = 'The user just said something new, which you read next. It is about this task and changes it: do it their way now, also where that goes against what they asked before.'
export class Hands extends EventEmitter {
  constructor(driver) {
    super()
    this.driver = driver
    this.paused = false
    this.epoch = 0            // goes up on every stop; older batches may not act
    this.pendingSteers = new Set()
    this.waiters = new Set()
    this.tail = Promise.resolve()
    this.gap = () => 0        // rest between steps, for people who want to follow along
  }

  pause() { if (!this.paused) { this.paused = true; this.emit('state', 'paused') } }

  resume() { if (this.paused) { this.paused = false; this.#wake(); this.emit('state', 'running') } }

  // Drop the current batch and anything queued behind it.
  stop() { this.epoch++; this.paused = false; this.pendingSteers.clear(); this.#wake(); this.emit('state', 'stopped') }

  // The user said something new: finish the action in progress, then hand back.
  steer(id) { this.pendingSteers.add(id) }
  steerDelivered(id) { this.pendingSteers.delete(id) }

  #wake() { for (const w of this.waiters) w(); this.waiters.clear() }

  async #unpaused(epoch) { while (this.paused && this.epoch === epoch) await new Promise(r => this.waiters.add(r)) }

  // Last check right before touching anything, for example after a question.
  async ready(epoch = this.epoch) { await this.#unpaused(epoch); return this.epoch === epoch && !this.pendingSteers.size }

  // steps is a list, or a flow of steps that Claude is still writing. check looks at each step of a flow as soon as it is known.
  run(steps, check = () => null) {
    const epoch = this.epoch
    const job = this.tail.then(() => this.#run(steps, epoch, check))
    this.tail = job.catch(() => {})
    return job
  }

  async #run(steps, epoch, check) {
    const done = [], flow = steps.flow ? steps : null; let seen = 0
    const finish = async (status, note) => { if (flow) await flow.whole(); return { status, note, done, notDone: steps.slice(done.length) } }
    const slip = () => { for (; seen < flow.length; seen++) { const wrong = check(flow.get(seen)); if (wrong) return `Step ${seen + 1}: ${wrong}` } return null }
    for (let i = 0; ; i++) {
      if (flow) while (flow.open && flow.length <= i && this.epoch === epoch && !this.pendingSteers.size) await new Promise(r => setTimeout(r, 6))
      const step = flow ? flow.get(i) : steps[i]
      if (flow?.cut) return finish('stopped', 'This broke off.')
      if (!step && !(flow?.open && (this.epoch !== epoch || this.pendingSteers.size))) break
      for (const end = Date.now() + (done.length ? this.gap() : 0); Date.now() < end && this.epoch === epoch && !this.pendingSteers.size;) await new Promise(r => setTimeout(r, 40))
      await this.#unpaused(epoch)
      if (this.epoch !== epoch) return finish('stopped', 'The user pressed Stop. Do not continue unless they ask.')
      if (this.pendingSteers.size) return finish('new_instruction', NEWS)
      const wrong = flow && slip(); if (wrong) return finish('failed', wrong)
      let result
      try { result = await this.driver.perform(step, { ready: () => this.ready(epoch), still: () => this.epoch === epoch && !this.paused && !this.pendingSteers.size }) } catch (e) { result = { ok: false, message: e.message } }
      if (result.ok) { done.push(step); if (flow) flow.did = done.length; this.emit('action', { step, message: result.message, at: Date.now() }) }
      if (this.epoch !== epoch) return finish('stopped', 'The user pressed Stop. Do not continue unless they ask.')
      if (!result.ok) return this.pendingSteers.size ? finish('new_instruction', NEWS) : finish('failed', result.message)
    }
    return finish('done', '')
  }
}
