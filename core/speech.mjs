// What happens to spoken words between the microphone and their goal. For a request: the two recognisers are joined at once,
// Claude gets the words with what else was heard, and the line in the bar corrects itself a moment later. For dictation into a
// field: the words are repaired first, sentence by sentence while the person still speaks, and then typed once.
import { differences, doubts, ends, join, messy, near, part, timed } from './heard.mjs'
import { Mender } from './mend.mjs'

export const LIMIT = 1500        // so long dictated words wait for their repair, counted from letting go, or from knowing the field if that takes longer
const list = n => Object.values(n ?? {}).flat(), clean = w => { const ok = l => (Array.isArray(l) ? l : []).filter(x => Array.isArray(x) && typeof x[0] === 'string' && x.slice(1, 4).every(Number.isFinite)).slice(0, 3000); return { ...(typeof w?.lang === 'string' && { lang: w.lang.slice(0, 20) }), a: ok(w?.a), b: ok(w?.b), maybe: (Array.isArray(w?.maybe) ? w.maybe : []).filter(m => Array.isArray(m?.[2])).map(([f, t, l]) => [+f || 0, +t || 0, l.filter(x => typeof x === 'string').slice(0, 4)]).slice(0, 300) } }

// Nothing is repaired, shown or kept before it is known where the words would go: in a password field they are dropped.
const WHERE = 6000, UNKNOWN = { no: 'slow', why: 'I couldn’t see in time where the cursor is.' }, private_ = at => ['secret', 'off'].includes(at?.no)

export class Speech {
  // names: core/names.mjs. field: core/field.mjs, or null where nothing can be typed. said: gives the last messages of the person. tell: what the bar is told. note: for the diary. wrote: hears what was dictated, and later its better words with those before.
  constructor({ names, field = null, mender = new Mender(), said = () => [], tell = () => {}, note = () => {}, wrote = () => {}, limit = LIMIT }) { Object.assign(this, { names, field, mender, said, tell, note, wrote, limit }); this.now = {}; this.round = 0 }

  // The key goes down. It may be only a tap, so this gives just the names for the recogniser.
  async begin() { this.now = await this.names.likely(this.said()); return [...new Set(list(this.now))].slice(0, 100) }

  // ---- a request. Gives what goes to Claude: the joined words, and in a few words what is doubtful in them.
  request(text, words) {
    const heard = clean(words); if (!heard.a.length) return { text, also: '', joined: null }
    const joined = join(text, heard, list(this.now)), d = doubts(joined, heard), known = this.names.known(joined.text), alike = near(joined, heard, list(this.now)), q = t => `“${t}”`
    const parts = [...differences(d), ...known.map(k => `${q(k.heard)} was ${q(k.name)} before`), ...alike.filter(n => !d.differ.some(([, y]) => n.names.includes(y))).slice(0, 3).map(n => `${q(n.heard)} sounds like ${n.names.slice(0, 2).map(q).join(' or ')}`)]
    if (joined.did.length) this.note('speech', joined.did.map(c => `${c.was} -> ${c.now}`).join(', '))
    return { text: joined.text, also: parts.length ? `Heard by speech recognition, so words can be wrong: ${parts.join('; ')}.` : '', joined, heard }
  }
  // The same words, repaired for the bar. Nobody waits for it. shown: the line as it stands there.
  async polish({ joined, heard }, shown) {
    if (!joined || !Mender.needs(joined, heard)) return null
    const r = await this.mender.mend(joined, heard, this.#names(joined.text)); this.#log(r, joined.text); if (!r.text || r.text === shown) return null
    this.tell('mended', { was: shown, text: r.text }); return r.text
  }
  #names(text) { const known = this.names.known(text); return { ...this.now, ...(known.length && { own_words: [...new Set([...known.map(k => k.name), ...this.now.own_words ?? []])] }) } }
  #log(r, before) { this.note('repaired', `${r.ms} ms${r.text ? ', used' : ''}${r.why ? `, ${r.why}` : ''}`); return before }

  // ---- dictation. The keys are held: where will the words go? Gives { no, stop } when there is no such place, so that nobody
  // speaks for nothing. stop: a password field or an app about money. There nothing is even listened to.
  // own: the cursor is in the bar's own field. macOS still calls the app behind it the one in front, and the words must not go there.
  async start({ own = false } = {}) {
    this.hid = false; const t = this.talk = { round: ++this.round, at: own ? Promise.resolve({ own }) : this.#where(), pieces: [], upto: 0 }; this.mender.ready(2)
    const at = await t.at, stop = private_(at); if (at && !at.no || t.dropped || this.talk && this.talk !== t || !stop && t.over) return {}
    if (stop) { this.hid = true; if (this.talk === t) this.drop() } const no = at?.why ?? 'I can’t write there.'; this.tell('dictated', { state: 'no', why: no, ...(stop && { stop }) }); return { no, ...(stop && { stop }) }
  }
  #where() { if (!this.field) return Promise.resolve(null); let t; return Promise.race([this.field.find().catch(() => UNKNOWN), new Promise(r => { t = setTimeout(r, this.where ?? WHERE, UNKNOWN) })]).finally(() => clearTimeout(t)) }
  // A part of the speech is final. Whole sentences in it are repaired now, while the person goes on.
  piece(words) { const t = this.talk; if (t && !t.over) this.#cut(t, clean(words), false) }
  #cut(t, heard, done) {
    // What was cut already stays. The recogniser does not change words that are final.
    let from = heard.a.findIndex(w => w[1] >= t.upto - 0.05); if (from < 0) from = heard.a.length
    const rest = heard.a.slice(from), stops = ends(rest.map(w => w[0]), done); let last = 0
    for (const [n, stop] of stops.entries()) {
      if (stop - last < 5 && n < stops.length - 1 && stops[n + 1] - last < 30) continue        // very short sentences go together with the next one
      this.#mend(t, part(heard, from + last, from + stop)); last = stop
    }
    if (last) t.upto = rest[last - 1][2]
  }
  #mend(t, heard) {
    const joined = join(heard.a.map(w => w[0]).join(' '), heard, list(this.now)), p = { joined, text: null, messy: messy(joined.text, heard.lang), over: false }; t.pieces.push(p)
    p.ready = t.at.then(at => { if (private_(at) || at === UNKNOWN) return; if (joined.did.length) this.note('speech', joined.did.map(c => `${c.was} -> ${c.now}`).join(', ')); return Mender.needs(joined, heard) ? this.mender.mend(joined, heard, this.#names(joined.text)).then(r => { this.#log(r); p.text = r.text; if (t.pieces.length < 40) this.mender.ready(2) }) : null }).finally(() => { p.over = true }); if (!t.over) this.mender.ready(2)
  }
  // Let go. text: the words of the first recogniser. Gives what was typed, or null.
  finish(text, words) { const before = this.last; return this.last = this.#finish(text, words, before?.catch(() => {})) }
  async #finish(text, words, before) {
    const t = this.talk, t0 = Date.now(); this.talk = null; if (!t || t.over) return this.hid ? this.#gone() : null; t.over = true; text = String(text ?? '').trim(); if (!text) return null
    const at = await t.at; if (private_(at)) return this.#gone()
    const heard = clean(words), whole = heard.a.length > 0
    if (!whole) { const joined = join(text, { lang: heard.lang }, []); t.pieces = [{ joined, text: null, messy: messy(joined.text, heard.lang), over: false }]; t.pieces[0].ready = (at === UNKNOWN ? Promise.resolve({ text: null, ms: 0, why: UNKNOWN.no }) : this.mender.mend(joined, { lang: heard.lang }, this.#names(text))).then(r => { this.#log(r); t.pieces[0].text = r.text; t.pieces[0].over = true }) }        // the older recognition gives no details
    else {
      // Words that were lost in the final form stand in the text, but not in the list.
      const all = timed(text, heard.a).map(w => [w.t, w.from, w.to, w.sure]); this.#cut(t, all.length === heard.a.length ? heard : { ...heard, a: all }, true)
    }
    this.tell('dictated', { state: 'mending', text: t.pieces.map(p => p.joined.text).join(' ') })
    // Where the person took something back, the words as they were heard are surely wrong. Such a sentence gets the time once more.
    const all = Promise.all(t.pieces.map(p => p.ready)), limited = () => Promise.race([all, new Promise(r => setTimeout(r, this.limit, 'late'))]); let how = await limited(); if (how === 'late' && t.pieces.some(p => p.messy && !p.over)) how = await limited()
    const now = t.pieces.map(p => p.text ?? p.joined.text).join(' '), waited = Date.now() - t0
    await before        // what was said first is also typed first
    const r = at?.own ? { ok: true, app: 'the bar' } : this.field ? await this.field.write(at, now) : { ok: false, why: '' }
    this.note('dictated', `${now.split(/\s+/).length} words, ${t.pieces.length} parts, repair ${waited} ms${how === 'late' ? ' (not all in time)' : ''}, ${r.ok ? `typed in ${r.app}` : `not typed: ${r.why}${r.detail ? ` ${r.detail}` : ''}`}, ${Date.now() - t0} ms in all`)
    this.tell('dictated', { state: at?.own ? 'yours' : r.ok ? 'typed' : 'kept', text: now, ...(r.why && { why: r.why }), ...(r.app && { app: r.app }) })
    this.wrote(now)
    // What came too late is never changed in the other app. The bar shows the better words, to copy.
    if (how === 'late') all.then(() => { const better = t.pieces.map(p => p.text ?? p.joined.text).join(' '); if (better !== now) { this.wrote(better, now); this.tell('dictated', { state: 'better', text: better }) } }).catch(() => {})
    return { text: now, waited, ms: Date.now() - t0, ...r }
  }
  // The words are not kept anywhere, so the bar, which showed them while they were spoken, takes them away too.
  #gone() { this.tell('dictated', { state: 'gone' }); return null }
  drop() { this.round++; if (this.talk) this.talk.over = this.talk.dropped = true; this.talk = null }
  close() { this.drop(); this.mender.close() }
}
