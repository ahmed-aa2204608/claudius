// Real screen control, wrapped in Claudius's rules. Same shape as the
// practice desk: tools, call() and perform().
import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { everydayBrowser } from './everyday.mjs'
import { blockedReason, blockedSite, isSecret, looksLike, messages, needsYes, plainKeys, risky, still as unchanged, unseen, unseenPage, watchOnly } from './guard.mjs'
import { Numbers } from './numbers.mjs'
import { CLICKS, pointed, tame } from './gestures.mjs'
import { onward } from './hands.mjs'
import { Places } from './os/places.mjs'
import { helper as windows } from './os/win.mjs'
import { realKeys } from './os/winkeys.mjs'
import { SKIP, SKIP_AD, best, closer } from './overlay.mjs'
import { FIELD, PRESS, aim, check, clip, holder, labelOf, report, role, says, target } from './pick.mjs'
import { onlyColour, png, toPng } from './play.mjs'
import { CLEAR, SAME, age, differ, idle, legs, plainly, stroke, strokes } from './touch.mjs'
import { Viewer, tubeId } from './viewer.mjs'
import { clock, moment, sample, side, spread } from './watch.mjs'
import { plainName } from './words.mjs'

const run = promisify(execFile), CUT = 'The user stopped this or said something new. Read it before going on.'
const wait = ms => new Promise(r => setTimeout(r, ms))
const MOVED = 'The window changed while the question was open, so nothing was done. Look at it again.', UNSURE = 'the page in it could not be checked'
const AIMED = new Set(['click_at', 'double_click', 'right_click', 'hover', 'scroll', 'drag'])
// The middle of what can be seen of something.
const core = (f, b) => { const x0 = Math.max(f.x, b?.x ?? f.x), y0 = Math.max(f.y, b?.y ?? f.y), x1 = Math.min(f.x + f.w, b ? b.x + b.width : Infinity), y1 = Math.min(f.y + f.h, b ? b.y + b.height : Infinity); return x1 > x0 && y1 > y0 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : { x: f.x + f.w / 2, y: f.y + f.h / 2 } }
const PLAIN = new Set(['group', 'window', 'unknown', 'splitgroup', 'scrollarea', 'layoutarea', 'image', 'splitter', 'scrollbar', 'valueindicator', 'toolbar', 'application', 'webarea', 'list', 'outline', 'table', 'column', ''])

const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim()
const inside = (x, y, b) => x >= b.x && y >= b.y && x <= b.x + (b.width ?? b.w) && y <= b.y + (b.height ?? b.h)
// Where the little cross of a bubble usually is.
const corner = (f, b) => !f || f.w > 44 || f.y - b.y > 50 ? '' : f.x + f.w > b.x + b.width - 50 ? ', in the top right corner' : f.x < b.x + 50 ? ', in the top left corner' : ''
// The same window at the same place, whatever the number of unread messages in its title.
const saved = title => String(title ?? '').replace(/\s*[—–-]\s*(edited|modified|unsaved)\s*$/i, '').replace(/\s*[*•●]+(?=\s|$)|(?<=^|\s)[*•●]+\s*/g, '').trim()        // without the mark for changes that are not saved yet
const place = title => saved(title).toLowerCase().replace(/\b(new|unread) (items?|messages?)\b|\d+/g, ' ').replace(/[^\p{L}]+/gu, ' ').trim()
// The same title, apart from what may go on by itself while a question is open: a clock, a percentage, a number of new messages.
const calm = title => saved(title).replace(/^\s*\(\d+\+?\)\s*/, '').replace(/(?<![\p{L}\p{N}])\d+\+?\s*(?=(?:(?:new|unread)\s+)?(?:items?|messages?|notifications?)(?!\p{L})|(?:new|unread)(?!\p{L}))/giu, '').replace(/\d+(?:[.,]\d+)?\s?%/g, '%')
// What can stand at one of two values. A second press would put it back.
// Buttons that stay down, in programs made with a toolkit of their own: there every control can be raised, which the Mac's own controls cannot.
const TOGGLE = e => /^(checkbox|radiobutton)$/.test(e?.role ?? '') && !!e.actions?.includes('AXRaise') && e.frame?.w > 2 && e.frame.h > 2 && e.enabled !== false && e.front === undefined
const SWITCH = /^(checkbox|switch|toggle|disclosuretriangle|menuitemcheckbox|menuitemradio)$/, NAMES = /^(statictext|cell|row|heading|treeitem|image)$/
const BUSY = 'This needs the window in front for a moment, and the user is using the mouse or keyboard right now, so nothing was done. Try it again a little later.'
// The driver sent nothing, because this works only with the window in front.
const MACOS = /system security or consent prompt/i, ASKS_YOU = 'A question from macOS lies over this place, so nothing was pressed. The picture of the window does not show it. Only the user can answer it: tell them. The other places of this window, its menus and keys still work, so go on with those where you can.'
const SHIFTED = 'The window changed its size or place by itself meanwhile, so a part of it may lie beside the right place. Look at the new picture, undo what is wrong and draw it again from there.', alike = (a, b) => ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) < 1.5)
const WANTS_FRONT = /background_unavailable|unavailable for this|cannot hold|require[sd]? delivery_mode|ignores? background|automation|window_never|would_raise|not_key|background/i
const REFUSED = /refused|AXPress\) returned|background_unavailable|blocks this element|not changed|nothing was sent|no screenshot|was read from window|stale|snapshot|outside window|did not take keyboard focus|cannot be proven/i

// Some programs give the driver no handle for a part of their controls, only what it is, its name and its place: LibreOffice's dialogs, much of what
// Qt draws. They get a number like all others and are used by their place. The driver reports controls that are switched off the same way.
const placed = (list, id, k, b) => (list ?? []).flatMap((o, i) => {
  const kind = role(o.role), label = clip(o.label ?? o.title), f = o.frame, field = kind === 'unknown' && !!label && !!clip(o.value) && clip(o.value) !== label
  if (!label || !(f?.w > 3 && f.h > 3) || !(PRESS.has(kind) || FIELD.test(kind) || field) || !inside(f.x + f.w / 2, f.y + f.h / 2, b)) return []
  o.placed = true; return [{ ...o, role: field ? 'textfield' : o.role, loose: true, in: id, element_index: k * 1e5 + 5e4 + i, parent_index: Number.isInteger(o.parent_index) ? o.parent_index + k * 1e5 : undefined }]
})
// A paragraph of a document: a field that has no name but its own words. To the driver it is enough that it has the focus, but the cursor stays where it was.
const passage = e => e?.role === 'textarea' && !!flat(e.value) && flat(e.value) === flat(e.label ?? e.title) && e.frame?.w > 0
// Its end, as far as it is in view.
const tail = (e, b) => ({ x: Math.min(e.frame.x + e.frame.w, b.x + b.width) - 4, y: Math.min(e.frame.y + e.frame.h, b.y + b.height) - Math.min(e.frame.h / 2, 10) })
// The three round buttons that every window has. Few programs drawn by themselves say what they are.
const ROUND = ['close', 'minimise', 'zoom']

const EXPLORER = /^explorer(\.exe)?$/i

export class Screen extends EventEmitter {
  constructor({ driver, ask, shows = () => false, pointer = null, covered = async () => false, ownPort, everyday = everydayBrowser, avoid = () => null, titled = async () => '', idle: quiet = idle, age: since = age, system = process.platform, helper = windows, folder = at => { try { return statSync(at).isDirectory() } catch { return false } } }) {
    super(); Object.assign(this, { system, helper, folder, win: system === 'win32', os: system === 'win32' ? 'Windows' : 'macOS', shows, pointer, covered, ownPort, browser: everyday, avoid, titled, playing: null, fresh: true })
    if (this.win) this.tools = JSON.parse(JSON.stringify(this.tools).replaceAll('[\\"cmd\\",\\"s\\"]', '[\\"ctrl\\",\\"s\\"]').replace('"shift","cmd","alt","ctrl"', '"shift","ctrl","alt"'))
    this.driver = driver
    this.ask = ask                 // shows the user a yes/no question
    this.approved = new Set()
    this.views = new Map()         // app id -> what was last seen in its window
    this.active = null
    this.hosts = new Map()        // window -> the window that its controls are listed under
    this.quiet = quiet; this.since = since; this.ways = new Map(); this.vain = new Map(); this.exact = new Set(); this.seen = new Set()        // app and kind of step -> back or front, whichever was seen to work; and how often neither did
    this.lent = null; this.handled = 0                                     // the window of the person that has to come back to the front, and when the real pointer was last used here
    this.stalled = new Set()       // videos that this player could not go on with: those are watched on their ordinary page
    this.viewer = new Viewer(process.env.CLAUDIUS_PLAYER)     // YouTube videos, in a player that can be paused and silenced at once
  }

  tools = [
    { name: 'apps', description: 'List the apps that are open now.', inputSchema: { type: 'object', properties: {} } },
    { name: 'open_app', description: 'Open an app in the background, or a file in that app.', inputSchema: { type: 'object', required: ['app'], properties: { app: { type: 'string' }, file: { type: 'string', description: 'Full path of a file to open, if the user named one.' } } } },
    { name: 'look', description: 'See one app window as a numbered list of its controls and text. Use find to search a big window. Set picture to true only when the list is not enough.', inputSchema: { type: 'object', required: ['app'], properties: { app: { type: 'string' }, window: { type: 'string', description: 'Part of the window title, if there are several.' }, find: { type: 'string' }, picture: { type: 'boolean' } } } },
    { name: 'act', description: 'Do steps in one app window, in order. Send every step you already know in one call. You get back what changed, so do not look again unless you need more. The result comes when the window has settled, so do not add a wait at the end. If something popped up, popup says what it is and what can be pressed in it: deal with it in your next act. After steps at a point it brings a fresh picture by itself. If the result says new_instruction, read what the user said before acting again.',
      inputSchema: { type: 'object', required: ['app', 'steps'], properties: { app: { type: 'string' }, window: { type: 'string', description: 'Part of a window title. Default: the window you looked at last. Pop-ups in front of it are included, so never name those.' }, picture: { type: 'boolean', description: 'Also get a picture afterwards, for drawings and games.' }, steps: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'object', required: ['do'], properties: {
        do: { type: 'string', enum: ['click', 'click_at', 'double_click', 'right_click', 'hover', 'drag', 'type', 'set', 'key', 'menu', 'scroll', 'wait'], description: 'click_at, double_click, right_click, hover, scroll, drag, type and set also work at x, y. type adds text, set replaces what is in a field. type without a name or point writes where the cursor is.' },
        name: { type: 'string', description: 'The control to use, by its exact name from the list, such as "Equals". Always give it when the control has a name. It may also be one that only appears after an earlier step. If you do not know the exact name, give several with | between them, such as "Not Now|Later|Skip".' }, within: { type: 'number', description: 'Seconds to keep looking for the control, up to 60. It is pressed the moment it is there and can be pressed. Use this for a button that comes later, never a wait. Default 1.' },
        on: { type: 'integer', description: 'Its number from the list. Enough by itself, except for something that sends, pays or deletes: then give the name too.' },
        role: { type: 'string', description: 'With name, such as button, if different kinds share the name.' },
        text: { type: 'string', description: 'For type: text to insert. For set: the whole new value, or the option of a pop-up list.' },
        keys: { type: 'array', items: { type: 'string' }, description: 'For key, such as ["cmd","s"] or ["return"].' }, times: { type: 'integer', description: 'For key and clicks: how often.' },
        with: { type: 'array', items: { type: 'string', enum: ['shift', 'cmd', 'alt', 'ctrl'] }, description: 'Keys held during a click or drag, such as ["shift"] to choose a second thing too.' }, button: { type: 'string', enum: ['left', 'middle', 'right'] },
        path: { type: 'array', description: 'For menu: the names, such as ["File","Save"]. For drag: one line by hand through all these points [[x, y], …]. For a circle give 8 to 12 points around it and the first one again at the end.' }, smooth: { type: 'boolean', description: 'With the path of a drag: a round curve through the points instead of straight lines.' },
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'integer', description: 'For scroll: turns of the wheel. Default 5. It goes to the control or point given, or else to the middle of the window.' },
        x: { type: 'number' }, y: { type: 'number', description: 'A point in the latest picture, instead of a name.' }, to: { description: 'For drag: where to let go, a name or a point [x, y].' }, x2: { type: 'number' }, y2: { type: 'number', description: 'For drag: the same point as two numbers.' }, ms: { type: 'integer', description: 'For wait, only for moving pictures. It ends early when the window has changed and stands still.' }, until: { type: 'string', description: 'For wait: go on as soon as these words appear in the window. Use | between alternatives, and within for how long at most.' },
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
    if (win.error && !args.window) win = await this.#born(found.app, win, () => hands ? hands.ready(epoch) : true)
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
    // ahead: drags that went out together with the one before them. blind: why a picture has to come along. hints: what Claude should know although the step was carried out.
    const list = args.steps.flow ? args.steps.list : args.steps, batch = this.batch = { list, ahead: new Map(), points: false, blind: false, hints: new Set() }; clearTimeout(this.returning)
    try { result = await hands.run(args.steps.map(s => ({ ...s, raw: s, app: found.app, win })), s => check([s], last, here)) } finally { this.active = null; this.emit('using', null); this.giveBack(4000) }
    let did = result.done.length; while (batch.ahead.get(list[did])?.ok) did++
    const short = { status: result.status, note: result.note, stepsDone: did, stepsNotDone: Math.max(0, list.length - did), ...(batch.hints.size && { hint: [...batch.hints].join(' ') }) }
    if (result.status === 'stopped') return short
    const now = await this.#settled(found.app, args.window, win, result.status === 'new_instruction' ? 0 : 1200, this.pressed ? this.acted : null)
    const seen = await this.#look(found.app, now, { picture: args.picture || batch.points || batch.blind, nameless: /There is no control called/.test(result.note ?? '') }, true), sent = result.status === 'done' && this.gone ? await this.#sent(found.app, now, this.gone) : null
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

  close() { clearTimeout(this.returning); this.waker?.close(); this.viewer.end(); this.driver.close?.() }

  // fresh: on Windows the list is kept, because it takes seconds there. When something is not in it, it is made anew.
  async #apps(fresh = false) { const { ok, text, data } = await this.driver.call('list_apps', ...(fresh ? [{ fresh }] : [])); if (ok === false && !data.apps) throw new Error(clip(text, 400)); return data.apps ?? [] }        // no answer is not the same as no apps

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
    let all = await this.#apps(); const named = a => String(a.name ?? '').toLowerCase(), pick = () => all.find(a => a.bundle_id?.toLowerCase() === q) ?? all.find(a => named(a) === q) ?? all.find(a => named(a).startsWith(q))
    let app = pick(); if (!app && this.win) { all = await this.#apps(true); app = pick() }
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
    if (file && !(this.win ? /^[a-z]:[\\/]/i : /^[~/]/).test(file)) return { error: 'Only files on this computer can be opened, by full path.' }
    const odd = file && this.win && Places.prototype.odd(file); if (odd) return { error: `This file is not opened: ${odd}.` }
    // Given a file, the Explorer starts it: a program as well, and anything else in an app that nobody was asked about.
    if (file && this.win && EXPLORER.test(app.bundle_id) && !this.folder(file)) return { error: 'The Explorer only opens folders here. To open a file, name the app for it.' }
    if (!await hands.ready(epoch)) return { error: 'The user stopped this or said something new.' }
    // Already there to be seen: opening it once more would only take time.
    if (!file && app.pid) { const w = await this.#window(app); if (!w.error && w.there) return this.#look(app, w, {}) }
    const r = await this.driver.call('launch_app', { bundle_id: app.bundle_id, ...(file && { urls: [file] }) })
    if (!r.ok) return { error: clip(r.text, 300) }
    for (let i = 0; i < 20; i++) { const w = await this.#window({ ...app, pid: undefined }); if (!w.error) return this.#look(app, await this.#settled(app, undefined, w, 900), {}); await wait(150) }
    const now = (await this.#apps()).find(a => a.bundle_id === app.bundle_id && a.running) ?? app, w = await this.#born(now, { error: 'No window yet.' }, () => hands.ready(epoch)); if (!w.error) return this.#look(app, w, {})
    return { opened: app.name, note: w.error }
  }
  // No window. A program that was started just now may only need a little longer.
  async #born(app, none, ready) {
    if (!app.pid || await this.since(app.pid) > 90000) return none
    for (const end = Date.now() + 10000; Date.now() < end;) { if (!await ready()) return none; await wait(400); const w = await this.#window(app); if (!w.error) return w }
    return { error: `${app.name} is still starting and has no window yet. Look at it again in some seconds.` }
  }

  // The window to work in, and everything of the same app that lies in front of it: bubbles, panels, menus, questions.
  // The driver tells about those only when it is asked by process number.
  async #window(app, title, keep) {
    const area = w => (w.bounds?.width ?? 0) * (w.bounds?.height ?? 0), high = w => w.z_index ?? -1, on = w => w.is_on_screen !== false
    let all = app.pid ? (await this.driver.call('list_windows', { pid: app.pid })).data.windows ?? [] : [], named = all
    if (!all.length) { const l = await this.driver.call('list_windows', { app: app.bundle_id }); if (l.ok === false && !l.data.windows) return { error: clip(l.text, 400) }; named = l.data.windows ?? [] }
    const real = named.filter(w => [0, 8].includes(w.layer ?? 0) && area(w) > 2500 && !w.kind).sort((a, b) => on(b) - on(a) || high(b) - high(a)), shown = real.filter(on), pool = shown.length ? shown : real
    const base = title ? [...real, ...named.filter(w => on(w) && !real.includes(w))].find(w => String(w.title ?? '').toLowerCase().includes(title.toLowerCase()))
      : shown.find(w => w.window_id === keep) ?? pool.find(w => w.title && w.layer !== 8) ?? [...pool].sort((a, b) => area(b) - area(a))[0]
    if (!base) return { error: title ? `${app.name} has no window called ${title}.` : `${app.name} has no open window.` }
    // On Windows the Control Panel, the place for passwords and the box that starts programs are windows of the Explorer.
    const off = this.win && EXPLORER.test(app.bundle_id) && blockedReason({ name: String(base.title ?? '').replace(/\s[-–—]\s(?:\S+[ -])?(?:explorer|explorateur.*|explorador.*)$/i, '') }, this.system); if (off) return { off, error: `The window “${clip(base.title, 60)}” is off limits because ${off}. Tell the user.` }
    if (!app.pid) { const more = (await this.driver.call('list_windows', { pid: base.pid })).data.windows; if (more?.length) all = more }
    const loose = w => { const l = w.layer ?? 0; return (l === 0 && !w.title) || l === 3 || l === 8 || l === 101 || (l > 19 && l < 27 && w.bounds?.height > 60) }
    const pops = all.filter(w => w.window_id !== base.window_id && on(w) && !w.kind && high(w) > high(base) && w.bounds?.width >= 40 && w.bounds?.height >= 24 && loose(w)).sort((a, b) => high(b) - high(a)).slice(0, 4)
    return { there: base.is_on_screen === true && !!base.title, pid: base.pid, window_id: base.window_id, title: base.title, bounds: base.bounds, pops, ids: new Set([...named, ...all].map(w => w.window_id)), z: high(base), others: real.filter(w => w !== base && w.title && !pops.some(p => p.window_id === w.window_id)).map(w => w.title + (on(w) && high(w) > high(base) ? ' (in front)' : '')) }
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

  // Only the picture. The controls are not read again for it, so what was read of them before still counts.
  #still(win, size) { return this.driver.call('get_window_state', { pid: win.pid, window_id: win.window_id, include_accessibility_tree: false, include_screenshot: true, max_image_dimension: size, screenshot_format: 'jpeg', screenshot_quality: 60 }) }

  // Is this picture all one colour? A picture with something in it needs more room, so only a very small one is looked at closely,
  // point by point in a small copy without loss.
  async #flat(win, image, w, h) {
    if (!image?.data || !w || !h || image.data.length * .75 > w * h * .03 + 2000) return null
    const r = await this.driver.call('get_window_state', { pid: win.pid, window_id: win.window_id, include_accessibility_tree: false, include_screenshot: true, screenshot_format: 'png', max_image_dimension: 320 }); try { return onlyColour(png(Buffer.from(r.image.data, 'base64'))) } catch { return null }
  }
  // Is one of macOS's own questions in view? Only that there is one is looked up, never what it says.
  async #macAsks() { return ((await this.driver.call('list_windows', { on_screen_only: true })).data.windows ?? []).some(w => w.is_on_screen !== false && /^(UserNotificationCenter|SecurityAgent|CoreServicesUIAgent|universalAccessAuthWarn|tccd|consent|CredentialUIBroker)$/i.test(w.app_name ?? '') && (w.bounds?.height ?? 0) > 60) }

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
      const kind = await this.#jpeg(file, small, 60, r.data.screenshot_width) ? 'jpeg' : 'png'
      this.views.set('the whole screen', { shot: { scale: r.data.screen_width / r.data.screenshot_width } })
      return { data: readFileSync(kind === 'jpeg' ? small : file).toString('base64'), mimeType: `image/${kind}`, w: r.data.screenshot_width, h: r.data.screenshot_height }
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
  // A smaller copy of a picture. False when Windows did not make one: then the picture goes as it is.
  async #jpeg(from, to, quality, width) {
    if (this.win) return !!(await this.helper.ask('shrink', { from, to, width, kind: 'jpeg', quality })).ok
    await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), from, '--out', to]); return true
  }
  // A picture of ours, made small enough to send quickly.
  async #small(w, h, rgb) {
    const file = path.join(this.driver.dir ?? os.tmpdir(), `part-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`), small = file.replace('.png', '.jpg')
    try { writeFileSync(file, toPng(w, h, rgb)); if (!await this.#jpeg(file, small, 75, w)) throw new Error('no small copy'); return { data: readFileSync(small).toString('base64'), mimeType: 'image/jpeg' } }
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
    const usable = (list, id, k) => (list ?? []).filter(e => Number.isInteger(e.element_index)).map(e => ({ ...e, in: id, ...(k && { element_index: e.element_index + k * 1e5, parent_index: Number.isInteger(e.parent_index) ? e.parent_index + k * 1e5 : `pop-up` }) }))
    let all = [...usable(r.data.elements, win.window_id), ...(win.bounds ? placed(r.data.observations, win.window_id, 0, win.bounds) : [])]; const seenIn = b => o => !o.frame || (o.frame.x > b.x - 4 && o.frame.y > b.y - 4 && o.frame.x + o.frame.w < b.x + b.width + 4 && o.frame.y + o.frame.h < b.y + b.height + 4), key = e => `${role(e.role)}|${labelOf(e)}|${Object.values(e.frame ?? {}).join()}`, front = []
    for (const [i, p] of pops.entries()) {
      let host = this.hosts.get(p.window_id), own = [], said = []
      if (host !== win.window_id) {
        const s = await get(p.window_id, { max_elements: 400 })
        if (s.ok) {
          own = [...usable(s.data.elements, p.window_id, i + 1), ...placed(s.data.observations, p.window_id, i + 1, p.bounds)]; said = s.data.observations ?? []
          const base = new Set(all.map(key)); host = s.data.ax_host_window_id ?? p.window_id; if (own.length && own.filter(e => base.has(key(e))).length * 2 >= own.length) host = win.window_id        // a question attached to the window is listed there as well
          // The controls of a bubble are listed under the window it belongs to. That can be another one than the one in use.
          if (host !== p.window_id && host !== win.window_id) { const h = await get(host); own = h.ok ? [...usable(h.data.elements, host, i + 1), ...placed(h.data.observations, host, i + 1, p.bounds)].filter(e => e.frame && seenIn(p.bounds)(e)) : []; said = [] }
          if (this.hosts.size > 400) this.hosts.clear(); this.hosts.set(p.window_id, host)
        }
      }
      if (host === win.window_id) for (const e of all) { if (e.front === undefined && e.frame && role(e.role) !== 'window' && seenIn(p.bounds)(e)) e.front = i }
      else all = all.concat(own.map(e => ({ ...e, front: i })))
      front.push({ window: p, host: host ?? p.window_id, said })
    }
    const old = this.views.get(app.bundle_id), before = old?.window_id === win.window_id && old.pid === win.pid ? old : null
    const numbers = before?.numbers ?? new Numbers(), items = new Map(), shown = [], first = [], byIndex = new Map(all.map(e => [e.element_index, e])); let last = null
    if (win.bounds) { const own = all.filter(e => role(e.role) === 'button' && !labelOf(e) && e.frame?.w > 0 && e.frame.w < 26 && e.frame.x - win.bounds.x < 90 && e.frame.y - win.bounds.y < 34); if (own.length === 3) own.sort((a, b) => a.frame.x - b.frame.x).forEach((e, i) => { e.label = `window ${ROUND[i]}`; e.round = true }) }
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
      if (e.round) continue
      last = { kind, label, value }; const full = label.endsWith('…') && value.startsWith(label.slice(0, -1));        // a long text that is its own name: once is enough
      (e.front === undefined ? shown : first).push(`${n} ${kind}${label ? ` "${full ? value : label}"` : ''}${beside(items.get(n))}${value && value !== label && !full ? ` = ${JSON.stringify(value)}` : ''}${e.enabled === false ? ' (disabled)' : e.loose && PRESS.has(kind) ? ' (perhaps disabled)' : ''}${e.selected ? ' (selected)' : ''}`)
    }
    const words = list => (list ?? []).filter(o => !o.placed).map(o => clip(o.value ?? o.label, 160)).filter(Boolean)
    for (const t of words(r.data.observations)) shown.push(`· text ${JSON.stringify(t)}`)
    // What each pop-up says, and what can be pressed in it.
    front.forEach((f, i) => {
      const mine = [...items.values()].filter(e => e.front === i), text = mine.filter(e => ['statictext', 'heading'].includes(e.role)).map(e => clip(e.label ?? e.title ?? e.value, 160))
      f.text = clip([...new Set([clip(f.window.title), ...text, ...words(f.host === win.window_id ? (r.data.observations ?? []).filter(o => o.frame && seenIn(f.window.bounds)(o)) : f.said)].filter(Boolean))].join(' '), 260)
      f.press = mine.filter(e => PRESS.has(e.role) || /text(field|area)|slider|searchfield/.test(e.role)); f.blind = !mine.some(e => labelOf(e) && e.role !== 'window')
    })
    shown.unshift(...first)
    // "told" is what Claude was last shown, so a quiet re-read does not hide changes from it.
    const view = { at: Date.now(), pid: win.pid, window_id: win.window_id, numbers, items, texts: [...r.data.observations ?? [], ...front.flatMap(f => f.said)].filter(o => !o.placed && o.frame?.w > 0 && clip(o.label ?? o.value)), seen: new Set(shown), told: before?.told, choices: before?.choices, pending: !!r.data.web_content_pending && shown.length < 40, win, front, said: before?.said, shot: before?.shot, ox: before?.ox, oy: before?.oy, size: before?.size }
    this.views.set(app.bundle_id, view)
    let image = r.image, blank = null
    // A window that has just opened is often not painted yet. So it gets a moment, and what stays empty is no picture at all.
    if (picture && !many) for (let i = 0; (blank = await this.#flat(win, image, r.data.screenshot_width, r.data.screenshot_height)) && i < 2; i++) { await wait(400); image = (await get(win.window_id, { include_accessibility_tree: false, include_screenshot: true, max_image_dimension: 1280, screenshot_format: 'jpeg', screenshot_quality: 75 })).image ?? image }
    if (blank) { image = null; blank = `There is no picture: what came was only ${blank}, three times within a second. ${await this.#macAsks() ? `A question from ${this.os} is on the screen, maybe about seeing the screen. Only the user can answer it: tell them.` : `The window may not have drawn itself yet, or ${this.os} does not give its picture.`} It says nothing about what is in the window. Look once more in a moment, or read the file or the list instead.` }
    if (picture && r.data.screenshot_width) Object.assign(view, { shot: r.data.window_bounds.width / r.data.screenshot_width, ox: 0, oy: 0, size: win.bounds })     // screen points per picture point
    if (many) { const p = await this.#together(win, pops); image = p.image; if (p.image) Object.assign(view, { shot: p.shot, ox: p.ox, oy: p.oy, size: win.bounds }) }
    const out = { ms: Date.now() - t0, shown, items, before, front, image, blank, bare, truncated: r.data.truncated }
    this.latest = { app: app.bundle_id, id: win.window_id, at: Date.now(), r: out }; return out
  }

  // One picture of a window with everything in front of it, each at its place, also where it sticks out.
  async #together(win, pops) {
    const all = [win, ...[...pops].reverse()], x0 = Math.min(...all.map(w => w.bounds.x)), y0 = Math.min(...all.map(w => w.bounds.y)), wide = Math.max(...all.map(w => w.bounds.x + w.bounds.width)) - x0, high = Math.max(...all.map(w => w.bounds.y + w.bounds.height)) - y0
    const k = Math.min(2, 1280 / Math.max(wide, high)), W = Math.round(wide * k), H = Math.round(high * k), out = Buffer.alloc(W * H * 3, 60)
    for (const w of all) {
      const r = await this.driver.call('get_window_state', { pid: win.pid, window_id: w.window_id, include_accessibility_tree: false, include_screenshot: true, screenshot_format: 'png', max_image_dimension: Math.max(64, Math.round(Math.max(w.bounds.width, w.bounds.height) * k)) }); if (!r.image) continue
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
    // A window that draws its own buttons and names almost none of them: the list alone would only lead to guessing.
    const stuck = r.truncated && r.ms > 2500 && ![...r.items.values()].some(e => !/^(window|application|group)$/.test(e.role)), bare = !mute && !stuck && this.#bare(win, r.items); if (bare && !picture) { const told = r.before?.told, p = await this.#read(app, win, { find, picture: true }); if (!p.error) { r = { ...p, before: { ...p.before, told } }; picture = true } }
    const { shown, items } = r, told = r.before?.told
    Object.assign(this.views.get(app.bundle_id), { told: new Set(shown), said: new Map([...items].map(([n, e]) => [n, labelOf(e)])) })
    const base = { window: win.title || app.name, ...(win.others?.length && { otherWindows: win.others }) }
    if (r.front.length) base.popup = r.front.map(f => f.blind ? `${f.text ? `“${f.text}” is` : 'Something is'} in front, and its buttons cannot be read. Find them in the picture and use click_at.` : `${(f.window.layer ?? 0) === 101 ? 'A menu is open' : f.text ? `“${f.text}” is in front` : 'A pop-up is in front'}. In it: ${f.press.slice(0, 16).map(e => `${e.n} ${labelOf(e) ? `“${labelOf(e)}”` : `(${e.role} without a name${corner(e.frame, f.window.bounds)})`}${e.enabled === false ? ' (disabled)' : ''}`).join(', ') || 'nothing to press'}.`).join(' ')
    // “Click this”: the smallest control under the spot that the user pointed at.
    const m = this.mouse, under = !onlyChanges && m?.window_id === win.window_id && Date.now() - m.at < 120000 && [...items.values()].filter(e => e.frame?.w > 0 && e.role !== 'window' && (labelOf(e) || PRESS.has(e.role)) && inside(m.x, m.y, e.frame)).sort((a, b) => a.frame.w * a.frame.h - b.frame.w * b.frame.h)[0]
    if (under) base.underMouse = `${under.n} ${under.role}${labelOf(under) ? ` “${clip(labelOf(under), 120)}”` : ''}`
    if (r.bare && picture && !mute) base.nameless = 'Some buttons here have no name. The list says where each is in the picture: press the one you want with click and on.'
    if (bare && picture && !onlyChanges) base.drawn = 'This window draws its own controls and names only a few of them. Go by the picture, with steps at x, y, keys and menus. Do not search for names.'
    if (mute) base.unread = 'This app does not say what is in its window. Go by the picture, and use click_at.'
    // An app that is stuck, often because macOS is asking the person something about it, gives nothing at all for many seconds.
    if (stuck) { this.latest = null; base.partial = `${app.name} does not answer now, so nothing in its window could be read. ${await this.#macAsks() ? `A question from ${this.os} is on the screen, and the app may be waiting for it. Only the user can answer that: tell them.` : `It may be busy, or waiting for a question from ${this.os} that only the user can answer.`} Look once more in a moment. If it still does not answer, tell the user, and do not press anything there.` }
    else if (r.ms > 4000 && items.size < 6) base.slow = `${app.name} did not answer for ${Math.round(r.ms / 1000)} seconds. It may be busy, or waiting for a question from ${this.os} that only the user may answer. If it stays like this, tell them to look for one.`
    else if (r.truncated) base.partial = 'This window has more than was read. Use find to search it.'
    if (picture && r.blank) { base.noPicture = r.blank; for (const k of ['nameless', 'drawn', 'unread']) delete base[k] }
    report(base, { shown, items, told, find, onlyChanges })
    return picture && r.image ? { ...base, image: r.image } : base
  }

  // Does this window say next to nothing about itself? A large field for writing, a page or a table may well be all there is to say.
  #bare(win, items) {
    const all = [...items.values()], b = win.bounds, size = (b?.width ?? 0) * (b?.height ?? 0); if (size < 90000) return false
    return all.filter(e => !/^menu/.test(e.role) && (PRESS.has(e.role) || FIELD.test(e.role) || NAMES.test(e.role)) && labelOf(e)).length < 6 && !all.some(e => (FIELD.test(e.role) || /^(webarea|table|outline|list|browser)$/.test(e.role)) && e.frame && e.frame.w * e.frame.h > size * 0.2)
  }

  // The same press several times. Each one is looked up and checked anew, because after the third “Next” the button may say “Send”.
  // Pressing the same spot again often looks the same, so only the first may be tried once more in front: one press too many would be worse.
  async #repeat({ times, ...step }, ctx) {
    const n = Math.min(Math.round(times), 50); let first
    for (let i = 0; i < n; i++) {
      const r = await this.#step({ ...step, more: i > 0 }, ctx, first); if (!r.ok) return i ? { ok: false, message: `After ${i} of ${n} times: ${r.message}` } : r
      first ??= this.hit; if (i === n - 1) return { ok: true, message: `${r.message}, ${n} times` }
    }
  }

  // One step. Called by the hands, which already handled pause, steer and stop.
  async perform(step, ctx) {
    const early = step.raw && this.batch?.ahead.get(step.raw); if (early) return early        // a drag that already went out together with the one before it
    const t = tame(step); if (t.wrong) return { ok: false, message: t.wrong }; step = t.step
    // On Windows a shortcut becomes the one that is really pressed before it is judged, and an unknown name never gets to the driver.
    if (this.win && step.do === 'key') { const k = realKeys(plainKeys(step.keys)); if (k.wrong) return { ok: false, message: k.wrong }; step = { ...step, keys: k.keys } }
    if (!(step.times > 1)) return this.#step(step, ctx)
    if (CLICKS.has(step.do) || (step.do === 'key' && step.keys?.length === 1 && /^(return|enter|space| )$/i.test(step.keys[0]))) return this.#repeat(step, ctx)
    return step.do === 'key' ? this.#step({ ...step, times: Math.min(Math.round(step.times), 60) }, ctx) : { ok: false, message: 'times works for keys and clicks.' }
  }
  // expect: the name that has to be there still, when the same point is pressed again.
  async #step(step, ctx, expect) {
    const { app } = step, view = () => this.views.get(app.bundle_id), stopped = { ok: false, message: 'The user stopped this or said something new.' }
    const again = async () => { const w = await this.#settled(app, null, step.win, 0); return w.error ? w : this.#read(app, w) }
    // The window of the Explorer can become the Control Panel between two steps.
    if (this.win && EXPLORER.test(app.bundle_id)) { const w = await this.#window(app, null, step.win.window_id); if (w.off) return { ok: false, message: w.error } }
    if (step.do === 'wait') return this.#pause(step, ctx, again, view)
    // The field before has gone where its text says already, such as a sheet to a cell. A Return meant for that field would now act there and go one further.
    const taken = this.taken; this.taken = null; if (taken && taken === this.batch && step.do === 'key' && step.keys?.length === 1 && /^(return|enter)$/i.test(step.keys[0]) && !(step.times > 1)) return { ok: true, message: 'Left out Return: the field had taken its text already' }
    // What a step means is looked up in the window as it is now, not as it was before the last press or while Claude was thinking.
    // A window that was never looked at is read first in any case: the question has to know what is in it.
    if (view()?.window_id !== step.win.window_id || (this.old && (step.name || step.on !== undefined))) { await again(); this.old = false }
    // The control may only just be appearing, or be off for a moment. With within it is waited for.
    const using = ['click', 'double_click', 'type', 'set'].includes(step.do), off = f => using && f.el?.enabled === false, limit = Math.min(Math.max(step.within ?? 1.2, 0), 60) * 1000; let t0 = Date.now()
    // Words in the window that are no control by themselves can still be pressed, where they stand: rows of a list, tabs, tiles.
    const seek = () => { const v = view(), f = aim(step, v); if (!f.missing || !(CLICKS.has(step.do) || step.do === 'hover')) return f; const l = (v?.texts ?? []).filter(o => String(step.name).split('|').some(n => flat(n) && flat(n).toLowerCase() === flat(o.label ?? o.value).toLowerCase()) && inside(o.frame.x + o.frame.w / 2, o.frame.y + o.frame.h / 2, v.win.bounds)); return l.length === 1 ? { el: { ...l[0], label: clip(l[0].label ?? l[0].value), role: 'statictext', loose: true, in: v.window_id } } : f }
    let found = seek()
    const known = new Set((view()?.front ?? []).map(f => f.window.window_id)); let came = null, still = null
    while ((found.missing && Date.now() - t0 < limit) || (off(found) && Date.now() - t0 < Math.max(limit, 2500))) {
      const n = await onward(ctx); if (n === null) return stopped; t0 += n
      await again(); found = seek()
      // During a long wait something else may come up in front. Claude hears of it at once, not when the wait is over.
      if (found.missing && step.within > 2) { const f = (view()?.front ?? []).find(f => !known.has(f.window.window_id)); if (!f) came = null; else if (came?.id !== f.window.window_id) came = { id: f.window.window_id, at: Date.now() }; else if (Date.now() - came.at > 400) return { ok: false, message: `${f.text ? `“${clip(f.text, 120)}”` : 'A pop-up'} came up in front meanwhile. If it is in the way, deal with it first, then repeat this step.` } }
      // A short wait is for a window that is on its way. In one that stands perfectly still, a guessed name does not come any more.
      if (found.missing && limit <= 6000 && limit > 1600) { const now = this.#sign(view().win, [...view().seen]); if (now !== still?.now) still = { now, at: Date.now() }; else if (Date.now() - still.at > 1500) break }
      if (found.missing || off(found)) await wait(90)
    }
    if (found.wrong || found.missing) return { ok: false, message: (found.wrong ?? found.missing) + (step.within > 1 && found.missing ? ` It did not come within ${Math.min(step.within, Math.round((Date.now() - t0) / 100) / 10)} s.` : '') }
    // A name that nothing here has, with a point beside it: the point counts, with every check that a press at a point has.
    if (step.do === 'click' && !found.el && pointed(step)) return this.#step({ ...step, do: 'click_at' }, ctx)
    // Words and Return go to whatever has the focus. After a press that leads somewhere, that is only right once the window has followed.
    const blindly = !found.el && (step.do === 'type' || (step.do === 'key' && /^(return|enter)$/i.test(step.keys?.at(-1) ?? '')))
    // Writing at a point: a press there first, with every check that a press has, and then the words go to what has the focus.
    // To replace what stands there, three presses choose it, after one that opens the field. ⌘A would not do: sent to a window in the background it is the menu's “Select All”, which can mean the whole drawing.
    if (['type', 'set'].includes(step.do) && !found.el && pointed(step)) {
      const { x, y, text = '', name, role: kind, ...rest } = step, press = whole => this.#step({ ...rest, do: 'click_at', x, y, whole }, ctx); let r = await press(false); if (!r.ok) return r
      // The first press opens the field, and three more choose what is in it. Some fields only open: three at once would open and close them again.
      if (step.do === 'set') { this.leads = false; await again(); r = await press(true); if (!r.ok) return r }
      this.leads = false; await again(); if (step.do === 'set' && !text) return this.#step({ ...rest, do: 'key', keys: ['delete'] }, ctx); return this.#step({ ...rest, do: 'type', text }, ctx)
    }
    if (blindly && this.leads && this.acted) for (let end = Date.now() + 900, last = null; Date.now() < end;) {
      const n = await onward(ctx); if (n === null) return stopped; end += n
      await again(); const now = this.#sign(view().win, [...view().seen]); if (now === last && now !== this.acted) break; last = now; await wait(90)
    }
    let v = view(), win = v?.win ?? step.win, el = /click$/.test(step.do) ? holder(v, found.el) : found.el ?? null; const name = e => clip(e?.label ?? e?.title), scale = v?.shot
    const spot = (x, y) => ({ x: win.bounds.x + (v.ox ?? 0) + x * scale, y: win.bounds.y + (v.oy ?? 0) + y * scale }), middle = e => e?.frame ? { x: e.frame.x + e.frame.w / 2, y: e.frame.y + e.frame.h / 2 } : null
    let label = name(el), at = CLICKS.has(step.do) && passage(el) ? tail(el, win.bounds) : middle(el), drop = null, over = el, lines = null; const loose = AIMED.has(step.do) && !el, batch = this.batch ?? { list: [], ahead: new Map(), hints: new Set() }
    // A point counts in the picture that Claude saw. Without one, or when the window has another size now, it gets one instead of a press.
    const unsure = () => !win.bounds || !scale || (v.size && (Math.abs(v.size.width - win.bounds.width) > 2 || Math.abs(v.size.height - win.bounds.height) > 2)), show = message => { batch.blind = true; return { ok: false, message } }
    const NO_PICTURE = () => show(scale ? 'The window has another size than in the last picture, so nothing was done. A fresh picture comes with this: give x and y from it.' : 'There was no picture of this window yet, so nothing was done. One comes with this: give x and y from it.')
    if (loose && pointed(step)) {
      // No picture of this window yet, but one of the whole screen: then the point is in that one.
      const whole = !scale && this.views.get('the whole screen')?.shot.scale, p = whole && win.bounds ? { x: step.x * whole, y: step.y * whole } : null
      if (p && step.do !== 'drag' && inside(p.x, p.y, win.bounds)) at = p; else { if (unsure()) return NO_PICTURE(); at = spot(step.x, step.y) }
      over = this.#under(v, at); label = name(over); batch.points = true
      const w = win.pops?.find(w => inside(at.x, at.y, w.bounds))?.bounds ?? win.bounds; if (!inside(at.x, at.y, w)) return show('That point lies outside the window. A fresh picture comes with this: give x and y from it.')
    }
    // The wheel turns over something: the control named, or else the middle of what is in front. Never the arrow keys, which would change what is chosen.
    if (step.do === 'scroll') { const b = win.pops?.[0]?.bounds ?? win.bounds; if (!b) return { ok: false, message: 'That window is not on the screen.' }; at = el?.frame ? core(el.frame, win.bounds) : at ?? { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
    else if (loose && !at) return { ok: false, message: 'Say which control, or give x and y from the latest picture.' }
    if (expect !== undefined && label !== expect) return { ok: false, message: `“${clip(expect, 60)}” is “${clip(label, 60)}” now. Look before going on.` }
    this.hit = label
    if (step.do === 'drag') {
      const goal = step.to ? target({ name: step.to }, v) : null; if (goal && !goal.el && !(typeof step.x2 === 'number' && typeof step.y2 === 'number')) return { ok: false, message: goal.wrong ?? goal.missing }
      if (!goal?.el && (typeof step.x2 !== 'number' || typeof step.y2 !== 'number')) return { ok: false, message: 'Say where to drop it: a name or a point [x, y] in to, or a path.' }
      if (!goal?.el && unsure()) return NO_PICTURE(); batch.points = true
      // Every piece of a line begins with a press and ends with letting go, so all of these places are looked at.
      const b = goal?.el ? middle(goal.el) : spot(step.x2, step.y2); if (!b) return { ok: false, message: `“${step.to}” is not on the screen.` }
      lines = step.path ? legs(step.path.map(p => { const q = spot(...p); return [q.x, q.y] }), { smooth: step.smooth }).map(l => l.map(([x, y]) => ({ x, y }))) : [[at, b]]
      const out = lines.flat().find(p => !inside(p.x, p.y, win.bounds) && !win.pops?.some(w => inside(p.x, p.y, w.bounds))); if (out && step.path) return { ok: false, message: 'A point of the path lies outside the window.' }
      drop = { b, label: name(goal?.el ?? this.#under(v, b)), ends: lines.map(l => this.#ends(v, l)) }
    }
    if (off(found)) return { ok: false, message: `“${label || step.on}” is disabled.` }
    if (['type', 'set', 'key'].includes(step.do)) {
      const typing = step.do !== 'key' || (String(step.keys?.at(-1) ?? '').length === 1 && !step.keys.some(k => /^(cmd|command|ctrl|control)$/i.test(k)))
      if (isSecret(el) || (!el && typing && ([...v?.items.values() ?? []].some(e => (e.focused === true || this.win) && isSecret(e)) || await this.#secret(win.pid)))) return { ok: false, message: this.win && !isSecret(el) ? 'There is a password field here, or it cannot be told, so nothing is typed where the cursor is. Give the field itself by its name or number. A password only the user fills in.' : 'That is a password field. Ask the user to fill it in.' }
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
    const dialog = !!box || [...v?.items.values() ?? []].some(e => ['sheet', 'dialog', 'systemdialog'].includes(e.role) || /dialog/i.test(e.subrole ?? '')) || (this.win && !!this.tabbed && step.do === 'key')        // nobody says there which button has the focus, so after Tab it may be any of them
    const inner = e => e && !name(e) ? [e.automation_id, e.identifier, e.help, e.description, e.placeholder].filter(Boolean).join(' ') : '', hint = inner(over)
    // A double click on a button presses it too, and so does setting a switch. In a list of files it only opens something.
    const presses = (loose && ['click_at', 'double_click'].includes(step.do) && (label || looksLike(hint))) || (['double_click', 'set'].includes(step.do) && PRESS.has(el?.role) && el.role !== 'treeitem')
    // Return and the space bar press the button that has the focus.
    const focus = step.do === 'key' ? [el, ...v?.items.values() ?? []].find((e, i) => e && (!i || e.focused === true) && PRESS.has(e.role)) ?? this.#onto(v, box) : null
    // In a pop-up Return presses a button that seldom has the focus, so the names of all of them are looked at.
    const within = e => { for (let q = e, i = 0; q && i < 12; q = byIndex.get(q.parent_index), i++) if (['sheet', 'dialog', 'systemdialog'].includes(q.role) || /dialog/i.test(q.subrole ?? '')) return true; return false }, byIndex = new Map([...v?.items.values() ?? []].map(e => [e.element_index, e]))
    const buttons = (step.do === 'key' || this.win && step.do === 'type' && !el) && dialog ? (box ? box.press : [...byIndex.values()].filter(e => (this.win && this.tabbed) || within(e))).filter(e => (e.role === 'button' || this.win && e.role === 'menuitem') && e.enabled !== false).map(name).filter(Boolean) : []
    const asIf = presses ? { ...step, do: 'click' } : loose && step.do === 'double_click' ? { ...step, do: 'click_at' } : drop ? { ...step, dropOn: drop.label } : step, about = { text, dialog, buttons, hint, focus: focus ? name(focus) : '', ...(this.win && { opens: step.do === 'double_click' || !!step.more, field: !!el || [...v?.items.values() ?? []].some(e => FIELD.test(e.role)) }) }
    const question = needsYes(asIf, label.slice(0, 60), app, about, this.system) ?? (drop ? this.#dragAsks(step, app, drop, about) : null)
    if (question) {
      const a = await this.ask({ kind: 'step', title: `${question}${step.times > 1 ? `, ${step.times} times` : ''}?`, detail: `${sends ? `“${clip(this.typed, 80)}”${goes ? ` in “${clip(goes, 60)}”` : ''}. ` : ''}In ${app.name}${win.title ? `, window “${clip(win.title, 50)}”` : ''}.${step.text ? ` Text: “${clip(step.text, 140)}”` : ''}` })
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
      if (el && el.n === undefined) { const l = n.texts.filter(o => same(label, clip(o.label ?? o.value))); if (l.length !== 1 || !close(...spots([el], win), ...spots(l, n.win))) return { ok: false, message: MOVED }; at = middle(l[0]) }
      else if (el) { const e = once(); if (!e) return { ok: false, message: MOVED }; el = e; over = e; at = passage(e) ? tail(e, n.win.bounds) : middle(e) ?? at }
      else if (dx) { at = { x: n.win.bounds.x + dx.x, y: n.win.bounds.y + dx.y }; over = this.#under(n, at); if (!same(label, name(over))) return { ok: false, message: MOVED } }
      if (drop) { const e = step.to ? target({ name: step.to }, n).el : null, b = e ? middle(e) : { x: drop.b.x + n.win.bounds.x - win.bounds.x, y: drop.b.y + n.win.bounds.y - win.bounds.y }; if (!b || !same(drop.label, name(e ?? this.#under(n, b)))) return { ok: false, message: MOVED }
        const d = { x: n.win.bounds.x - win.bounds.x, y: n.win.bounds.y - win.bounds.y }; lines = step.path ? lines.map(l => l.map(p => ({ x: p.x + d.x, y: p.y + d.y }))) : [[at, b]]; const ends = lines.map(l => this.#ends(n, l)); if (ends.some((e, i) => !same(e.from, drop.ends[i].from) || !same(e.to, drop.ends[i].to) || e.press !== drop.ends[i].press)) return { ok: false, message: MOVED }; drop.b = b }
      if (box && over?.front === undefined && step.do !== 'key') return { ok: false, message: MOVED }
      const now = over?.front !== undefined ? n.front[over.front] : step.do === 'key' ? n?.front.find(f => !f.blind) : null
      if ((box && (!now || !unchanged(clip(text, 300), clip(now.text || now.press.map(name).join(' '), 300), 0, true))) || (x && ['key', 'type'].includes(step.do) && fronts(n) !== fronts(x))) return { ok: false, message: MOVED }
      v = n; win = n?.win ?? win
      // Looking once more takes time as well, in a slow app seconds. A stop in that time counts.
      if (!await ctx.ready()) return stopped
    }
    // The pointer goes there first, so that the press can be seen.
    if (this.shows() && at) { await this.pointer?.go(at.x, at.y, ['type', 'set'].includes(step.do) ? 'type' : step.do); if (!await ctx.ready()) return stopped }

    if (step.do === 'key') { if (/^(tab|up|down|left|right)$/i.test(step.keys?.at(-1) ?? '')) this.tabbed = true } else if (!['scroll', 'hover'].includes(step.do)) this.tabbed = this.win && step.do === 'type' && /\t/.test(step.text ?? '')
    // On Windows a button that was pressed keeps the focus, and nobody says so. Return and the space bar would press it once more.
    if (this.win && !['key', 'scroll', 'hover'].includes(step.do)) this.onto = CLICKS.has(step.do) && PRESS.has(over?.role) ? { id: win.window_id, role: over.role, name: name(over) } : null
    this.acted = v ? this.#sign(win, [...v.seen]) : null; this.old = true; this.pressed = ['click', 'double_click', 'click_at', 'key', 'menu'].includes(step.do)
    if (['click', 'type', 'set'].includes(step.do) && el && FIELD.test(el.role)) { this.into = label; this.where = v?.win.title ?? '' }
    this.leads = (['click', 'double_click', 'click_at'].includes(step.do) && !(over && FIELD.test(over.role))) || step.do === 'menu' || (step.do === 'key' && (step.keys?.length > 1 || /^(return|enter)$/i.test(step.keys?.[0] ?? '')))
    const to = el?.element_token ? { element_token: el.element_token } : {}, own = v?.front.find(f => f.host === f.window.window_id && !f.blind && [0, 8].includes(f.window.layer ?? 0)), here = el?.in ?? own?.host ?? win.window_id      // keys go to the question in front
    // Not a second time by itself: what was asked about, what goes to other people, and what has two positions.
    // Programs count presses that follow each other quickly at one place. Three more after one would be the fourth, which chooses nothing.
    if (step.whole) await this.#apart()
    const once = !!question || (step.whole !== undefined && at && this.spotted?.id === win.window_id && Math.hypot(at.x - win.bounds.x - this.spotted.x, at.y - win.bounds.y - this.spotted.y) < 12) || !!step.more || messages(app) || SWITCH.test(over?.role ?? '') || risky(label), held = step.with?.length ? { modifier: step.with.map(k => k === 'alt' ? 'option' : k) } : {}, middling = step.button === 'middle' ? { button: 'middle' } : step.whole ? { count: 3 } : {}
    let r, went = 0; const dial = ['click', 'click_at'].includes(step.do) && !step.with?.length && !step.button && TOGGLE(el ?? over) && (el ?? over).in === win.window_id ? await this.#flip(app, el ?? over, ctx, again) : null
    if (dial) r = dial
    else if (step.do === 'hover') r = await this.#hover(app, at, ctx)
    else if (step.do === 'menu') { const no = this.win && await this.#ahead(win, ctx); if (no) return { ok: false, message: no }        // there every menu comes to the front, so it waits until the person's hands are still
      r = await this.driver.call('invoke_menu', { pid: win.pid, window_id: win.window_id, path: step.path }); this.latest = null; if (!r.ok && WANTS_FRONT.test(r.text) && !await this.#ahead(win, ctx)) r = await this.driver.call('invoke_menu', { pid: win.pid, window_id: win.window_id, path: step.path }) }
    else if (['click', 'double_click', 'right_click'].includes(step.do) && el?.element_token && !passage(el) && !step.with?.length && !step.button) r = await this.#press(app, el, step.do, ctx, again, once)
    // On Windows a button that is known at this point is pressed by itself, as if its name had been given. That arrives once and for sure. A press sent
    // to the place in the background shows nothing when the button changes nothing one can see, and would be sent a second time.
    else if (this.win && step.do === 'click_at' && !el && at && over?.element_token && /^(button|link|checkbox|radiobutton|menuitem|tab)$/.test(over.role) && over.enabled !== false && over.actions?.includes('AXPress') && !step.with?.length && !step.button && step.whole === undefined && !step.more) r = await this.#press(app, over, 'click', ctx, again, once)
    else if (CLICKS.has(step.do)) { if (!at) return { ok: false, message: 'Say which control.' }; r = await this.#poke(app, at, step.do === 'click_at' ? 'click' : step.do, ctx, { once, over, ...held, ...middling }) }
    else if (step.do === 'drag') {
      const pull = lines.map(([p, q]) => ({ tool: 'drag', p, q, ...held, ...middling, duration_ms: Math.round(Math.min(350, Math.max(60, Math.hypot(q.x - p.x, q.y - p.y) * (step.path ? 0.6 : 1.2)))), steps: Math.round(Math.min(24, Math.max(3, Math.hypot(q.x - p.x, q.y - p.y) / 8))) }))
      // More drags that come right after this one, from point to point, go out with it: looking and comparing between them would take longer than the drags.
      const more = question || step.path || !loose || step.to ? [] : this.#next(step, app, v, spot, about), ends = []; ends.push(pull.length); for (const m of more) { pull.push(...m.lines.map(([p, q]) => ({ ...pull[0], p, q, duration_ms: m.ms }))); ends.push(pull.length) }
      r = await this.#touch(app, pull, 'drag', ctx, { once }); went = r.part ?? 0
      if (r.ok && r.same) r = { ok: false, text: once ? 'The drag was sent, but the window looks the same as before.' : 'The drag changed nothing: the window looks the same as before, also with the window in front. Check in the picture where it has to begin, or use a field, a key or a menu instead.' }
      more.forEach((m, i) => { if (r.ok || ends[i + 1] <= went) batch.ahead.set(m.raw, { ok: true, message: `Dragged ${clip(m.label, 40) || app.name}` }) }); if (!r.ok && r.text !== SHIFTED && more.length && ends[0] <= went) r = { ok: true, data: {}, text: '' }
      if (!r.ok && step.path && went && r.text !== SHIFTED) r = { ...r, text: `Only a part of the line was drawn. ${r.text}` }
    }
    else if (step.do === 'type') r = await this.#write(app, el, here, 'type_text', step.text ?? '', ctx, again)
    else if (step.do === 'set') r = await this.#write(app, el, here, 'set_value', step.text ?? '', ctx, again)
    else if (step.do === 'key') { const one = step.keys?.length > 1 ? { tool: 'hotkey', args: { ...to, keys: step.keys } } : { tool: 'press_key', args: { ...to, key: step.keys?.[0], ...(!this.win && !/^[A-Z]$/.test(step.keys?.[0]) && stroke(step.keys?.[0])?.args) } }; r = await this.#keys(app, here, Array.from({ length: step.times ?? 1 }, () => one), ctx) }
    else if (step.do === 'scroll') {
      if (step.with?.length) return { ok: false, message: this.win ? 'In an app the wheel cannot be turned while a key is held. To zoom, use the app’s own keys, buttons or menu.' : 'In a Mac app the wheel cannot be turned while a key is held. To zoom, use the app’s own keys, buttons or menu.' }
      let n = Math.min(300, Math.max(1, Math.round(Math.abs(step.amount ?? 5)))); const list = []; for (; n > 0; n -= 50) list.push({ tool: 'scroll', p: at, direction: step.direction ?? 'down', amount: Math.min(50, n) })
      r = await this.#touch(app, list, 'scroll', ctx, { once: messages(app) }); if (r.ok && r.same) r = { ok: false, text: 'Nothing moved: it is at its end already, or this place does not scroll.' }
    }
    else return { ok: false, message: `Unknown step: ${step.do}` }
    if (r.ok && r.same && CLICKS.has(step.do) && step.whole === undefined) batch.hints.add(`The ${step.do.replace(/_at$/, '').replace('_', ' ')} at ${label ? `“${clip(label, 40)}”` : `${Math.round(step.x)}, ${Math.round(step.y)}`} changed nothing that can be seen.`)
    // The window is gone and the program with it. It may have crashed, and some start again by themselves with everything unsaved lost.
    if (/window \d+ closed|no live frame|snapshot.*(gone|exited)|process.*(exited|not running)/i.test(r.text) && !(await this.driver.call('list_windows', { pid: win.pid })).data.windows?.length) return { ok: false, message: `${app.name} has closed since this step. If that was not the purpose, it may have crashed and what was not saved may be lost. Look at it again, or open it, before going on.` }
    // Right after a press at a point this is mostly meant for the text of a field there. Not every program takes it so.
    if (r.ok && step.do === 'key' && step.keys?.length === 2 && (this.win ? /^ctrl$/i : /^(cmd|command|meta)$/i).test(step.keys[0]) && /^a$/i.test(step.keys[1]) && this.spotted?.id === win.window_id && v && this.#bare(win, v.items)) batch.hints.add(`${this.win ? 'Ctrl+A' : '⌘A'} may have chosen everything in this window and not the text of a field. To replace what is in a field, use set with its x and y.`)
    if (r.ok && step.do === 'set' && /\bWent to \S+ through\b/i.test(r.text)) { this.taken = batch; batch.hints.add('That field took its text at once and went there. It needs no Return after it.') }
    // Where the last press set the cursor, as far as it was no button.
    if (CLICKS.has(step.do)) this.lately = Date.now()
    if (CLICKS.has(step.do)) this.spotted = r.ok && at && !el?.element_token && !PRESS.has(over?.role) ? { id: win.window_id, x: at.x - win.bounds.x, y: at.y - win.bounds.y, at: Date.now() } : null
    if (r.ok && r.unseen) batch.hints.add('The text was typed, but it cannot be seen in the list. Check it in the picture.'), batch.blind = true
    if (r.ok && ['type', 'set'].includes(step.do)) { this.typed = step.text; if (!this.into || el) this.where = v?.win.title ?? '' }
    else if (r.ok && step.do === 'key' && step.keys?.length === 1 && /^(return|enter)$/i.test(step.keys[0]) && this.typed) { this.gone = this.typed; this.typed = null }
    const what = { click: 'Pressed', double_click: 'Opened', right_click: 'Right-clicked', hover: 'Pointed at', drag: 'Dragged', type: 'Typed in', set: 'Filled in', key: 'Pressed', menu: 'Chose', scroll: 'Scrolled', click_at: 'Clicked' }[step.do], often = step.times > 1 ? `, ${step.times} times` : ''
    const which = step.do === 'key' ? step.keys?.join(' + ') : step.do === 'menu' ? step.path?.join(' › ') : label.slice(0, 40) || app.name
    return r.ok ? { ok: true, message: `${what} ${which}${often}` } : { ok: false, message: clip(plainly(r.text), 500), ...(r.unknown && { unknown: true }) }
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

  #onto(v, box) { const o = this.onto; return this.win && o && !box && !this.tabbed && v?.win.window_id === o.id ? [...v.items.values()].find(e => e.role === o.role && clip(e.label ?? e.title) === o.name) ?? null : null }

  // The control at a point of the screen, in whatever is in front there.
  #under(v, p) {
    const i = v.win.pops?.findIndex(w => inside(p.x, p.y, w.bounds)) ?? -1, mine = [...v.items.values()].filter(e => e.frame && e.role !== 'window' && (i < 0 ? e.front === undefined : e.front === i) && inside(p.x, p.y, e.frame))
    return mine.sort((a, b) => a.frame.w * a.frame.h - b.frame.w * b.frame.h)[0] ?? null
  }

  #send(pid, window_id, tool, args, mode) { return this.#sendAll(pid, window_id, [{ tool, args }], mode) }
  async #sendAll(pid, window_id, steps, delivery_mode = 'background') {
    this.latest = null
    const r = await this.driver.call('run_steps', { pid, window_id, delivery_mode, steps }), bad = r.data.steps?.findIndex(s => s.ok === false) ?? -1; if (bad >= 0) r.ok = false
    if (!r.ok) r.part = Math.max(0, bad); return r
  }

  // What a drag begins and ends on. press: both on the same button, so that letting go there presses it.
  #ends(v, [p, q]) { const a = this.#under(v, p), b = this.#under(v, q); return { from: labelOf(a), to: labelOf(b), press: !!a && a === b && PRESS.has(a.role), hint: [a?.automation_id, a?.identifier, a?.help].filter(Boolean).join(' ') } }
  #dragAsks(step, app, { ends }, about) {
    for (const e of ends) { const q = needsYes({ ...step, dropOn: e.to }, e.from.slice(0, 60), app, about) ?? (e.press ? needsYes({ ...step, do: e.from || looksLike(e.hint) ? 'click' : 'click_at' }, e.from.slice(0, 60), app, { ...about, hint: e.hint }) : null); if (q) return q }
    return null
  }
  // The drags right after this one that can go out with it: known by now, from point to point, with the same keys, and none that needs a yes.
  #next(step, app, v, spot, about) {
    const list = this.batch?.list ?? [], out = [], keys = s => `${s.with}|${s.button ?? ''}`; let i = list.indexOf(step.raw); if (i < 0) return out
    while (out.length < 7 && ++i < list.length) {
      const s = list[i].do === 'drag' && !list[i].risky ? tame(list[i]).step : null; if (!s || s.path || s.name || s.on !== undefined || s.to || !pointed(s) || !Number.isFinite(s.x2) || !Number.isFinite(s.y2) || keys(s) !== keys(step)) break
      const line = [spot(s.x, s.y), spot(s.x2, s.y2)]; if (!line.every(p => inside(p.x, p.y, v.win.bounds))) break
      const ends = [this.#ends(v, line)]; if (this.#dragAsks(s, app, { ends }, about)) break
      out.push({ raw: list[i], lines: [line], label: ends[0].from, ms: Math.round(Math.min(350, Math.max(60, Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y) * 1.2))) })
    }
    return out
  }

  // A small exact picture of a window and the list of the app's windows, to tell later whether anything has changed.
  async #print(w) {
    const [r, l] = [await this.driver.call('get_window_state', { pid: w.pid, window_id: w.window_id, include_accessibility_tree: false, include_screenshot: true, max_image_dimension: 1000, screenshot_format: 'png' }), await this.driver.call('list_windows', { pid: w.pid })]
    let p = null; try { p = png(Buffer.from(r.image.data, 'base64')) } catch {}
    return { p, ids: (l.data.windows ?? []).filter(o => o.is_on_screen !== false && (o.bounds?.height ?? 0) > 20).map(o => o.window_id).sort().join() }
  }
  // How much changed since then: a number of points, Infinity for a new window or size. NaN when no picture could be taken.
  async #changed(w, was, patience, ctx, bar = 0) {
    for (const end = Date.now() + patience; ;) { const now = await this.#print(w), n = now.ids !== was.ids ? Infinity : differ(was.p, now.p, was.p ? Math.round(bar * was.p.h / w.bounds.height) : 0); if (!(n <= SAME) || Date.now() > end || !ctx.still()) return n; await wait(70) }
  }

  // Measured: 600 ms after a press three more still counted on from it, 900 ms after it they did not.
  async #apart() { const left = 1050 - (Date.now() - (this.lately ?? 0)); if (left > 0) await wait(left) }

  // Some programs that draw everything themselves look at the real pointer and not at the place that a press names. While it rests over their
  // window, a press sent to the background would work on whatever lies under it. So there the real pointer has to go to the place first.
  async #led(v, b, p) {
    if (!this.#bare(v.win, v.items)) return false
    const { x, y } = (await this.driver.call('get_cursor_position', {})).data ?? {}; return Number.isFinite(x) && inside(x, y, b) && Math.hypot(x - p.x, y - p.y) > 6
  }

  // Pointer steps at points of the screen, in the window of this app that lies there. list: what the driver should do, with the point p, and q where a drag ends.
  // They are sent to the window while it stays where it is. Some programs take nothing that way, and not all of them say so. So the pictures
  // before and after are compared, and where nothing changed it is tried once more with the window in front. The way that worked is
  // remembered for this app and this kind of step, so that the next time costs no failed try. once: no second try.
  // Gives same: true when nothing changed that can be seen.
  async #touch(app, list, kind, ctx, { once = false, patience = 450 } = {}) {
    const v = this.views.get(app.bundle_id), { win } = v, { p } = list[0], pop = v.front.find(f => inside(p.x, p.y, f.window.bounds)), first = pop?.window ?? win
    // What belongs to a bubble goes through the window that the bubble hangs on, as far as that reaches.
    const w = !pop || pop.host === first.window_id ? first : pop.host === win.window_id && inside(p.x, p.y, win.bounds) ? win : null; if (!w?.bounds) return { ok: false, text: 'outside window', data: {} }
    // Points are given in those of the window itself, whatever size the latest picture of it had.
    const key = `${app.bundle_id}|${kind}`, on = { ...w, pid: win.pid }, b = w.bounds, steps = list.map(({ tool, p, q, ...args }, i) => ({ tool, args: { ...args, ...(i < list.length - 1 && { post_action_wait: 'none' }), ...(q ? { from_x: p.x - b.x, from_y: p.y - b.y, to_x: q.x - b.x, to_y: q.y - b.y } : { x: p.x - b.x, y: p.y - b.y }), coordinate_space: { width: b.width, height: b.height } } }))
    // In parts of about a second, so that Stop is heard in between.
    const go = async mode => {
      const size = kind === 'drag' ? 2 : 1; let r
      for (let i = 0; i < steps.length; i += size) {
        if (i && !await ctx.ready()) return { ok: false, text: CUT, part: i, data: {} }
        const some = steps.slice(i, i + size); r = await this.#sendAll(win.pid, w.window_id, some, mode); if (!r.ok && /no screenshot/i.test(r.text)) { await this.#still(on, 1000); r = await this.#sendAll(win.pid, w.window_id, some, mode) }
        if (!r.ok) return { ...r, part: i + (r.part ?? 0) }
        // Some programs give their window another size with the first line drawn in it. What is sent after that would land beside the line.
        if (kind === 'drag' && steps.length > 1) { const now = (await this.driver.call('list_windows', { pid: win.pid })).data.windows?.find(o => o.window_id === w.window_id)?.bounds; if (now && !alike(now, b)) return { ok: false, text: SHIFTED, part: i + some.length, data: {} } }
      }
      return r
    }
    // Its first press can change the look of a window without having arrived: the title bar does not count, and one change alone proves nothing.
    const bar = b.height > 200 && list.every(s => s.p.y - b.y > 34) ? 32 : 0, way = this.ways.get(key), only = (list.some(s => s.modifier) && kind !== 'drag') || (kind !== 'scroll' && way !== 'front' && !this.exact.has(app.bundle_id) && await this.#led(v, b, p)); let r = null, n = NaN        // the driver can hold keys during a press only in front
    if (way !== 'front' && !only) {
      const was = kind !== 'click' || !way ? await this.#print(on) : null; r = await go('background')
      if (r.ok) {
        if (/NSEvent-built/.test(r.text)) this.exact.add(app.bundle_id)        // the driver found a way that carries the place with it, wherever the real pointer is
        if (!was) return r
        n = await this.#changed(on, was, patience, ctx, bar); if (!(n <= SAME)) { if (n >= CLEAR) { if (this.seen.has(key)) this.ways.set(key, 'back'); this.seen.add(key); this.vain.delete(key) } return r }
        if (once || (this.vain.get(key) ?? 0) > 1) return { ...r, same: true }
      } else if (r.part || !WANTS_FRONT.test(r.text)) return r
    }
    const none = r?.ok ? { ...r, same: true } : null; if (!ctx.still() || !await ctx.ready()) return none ?? { ok: false, text: CUT, data: {} }
    const no = await this.#ahead(win, ctx); if (no) return none ?? { ok: false, text: no, data: {} }
    const was = await this.#print(on), f = await this.#really(() => go('foreground')); if (!f.ok) return f.unknown ? f : none ?? f
    n = await this.#changed(on, was, patience, ctx, bar); if (n <= SAME) { this.vain.set(key, (this.vain.get(key) ?? 0) + 1); return { ...f, same: true } }
    if (!only) this.ways.set(key, 'front'); this.vain.delete(key); return f
  }

  // Keys. Some shortcuts reach an app only while it is in front, and the driver says so before it sends anything.
  async #keys(app, window_id, steps, ctx) {
    // A window that draws itself does not notice keys that are held while it is behind: ⇧A would arrive there as a plain a, which is another command.
    const { win, items } = this.views.get(app.bundle_id) ?? {}, held = items && steps.some(s => s.args.modifiers?.length || s.args.keys?.length > 1) && this.#bare(win, items), key = `${app.bundle_id}|${steps[0].tool}`, back = held || this.ways.get(key) === 'front' ? null : await this.#sendAll(win.pid, window_id, steps); if (back && (back.ok || back.part || !WANTS_FRONT.test(back.text) || !await ctx.ready())) return back
    const no = await this.#ahead(win, ctx); if (no) return back ?? { ok: false, text: no, data: {} }
    const r = await this.#really(() => this.#sendAll(win.pid, window_id, steps, 'foreground')); if (r.ok && !held) this.ways.set(key, 'front'); return r.ok || r.unknown ? r : back ?? r
  }

  // Many programs follow only the real pointer. So where the app cannot notice it otherwise, its window comes to the front and the pointer goes there.
  async #hover(app, at, ctx) {
    const { win } = this.views.get(app.bundle_id), b = win.bounds, go = () => this.driver.call('move_cursor', { target: { kind: 'window', pid: win.pid, window_id: win.window_id }, x: at.x - b.x, y: at.y - b.y, coordinate_space: { width: b.width, height: b.height } }); this.latest = null
    let r = await go(); if (!r.ok && /no screenshot/i.test(r.text)) { await this.#still(win, 1000); r = await go() }
    // It tells when the app noticed. Without a word about that, only a drawn pointer has moved.
    const told = r.text.split(/pointer did not move/i).at(-1); if (r.ok && /hover/i.test(told) && !/no hover/i.test(told)) return r
    const no = await this.#ahead(win, ctx); if (no) return { ok: false, text: no, data: {} }
    const k = await this.#desk(); return k ? this.#really(() => this.driver.call('move_cursor', { scope: 'desktop', delivery_mode: 'foreground', x: at.x * k, y: at.y * k })) : { ok: false, text: 'This app notices the pointer only when the window is in front, and that did not work.', data: {} }
  }
  // How many points of the driver's picture of the screen one point of the screen has.
  async #desk() { const { data } = await this.driver.call('get_desktop_state', { max_image_dimension: 1280 }); return data.screenshot_width / data.screen_width || 0 }

  // Brings the window to the front for what needs that, and remembers whose place it took. Not while the person is typing or moving the
  // mouse: their next key would land here. Gives a sentence when it could not be done.
  async #ahead(win, ctx) {
    for (const end = Date.now() + 5000; ;) { const q = await this.quiet(); if (q > 800 || Date.now() - q < this.handled + 250) break; if (!ctx.still()) return CUT; if (Date.now() > end) return BUSY; await wait(150) }
    if (!await ctx.ready()) return CUT
    clearTimeout(this.returning); const top = await this.#top(); if (top?.pid === win.pid) return null
    if (top && !this.lent) this.lent = { pid: top.pid, window_id: top.window_id, over: win.pid }
    const r = await this.#really(() => this.driver.call('bring_to_front', { pid: win.pid, window_id: win.window_id })); this.emit('raised'); await wait(80); return r.ok ? null : clip(r.text, 200)
  }
  async #top() {
    if (this.win) { const f = await this.helper.ask('front'); if (f.ok && f.pid && !/^claudius(\.exe)?$/i.test(f.exe ?? '')) return { pid: f.pid, window_id: f.hwnd, title: f.title } }
    return ((await this.driver.call('list_windows', { on_screen_only: true })).data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.is_on_screen !== false && !/^claudius$/i.test(w.app_name ?? '') && (w.bounds?.height ?? 0) > 60).sort((a, b) => (b.z_index ?? -1) - (a.z_index ?? -1))[0] ?? null }
  // While this runs, and a moment after it, mouse and keys are used by Claudius and not by the person.
  async #really(f) { this.using = true; try { return await f() } finally { this.using = false; this.handled = Date.now() } }
  get handling() { return !!this.using || Date.now() - this.handled < 400 }
  // The window that was in front before comes back, unless the person has gone somewhere else by themselves. Not at once: often the next steps need it again.
  giveBack(ms = 0) {
    clearTimeout(this.returning); if (!this.lent) return
    this.returning = setTimeout(async () => { const l = this.lent; if (this.active || !l) return; this.lent = null; if ((await this.#top())?.pid === l.over) await this.#really(() => this.driver.call('bring_to_front', { pid: l.pid, window_id: l.window_id })) }, ms); this.returning.unref?.()
  }

  // Types in a field. Some apps, such as Slack, refuse the direct way. Then the field is clicked first, as a person would.
  async #write(app, el, here, tool, text, ctx, again) {
    // It could not see its own letters arrive. Programs that draw their fields themselves are often like that, so the window is asked.
    const came = async r => { if (!/incomplete/i.test(r.text)) return false; for (let i = 0; i < 4; i++) { await wait(80); await again(); const v = this.views.get(app.bundle_id), all = flat(text); if (all && [...v.items.values()].some(e => FIELD.test(e.role) && !isSecret(e) && (!el || e.n === el.n || e.focused) && [e.value, e.label].some(x => flat(x).includes(all)))) return true } return false }
    if (el && (!el.element_token || passage(el))) return this.#byHand(app, el, tool, text, ctx, again)
    const { pid } = this.views.get(app.bundle_id), to = el ? { element_token: el.element_token } : {}, on = { ...this.views.get(app.bundle_id).win, pid }, look = tool === 'type_text' ? await this.#print(on) : null, first = await this.#send(pid, here, tool, { ...to, [tool === 'set_value' ? 'value' : 'text']: text }); if (first.ok || !ctx.still()) return first
    // Key by key, to the place that was pressed last: how text reaches a program that does not say which of its fields has the cursor. Null when that is not possible.
    const typed = async () => {
      const s = this.spotted, win = this.views.get(app.bundle_id).win, keys = this.win && /[^a-z0-9 ]/i.test(text) ? null : strokes(text); if (!s || s.id !== win.window_id || Date.now() - s.at > 20000 || !keys || !await ctx.ready()) return null
      for (let i = 0; i < keys.length; i += 30) { if (i && !await ctx.ready()) return { ok: false, text: CUT, data: {} }; const r = await this.#keys(app, here, keys.slice(i, i + 30).map(k => ({ ...k, args: { ...k.args, post_action_wait: 'none' } })), ctx); if (!r.ok) return r }
      return { ok: true, text: '', data: {} }
    }
    // The driver lets no text through there, but it does let keys.
    if (!el && tool === 'type_text' && /no_focused_text_input|not a text input/i.test(first.text)) {
      const r = await typed(); if (r) return r; const s = this.spotted, { win } = this.views.get(app.bundle_id); if (!s || s.id !== win.window_id || Date.now() - s.at > 20000 || /[\n\r]/.test(text) || !await ctx.ready()) return first
      return this.#send(pid, here, tool, { text, x: s.x, y: s.y, coordinate_space: { width: win.bounds.width, height: win.bounds.height } })
    }
    // Some fields show new text and tell nobody until it is confirmed. When the driver missed it, the picture decides whether something arrived.
    if (tool === 'type_text' && /incomplete/i.test(first.text)) {
      if (await came(first)) return { ...first, ok: true }; const n = await this.#changed(on, look, 600, ctx, 32); if (n > Math.min(CLEAR, 6 * text.length)) return { ...first, ok: true, unseen: true }
      return { ...first, text: 'The text was sent, but nothing shows that it arrived. Look at the picture before typing it again: it may stand there already.' }
    }
    if (tool === 'set_value' && /did not take|ignores accessibility/i.test(first.text)) { const r = await this.#byHand(app, el, tool, text, ctx, again); return r }
    if (!el || !REFUSED.test(first.text)) return first
    await again(); const find = () => { const v = this.views.get(app.bundle_id); return v.items.get(el.n) ?? target({ name: labelOf(el), role: el.role }, v).el }, now = find(); if (!now?.frame || isSecret(now)) return first
    const p = await this.#poke(app, { x: now.frame.x + now.frame.w / 2, y: now.frame.y + Math.min(now.frame.h / 2, 24) }, 'click', ctx, { once: true, over: now }); if (!p.ok || !await ctx.ready()) return p.ok ? first : p
    if (tool === 'set_value') { const all = await this.#send(pid, now.in, 'hotkey', { keys: ['cmd', 'a'] }); if (!all.ok) return all.unknown ? all : first }
    const was = String(now.value ?? ''), r = await this.#send(pid, now.in, 'type_text', { text }); if (!r.ok) return await came(r) ? { ...r, ok: true } : r
    // Said to be typed is not always typed: the field itself has to show it.
    const got = s => String(s ?? '').replace(/\s+/g, ' ').includes(String(text).replace(/\s+/g, ' ').trim().slice(0, 40)); for (let i = 0; i < 5; i++) { await again(); const f = find(); if (!f || got(f.value) || got(labelOf(f)) || (f.value === undefined && !was)) return r; await wait(80) }
    return { ok: false, text: `The text did not arrive in “${labelOf(now)}”.` }
  }

  // Writes the way a person does: a press where it belongs, then the keys. For fields without a handle, and for a paragraph of a document, where new
  // words go to its end. To replace something it is chosen first: a field as a whole, a paragraph by a drag from its first letter to its last.
  async #byHand(app, el, tool, text, ctx, again) {
    const { pid, win } = this.views.get(app.bundle_id), part = passage(el), end = part ? tail(el, win.bounds) : core(el.frame, win.bounds), whole = tool === 'set_value', go = how => this.#poke(app, end, 'click', ctx, { once: true, over: el, ...how }), p = (whole && !part && await this.#apart(), await go(whole && !part && { count: 3 })); if (!p.ok) return p
    if (!await ctx.ready()) return { ok: false, text: CUT, data: {} }
    if (whole && part) { const all = await this.#touch(app, [{ tool: 'drag', p: { x: el.frame.x + 1, y: Math.max(el.frame.y + Math.min(el.frame.h / 2, 10), win.bounds.y + 1) }, q: end, duration_ms: 200, steps: 12 }], 'drag', ctx); if (!all.ok || !await ctx.ready()) return all.ok ? { ok: false, text: CUT, data: {} } : all }
    this.spotted = { id: win.window_id, x: end.x - win.bounds.x, y: end.y - win.bounds.y, at: Date.now() }
    const enter = () => text === '' ? this.#send(pid, el.in, 'press_key', { key: 'delete' }) : this.#write(app, null, el.in, 'type_text', text, ctx, again); let r = await enter(); if (!r.ok && !/incomplete|nothing shows/i.test(r.text)) return r
    // It has to stand there now. If it stands somewhere else instead, that is said, because it is in the wrong place.
    const want = flat(text).slice(0, 40), near = e => e.frame && Math.abs(e.frame.x - el.frame.x) < 30 && e.frame.y < el.frame.y + el.frame.h + 30 && e.frame.y + e.frame.h > el.frame.y - 30, has = e => [e.value, e.label].some(x => flat(x).includes(want)); let there = []
    for (let i = 0; i < 6; i++) {
      await wait(80); await again(); there = [...this.views.get(app.bundle_id).items.values()].filter(e => (FIELD.test(e.role) || e.loose) && !isSecret(e) && has(e)); const e = there.find(near); if (!e) continue
      // Three presses do not choose everything in every program. Then the field holds more than it should, and all of it is chosen with the keys.
      if (!whole || part || !text || flat(e.value) === flat(text) || Number.parseFloat(e.value) === Number(text)) return { ...r, ok: true }
      if (i < 5 || !(await this.#keys(app, el.in, [{ tool: 'hotkey', args: { keys: ['cmd', 'a'] } }], ctx)).ok || !await ctx.ready()) continue
      r = await enter(); await wait(120); await again(); const n = [...this.views.get(app.bundle_id).items.values()].find(e => near(e) && has(e)); return n && flat(n.value).length <= flat(text).length + 4 ? { ...r, ok: true } : { ok: false, text: `The field shows “${clip(n?.value ?? e.value, 60)}” now, not “${clip(text, 60)}”.`, data: {} } }
    return there.length ? { ok: false, text: `The text went into “${labelOf(there[0])}”, not where it was meant to go. Undo that first.`, data: {} } : r.ok ? { ...r, unseen: true } : r
  }

  // A tool button that stays down. Pressed through accessibility it looks chosen, but the program goes on with the old tool, and the driver makes such a press of every click there.
  // A drag of one point is a real press of the mouse. Null when it did not arrive: then it is pressed like any other control.
  async #flip(app, el, ctx, again) {
    const on = e => e.selected === true || String(e.value) === '1', was = on(el), p = { x: el.frame.x + el.frame.w / 2, y: el.frame.y + el.frame.h / 2 }
    const r = await this.#touch(app, [{ tool: 'drag', p, q: { x: p.x + 1, y: p.y }, duration_ms: 60, steps: 2 }], 'drag', ctx, { once: true }); if (MACOS.test(r.text)) return { ok: false, text: ASKS_YOU, data: {} }; if (!r.ok) return REFUSED.test(r.text) ? null : r
    for (let i = 0; i < 7 && ctx.still(); i++) { await wait(100); await again(); const now = [...this.views.get(app.bundle_id).items.values()].find(e => e.role === el.role && labelOf(e) === labelOf(el) && e.frame && Math.hypot(e.frame.x - el.frame.x, e.frame.y - el.frame.y) < 4); if (!now || on(now) !== was) return { ok: true, data: {}, text: '' } }
    return was || !r.same ? { ok: true, data: {}, text: '' } : null
  }

  // Presses a control. Where the driver refuses, nothing was pressed yet, and there is another way. Where it broke off, that is
  // not known, so no other way is tried and that answer is always the one given back.
  async #press(app, el, tool, ctx, again, once = false) {
    const { pid } = this.views.get(app.bundle_id), send = (e, how) => this.#send(pid, e.in, tool, { element_token: e.element_token }, how), over = r => r.ok || !REFUSED.test(r.text) || !ctx.still()
    const before = this.acted, mid = { x: el.frame?.x + el.frame?.w / 2, y: el.frame?.y + el.frame?.h / 2 }
    // What says itself that it cannot be pressed gets a real click right away.
    if (tool === 'click' && el.actions?.length && !el.actions.some(a => /AX(Press|Pick|Open|Confirm)/.test(a)) && el.frame?.w > 0 && el.front === undefined && !FIELD.test(el.role)) { const p = await this.#poke(app, mid, tool, ctx, { once, over: el }); if (over(p)) return p }
    const first = await send(el); if (MACOS.test(first.text)) return { ok: false, text: ASKS_YOU, data: {} }
    // The driver looks whether the row was chosen after its click. That it cannot be sure does not mean that nothing happened: a second click could undo the first.
    if (!first.ok && /AXSelected transition/.test(first.text)) { if (/\(\w+, true\)/.test(first.text)) return { ...first, ok: true }; first.ok = true }
    // A row or a piece of text takes a press without doing anything in some apps. If nothing at all changed, a real click goes there.
    if (first.ok && tool === 'click' && !PRESS.has(el.role) && !/^(text(field|area)|searchfield)$/.test(el.role) && el.frame && before) {
      for (const end = Date.now() + 550; Date.now() < end;) { await wait(90); await again(); const v = this.views.get(app.bundle_id); if (!ctx.still() || this.#sign(v.win, [...v.seen]) !== before) return first }
      const p = await this.#poke(app, { x: el.frame.x + el.frame.w / 2, y: el.frame.y + el.frame.h / 2 }, tool, ctx, { once, over: el }); return p.ok || p.unknown ? p : first
    }
    if (over(first) || (/blocks this element/i.test(first.text) && el.front === undefined && this.views.get(app.bundle_id).front.length)) return first
    let r = first; if (/opens its menu|raise/i.test(r.text) && !await this.#ahead(this.views.get(app.bundle_id).win, ctx)) { r = await this.#really(() => send(el, 'foreground')); if (over(r)) return r }
    await again(); const v = this.views.get(app.bundle_id), now = v.items.get(el.n) ?? (labelOf(el) ? target({ name: labelOf(el), role: el.role }, v).el : null); if (!now || labelOf(now) !== labelOf(el)) return first
    if (!/AXPress\) returned/.test(first.text)) { r = await send(now); if (over(r)) return r }        // a control that cannot be pressed this way will not learn it
    if (now.frame) { r = await this.#poke(app, { x: now.frame.x + now.frame.w / 2, y: now.frame.y + now.frame.h / 2 }, tool, ctx, { once: true, over: now }); if (over(r)) return r }
    if (await this.#ahead(v.win, ctx)) return first; r = await this.#really(() => send(now, 'foreground')); return r.ok || r.unknown ? r : first
  }

  // Presses a point of the screen, in the window of this app that is in front there. over: the control that is there, as far as one is known.
  async #poke(app, p, tool, ctx, { once = false, over = null, ...how } = {}) {
    const r = await this.#touch(app, [{ tool, p, ...how }], 'click', ctx, { once, patience: PRESS.has(over?.role) ? 900 : 450 })
    // A question of macOS lies over this place. It is the person's to answer, so nothing else is tried here.
    if (MACOS.test(r.text)) return { ok: false, text: ASKS_YOU, data: {} }
    if (r.ok || !REFUSED.test(r.text) || !ctx.still()) return r
    const v = this.views.get(app.bundle_id), { win } = v, e = this.#under(v, p), plain = !Object.keys(how).length; if (e?.element_token && PRESS.has(e.role) && plain) { const s = await this.#send(win.pid, e.in, tool, { element_token: e.element_token }); if (s.ok || s.unknown) return s }
    // The last way: the app comes to the front, and the real pointer presses there.
    if (!await ctx.ready() || await this.#ahead(win, ctx)) return r
    const k = await this.#desk(); if (!k) return r
    const last = await this.#really(() => this.driver.call(tool, { ...how, target: { kind: 'desktop', display_id: 'primary' }, x: p.x * k, y: p.y * k, delivery_mode: 'foreground' })); return last.ok || last.unknown ? last : r
  }

  // Something the person said to press, done at once and without Claude, in the app it worked in last.
  // Null when there is nothing it could mean here. unknown: it broke off during the press, so it may have been done.
  async quick(kind, { name = '', still = () => true } = {}) {
    const app = this.last, old = app && this.views.get(app.bundle_id); if (!app || !old || blockedReason(app)) return null
    const win = await this.#window(app, null, old.window_id); if (win.error) return null
    const read = await this.#read(app, win); if (read.error) return null
    const ctx = { still, ready: async () => still() }, view = () => this.views.get(app.bundle_id), step = e => this.perform({ do: 'click', on: e.n, ...(labelOf(e) && { name: labelOf(e) }), app, win }, ctx), free = list => list.filter(e => e.enabled !== false).map(e => Object.assign(e, { label: labelOf(e) }))
    if (kind === 'skip') { const e = best(free([...read.items.values()].filter(e => PRESS.has(e.role))), SKIP_AD), r = e && await step(e); return r?.ok ? { did: 'Skipped it.' } : r?.unknown ? { unknown: true } : null }
    if (kind === 'press') { const t = target({ name }, view()); if (!t.el || !PRESS.has(t.el.role)) return null; const r = await step(t.el); return r.ok ? { did: `${r.message}.` } : r.unknown ? { unknown: true } : null }
    if (kind !== 'dismiss' || !read.front.length) return null
    const f = read.front[0], mine = free(f.press.filter(e => PRESS.has(e.role))), id = f.window.window_id, gone = async () => { for (let i = 0; i < 8; i++) { await wait(90); const w = await this.#window(app, null, old.window_id); if (!w.error && !w.pops.some(p => p.window_id === id)) return true } return false }
    const e = closer(mine, f.text) ?? mine.find(e => !e.label && corner(e.frame, f.window.bounds)); const pressed = e && await step(e); if ((pressed?.ok || pressed?.unknown) && await gone()) return { did: 'Closed it.' }
    if (pressed?.unknown) return { unknown: true }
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
