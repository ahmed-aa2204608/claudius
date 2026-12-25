// Apps, websites and drawings behind one set of hands. Websites have three lanes with the same tools: theirs, the browser that
// the person uses every day, read and operated through accessibility (theirs.mjs); mine, that same Chrome through its own
// connection, if they allowed it; and apart, the separate Claudius browser. The lane is chosen when a page is opened.
import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { OwnChrome, ClaudiusChrome } from './chrome.mjs'
import { everydayBrowser } from './everyday.mjs'
import { blockedReason, blockedSite, watchOnly } from './guard.mjs'
import { Lesson } from './lesson.mjs'
import { Marks } from './marks.mjs'
import { helper } from './os/win.mjs'
import { Pointer } from './pointer.mjs'
import { Screen } from './screen.mjs'
import { Theirs } from './theirs.mjs'
import { Web } from './web.mjs'
import { Waker } from './waker.mjs'
import { plainName, siteFor } from './words.mjs'

const TABS = { name: 'chrome_tabs', description: 'List the tabs that the user has open in their own browser, or take one of them to work in, such as “my open tab”. For the page in front, web_look is enough. For a new page use web_open.', inputSchema: { type: 'object', properties: { use: { type: 'integer', description: 'The number of the tab to work in.' } } } }
const OFF = 'The user chose the separate Claudius browser for websites, so their own tabs are out of reach. They can change that in the bar, under the three dots. Tell them, or use web_open.'
const DEAF = 'Your own browser does not let Claudius read its pages, so this opens in the Claudius browser.'
const FAST = { type: 'boolean', description: 'Only for games, web_program, drawing by hand, and holding a key or the mouse. Opens the page in a browser that Claudius runs itself, where the user may not be signed in.' }
const OPEN = 'Open a web address and read the page. It opens in the browser that the user uses every day, or in the separate Claudius browser if they chose that or there is no other way. Go straight to an address you know instead of clicking through.'
const BROWSER = /^(?:the |my )?(?:web ?)?(?:browser|google chrome|chrome|safari|firefox|microsoft edge|edge|brave(?: browser)?|vivaldi|opera|arc)$|^(?:com\.google\.chrome|com\.apple\.safari|org\.mozilla\.firefox|com\.microsoft\.edgemac|com\.brave\.browser|com\.vivaldi\.vivaldi|com\.operasoftware\.opera|company\.thebrowser\.browser)$|^(?:chrome|msedge|firefox|brave|vivaldi|opera|arc)\.exe$/i
// Which browser is meant, when one is named. “My browser” names none.
const KINDS = [[/chrome/i, 'Google Chrome'], [/safari/i, 'Safari'], [/firefox/i, 'Firefox'], [/edge/i, 'Microsoft Edge'], [/brave/i, 'Brave Browser'], [/vivaldi/i, 'Vivaldi'], [/opera/i, 'Opera'], [/\barc\b|thebrowser/i, 'Arc']], otherThan = (said, b) => { const k = KINDS.find(([k]) => k.test(said)); return k && !k[0].test(`${b.name} ${b.bundle_id}`) ? k[1] : null }
const LANE = { theirs: 'theirs', mine: 'fast', apart: 'separate' }, WEB = new Set(['web_open', 'web_look', 'web_act', 'web_program', 'watch_video', TABS.name])

export class Reach extends EventEmitter {
  constructor(options) {
    super()
    // where: the person's choice, theirs or separate. Without one, as in tests, websites stay in the separate browser.
    this.driver = options.driver; this.system = options.system ?? process.platform; this.windows = options.windows ?? helper; this.own = false; this.where = options.browser ?? (() => 'separate'); this.free = options.free ?? (() => false); this.everyday = options.everyday ?? everydayBrowser; this.ownPort = options.ownPort; this.ask = options.ask
    const { shows: wanted, draws } = options, shows = () => !!wanted?.() && !!draws?.(); this.pointer = new Pointer({ shows, speed: options.speed }); this.pointer.on('point', p => this.emit('point', p))
    options = { ...options, shows, pointer: this.pointer, covered: (...a) => this.marks.covered(...a), avoid: () => this.apart.pid, titled: same => this.apart.titled(same) }
    this.chrome = new OwnChrome(options.driver); this.chrome.on('state', s => this.emit('chrome', s))
    this.screen = new Screen(options); this.apart = new Web({ ...options, driver: new ClaudiusChrome(options.driver, { lasting: options.profile !== null }) }); this.mine = new Web({ ...options, driver: this.chrome, own: true }); this.theirs = new Theirs({ ...options, everyday: this.everyday })
    // Only with full access: otherwise the person is asked before any app is looked at.
    if (options.helper) this.screen.waker = new Waker({ make: options.helper, may: () => !!options.free?.(), browser: async () => this.where() === 'theirs' ? (await this.everyday())?.process() : null })
    this.marks = new Marks({ draws: () => false, ...options, screen: this.screen, web: { spots: m => this.web.spots(m) } })
    for (const part of [this.screen, this.apart, this.mine, this.theirs]) for (const e of ['using', 'doing', 'raised', 'loose']) part.on(e, x => this.emit(e, x))
    this.marks.on('marks', m => this.emit('marks', m)); this.lesson = new Lesson({ reach: this }); this.lesson.on('lesson', m => this.emit('lesson', m))
  }
  // The lane in use. A choice made for one page holds until the next one is opened, or until the person changes the setting.
  get usual() { return this.own && (this.chrome.joined || this.where() !== 'theirs') ? 'mine' : this.where() === 'theirs' && !this.alone ? 'theirs' : 'apart' }
  // If Chrome's own connection ends meanwhile, the work goes on in the same browser without it.
  get lane() { const l = this.at?.by === `${this.where()} ${this.own}` ? this.at.lane : this.usual; return l === 'mine' ? this.usual : l }
  get web() { return this[this.lane] }
  #take(lane, why = '') { const was = this.told; this.at = { lane, by: `${this.where()} ${this.own}` }; this.told = `${lane} ${why}`; if (was !== this.told) this.emit('lane', { lane: LANE[lane], why }) }
  // Where the next page opens, and why, if that is not the usual place.
  async #choose(fast) {
    if (this.usual === 'mine') return ['mine', '']; if (this.where() !== 'theirs') return ['apart', '']
    const b = await this.everyday(); this.alone = !b || !!b.only; if (this.alone) return ['apart', b ? 'On Windows a page in your own browser can only be opened, not worked in, so this opens in the Claudius browser.' : 'Your own browser was not found, so this opens in the Claudius browser.']
    // A browser whose pages could not be read a moment ago cannot be read now either. It is tried again later.
    if (this.deaf && Date.now() - this.deaf < 1800000) return ['apart', DEAF]
    return fast ? ['apart', 'This needs quick hands, such as a game or a drawing, so it opens in the Claudius browser.'] : ['theirs', '']
  }
  get separate() { return this.apart.driver }        // the browser in which helpers get tabs of their own, see core/jobs.mjs
  get tools() { return [...this.screen.tools, ...this.apart.tools.map(t => t.name === 'web_open' ? { ...t, description: OPEN, inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, fast: FAST } } } : t), TABS, this.marks.tool, ...this.lesson.tools] }
  // The app or browser in use right now, so the takeover watch knows what to look for.
  get active() { return this.theirs.active ?? this.mine.active ?? this.apart.active ?? this.screen.active }
  // Is Claudius using the real mouse or keyboard at this moment, for something that takes nothing else?
  get handling() { return !!this.screen.handling || this.theirs.handling }
  // In their own Chrome the person goes on using other windows. That is no reason to stop.
  async busyElsewhere() { if (this.theirs.active) return this.theirs.elsewhere(); if (!this.mine.active) return false; const p = await this.chrome.place(this.mine.tab); return !!p && !(p.front && p.showing) }
  // A new task begins: its window comes into view once. And it ends: the pointer goes away.
  wake(text = '') { return this.screen.wake(text) }
  begin() { clearTimeout(this.leaving); for (const p of [this.screen, this.apart, this.mine]) p.fresh = true; this.theirs.begin() }
  // A video it was watching is paused, and its page closes unless it is needed again soon.
  finish() { this.screen.giveBack(); this.pointer.rest(); this.emit('point', { gone: true }); this.still(); const v = this.screen.viewer; if (v.open) { clearTimeout(this.leaving); this.leaving = setTimeout(() => v.close(), 20000); this.leaving.unref() } }
  // Is something playing that Claudius put on: a video it watches, or one it plays for the person?
  async sounding() { return this.screen.viewer.playing || (this.screen.playing?.paused === false) || await this.web.media('playing') > 0 }
  // An order about what is playing, done at once. Gives what was done, and whether it was a video that
  // Claudius itself was watching. Null when there is nothing it could be about.
  async media(kind, { loud = false, sure = false } = {}) {
    const v = this.screen.viewer, say = { mute: 'The sound is off.', unmute: 'The sound is on.', halt: 'The video is paused.', play: 'The video is playing.', shut: 'The video is closed.' }[kind]
    if (v.open && !(kind === 'mute' && v.now.muted && loud)) { if (kind === 'shut') v.close(); else v.send(kind === 'halt' ? 'pause' : kind); return { did: say, watched: true } }
    const n = await this.web.media(kind); if (n) return { did: n > 1 ? say.replace('The video is', 'The videos are') : say, watched: this.watching }
    const p = this.screen.playing; if (p && await this.screen.remote(kind)) return { did: say, watched: true }
    // Anything else on this Mac: only its sound can be switched off from here.
    if ((kind === 'mute' && (loud || sure)) || (kind === 'unmute' && (this.silenced || sure))) { if (await this.quietMac(kind === 'mute')) { this.silenced = kind === 'mute'; return { did: kind === 'mute' ? `The sound of this ${this.system === 'win32' ? 'PC' : 'Mac'} is off. Say “turn the sound on” to hear it again.` : say, watched: false, mac: true } } }
    return null
  }
  // Something the person said to press: “skip the ad”, “close the pop-up”, “press not now”. Done at once, where it was
  // working last, by the same rules as every other step. Null when there is nothing it could mean, so that Claude decides.
  async quick(kind, how = {}) {
    for (const p of this.recent === this.screen ? [this.screen, this.web] : [this.web, this.screen]) { const r = await p.quick?.(kind, how).catch(() => null); if (r) return r }
    return kind === 'skip' ? this.screen.skipTheirs?.(how).catch(() => null) ?? null : null
  }
  // The task stands still: so does a video that is being watched for it. Music the person asked for plays on.
  still() { this.screen.viewer.send('pause'); this.screen.remote('halt').catch(() => {}) }
  async quietMac(on) { if (!['darwin', 'win32'].includes(this.system)) return false; if (process.env.CLAUDIUS_FRESH) { console.log(`(test) sound of the Mac ${on ? 'off' : 'on'}`); return true } if (this.system === 'win32') return (await this.windows.ask('volume', { mute: on })).ok === true; return new Promise(r => execFile('osascript', ['-e', `set volume output muted ${on}`], e => r(!e))) }
  // The volume of this Mac: to a number, or by so much. Null where it cannot be set from here.
  async volume({ to, by }) {
    if (this.system === 'win32') return this.#volume(to, by)
    if (this.system !== 'darwin') return null
    const n = to ?? `v + (${by})`, sound = to > 0 || by > 0 ? 'if n > 0 then set volume output muted false' : '', script = `set v to output volume of (get volume settings)\nif v is missing value then return "none"\nset n to ${n}\nif n > 100 then set n to 100\nif n < 0 then set n to 0\nset volume output volume n\n${sound}\nreturn n`
    if (process.env.CLAUDIUS_FRESH) { this.level = Math.min(100, Math.max(0, to ?? (this.level ?? 50) + by)); console.log(`(test) volume ${this.level}`) }
    const said = process.env.CLAUDIUS_FRESH ? this.level : await new Promise(r => execFile('osascript', ['-e', script], { timeout: 4000 }, (e, out) => r(e ? null : out.trim()))); if (said === null || said === '') return null
    if (said === 'none') return { did: 'The speakers in use have no volume that can be changed from the Mac. Use the buttons on them.' }
    if (sound) this.silenced = false; return { did: Number(said) ? `Volume ${said}%.` : 'The sound is all the way down.' }
  }
  // The same through the helper of Windows. What has no volume of its own there says so by not answering with a number.
  async #volume(to, by) {
    const fresh = !!process.env.CLAUDIUS_FRESH, now = to !== undefined || fresh ? null : await this.windows.ask('volume'); if (now && (!now.ok || !Number.isFinite(now.level))) return null
    const level = Math.min(100, Math.max(0, Math.round(to ?? (fresh ? this.level ?? 50 : now.level) + by))), louder = to > 0 || by > 0; if (fresh) { this.level = level; console.log(`(test) volume ${level}`) }
    else { const r = await this.windows.ask('volume', { level }); if (!r.ok) return null; if (louder && r.mute !== false) await this.windows.ask('volume', { mute: false }) }
    if (louder) this.silenced = false; return { did: level ? `Volume ${level}%.` : 'The sound is all the way down.' }
  }
  // An installed program of Windows by its name, by the same rules as on the Mac: one that is off limits is not opened from here.
  async #installed(what) {
    const q = plainName(what), r = q ? await this.windows.ask('apps', {}, 8000) : {}, all = r.ok ? (r.list ?? []).filter(a => a.name && (a.id || a.path)) : [], by = n => all.find(a => plainName(a.name) === n), a = by(q) ?? by(`google${q}`) ?? by(`microsoft${q}`) ?? by(`adobe${q}`); if (!a) return null
    const as = { name: a.name, bundle_id: a.id ?? a.path }, same = { name: a.name, bundle_id: a.path?.split(/[\\/]/).at(-1) ?? '' }; return [as, same].some(x => blockedReason(x) && !watchOnly(x)) ? { no: true } : { id: a.id, path: a.path, name: String(a.name).slice(0, 60) }
  }
  // Shows a window of a program that runs. Only for what the person asked to see.
  async #bring(pid) {
    const w = ((await this.driver.call('list_windows', { pid })).data?.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.bounds?.height > 120).sort((x, y) => (y.z_index ?? 0) - (x.z_index ?? 0))[0]
    return !!w && (await this.driver.call('bring_to_front', { pid, window_id: w.window_id })).ok === true
  }
  // Opens an app, or a well-known website, in front of the person. Null when it is not known, off limits or did not
  // work: then Claude decides. It only opens: nothing is read or pressed in an app here.
  // Their browser is always the one they use every day, also when the separate browser is the same program.
  async launch(what, hands, busy = () => {}, where = null) {
    const win = this.system === 'win32', app = win ? await this.#installed(what) : await this.screen.known(what), plainly = /^(?:(?:my|the) )?(?:web ?)?browser$/i.test(what); if (app?.no) return null
    if (app || plainly) {
      if (!win && this.system !== 'darwin') return null
      const b = plainly || /chrome|browser|edge|safari|firefox|brave|vivaldi|arc|opera/i.test(app.name) ? await this.everyday() : null; if (b && (plainly || app.id === b.bundle_id || win && !otherThan(app.name, b) && KINDS.some(([k]) => k.test(app.name)))) return await b.front(p => this.#bring(p)) ? { did: `${b.name} is open.` } : null
      if (!app) return null
      if (win) return process.env.CLAUDIUS_FRESH ? null : (await this.windows.ask('launch', app.id ? { app: app.id } : { path: app.path }, 8000)).ok ? { did: `${app.name} is open.` } : null
      return await new Promise(r => execFile('open', [...(process.env.CLAUDIUS_FRESH ? ['-g'] : []), ...(app.path ? [app.path] : ['-b', app.id])], { timeout: 8000 }, e => r(!e))) ? { did: `${app.name} is open.` } : null
    }
    const url = siteFor(what), host = url && new URL(url).host.replace(/^www\./, ''); if (!url) return null
    // In their own browser the address is handed over like a link in a mail. There is nothing to read, so it takes no time.
    if (!this.own && (where || this.where() === 'theirs')) {
      const b = await this.everyday(); if (b && !blockedSite(url, this.ownPort, true) && (!where || b.name.toLowerCase().includes(where.replace(/^microsoft /, '')))) return await b.open(url).then(() => { this.at = null; this.theirs.begin(); return { did: `${host} is open in your browser.` } }, () => null)
      if (where) return null
    }
    busy(); this.begin(); const r = await this.call('web_open', { url }, hands); this.finish(); return r.error ? null : { did: `${host} is open${this.own ? ' in your Chrome' : ' in the Claudius browser'}.` }
  }
  // “What does this page say?”: the page in front of the person goes along with their words, so that no look is needed. Null
  // when no website is in front, or when it may not be read yet.
  async tab() {
    if (this.where() !== 'theirs') return null; const t = await this.theirs.tab().catch(() => null); if (t) { this.#take('theirs'); this.recent = this.theirs } return t
  }
  // What the user points at while they talk. It may not hold them up: without a picture in time, their words go alone.
  under([x, y], free) { return Promise.race([this.screen.under(x, y, free), new Promise(r => setTimeout(r, 1800, null))]).catch(() => null) }
  // What was used without asking is not approved for later.
  forget() { for (const p of [this.screen, this.apart, this.mine, this.theirs]) { p.approved.clear(); p.embeds?.clear() } }
  useOwn(on) { if (on === this.own) return; this.own = on; this.marks.clear(); if (!on) { this.chrome.disconnect(); this.mine.forget() } }

  async call(name, args, hands) {
    if (!/watch/.test(name)) return this.#call(name, args, hands)
    clearTimeout(this.leaving); this.watching = true; try { return await this.#call(name, args, hands) } finally { this.watching = false }
  }
  #call(name, args, hands) {
    if (name === 'draw') return this.marks.call(args)
    if (['lesson', 'check'].includes(name)) return this.lesson.call(name, args, hands)
    if (name === 'watch_file') return this.apart.call(name, args, hands)
    if (WEB.has(name)) return this.#site(name, args, hands)
    if (!['open_app', 'look', 'act'].includes(name)) return this.screen.tools.some(t => t.name === name) ? this.screen.call(name, args, hands) : { error: `Unknown tool: ${name}` }
    return BROWSER.test(String(args.app ?? '').trim()) ? this.#asApp(name, hands, String(args.app).trim()) : (this.recent = this.screen).call(name, args, hands)
  }
  // “Open Chrome and go to the map” often begins with the app. A browser is worked in with the web tools, so it is opened and its
  // page is read with those. Nothing here is a refusal, or else Claude tells the person that it may not use their browser.
  async #asApp(name, hands, said) {
    const b = this.where() === 'theirs' ? await this.everyday() : null, epoch = hands.epoch; if (!b || b.only) return { error: 'Websites have tools of their own. Go on with web_open and an address: it opens in the Claudius browser.' }
    // Another browser than their usual one is only opened. Its pages cannot be worked in, and that is said, not passed over.
    const other = otherThan(said, b); if (other) {
      const only = `Websites are read and worked in only in ${b.name}, the browser that the user uses every day, not in ${other}.`; if (name !== 'open_app') return { error: `${only} Go on with web_open, which opens there, and tell the user so in one line.` }
      const a = await this.ask({ kind: 'app', title: `Let Claudius open ${other}?`, detail: 'It only opens it. It does not read or press anything there.' }); if (a !== 'yes' || !await hands.ready(epoch)) return { error: a === 'no' ? `The user does not want ${other} opened.` : 'The user stopped this or said something new.' }
      const r = await this.launch(other, hands).catch(() => null); return r ? { opened: other, note: `${only} If there is something to do on a website, open it with web_open, and tell the user in one line that it is in ${b.name}.` } : { error: `${other} did not open. It may not be installed. ${only}` }
    }
    if (name !== 'open_app') return { error: `Websites in ${b.name} have tools of their own, and you may use them: web_look reads the page in front, web_act works on it, web_open opens an address. Go on with those now.` }
    if (!await hands.ready(epoch)) return { error: 'The user stopped this or said something new.' }
    if (this.free()) { await b.front(p => this.#bring(p)); this.emit('raised') } if (this.usual !== 'mine') this.#take('theirs'); this.recent = this.web
    const seen = await this.web.call('web_look', {}, hands); return seen.error ? { opened: b.name, note: `${seen.error} Go on with web_open and an address.` } : { opened: b.name, note: 'This page is in front. Go on with web_open for another address, or with web_act on this page.', ...seen }
  }
  async #site(name, args, hands) {
    if (name === 'web_open') {
      const { fast, ...rest } = args, [lane, why] = await this.#choose(fast === true); this.#take(lane, why); this.recent = this.web
      const r = await this.web.call(name, rest, hands)
      // A browser whose pages cannot be read, although the page opened there. Then it is opened where it can be.
      if (r.unread) { this.deaf = Date.now(); this.#take('apart', DEAF); const a = await this.web.call(name, rest, hands); return a.error ? a : { ...a, opened: 'In the separate Claudius browser, because the page could not be read in the user’s own one, where it is open too. The user was told why.' } }
      return why && !r.error ? { ...r, opened: 'In the separate Claudius browser, in a window that the user can see. They may not be signed in there. The user was told why.' } : r
    }
    if (this.lane === 'theirs') { const b = await this.everyday(); if (!b || b.only) this.alone = true }
    this.recent = this.web
    if (name === TABS.name) { if (this.lane === 'apart') { if (this.usual === 'apart') return { error: OFF }; this.#take(this.usual) } return this.web.call(name, args, hands) }
    // Programs, and jumping through a video, need a browser that Claudius runs itself. The same page is opened there.
    if (this.lane === 'theirs' && (name === 'web_program' || (name === 'watch_video' && !args.live))) {
      const url = this.theirs.view?.url; if (!url) return { error: 'Open the page first, with web_open and fast: true.' }
      const r = await this.#site('web_open', { url, fast: true }, hands); if (r.error || name === 'web_program') return r.error ? r : { ...r, note: 'A program cannot run in the user’s own browser. The same page is open in the Claudius browser now, and nothing has run yet. Look with picture: true there, then send the program again.' }
      return { ...await this.web.call(name, args, hands), opened: r.opened }
    }
    return this.web.call(name, args, hands)
  }
  perform(step, ctx) { return (step.web ? this[step.web] : this.screen).perform(step, ctx) }
  async close() { this.screen.waker?.close(); this.marks.clear(); this.chrome.disconnect(); await Promise.race([this.apart.close(), new Promise(r => setTimeout(r, 2500))]); this.driver.close?.() }     // its browser first, then the driver
}
