// The screen driver for Windows has the same tools as the one for the Mac, but it speaks a little differently. This stands between:
// what goes out is put the way version 0.85.0 for Windows takes it, and what comes back gets the names that the rest of Claudius
// knows. What must never be sent there is refused here, whoever asks for it. Nothing here touches the system.
import path from 'node:path'
import { plainKeys } from '../guard.mjs'
import { held, realKeys } from './winkeys.mjs'

// What Windows calls a control, and what the same thing is called on a Mac.
const ROLES = { button: 'AXButton', splitbutton: 'AXButton', checkbox: 'AXCheckBox', radiobutton: 'AXRadioButton', combobox: 'AXComboBox', edit: 'AXTextField', document: 'AXTextArea', text: 'AXStaticText', hyperlink: 'AXLink', image: 'AXImage',
  list: 'AXList', listitem: 'AXRow', datagrid: 'AXTable', table: 'AXTable', dataitem: 'AXCell', tree: 'AXOutline', treeitem: 'AXTreeItem', header: 'AXGroup', headeritem: 'AXButton', menu: 'AXMenu', menubar: 'AXMenuBar', menuitem: 'AXMenuItem',
  tab: 'AXTabGroup', tabitem: 'AXTab', slider: 'AXSlider', spinner: 'AXIncrementor', progressbar: 'AXProgressIndicator', scrollbar: 'AXScrollBar', thumb: 'AXValueIndicator', toolbar: 'AXToolbar', statusbar: 'AXGroup', titlebar: 'AXGroup', appbar: 'AXToolbar',
  pane: 'AXGroup', group: 'AXGroup', custom: 'AXGroup', calendar: 'AXGroup', semanticzoom: 'AXGroup', separator: 'AXSplitter', tooltip: 'AXStaticText', window: 'AXWindow' }
const DOES = { invoke: 'AXPress', toggle: 'AXPress', expand: 'AXPress', select: 'AXPick' }, URL_ONLY = /^(?:https?|file|about|data|blob|chrome|edge|app):\S*$/i
export const macRole = e => {
  const r = String(e.role ?? ''), low = r.toLowerCase(); if (/^AX/.test(r)) return r
  if (low === 'document' && (e.in_web_content || e.automation_id === 'RootWebArea')) return 'AXWebArea'
  if (low === 'custom' && e.label && (e.actions ?? []).some(a => a === 'invoke' || a === 'toggle')) return 'AXButton'
  return ROLES[low] ?? (r ? `AX${r}` : 'AXUnknown')
}
export function control(e) {
  const role = macRole(e), out = { ...e, role, ...(e.actions && { actions: e.actions.map(a => DOES[a] ?? a) }) }
  if (e.is_password) { out.subrole = 'AXSecureTextField'; delete out.value }
  if ((role === 'AXWebArea' || role === 'AXLink') && !e.url && URL_ONLY.test(String(e.value ?? ''))) out.url = e.value
  return out
}

const base = p => path.win32.basename(String(p ?? '')).toLowerCase(), bare = s => String(s ?? '').replace(/\.exe$/i, '')
const BREAK = /[\r\n\v\f\u0085\u2028\u2029]/, LONG = 200
const NO_BREAK = 'Nothing was typed: with a line break in it the text could be sent off half written. Give the field itself, by its name or number, or write each line as a step of its own.'
const NO_LONG = `Nothing was typed: more than ${LONG} letters go only into a field that is given by its name or number.`
const MAYBE = /effect is unknown|may have been (?:applied|written|sent)|no fallback input was sent/i
const UNKNOWN = 'It is not known whether this step was done. Look first, and repeat it only if it was not done.'
// From the process number to the name that Claudius knows the program by. Every driver and the watch for the person's own clicks use the same.
const ids = new Map()
export const idOf = (pid, exe = '') => ids.get(pid) ?? base(exe)

export class Dialect {
  #kept = null; #odd = new Set(); #asked = new Set()
  apps = new Map(); #listed = new Map(); #edges = new Map(); #shots = new Map(); #fields = new Set(); #desk = 0
  forget() { this.#shots.clear(); this.#fields.clear(); this.#desk = 0 }        // a new driver knows none of it

  // { args } to send, or { no } with the reason why nothing is sent.
  out(name, args) {
    if (name === 'run_steps') {
      const steps = []; for (const s of args.steps) { const r = this.#one(s.tool, { ...s.args }, { pid: args.pid, window_id: args.window_id, front: (s.args?.delivery_mode ?? args.delivery_mode) === 'foreground' }); if (r.no) return r; steps.push({ ...s, args: r.args }) }
      return { args: { ...args, steps } }
    }
    return this.#one(name, { ...args }, { pid: args.pid, window_id: args.window_id, front: args.delivery_mode === 'foreground' })
  }
  #one(name, a, { window_id, front }) {
    for (const k of ['screenshot_format', 'screenshot_quality', 'post_action_wait']) delete a[k]
    if (name === 'list_windows') delete a.app        // Windows goes by another name there, so the list is narrowed down afterwards
    if (name === 'get_desktop_state' && !a.screenshot_out_file) a.max_image_dimension = 0        // the places pressed with the real pointer are taken from this one, so it must not be a smaller copy
    if (name === 'launch_app') return this.#launch(a)
    if (name === 'press_key' || name === 'hotkey') {
      const r = realKeys(plainKeys([...(a.modifiers ?? []), ...(a.keys ?? [a.key])])); if (r.wrong) return { no: r.wrong }
      delete a.key; delete a.keys; delete a.modifiers; if (name === 'hotkey') { if (r.keys.length < 2) return { no: 'A shortcut needs a second key.' }; a.keys = r.keys } else { a.key = r.keys.at(-1); if (r.keys.length > 1) a.modifiers = r.keys.slice(0, -1) }
    }
    if (a.modifier) { const m = [a.modifier].flat().map(held); if (m.some(x => !x)) return { no: 'Only shift, ctrl and alt can be held during a step.' }; a.modifier = m }
    if (name === 'type_text') {
      const text = String(a.text ?? ''), field = a.element_token && this.#fields.has(a.element_token)
      if (BREAK.test(text) && (front || !field)) return { no: NO_BREAK }
      if (text.length > LONG && (front || !a.element_token)) return { no: NO_LONG }
    }
    if (name === 'move_cursor') {        // only the real pointer exists there. So the way behind it is said to be closed, and Screen takes the one in front, with its own checks
      if (a.scope !== 'desktop') return { no: 'background_unavailable: there is no pointing in the background here' }
      delete a.delivery_mode; delete a.target
    }
    if (a.target?.kind === 'desktop') { delete a.target; a.scope = 'desktop' }
    if (a.scope === 'desktop' && a.x !== undefined && this.#desk !== 1) return { no: 'Nothing was sent: there is no picture of the whole screen in its full size.' }
    // Points are counted there in the latest picture of the window, whatever size that had. Ours are counted in the window.
    const space = a.coordinate_space; delete a.coordinate_space
    if (a.scope !== 'desktop' && (a.x !== undefined || a.from_x !== undefined)) {
      const id = a.window_id ?? window_id, s = this.#shots.get(id), w = space?.width ?? s?.w, h = space?.height ?? s?.h, fits = e => !!s && Math.abs(s.w + e.w - w) <= 1.5 && Math.abs(s.h + e.h - h) <= 1.5
      const edge = [{ x: 0, y: 0, w: 0, h: 0 }, this.#edges.get(id)].find(e => e && fits(e)); if (!edge) return { no: 'Nothing was sent: there is no screenshot of this window as it is now.' }
      for (const k of ['x', 'from_x', 'to_x']) if (a[k] !== undefined) a[k] = (a[k] + edge.x) * s.kx
      for (const k of ['y', 'from_y', 'to_y']) if (a[k] !== undefined) a[k] = (a[k] + edge.y) * s.ky
    }
    return { args: a }
  }
  #launch({ bundle_id, urls }) {
    const app = this.apps.get(String(bundle_id ?? '').toLowerCase()), at = String(app?.launch_path ?? ''), files = urls ?? []; if (!at) return { no: 'This app cannot be opened from here. Ask the user to open it.' }
    const store = /^shell:appsFolder\\(.+)$/i.exec(at)?.[1]; if (store) return files.length ? { no: 'This app cannot be told which file to open. Open the app, and then the file in it.' } : { args: { aumid: store } }
    return { args: { path: at, ...(files.length && { additional_arguments: files }) } }
  }

  // ask: one more question to the driver, for what it does not say by itself. Gives the data, or null.
  async back(name, args, r, ask) {
    const { data } = r
    const bad = name === 'run_steps' ? data.steps?.find(s => s.ok === false) : null
    if (!r.ok || bad) {
      const all = `${r.text} ${bad ? JSON.stringify(bad) : ''} ${data.code ?? ''}`; if (MAYBE.test(all)) return { ...r, ok: false, text: UNKNOWN, unknown: true }
      const code = /"code"\s*:\s*"(\w+)"/.exec(all)?.[1] ?? data.code; if (code && !r.text.includes(code)) r.text += ` (${code})`
      if (/not in (?:the UIA )?cache|No cached UIA state/i.test(all)) r.text += ' (stale)'
      if (!r.ok) return r
    }
    if (name === 'get_desktop_state') this.#desk = data.screen_width ? data.screenshot_width / data.screen_width : 0
    if (name === 'get_window_state') this.#window(args, data)
    if (name === 'list_apps') { const w = await ask('list_windows', {}); data.apps = this.#known(data, w?.windows ?? null); if (data.apps.length) this.#kept = new Map(data.apps.map(a => [a.bundle_id, a])) }
    if (name === 'list_windows') {
      const all = data.windows ?? []; if (args.app) {
        const id = String(args.app).toLowerCase(), mine = () => all.filter(w => ids.get(w.pid) === id || base(w.app_name) === id || `${base(w.app_name)}.exe` === id); let list = mine()
        // An app from the Store says only while it runs which program it is.
        // Asked once for each program that nobody knows yet.
        const new_ = all.filter(w => !ids.has(w.pid) && !this.#asked.has(w.pid)); if (!list.length && new_.length) { for (const w of new_) this.#asked.add(w.pid); if (this.#asked.size > 2000) this.#asked.clear(); const a = await ask('list_apps', {}); if (a) { this.#known(a, all); list = mine() } } data.windows = list
      }
      if (this.#listed.size > 500) { this.#listed.clear(); this.#edges.clear() }
      for (const w of data.windows ?? []) { w.app_name = bare(w.app_name); if (!w.bounds) continue; this.#listed.set(w.window_id, w.bounds); const e = this.#edges.get(w.window_id); if (e) w.bounds = { x: w.bounds.x - e.x, y: w.bounds.y - e.y, width: w.bounds.width - e.w, height: w.bounds.height - e.h } }
    }
    return r
  }
  #window(args, data) {
    // A window can be listed with the unseen rim that Windows puts around it, while its picture and the places in it begin at what is
    // seen. That small difference is remembered, so that every place counts from the same corner.
    const b = data.window_bounds, l = this.#listed.get(args.window_id); if (b && l) { const e = { x: l.x - b.x, y: l.y - b.y, w: l.width - b.width, h: l.height - b.height }, all = Object.values(e).map(Math.abs); if (all.every(n => n < 0.5)) this.#edges.delete(args.window_id); else if (all[0] <= 24 && all[1] <= 24 && e.w >= 0 && e.w <= 48 && e.h >= 0 && e.h <= 48 && all[2] >= all[0]) this.#edges.set(args.window_id, e) }
    if (args.include_screenshot && args.window_id) { if (data.screenshot_width && b?.width) this.#shots.set(args.window_id, { w: b.width, h: b.height, kx: data.screenshot_width / b.width, ky: data.screenshot_height / b.height }); else this.#shots.delete(args.window_id); if (this.#shots.size > 200) this.#shots.delete(this.#shots.keys().next().value) }
    if (this.#fields.size > 20000) this.#fields.clear()
    for (const e of data.elements ?? []) if (e.element_token && e.actions?.includes('set_value') && !e.is_password) this.#fields.add(e.element_token)
    const all = data.elements ?? [], kinds = new Set(all.map(e => String(e.role).toLowerCase()))
    // A question is a window of its own there, and nothing says so. A small one with buttons and without a menu is taken for one: then more is asked, never less.
    const small = all.length <= 60 && kinds.has('button') && !kinds.has('menubar')
    if (data.elements) data.elements = all.map(e => ({ ...control(e), ...(/^window$/i.test(e.role) && (small || Number.isInteger(e.parent_index)) && { subrole: 'AXDialog' }) }))
    if (data.observations) data.observations = data.observations.map(control)
  }
  // The whole list takes seconds there, because every installed program is looked up anew. What is installed hardly ever changes, so that is
  // kept, and only what has a window is looked up. Null when the list has to be made anew: at first, and once for a program nobody knows.
  quick(windows) {
    if (!this.#kept || !windows?.length) return null; const open = new Map(); let fresh = false        // all that nobody knows is noted in one go, so the list is made anew once for all of them
    for (const w of windows) {
      if (open.has(w.pid)) continue; const exe = `${bare(base(w.app_name))}.exe`, was = this.#kept.get(ids.get(w.pid)), app = was?.exe === exe ? was : this.#kept.get(exe)        // the number can belong to another program by now
      if (!app && !this.#odd.has(exe)) { this.#odd.add(exe); fresh = true }
      open.set(w.pid, { ...(app ?? { name: bare(w.app_name), bundle_id: exe, exe }), pid: w.pid, running: true, active: false }); if (app) ids.set(w.pid, app.bundle_id); else ids.delete(w.pid)
    }
    if (fresh) return null; const there = new Set([...open.values()].map(a => a.bundle_id)); return [...open.values(), ...[...this.#kept.values()].filter(a => !there.has(a.bundle_id) && a.launch_path).map(a => ({ ...a, pid: undefined, running: false, active: false }))]
  }
  // The list there holds every process. Those with a window are the open apps; the others count as installed only. windows: null when that could not be asked.
  #known(data, windows) {
    const shown = windows && new Set(windows.map(w => w.pid)), exes = new Map((data.processes ?? []).map(p => [p.pid, base(p.name)])), out = new Map(), later = []
    for (const a of data.apps ?? []) {
      const store = /^shell:appsFolder\\/i.test(a.launch_path ?? ''), exe = exes.get(a.pid) || (store ? '' : base(a.launch_path)) || (/\.exe$/i.test(a.name) ? base(a.name) : ''), id = String(store ? a.bundle_id ?? a.launch_path : (base(a.launch_path) || exe || a.name)).toLowerCase(); if (!id) continue
      const app = { ...a, name: bare(a.name), bundle_id: id, exe, pid: a.pid || undefined }
      if (a.pid) ids.set(a.pid, id); if (a.launch_path) this.apps.set(id, { launch_path: a.launch_path })
      if (a.running && (!shown || shown.has(a.pid) || a.active)) out.set(`${id} ${a.pid}`, app); else later.push({ ...app, pid: undefined, running: false, active: false })
    }
    const open = new Set([...out.values()].map(a => a.bundle_id)); for (const a of later) if (!open.has(a.bundle_id) && a.launch_path) { open.add(a.bundle_id); out.set(a.bundle_id, a) }
    if (ids.size > 5000) for (const k of [...ids.keys()].slice(0, 2500)) ids.delete(k)
    return [...out.values()]
  }
}
