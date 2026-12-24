// Shows where Claudius is working. The bar app draws the pointer; this decides
// when, waits until it has arrived so that a press can be seen, and hides it
// when another window lies over the place.
import { EventEmitter } from 'node:events'

const wait = ms => new Promise(r => setTimeout(r, ms))
// Milliseconds. next: when one step follows right after another, the eye is there already, so the way can be quicker. pull: a drag.
const PACE = { fast: { least: 130, most: 260, rest: 55, next: 0.6, pull: 110 }, medium: { least: 260, most: 480, rest: 140, next: 0.8, pull: 260 }, calm: { least: 420, most: 800, rest: 260, next: 1, pull: 480 } }
export class Pointer extends EventEmitter {
  #at = null; #last = 0; #hidden = false; #round = 0
  constructor({ shows = () => false, speed = () => 'fast' } = {}) { super(); Object.assign(this, { shows, speed }) }

  // Moves there, and comes back when it has arrived.
  async go(x, y, press = null) {
    if (!this.shows() || ![x, y].every(Number.isFinite)) return
    const p = this.#pace, far = this.#at ? Math.hypot(x - this.#at.x, y - this.#at.y) : 400, still = far < 5
    const soon = Date.now() - this.#last < 900 ? p.next : 1, ms = still ? 0 : Math.round(Math.min(p.most, p.least + far * 0.16) * soon), rest = still ? Math.max(0, p.rest - (Date.now() - this.#last)) : 0
    if (rest) await wait(rest)
    this.#at = { x, y }; this.emit('point', { x: Math.round(x), y: Math.round(y), ms, press, hidden: this.#hidden }); if (ms) await wait(ms)
    this.#last = Date.now()
  }
  get #pace() { return PACE[this.speed()] ?? PACE.fast }
  get pull() { return this.#pace.pull }
  // Moves there while the work goes on, for a drag.
  glide(x, y, ms, press = null) {
    if (!this.shows() || ![x, y].every(Number.isFinite)) return
    this.#at = { x, y }; this.#last = Date.now() + ms; this.emit('point', { x: Math.round(x), y: Math.round(y), ms, press, hidden: this.#hidden })
  }
  // Watches whether the place can be seen, until the work is over.
  follow(covered) {
    const mine = ++this.#round; this.#hidden = false
    ;(async () => { while (this.#round === mine) { await wait(700); if (this.#round !== mine || !this.#at) continue; const hidden = await covered(this.#at).catch(() => false); if (this.#round === mine && hidden !== this.#hidden) { this.#hidden = hidden; this.emit('point', { ...this.#at, ms: 0, hidden }) } } })()
  }
  rest() { this.#round++; this.#at = null; this.#hidden = false }
}
