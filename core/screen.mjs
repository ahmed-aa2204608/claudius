// Real screen control, wrapped in Claudius's rules. Same shape as the
// practice desk: tools, call() and perform().
import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { everydayBrowser } from './everyday.mjs'
import { blockedReason, blockedSite, isSecret, looksLike, messages, needsYes, plainKeys, still as unchanged, unseen, unseenPage, watchOnly } from './guard.mjs'
import { Numbers } from './numbers.mjs'
import { onward } from './hands.mjs'
import { SKIP, SKIP_AD, best, closer } from './overlay.mjs'
import { FIELD, PRESS, check, clip, holder, labelOf, report, role, says, target } from './pick.mjs'
import { png, toPng } from './play.mjs'
import { Viewer, tubeId } from './viewer.mjs'
import { clock, moment, sample, side, spread } from './watch.mjs'
import { plainName } from './words.mjs'

const run = promisify(execFile), CUT = 'The user stopped this or said something new. Read it before going on.'
const wait = ms => new Promise(r => setTimeout(r, ms))
const MOVED = 'The window changed while the question was open, so nothing was done. Look at it again.', UNSURE = 'the page in it could not be checked'
const PLAIN = new Set(['group', 'window', 'unknown', 'splitgroup', 'scrollarea', 'layoutarea', 'image', 'splitter', 'scrollbar', 'valueindicator', 'toolbar', 'application', 'webarea', 'list', 'outline', 'table', 'column', ''])

const inside = (x, y, b) => x >= b.x && y >= b.y && x <= b.x + (b.width ?? b.w) && y <= b.y + (b.height ?? b.h)
// Where the little cross of a bubble usually is.
const corner = (f, b) => !f || f.w > 44 || f.y - b.y > 50 ? '' : f.x + f.w > b.x + b.width - 50 ? ', in the top right corner' : f.x < b.x + 50 ? ', in the top left corner' : ''
// The same window at the same place, whatever the number of unread messages in its title.
const place = title => String(title ?? '').toLowerCase().replace(/\b(new|unread) (items?|messages?)\b|\d+/g, ' ').replace(/[^\p{L}]+/gu, ' ').trim()
// The same title, apart from what may go on by itself while a question is open: a clock, a percentage, a number of new messages.
const calm = title => String(title ?? '').replace(/^\s*\(\d+\+?\)\s*/, '').replace(/(?<![\p{L}\p{N}])\d+\+?\s*(?=(?:(?:new|unread)\s+)?(?:items?|messages?|notifications?)(?!\p{L})|(?:new|unread)(?!\p{L}))/giu, '').replace(/\d+(?:[.,]\d+)?\s?%/g, '%')
const REFUSED = /refused|AXPress\) returned|background_unavailable|blocks this element|not changed|nothing was sent|no screenshot|was read from window|stale|snapshot|outside window/i

export class Screen extends EventEmitter {
  constructor({ driver, ask, shows = () => false, pointer = null, covered = async () => false, ownPort, everyday = everydayBrowser, avoid = () => null, titled = async () => '' }) {
    super(); Object.assign(this, { shows, pointer, covered, ownPort, browser: everyday, avoid, titled, playing: null, fresh: true })
    this.driver = driver
    this.ask = ask                 // shows the user a yes/no question
    this.approved = new Set()
    this.views = new Map()         // app id -> what was last seen in its window
    this.active = null
    this.frames = new Map(); this.hosts = new Map()        // window -> the scale of its latest picture, and the window that its controls are listed under
    this.stalled = new Set()       // videos that this player could not go on with: those are watched on their ordinary page
    this.viewer = new Viewer(process.env.CLAUDIUS_PLAYER)     // YouTube videos, in a player that can be paused and silenced at once
  }

  tools = [
    { name: 'apps', description: 'List the apps that are open now.', inputSchema: { type: 'object', properties: {} } },
    { name: 'open_app', description: 'Open an app in the background, or a file in that app.', inputSchema: { type: 'object', required: ['app'], properties: { app: { type: 'string' }, file: { type: 'string', description: 'Full path of a file to open, if the user named one.' } } } },
    { name: 'look', description: 'See one app window as a numbered list of its controls and text. Use find to search a big window. Set picture to true only when the list is not enough.', inputSchema: { type: 'object', required: ['app'], properties: { app: { type: 'string' }, window: { type: 'string', description: 'Part of the window title, if there are several.' }, find: { type: 'string' }, picture: { type: 'boolean' } } } },
    { name: 'act', description: 'Do steps in one app window, in order. Send every step you already know in one call. You get back what changed, so do not look again unless you need more. The result comes when the window has settled, so do not add a wait at the end. If something popped up, popup says what it is and what can be pressed in it: deal with it in your next act. If the result says new_instruction, read what the user said before acting again.',
      inputSchema: { type: 'object', required: ['app', 'steps'], properties: { app: { type: 'string' }, window: { type: 'string', description: 'Part of a window title. Default: the window you looked at last. Pop-ups in front of it are included, so never name those.' }, picture: { type: 'boolean', description: 'Also get a picture afterwards, for drawings and games.' }, steps: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'object', required: ['do'], properties: {
        do: { type: 'string', enum: ['click', 'double_click', 'right_click', 'hover', 'click_at', 'drag', 'type', 'set', 'key', 'menu', 'scroll', 'wait'] },
        name: { type: 'string', description: 'The control to use, by its exact name from the list, such as "Equals". Always give it when the control has a name. It may also be one that only appears after an earlier step. If you do not know the exact name, give several with | between them, such as "Not Now|Later|Skip".' }, within: { type: 'number', description: 'Seconds to keep looking for the control, up to 60. It is pressed the moment it is there and can be pressed. Use this for a button that comes later, never a wait. Default 1.' },
        on: { type: 'integer', description: 'Its number from the list. Only needed when the control has no name or several share it.' },
        role: { type: 'string', description: 'With name, such as button, if different kinds share the name.' },
        text: { type: 'string', description: 'For type: text to insert. For set: the whole new value, or the option of a pop-up list.' },
        keys: { type: 'array', items: { type: 'string' }, description: 'For key, such as ["cmd","s"] or ["return"].' },
        path: { type: 'array', items: { type: 'string' }, description: 'For menu, such as ["File","Save"].' },
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'integer' },
        x: { type: 'number' }, y: { type: 'number', description: 'A point in the latest picture, for click_at and the start of a drag that has no name.' }, to: { type: 'string', description: 'For drag: the name of the control to drop on.' }, x2: { type: 'number' }, y2: { type: 'number', description: 'For drag: the point to drop on, if it has no name.' }, ms: { type: 'integer', description: 'For wait, only for moving pictures. It ends early when the window has changed and stands still.' }, until: { type: 'string', description: 'For wait: go on as soon as these words appear in the window. Use | between alternatives, and within for how long at most.' },
        risky: { type: 'string', description: 'Say here what this step sends, pays, publishes, deletes or cannot undo. The user is asked first.' } } } } } } },
    { name: 'play_and_watch', description: 'Open a video in the user’s own everyday browser, in front of them, and watch it there. Use this when watch_video says that the site stopped sending the video, or for the part it could not show. A YouTube video opens without sound and is gone through quickly, about half a second for each picture. Videos from other sites play at their normal speed, and the user hears them. You get pictures with their time in the video. It gives you at most five minutes of video at a time: call it again right away for the next part, and it goes on from there.', inputSchema: { type: 'object', required: ['url', 'to'], properties: { url: { type: 'string', description: 'The address of the video’s page.' }, from: { type: 'string', description: 'Where to begin, such as 0:53. Default: the start.' }, to: { type: 'string', description: 'Where to stop, such as 5:00.' }, pictures: { type: 'integer', description: 'Up to 40. Default: one about every 7 seconds.' } } } },
    { name: 'watch_app', description: 'Watch one app window for some seconds as it moves: a video that is playing, a game, a meeting, a progress bar. It also works for a window of the user’s own browser, to look only: give words from its title in window. You get pictures with their times. Or give until to wait, up to ten minutes, for words to appear in the window. To see what is in a video file, use watch_file instead.', inputSchema: { type: 'object', required: ['app'], properties: { app: { type: 'string' }, window: { type: 'string' }, seconds: { type: 'integer', description: 'Default 8. Up to 900.' }, pictures: { type: 'integer', description: 'Up to 40.' }, until: { type: 'string', description: 'Words to wait for. Use | between alternatives.' } } } },
    { name: 'see_screen', description: 'See the whole main screen as it is now, with every window on it. Use it when the user says “this” or “here” about something on their screen, or when you do not know which app they mean. Set seconds to keep watching.', inputSchema: { type: 'object', properties: { seconds: { type: 'integer', description: 'Up to 60.' } } } }
  ]

  async call(name, args, hands) {
    if (name === 'apps') return { apps: (await this.#apps()).filter(a => a.running).map(a => watchOnly(a) ? `${a.name} (only watch_app; ${blockedReason(a)})` : blockedReason(a) ? `${a.name} (off limits: ${blockedReason(a)})` : a.name) }
    if (name === 'see_screen') return this.#screen(args, hands)
    if (name === 'play_and_watch') return this.#play(args, hands)
    if (!['open_app', 'look', 'act', 'watch_app'].includes(name)) return { error: `Unknown tool: ${name}` }
    const epoch = hands?.epoch, found = await this.#admit(args.app, name === 'watch_app')
    if (found.error) return found
    if (name !== 'watch_app') this.last = found.app
    if (name === 'open_app') return this.#open(found.app, args.file, hands, epoch)
    const last = this.views.get(found.app.bundle_id); let win = await this.#window(found.app, args.window, name === 'act' ? last?.window_id : undefined)
    // Claude names the window after the steps. With several windows it has to be known before anything is done.
    if (args.steps?.flow && !win.error && win.others.length) { await args.steps.whole(); if (args.window) win = await this.#window(found.app, args.window, last?.window_id) }
    if (win.error) return win
    if (name === 'look') return this.#look(found.app, win, args)
    if (name === 'watch_app') return this.#watch(found.app, win, args, () => hands.ready(epoch))
    if (!Array.isArray(args.steps) && !args.steps?.flow) return { error: 'steps must be a list' }
    const here = last?.window_id === win.window_id && last.pid === win.pid, wrong = args.steps.flow ? null : check(args.steps, last, here)
    if (wrong) return { status: 'failed', note: `Nothing was done. ${wrong}`, stepsDone: 0, stepsNotDone: args.steps.length }
    this.active = found.app.bundle_id; this.emit('using', found.app.name)
    // In view at the start of a task, so that the person sees it work. After that they may cover it.
    if (this.shows()) {
      if (this.fresh !== found.app.bundle_id) { this.fresh = found.app.bundle_id; if (await this.covered(win.pid, win)) { await this.driver.call('bring_to_front', { pid: win.pid, window_id: win.window_id }); this.emit('raised'); await wait(150) } }
      this.pointer?.follow(at => this.covered(win.pid, win, false, at))
    }
    this.acted = null; this.typed = this.gone = this.into = this.where = null; this.leads = false; this.pressed = false; this.old = true; let result
    try { result = await hands.run(args.steps.map(s => ({ ...s, app: found.app, win })), s => check([s], last, here)) } finally { this.active = null; this.emit('using', null) }
    const short = { status: result.status, note: result.note, stepsDone: result.done.length, stepsNotDone: result.notDone.length }
    if (result.status === 'stopped') return short
    const now = await this.#settled(found.app, args.window, win, result.status === 'new_instruction' ? 0 : 1200, this.pressed ? this.acted : null)
    const seen = await this.#look(found.app, now, { picture: args.picture, nameless: /There is no control called/.test(result.note ?? '') }, true), sent = result.status === 'done' && this.gone ? await this.#sent(found.app, now, this.gone) : null
    return { ...short, ...(sent && { sent }), ...await this.#elsewhere(win.pid), now: seen }
  }

  // Has the message really gone out? Its field is empty again, and its words stand somewhere else in the window.
  async #sent(app, win, text) {
    const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), t = flat(text).slice(0, 80); if (t.length < 2) return null
    for (let i = 0; i < 6; i++) {
      const all = [...this.views.get(app.bundle_id)?.items.values() ?? []], field = e => /^(text(field|area)|searchfield|combobox)$/.test(e.role), has = e => [e.label, e.title, e.value].some(s => flat(s).includes(t))
      if (!all.some(e => field(e) && has(e)) && all.some(e => !field(e) && has(e))) return `“${clip(text, 60)}” has left the field and now stands in the window.`
      await wait(100); const r = await this.#read(app, win); if (r.error) return null
    }
    return null
  }

  // The person begins to talk, or has just said this.
  wake(text = '') { return this.waker?.wake({ text, last: this.last?.pid ?? null }).catch(() => []) }

  close() { this.waker?.close(); this.viewer.end(); this.driver.close?.() }

  async #apps() { const { data } = await this.driver.call('list_apps'); return data.apps ?? [] }

  // An installed app by exactly this name, for opening it. Null when there is none. A browser may be opened, but not used.
  async known(what) {
    const q = plainName(what), all = (await this.#apps()).filter(a => a.bundle_id), by = n => all.find(a => plainName(a.name) === n)
    const app = q && (by(q) ?? by(`google${q}`) ?? by(`microsoft${q}`) ?? by(`adobe${q}`)); if (!app) return null
    return blockedReason(app) && !watchOnly(app) ? { no: true } : { id: app.bundle_id, path: /^\/.*\.app\/?$/.test(app.launch_path ?? '') ? app.launch_path : null, name: clip(String(app.name).replace(/[\u200e\u200f]/g, ''), 60) }
  }

  // Finds the app, refuses blocked ones, and asks once per session for the rest.
  async #admit(query, watch = false) {
    const q = String(query ?? '').trim().toLowerCase()
    if (!q) return { error: 'Say which app.' }
    const all = await this.#apps(), named = a => String(a.name ?? '').toLowerCase()
    const app = all.find(a => a.bundle_id?.toLowerCase() === q) ?? all.find(a => named(a) === q) ?? all.find(a => named(a).startsWith(q))
    if (!app?.bundle_id) { const off = blockedReason({ name: String(query) }); return { error: off && !watchOnly({ name: String(query) }) ? `${query} is off limits because ${off}. Tell the user.` : `No app called ${query} was found.` } }
    const twins = all.filter(a => a.bundle_id === app.bundle_id && a.pid).length > 1       // the same program open twice, such as a second browser
    const why = blockedReason(app), only = watch && watchOnly(app), key = only ? `watch ${app.bundle_id}` : app.bundle_id
    if (why && !only) return { error: `${app.name} is off limits because ${why}. Tell the user.` }
    if (!this.approved.has(key)) {
      const a = await this.ask(only ? { kind: 'app', title: `Let Claudius watch your ${app.name} window?`, detail: 'It can look at what is in this browser when you ask it to, until you close Claudius. It cannot click or type there.' } : { kind: 'app', title: `Let Claudius use ${app.name}?`, detail: 'It can see and control this app until you close Claudius.' })
      if (a !== 'yes') return { error: a === 'no' ? `The user did not allow ${app.name}. Do not ask again unless they bring it up.` : 'The user said something new or stopped. Read it before going on.' }
      this.approved.add(key)
    }
    return { app: { ...app, pid: twins ? undefined : app.pid } }
  }

  async #open(app, file, hands, epoch) {
    if (file && !/^[~/]/.test(file)) return { error: 'Only files on this computer can be opened, by full path.' }
    if (!await hands.ready(epoch)) return { error: 'The user stopped this or said something new.' }
    // Already there to be seen: opening it once more would only take time.
    if (!file && app.pid) { const w = await this.#window(app); if (!w.error && w.there) return this.#look(app, w, {}) }
    const r = await this.driver.call('launch_app', { bundle_id: app.bundle_id, ...(file && { urls: [file] }) })
    if (!r.ok) return { error: clip(r.text, 300) }
    for (let i = 0; i < 20; i++) { const w = await this.#window({ ...app, pid: undefined }); if (!w.error) return this.#look(app, await this.#settled(app, undefined, w, 900), {}); await wait(150) }
    return { opened: app.name, note: 'No window yet.' }
  }

  // The window to work in, and everything of the same app that lies in front of it: bubbles, panels, menus, questions.
  // The driver tells about those only when it is asked by process number.
  async #window(app, title, keep) {
    const area = w => (w.bounds?.width ?? 0) * (w.bounds?.height ?? 0), high = w => w.z_index ?? -1, on = w => w.is_on_screen !== false
    let all = app.pid ? (await this.driver.call('list_windows', { pid: app.pid })).data.windows ?? [] : [], named = all
    if (!all.length) named = (await this.driver.call('list_windows', { app: app.bundle_id })).data.windows ?? []
    const real = named.filter(w => [0, 8].includes(w.layer ?? 0) && area(w) > 2500 && !w.kind).sort((a, b) => on(b) - on(a) || high(b) - high(a)), shown = real.filter(on), pool = shown.length ? shown : real
    const base = title ? [...real, ...named.filter(w => on(w) && !real.includes(w))].find(w => String(w.title ?? '').toLowerCase().includes(title.toLowerCase()))
      : shown.find(w => w.window_id === keep) ?? pool.find(w => w.title && w.layer !== 8) ?? [...pool].sort((a, b) => area(b) - area(a))[0]
    if (!base) return { error: title ? `${app.name} has no window called ${title}.` : `${app.name} has no open window.` }
    if (!app.pid) { const more = (await this.driver.call('list_windows', { pid: base.pid })).data.windows; if (more?.length) all = more }
    const loose = w => { const l = w.layer ?? 0; return (l === 0 && !w.title) || l === 3 || l === 8 || l === 101 || (l > 19 && l < 27 && w.bounds?.height > 60) }
    const pops = all.filter(w => w.window_id !== base.window_id && on(w) && !w.kind && high(w) > high(base) && w.bounds?.width >= 40 && w.bounds?.height >= 24 && loose(w)).sort((a, b) => high(b) - high(a)).slice(0, 4)
    return { there: base.is_on_screen === true && !!base.title, pid: base.pid, window_id: base.window_id, title: base.title, bounds: base.bounds, pops, ids: new Set(all.map(w => w.window_id)), z: high(base), others: real.filter(w => w !== base && w.title && !pops.some(p => p.window_id === w.window_id)).map(w => w.title + (on(w) && high(w) > high(base) ? ' (in front)' : '')) }
  }

  // Waits until the window stands still after a step, but not for long. A new window that came up is the one to go on in.
  // from: how the window looked before the last press. As long as it still looks like that, the press may only be on its way.
  async #settled(app, title, was, limit, from = null) {
    const again = async () => {
      const w = await this.#window(app, title, was.window_id); if (w.error || title || !was.ids) return w
      const top = await this.#window(app); return !top.error && top.title && !was.ids.has(top.window_id) && top.z > w.z ? top : w
    }
    let win = await again(), last = null; const t0 = Date.now()
    for (const end = Date.now() + limit; Date.now() < end && !win.error; win = await again()) {
      const r = await this.#read(app, win), now = r.error ?? this.#sign(win, r.shown); if ((now === last && (now !== from || Date.now() - t0 > 700)) || r.ms > 400) break
      last = now; await wait(110)
    }
    return win
  }
  #sign(win, shown) { return `${win.window_id}|${(win.pops ?? []).map(p => p.window_id)}|${shown.join('¦')}` }

  // Pop-ups of other programs that came up meanwhile. Only their names: to use one, Claude has to look at that app.
  async #elsewhere(pid) {
    const r = await this.driver.call('list_windows', { on_screen_only: true }), now = (r.data.windows ?? []).filter(w => w.is_on_screen && w.pid !== pid && w.pid !== process.ppid && !/claudius/i.test(w.app_name ?? '') && (w.bounds?.width ?? 0) * (w.bounds?.height ?? 0) > 2500)
    const known = this.around, fresh = known ? now.filter(w => !known.has(w.window_id)) : []; this.around = new Set(now.map(w => w.window_id))
    const names = [...new Set(fresh.map(w => clip(w.app_name, 50)).filter(Boolean))].slice(0, 3); if (!names.length) return {}
    return { elsewhere: names.map(n => blockedReason({ name: n }) ? `“${n}” came up on the screen. Only the user may answer that: tell them.` : `A window of “${n}” came up on the screen. If it is in the way, look at that app.`).join(' ') }
  }

  async #still(win, size) { return this.#framed(win, await this.driver.call('get_window_state', { pid: win.pid, window_id: win.window_id, tree_format: 'elements', max_elements: 1, include_screenshot: true, max_image_dimension: size, screenshot_format: 'jpeg', screenshot_quality: 60 })) }

  // How many picture points one point of a window has: points are given to the driver in those of its latest picture.
  #framed(w, r) { if (r.ok && r.data.screenshot_width && w.bounds) { if (this.frames.size > 400) this.frames.clear(); this.frames.set(w.window_id, r.data.screenshot_width / w.bounds.width) } return r }

  async #watch(app, win, { seconds, pictures, until }, ready) {
    const words = String(until ?? '').toLowerCase().split('|').map(w => w.trim()).filter(Boolean), n = Math.min(40, Math.max(2, Math.round(pictures ?? Math.min(40, Math.max(10, seconds / 7 || 10)))))
    seconds = Math.min(900, Math.max(1, seconds ?? (words.length ? 120 : 8)))
    const browser = watchOnly(app), now = async () => ((await this.driver.call('list_windows', { pid: win.pid })).data.windows ?? []).find(w => w.window_id === win.window_id), off = why => ({ error: `That window is off limits now because ${why}. Nothing more of it was looked at. Tell the user.` })
    if (browser) { const why = await this.#shut(await now() ?? win); if (why) return off(why) }
    this.emit('using', app.name); this.emit('doing', words.length ? `Waiting for “${clip(until, 40)}”` : `Watching for ${seconds} seconds`)
    try {
      if (!words.length) await this.#still(win, 200)        // the first picture of a window can take seconds, and those belong to the time to watch
      const r = await sample({ seconds, pictures: n, ready,
        take: async () => { const p = await this.#seen(browser, now, () => this.#still(win, side(n, win.bounds.width / win.bounds.height, 640))); if (p.shut) return p.shut === UNSURE ? null : off(p.shut); return p.image ? { data: p.image.data, mimeType: p.image.mimeType } : { error: clip(p.text, 200) } },
        until: words.length ? async () => { if (browser) { const w = await now(); if (!w || await this.#shut(w)) return false } const at = await this.#window(app, null, win.window_id), s = at.error ? at : await this.#read(app, at); return !s.error && s.shown.some(l => words.some(w => l.toLowerCase().includes(w))) } : undefined })
      if (r.error) return { error: r.error }
      if (words.length) return { found: r.met, note: r.cut ? CUT : r.met ? `It appeared after ${Math.round(r.took)} s.` : `It did not appear within ${seconds} s.`, images: r.images.slice(-1) }
      return { window: win.title || app.name, watched: `${seconds} s`, pictures: r.images.length, note: r.cut ? CUT : r.images.length < 2 ? 'Nothing moved.' : 'You cannot hear it.', images: r.images }
    } finally { this.emit('using', null) }
  }

  // The addresses of the pages that a browser window shows. They are read from the window itself: a title can say anything.
  // Null when that cannot be told. A browser that nobody has read yet needs a moment before it says what is in it.
  async #pages(w, limit = 2500) {
    for (const end = Date.now() + limit; ; await wait(150)) {
      const r = await this.driver.call('get_window_state', { pid: w.pid, window_id: w.window_id, tree_format: 'elements', include_screenshot: false, max_elements: 3000, timeout_ms: 1500 }), all = r.ok ? [...r.data.elements ?? [], ...r.data.observations ?? []] : [], byIndex = new Map(all.filter(e => Number.isInteger(e.element_index)).map(e => [e.element_index, e])), page = e => role(e.role) === 'webarea'
      // A page inside a page, such as an advert, is not what the window shows.
      const inner = e => { for (let q = byIndex.get(e.parent_index), i = 0; q && i < 60; q = byIndex.get(q.parent_index), i++) if (page(q)) return true; return false }
      const urls = all.filter(e => page(e) && !inner(e)).map(e => String(e.url ?? '')); if (urls.length && urls.every(Boolean)) return urls
      // An empty tab has no page at all. Then the title and the browser's own address line both have to say so.
      if (!urls.length && /^about:blank$/.test(w.title ?? '') && all.some(e => role(e.role) === 'textfield' && !e.in_web_content && e.value === 'about:blank')) return ['about:blank']
      if (Date.now() > end) return null
    }
  }
  // Why no picture of this browser window may be taken, or null. The answer holds while its title stays the same, for two seconds.
  async #shut(w, limit) {
    const known = this.checked.get(w.window_id); if (known && known.title === w.title && Date.now() - known.at < 2000) return known.why
    const at = Date.now(), urls = await this.#pages(w, limit); if (!urls) return UNSURE
    const why = urls.map(u => unseenPage(u, this.ownPort)).find(Boolean) ?? null; if (this.checked.size > 100) this.checked.clear(); this.checked.set(w.window_id, { title: w.title, at, why }); return why
  }
  checked = new Map()
  // A picture of a window. Of a browser only while its page may be seen, and thrown away if another page came up meanwhile.
  async #seen(browser, now, take, limit) {
    if (!browser) return take()
    const w = await now(), why = w ? await this.#shut(w, limit) : UNSURE; if (why) return { shut: why }
    const p = await take(), then = await now(); if (then?.title === w.title) return p
    const late = then ? await this.#shut(then) : UNSURE; return late ? { shut: late } : p
  }
  // Something in plain view on the main screen that nobody may take a picture of: a page or an app with passwords or money.
  // Gives a sentence about it, or null.
  async #private() {
    const [r, a, d] = [await this.driver.call('list_windows', { on_screen_only: true }), await this.#apps(), (await this.driver.call('get_screen_size')).data ?? {}], W = d.width ?? d.screen_width ?? Infinity, H = d.height ?? d.screen_height ?? Infinity
    const all = (r.data.windows ?? []).filter(w => w.is_on_screen !== false && (w.layer ?? 0) === 0 && w.bounds)
    // Covered means covered at every point: a strip of it could still be read.
    const peeks = w => { const x0 = Math.max(0, w.bounds.x), y0 = Math.max(0, w.bounds.y), x1 = Math.min(W, w.bounds.x + w.bounds.width), y1 = Math.min(H, w.bounds.y + w.bounds.height); if (x1 - x0 < 2 || y1 - y0 < 2) return false
      const over = all.filter(o => o !== w && (o.z_index ?? -1) > (w.z_index ?? -1)); for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) { const x = x0 + 1 + (x1 - x0 - 2) * i / 24, y = y0 + 1 + (y1 - y0 - 2) * j / 24; if (!over.some(o => inside(x, y, o.bounds))) return true } return false }
    for (const w of all) {
      const app = a.find(x => x.pid === w.pid) ?? { name: w.app_name }, browser = watchOnly(app), own = /passwords|money/.test(blockedReason(app) ?? ''); if (!browser && !own) continue
      if (browser && !w.title && w.bounds.width < 420 && w.bounds.height < 320) continue        // a bubble of the browser, not a page
      if (!peeks(w)) continue
      const off = own ? blockedReason(app) : await this.#shut(w); if (off) return `${browser ? `A page in ${clip(app.name, 40)}` : clip(app.name, 40)} is in view, and no picture may be taken of it because ${off}. So you saw nothing. Ask the user to put that window away, or use look on the app they mean.`
    }
    return null
  }

  // A YouTube video, in YouTube's own player on a page that Claudius controls. It goes from moment to
  // moment and takes a picture at each, without sound. Null when this video cannot be shown that way.
  async #tube(id, { a, b, pictures }, app, ready) {
    const v = this.viewer, mine = async () => ((await this.driver.call('list_windows', { app: app.bundle_id })).data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.is_on_screen && w.bounds?.height > 200 && w.pid !== this.avoid() && (!app.pid || w.pid === app.pid) && /^(\(\d+\) )?Claudius is watching/.test(String(w.title ?? ''))).sort((x, y) => (y.z_index ?? 0) - (x.z_index ?? 0))[0]
    this.emit('using', app.name)
    try {
      if (!v.open || v.video !== id) {
        this.emit('doing', 'Opening the video in your browser'); this.playing = null; await app.open(await v.show(id, a)); this.emit('raised')
        const up = await v.until(n => n.err || n.blocked || n.s === 1, 15000, ready); if (!await ready()) { v.send('pause'); return { error: CUT } }
        if (v.now?.err || v.now?.blocked || !v.open) { v.close(); return null }        // not allowed outside YouTube, or no connection: the ordinary way
        if (!up) { this.emit('doing', 'Waiting for the video, or an advert before it'); await v.until(n => n.s === 1 && n.t > 0.2, 45000, ready) }
      }
      if (!v.now) { this.stalled.add(id); return null }
      const title = clip(v.now.title, 120) || 'the video', length = v.now.d; if (length && a >= length) return { error: `The video is ${clock(length)} long. Give from and to within that.` }
      if (length) b = Math.min(b, length); const end = Math.min(b, a + 300), n = Math.min(40, Math.max(2, Math.round(pictures ?? Math.min(40, Math.max(10, (end - a) / 7))))), images = []; let win = await mine(), last = null, cut = false, stop = null
      if (win) await this.#still(win, 200)        // the first picture of a window can take seconds
      for (const t of spread(a, end, n)) {
        if (!await ready()) { cut = true; break }
        this.emit('doing', `Watching ${clock(t)} of ${clock(b)}`)
        if (!await v.go(t, ready) && !(v.open && await ready() && await v.go(t, ready, 6000))) { if (await ready()) { stop = v.open ? 'The video stopped loading in this player.' : 'The user closed the video.'; if (v.open) { this.stalled.add(id); v.close() } } else cut = true; break }
        // Covered or put away: it cannot be seen, so wait a moment for it to come back.
        for (const late = Date.now() + 30000; !(win = await mine()) || v.now?.hidden;) { if (!await ready() || Date.now() > late || !v.open) break; this.emit('doing', 'I can’t see the video. Bring its window back into view'); v.send('pause'); await wait(400) }
        if (!await ready()) { cut = true; break }
        if (!win || v.now?.hidden) { stop = 'Its window was closed, minimised or behind another tab.'; break }
        await wait(140); let p = await this.#still(win, side(n, win.bounds.width / win.bounds.height, 800))
        if (p.image?.data === last) { if (await this.covered(win.pid, win, true)) { await this.driver.call('bring_to_front', { pid: win.pid, window_id: win.window_id }); this.emit('raised') } await wait(350); p = await this.#still(win, side(n, win.bounds.width / win.bounds.height, 800)) }
        if (p.image) { last = p.image.data; images.push({ label: clock(v.now?.t ?? t), data: p.image.data, mimeType: p.image.mimeType }) }
      }
      v.send('pause'); const seen = images.length ? clock(cut || stop ? moment(images.at(-1).label) : end) : clock(a), left = !cut && !stop && b - end > 3
      const on = this.stalled.has(id) && !cut && b - moment(images.at(-1)?.label ?? clock(a)) > 3
      if (on && !images.length) return null
      this.emit('loose', ['video', left || on ? `The video was watched up to ${seen}, and up to ${clock(b)} was asked for. Go on with play_and_watch.` : null])
      if (!images.length && stop) return { error: `${stop} Nothing was seen.` }
      return { video: title, length: clock(length), watched: `${clock(a)} to ${seen}`, pictures: images.length, images,
        note: [cut && CUT, on ? `${stop} This is not all of it yet. Call play_and_watch again now, from ${seen} to ${clock(b)}: it goes on by itself on the video’s ordinary page, at normal speed.` : stop && `${stop} You saw it only up to ${seen}. Tell the user.`, left && `This is not all of it yet. Call play_and_watch again now, from ${seen} to ${clock(b)}.`, 'It played without sound, so nobody heard it. What was said is in the captions that watch_video gives.', 'The page closes by itself when you are done.'].filter(Boolean).join(' ') }
    } finally { this.emit('using', null) }
  }

  // Plays a video in the person's everyday browser and looks at that window, and only
  // while that video is in it. Nothing is clicked or typed there.
  async #play({ url, from, to, pictures }, hands) {
    const epoch = hands.epoch, ready = () => hands.ready(epoch); url = String(url ?? ''); if (!/^https?:\/\//i.test(url)) url = `https://${url}`
    const off = blockedSite(url, this.ownPort, true); if (off) return { error: `That address is off limits because ${off}. Tell the user.` }
    let a = moment(from) ?? 0; const b = moment(to); if (!(b > a)) return { error: 'Give from and to, such as 0:53 and 5:00.' }
    const app = await this.browser(); if (!app) return { error: 'The user’s own browser was not found.' }
    const key = `play ${app.bundle_id}`
    if (!this.approved.has(key)) {
      const y = await this.ask({ kind: 'app', title: `Let Claudius play videos in your ${app.name} and watch?`, detail: 'It opens the video there and looks at that window while the video is in it, until you close Claudius. All it can do there is play, pause and silence that video.' })
      if (y !== 'yes') return { error: y === 'no' ? 'The user does not want videos opened in their browser. Tell them what you could see without it.' : CUT }
      this.approved.add(key)
    }
    if (!await ready()) return { error: CUT }
    const id = tubeId(url); if (id && !this.stalled.has(id)) { const r = await this.#tube(id, { a, b, pictures }, app, ready); if (r) return r }
    const at = new URL(url), tube = /(^|\.)(youtube\.com|youtu\.be)$/.test(at.hostname), same = tube ? at.searchParams.get('v') ?? at.pathname : at.href.split('#')[0]
    const start = a > 8 ? Math.floor(a - 5) : 0        // a little early: the first picture of a window takes some seconds
    if (tube) { if (start) at.searchParams.set('t', `${start}s`); else at.searchParams.delete('t') } else if (start) at.hash = `t=${start}`
    const plain = t => String(t ?? '').replace(/^\(\d+\)\s*/, '').slice(0, 40), list = async () => ((await this.driver.call('list_windows', { app: app.bundle_id })).data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.is_on_screen && w.bounds?.height > 200 && w.pid !== this.avoid() && (!app.pid || w.pid === app.pid)).sort((x, y) => (y.z_index ?? 0) - (x.z_index ?? 0))
    const loose = t => this.emit('loose', ['video', t])
    this.emit('using', app.name); this.emit('doing', 'Opening the video in your browser')
    try {
      // The next part of a video that is still playing there: just go on looking.
      let p = this.playing; const now = p && p.a + (Date.now() - p.t0) / 1000
      if (p?.same === same && Math.abs(now - a) < 45 && plain((await list()).find(w => w.window_id === p.id)?.title) === p.name) a = Math.min(now, b - 2)
      else {
        p = this.playing = null; const old = new Map((await list()).map(w => [w.window_id, plain(w.title)])), hoped = plain(await this.titled(same)); await app.open(at.href)
        // Its window is the one that came to the front with this video's title in it. Without a known title: the one in front whose title is new.
        for (let n = 0, was = '', end = Date.now() + 15000; Date.now() < end && !p;) {
          if (!await ready()) return { error: CUT }
          await wait(300); const w = (await list())[0], t = plain(w?.title); if (!t || (hoped ? t !== hoped && Date.now() < end - 6000 : false) || t === old.get(w.window_id) && t !== hoped || /^(new tab|untitled|about:blank|youtube)$/i.test(t) || t.startsWith(at.host)) { n = 0; continue }
          n = t === was ? n + 1 : 0; was = t; if (n >= 2) p = this.playing = { same, tube, pid: w.pid, paused: false, muted: false, id: w.window_id, name: t, title: w.title, t0: Date.now() - 900, a: start }
        }
        this.emit('raised'); if (!p) return { error: 'The video’s page did not come up in the user’s browser. Ask them to have a look.' }
        const w = (await list()).find(w => w.window_id === p.id); if (start && w && plain(w.title) === p.name) await this.#still(w, 200)
        const now = p.a + (Date.now() - p.t0) / 1000; if (now < a) await wait((a - now) * 1000); else a = Math.min(now, b - 2); if (!await ready()) return { error: CUT }
      }
      const seconds = Math.min(300, b - a), n = Math.min(40, Math.max(2, Math.round(pictures ?? Math.min(40, Math.max(10, seconds / 7))))), t0 = Date.now(), unseen = []; let gone = false, last = null, away = 0
      const time = () => a + (Date.now() - t0) / 1000, miss = t => { const u = unseen.at(-1); if (u && !u.over) u.to = t; else unseen.push({ from: Math.max(a, t - seconds / n), to: t }); this.emit('doing', 'I can’t see the video. Bring its window back into view') }
      let broke = false; const r = await sample({ seconds, pictures: n, ready: async () => { if (gone) return false; const t = Date.now(), ok = await ready(); if (ok && Date.now() - t > 700) { broke = gone = true; return false } return ok }, take: async () => {
        const w = (await list()).find(w => w.window_id === p.id); if (!w) { away ||= Date.now(); miss(time()); gone = Date.now() - away > 30000; return null }        // minimised, or another desktop is showing: give it a moment
        away = 0; if (plain(w.title) !== p.name) { gone = true; return null }        // another page is in front now, which is none of its business
        const s = await this.#still(w, side(n, w.bounds.width / w.bounds.height, 800)), t = time()
        // A browser stops drawing a window that is completely covered, so its picture stands still.
        const hidden = !!s.image && s.image.data === last && await this.covered(w.pid, w, true); if (hidden) miss(t); else if (unseen.length) unseen.at(-1).over = true
        last = s.image?.data ?? last; if (!hidden) this.emit('doing', `Watching ${clock(t)} of ${clock(b)}`); return s.image ? { label: `about ${clock(t)}`, data: s.image.data, mimeType: s.image.mimeType } : { error: clip(s.text, 200) } } })
      if (r.error && !r.images.length) return { error: r.error }
      if (!r.cut && !gone) while (Date.now() - t0 < seconds * 1000 - 200 && await ready()) await wait(200)
      const end = Math.min(b, a + (Date.now() - t0) / 1000), left = b - end > 3 && !gone && !r.cut, stuck = r.images.length < 3 && seconds > 15 && !unseen.length
      const lost = unseen.filter(u => u.to - u.from > 10).map(u => `${clock(u.from)} to ${clock(u.to)}`).join(', ')
      if (gone) this.playing = null
      loose(left && !stuck ? `The video was watched up to ${clock(end)}, and up to ${clock(b)} was asked for. Go on with play_and_watch.` : lost && !gone && !r.cut ? `The part from ${lost} was not seen, because the video’s window was out of sight. Say in one short line that its window has to stay in view, then watch that part again with play_and_watch.` : null)
      return { video: clip(p.title, 120), watched: `about ${clock(a)} to ${clock(end)}`, pictures: r.images.length, images: r.images, ...(lost && { notSeen: lost }),
        note: [broke && `The user paused this and wants you to go on now. Call play_and_watch again, from ${clock(end)} to ${clock(b)}.`, lost && !gone && `The video’s window was out of sight from ${lost}, so nothing was seen there. This is not the whole of what was asked: say in one short line that its window has to stay in view, then watch that part again with play_and_watch.`, gone && !broke ? `You saw it only up to ${clock(unseen.at(-1)?.over === undefined && away ? unseen.at(-1).from : end)}: ${away ? 'its window was closed, minimised or on another desktop' : 'the user went to another page in that window'}, so you stopped looking. Tell them, and that you can watch the rest when it is back.` : r.cut && CUT, stuck && 'The picture hardly changed, so the video may not be playing. Ask the user to press play in their browser, then use play_and_watch again.', left && !stuck && `This is not all of it yet, and it goes on playing. Call play_and_watch again now, from ${clock(end)} to ${clock(b)}.`, 'The times are from the clock, so an advert or a pause shifts them. You cannot hear it.', !left && 'It is paused by itself when you are done.'].filter(Boolean).join(' ') }
    } finally { this.emit('using', null) }
  }

  // A video in an ordinary page of the person's browser has no such remote control. On YouTube, its own keys work: K and M.
  async remote(kind) {
    const p = this.playing, key = { halt: 'k', play: 'k', mute: 'm', unmute: 'm', shut: 'k' }[kind]; if (!p?.tube) return false
    if (kind === 'play' ? !p.paused : ['halt', 'shut'].includes(kind) ? p.paused : kind === 'mute' ? p.muted : !p.muted) return false
    const w = ((await this.driver.call('list_windows', { pid: p.pid })).data.windows ?? []).find(w => w.window_id === p.id); if (!w || !String(w.title ?? '').replace(/^\(\d+\)\s*/, '').startsWith(p.name)) return false        // another page is in front there now
    const r = await this.driver.call('press_key', { pid: p.pid, window_id: p.id, key }); if (!r.ok) return false
    if (key === 'k') p.paused = kind !== 'play'; else p.muted = kind === 'mute'
    return true
  }

  // The whole main screen. It can show anything that happens to be open, so the person is asked first.
  async #screen({ seconds }, hands) {
    const ready = () => hands.ready(epoch), epoch = hands.epoch
    if (!this.approved.has('the whole screen')) {
      const a = await this.ask({ kind: 'app', title: 'Let Claudius see your whole screen?', detail: 'It sees everything that is open on your main screen, including private things, whenever it needs to look, until you close Claudius.' })
      if (a !== 'yes') return { error: a === 'no' ? 'The user does not want you to see the whole screen. Ask which app they mean and look at that one.' : 'The user said something new or stopped. Read it before going on.' }
      this.approved.add('the whole screen')
    }
    if (!seconds) { if (!await ready()) return { error: CUT }; const p = await this.#openshot(1280), m = this.mouse, k = this.views.get('the whole screen')?.shot.scale; return p.error ? p : { screen: `${p.w} by ${p.h}`, ...(m && k && Date.now() - m.at < 120000 && m.x >= 0 && m.y >= 0 && m.x < p.w * k && m.y < p.h * k && { userPointedAt: `x ${Math.round(m.x / k)}, y ${Math.round(m.y / k)}` }), note: 'To use something you see here, use look on its app.', image: p } }
    this.emit('using', 'the whole screen'); this.emit('doing', `Watching for ${seconds} seconds`)
    try { const r = await sample({ seconds: Math.min(60, Math.max(1, seconds)), pictures: 12, ready, take: () => this.#openshot(900) }); return r.error ? { error: r.error } : { watched: `${seconds} s`, note: r.cut ? CUT : 'You cannot hear it.', images: r.images } } finally { this.emit('using', null) }
  }
  // The screen, unless something private is in view. Checked before, and again if a browser went to another page meanwhile.
  async #openshot(size) {
    const off = await this.#private(); if (off) return { error: off }
    const p = await this.#shot(size), late = await this.#private(); return late ? { error: late } : p
  }
  async #shot(size) {
    const file = path.join(this.driver.dir, `screen-${Date.now()}.png`), small = file.replace('.png', '.jpg')
    try {
      const r = await this.driver.call('get_desktop_state', { max_image_dimension: size, screenshot_out_file: file })
      if (!r.ok) return { error: clip(r.text, 300) }
      await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '60', file, '--out', small])
      this.views.set('the whole screen', { shot: { scale: r.data.screen_width / r.data.screenshot_width } })
      return { data: readFileSync(small).toString('base64'), mimeType: 'image/jpeg', w: r.data.screenshot_width, h: r.data.screenshot_height }
    } catch (e) { return { error: clip(e.message, 200) } } finally { rmSync(file, { force: true }); rmSync(small, { force: true }) }
  }

  // What the user points at with the mouse while they talk: a picture of that window around the spot, with a ring on it.
  // It is taken only when their words point at something, and never of an app that holds passwords or money.
  async under(x, y, free = false) {
    const mouse = this.mouse = { x, y, at: Date.now() }, high = w => w.z_index ?? -1
    const w = ((await this.driver.call('list_windows', { on_screen_only: true })).data.windows ?? []).filter(w => w.is_on_screen !== false && !/^claudius$/i.test(w.app_name ?? '') && inside(x, y, w.bounds)).sort((a, b) => high(b) - high(a))[0]; if (!w || (process.env.CLAUDIUS_ONLY && w.app_name !== process.env.CLAUDIUS_ONLY)) return null        // tests take pictures of the practice app only
    const own = w.pid === this.avoid(), app = own ? { name: 'the Claudius browser' } : (await this.#apps()).find(a => a.pid === w.pid) ?? { name: w.app_name }, name = own ? app.name : `the app “${clip(app.name, 40)}”`; Object.assign(mouse, { pid: w.pid, window_id: w.window_id })
    if (!own && unseen(app)) return { note: `While saying this, the user pointed with the mouse at something in ${name}. You cannot see it, because ${blockedReason(app)}. Tell them.` }
    // The first picture of a window can take seconds, and the words wait for this. Where it is is known by then, and is told in any case.
    const plain = { note: `While saying this, the user pointed with the mouse at something in ${name}. ${own ? 'Look at the page' : blockedReason(app) ? 'Use see_screen, where userPointedAt gives the spot' : 'Use look on it, where underMouse names it'}.` }
    if (!free && !own && !['the whole screen', app.bundle_id, `watch ${app.bundle_id}`].some(k => this.approved.has(k))) return plain
    const seen = this.#ringed({ x, y, w, own, app, name, plain }).catch(() => plain); return Promise.race([seen, wait(Math.max(0, 1500 - (Date.now() - mouse.at))).then(() => plain)])
  }
  async #ringed({ x, y, w, own, app, name, plain }) {
    const browser = own || !!watchOnly(app), now = async () => ((await this.driver.call('list_windows', { pid: w.pid })).data.windows ?? []).find(o => o.window_id === w.window_id)
    const r = await this.#seen(browser, now, () => this.driver.call('get_window_state', { pid: w.pid, window_id: w.window_id, include_accessibility_tree: false, include_screenshot: true, screenshot_format: 'png', max_image_dimension: Math.min(2880, Math.round(2 * Math.max(w.bounds.width, w.bounds.height))) }), 900)
    if (r.shut) return { note: `While saying this, the user pointed with the mouse at something in ${name}. You cannot see it, because ${r.shut}. Tell them.` }
    let p; try { p = png(Buffer.from(r.image.data, 'base64')) } catch { return plain }
    const k = p.w / w.bounds.width, cx = (x - w.bounds.x) * k, cy = (y - w.bounds.y) * k, W = Math.min(p.w, Math.round(640 * k)), H = Math.min(p.h, Math.round(440 * k)), left = Math.round(Math.min(Math.max(cx - W / 2, 0), p.w - W)), top = Math.round(Math.min(Math.max(cy - H / 2, 0), p.h - H)), out = Buffer.alloc(W * H * 3)
    for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
      const s = ((top + i) * p.w + left + j) * p.n, o = (i * W + j) * 3, d = Math.hypot(left + j - cx, top + i - cy) / k, ring = d > 17 && d < 20 ? [255, 40, 40] : d > 15.5 && d < 21.5 ? [255, 255, 255] : null
      for (let c = 0; c < 3; c++) out[o + c] = ring ? ring[c] : p.data[s + c]
    }
    const image = await this.#small(W, H, out)
    return { image, note: `While saying this, the user pointed with the mouse at the middle of the red ring in this picture, in ${name}. Words like “this” and “here” most likely mean that spot. The ring is not on their screen.${own ? '' : watchOnly(app) ? ' That is their own browser: you can look there, but not click.' : blockedReason(app) ? ` You can see this, but not use that app, because ${blockedReason(app)}.` : ''}` }
  }
  // A picture of ours, made small enough to send quickly.
  async #small(w, h, rgb) {
    const file = path.join(this.driver.dir ?? os.tmpdir(), `part-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`), small = file.replace('.png', '.jpg')
    try { writeFileSync(file, toPng(w, h, rgb)); await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', file, '--out', small]); return { data: readFileSync(small).toString('base64'), mimeType: 'image/jpeg' } }
    catch { return { data: toPng(w, h, rgb).toString('base64'), mimeType: 'image/png' } } finally { rmSync(file, { force: true }); rmSync(small, { force: true }) }
  }

  // Where things are on the screen, for drawing on top of them.
  async spots(marks, name, title) {
    if (/^(the )?(whole )?screen$/i.test(name)) {
      const scale = this.views.get('the whole screen')?.shot.scale; if (!scale) return { error: 'Use see_screen first.' }
      if (marks.some(m => typeof m.x !== 'number' || typeof m.y !== 'number')) return { error: 'On the whole screen, give x and y from the latest picture.' }
      const spots = marks.map(m => ({ x: m.x * scale, y: m.y * scale, w: 0, h: 0, ...(m.x2 >= 0 && { x2: m.x2 * scale, y2: m.y2 * scale }) })); return { find: async () => ({ spots }) }
    }
    const got = await this.#admit(name); if (got.error) return got
    const win = await this.#window(got.app, title); if (win.error) return win
    const id = got.app.bundle_id, { shot, ox = 0, oy = 0 } = this.views.get(id) ?? {}; let r = await this.#read(got.app, win); if (r.error) return r
    for (const m of marks) if (m.name || m.on !== undefined) { const t = target(m, this.views.get(id)); if (!t.el) return { error: t.wrong ?? t.missing } } else if (!shot || typeof m.x !== 'number') return { error: 'Name the control, or look at the window with picture and give x and y from it.' }
    const bounds = async () => (await this.driver.call('list_windows', { pid: win.pid })).data.windows?.find(w => w.window_id === win.window_id)
    const start = await bounds(); if (!start) return { error: 'That window is not on the screen.' }
    let slow = r.ms > 300, base = start.bounds, n = 0
    return { pid: win.pid, window: start, find: async () => {
      if (this.active) return undefined          // busy pressing things there
      const w = await bounds(); if (!w) return null
      const v = this.views.get(id), sized = w.bounds.width !== base.width || w.bounds.height !== base.height
      if (sized || (++n % 4 === 0 && !slow)) { r = await this.#read(got.app, win); if (!r.error) { base = w.bounds; slow = r.ms > 300 } }
      const dx = w.bounds.x - base.x, dy = w.bounds.y - base.y
      return { window: w, spots: marks.map(m => {
        if (!m.name && m.on === undefined) return { x: m.x * shot + w.bounds.x + ox, y: m.y * shot + w.bounds.y + oy, w: 0, h: 0, ...(m.x2 >= 0 && { x2: m.x2 * shot + w.bounds.x + ox, y2: m.y2 * shot + w.bounds.y + oy }) }
        const f = target(m, v).el?.frame; return f && f.w > 0 ? { x: f.x + dx, y: f.y + dy, w: f.w, h: f.h } : null
      }) }
    } }
  }

  // Reads the window, with everything in front of it, and refreshes the control numbers.
  async #read(app, win, { find, picture } = {}) {
    await this.waker?.pending(win.pid)
    const t0 = Date.now(), pops = win.pops ?? [], many = picture && pops.length
    const get = (id, more) => this.driver.call('get_window_state', { pid: win.pid, window_id: id, tree_format: 'elements', include_screenshot: false, max_elements: 3000, ...more })
    const r = await get(win.window_id, picture && !many && { include_screenshot: true, max_image_dimension: 1280, screenshot_format: 'jpeg', screenshot_quality: 75 })
    if (!r.ok) return { error: clip(r.text, 400) }
    if (picture && !many) this.#framed(win, r)
    const usable = (list, id, k) => (list ?? []).filter(e => Number.isInteger(e.element_index)).map(e => ({ ...e, in: id, ...(k && { element_index: e.element_index + k * 1e5, parent_index: Number.isInteger(e.parent_index) ? e.parent_index + k * 1e5 : `pop-up` }) }))
    let all = usable(r.data.elements, win.window_id); const seenIn = b => o => !o.frame || (o.frame.x > b.x - 4 && o.frame.y > b.y - 4 && o.frame.x + o.frame.w < b.x + b.width + 4 && o.frame.y + o.frame.h < b.y + b.height + 4), key = e => `${role(e.role)}|${labelOf(e)}|${Object.values(e.frame ?? {}).join()}`, front = []
    for (const [i, p] of pops.entries()) {
      let host = this.hosts.get(p.window_id), own = [], said = []
      if (host !== win.window_id) {
        const s = await get(p.window_id, { max_elements: 400 })
        if (s.ok) {
          own = usable(s.data.elements, p.window_id, i + 1); said = s.data.observations ?? []
          const base = new Set(all.map(key)); host = s.data.ax_host_window_id ?? p.window_id; if (own.length && own.filter(e => base.has(key(e))).length * 2 >= own.length) host = win.window_id        // a question attached to the window is listed there as well
          // The controls of a bubble are listed under the window it belongs to. That can be another one than the one in use.
          if (host !== p.window_id && host !== win.window_id) { const h = await get(host); own = h.ok ? usable(h.data.elements, host, i + 1).filter(e => e.frame && seenIn(p.bounds)(e)) : []; said = [] }
          if (this.hosts.size > 400) this.hosts.clear(); this.hosts.set(p.window_id, host)
        }
      }
      if (host === win.window_id) for (const e of all) { if (e.front === undefined && e.frame && role(e.role) !== 'window' && seenIn(p.bounds)(e)) e.front = i }
      else all = all.concat(own.map(e => ({ ...e, front: i })))
      front.push({ window: p, host: host ?? p.window_id, said })
    }
    const old = this.views.get(app.bundle_id), before = old?.window_id === win.window_id && old.pid === win.pid ? old : null
    const numbers = before?.numbers ?? new Numbers(), items = new Map(), shown = [], first = [], byIndex = new Map(all.map(e => [e.element_index, e])); let last = null
    // Controls that share a name, or have none, are told apart by the words beside them.
    const press = all.filter(e => e.frame?.w > 0 && (PRESS.has(role(e.role)) || FIELD.test(role(e.role)))), twin = new Map(); for (const e of press) { const k = `${role(e.role)}|${labelOf(e)}`; twin.set(k, (twin.get(k) ?? 0) + 1) }
    const texts = all.filter(e => e.frame?.w > 0 && ['statictext', 'link', 'heading', 'cell'].includes(role(e.role)) && clip(labelOf(e) || e.value)), shot = picture && !many && r.data.screenshot_width ? r.data.screenshot_width / r.data.window_bounds.width : 0; let bare = 0
    const beside = e => {
      const kind = role(e.role), label = labelOf(e), f = e.frame; if (!f || !(PRESS.has(kind) || FIELD.test(kind)) || (label && twin.get(`${kind}|${label}`) < 2)) return ''
      const cy = f.y + f.h / 2; let best = null, near = 320
      for (const t of texts) { const g = t.frame, own = clip(labelOf(t) || t.value, 60); if (t === e || !own || own === label || Math.abs(g.y + g.h / 2 - cy) > Math.max(f.h, g.h) / 2 + 3 || inside(g.x + g.w / 2, g.y + g.h / 2, f)) continue; const gap = Math.max(g.x - f.x - f.w, f.x - g.x - g.w, 0); if (gap < near) { near = gap; best = own } }
      if (!label) bare++; e.by = best ?? ''
      return `${label ? '' : ' (no name)'}${best ? ` by “${best}”` : ''}${!label && shot ? ` at ${Math.round((f.x + f.w / 2 - win.bounds.x) * shot)}, ${Math.round(cy * shot - win.bounds.y * shot)}` : ''}`
    }
    // Words that only repeat the button, link or row they are in say nothing new. In a chat app that is half of the window.
    const repeated = (e, label) => { for (let q = byIndex.get(e.parent_index), i = 0; q && i < 4; q = byIndex.get(q.parent_index), i++) if (role(q.role) !== 'window' && role(q.role) !== 'webarea' && says(labelOf(q), label)) return true; return false }
    for (const [n, e] of numbers.assign(all)) {
      const kind = role(e.role), label = clip(e.label ?? e.title), value = isSecret(e) ? '(hidden)' : clip(e.value, 160)
      items.set(n, { ...e, role: kind, n })
      if ((PLAIN.has(kind) || kind === 'statictext') && !label && !value) continue
      if (kind === 'statictext' && label && (!value || value === label) && repeated(e, label)) continue
      if (['statictext', 'group'].includes(kind) && label && last?.kind === kind && last.label === label && last.value === value) continue       // some apps list the same words twice in a row
      last = { kind, label, value };
      (e.front === undefined ? shown : first).push(`${n} ${kind}${label ? ` "${label}"` : ''}${beside(items.get(n))}${value && value !== label ? ` = ${JSON.stringify(value)}` : ''}${e.enabled === false ? ' (disabled)' : ''}${e.selected ? ' (selected)' : ''}`)
    }
    const words = list => (list ?? []).map(o => clip(o.value ?? o.label, 160)).filter(Boolean)
    for (const t of words(r.data.observations)) shown.push(`· text ${JSON.stringify(t)}`)
    // What each pop-up says, and what can be pressed in it.
    front.forEach((f, i) => {
      const mine = [...items.values()].filter(e => e.front === i), text = mine.filter(e => ['statictext', 'heading'].includes(e.role)).map(e => clip(e.label ?? e.title ?? e.value, 160))
      f.text = clip([...new Set([clip(f.window.title), ...text, ...words(f.host === win.window_id ? (r.data.observations ?? []).filter(o => o.frame && seenIn(f.window.bounds)(o)) : f.said)].filter(Boolean))].join(' '), 260)
      f.press = mine.filter(e => PRESS.has(e.role) || /text(field|area)|slider|searchfield/.test(e.role)); f.blind = !mine.some(e => labelOf(e) && e.role !== 'window')
    })
    shown.unshift(...first)
    // "told" is what Claude was last shown, so a quiet re-read does not hide changes from it.
    const view = { at: Date.now(), pid: win.pid, window_id: win.window_id, numbers, items, seen: new Set(shown), told: before?.told, choices: before?.choices, pending: !!r.data.web_content_pending && shown.length < 40, win, front, shot: before?.shot, ox: before?.ox, oy: before?.oy }
    this.views.set(app.bundle_id, view)
    let image = r.image; if (picture && r.data.screenshot_width) Object.assign(view, { shot: r.data.window_bounds.width / r.data.screenshot_width, ox: 0, oy: 0 })     // screen points per picture point
    if (many) { const p = await this.#together(win, pops); image = p.image; if (p.image) Object.assign(view, { shot: p.shot, ox: p.ox, oy: p.oy }) }
    const out = { ms: Date.now() - t0, shown, items, before, front, image, bare, truncated: r.data.truncated }
    this.latest = { app: app.bundle_id, id: win.window_id, at: Date.now(), r: out }; return out
  }

  // One picture of a window with everything in front of it, each at its place, also where it sticks out.
  async #together(win, pops) {
    const all = [win, ...[...pops].reverse()], x0 = Math.min(...all.map(w => w.bounds.x)), y0 = Math.min(...all.map(w => w.bounds.y)), wide = Math.max(...all.map(w => w.bounds.x + w.bounds.width)) - x0, high = Math.max(...all.map(w => w.bounds.y + w.bounds.height)) - y0
    const k = Math.min(2, 1280 / Math.max(wide, high)), W = Math.round(wide * k), H = Math.round(high * k), out = Buffer.alloc(W * H * 3, 60)
    for (const w of all) {
      const r = this.#framed(w, await this.driver.call('get_window_state', { pid: win.pid, window_id: w.window_id, include_accessibility_tree: false, include_screenshot: true, screenshot_format: 'png', max_image_dimension: Math.max(64, Math.round(Math.max(w.bounds.width, w.bounds.height) * k)) })); if (!r.image) continue
      let p; try { p = png(Buffer.from(r.image.data, 'base64')) } catch { continue }
      const left = Math.round((w.bounds.x - x0) * k), top = Math.round((w.bounds.y - y0) * k), ww = Math.min(W - left, Math.round(w.bounds.width * k)), hh = Math.min(H - top, Math.round(w.bounds.height * k))
      for (let y = 0; y < hh; y++) { const sy = Math.min(p.h - 1, Math.floor(y * p.h / hh)); for (let x = 0; x < ww; x++) {
        const i = (sy * p.w + Math.min(p.w - 1, Math.floor(x * p.w / ww))) * p.n, o = ((top + y) * W + left + x) * 3, a = p.n === 4 ? p.data[i + 3] / 255 : 1; if (!a) continue
        for (let c = 0; c < 3; c++) out[o + c] = p.data[i + c] * a + out[o + c] * (1 - a)
      } }
    }
    return { shot: 1 / k, ox: x0 - win.bounds.x, oy: y0 - win.bounds.y, image: await this.#small(W, H, out) }
  }

  async #look(app, win, { find, picture, nameless }, onlyChanges = false) {
    if (win.error) return win
    // Read a moment ago, and nothing was done since: that reading still holds.
    const just = this.latest; let r = just && !picture && just.id === win.window_id && !win.pops?.length && just.app === app.bundle_id && Date.now() - just.at < Math.max(150, just.r.ms * 0.7) ? just.r : await this.#read(app, win, { find, picture })
    if (r.error) return r
    // A pop-up without anything readable in it can only be used by its picture, so that comes along at once.
    // The same goes for an app that does not tell what is in its window.
    const mute = this.views.get(app.bundle_id).pending, blind = mute || r.front.some(f => f.blind); if (blind && !picture) { const told = r.before?.told; r = await this.#read(app, win, { find, picture: picture = true }); if (r.error) return r; r.before = { ...r.before, told } }
    // Buttons without a name can only be told apart by how they look. One picture is far quicker than guessing.
    if (r.bare && !mute && !picture && (!onlyChanges || nameless)) { const told = r.before?.told, p = await this.#read(app, win, { find, picture: true }); if (!p.error) { r = { ...p, before: { ...p.before, told } }; picture = true } }
    const { shown, items } = r, told = r.before?.told
    this.views.get(app.bundle_id).told = new Set(shown)
    const base = { window: win.title || app.name, ...(win.others?.length && { otherWindows: win.others }) }
    if (r.front.length) base.popup = r.front.map(f => f.blind ? `${f.text ? `“${f.text}” is` : 'Something is'} in front, and its buttons cannot be read. Find them in the picture and use click_at.` : `${(f.window.layer ?? 0) === 101 ? 'A menu is open' : f.text ? `“${f.text}” is in front` : 'A pop-up is in front'}. In it: ${f.press.slice(0, 16).map(e => `${e.n} ${labelOf(e) ? `“${labelOf(e)}”` : `(${e.role} without a name${corner(e.frame, f.window.bounds)})`}${e.enabled === false ? ' (disabled)' : ''}`).join(', ') || 'nothing to press'}.`).join(' ')
    // “Click this”: the smallest control under the spot that the user pointed at.
    const m = this.mouse, under = !onlyChanges && m?.window_id === win.window_id && Date.now() - m.at < 120000 && [...items.values()].filter(e => e.frame?.w > 0 && e.role !== 'window' && (labelOf(e) || PRESS.has(e.role)) && inside(m.x, m.y, e.frame)).sort((a, b) => a.frame.w * a.frame.h - b.frame.w * b.frame.h)[0]
    if (under) base.underMouse = `${under.n} ${under.role}${labelOf(under) ? ` “${clip(labelOf(under), 120)}”` : ''}`
    if (r.bare && picture && !mute) base.nameless = 'Some buttons here have no name. The list says where each is in the picture: press the one you want with click and on.'
    if (mute) base.unread = 'This app does not say what is in its window. Go by the picture, and use click_at.'
    if (r.truncated) base.partial = 'This window has more than was read. Use find to search it.'
    report(base, { shown, items, told, find, onlyChanges })
    return picture && r.image ? { ...base, image: r.image } : base
  }

  // One step. Called by the hands, which already handled pause, steer and stop.
  async perform(step, ctx) {
    const { app } = step, view = () => this.views.get(app.bundle_id), stopped = { ok: false, message: 'The user stopped this or said something new.' }
    const again = async () => { const w = await this.#settled(app, null, step.win, 0); return w.error ? w : this.#read(app, w) }
    if (step.do === 'wait') return this.#pause(step, ctx, again, view)
    if (step.do === 'key') step = { ...step, keys: plainKeys(step.keys) }
    // What a step means is looked up in the window as it is now, not as it was before the last press or while Claude was thinking.
    // A window that was never looked at is read first in any case: the question has to know what is in it.
    if (view()?.window_id !== step.win.window_id || (this.old && (step.name || step.on !== undefined))) { await again(); this.old = false }
    // The control may only just be appearing, or be off for a moment. With within it is waited for.
    const using = ['click', 'double_click', 'type', 'set'].includes(step.do), off = f => using && f.el?.enabled === false, limit = Math.min(Math.max(step.within ?? 1.2, 0), 60) * 1000; let t0 = Date.now()
    let found = target(step, view())
    const known = new Set((view()?.front ?? []).map(f => f.window.window_id)); let came = null, still = null
    while ((found.missing && Date.now() - t0 < limit) || (off(found) && Date.now() - t0 < Math.max(limit, 2500))) {
      const n = await onward(ctx); if (n === null) return stopped; t0 += n
      await again(); found = target(step, view())
      // During a long wait something else may come up in front. Claude hears of it at once, not when the wait is over.
      if (found.missing && step.within > 2) { const f = (view()?.front ?? []).find(f => !known.has(f.window.window_id)); if (!f) came = null; else if (came?.id !== f.window.window_id) came = { id: f.window.window_id, at: Date.now() }; else if (Date.now() - came.at > 400) return { ok: false, message: `${f.text ? `“${clip(f.text, 120)}”` : 'A pop-up'} came up in front meanwhile. If it is in the way, deal with it first, then repeat this step.` } }
      // A short wait is for a window that is on its way. In one that stands perfectly still, a guessed name does not come any more.
      if (found.missing && limit <= 6000 && limit > 1600) { const now = this.#sign(view().win, [...view().seen]); if (now !== still?.now) still = { now, at: Date.now() }; else if (Date.now() - still.at > 1500) break }
      if (found.missing || off(found)) await wait(90)
    }
    if (found.wrong || found.missing) return { ok: false, message: (found.wrong ?? found.missing) + (step.within > 1 && found.missing ? ` It did not come within ${Math.min(step.within, Math.round((Date.now() - t0) / 100) / 10)} s.` : '') }
    // Words and Return go to whatever has the focus. After a press that leads somewhere, that is only right once the window has followed.
    const blindly = !found.el && (step.do === 'type' || (step.do === 'key' && /^(return|enter)$/i.test(step.keys?.at(-1) ?? '')))
    if (blindly && this.leads && this.acted) for (let end = Date.now() + 900, last = null; Date.now() < end;) {
      const n = await onward(ctx); if (n === null) return stopped; end += n
      await again(); const now = this.#sign(view().win, [...view().seen]); if (now === last && now !== this.acted) break; last = now; await wait(90)
    }
    let v = view(), win = v?.win ?? step.win, el = /click$/.test(step.do) ? holder(v, found.el) : found.el ?? null; const name = e => clip(e?.label ?? e?.title), scale = v?.shot
    const spot = (x, y) => ({ x: win.bounds.x + (v.ox ?? 0) + x * scale, y: win.bounds.y + (v.oy ?? 0) + y * scale }), middle = e => e?.frame ? { x: e.frame.x + e.frame.w / 2, y: e.frame.y + e.frame.h / 2 } : null
    let label = name(el), at = middle(el), drop = null, over = el
    if (['click_at', 'drag'].includes(step.do) && !el) {
      // No picture of this window yet, but one of the whole screen: then the point is in that one.
      const whole = !scale && this.views.get('the whole screen')?.shot.scale; if (whole && win.bounds && typeof step.x === 'number') { const p = { x: step.x * whole, y: step.y * whole }; if (inside(p.x, p.y, win.bounds)) { at = p; over = this.#under(v, at); label = name(over) } }
    }
    if (['click_at', 'drag'].includes(step.do) && !el && !(at && step.do === 'click_at')) {
      if (typeof step.x !== 'number' || typeof step.y !== 'number' || !scale || !win.bounds) return { ok: false, message: 'Look at the window with picture first, then give x and y from it.' }
      at = spot(step.x, step.y); over = this.#under(v, at); label = name(over)
    }
    if (step.do === 'drag') {
      const goal = step.to ? target({ name: step.to }, v) : null; if (goal && !goal.el) return { ok: false, message: goal.wrong ?? goal.missing }
      const b = goal ? middle(goal.el) : typeof step.x2 === 'number' && typeof step.y2 === 'number' && scale ? spot(step.x2, step.y2) : null
      if (!at || !b) return { ok: false, message: 'Look at the window with picture first, and say where to drop it: a name in to, or x2 and y2.' }
      drop = { b, label: name(goal?.el ?? this.#under(v, b)) }
    }
    if (off(found)) return { ok: false, message: `“${label || step.on}” is disabled.` }
    if (['type', 'set', 'key'].includes(step.do)) {
      const typing = step.do !== 'key' || (String(step.keys?.at(-1) ?? '').length === 1 && !step.keys.some(k => /^(cmd|command|ctrl|control)$/i.test(k)))
      if (isSecret(el) || (!el && typing && await this.#secret(win.pid))) return { ok: false, message: 'That is a password field. Ask the user to fill it in.' }
    }
    // Before Return sends something: it has to stand where it was written, in the field that was meant, or it would go to someone else.
    const sends = step.do === 'key' && step.keys?.length === 1 && /^(return|enter)$/i.test(step.keys[0]) && this.typed; let goes = ''
    const astray = async () => {
      if (!sends) return null; await again(); const t = clip(this.typed, 40).toLowerCase()
      // An app may still be taking in the last letters. Return would cut them off.
      const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), all = flat(this.typed), arrived = () => { const f = [...view()?.items.values() ?? []].filter(e => FIELD.test(e.role) && flat(e.value)), part = f.filter(e => all.startsWith(flat(e.value)) || flat(e.value).endsWith(all.slice(0, Math.max(3, Math.floor(all.length / 2))))); return !part.length || part.some(e => flat(e.value).includes(all)) }
      for (const end = Date.now() + 1200; Date.now() < end && !arrived();) { await wait(60); await again() }
      const at = [...view()?.items.values() ?? []].filter(e => FIELD.test(e.role) && !isSecret(e) && [e.value, e.label].some(s => clip(s, 400).toLowerCase().includes(t))), title = view()?.win.title
      goes = at.length === 1 && !labelOf(at[0]).toLowerCase().includes(t) ? labelOf(at[0]) : ''
      // Elsewhere a field may be called otherwise once there is something in it.
      if (goes && this.into && goes !== this.into && messages(app)) return `Return was not pressed: the text stands in “${goes}”, not in “${this.into}”. If that is the right place, press Return now. If not, clear it there first.`
      return this.where && place(title) !== place(this.where) ? `Return was not pressed: the text was written in the window “${clip(this.where, 60)}”, and now it is “${clip(title, 60)}”. Look where the text stands, and clear it if that is the wrong place.` : null
    }
    const off1 = await astray(); if (off1) return { ok: false, message: off1 }
    // A plain OK is about the pop-up it is in, not about everything else in the window.
    const box = over?.front !== undefined ? v.front[over.front] : step.do === 'key' ? v?.front.find(f => !f.blind) : null, text = box ? box.text || box.press.map(name).join(' ') : [...v?.seen ?? []].join(' ')
    const dialog = !!box || [...v?.items.values() ?? []].some(e => ['sheet', 'dialog', 'systemdialog'].includes(e.role) || /dialog/i.test(e.subrole ?? ''))
    const inner = e => e && !name(e) ? [e.automation_id, e.identifier, e.help, e.description, e.placeholder].filter(Boolean).join(' ') : '', hint = inner(over)
    // A double click on a button presses it too, and so does setting a switch. In a list of files it only opens something.
    const presses = (step.do === 'click_at' && (label || looksLike(hint))) || (['double_click', 'set'].includes(step.do) && PRESS.has(el?.role) && el.role !== 'treeitem')
    // Return and the space bar press the button that has the focus.
    const focus = step.do === 'key' ? [el, ...v?.items.values() ?? []].find((e, i) => e && (!i || e.focused === true) && PRESS.has(e.role)) : null
    // In a pop-up Return presses a button that seldom has the focus, so the names of all of them are looked at.
    const within = e => { for (let q = e, i = 0; q && i < 12; q = byIndex.get(q.parent_index), i++) if (['sheet', 'dialog', 'systemdialog'].includes(q.role) || /dialog/i.test(q.subrole ?? '')) return true; return false }, byIndex = new Map([...v?.items.values() ?? []].map(e => [e.element_index, e]))
    const buttons = step.do === 'key' && dialog ? (box ? box.press : [...byIndex.values()].filter(within)).filter(e => e.role === 'button' && e.enabled !== false).map(name).filter(Boolean) : []
    const asIf = presses ? { ...step, do: 'click' } : drop ? { ...step, dropOn: drop.label } : step
    const question = needsYes(asIf, label.slice(0, 60), app, { text, dialog, buttons, hint, focus: focus ? name(focus) : '' })
    if (question) {
      const a = await this.ask({ kind: 'step', title: `${question}?`, detail: `${sends ? `“${clip(this.typed, 80)}”${goes ? ` in “${clip(goes, 60)}”` : ''}. ` : ''}In ${app.name}${win.title ? `, window “${clip(win.title, 50)}”` : ''}.${step.text ? ` Text: “${clip(step.text, 140)}”` : ''}` })
      if (a !== 'yes') return { ok: false, message: a === 'no' ? 'The user said no to this step. Do not try it another way.' : 'The user said something new or stopped. Read it before going on.' }
    }
    if (!await ctx.ready()) return stopped
    // Seconds have gone by. The yes was for what stood there then, so it is all looked up once more.
    if (question) {
      const off2 = await astray(); if (off2) return { ok: false, message: off2 }
      const x = v, dx = at && win.bounds ? { x: at.x - win.bounds.x, y: at.y - win.bounds.y } : null, same = (was, is) => unchanged(was, is, (Date.now() - (x?.at ?? Date.now())) / 1000), fronts = w => (w?.front ?? []).map(f => f.window.window_id).join()
      await again(); const n = view(); if ((x && !n) || (n && n.window_id !== (x ?? step.win).window_id) || (messages(app) && place(n?.win.title) !== place(win.title))) return { ok: false, message: MOVED }
      // A number stands for the names around a control as well, the title of the window among them. Where a clock runs in one of
      // those, the number is a new one each second. The same control is then the one with the same name and the same words
      // beside it at the same place, or the only one of that name before and after.
      const spots = (list, w) => list.map(e => e.frame ? [e.frame.x - w.bounds.x, e.frame.y - w.bounds.y] : null), close = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) < 4 && Math.abs(a[1] - b[1]) < 4
      const once = () => {
        const e = n.items.get(el.n); if (e) return e.role === el.role && same(name(el), name(e)) ? e : null
        if (!same(calm(win.title), calm(n.win.title))) return null
        const named = w => [...w.items.values()].filter(e => e.role === el.role && e.front === el.front && same(name(el), name(e))), was = named(x), is = named(n); if (was.length !== is.length) return null
        if (was.length === 1) return name(el) || close(...spots([el], win), ...spots(is, n.win)) ? is[0] : null
        const a = spots(was, win), b = spots(is, n.win); if (!el.by || !a.every((p, i) => close(p, b[i]))) return null
        const i = was.findIndex(e => e.n === el.n); return is[i] && same(el.by, is[i].by) ? is[i] : null
      }
      if (el) { const e = once(); if (!e) return { ok: false, message: MOVED }; el = e; over = e; at = middle(e) ?? at }
      else if (dx) { at = { x: n.win.bounds.x + dx.x, y: n.win.bounds.y + dx.y }; over = this.#under(n, at); if (!same(label, name(over))) return { ok: false, message: MOVED } }
      if (drop) { const e = step.to ? target({ name: step.to }, n).el : null, b = e ? middle(e) : { x: drop.b.x + n.win.bounds.x - win.bounds.x, y: drop.b.y + n.win.bounds.y - win.bounds.y }; if (!b || !same(drop.label, name(e ?? this.#under(n, b)))) return { ok: false, message: MOVED }; drop.b = b }
      if (box && over?.front === undefined && step.do !== 'key') return { ok: false, message: MOVED }
      const now = over?.front !== undefined ? n.front[over.front] : step.do === 'key' ? n?.front.find(f => !f.blind) : null
      if ((box && (!now || !unchanged(clip(text, 300), clip(now.text || now.press.map(name).join(' '), 300), 0, true))) || (x && ['key', 'type'].includes(step.do) && fronts(n) !== fronts(x))) return { ok: false, message: MOVED }
      v = n; win = n?.win ?? win
    }
    // The pointer goes there first, so that the press can be seen.
    if (this.shows() && at) { await this.pointer?.go(at.x, at.y, ['type', 'set'].includes(step.do) ? 'type' : step.do); if (!await ctx.ready()) return stopped }

    this.acted = v ? this.#sign(win, [...v.seen]) : null; this.old = true; this.pressed = ['click', 'double_click', 'click_at', 'key', 'menu'].includes(step.do)
    if (['click', 'type', 'set'].includes(step.do) && el && FIELD.test(el.role)) { this.into = label; this.where = v?.win.title ?? '' }
    this.leads = (['click', 'double_click', 'click_at'].includes(step.do) && !(over && FIELD.test(over.role))) || step.do === 'menu' || (step.do === 'key' && (step.keys?.length > 1 || /^(return|enter)$/i.test(step.keys?.[0] ?? '')))
    const to = el ? { element_token: el.element_token } : {}, own = v?.front.find(f => f.host === f.window.window_id && !f.blind && [0, 8].includes(f.window.layer ?? 0)), here = el?.in ?? own?.host ?? win.window_id      // keys go to the question in front
    let r
    if (step.do === 'hover') { if (!el?.frame) return { ok: false, message: 'Say which control.' }; r = await this.driver.call('move_cursor', at) }
    else if (step.do === 'menu') r = await this.driver.call('invoke_menu', { pid: win.pid, window_id: win.window_id, path: step.path })
    else if (['click', 'double_click', 'right_click'].includes(step.do)) { if (!el) return { ok: false, message: 'Say which control.' }; r = await this.#press(app, el, step.do, ctx, again) }
    else if (step.do === 'click_at') r = await this.#poke(app, at, 'click', ctx)
    else if (step.do === 'drag') {
      const w = win, k = this.frames.get(w.window_id) ?? 1 / scale, far = [at, drop.b].map(p => [(p.x - w.bounds.x) * k, (p.y - w.bounds.y) * k])
      r = await this.#send(win.pid, w.window_id, 'drag', { from_x: far[0][0], from_y: far[0][1], to_x: far[1][0], to_y: far[1][1], duration_ms: 450 })
    }
    else if (step.do === 'type') r = await this.#write(app, el, here, 'type_text', step.text ?? '', ctx, again)
    else if (step.do === 'set') r = await this.#write(app, el, here, 'set_value', step.text ?? '', ctx, again)
    else if (step.do === 'key') r = await this.#send(win.pid, here, ...step.keys?.length > 1 ? ['hotkey', { ...to, keys: step.keys }] : ['press_key', { ...to, key: step.keys?.[0] }])
    else if (step.do === 'scroll') r = await this.#send(win.pid, here, 'scroll', { ...to, direction: step.direction ?? 'down', amount: step.amount ?? 5 })
    else return { ok: false, message: `Unknown step: ${step.do}` }
    if (r.ok && ['type', 'set'].includes(step.do)) { this.typed = step.text; if (!this.into || el) this.where = v?.win.title ?? '' }
    else if (r.ok && step.do === 'key' && step.keys?.length === 1 && /^(return|enter)$/i.test(step.keys[0]) && this.typed) { this.gone = this.typed; this.typed = null }
    const what = { click: 'Pressed', double_click: 'Opened', right_click: 'Right-clicked', hover: 'Pointed at', drag: 'Dragged', type: 'Typed in', set: 'Filled in', key: 'Pressed', menu: 'Chose', scroll: 'Scrolled', click_at: 'Clicked' }[step.do]
    const which = step.do === 'key' ? step.keys?.join(' + ') : step.do === 'menu' ? step.path?.join(' › ') : label.slice(0, 40) || app.name
    return r.ok ? { ok: true, message: `${what} ${which}` } : { ok: false, message: clip(r.text, 500) }
  }

  // Waiting. For words: until they are there. For a time: until then, or until the window has changed and stands still.
  async #pause(step, ctx, again, view) {
    const words = String(step.until ?? '').toLowerCase().split('|').map(w => w.trim()).filter(Boolean), t0 = Date.now(), took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`
    let end = t0 + (words.length ? Math.min(step.within ?? (step.ms ? step.ms / 1000 : 30), 120) * 1000 : Math.min(step.ms ?? 1000, 15000)), before = this.acted; let last = null, since = t0
    while (Date.now() < end) {
      const n = await onward(ctx); if (n === null) return { ok: false, message: 'The user stopped this or said something new.' }; end += n
      const r = words.length || before ? await again() : null
      if (r && !r.error) {
        if (words.length) { if (r.shown.some(l => words.some(w => says(l, w))) || words.some(w => says(view().win?.title ?? '', w))) return { ok: true, message: `It came after ${took()}` }
          // The words may be a guess. When the press before this has had its effect and all stands still, waiting on is lost time.
          const now = this.#sign(view().win, r.shown); if (now !== last) { last = now; since = Date.now() }
          if (before && end - t0 <= 5200 && Date.now() - since > (now === before ? 2200 : 900)) return { ok: false, message: `“${clip(step.until, 60)}” did not appear. ${now === before ? 'Nothing changed in the window after the step before this.' : 'The window did change, and stands still now: see what is there.'}` } }
        else { const now = this.#sign(view().win, r.shown); if (now !== last) { last = now; since = Date.now() } else if (now !== before && Date.now() - since > 450) return { ok: true, message: `Waited ${took()}, until it stood still` } }
      }
      await wait(Math.min(110, Math.max(0, end - Date.now())))
    }
    return words.length ? { ok: false, message: `“${clip(step.until, 60)}” did not appear within ${took()}.` } : { ok: true, message: 'Waited' }
  }

  // The control at a point of the screen, in whatever is in front there.
  #under(v, p) {
    const i = v.win.pops?.findIndex(w => inside(p.x, p.y, w.bounds)) ?? -1, mine = [...v.items.values()].filter(e => e.frame && e.role !== 'window' && (i < 0 ? e.front === undefined : e.front === i) && inside(p.x, p.y, e.frame))
    return mine.sort((a, b) => a.frame.w * a.frame.h - b.frame.w * b.frame.h)[0] ?? null
  }

  async #send(pid, window_id, tool, args, delivery_mode = 'background') {
    this.latest = null
    const r = await this.driver.call('run_steps', { pid, window_id, delivery_mode, steps: [{ tool, args }] }); if (r.data.steps?.[0]?.ok === false) r.ok = false
    return r
  }

  // Types in a field. Some apps, such as Slack, refuse the direct way. Then the field is clicked first, as a person would.
  async #write(app, el, here, tool, text, ctx, again) {
    const { pid } = this.views.get(app.bundle_id), to = el ? { element_token: el.element_token } : {}, first = await this.#send(pid, here, tool, { ...to, [tool === 'set_value' ? 'value' : 'text']: text }); if (first.ok || !el || !REFUSED.test(first.text) || !ctx.still()) return first
    await again(); const find = () => { const v = this.views.get(app.bundle_id); return v.items.get(el.n) ?? target({ name: labelOf(el), role: el.role }, v).el }, now = find(); if (!now?.frame || isSecret(now)) return first
    const p = await this.#poke(app, { x: now.frame.x + now.frame.w / 2, y: now.frame.y + Math.min(now.frame.h / 2, 24) }, 'click', ctx); if (!p.ok || !await ctx.ready()) return p.ok ? first : p
    if (tool === 'set_value') { const all = await this.#send(pid, now.in, 'hotkey', { keys: ['cmd', 'a'] }); if (!all.ok) return first }
    const was = String(now.value ?? ''), r = await this.#send(pid, now.in, 'type_text', { text }); if (!r.ok) return r
    // Said to be typed is not always typed: the field itself has to show it.
    const got = s => String(s ?? '').replace(/\s+/g, ' ').includes(String(text).replace(/\s+/g, ' ').trim().slice(0, 40)); for (let i = 0; i < 5; i++) { await again(); const f = find(); if (!f || got(f.value) || got(labelOf(f)) || (f.value === undefined && !was)) return r; await wait(80) }
    return { ok: false, text: `The text did not arrive in “${labelOf(now)}”.` }
  }

  // Presses a control. Where the driver refuses, nothing was pressed yet, and there is another way.
  async #press(app, el, tool, ctx, again) {
    const { pid } = this.views.get(app.bundle_id), send = (e, how) => this.#send(pid, e.in, tool, { element_token: e.element_token }, how), over = r => r.ok || !REFUSED.test(r.text) || !ctx.still()
    const before = this.acted, mid = { x: el.frame?.x + el.frame?.w / 2, y: el.frame?.y + el.frame?.h / 2 }
    // What says itself that it cannot be pressed gets a real click right away.
    if (tool === 'click' && el.actions?.length && !el.actions.some(a => /AX(Press|Pick|Open|Confirm)/.test(a)) && el.frame?.w > 0 && el.front === undefined && !FIELD.test(el.role)) { const p = await this.#poke(app, mid, tool, ctx); if (over(p)) return p }
    const first = await send(el)
    // The driver looks whether the row was chosen after its click. That it cannot be sure does not mean that nothing happened: a second click could undo the first.
    if (!first.ok && /AXSelected transition/.test(first.text)) { if (/\(\w+, true\)/.test(first.text)) return { ...first, ok: true }; first.ok = true }
    // A row or a piece of text takes a press without doing anything in some apps. If nothing at all changed, a real click goes there.
    if (first.ok && tool === 'click' && !PRESS.has(el.role) && !/^(text(field|area)|searchfield)$/.test(el.role) && el.frame && before) {
      for (const end = Date.now() + 550; Date.now() < end;) { await wait(90); await again(); const v = this.views.get(app.bundle_id); if (!ctx.still() || this.#sign(v.win, [...v.seen]) !== before) return first }
      const p = await this.#poke(app, { x: el.frame.x + el.frame.w / 2, y: el.frame.y + el.frame.h / 2 }, tool, ctx); return p.ok ? p : first
    }
    if (over(first) || (/blocks this element/i.test(first.text) && el.front === undefined && this.views.get(app.bundle_id).front.length)) return first
    let r = first; if (/opens its menu|raise/i.test(r.text)) { r = await send(el, 'foreground'); if (over(r)) return r }
    await again(); const v = this.views.get(app.bundle_id), now = v.items.get(el.n) ?? (labelOf(el) ? target({ name: labelOf(el), role: el.role }, v).el : null); if (!now || labelOf(now) !== labelOf(el)) return first
    if (!/AXPress\) returned/.test(first.text)) { r = await send(now); if (over(r)) return r }        // a control that cannot be pressed this way will not learn it
    if (now.frame) { r = await this.#poke(app, { x: now.frame.x + now.frame.w / 2, y: now.frame.y + now.frame.h / 2 }, tool, ctx); if (over(r)) return r }
    r = await send(now, 'foreground'); return r.ok ? r : first
  }

  // Presses a point of the screen, in the window of this app that is in front there.
  async #poke(app, p, tool, ctx) {
    const v = this.views.get(app.bundle_id), { win } = v, pop = v.front.find(f => inside(p.x, p.y, f.window.bounds)), first = pop?.window ?? win
    // What belongs to a bubble goes through the window that the bubble hangs on, as far as that reaches.
    const through = !pop || pop.host === first.window_id ? first : pop.host === win.window_id && inside(p.x, p.y, win.bounds) ? win : null; let r = { ok: false, text: 'outside window' }
    if (through) {
      const go = () => { const k = this.frames.get(through.window_id); return k ? this.#send(win.pid, through.window_id, tool, { x: (p.x - through.bounds.x) * k, y: (p.y - through.bounds.y) * k }) : { ok: false, text: 'no screenshot' } }
      r = await go(); if (!r.ok && /screenshot/i.test(r.text)) { await this.#still(through, 1280); r = await go() }
      if (r.ok || !REFUSED.test(r.text) || !ctx.still()) return r
    }
    const e = this.#under(v, p); if (e && PRESS.has(e.role)) { const s = await this.#send(win.pid, e.in, tool, { element_token: e.element_token }); if (s.ok) return s }
    // The last way: the app comes to the front, and the real pointer presses there.
    if (!await ctx.ready()) return r
    await this.driver.call('bring_to_front', { pid: win.pid, window_id: win.window_id }); const d = await this.driver.call('get_desktop_state', { max_image_dimension: 1280 }), k = d.data.screenshot_width / d.data.screen_width; if (!k) return r
    const last = await this.driver.call(tool, { target: { kind: 'desktop', display_id: 'primary' }, x: p.x * k, y: p.y * k, delivery_mode: 'foreground' }); return last.ok ? last : r
  }

  // Something the person said to press, done at once and without Claude, in the app it worked in last.
  // Null when there is nothing it could mean here.
  async quick(kind, { name = '', still = () => true } = {}) {
    const app = this.last, old = app && this.views.get(app.bundle_id); if (!app || !old || blockedReason(app)) return null
    const win = await this.#window(app, null, old.window_id); if (win.error) return null
    const read = await this.#read(app, win); if (read.error) return null
    const ctx = { still, ready: async () => still() }, view = () => this.views.get(app.bundle_id), step = e => this.perform({ do: 'click', on: e.n, ...(labelOf(e) && { name: labelOf(e) }), app, win }, ctx), free = list => list.filter(e => e.enabled !== false).map(e => Object.assign(e, { label: labelOf(e) }))
    if (kind === 'skip') { const e = best(free([...read.items.values()].filter(e => PRESS.has(e.role))), SKIP_AD); return e && (await step(e)).ok ? { did: 'Skipped it.' } : null }
    if (kind === 'press') { const t = target({ name }, view()); if (!t.el || !PRESS.has(t.el.role)) return null; const r = await step(t.el); return r.ok ? { did: `${r.message}.` } : null }
    if (kind !== 'dismiss' || !read.front.length) return null
    const f = read.front[0], mine = free(f.press.filter(e => PRESS.has(e.role))), id = f.window.window_id, gone = async () => { for (let i = 0; i < 8; i++) { await wait(90); const w = await this.#window(app, null, old.window_id); if (!w.error && !w.pops.some(p => p.window_id === id)) return true } return false }
    const e = closer(mine, f.text) ?? mine.find(e => !e.label && corner(e.frame, f.window.bounds)); if (e && (await step(e)).ok && await gone()) return { did: 'Closed it.' }
    // Escape means no to most questions. What it would do to a window without a pop-up is not known, so it is used only here.
    if (!still() || await gone()) return e ? { did: 'Closed it.' } : null
    await this.perform({ do: 'key', keys: ['escape'], app, win }, ctx); return await gone() ? { did: 'Closed it.' } : null
  }

  // An advert before a video in the person's own browser. They said to skip it, so its Skip button is pressed as soon as
  // YouTube offers it. Nothing else is ever pressed in that browser.
  async skipTheirs({ still = () => true, say = () => {} } = {}) {
    const app = await this.browser(); if (!app) return null
    const got = await this.#admit(app.bundle_id, true); if (got.error) return null
    const find = async () => ((await this.driver.call('list_windows', { app: app.bundle_id })).data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.is_on_screen && w.bounds?.height > 200 && w.pid !== this.avoid() && (!app.pid || w.pid === app.pid) && /YouTube/.test(w.title ?? '')).sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0))[0]
    const w = await find(); if (!w) return null; let done = 0, told = false; const t0 = Date.now()
    for (const end = Date.now() + 60000; still() && Date.now() < end; await wait(150)) {
      const r = await this.driver.call('get_window_state', { pid: w.pid, window_id: w.window_id, tree_format: 'elements', include_screenshot: false, query: 'Skip|Sponsored|YouTube Video Player', timeout_ms: 3000 }); if (!r.ok) return null
      // Only what lies in the player counts: the list beside a video has adverts and buttons of its own.
      const all = [...r.data.elements ?? [], ...r.data.observations ?? []].map(e => ({ ...e, label: labelOf(e) || clip(e.value) })), f = all.find(e => /^YouTube Video Player$/i.test(e.label) && e.frame)?.frame
      if (!f) { if (Date.now() - t0 < 3000) continue; return done ? { did: 'Skipped the advert.' } : null }       // a browser that nobody has read yet needs a moment
      const list = all.filter(e => e.frame && e.frame.x + e.frame.w / 2 > f.x && e.frame.x + e.frame.w / 2 < f.x + f.w && e.frame.y + e.frame.h / 2 > f.y && e.frame.y + e.frame.h / 2 < f.y + f.h), e = best(list.filter(e => e.element_token && PRESS.has(role(e.role)) && e.enabled !== false), SKIP), on = list.some(e => /^sponsored/i.test(e.label))
      if (e) { const k = await this.#send(w.pid, w.window_id, 'click', { element_token: e.element_token }); if (k.ok) { done++; await wait(700); continue } }
      if (!on) return done ? { did: done > 1 ? 'Skipped the adverts.' : 'Skipped the advert.' } : told ? { did: 'The advert is over.' } : null
      if (!told && !done) { told = true; say('Skipping it as soon as the button comes') }
    }
    return done ? { did: 'Skipped the advert.' } : null
  }

  // While a password is typed, macOS hides key presses from other programs. Some programs, macOS's own login window among
  // them, forget to end that. So it counts only when it is this app that hides them, or when nobody can tell.
  async #secret(pid) {
    if (!(await this.driver.permissions()).typingSecret) return false
    const by = await this.driver.secretBy?.(); return !by || by.includes(pid)
  }
}
