// Apps, websites and drawings behind one set of hands. Websites run in the
// separate Claudius browser, or in the person's own Chrome if they switched that on.
import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { OwnChrome, ClaudiusChrome } from './chrome.mjs'
import { Marks } from './marks.mjs'
import { Pointer } from './pointer.mjs'
import { Screen } from './screen.mjs'
import { Web } from './web.mjs'
import { Waker } from './waker.mjs'
import { siteFor } from './words.mjs'

const TABS = { name: 'chrome_tabs', description: 'Only when the user has switched on “Use my own Chrome”: list the tabs they have open, or take one of them to work in, such as “this page” or “my open tab”. The one in front comes first. For a new page use web_open, which opens a separate window of their Chrome.', inputSchema: { type: 'object', properties: { use: { type: 'integer', description: 'The number of the tab to work in.' } } } }
const OFF = 'Working in the user’s own Chrome is switched off. They can switch it on in the bar: the three dots, then “Use my own Chrome”. Tell them, or use web_open in the separate Claudius browser.'

export class Reach extends EventEmitter {
  constructor(options) {
    super()
    this.driver = options.driver; this.own = false
    const { shows: wanted, draws } = options, shows = () => !!wanted?.() && !!draws?.(); this.pointer = new Pointer({ shows, speed: options.speed }); this.pointer.on('point', p => this.emit('point', p))
    options = { ...options, shows, pointer: this.pointer, covered: (...a) => this.marks.covered(...a), avoid: () => this.apart.pid, titled: same => this.apart.titled(same) }
    this.chrome = new OwnChrome(options.driver); this.chrome.on('state', s => this.emit('chrome', s))
    this.screen = new Screen(options); this.apart = new Web({ ...options, driver: new ClaudiusChrome(options.driver, { lasting: options.profile !== null }) }); this.mine = new Web({ ...options, driver: this.chrome, own: true })
    // Only with full access: otherwise the person is asked before any app is looked at.
    if (options.helper) this.screen.waker = new Waker({ make: options.helper, may: () => !!options.free?.() })
    this.marks = new Marks({ draws: () => false, ...options, screen: this.screen, web: { spots: m => this.web.spots(m) } })
    for (const part of [this.screen, this.apart, this.mine]) for (const e of ['using', 'doing', 'raised', 'loose']) part.on(e, x => this.emit(e, x))
    this.marks.on('marks', m => this.emit('marks', m))
  }
  get web() { return this.own ? this.mine : this.apart }
  get tools() { return [...this.screen.tools, ...this.apart.tools, TABS, this.marks.tool] }
  // The app or browser in use right now, so the takeover watch knows what to look for.
  get active() { return this.mine.active ?? this.apart.active ?? this.screen.active }
  // In their own Chrome the person goes on using other windows. That is no reason to stop.
  async busyElsewhere() { if (!this.mine.active) return false; const p = await this.chrome.place(this.mine.tab); return !!p && !(p.front && p.showing) }
  // A new task begins: its window comes into view once. And it ends: the pointer goes away.
  wake(text = '') { return this.screen.wake(text) }
  begin() { clearTimeout(this.leaving); for (const p of [this.screen, this.apart, this.mine]) p.fresh = true }
  // A video it was watching is paused, and its page closes unless it is needed again soon.
  finish() { this.pointer.rest(); this.emit('point', { gone: true }); this.still(); const v = this.screen.viewer; if (v.open) { clearTimeout(this.leaving); this.leaving = setTimeout(() => v.close(), 20000); this.leaving.unref() } }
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
    if ((kind === 'mute' && (loud || sure)) || (kind === 'unmute' && (this.silenced || sure))) { if (await this.quietMac(kind === 'mute')) { this.silenced = kind === 'mute'; return { did: kind === 'mute' ? 'The sound of this Mac is off. Say “turn the sound on” to hear it again.' : say, watched: false, mac: true } } }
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
  async quietMac(on) { if (process.platform !== 'darwin') return false; if (process.env.CLAUDIUS_FRESH) { console.log(`(test) sound of the Mac ${on ? 'off' : 'on'}`); return true } return new Promise(r => execFile('osascript', ['-e', `set volume output muted ${on}`], e => r(!e))) }
  // The volume of this Mac: to a number, or by so much. Null where it cannot be set from here.
  async volume({ to, by }) {
    if (process.platform !== 'darwin') return null
    const n = to ?? `v + (${by})`, sound = to > 0 || by > 0 ? 'if n > 0 then set volume output muted false' : '', script = `set v to output volume of (get volume settings)\nif v is missing value then return "none"\nset n to ${n}\nif n > 100 then set n to 100\nif n < 0 then set n to 0\nset volume output volume n\n${sound}\nreturn n`
    if (process.env.CLAUDIUS_FRESH) { this.level = Math.min(100, Math.max(0, to ?? (this.level ?? 50) + by)); console.log(`(test) volume ${this.level}`) }
    const said = process.env.CLAUDIUS_FRESH ? this.level : await new Promise(r => execFile('osascript', ['-e', script], { timeout: 4000 }, (e, out) => r(e ? null : out.trim()))); if (said === null || said === '') return null
    if (said === 'none') return { did: 'The speakers in use have no volume that can be changed from the Mac. Use the buttons on them.' }
    if (sound) this.silenced = false; return { did: Number(said) ? `Volume ${said}%.` : 'The sound is all the way down.' }
  }
  // Opens an app, or a well-known website, in front of the person. Null when it is not known, off limits or did not
  // work: then Claude decides. It only opens: nothing is read or pressed in an app here.
  async launch(what, hands, busy = () => {}) {
    const app = await this.screen.known(what); if (app?.no) return null
    if (app) { if (process.platform !== 'darwin') return null; return await new Promise(r => execFile('open', [...(process.env.CLAUDIUS_FRESH ? ['-g'] : []), ...(app.path ? [app.path] : ['-b', app.id])], { timeout: 8000 }, e => r(!e))) ? { did: `${app.name} is open.` } : null }
    const url = siteFor(what); if (!url) return null
    busy(); this.begin(); const r = await this.call('web_open', { url }, hands); this.finish(); return r.error ? null : { did: `${new URL(url).host.replace(/^www\./, '')} is open${this.own ? ' in your Chrome' : ' in the Claudius browser'}.` }
  }
  // What the user points at while they talk. It may not hold them up: without a picture in time, their words go alone.
  under([x, y], free) { return Promise.race([this.screen.under(x, y, free), new Promise(r => setTimeout(r, 1800, null))]).catch(() => null) }
  // What was used without asking is not approved for later.
  forget() { for (const p of [this.screen, this.apart, this.mine]) { p.approved.clear(); p.embeds?.clear() } }
  useOwn(on) { if (on === this.own) return; this.own = on; this.marks.clear(); if (!on) { this.chrome.disconnect(); this.mine.forget() } }

  async call(name, args, hands) {
    if (!/watch/.test(name)) return this.#call(name, args, hands)
    clearTimeout(this.leaving); this.watching = true; try { return await this.#call(name, args, hands) } finally { this.watching = false }
  }
  #call(name, args, hands) {
    if (name === 'draw') return this.marks.call(args)
    if (name === TABS.name) return this.own ? this.mine.call(name, args, hands) : { error: OFF }
    if (name === 'watch_file') return this.apart.call(name, args, hands)
    const part = [this.web, this.screen].find(p => p.tools.some(t => t.name === name)); if (['web_open', 'web_look', 'web_act', 'web_program', 'watch_video', 'open_app', 'look', 'act'].includes(name)) this.recent = part
    return part?.call(name, args, hands) ?? { error: `Unknown tool: ${name}` }
  }
  perform(step, ctx) { return (step.web ? this[step.web] : this.screen).perform(step, ctx) }
  async close() { this.screen.waker?.close(); this.marks.clear(); this.chrome.disconnect(); await Promise.race([this.apart.close(), new Promise(r => setTimeout(r, 2500))]); this.driver.close?.() }     // its browser first, then the driver
}
