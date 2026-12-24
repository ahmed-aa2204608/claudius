// The questions that wait for a yes or no, of the main task and of helpers. The bar shows one at a time: those of the main
// task first, because it stands in front of the person, then the others in the order they came.
// What the person says or types answers only the main task's question. One of a helper needs its button.
const SLIP = 400        // milliseconds in which a press was still meant for the question that stood there before
export class Questions {
  #shown = null; #since = 0; #gone = 0; #at = 0
  constructor(show = () => {}) { this.list = []; this.show = show }
  get first() { return this.list[0]?.q ?? null }                          // what the bar shows
  get mine() { return this.first?.job ? null : this.first }               // the one that words can answer

  // Takes the questions of a Claudius, the main one or a helper, from now on. told hears how each one ended.
  of(claudius, told = () => {}) {
    claudius.on('ask', q => { const at = q.job ? -1 : this.list.findIndex(x => x.q.job); this.list.splice(at < 0 ? this.list.length : at, 0, { q, claudius }); this.#next() })
    claudius.on('answered', ({ id, reply }) => { const at = this.list.findIndex(x => x.q.id === id); if (at < 0) return; this.list.splice(at, 1); told({ id, reply }); this.#next() })
  }
  // A press can also come late when nothing stood there for a moment in between, as with the steps of one task.
  #next() { const q = this.first, now = Date.now(); if (q === this.#shown) return; if (this.#shown) this.#gone = now; this.#since = now - this.#gone < SLIP ? now : 0; this.#at = now; this.#shown = q; if (q) this.show(q) }
  // Did the question that words can answer stand there at that moment already? A yes that was begun before was meant for something else.
  stood(since) { return !!this.mine && this.#at <= since }

  // False when there is no such question any more. Null for a yes that came so soon after another question stood in the
  // same place that it was most likely meant for that one: then nothing happens, and it can be pressed again.
  answer(id, reply) {
    const x = this.list.find(x => x.q.id === id); if (!x) return false
    if (reply === 'yes' && x.q === this.#shown && Date.now() - this.#since < SLIP) return null
    return x.claudius.answer(id, reply)
  }
  // With full access switched on, apps are no longer asked about, except by a helper that nobody watches.
  allowApps() { for (const { q, claudius } of [...this.list]) if (q.kind === 'app' && !q.firm && claudius.attended !== false) claudius.answer(q.id, 'yes') }
}
