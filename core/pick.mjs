import { risky } from './guard.mjs'
// Shared by apps and websites: naming controls, finding the one a step means,
// and telling Claude only what it needs to know.
export const tidy = s => String(s ?? '').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ue000-\uf8ff\u{f0000}-\u{10ffff}]/gu, '')     // characters that hide or reorder text, and icons drawn as letters
export const clip = (s, n = 90) => { s = tidy(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s }
export const role = r => String(r ?? '').replace(/^AX/, '').toLowerCase()
export const labelOf = e => clip(e?.label ?? e?.title)
const same = (a, b) => a.toLowerCase() === b.toLowerCase(), plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const alike = (a, b) => { a = plain(a); b = plain(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) > 2 && (a.startsWith(b) || b.startsWith(a)))) }
// Things that can be pressed. Words beside them often carry the same name.
export const PRESS = new Set(['button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'menubutton', 'popupbutton', 'checkbox', 'radio', 'radiobutton', 'switch', 'tab', 'option', 'combobox', 'disclosuretriangle', 'treeitem'])
const names = s => { const t = clip(s); return t.includes('|') ? [t, ...t.split('|').map(x => x.trim()).filter(Boolean)] : t ? [t] : [] }

// Do these words stand in that line? “Message Islam” is also in “Message to Islam Al-Absi”: all its words, in the same order.
export const says = (line, words) => {
  const a = String(line).toLowerCase(), b = String(words).toLowerCase().trim(); if (!b || a.includes(b)) return !!b
  const w = plain(b).split(' ').filter(Boolean), l = plain(a).split(' '); if (w.length < 2) return false
  let i = 0; for (const x of l) if (i < w.length && x === w[i]) i++
  return i === w.length
}
const whole = (line, words) => ` ${plain(line)} `.includes(` ${plain(words)} `)
const STATE = /^ (contains |has )?(\d+|(un)?read|new|public|private|channel|folder|tab|selected|online|offline|away|(un)?checked|expanded|collapsed)\b/
const LINE = /^(?:\d+ )?(button|link|textbox|searchbox|combobox|checkbox|radio|switch|menuitem|tab|slider|spinbutton|option|listbox) ["“](.+)["”]$/i
export const FIELD = /^(text(field|area)|searchfield|textbox|searchbox|combobox)$/
// What can be written into or set to something. A button called “Search” is never meant by a step that types.
const INTO = /^(text(field|area)|searchfield|textbox|searchbox|combobox|spinbutton|slider|incrementor|listbox|popupbutton|menubutton)$/, FILLS = new Set(['type', 'set', 'choose'])
// How much two names are alike, 0 to 1: the pairs of letters they share.
const pairs = s => { s = plain(s); return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)) }
const likeness = (a, b) => { const p = pairs(a), q = pairs(b), n = p.length + q.length; let both = 0; for (const x of p) { const i = q.indexOf(x); if (i >= 0) { both++; q.splice(i, 1) } } return n ? 2 * both / n : 0 }
const nearest = (all, list) => all.filter(([, e]) => (PRESS.has(e.role) || FIELD.test(e.role)) && labelOf(e)).map(o => [o, Math.max(...list.map(n => likeness(labelOf(o[1]), n)))]).filter(([, v]) => v >= 0.45).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([o]) => o)

// Words inside a link or button cannot be pressed themselves. What is meant is the link or button around them.
export function holder(view, el) {
  if (!el || PRESS.has(el.role) || FIELD.test(el.role) || (el.actions ?? []).includes('AXPress') || !el.frame || el.element_index === undefined) return el ?? null
  const byIndex = new Map([...view.items.values()].map(e => [e.element_index, e])), x = el.frame.x + el.frame.w / 2, y = el.frame.y + el.frame.h / 2
  for (let q = byIndex.get(el.parent_index), i = 0; q && i < 4; q = byIndex.get(q.parent_index), i++) if (PRESS.has(q.role) && q.enabled !== false && q.frame && x >= q.frame.x && y >= q.frame.y && x <= q.frame.x + q.frame.w && y <= q.frame.y + q.frame.h) return q
  return el
}

// A name and a number must agree: a slip in either one is refused here,
// before anything is pressed. Several names can be given with | between them.
export function target(step, view) {
  if (step.on === undefined && !step.name) return {}
  const name = clip(step.name), list = names(step.name), all = [...view?.items ?? []], kind = role(step.role).replace(/[\s_-]/g, ''), fits = e => !step.role || e.role === kind || (FIELD.test(e.role) && FIELD.test(kind))
  let named = []; for (const n of list) if (!named.length) named = all.filter(([, e]) => same(labelOf(e), n) && fits(e))
  if (step.on === undefined) {
    if (named.length > 1) { const solid = named.filter(([, e]) => !e.loose); if (solid.length) named = solid }        // the same name twice: once as a control, once only as something seen
    if (FILLS.has(step.do)) {
      const to = named.filter(([, e]) => INTO.test(e.role)); if (to.length) named = to
      else for (const n of list) { const like = all.filter(([, e]) => INTO.test(e.role) && fits(e) && whole(labelOf(e), n)); if (like.length === 1) return { el: like[0][1] } }
    }
    if (!named.length) for (const n of list) if (!named.length && plain(n)) named = all.filter(([, e]) => plain(labelOf(e)) === plain(n) && fits(e))       // “Not now” and “Not Now…”
    if (named.length > 1) { const press = named.filter(([, e]) => PRESS.has(e.role)); if (press.length === 1) named = press }
    if (named.length > 1 && /click$/.test(step.do ?? '') && named.every(([, e]) => !PRESS.has(e.role))) { const held = named.filter(([, e]) => holder(view, e) !== e); if (held.length === 1) named = held }        // a note’s name in the list can be pressed, the same words above its text cannot
    if (named.length > 1 && !risky(name)) { const go = named.filter(([, e]) => ['link', 'treeitem', 'tab', 'button'].includes(e.role)); if (go.length === 1 && named.every(([, e]) => e === go[0][1] || ['popupbutton', 'menubutton', 'statictext', 'image', 'group'].includes(e.role))) named = go }       // a person’s name in the list goes there; the same name above each message only opens a card
    if (named.length > 1) { const front = named.filter(([, e]) => e.front !== undefined); if (front.length === 1) named = front }       // the one in the pop-up in front is meant
    if (named.length > 1) { if (view) view.choices = new Set(named.map(([n]) => n)); return { wrong: `Several controls are called “${name}”: ${named.slice(0, 12).map(([n, e]) => `${n} (${e.role}${e.by ? ` by “${e.by}”` : e.frame ? ` at ${Math.round(e.frame.x)}, ${Math.round(e.frame.y)}` : ''})`).join(', ')}. Say which with on.` } }
    if (named.length) return { el: named[0][1] }
    // The kind was guessed wrong, but only one control has exactly this name.
    if (step.role) for (const n of list) { const any = all.filter(([, e]) => same(labelOf(e), n) && (PRESS.has(e.role) || FIELD.test(e.role))); if (any.length === 1 && !risky(n)) return { el: any[0][1] } }
    // “Home” is also “Home, contains 9 notes”: its name, followed by nothing but how it is at the moment.
    for (const n of list) { const like = plain(n).length > 2 ? all.filter(([, e]) => PRESS.has(e.role) && fits(e) && plain(labelOf(e)).startsWith(plain(n) + ' ')) : [], rest = like.length === 1 && plain(labelOf(like[0][1])).slice(plain(n).length); if (rest && STATE.test(rest) && !risky(labelOf(like[0][1]))) return { el: like[0][1] } }
    // “Departure” is also “Departure: Choose a date”: its name, a colon, and what it is set to.
    for (const n of list) { const like = plain(n).length > 2 ? all.filter(([, e]) => PRESS.has(e.role) && fits(e) && labelOf(e).toLowerCase().startsWith(n.toLowerCase() + ':')) : []; if (like.length === 1 && !risky(labelOf(like[0][1]))) return { el: like[0][1] } }
    // A whole line copied from the list: its number, its kind and its name in quotes.
    const line = LINE.exec(clip(step.name)); if (line && !step.role) { const r = target({ ...step, name: line[2], role: line[1] }, view); if (r.el) return r }
    // Its name together with the words beside it, as the list shows them.
    for (const n of list) { const row = all.filter(([, e]) => e.by && fits(e) && [`${labelOf(e)} by ${e.by}`, `${labelOf(e)} ${e.by}`].some(s => plain(s) === plain(n))); if (row.length === 1) return { el: row[0][1] } }
    // Not quite its name, but every word of it, and only one control has them all. Never for something that sends, deletes or the like.
    for (const n of list) { const like = plain(n).includes(' ') ? all.filter(([, e]) => fits(e) && (FIELD.test(e.role) ? says(labelOf(e), n) : PRESS.has(e.role) && whole(labelOf(e), n))) : []; if (like.length === 1 && !(PRESS.has(like[0][1].role) && risky(labelOf(like[0][1])))) return { el: like[0][1] } }
    let near = all.filter(([, e]) => PRESS.has(e.role) && list.some(n => alike(labelOf(e), n))).slice(0, 4)
    if (!near.length && list.some(n => /\b(message|write|type|reply|search|text|to)\b/i.test(n))) near = all.filter(([, e]) => FIELD.test(e.role) && labelOf(e)).slice(0, 4)      // meant was a place to write in
    if (!near.length) near = nearest(all, list)
    return { missing: `There is no ${step.role && near.some(([, e]) => list.some(n => same(labelOf(e), n))) ? kind : 'control'} called “${name}” here.${near.length ? ` There is ${near.map(([n, e]) => `${n} “${labelOf(e)}”${step.role ? ` (${e.role})` : ''}`).join(', ')}.` : ''}` }
  }
  const el = view?.items.get(step.on), label = labelOf(el)
  if (!el) { const { on, ...rest } = step, by = name && view?.numbers?.had?.(on) ? target(rest, view) : null; return by?.el ? by : { wrong: `There is no control ${step.on} any more. Look again.` } }        // the window was drawn anew: its name still tells which one
  // A number alone is enough while the control still says what Claude last read there (said), and never for something that sends, pays or deletes.
  if (label && !name && !view?.choices?.has(step.on) && !FIELD.test(el.role) && (risky(label) || view?.said?.get(step.on) !== label)) return { wrong: `Control ${step.on} is “${label}”. Give its name too, so it can be checked.` }
  if (name && !list.some(n => same(label, n) || alike(label, n))) return { wrong: `Control ${step.on} is ${label ? `“${label}”` : 'one without a name'}, not “${name}”${named.length ? ` (that is ${named.map(([n]) => n).slice(0, 5).join(', ')})` : ''}.` }
  return { el }
}

// The same for a step that has a point as well: if its name says nothing clear, the point counts.
export const aim = (step, view) => { const t = target(step, view); return t.el || step.on !== undefined || typeof step.x !== 'number' || typeof step.y !== 'number' ? t : {} }

// Checks a whole batch before its first step, so a slip at the end stops the start too.
export function check(steps, view, here = !!view) {
  for (const [i, step] of steps.entries()) {
    if (step.on !== undefined && !here) return 'Look first.'
    const { wrong } = aim(step, here ? view : null)
    if (wrong) return `Step ${i + 1}: ${wrong}`
  }
  return null
}

const TYPE = /^\d+ (text(field|area)|searchfield|textbox|searchbox|combobox)\b/
// What Claude is told: everything, only matches, or only what changed.
export function report(base, { shown, items, told, find, onlyChanges, limit = 220 }) {
  let show = shown
  if (onlyChanges && told) {
    show = shown.filter(l => !told.has(l))
    const now = new Set(shown), gone = [...told].filter(l => !now.has(l) && !items.has(Number(l.split(' ')[0])))
    if (gone.length) base.gone = gone.slice(0, 40)
    base.note = 'Only what is new or changed is listed. Numbers not mentioned here still work. Those under gone do not.'
  } else if (find) {
    const words = find.toLowerCase().split('|').map(w => w.trim()).filter(Boolean)
    show = shown.filter(l => words.some(w => says(l, w)))
    if (!show.length) base.note = `Nothing here matches ${find}.`
  }
  if (show.length > limit) show = [...show.filter(l => TYPE.test(l)).slice(0, 8), ...show.filter(l => !TYPE.test(l))]        // where one can type is never what gets cut off
  // What matters in a long window is often at its end, such as the newest messages. So it is the middle that is left out.
  if (show.length > limit) { const n = show.length - limit, half = Math.ceil(limit / 2); base.cut = `${n} lines from the middle are left out. Use find to search them.`; show = [...show.slice(0, half), `… ${n} lines left out here`, ...show.slice(half + n)] }
  base.controls = show.join('\n')
  return base
}
