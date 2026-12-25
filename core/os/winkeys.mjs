// Key names for Windows. The screen driver there takes any name: “Entr” presses E and “foobar” presses F, and it says that all went
// well. And cmd is its Windows key. So every name is looked up here first, before a step is judged and before anything is sent.
const HELD = { cmd: 'ctrl', command: 'ctrl', meta: 'ctrl', super: 'ctrl', ctrl: 'ctrl', control: 'ctrl', alt: 'alt', option: 'alt', opt: 'alt', shift: 'shift' }
const NAMES = { return: 'return', enter: 'return', tab: 'tab', escape: 'escape', esc: 'escape', space: 'space', ' ': 'space', backspace: 'backspace', delete: 'delete', del: 'delete', forwarddelete: 'delete', forward_delete: 'delete', insert: 'insert', ins: 'insert',
  home: 'home', end: 'end', pageup: 'pageup', page_up: 'pageup', pgup: 'pageup', pagedown: 'pagedown', page_down: 'pagedown', pgdn: 'pagedown', up: 'up', down: 'down', left: 'left', right: 'right', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, `f${i + 1}`])) }
const SIGNS = { plus: '+', minus: '-', hyphen: '-', period: '.', dot: '.', comma: ',', slash: '/', backslash: '\\', equal: '=', equals: '=', semicolon: ';', quote: "'", apostrophe: "'", bracketleft: '[', bracketright: ']' }
// These belong to Windows itself and lead out of the app, some of them to the Task Manager.
const LEAVES = [['alt', 'tab'], ['alt', 'escape'], ['ctrl', 'escape'], ['ctrl', 'shift', 'escape'], ['ctrl', 'alt', 'delete'], ['ctrl', 'alt', 'tab']]

export const held = k => HELD[String(k).trim().toLowerCase()] ?? null
// { keys } as the driver should get them, those that are held first, or { wrong } in words for Claude.
export function realKeys(list) {
  const mods = new Set(), keys = []
  for (const raw of list ?? []) {
    const k = String(raw) === ' ' ? ' ' : String(raw).trim(), low = k.toLowerCase()
    if (/^(?:win|windows|lwin|rwin)$/.test(low)) return { wrong: 'The Windows key belongs to Windows itself and is not pressed here.' }
    if (HELD[low]) { mods.add(HELD[low]); continue }
    const name = NAMES[low] ?? SIGNS[low] ?? (/^[!-~]$/.test(k) ? low : null)
    if (!name) return { wrong: `There is no key called “${k.slice(0, 40)}”. Use names such as return, tab, escape, space, delete, up, down, home, f1, or one letter or digit. Write other letters with type.` }
    if (/^[A-Z]$/.test(k) && list.length === 1) mods.add('shift')
    keys.push(name)
  }
  if (!keys.length) return { wrong: 'Name one key to press, not only those that are held.' }
  if (keys.length > 1) return { wrong: 'Press one key at a time, with ctrl, shift or alt before it.' }
  // Which key makes a sign, and whether Shift belongs to it, depends on the keyboard of that computer.
  if (![...mods].some(m => m !== 'shift') && /^[^a-z0-9]$/.test(keys[0])) return { wrong: `Write “${keys[0]}” with type, not as a key.` }
  const all = [...['ctrl', 'alt', 'shift'].filter(m => mods.has(m)), keys[0]]
  if (LEAVES.some(l => l.length === all.length && l.every(k => all.includes(k)))) return { wrong: `${all.join(' + ')} belongs to Windows itself and is not pressed here.` }
  return { keys: all }
}
