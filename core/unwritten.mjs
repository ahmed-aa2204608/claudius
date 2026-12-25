// What a file did not take. Every file is remembered by itself, so that the next one that takes its change does not hide it, and
// no sentence says that all is done while nothing shows it.
export const AT = Symbol('where the file lies')        // on the answer of change_file, for this program only: two files can have the same name

const stem = n => String(n ?? '').toLowerCase().replace(/\.[a-z0-9]{1,5}$/, ''), and = l => l.length < 2 ? l.join() : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`
const inIt = (title, s) => { for (let i = title.indexOf(s); s && i >= 0; i = title.indexOf(s, i + 1)) if (!/[\p{L}\p{N}]$/u.test(title.slice(0, i)) && !/^[\p{L}\p{N}]/u.test(title.slice(i + s.length))) return true; return false }
export class Unwritten {
  #open = new Map(); #known = new Map()        // where → { name, how }, and where → { name, written }. '': a file that was not found, or an order that was cut off
  get size() { return this.#open.size }
  clear() { this.#open.clear(); this.#known.clear() }
  // After each call of Claude.
  took(name, args = {}, result = null) {
    if (name === 'change_file' && !args.try) return this.#file(result ?? {})
    // Steps in the app can be another way to do it, when they were done in the window of that file. A website is none.
    if (name !== 'act' || !this.size || !result || result.error || result.status && result.status !== 'done') return
    this.#open.delete(''); const now = result.now ?? result, front = this.#named(now.window ?? args.window), any = front.length ? front : [...new Set((now.otherWindows ?? []).flatMap(t => this.#named(t)))]
    if (any.length === 1) this.#open.delete(any[0]); else for (const o of this.#open.values()) o.how = 'app'
  }
  #file(r) {
    const at = r[AT], had = this.#known.get(at), cut = ['stopped', 'new_instruction'].includes(r.status)
    if (r.written) { this.#open.delete(at); this.#open.delete(''); if (at) this.#known.set(at, { name: r.file, written: true }); return }
    // Nothing new in a file that has its change already is no fault of that file.
    if (!at || cut || r.status === 'done' && had?.written) { this.#open.set('', { name: null, how: 'last' }); return }
    if (!had) this.#known.set(at, { name: r.file, written: false }); this.#open.set(at, { name: r.file, how: r.status === 'done' ? 'same' : had?.written ? 'again' : 'no' })
  }
  // The files whose names stand in the title of a window. “Report 2” is not “Report”.
  #named(title) { const t = String(title ?? '').toLowerCase(), l = [...this.#known].map(([at, k]) => [at, stem(k.name)]).filter(([, s]) => inIt(t, s)); return l.filter(([, s]) => !l.some(([, o]) => o !== s && inIt(o, s))).map(([at]) => at) }
  #names(how) { return [...this.#open.values()].filter(o => o.name && (!how || o.how === how)).map(o => `“${o.name.slice(0, 60)}”`) }
  // For the person, at the end.
  get words() {
    const no = this.#names('no'), again = this.#names('again'), same = this.#names('same'), app = this.#names('app')
    return [no.length && `The change${no.length > 1 ? 's' : ''} to ${and(no)} ${no.length > 1 ? 'were' : 'was'} not made.`, again.length && `The last change to ${and(again)} was not made.`, same.length && `Nothing was changed in ${and(same)}.`, app.length && `I could not change ${and(app)} directly, and I cannot say whether it was done in the app.`].filter(Boolean).join(' ') || (this.size ? 'The last change to the file was not made.' : '')
  }
  // For Claude. but: the file that this answer is about anyway.
  why(but) { const l = [...this.#open].filter(([at, o]) => o.name && at !== but).map(([, o]) => `“${o.name.slice(0, 60)}”`); return l.length ? `nothing shows that the change to ${and(l)} was made` : '' }
}
