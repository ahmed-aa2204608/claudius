// Gives every control a number that stays with it. The driver numbers controls
// by position, so those shift whenever the window gains or loses something.
// Here a number is never reused, and a control that cannot be told apart from
// its twins gets a new number, so an old one is refused rather than guessed.
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim()

export class Numbers {
  #next = 1
  #known = new Map()          // identity -> number

  // Was this number ever given out? One that never was is a slip, not a control that went away.
  had(n) { return Number.isInteger(n) && n > 0 && n < this.#next }

  assign(elements) {
    const byIndex = new Map(elements.map(e => [e.element_index, e]))
    const base = e => [e.role, e.subrole, norm(e.label ?? e.title), e.automation_id].join('|')
    const path = e => { const p = []; for (let q = byIndex.get(e.parent_index), i = 0; q && i < 12; q = byIndex.get(q.parent_index), i++) p.push(base(q)); return p.join('<') }
    const children = new Map()
    for (const e of elements) { const k = e.parent_index; if (!children.has(k)) children.set(k, []); children.get(k).push(e) }
    // What sits beside a control, such as the title in the same row.
    const beside = e => (children.get(e.parent_index) ?? []).filter(s => s !== e).map(s => norm(s.label ?? s.value)).join('¦')
    const group = (list, key) => { const m = new Map(); for (const e of list) { const k = key(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e) } return m }

    const now = new Map(), out = new Map()
    const give = (e, id) => { const n = this.#known.get(id) ?? this.#next++; now.set(id, n); out.set(n, e) }
    for (const [id, same] of group(elements, e => `${base(e)}<${path(e)}`)) {
      if (same.length === 1) { give(same[0], id); continue }
      for (const [id2, twins] of group(same, e => `${id}~${beside(e)}`)) {
        const f = e => { const { x, y, w, h } = e.frame ?? {}; return [x, y, w, h].join(',') }
        // Twins keep their numbers only while the whole set is exactly as it was.
        const set = twins.map(f).join(';')
        twins.forEach((e, i) => give(e, twins.length === 1 ? `${id2}#one` : `${id2}#${i}of${set}`))
      }
    }
    this.#known = now
    return out
  }
}
