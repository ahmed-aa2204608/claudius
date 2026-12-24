// Apps built like Slack stop describing their window while only the person uses them. The first look after that takes two to
// four seconds, in which nothing else can be read. So they are looked at once while the person is still talking, by a helper
// of its own that is in nobody's way. What it reads is thrown away here: it goes neither to Claude nor to anything else.
import { blockedReason } from './guard.mjs'
const AGAIN = 12000, plain = s => ` ${String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

export class Waker {
  #driver = null; #open = null; #busy = new Map(); #done = new Map()
  // make: gives a started driver. may: is this app one that Claudius may use without asking?
  constructor({ make, may = () => true }) { Object.assign(this, { make, may }) }
  ready() { return this.#driver ??= Promise.resolve().then(this.make).catch(() => null).then(d => { if (this.closed) d?.close?.(); else this.#open = d; return this.closed ? null : d }) }

  // While the person talks: the app in front and the one used last. Once the words are there: the apps they name.
  async wake({ text = '', last = null } = {}) {
    if (text && Date.now() - (this.looked ?? 0) < 300) return []        // words come in several times a second
    if (text) this.looked = Date.now()
    const d = await this.ready(); if (!d) return []
    // What is off limits is known by the app's own identifier. One that is not known is left alone.
    const [r, a] = await Promise.all([d.call('list_windows', { on_screen_only: true }), d.call('list_apps')]).catch(() => []), ids = new Map((a?.data?.apps ?? []).filter(x => x.pid && x.bundle_id).map(x => [x.pid, x])), list = (r?.data?.windows ?? []).filter(w => w.is_on_screen !== false && (w.layer ?? 0) === 0 && (w.bounds?.height ?? 0) > 200 && w.pid !== process.ppid && ids.has(w.pid) && !blockedReason(ids.get(w.pid)) && !blockedReason({ name: w.app_name }) && this.may(w)).sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0))
    const said = plain(text), named = w => plain(w.app_name).trim().length > 2 && said.includes(plain(w.app_name)), first = f => list.find(f)
    const picked = text ? [...new Set(list.filter(named).map(w => w.pid))].map(pid => first(w => w.pid === pid)) : [list[0], last && first(w => w.pid === last)]
    return Promise.all([...new Set(picked.filter(Boolean))].slice(0, 3).map(w => this.#one(d, w)))
  }
  #one(d, w) {
    if (this.#busy.has(w.pid)) return this.#busy.get(w.pid)
    if (Date.now() - (this.#done.get(w.pid) ?? 0) < AGAIN) return w.app_name
    const p = d.call('get_window_state', { pid: w.pid, window_id: w.window_id, tree_format: 'elements', include_screenshot: false, max_elements: 3000 }).catch(() => {}).then(() => { this.#done.set(w.pid, Date.now()); this.#busy.delete(w.pid); return w.app_name })
    this.#busy.set(w.pid, p); return p
  }
  // If this app is just being woken up, a look at it waits for that instead of starting the same wait once more.
  async pending(pid) { await this.#busy.get(pid) }
  // Claudius ends right after this, so the helper has to be closed now and not a moment later.
  close() { this.closed = true; this.#open?.close?.(); this.#open = null; this.#driver = Promise.resolve(null) }
}
