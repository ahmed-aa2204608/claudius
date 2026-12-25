// One readable log for each day: what was asked, every step with its time and result, what was answered, and how it ended. It is
// there to find out where Claudius goes wrong, and it stays on this Mac, for this user only, for 30 days. There are no pictures in
// it, and no text that may hold a password, a code or a card number. Of what is typed into a field there is only the length, and of
// work in a file only what kind of change it was, and where. A switch in the settings turns it off.
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeSync } from 'node:fs'
import path from 'node:path'
import { amount, bare, inFile, told } from './filework.mjs'
import { clip } from './pick.mjs'
import { LEFT, holds, secret, values } from './past.mjs'
import { home } from './place.mjs'

const DAYS = 30, DAY = 86400000, NAME = /^(\d{4}-\d\d-\d\d)\.log$/, two = n => String(n).padStart(2, '0')
const dated = at => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }, clock = at => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` }
// How a piece of work can end badly, in the order in which they are looked for. ok is everything else.
export const CLASSES = {
  wrong: 'You said that it was wrong, or asked for the same again', stopped: 'You stopped it', broke: 'Claude or a part of Claudius broke off', limit: 'It ran out of tries or time',
  gaveUp: 'It gave up after something did not work', handed: 'It handed the work back to you', asked: 'It asked something in the middle', refused: 'A rule of Claudius forbade it', no: 'You said no', guess: 'It named a cause without checking'
}

export class Log {
  #job = null; #swept = ''; #seen = new Set(); #said = ''        // seen: what may be a secret. In memory only, so that no later line with it is written either
  // whole: the log of a helper. Several of them work at the same time, so its lines are held back and written in one piece when it ends.
  // also: whether somebody else knows a text to be a secret.
  constructor({ folder = path.join(home, 'logs'), days = DAYS, on = () => true, whole = false, also = () => false } = {}) { Object.assign(this, { folder, days, on, also, held: whole ? [] : null }); try { this.sweep() } catch {} }
  sweep() { const today = dated(Date.now()); if (this.#swept === today) return; this.#swept = today; const first = dated(Date.now() - this.days * DAY); for (const f of files(this.folder)) if (NAME.exec(f)[1] < first) rmSync(path.join(this.folder, f), { force: true }) }
  clear() { for (const f of files(this.folder)) rmSync(path.join(this.folder, f), { force: true }) }
  #put(line) {
    if (!this.on()) return; if (this.held) { this.held.push(line); if (this.#job) return; line = this.held.splice(0).join('\n') }
    try { this.sweep(); mkdirSync(this.folder, { recursive: true, mode: 0o700 }); const to = openSync(path.join(this.folder, `${dated(Date.now())}.log`), 'a', 0o600); try { writeSync(to, `${line}\n`) } finally { closeSync(to) } } catch {}        // a full disk must not stop the work
  }
  #safe(text, person = false) { return this.hush || secret(text, { person }) || this.knows(text) ? LEFT : clip(text, 700) }
  // Does a text hold something that was a secret before?
  knows(text) { const t = String(text ?? ''); return [...this.#seen].some(v => holds(t, v)) || this.also(t) }
  // What is typed is never written. Something that looks like a code, and that they did not say openly, is remembered as well,
  // because Claude may repeat it in its answer.
  #typed(steps) { const all = steps.filter(s => ['type', 'set'].includes(s?.do) && typeof s.text === 'string' && s.text).map(s => s.text); for (const t of all) if (/^\s*(?:\d[ -]?){4,8}\s*$/.test(t) || /^(?=\S*\d)(?=\S*\p{L})\S{6,64}$/u.test(t.trim())) if (!holds(this.#said, t.trim())) this.#seen.add(t.trim()); return all }

  // The person said something. more: it changes work that is under way.
  asked(text, { more = false } = {}) {
    if (!more) { this.#close('left'); this.hush = false; this.#job = { at: Date.now(), steps: 0, failed: 0 } } if (secret(text, { person: true })) { this.hush = true; for (const v of values(text)) this.#seen.add(v) } else this.#said = more ? `${this.#said}\n${text}` : String(text)        // from here on, nothing of this piece of work is written out
    this.#put(more ? `${clock(Date.now())}   you added: ${this.#safe(text, true)}` : `\n${clock(Date.now())} YOU: ${this.#safe(text, true)}`)
  }
  // One tool call, with what came of it.
  step({ name, args = {}, result = {}, ms }) {
    if (inFile(name)) return this.#file(name, args ?? {}, result ?? {}, ms)
    const steps = args.steps?.list ?? (Array.isArray(args.steps) ? args.steps : null), typed = this.#typed(steps ?? []), hide = t => typed.reduce((x, w) => x.split(w).join('…').split(clip(w, 80)).join('…'), String(t)), bad = result?.error || result?.problem || (result?.status && !['done', 'stopped', 'new_instruction'].includes(result.status) ? `${result.status}. ${result.note ?? ''}` : ''), now = result?.now ?? result ?? {}; if (this.#job) { this.#job.steps++; if (bad) this.#job.failed++ }
    const what = steps ? steps.map(s => `${s.do ?? 'show'} ${[s.name && `“${s.name}”`, s.on !== undefined && `number ${s.on}`, typeof s.x === 'number' && `at ${Math.round(s.x)}, ${Math.round(s.y)}`, s.keys && (s.keys.at(-1)?.length === 1 && !/cmd|ctrl|control|command|alt|option/i.test(s.keys.join()) ? 'one character' : s.keys.join('+')), s.until && `until “${s.until}”`, s.text !== undefined && (s.do === 'choose' ? `“${clip(s.text, 80)}”` : `${String(s.text).length} characters`), s.say].filter(Boolean).join(' ')}`.trim()).join('; ') : Object.entries(args).filter(([k, v]) => k !== 'closing' && k !== 'code' && ['string', 'number', 'boolean'].includes(typeof v) && v !== '').map(([k, v]) => `${k} ${clip(v, 200)}`).join(', ')
    this.#put(`${clock(Date.now() - ms)}   ${name}${what ? `: ${this.#safe(what)}` : ''} (${(ms / 1000).toFixed(1)} s) ${bad ? `FAILED: ${this.#safe(hide(bad).replace(/The field shows "(?:[^"\\]|\\.)*"/g, 'The field shows something else'))}` : result?.status === 'stopped' ? 'stopped by you' : result?.status === 'new_instruction' ? 'cut, because you said something' : 'ok'}${now.page || now.window ? `, now on “${this.#safe(hide(clip(now.page ?? now.window, 80)))}”` : ''}`)
  }
  // Whole letters and tables go through these calls. None of it is written, also not where a fault quotes it.
  #file(name, args, result, ms) {
    if (this.#job) { this.#job.steps++; if (result.error) this.#job.failed++ } const { what, place } = told(name, args, result), many = result.written ? amount({ ...result, did: (result.did ?? []).map(d => /^(?:pronouns|swap|edit|rewrite): \d+ [a-z]+(?: changed of \d+ found| in \d+ [a-z]+)/.exec(d)?.[0]).filter(Boolean) }) : ''
    this.#put(`${clock(Date.now() - ms)}   ${name}: ${this.#safe(`${what}, ${place}`)} (${(ms / 1000).toFixed(1)} s) ${result.error ? `FAILED: ${this.#safe(bare(result.error))}` : result.status === 'stopped' ? 'stopped by you' : result.status === 'new_instruction' ? 'cut, because you said something' : `ok${many ? `, ${this.#safe(many)}` : ''}`}`)
  }
  note(text) { this.#put(`${clock(Date.now())}   ${this.#safe(clip(text, 300))}`) }
  said(text) { this.#put(`${clock(Date.now())} CLAUDIUS: ${this.#safe(text)}`) }
  // How it ended. why: one of CLASSES, or ok.
  end(why = 'ok', more = '') { this.#close(why, more) }
  #close(why, more = '') { const j = this.#job; if (!j) return; this.#job = null; if (why === 'left' && !j.steps) return; this.#put(`${clock(Date.now())} END: ${why === 'left' ? 'ok' : why}${more ? `, ${clip(more, 200)}` : ''} (${((Date.now() - j.at) / 1000).toFixed(1)} s, ${j.steps} step${j.steps === 1 ? '' : 's'}, ${j.failed} failed)`) }
  get open() { return !!this.#job }
}
const files = folder => { try { return readdirSync(folder).filter(f => NAME.test(f)).sort() } catch { return [] } }

// “That is wrong”, “no, I said ...”, “try again”: then the piece of work before was not what they wanted.
const COMPLAINT = /^(?:no,? (?:not|i (?:said|meant)|that)|that(?:[’']s| is) (?:wrong|not)|wrong\b|not (?:that|this|what)\b|i (?:said|meant)\b|you (?:did ?n[’']t|didn[’']t|forgot|missed|stopped|gave up)|it (?:did ?n[’']t|didn[’']t|doesn[’']t) work|try (?:it )?again|do it again|again\b|why (?:did|didn|don|can)|still (?:not|wrong)|(?:no,? )?(?:please )?(?:undo (?:it|that|this)|(?:put|change|turn) (?:it|that|this|them|everything|all of it) back)\b)/i
// Reads the logs back, piece by piece.
export function read(folder = path.join(home, 'logs')) {
  const all = []; for (const f of files(folder)) {
    const day = NAME.exec(f)[1]; let j = null
    for (const l of readFileSync(path.join(folder, f), 'utf8').split('\n')) {
      const m = /^(\d\d:\d\d:\d\d) (YOU|CLAUDIUS|END): (.*)$/.exec(l); if (m?.[2] === 'YOU') all.push(j = { day, at: m[1], asked: m[3], said: '', end: null, failed: [] })
      else if (j && m?.[2] === 'CLAUDIUS') j.said = m[3]; else if (j && m?.[2] === 'END') { const e = /^(\w+)(?:, (.*?))? \(([\d.]+) s, (\d+) steps?, (\d+) failed\)$/.exec(m[3]); if (e) Object.assign(j, { end: e[1], why: e[2] ?? '', s: Number(e[3]), steps: Number(e[4]) }) }
      else if (j && / FAILED: /.test(l)) j.failed.push(l.slice(l.indexOf(' FAILED: ') + 9))
    }
  }
  // Without an end, and with something after it: Claudius itself was closed or broke off.
  all.slice(0, -1).forEach(j => { if (!j.end && j.at) Object.assign(j, { end: 'broke', why: 'Claudius was closed in the middle of it', s: j.s ?? '?', steps: j.steps ?? '?' }) })
  // What the person says next is the best judge of what came before.
  all.forEach((j, i) => { const next = all[i + 1]; if (j.end && ['ok', 'asked', 'handed'].includes(j.end) && j.steps && next?.day === j.day && COMPLAINT.test(next.asked)) { j.end = 'wrong'; j.why = `then you said: ${clip(next.asked, 80)}` } })
  return all
}
// For “node start.mjs faults”: how often it went wrong, in what way, and the last ones of each kind.
export function faults(folder = path.join(home, 'logs'), { most = 5 } = {}) {
  const all = [...read(folder), ...read(path.join(folder, 'helpers')).map(j => ({ ...j, asked: `(helper) ${j.asked}` }))].filter(j => j.end).sort((a, b) => `${a.day} ${a.at}` < `${b.day} ${b.at}` ? -1 : 1), bad = all.filter(j => CLASSES[j.end]); if (!all.length) return 'There is nothing in the logs yet.'
  const why = new Map(); for (const j of all) for (const f of new Set(j.failed.map(f => clip(f.replace(/“[^”]*”/g, '“…”').replace(/\d+(?:\.\d+)?/g, 'N'), 90)))) why.set(f, (why.get(f) ?? 0) + 1)
  const out = [`${all.length} pieces of work since ${all[0].day}: ${all.length - bad.length} went through, ${bad.length} did not.`]
  for (const [k, text] of Object.entries(CLASSES)) { const mine = bad.filter(j => j.end === k); if (!mine.length) continue; out.push('', `${text}: ${mine.length}`); for (const j of mine.slice(-most).reverse()) out.push(`  ${j.day} ${j.at}  ${clip(j.asked, 90)}  (${j.s} s, ${j.steps} steps)${j.why ? `\n      ${clip(j.why, 160)}` : ''}${j.said ? `\n      It said: ${clip(j.said, 160)}` : ''}`) }
  const steps = [...why].sort((a, b) => b[1] - a[1]).slice(0, 8); if (steps.length) out.push('', 'What failed most, in how many pieces of work:', ...steps.map(([f, n]) => `  ${n}  ${f}`))
  return out.join('\n')
}
