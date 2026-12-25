// Puts dictated words into the field with the cursor, in whatever app the person is using. It types nothing but these words:
// no Return, no other key, and the clipboard stays as it is. Never into a password field, a password app, or a page or app
// about money. The place is looked up when the person begins to speak and once more right before the words go in: if the
// cursor is somewhere else by then, nothing is typed.
import { blockedReason, isSecret, unseen, unseenPage, watchOnly } from './guard.mjs'
import { fits } from '../panel/talk.js'
const role = r => String(r ?? '').replace(/^AX/, '').toLowerCase(), wait = ms => new Promise(r => setTimeout(r, ms))
// Where letters are text. On a page that is only a real field: anywhere else they may be shortcuts. In an app also the paper of a document and the cell of a table.
const FIELD = /^(textfield|textarea|searchfield|combobox)$/, PAPER = /^(layoutarea|cell)$/, takes = e => FIELD.test(role(e.role)) || !e.in_web_content && PAPER.test(role(e.role))
// What a place is known by. The driver gives an element no name that lasts, and in many chats the next person has the very same
// box. So these count too: the page's address, the window's title (without counters), the height, and what stands above the
// field, such as the name of the other person and their messages. When in doubt the words stay in the bar.
const bare = t => String(t ?? '').toLowerCase().replace(/\bedited\b/g, '').replace(/[^\p{L}]+/gu, ' ').trim(), texts = (all, f, heads) => f ? new Set(all.filter(e => /^(statictext|heading|link)$/.test(role(e.role)) && (!heads || role(e.role) === 'heading') && e.frame && e.frame.y + e.frame.h <= f.y + 4 && e.frame.x < f.x + f.w && e.frame.x + e.frame.w > f.x).map(e => bare(e.label ?? e.value ?? e.title)).filter(Boolean)) : new Set()
const most = (was, now) => !was.size || [...was].filter(t => now.has(t)).length > was.size / 2, near = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) <= 8
// later: a part of the text is in already. That can change the title, and a box that grows moves its upper or its lower edge.
export const samePlace = (a, b, later = false) => a.key === b.key && a.page === b.page && (later || a.title === b.title) && (near(a.top, b.top) || near(a.bottom, b.bottom)) && most(a.heads, b.heads) && most(a.above, b.above)
const NO = { secret: 'I don’t write in password fields.', off: 'I don’t write there.', none: 'Click into a text field first.', unable: 'I can’t write into other programs on Windows yet.', moved: 'The cursor was somewhere else by then.' }
const parts = t => t.match(/[\s\S]{1,150}(?=\s|$)|[\s\S]{1,150}/g) ?? []

export class Field {
  // avoid: the bar's own process. front: false only in tests that stay in the background.
  constructor({ driver, ownPort = 0, avoid = () => null, front = true, system = process.platform }) { Object.assign(this, { driver, ownPort, avoid, front, system }) }

  // Where the cursor is: { pid, window_id, app, el, key, … }, or { no, why } in words for the person.
  async find({ within = 2500 } = {}) {
    const out = k => ({ no: k, why: NO[k] }), end = Date.now() + within
    if (this.system === 'win32') return out('unable')        // the driver does not say there which field has the cursor, and nothing is typed on a guess
    const { data: { apps = [] } } = await this.driver.call('list_apps'), app = apps.find(a => a.active && a.pid !== this.avoid()); if (!app) return out('none')
    if (process.env.CLAUDIUS_ONLY && app.name !== process.env.CLAUDIUS_ONLY) return out('none')        // tests look into no other app
    if (unseen(app)) return out('off')
    // While a password is typed, macOS hides the keys from other programs. Then nothing is written, whichever field it is.
    if ((await this.driver.permissions()).typingSecret) { const by = await this.driver.secretBy?.(); if (!by || by.includes(app.pid)) return out('secret') }
    const win = await this.#window(app.pid); if (!win) return out('none')
    if (/passwords|money/.test(blockedReason({ name: win.title ?? '' }) ?? '')) return out('off')
    const browser = watchOnly(app)
    const read = more => this.driver.call('get_window_state', { pid: app.pid, window_id: win.window_id, tree_format: 'elements', include_screenshot: false, max_elements: 3000, timeout_ms: 1500, session: 'dictation', ...more })        // a session of its own, so that a task that works in the same window keeps its numbers
    for (let all = [], had = null; ;) {
      // Only the second reading says which element has the cursor. It gives just what changed since the first one.
      const one = await read(had && { since: had }); if (one.ok && one.data.since_status !== 'no_change' && !one.data.diff_counts) all = [...one.data.elements ?? [], ...one.data.observations ?? []]
      const two = one.ok ? await read({ since: one.data.snapshot_id }) : one, changed = [one, two].some(r => Object.values(r.data?.diff_counts ?? {}).some(n => n > 0)), n = /^\[(\d+)\]/.exec(two.data?.focused_element ?? '')?.[1]
      had = changed || !two.ok ? null : two.data.snapshot_id
      const pages = all.filter(e => role(e.role) === 'webarea').map(e => String(e.url ?? '')).filter(Boolean); if (pages.some(u => /^https?:/.test(u) && unseenPage(u, this.ownPort))) return out('off')
      const el = had && n !== undefined ? all.find(e => e.element_index === +n && takes(e)) : null
      // A page in a browser has to say which one it is, because some are off limits. Right after the start this takes a moment.
      if (el && (!browser || pages.length || !el.in_web_content)) return isSecret({ role: el.role, subrole: el.subrole, label: `${el.label ?? el.title ?? ''} ${el.description ?? ''} ${el.placeholder ?? ''}` }) ? out('secret') : { pid: app.pid, window_id: win.window_id, app: app.name, el, token: `${two.data.snapshot_id}:${n}`, key: `${app.pid} ${win.window_id} ${role(el.role)} ${el.label ?? el.title ?? ''} ${Math.round(el.frame?.x ?? 0)},${Math.round(el.frame?.w ?? 0)}`,
        page: el.in_web_content ? pages[0] ?? '' : '', title: bare(win.title), top: el.frame?.y, bottom: (el.frame?.y ?? 0) + (el.frame?.h ?? 0), above: texts(all, el.frame), heads: texts(all, el.frame, true) }
      if (Date.now() > end) return out('none'); await wait(changed ? 30 : 150)
    }
  }
  async #window(pid) { const r = await this.driver.call('list_windows', { pid }); return (r.data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.is_on_screen !== false && (w.bounds?.height ?? 0) > 40).sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0))[0] ?? null }

  // Types the words where the cursor was when the person began to speak. Gives { ok, app } or { ok: false, why }.
  async write(at, text) {
    text = String(text).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim(); if (!text) return { ok: false, why: '' }        // a line break would send a message in many apps
    if (at?.no) return { ok: false, why: at.why }
    const now = await this.find({ within: 600 }); if (now.no === 'secret' || now.no === 'off') return { ok: false, why: now.why }
    if (now.no === 'unable') return { ok: false, why: now.why }
    if (now.no || !samePlace(at, now)) return { ok: false, why: NO.moved }
    const value = typeof now.el.value === 'string' ? now.el.value : '', last = this.last
    if (role(now.el.role) === 'searchfield' || text.trim().split(/\s+/).length <= 3) text = text.replace(/(?<=[\p{L}\p{N}])\.$/u, '')        // a few words are no sentence
    // A space and a small letter where they belong. macOS does not say here where in the text the cursor is. When the words before
    // came from here and nothing was typed since, it stands after those, and otherwise it is taken to stand at the end, as it mostly does.
    // The driver leaves out a space at the end of what is there. Two spaces are better than two words in one, so there is always one.
    const next = last?.key === at.key && (value.endsWith(last.text) || value.length === last.long), hint = String(now.el.placeholder ?? '').trim()
    text = next ? fits(text, last.text) : fits(text, value.trim() === hint ? '' : value, '', { cut: true })
    // A page takes letters only one after the other: 223 of them took 6.7 s the quiet way, and 0.8 s as keys for the window in
    // front, which it is. A long text goes in parts, and before each of them the cursor still has to be there.
    this.last = null; let done = ''
    for (const part of now.el.in_web_content ? parts(text) : [text]) {
      if (done) { const still = await this.find({ within: 300 }); if (still.no || !samePlace(now, still, true)) return { ok: false, why: `${NO.moved} I stopped in the middle.` } }
      const r = await this.driver.call('type_text', { pid: at.pid, window_id: at.window_id, text: part, literal: true, ...(now.el.in_web_content && this.front && { delivery_mode: 'foreground' }) }); if (!r.ok) return { ok: false, why: `${now.app} did not take ${done ? 'all of ' : ''}the words.`, detail: String(r.text).slice(0, 200) }; done += part
    }
    this.last = { key: at.key, text, long: value.length + text.length }; return { ok: true, app: now.app, typed: text }
  }
}
