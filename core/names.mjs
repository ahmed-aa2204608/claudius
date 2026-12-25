// The names that are likely in what the person says next: words they taught it or corrected, people and things from the last
// messages, open apps, and names in window titles. The list for speech recognition has room for 100. The person's own words are
// kept in one small file on this computer. Nothing is ever learned from a page or a window: only from the person.
import path from 'node:path'
import { blockedReason, unseen } from './guard.mjs'
import { changes, like } from './heard.mjs'
import { home } from './place.mjs'
import { load, save } from './store.mjs'
import { SECRET } from './words.mjs'

const MOST = 200, bare = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), trim = s => String(s ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, '').replace(/\s+/g, ' ')
// Something that looks like a code or a password is no name.
const secret = s => SECRET.test(s) || /\d{5,}/.test(s) || s.split(' ').some(w => w.length >= 8 && /\d/.test(w) && /\p{L}/u.test(w) && !/^[\p{L}-]+-?\d{1,2}$/u.test(w))
// A capital letter that is not only the beginning of a sentence, or one inside the word: a name.
const named = s => /(^|\s)\p{Lu}/u.test(s) || /\p{Ll}\p{Lu}/u.test(s)
const PLAIN = new Set('i a the untitled new tab home inbox document documents window settings general search all file edit view page start welcome open save copy draft private incognito monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december today'.split(' '))

const plain = s => s.split(' ').every(w => PLAIN.has(bare(w)))

// Names in a title or a message: words with a capital, up to three in a row. The first word of a phrase has one anyway, so it counts only together with the next, or when it stands alone.
export function namesIn(text, { alone = true } = {}) {
  const out = []
  for (const part of String(text ?? '').replace(/\.(?:docx?|xlsx?|pptx?|pdf|txt|md|csv|pages|numbers|key|png|jpe?g|html?|m?js|swift|py)\b/gi, '').split(/\s+[-–—|·•:/]\s+|[()[\]{}"“”«»,;:!?/|]+|\.\s+|\s[-–—]|\.$/)) {
    const w = part.trim().split(/\s+/).filter(Boolean); let run = []
    const end = i => { const first = i - run.length === 0; if (run.length && run.length <= 3) { const n = trim(run.join(' ')); if (n.length >= 3 && n.length <= 30 && !plain(n) && !(run.length === 1 && (/^\d/.test(n) || first && (!alone || w.length > 1) && !/\p{Ll}\p{Lu}/u.test(n)))) out.push(n) } run = [] }
    w.forEach((x, i) => { if (/^[^\p{L}]*\p{Lu}/u.test(x) || /\p{Ll}\p{Lu}/u.test(x)) run.push(x); else end(i) }); end(w.length)
  }
  return [...new Set(out)].filter(n => !secret(n))
}

// “No, I said Inkscape”, “not chopping, Joplin”, “it is spelled K R I T A”: what they meant, and what had been written. Null when it is something else.
export function corrected(text, before) {
  const t = String(text ?? '').trim().replace(/[.!]+$/, ''), was = String(before ?? '').split(/\s+/).filter(Boolean); if (!t || !was.length || t.length > 90) return null
  const letters = /(?:spelled|spelt|written)(?: like this| as)?[:,]?\s+((?:\p{L}[\s.,-]+){2,}\p{L})$/iu.exec(t)
  let now = null, old = null, m
  if (letters) { const s = letters[1].replace(/[^\p{L}]+/gu, ''); now = s[0].toUpperCase() + s.slice(1).toLowerCase() }
  else if ((m = /^(?:no[,.]?\s+)?not\s+(.+?)(?:,|\s+but)\s+(.+)$/i.exec(t))) { old = trim(m[1]); now = trim(m[2]) }
  else if ((m = /^(?:no[,.]?\s+|sorry[,.]?\s+)?(?:i said|i meant|i mean|it['’]?s called|it is called|the name is|it should (?:be|say)|you (?:heard|wrote) it wrong,? it['’]?s)\s+(.+?)(?:,?\s+(?:and )?not\s+(.+))?$/i.exec(t))) { now = trim(m[1]); old = m[2] ? trim(m[2]) : null }
  if (!now || now.split(' ').length > 3 || !named(now) || plain(now) || secret(now)) return null
  // Something in what was written has to sound like it. Otherwise they changed their mind, and that is no mishearing.
  let best = null; for (let i = 0; i < was.length; i++) for (let l = 1; l <= now.split(' ').length + 2 && i + l <= was.length; l++) { const p = trim(was.slice(i, i + l).join(' ')); if (!p) continue; const s = old && bare(p) === bare(old) ? 1 : like(p, now); if (s >= 0.5 && (!best || s > best.s)) best = { s, p } }
  return best && best.p !== now ? { word: now, heard: best.p } : null
}
// They typed again what they had said, with other words in it: those were misheard.
export function retyped(typed, spoken) {
  const x = String(spoken ?? '').split(/\s+/).filter(Boolean), y = String(typed ?? '').split(/\s+/).filter(Boolean); if (x.length < 3 || y.length < 3) return []
  const all = changes(x, y), kept = x.length - all.reduce((n, [i, j]) => n + j - i, 0); if (!all.length || kept / x.length < 0.5 || all.length > 3) return []
  return all.map(([i, j, p, q]) => ({ heard: trim(x.slice(i, j).join(' ')), word: trim(y.slice(p, q).join(' ')), first: p === 0 })).filter(c => c.heard && c.word && c.word.split(' ').length <= 3 && c.heard.split(' ').length <= 4 && named(c.word) && !plain(c.word) && !(c.first && !/\p{Ll}\p{Lu}/u.test(c.word)) && like(c.heard, c.word) >= 0.45 && !secret(c.word)).map(({ heard, word }) => ({ heard, word }))
}

export class Names {
  #file; #seen = { at: 0, windows: [], apps: [] }
  constructor({ file = path.join(home, 'names.json'), driver = null, avoid = () => null } = {}) {
    Object.assign(this, { driver, avoid }); this.#file = file
    const kept = load(file, []); this.own = (Array.isArray(kept) ? kept : []).filter(o => typeof o?.word === 'string').map(o => ({ word: o.word, heard: Array.isArray(o.heard) ? o.heard.filter(h => typeof h === 'string').slice(0, 6) : [] })).slice(0, MOST)
  }
  // Newest first. Gives why not, or null. heard: what recognition had written instead.
  add(word, heard = null) {
    word = trim(word); if (word.length < 2 || word.length > 40 || word.split(' ').length > 4) return 'Give one name or a few words.'; if (secret(word)) return 'I don’t keep passwords, codes or card numbers.'
    const old = this.own.find(o => bare(o.word) === bare(word)), all = [...new Set([...heard && bare(heard) !== bare(word) && !secret(heard) ? [heard] : [], ...old?.heard ?? []])].slice(0, 6)
    this.own = [{ word, heard: all }, ...this.own.filter(o => o !== old)].slice(0, MOST); save(this.#file, this.own); return null
  }
  drop(word) { const n = this.own.length; this.own = this.own.filter(o => bare(o.word) !== bare(word)); if (this.own.length === n) return false; save(this.#file, this.own); return true }
  // Learns from a message that corrects the one before. Gives the new words.
  learn(text, before, typed = false) { const got = [corrected(text, before), ...typed ? retyped(text, before) : []].filter(Boolean), fresh = got.filter(g => !this.own.some(o => o.word === g.word)); for (const g of got) this.add(g.word, g.heard); return fresh }

  // What is open now. It may not hold anybody up, so after a moment the list of the last time counts.
  async look(within = 250) {
    if (!this.driver || Date.now() - this.#seen.at < 1500) return this.#seen
    const read = Promise.all([this.driver.call('list_windows', { on_screen_only: true }), this.driver.call('list_apps')]).then(([w, a]) => {
      const apps = (a?.data?.apps ?? []).filter(x => x.pid && x.bundle_id), of = new Map(apps.map(x => [x.pid, x])), mine = this.avoid()
      const only = process.env.CLAUDIUS_ONLY, ok = x => x && !hidden(x) && (!only || x.name === only), list = (w?.data?.windows ?? []).filter(x => (x.layer ?? 0) === 0 && (x.bounds?.height ?? 0) > 150 && x.pid !== mine && ok(of.get(x.pid) ?? { name: x.app_name })).sort((p, q) => (q.z_index ?? 0) - (p.z_index ?? 0))
      const open = new Set(list.map(x => x.app_name)); this.#seen = { at: Date.now(), windows: [...new Set(list.filter(x => !/\b(private|incognito|inprivate)\b/i.test(x.title ?? '') && !money(x.title ?? '')).slice(0, 12).flatMap(x => namesIn(x.title)))].filter(n => !open.has(n)).slice(0, 30), apps: [...open].filter(Boolean).slice(0, 30) }
    }).catch(() => {})
    await Promise.race([read, new Promise(r => setTimeout(r, within).unref?.())]); return this.#seen
  }
  // said: the last messages of the person, newest last. In the order in which they matter, because recognition takes only the first hundred.
  async likely(said = [], within) {
    const { windows, apps } = await this.look(within), before = [...new Set(said.slice(-6).reverse().flatMap(t => namesIn(t, { alone: false })))].slice(0, 20), seen = new Set(), pick = l => l.filter(n => { const k = bare(n); return k && !seen.has(k) && seen.add(k) })
    const own = pick(this.own.map(o => o.word)), talk = pick(before), a = pick(apps), w = pick(windows)
    return { own_words: own.slice(0, 60), said_before: talk, apps: a, open_windows: w }
  }
  // Mishearings that were corrected before, for a sentence that has one of them.
  known(text) { const t = ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `; return this.own.flatMap(o => o.heard.filter(h => t.includes(` ${h.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `)).map(h => ({ heard: h, name: o.word }))) }
}
// Password apps, banks and macOS's own questions: not even the title of their window. A browser window with a bank in its title neither.
const hidden = app => unseen(app), money = title => /passwords|money/.test(blockedReason({ name: title }) ?? '')
