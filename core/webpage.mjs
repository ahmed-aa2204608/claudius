// What a browser window says about itself when it is read the way a screen reader does it: the address of its page, the
// controls and words on it, the parts that come from other sites, and the browser's own buttons and tabs around it.
// Nothing here touches the window. theirs.mjs works with what is found.
import { blockedSite, cardNumber, privateField, siteOf } from './guard.mjs'
import { clip, role } from './pick.mjs'

// The Mac's names for controls, in the words that the other lane uses for the same things.
const KIND = { link: 'link', button: 'button', textfield: 'textbox', textarea: 'textbox', searchfield: 'searchbox', combobox: 'combobox', popupbutton: 'combobox', menubutton: 'button', checkbox: 'checkbox', radiobutton: 'radio', menuitem: 'menuitem', menuitemcheckbox: 'menuitemcheckbox', menuitemradio: 'menuitemradio', slider: 'slider', incrementor: 'spinbutton', datefield: 'date', timefield: 'date', datetimearea: 'date', colorwell: 'colorwell', disclosuretriangle: 'button' }
const SUB = { AXSwitch: 'switch', AXToggleButton: 'button', AXTabButton: 'tab', AXSearchField: 'searchbox', AXOutlineRow: 'treeitem' }
const FIELDS = /^(textbox|searchbox|combobox)$/, TICKS = /^(checkbox|radio|switch|tab|menuitemcheckbox|menuitemradio)$/
// Parts of a page that only bring advertising. They are never read, so they cannot be mixed up with the page.
const ADVERTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|adnxs\.com|amazon-adsystem\.com|adsrvr\.org|criteo\.(com|net)|taboola\.com|outbrain\.com|rubiconproject\.com|pubmatic\.com|safeframe\.\w+)$/
// How browsers mark a private window in its name. Chrome's own words, in all its languages, stand in brackets right after its
// name, and nothing else ever stands there, so there the bracket is enough. Other browsers are known by their words.
const BRACKET = /(?:Chrome|Chromium|Canary|Edge|Brave|Vivaldi|Opera)[”“"»]?\s?[(（[][^()（）[\]]*[)）\]]$/, HIDDEN = new RegExp(`[([（]\\s*(?:in ?)?(?:incognito|inkognit[oó]|inprivate|private?|privé|privée|privad[ao]|privat[oa]?|anonym|anonim\\p{L}*|anónim[ao]|an[oô]nim[ao]|modo anônimo|incógnito|incògnit|navigation privée|navegação (?:anónima|privativa)|navegación privada|navigazione (?:anonima|privata)|инкогнито|приватн\\p{L}*|анонімн\\p{L}*|gizli|samaran|ẩn danh|التصفح المتخفي|تصفح خاص|גלישה בסתר|シークレット|プライベート|시크릿|사생활|无痕|無痕|隐私|隱私)|(?<!\\p{L})(?:incognito|inkognito|inprivate|private browsing|(?:brave|vivaldi|opera) private|navigation privée|navegación privada|navegação privativa|navigazione (?:anonima|privata)|privater modus|privénavigatie|gizli gezinti|приватный просмотр|приватный режим|التصفح الخاص)(?!\\p{L})|プライベートブラウ|隐私浏览|隱私瀏覽|사생활 보호`, 'iu')
const hides = name => { name = name.replace(/\p{Cf}/gu, '').trim(); return BRACKET.test(name) || HIDDEN.test(name) }
// A field can say by itself that it is for a card: with a number of one as the example in it, or with “MM / YY”.
const CARDISH = /^[\dx•*#]{4}(?:[ -]?[\dx•*#]{4}){2}[ -]?[\dx•*#]{1,7}$|^(?:mm|dd) ?\/ ?(?:yy|aa|jj)(?:yy|aa|jj)?$|^card$/i, VAGUE = /^(?:(?:the |your )?(?:number|digits?|code|no\.?|nr\.?|nummer|numéro|número|номер|الرقم|value|expiry|valid (?:thru|until)|\p{L}|[\W\d_]+))$/iu
const area = f => (f?.w ?? 0) * (f?.h ?? 0), http = u => /^https?:\/\//i.test(u ?? '')
export const inside = (f, b) => !!f && !!b && f.x + f.w / 2 >= b.x && f.x + f.w / 2 <= b.x + b.w && f.y + f.h / 2 >= b.y && f.y + f.h / 2 <= b.y + b.h
// Two addresses are the same page when only a place within it differs. Many sites keep the view in that part, though: “#/inbox”.
export const pageKey = url => { const [a, h] = String(url).split('#'); return h && /[/!=]/.test(h) ? `${a}#${h}` : a }
const tidyTab = t => clip(String(t ?? '').replace(/ [-–] [^-–]+ [-–] [\d.,٠-٩\s]+(?:[KMG]B|[KMG]o|[КМГ]Б|[كمغ]\.?ب\.?)$/i, ''), 80)

// The parts of a date or a time. Their names differ by language, but not how large their numbers can be.
export const partsOf = c => {
  const l = c.pieces ?? [], minute = l.findIndex(e => e.max === 59), o = {}; if (minute >= 0) { o.minute = l[minute]; if (minute > 0) o.hour = l[minute - 1] }
  for (const e of l) if (e !== o.hour && e !== o.minute) { if (e.max > 9000) o.year = e; else if (e.max === 12) o.month = e; else if (e.max === 2) o.half = e; else if (e.max > 27 && e.max < 32) o.day = e } return o
}
// data: the answer of the driver to a look at one window. Gives null when no page can be seen in it.
export function readPage(data, { ownPort } = {}) {
  const all = data?.elements ?? [], by = new Map(all.map(e => [e.element_index, e])), web = all.filter(e => e.role === 'AXWebArea' && e.in_web_content)
  // Chrome's own pop-ups are pages too, with addresses of their own kind. The page itself is the outermost one of a website.
  const least = Math.min(...web.filter(e => http(e.url)).map(e => e.depth)), top = web.filter(e => http(e.url) && e.depth === least).sort((a, b) => area(b.frame) - area(a.frame))[0]; if (!top) return null
  const home = new Map([[top.element_index, top]]), skip = new Set(), rows = [], frames = []
  const tabled = new Set(all.filter(e => e.role === 'AXRow').map(e => e.parent_index))
  for (const e of all) {
    if (e === top) continue; const from = home.get(e.parent_index); if (!from) continue
    // A table tells its cells three times: by rows, by columns, and its head once more.
    if (skip.has(e.parent_index) || e.role === 'AXColumn' || (e.role === 'AXCell' && tabled.has(e.parent_index))) { skip.add(e.element_index); home.set(e.element_index, from); continue }
    if (e.role === 'AXWebArea') {
      // A part without a web address, such as about:srcdoc, was written by what is around it, and counts as that. One that says
      // nothing about itself could be anybody's.
      const up = from === top ? null : from.part, site = siteOf(e.url), web = http(e.url), off = web ? blockedSite(e.url, ownPort, true) : up?.off ?? null, other = web ? !site || site !== siteOf(top.url) || !!up?.other && site !== up.site : !!up?.other || !e.url
      const f = { url: web ? e.url : up?.url ?? e.url ?? '', site: site ?? up?.site ?? (other ? 'an unknown address' : null), off, label: clip([e.label, web ? '' : up?.label].filter(Boolean).join(' ')), frame: e.frame, other, advert: site ? ADVERTS.test(site.replace(/:\d+$/, '')) : !!up?.advert }; frames.push(f); home.set(e.element_index, e); e.part = f; if (off || f.advert) skip.add(e.element_index); continue
    }
    home.set(e.element_index, from); rows.push(e)
  }
  const partOf = e => { const h = home.get(e.element_index); return h === top ? null : h.part }, kids = new Map(); for (const e of rows) { if (!kids.has(e.parent_index)) kids.set(e.parent_index, []); kids.get(e.parent_index).push(e) }

  const controls = [], texts = [], pictures = [], parts = [], held = new Map(); let words = []        // held: a row inside a control -> that control
  const flush = () => { if (words.length) { const l = []; for (const w of words) l.push(w.sep && l.length ? w.sep : l.length ? ' ' : '', w.text); parts.push({ text: clip(l.join(''), 400) }) } words = [] }
  let last = null
  const say = e => {
    const text = clip(e.value && e.role === 'AXStaticText' ? e.value : e.label, 400); if (!text) return
    // Words on one line belong together. Below the edge of the window nothing has a place, so there only a dot parts them.
    const f = e.frame, g = last?.frame, cell = by.get(e.parent_index)?.role === 'AXCell' ? e.parent_index : null
    const line = f && g ? Math.abs(f.y + f.h / 2 - g.y - g.h / 2) < Math.max(8, Math.min(f.h, g.h) * .7) && f.x - (g.x + g.w) < 60 : null, table = cell !== null && last?.cell !== null && by.get(cell)?.parent_index === by.get(last?.cell)?.parent_index
    if (last && !table && (line === false || words.length > 11 || last.from !== e.parent_index && line !== true)) flush()
    words.push({ text, sep: table && cell !== last?.cell ? ' | ' : line === null && words.length ? ' · ' : '' }); last = { frame: f, from: e.parent_index, cell }
  }
  for (const e of rows) {
    const up = held.get(e.parent_index); if (up) { held.set(e.element_index, up); if (e.role === 'AXStaticText' && e.label) up.inner.push(e.label); if (!KIND[role(e.role)] || up.list) continue }
    const part = partOf(e), raw = role(e.role), kind = SUB[e.subrole] ?? KIND[raw], press = (e.actions ?? []).includes('AXPress'), label = clip(e.label ?? e.title)
    if (raw === 'statictext' || raw === 'heading') {
      if (raw === 'heading') { flush(); last = null; if (label) { parts.push({ text: label, heading: true }); texts.push({ label, frame: e.frame, token: e.element_token, part, at: texts.length }) } held.set(e.element_index, { inner: [] }); continue }
      if (label) { say(e); texts.push({ label: clip(e.value || e.label, 200), frame: e.frame, token: e.element_token, part, at: texts.length, cell: ['AXCell', 'AXRow'].includes(by.get(e.parent_index)?.role) }) } continue
    }
    if (raw === 'image' && (!label || !press)) { if (e.frame) pictures.push({ label, frame: e.frame, token: e.element_token, part }); if (label) say({ ...e, label: `[picture: ${label}]`, value: undefined }); continue }
    // Boxes, rows and cells count as controls only if they have a name and something happens when they are pressed.
    if (!kind && !(press && label && !['webarea', 'group', 'list', 'table', 'outline', 'scrollarea', 'toolbar'].includes(raw)) && !(raw === 'group' && press && label && label.length <= 80 && !(kids.get(e.element_index) ?? []).some(k => KIND[role(k.role)]))) continue
    flush(); last = null
    const below = kids.get(e.element_index) ?? [], native = raw === 'popupbutton' && (!!e.value || below.some(k => k.role === 'AXMenuItem')), secret = e.subrole === 'AXSecureTextField', long = raw === 'textarea', value = String(e.value ?? '')
    // A field without a name is called by what stands in it. That is no name.
    const own = long && label && label === clip(value) && !e.placeholder ? '' : label, as = raw === 'popupbutton' && !native ? 'button' : kind ?? 'button', field = FIELDS.test(as) && !native
    const c = { role: as, raw, label: own, value, url: e.url, enabled: e.enabled !== false, frame: e.frame, token: e.element_token, press, part, native, secret, long, field, says: field ? clip([e.placeholder, own].filter(Boolean).join(' '), 200) : '', inner: [], list: native || as === 'date', element_index: e.element_index, min: e.min, max: e.max, subrole: e.subrole,
      before: texts.slice(-2).map(t => t.label), on: TICKS.test(as) || e.subrole === 'AXToggleButton' ? value === '1' || e.selected === true : e.selected === true, toggle: e.subrole === 'AXToggleButton' }
    // A box above it, or the words in front of it, tell what a field without a name asks for, or one that is only called “Number”.
    // What stands in it tells it too: a card number is one, whatever the field is called.
    const told = clip([own, field ? e.placeholder : ''].filter(Boolean).join(' '), 200), ahead = field && (!own || VAGUE.test(own)) ? texts.at(-1)?.label ?? '' : ''
    c.hush = secret ? 'a password field' : privateField({ label: told }) ?? (field && ([own, e.placeholder].some(s => CARDISH.test(clip(s))) || cardNumber(value)) ? 'a payment field' : ahead.length < 60 ? privateField({ label: `${ahead} ${own}` }) : null)
    if (raw === 'row' || raw === 'cell') c.cell = true
    if (as === 'date') { c.pieces = below.filter(k => k.role === 'AXIncrementor'); const v = partsOf(c), n = (k, l = 2) => Number(v[k]?.value) || (k === 'minute' && v.hour && Number(v.hour.value)) ? String(Number(v[k].value) || 0).padStart(l, '0') : null; c.value = [[n('year', 4), n('month'), n('day')], [n('hour'), n('minute')]].map((l, i) => l.filter(Boolean).join(i ? ':' : '-')).filter(Boolean).join(' ') }
    controls.push(c); parts.push({ control: c }); held.set(e.element_index, c)
  }
  flush()
  for (const c of controls) { const t = clip(c.inner.join(' '), 80); c.shown = !c.field && t && t.toLowerCase() !== c.label.toLowerCase() ? t : ''; if (!c.label && c.shown) { c.label = c.shown; c.shown = '' } }
  // Two parts of the browser itself: its line of buttons, and its tabs.
  const own = all.filter(e => !e.in_web_content), bar = own.find(e => e.role === 'AXTextField'), left = own.filter(e => e.role === 'AXButton' && bar?.frame && e.frame && e.frame.x < bar.frame.x && Math.abs(e.frame.y + e.frame.h / 2 - bar.frame.y - bar.frame.h / 2) < 12).sort((a, b) => a.frame.x - b.frame.x)
  const tabs = own.filter(e => e.role === 'AXRadioButton' && e.subrole === 'AXTabButton').map(e => ({ title: tidyTab(e.label), on: String(e.value) === '1', token: e.element_token }))
  const title = clip(top.label ?? top.title, 120), window = String(own.find(e => e.role === 'AXWindow')?.label ?? '')
  // Parts of the page with a name of their own, such as a pop-up. What lies in one is judged by the words in it.
  const boxes = (data.observations ?? []).filter(o => o.in_web_content && o.frame && area(o.frame) < area(top.frame) * .8).map(o => ({ label: clip(o.label), frame: o.frame }))
  return { url: top.url, key: pageKey(top.url), site: siteOf(top.url), title, frame: top.frame, token: top.element_token, controls, texts, pictures, parts, frames, boxes, tabs, cut: data.truncated === true, hidden: hides(window.replace(String(top.label ?? ''), '')),
    // Two websites side by side in one window: a picture shows both, although only the larger one is worked in.
    beside: web.filter(e => e !== top && !home.has(e.element_index) && e.url && !/^about:/.test(e.url)).map(e => e.url),
    bar: bar && { token: bar.element_token, value: String(bar.value ?? '') }, back: left[0] && { token: left[0].element_token, enabled: left[0].enabled !== false }, loading: /^(stop|abbrechen|laden .*(abbrechen|anhalten)|arrêter|detener|إيقاف|остановить)/i.test(left[2]?.label ?? '') }
}

// Is this still the page it was, only with another address? A map writes the place it shows into its address at every move.
export function alike(a, b) {
  if (!a || !b) return false; if (a.key === b.key) return true; if (a.site !== b.site || a.title !== b.title) return false
  const lines = p => new Set(p.parts.map(({ text, heading, control: c }) => c ? `${c.role}|${c.label}` : `${heading ? '#' : ''}${text}`)), heads = p => p.parts.filter(x => x.heading).map(x => x.text).join('¦'), x = lines(a), y = lines(b)
  return heads(a) === heads(b) && [...x].filter(l => y.has(l)).length >= Math.max(x.size, y.size) * .9
}

// Gives every control a number that stays with it for as long as the page is the same one. Numbers are never used twice. What
// tells a control from its twins is what stands in front of it, such as the name of the product above “Add to basket”. Where no
// other has its name, a clock or a counter there may go on, and in front of a field there may even be quite other words: forms
// write “Looks good” or “12/50” beside it while it is filled in.
const calm = s => s.replace(/\d{1,3}(?::\d\d){1,2}/g, '⏱').replace(/\d+(?=\s?\/\s?\d)/g, '#')
export class Labels {
  #next = 1; #known = new Map(); #gone = new Map(); #page = null
  number(page, same = page.key === this.#page) {
    if (!same) { this.#known = new Map(); this.#gone = new Map() } this.#page = page.key        // another page: no old number means anything there
    const by = (l, f) => { const m = new Map(); for (const x of l) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x) } return m }, items = new Map(), now = new Map(), name = c => [c.role, c.raw, c.label, c.part?.url ?? '', c.url ?? ''].join('|')
    // Real twins are told apart by their order, and only as long as there are as many of them as before.
    const ids = new Map(), named = by(page.controls, name), was = by(this.#known.values(), k => k.name); for (const [id, l] of by(page.controls, c => `${name(c)}|${c.before.join('¦')}`)) l.forEach((c, i) => ids.set(c, l.length === 1 ? id : `${id}#${i} of ${l.length}`))
    for (const c of page.controls) {
      const id = ids.get(c), n = name(c), old = was.get(n), alone = named.get(n).length === 1, no = this.#known.get(id)?.no ?? (alone && old?.length === 1 && (c.field || calm(old[0].before) === calm(c.before.join('¦'))) ? old[0].no : this.#next++)
      now.set(id, { no, name: n, alone, label: c.label, role: c.role, before: c.before.join('¦') }); c.no = no; items.set(no, c)
    }
    for (const k of this.#known.values()) if (!items.has(k.no)) this.#gone.set(k.no, k)
    this.#known = now; return items
  }
  // Did this number belong to a control that had no twin? Then its name still tells which one is meant, as long as that is the
  // same kind of control with the same name.
  had(no) { return !!this.#gone.get(no)?.alone }
  was(no, c) { const g = this.#gone.get(no); return !!g?.label && g.label === c.label && g.role === c.role }
}

// The lines that Claude reads, in the form that the other lane uses.
export function linesOf(page) {
  return page.parts.map(({ text, heading, control: c }) => {
    if (!c) return `· ${heading ? `heading "${text}"` : text}`
    const v = c.hush ? c.value && '(hidden)' : /^[•●*]+$/.test(c.value) ? '(hidden)' : TICKS.test(c.role) || c.toggle ? '' : clip(c.value, 120), state = c.toggle ? c.on && 'pressed' : /^(checkbox|switch|menuitemcheckbox)$/.test(c.role) ? c.on && 'checked' : TICKS.test(c.role) ? c.on && 'selected' : false
    return `${c.no} ${c.role}${c.label ? ` "${c.label}"` : ''}${v && v !== c.label ? ` = ${JSON.stringify(v)}` : ''}${c.native ? ' (a list: use choose)' : ''}${c.part?.other ? ` (part of ${c.part.site})` : ''}${state ? ` (${state})` : ''}${c.enabled ? '' : ' (disabled)'}`
  })
}
// Pages that are mostly a picture, such as a map, a drawing or a game. What is only drawn cannot be read.
export const drawn = page => page.pictures.filter(p => p.frame && area(p.frame) > area(page.frame) * .3).sort((a, b) => area(b.frame) - area(a.frame))[0] ?? null
