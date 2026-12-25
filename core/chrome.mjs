// Talks to Chrome directly, which is much quicker than going through the screen
// driver. There are two kinds. ClaudiusChrome is a separate browser with its own
// profile, started here and reached through a private pipe that no other program
// can use. OwnChrome is the person's own Chrome, through the connection Chrome
// itself offers: the person switches it on inside Chrome, and Chrome asks them
// again whenever Claudius connects. Claudius never presses either of those.
import { execFile, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { helper } from './os/win.mjs'
import { home } from './place.mjs'

const run = promisify(execFile)
const HOME = { darwin: ['Library', 'Application Support', 'Google', 'Chrome'], win32: ['AppData', 'Local', 'Google', 'Chrome', 'User Data'] }[process.platform] ?? ['.config', 'google-chrome']
export const SETTING = 'chrome://inspect/#remote-debugging'
// The only commands the web tools need. Cookies, downloads, other tabs and settings are not among them.
const ALLOWED = new Set(['Accessibility.getFullAXTree', 'Accessibility.getPartialAXTree', 'DOM.describeNode', 'DOM.focus', 'DOM.getContentQuads', 'DOM.getNodeForLocation', 'DOM.resolveNode', 'DOM.scrollIntoViewIfNeeded', 'Input.dispatchKeyEvent', 'Input.dispatchMouseEvent', 'Input.insertText',
  'Page.captureScreenshot', 'Page.getFrameTree', 'Page.getLayoutMetrics', 'Page.getNavigationHistory', 'Page.handleJavaScriptDialog', 'Page.navigate', 'Page.navigateToHistoryEntry', 'Runtime.callFunctionOn', 'Runtime.evaluate'])

// In the tabs of a helper nothing is heard: the person did not ask for a sound, and would not know where it comes from.
const SILENT = `(()=>{if(window.__still)return;Object.defineProperty(window,'__still',{value:1});const p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){this.muted=true;return p.apply(this,arguments)};for(const e of ['play','volumechange'])document.addEventListener(e,v=>{if(v.target&&v.target.muted===false)v.target.muted=true},true)})()`

class Chrome extends EventEmitter {
  #next = 1
  #waiting = new Map()        // command number -> { done, session }
  #all = new Map()            // every tab Chrome told about -> its title, address and opener
  #used = new Map()           // the tabs Claudius works in -> { session, epoch, dialog, made, owner }. owner: the lease of a helper, or null for the main task
  #making = 0                 // windows that were asked for and that Chrome has not named yet
  #wire = null                // { send, close } once connected
  state = 'off'; whole = false        // whole: every tab in this browser is Claudius's

  constructor(driver) { super(); this.driver = driver }
  get joined() { return !!this.#wire }
  say(state) { if (state !== this.state) { this.state = state; this.emit('state', state) } }

  // Connects, or says what the person has to do. One attempt at a time.
  connect(...how) { if (this.ending) return this.ending.then(() => this.connect(...how)); return this.joined ? Promise.resolve(null) : this.trying ??= this.join(...how).finally(() => { this.trying = null }) }
  async attach(wire, pid) {
    this.#wire = wire; this.pid = pid
    const r = await this.#send('Target.setDiscoverTargets', { discover: true }); if (r.error) { this.disconnect(); return false }
    this.say('on'); return true
  }
  // Connects to a Chrome that is already running.
  async link({ address, pid }, patience) {
    const socket = this.socket = new WebSocket(address)
    const opened = await new Promise(r => { socket.onopen = () => r(true); socket.onerror = socket.onclose = () => r(false); setTimeout(() => r(false), patience).unref() })
    if (!opened || this.socket !== socket) { socket.onopen = null; socket.close(); if (this.socket === socket) this.socket = null; return false }
    socket.onmessage = m => this.heard(JSON.parse(m.data)); socket.onerror = null
    socket.onclose = () => { if (this.socket === socket) { this.socket = null; this.disconnect('closed') } }
    return this.attach({ send: t => socket.send(t), close: () => { socket.onclose = null; if (this.socket === socket) this.socket = null; socket.close() } }, pid)
  }
  disconnect(state = 'off') {
    const w = this.#wire; this.#wire = null; w?.close()
    for (const w of this.#waiting.values()) w.done({ error: { message: 'Chrome was closed or the connection ended.' } })
    this.#waiting.clear(); this.#all.clear(); this.#used.clear(); this.say(state)
  }

  #send(method, params = {}, session) {
    return new Promise(resolve => {
      if (!this.joined) return resolve({ error: { message: 'Chrome is not connected.' } })
      const id = this.#next++, timer = setTimeout(() => { this.#waiting.delete(id); resolve({ error: { message: 'Chrome did not answer in time.' } }) }, 20000)
      this.#waiting.set(id, { session, done: r => { clearTimeout(timer); resolve(r) } })
      this.#wire.send(JSON.stringify({ id, method, params, ...(session && { sessionId: session }) }))
    })
  }
  heard({ id, result, error, method, params, sessionId }) {
    if (id) { const w = this.#waiting.get(id); this.#waiting.delete(id); return w?.done({ result, error }) }
    if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
      const t = params.targetInfo; if (t.type !== 'page') return
      this.#all.set(t.targetId, t)
      // Opened by a page it works in, and so it belongs to whoever has that page. While a window is being made, it is not known yet
      // whose a new one is, and until then nobody gets to see it (owner undefined).
      const from = this.#used.get(t.openerId); if (method === 'Target.targetCreated' && (this.whole || from) && !this.#used.has(t.targetId)) this.#used.set(t.targetId, { made: true, owner: from ? from.owner : this.#making ? undefined : null })
    }
    if (method === 'Target.targetDestroyed') { this.#all.delete(params.targetId); this.#used.delete(params.targetId) }
    const [tab, mine] = (sessionId && [...this.#used].find(([, u]) => u.session === sessionId)) || []; if (!mine) return
    if (method === 'Page.frameNavigated' && !params.frame.parentId) { mine.epoch++; mine.going = false }
    // Chrome says that a page is about to change before it does.
    if (params?.frameId === tab) {
      if ((method === 'Page.frameRequestedNavigation' && params.disposition === 'currentTab') || (method === 'Page.frameStartedNavigating' && !/same/i.test(params.navigationType ?? ''))) mine.going = true
      if (method === 'Page.frameStoppedLoading' || method === 'Page.downloadWillBegin') mine.going = false
    }
    if (method === 'Page.javascriptDialogOpening') {
      mine.dialog = { kind: params.type, message: params.message }
      for (const [n, w] of this.#waiting) if (w.session === sessionId) { this.#waiting.delete(n); w.done({ dialog: true }) }      // the page is frozen until it is answered
    }
    if (method === 'Page.javascriptDialogClosed') mine.dialog = null
  }

  async #enter(id) {
    const u = this.#used.get(id); if (!u) return null
    if (!u.session) u.entering ??= (async () => {
      const r = await this.#send('Target.attachToTarget', { targetId: id, flatten: true }); if (!r.result) return
      Object.assign(u, { session: r.result.sessionId, epoch: 1, dialog: null }); await this.#send('Page.enable', {}, u.session)
      await this.#send('Emulation.setFocusEmulationEnabled', { enabled: true }, u.session)      // so the page keeps working while the person uses another window
      if (u.owner) { await this.#send('Page.addScriptToEvaluateOnNewDocument', { source: SILENT }, u.session); await this.#send('Runtime.evaluate', { expression: SILENT }, u.session) }
    })()
    await u.entering; return u.session ? u : null
  }

  // A place to work in. The separate browser gets a window. In the person's own Chrome it is a new tab beside theirs, as when
  // they open one themselves, and their tabs stay as they are.
  async window(owner = null) {
    this.#making++; const r = await this.#send('Target.createTarget', { url: 'about:blank', newWindow: this.whole, background: true }).finally(() => { this.#making-- }), id = r.result?.targetId
    if (id) { const u = this.#used.get(id); if (u) u.owner = owner; else this.#used.set(id, { made: true, owner }) }
    if (!this.#making) for (const u of this.#used.values()) if (u.owner === undefined) u.owner = null
    return id ?? null
  }
  // The same browser for a helper: with tabs of its own, and those that its pages open. It sees no other tab, nobody else sees
  // its tabs, and it cannot reach the screen through this. Its windows stay where they are, behind, and make no sound.
  lease() {
    const me = {}, chrome = this
    return { get joined() { return chrome.joined }, get pid() { return chrome.pid }, connect: () => chrome.connect(), window: () => chrome.window(me), going: id => chrome.going(id), made: id => chrome.#used.get(id)?.owner === me && chrome.made(id),
      use() {}, tabs: async () => [], place: async () => null, show: async () => ({}),
      call: async (name, args) => name === 'end_session' ? (await chrome.#release(me), { ok: true, data: {}, text: '' }) : ['get_browser_state', 'browser_cdp'].includes(name) ? chrome.call(name, args, me) : { ok: false, data: {}, text: 'A helper has no hands on the screen.' } }
  }
  // A helper is done: its tabs close. When nobody has a page open any more, the separate browser closes too, after a moment.
  async #release(owner) {
    const ids = [...this.#used].filter(([, u]) => u.owner === owner).map(([id]) => id); await Promise.all(ids.map(id => this.#send('Target.closeTarget', { targetId: id })))
    if (!this.whole || !ids.length) return; clearTimeout(this.emptying)
    this.emptying = setTimeout(() => { if (this.joined && !this.#making && !this.#all.size) this.ending ??= Promise.resolve(this.end()).finally(() => { this.ending = null }) }, 5000); this.emptying.unref()
  }
  going(id) { return !!this.#used.get(id)?.going }
  made(id) { return !!this.#used.get(id)?.made }
  use(id) { if (this.#all.has(id) && !this.#used.has(id)) this.#used.set(id, { made: false, owner: null }) }
  show(id) { return this.#send('Target.activateTarget', { targetId: id }) }

  // Chrome tells about new titles late, so ask for them when they matter.
  async #refresh() { for (const t of (await this.#send('Target.getTargets')).result?.targetInfos ?? []) if (t.type === 'page') this.#all.set(t.targetId, t) }

  // The Mac window a tab is in. It is found by its position, because Chrome and macOS number windows differently.
  async place(id, fresh = true) {
    if (fresh) await this.#refresh(); const b = (await this.#send('Browser.getWindowForTarget', { targetId: id })).result?.bounds; if (!b || !this.pid) return null
    const all = ((await this.driver.call('list_windows', { pid: this.pid })).data.windows ?? []).filter(w => (w.layer ?? 0) === 0 && w.bounds?.height > 120).sort((x, y) => (y.z_index ?? 0) - (x.z_index ?? 0))
    const near = (x, y) => Math.abs(x - y) <= 2, w = all.find(w => near(w.bounds.x, b.left) && near(w.bounds.y, b.top) && near(w.bounds.width, b.width) && near(w.bounds.height, b.height))
    return w ? { window: w, front: w === all[0], showing: !w.title || String(w.title).startsWith(String(this.#all.get(id)?.title ?? '').slice(0, 40)) } : null
  }

  // Every ordinary tab the person has open, except in private windows.
  async tabs() {
    await this.#refresh()
    const list = [...this.#all.values()].filter(t => /^https?:/.test(t.url)), spots = this.pid ? await Promise.all(list.map(t => this.place(t.targetId, false))) : []
    return list.map((t, i) => ({ id: t.targetId, title: t.title, url: t.url, front: !!(spots[i]?.front && spots[i].showing), secret: /incognito|private/i.test(String(spots[i]?.window.title ?? '').replace(t.title, '')) })).filter(t => !t.secret)
  }

  quit() { return this.#send('Browser.close') }
  end() { this.disconnect() }

  async call(name, args = {}, owner = null) {
    if (name === 'get_browser_state') await this.#refresh()
    if (name === 'get_browser_state') return { ok: this.joined, data: { tabs: [...this.#used].filter(([id, u]) => u.owner === owner && this.#all.has(id)).map(([id]) => id).map(id => ({ tab_id: id, title: this.#all.get(id).title, url: this.#all.get(id).url })) }, text: '' }
    if (name === 'end_session') { await this.end(); return { ok: true, data: {}, text: '' } }
    if (name !== 'browser_cdp') return this.driver.call(name, args)
    if (!ALLOWED.has(args.method)) return { ok: false, data: {}, text: `${args.method} is not allowed.` }
    const u = this.#used.get(args.tab_id)?.owner === owner ? await this.#enter(args.tab_id) : null; if (!u) return { ok: false, data: {}, text: 'That tab is closed.' }
    const frozen = () => ({ ok: false, text: '', data: { status: 'refused', refusal: { message: 'The page shows a message.', detail: { dialog: { ...u.dialog } } }, nav_epoch: u.epoch } })
    if (u.dialog && args.method !== 'Page.handleJavaScriptDialog') return frozen()
    const r = await this.#send(args.method, args.params, u.session); if (r.dialog) return frozen()
    if (args.method === 'Page.handleJavaScriptDialog' && r.result) u.dialog = null
    return r.error ? { ok: false, data: { nav_epoch: u.epoch }, text: r.error.message } : { ok: true, data: { result: r.result, nav_epoch: u.epoch }, text: '' }
  }
}

// Where a running Chrome says it can be reached. Null when it is closed or does not offer it.
export async function door(dir, { system = process.platform, windows = helper } = {}) {
  let port, where; try { [port, where] = readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').trim().split('\n') } catch { return null }
  if (!/^\d+$/.test(port) || !/^\/devtools\/browser\/[\w-]+$/.test(where ?? '')) return null
  // The file can be left over from last time, so check that a Chrome is really there. On Windows the helper knows who listens at the
  // port. When it cannot say, nothing is connected: it could be any program.
  if (system === 'win32') { const r = await windows.ask('port', { port: Number(port) }); return r.ok && r.pid && /^chrome\.exe$/i.test(r.exe ?? '') ? { address: `ws://127.0.0.1:${port}${where}`, pid: r.pid } : null }
  const ask = (...a) => run(...a).then(r => r.stdout, e => e.stdout ?? ''), all = (await ask('pgrep', ['-x', 'Google Chrome'])).trim().split(/\s+/).join(',')
  const pid = all && Number(/^p(\d+)$/m.exec(await ask('lsof', ['-w', '-nP', '-a', '-p', all, `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp']))?.[1]); if (!pid) return null
  return { address: `ws://127.0.0.1:${port}${where}`, pid }
}

export class OwnChrome extends Chrome {
  async join(patience = 90000) {
    const found = await door(process.env.CLAUDIUS_CHROME_DIR ?? path.join(os.homedir(), ...HOME))
    if (!found) { this.say('setup'); return `Chrome is closed, or its remote debugging is off. The user has to switch it on: in Chrome, open ${SETTING} and tick “Allow remote debugging for this browser instance”. The steps are also in Claudius’s bar, under the three dots.` }
    this.say('asking'); if (await this.link(found, patience)) return null
    if (this.state === 'asking') this.say('refused')
    return 'Chrome did not let Claudius in. When it connects, Chrome shows its own question, and the user has to press Allow there.'
  }
}

// Where Chrome is installed, for the separate browser. Every Windows has Edge, which is built from the same parts, so that one serves when Chrome is missing.
export function program({ system = process.platform, env = process.env, there = existsSync } = {}) {
  if (system === 'win32') { const of = (...p) => [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map(d => path.win32.join(d, ...p)); return [...of('Google', 'Chrome', 'Application', 'chrome.exe'), ...of('Microsoft', 'Edge', 'Application', 'msedge.exe')].find(f => there(f)) }
  const places = system === 'darwin' ? ['/Applications', path.join(os.homedir(), 'Applications')].map(d => path.join(d, 'Google Chrome.app/Contents/MacOS/Google Chrome'))
    : ['/usr/bin/google-chrome', '/opt/google/chrome/chrome']
  return places.find(f => there(f))
}
// Its profile. Sign-ins made in earlier versions are in the folder the driver used.
function folder() { const old = path.join(os.homedir(), 'Library/Application Support/CuaDriver/BrowserProfiles/quickhand'); return process.platform === 'darwin' && existsSync(old) ? old : path.join(home, 'browser') }

// The numbers of the browsers that were started here. It can be the same program as the person's own, and must never be taken for that.
export const ownBrowsers = new Set()
export class ClaudiusChrome extends Chrome {
  whole = true
  constructor(driver, { lasting = true } = {}) { super(driver); this.lasting = lasting }       // not lasting: an empty profile that is thrown away afterwards
  async join() {
    const app = program(); if (!app) return process.platform === 'win32' ? 'Neither Google Chrome nor Microsoft Edge was found, so websites cannot be opened. Tell the user.' : 'Google Chrome is not installed, so websites cannot be opened. Tell the user.'
    const dir = this.dir = this.lasting ? folder() : mkdtempSync(path.join(os.tmpdir(), 'qh-web-')); mkdirSync(dir, { recursive: true, mode: 0o700 })
    // The browser of an earlier version may still be open. Go on in that one, so that its pages are not lost. Its command
    // line must name this very folder, because the port in an old file could by now belong to the person's own Chrome.
    const left = this.lasting && process.platform !== 'win32' ? await door(dir) : null
    if (left && (await run('ps', ['-ww', '-o', 'args=', '-p', String(left.pid)]).catch(() => ({ stdout: '' }))).stdout.includes(`--user-data-dir=${dir} `) && await this.link(left, 4000)) return null
    const child = this.child = spawn(app, [`--user-data-dir=${dir}`, '--remote-debugging-pipe', '--no-startup-window', '--no-first-run', '--no-default-browser-check', '--disable-default-apps', '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--use-mock-keychain', ...(process.env.CLAUDIUS_HIDDEN ? ['--headless=new', '--mute-audio', '--window-size=1280,900'] : [])], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })        // hidden: only for tests
    if (child.pid) { ownBrowsers.add(child.pid); child.once('exit', () => ownBrowsers.delete(child.pid)) }
    const gone = new Promise(r => { child.once('exit', () => r(false)); child.once('error', () => r(false)) }); this.gone = gone
    child.stdio[3].on('error', () => {}); child.stdio[4].on('error', () => {})
    let rest = ''; child.stdio[4].setEncoding('utf8').on('data', t => { const all = (rest + t).split('\0'); rest = all.pop(); for (const m of all) this.heard(JSON.parse(m)) })
    gone.then(() => { if (this.child === child) { this.child = null; this.disconnect('closed') } })
    const ok = await Promise.race([this.attach({ send: t => child.stdio[3].write(t + '\0'), close: () => {} }, child.pid), gone])
    if (!ok) { const up = child.pid && child.exitCode === null; child.kill(); ownBrowsers.delete(child.pid); return process.platform === 'win32' && up ? 'The Claudius browser started, but it did not answer through its private connection, so it was closed again. Trying once more will not help. Tell the user, and that websites can open in their own browser instead (Settings, Access).' : 'The Claudius browser did not start. Another copy of Claudius may be using it. Ask the user to close the other one.' }
    return null
  }
  // Closes properly, so that sign-ins are kept.
  async end() {
    const child = this.child, pid = this.pid
    if (!child) {           // one taken over from an earlier version
      if (this.joined) { this.quit(); for (const end = Date.now() + 3000; Date.now() < end; await new Promise(r => setTimeout(r, 40))) try { process.kill(pid, 0) } catch { break } }
      return this.disconnect()
    }
    this.quit(); await Promise.race([this.gone, new Promise(r => setTimeout(r, 2000))]); if (child.exitCode === null) child.kill()
    this.child = null; this.disconnect(); if (!this.lasting && this.dir) for (let i = 0; i < 5; i++) try { rmSync(this.dir, { recursive: true, force: true }); break } catch { await new Promise(r => setTimeout(r, 200)) }
  }
}
