// Shared by apps and websites: naming controls, finding the one a step means,
// and telling Claude only what it needs to know.
export const tidy = s => String(s ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ue000-\uf8ff]/g, '')     // characters that hide or reorder text, and icons drawn as letters
export const clip = (s, n = 90) => { s = tidy(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s }
export const role = r => String(r ?? '').replace(/^AX/, '').toLowerCase()
export const labelOf = e => clip(e?.label ?? e?.title)
const same = (a, b) => a.toLowerCase() === b.toLowerCase(), plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const alike = (a, b) => { a = plain(a); b = plain(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) > 2 && (a.startsWith(b) || b.startsWith(a)))) }
// Things that can be pressed. Words beside them often carry the same name.
export const PRESS = new Set(['button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'menubutton', 'popupbutton', 'checkbox', 'radio', 'radiobutton', 'switch', 'tab', 'option', 'combobox', 'disclosuretriangle', 'treeitem'])
const names = s => { const t = clip(s); return t.includes('|') ? [t, ...t.split('|').map(x => x.trim()).filter(Boolean)] : t ? [t] : [] }

// A name and a number must agree: a slip in either one is refused here,
// before anything is pressed. Several names can be given with | between them.
export function target(step, view) {
  if (step.on === undefined && !step.name) return {}
  const name = clip(step.name), list = names(step.name), all = [...view?.items ?? []], fits = e => !step.role || e.role === role(step.role)
  let named = []; for (const n of list) if (!named.length) named = all.filter(([, e]) => same(labelOf(e), n) && fits(e))
  if (step.on === undefined) {
    if (!named.length) for (const n of list) if (!named.length && plain(n)) named = all.filter(([, e]) => plain(labelOf(e)) === plain(n) && fits(e))       // “Not now” and “Not Now…”
    if (named.length > 1) { const press = named.filter(([, e]) => PRESS.has(e.role)); if (press.length === 1) named = press }
    if (named.length > 1) { const front = named.filter(([, e]) => e.front !== undefined); if (front.length === 1) named = front }       // the one in the pop-up in front is meant
    if (named.length > 1) return { wrong: `Several controls are called “${name}”: ${named.slice(0, 12).map(([n]) => n).join(', ')}. Say which with on.` }
    if (named.length) return { el: named[0][1] }
    const near = all.filter(([, e]) => PRESS.has(e.role) && list.some(n => alike(labelOf(e), n))).slice(0, 4)
    return { missing: `There is no control called “${name}” here.${near.length ? ` There is ${near.map(([n, e]) => `${n} “${labelOf(e)}”`).join(', ')}.` : ''}` }
  }
  const el = view?.items.get(step.on), label = labelOf(el)
  if (!el) return { wrong: `There is no control ${step.on} any more. Look again.` }
  if (label && !name) return { wrong: `Control ${step.on} is “${label}”. Give its name too, so it can be checked.` }
  if (name && !list.some(n => same(label, n) || alike(label, n))) return { wrong: `Control ${step.on} is ${label ? `“${label}”` : 'one without a name'}, not “${name}”${named.length ? ` (that is ${named.map(([n]) => n).slice(0, 5).join(', ')})` : ''}.` }
  return { el }
}

// Checks a whole batch before its first step, so a slip at the end stops the start too.
export function check(steps, view, here = !!view) {
  for (const [i, step] of steps.entries()) {
    if (step.on !== undefined && !here) return 'Look first.'
    const { wrong } = target(step, here ? view : null)
    if (wrong) return `Step ${i + 1}: ${wrong}`
  }
  return null
}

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
    show = shown.filter(l => words.some(w => l.toLowerCase().includes(w)))
    if (!show.length) base.note = `Nothing here matches ${find}.`
  }
  if (show.length > limit) base.cut = `${show.length - limit} more lines. Use find to search.`
  base.controls = show.slice(0, limit).join('\n')
  return base
}
