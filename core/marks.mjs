// Drawing on the screen: circles, arrows and notes on top of what the person is
// looking at. The bar app does the drawing. This works out where, and keeps the
// marks in place when the window moves, scrolls, or is covered by another one.
import { EventEmitter } from 'node:events'
import { clip } from './pick.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
const COLOURS = { green: '#12a273', coral: '#ff7a5f', amber: '#f0b04a', teal: '#4fc7b4', blue: '#6fa8ff', white: '#ffffff' }

export class Marks extends EventEmitter {
  now = []; #round = 0
  constructor({ web, screen, driver, draws }) { super(); Object.assign(this, { web, screen, driver, draws }) }

  tool = { name: 'draw', description: 'Draw on the user’s screen, on top of an app window or the web page, to show them something: where to click, what a part does, steps to follow. Point at controls by name whenever you can. Drawings stay until you clear them or the user does. A new call replaces the old drawings. Drawing never presses anything.',
    inputSchema: { type: 'object', properties: {
      app: { type: 'string', description: 'The app to draw on, or "screen" for the whole screen after see_screen. Leave out for the web page in the Claudius browser.' }, window: { type: 'string' },
      clear: { type: 'boolean', description: 'Only remove all drawings.' },
      marks: { type: 'array', maxItems: 12, items: { type: 'object', required: ['shape'], properties: {
        shape: { type: 'string', enum: ['circle', 'box', 'underline', 'arrow', 'line', 'note'], description: 'arrow points at the control. line goes from x,y to x2,y2. note is only text.' },
        name: { type: 'string', description: 'The control, by its exact name from the list.' }, on: { type: 'integer', description: 'Its number, if it has no name or several share it.' },
        x: { type: 'number' }, y: { type: 'number', description: 'Instead of a name: a point in the latest picture. For circle and box this is the middle.' }, w: { type: 'number' }, h: { type: 'number', description: 'Size in the picture, for circle and box at a point.' }, x2: { type: 'number' }, y2: { type: 'number' },
        text: { type: 'string', description: 'A few words next to the mark, such as "1. Click here".' }, colour: { type: 'string', enum: Object.keys(COLOURS) } } } } } } }

  clear() { this.#round++; if (this.now.length) { this.now = []; this.emit('marks', []) } }

  async call({ app, window, clear, marks = [] }) {
    if (clear || !marks.length) { this.clear(); return { cleared: true } }
    if (!this.draws()) return { error: 'Drawing needs the Claudius bar, which is only on the Mac so far. Explain it in words instead.' }
    const round = ++this.#round, part = app ? this.screen : this.web
    const got = await part.spots(marks, app, window); if (got.error) return got
    if (got.pid && await this.covered(got.pid, got.window, got.own)) { await this.driver.call('bring_to_front', { pid: got.pid, window_id: got.window.window_id }); await wait(250) }     // it must be visible to be explained
    const first = await got.find(); if (!first || first.spots.every(s => !s)) return { error: 'That is not visible on the screen right now.' }
    if (round !== this.#round) return { error: 'The drawing was cleared.' }
    this.#put(marks, first.spots, false); this.#follow(round, marks, got)
    return { drawn: this.now.filter(m => !m.hidden).length, ...(first.spots.some(s => !s) && { note: 'Some of them are scrolled out of view.' }) }
  }

  // Marks at places that somebody else keeps up to date.
  put(list) { if (!this.draws()) return; this.#round++; this.#put(list, list, false); if (!list.length && this.now.length) this.clear() }

  #put(marks, spots, hidden) {
    const next = marks.map((m, i) => { const s = spots[i]
      const size = s && !s.w && { w: m.w ?? (['circle', 'box'].includes(m.shape) ? 60 : 0), h: m.h ?? (['circle', 'box'].includes(m.shape) ? 60 : 0) }
      return { shape: m.shape, text: clip(m.text ?? '', 160), colour: COLOURS[m.colour] ?? COLOURS.green, hidden: hidden || !s, ...(s ? { ...s, ...(size && { ...size, x: s.x - size.w / 2, y: s.y - size.h / 2 }) } : { x: 0, y: 0, w: 0, h: 0 }) } })
    for (const m of next) for (const k of ['x', 'y', 'w', 'h', 'x2', 'y2']) if (m[k] !== undefined) m[k] = Math.round(m[k])
    if (JSON.stringify(next) !== JSON.stringify(this.now)) { this.now = next; this.emit('marks', next) }
  }

  // Is another window lying over the middle of this one, or over the given point?
  async covered(pid, w, own, at) {
    if (!w) return false
    const all = (await this.driver.call('list_windows', {})).data.windows ?? [], me = all.find(o => o.window_id === w.window_id); if (!me?.is_on_screen) return true
    const x = at?.x ?? me.bounds.x + me.bounds.width / 2, y = at?.y ?? me.bounds.y + me.bounds.height / 2
    return all.some(o => o.is_on_screen && (o.layer ?? 0) === 0 && (o.pid !== pid || (own && o.window_id !== me.window_id && o.bounds.height > 300)) && o.z_index > me.z_index && x > o.bounds.x && y > o.bounds.y && x < o.bounds.x + o.bounds.width && y < o.bounds.y + o.bounds.height)
  }

  async #follow(round, marks, got) {
    for (let gone = 0; this.#round === round;) {
      await wait(450); if (this.#round !== round) return
      let next; try { next = await got.find() } catch { next = null }
      if (this.#round !== round) return
      if (next === undefined) continue               // it is busy pressing things there
      if (!next) { if (++gone > 2) return this.clear(); continue }      // the window or page is gone
      gone = 0; const hidden = got.pid ? await this.covered(got.pid, next.window, got.own) : false
      if (this.#round === round) this.#put(marks, next.spots, hidden)
    }
  }
}
