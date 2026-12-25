// From two recognisers to one sentence, without any model. The first one (a) is good at whole sentences and takes no list of
// names; the second one (b) knows the names it was given and is worse at the rest. Also here: what is still doubtful, and
// which words of a repaired sentence may be used. Words come as [word, from, to, sure]: seconds, and 0 to 1.
const split = t => String(t ?? '').split(/\s+/).filter(Boolean), sq = t => String(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '')
// Letters that sound alike become one letter, so that “Zatero” and “Zotero” are close.
const sound = t => sq(t).replace(/ph/g, 'f').replace(/ck|c|q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/[aeiouy]+/g, 'a').replace(/(.)\1+/g, '$1')
function far(a, b) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q } return p[b.length] }
export const like = (a, b) => { const r = (x, y) => 1 - far(x, y) / Math.max(x.length, y.length, 1); return (r(sq(a), sq(b)) + r(sound(a), sound(b))) / 2 }

// Words that turn a sentence around. They stay as the first recogniser heard them. Every “…n’t” belongs to them.
const NOT = /^(no|not|never|cannot|(do|does|did|wo|ca|is|are|was|were|should|could|would|had|has|have|must|need|ai|might|ought|sha|dare)nt|without|neither|nor|nowhere|hardly|barely|unless|except|stop|cancel|delete|remove|send|pay|buy|nobody|none|nothing|ohne|nicht|nichts|kein(e[nrms]?)?|nie|niemals|niemand|nein|لا|لن|لم|ما|مش|مو|غير|ليس|ليست|بدون)$/
export const turns = w => NOT.test(sq(w)) || /\p{L}n['’]t\P{L}*$/iu.test(w)
// “legal” and “illegal”, “include” and “exclude”, “useful” and “useless” sound alike and mean the opposite.
const FRONT = /^(under|inter|exter|down|out|non|dis|des|mis|un|in|il|im|ir|de|en|em|ex|up|as|at|ac)(?=\p{L}{3})/u, BACKS = /(ful|less)$/, opposite = (a, b) => { const x = sq(a), y = sq(b); if (x === y) return false; const roots = w => [w, w.replace(FRONT, '')], end = w => w.replace(BACKS, ''); return roots(x).some(p => p.length > 2 && roots(y).includes(p)) || BACKS.test(x) && BACKS.test(y) && end(x) === end(y) }
// Sounds without a meaning. In German “um” and “er” are words, so those count only in English. In capitals it is never one: “the ER”, “in MM”. lang: what the recogniser was set to; without it only the sounds that are no word anywhere.
const NOISE = /^(u+h+m+|u+m{2,}|u+h{2,}|h+m{2,}|m{3,}|e+h+m+|e+r+m{2,}|a+h+m+|euh+|ا+ه+|ا?م{3,}|هم{2,})$/, UM = /^(u+m+|u+h+|e+r+m*|a+h+|mm|hm)$/
const filler = (w, lang) => { const s = sq(w); return !/^\P{L}*\p{Lu}{2,}\P{L}*$/u.test(w) && (NOISE.test(s) || UM.test(s) && (/^en/i.test(lang ?? '') || s === 'ah' && /^de/i.test(lang ?? ''))) }
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }, ORDER = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }
// “fifteen”, “15” and “15th” are the same number. Null for a word that is none.
const number = w => { const s = sq(w), i = ONES.indexOf(s); return i >= 0 ? String(i) : s in TENS ? String(TENS[s]) : s in ORDER ? String(ORDER[s]) : /^\d+(st|nd|rd|th)$/.test(s) ? String(parseInt(s, 10)) : /\d/.test(s) || ['hundred', 'thousand', 'million', 'billion'].includes(s) ? s : null }
const same = (a, b) => sq(a) === sq(b) || (number(a) !== null && number(a) === number(b)), weighs = w => turns(w) || number(w) !== null

// Which word of x stands for which word of y: pairs of places, in order. The rest was changed.
function pairs(x, y) {
  const n = x.length, m = y.length, t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = same(x[i], y[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const out = []; for (let i = 0, j = 0; i < n && j < m;) if (same(x[i], y[j])) out.push([i++, j++]); else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++
  return out
}
// The places where they differ: [from, to) in x, and [from, to) in y.
export function changes(x, y) { const out = []; let i = 0, j = 0; for (const [a, b] of [...pairs(x, y), [x.length, y.length]]) { if (a > i || b > j) out.push([i, a, j, b]); i = a + 1; j = b + 1 } return out }

// While the person still speaks, the words of the second recogniser are guesses with rough times (sure is -1). They get their
// times from the same words of the first one, and what stands between them shares the time between them.
export function settle(b = [], a = []) {
  if (!b.some(w => w[3] < 0)) return b
  const out = b.map(w => [...w]), at = new Map(pairs(b.map(w => w[0]), a.map(w => w[0]))), rough = i => out[i]?.[3] < 0 && !at.has(i); for (const [i, j] of at) if (b[i][3] < 0) { out[i][1] = a[j][1]; out[i][2] = a[j][2] }
  for (let i = 0; i < out.length; i++) if (rough(i)) { let k = i; while (rough(k)) k++; const from = i ? out[i - 1][2] : a[0]?.[1] ?? 0, to = k < out.length ? out[k][1] : Math.max(a.at(-1)?.[2] ?? 0, from); for (let q = i; q < k; q++) { out[q][1] = from + (to - from) * (q - i) / (k - i); out[q][2] = from + (to - from) * (q - i + 1) / (k - i) } i = k }
  for (const w of out) if (w[3] < 0) w[3] = 0.8; return out
}

// Long speech is repaired in pieces while the person goes on. A piece ends with a sentence, but not when the next one begins by
// taking something back: “Ask Ben. No, I mean Anna.” belongs together. Gives the places where a piece may end. done: nothing more comes.
const TAKES = /^(no|nope|sorry|wait|actually|rather|i mean|i meant|make (it|that)|or rather|scratch that)\b/
export function ends(words, done = false) {
  const out = [], first = i => words.slice(i, i + 3).map(sq).join(' ').replace(/^(u+m+|u+h+|ah|oh) /, '')
  for (let i = 1; i < words.length; i++) if (/[.!?…]["”’)]*$/.test(words[i - 1]) && (done || words.length - i >= 3) && !TAKES.test(first(i))) out.push(i)
  return done && words.length ? [...out, words.length] : out
}
// The part of what was heard that belongs to the words from i to j of the first recogniser.
export function part(heard, i, j) {
  const a = heard.a ?? [], b = heard.b ?? [], both = pairs(a.map(w => w[0]), b.map(w => w[0])), from = (both.findLast(([x]) => x < i)?.[1] ?? -1) + 1, to = both.find(([x]) => x >= j)?.[1] ?? b.length, w = a.slice(i, j), t0 = w[0]?.[1] ?? 0, t1 = w.at(-1)?.[2] ?? 0
  return { ...(heard.lang && { lang: heard.lang }), a: w, b: b.slice(from, to), maybe: (heard.maybe ?? []).filter(([x, y]) => (x + y) / 2 >= t0 && (x + y) / 2 <= t1) }
}

// The words of a sentence with their times. The sentence can differ a little from the list, because words that were lost in its final form were put back.
export function timed(text, list = []) {
  const w = split(text), out = w.map(t => ({ t, from: null, to: null, sure: 0.5 })); for (const [i, j] of pairs(w, list.map(l => l[0]))) Object.assign(out[i], { from: list[j][1], to: list[j][2], sure: list[j][3] })
  for (let i = 0; i < out.length; i++) if (out[i].from === null) { let k = i; while (k < out.length && out[k].from === null) k++; const a = out[i - 1]?.to ?? list[0]?.[1] ?? 0, z = out[k]?.from ?? Math.max(list.at(-1)?.[2] ?? 0, a); for (let q = i; q < k; q++) { out[q].from = a + (z - a) * (q - i) / (k - i); out[q].to = a + (z - a) * (q - i + 1) / (k - i) } }
  return out
}
// Where a name stands in a list of words, also when it is written in more or fewer pieces: “Bing maps”, “Libre Office”.
function places(words, name) { const out = [], s = sq(name), k = split(name).length; for (let i = 0; i < words.length; i++) for (let l = 1; l <= k + 2 && i + l <= words.length; l++) { const p = sq(words.slice(i, i + l).join('')); if (p === s || p === `${s}s` && /['’]s\W*$/.test(words[i + l - 1])) { out.push([i, i + l]); break } } return out }

// “Notes”, “Messages” and “Slack” are apps and ordinary words. The second recogniser writes the app with a capital, and “notes” means notes.
const capital = t => /\p{Lu}/u.test(t), stem = w => sq(w).replace(/s$/, ''), ending = (word, name) => stem(word) === stem(name) && sq(word) !== sq(name)
export const SURE = 0.7        // below this the recogniser itself doubts a word
// The sentence of the first recogniser, with the names that the second one heard at the same moment. A name that only stands
// in the list, and that nobody heard, has to look nearly the same, and the first one must have doubted the word.
export function join(text, heard, names, { half = 0.5, alone = 0.86 } = {}) {
  let w = timed(text, heard?.a); const b = settle(heard?.b, heard?.a), bw = b.map(x => x[0]), did = [], known = names.map(sq)
  const put = (i, l, name) => { const part = w.slice(i, i + l), was = part.map(p => p.t).join(' '), end = /['’]s\W*$|[.,!?;:…]+$/u.exec(was)?.[0] ?? '', now = split(name + (/['’]s$/.test(name) ? '' : end)), from = part[0].from, to = part.at(-1).to; w.splice(i, l, ...now.map((t, q) => ({ t, from: from + (to - from) * q / now.length, to: from + (to - from) * (q + 1) / now.length, sure: 1, name: true }))); did.push({ was: was.replace(/[.,!?;:…]+$/u, ''), now: name }) }
  // The best run of words for a name. Words that turn a sentence around, and other names, are never written over.
  const best = (name, ok, need, max) => { let r = null; for (let i = 0; i < w.length; i++) for (let l = 1; l <= max && i + l <= w.length; l++) { const part = w.slice(i, i + l); if (part.some(p => p.name || turns(p.t)) || !ok(part)) continue; const p = part.map(x => x.t).join(' '); if (known.includes(sq(p)) || part.some(x => sq(name).length > 3 && sq(x.t).includes(sq(name)))) continue; const s = like(p.replace(/['’]s\W*$/, ''), name); if (s >= need - (need === half && part.some(x => x.sure < SURE) ? 0.1 : 0) && (!r || s > r.s)) r = { i, l, s } } return r }
  for (const name of [...names].sort((x, y) => y.length - x.length)) {
    const k = split(name).length
    for (const [i, j] of places(bw, name)) {
      const wrote = bw.slice(i, j).join(' ').replace(/\P{L}+$/u, ''), word = capital(name) && !capital(wrote) ? wrote : name
      const from = b[i][1], to = b[j - 1][2]; if (places(w.map(x => x.t), name).some(([p, q]) => w[p].from < to + 0.3 && w[q - 1].to > from - 0.3)) continue
      const r = best(name, part => part.every(p => { const both = Math.min(p.to, to + 0.1) - Math.max(p.from, from - 0.1); return both > 0.4 * Math.min(p.to - p.from, to - from) }), half, k + 3); if (r && !(r.l === 1 && !capital(w[r.i].t) && ending(w[r.i].t, name))) put(r.i, r.l, word)
    }
    if (sq(name).length < 4 || places(w.map(x => x.t), name).length || places(bw, name).length) continue
    const r = best(name, part => part.some(p => p.sure < SURE), alone, k + 1); if (r && !(r.l === 1 && ending(w[r.i].t, name))) put(r.i, r.l, name)        // “message” is no misheard “Messages”
  }
  w = plainly(w, bw, heard?.lang); const now = w.map(p => p.t).join(' ')
  return { text: now, did, also: b.length ? bw.join(' ') : '', unsure: w.filter(p => p.sure < SURE && !p.name).map(p => p.t.replace(/[^\p{L}\p{N}'’-]+/gu, '')).filter(Boolean) }
}

// What was heard otherwise, in few words, for Claude: “chopping” or “Joplin”. Empty when there is nothing to doubt.
export function doubts(joined, heard) {
  const w = split(joined.text), b = split(joined.also), out = []; if (b.length) for (const [i, j, p, q] of changes(w, b)) { const x = w.slice(i, j).join(' '), y = b.slice(p, q).join(' '); if (sq(x) !== sq(y)) out.push([x, y]) }
  const maybe = []; for (const [, , texts] of heard?.maybe ?? []) for (const t of texts) if (!sq(joined.text).includes(sq(t)) && !sq(joined.also).includes(sq(t))) maybe.push(t)
  out.sort((p, q) => q.some(t => split(t).some(weighs)) - p.some(t => split(t).some(weighs)))        // “not” and numbers first
  return { differ: out, maybe: [...new Set(maybe)].slice(0, 6), unsure: joined.unsure, any: out.length > 0 || joined.unsure.length > 0 }
}

// The same in words for Claude. A word that only one of them heard is told when it matters: “not”, a number, or more than a small word.
export const differences = (d, most = 5) => d.differ.map(([x, y]) => x && y ? `“${x}” may be “${y}”` : x ? split(x).some(weighs) && split(x).length < 4 && `“${x}” was heard only once` : split(y).length < 4 && split(y).some(w => weighs(w) || sq(w).length > 3) && `“${y}” may be missing`).filter(Boolean).slice(0, most)

// Names from the list that sound like a doubtful place: { heard, names }. A long list hides them, so they are pointed out.
export function near(joined, heard, names, { least = 0.56, agreed = 0.8, most = 6 } = {}) {
  const a = timed(joined.text, heard?.a), b = (heard?.b ?? []).map(x => ({ t: x[0], sure: x[3] })), out = new Map(), there = sq(joined.text), ear = (x, y) => { const p = sound(x), q = sound(y); return 1 - far(p, q) / Math.max(p.length, q.length, 1) }
  // Where both heard the same words, a name that sounds a little like them was right 4 times in 440. There it has to be nearly the same.
  const both = pairs(a.map(x => x.t), b.map(x => x.t)); for (const [i, j] of both) a[i].both = b[j].both = true
  for (const w of [a, b]) for (let i = 0; i < w.length; i++) for (let l = 1; l <= 3 && i + l <= w.length; l++) {
    const part = w.slice(i, i + l); if (part.every(p => p.sure >= 0.85) || part.some(p => turns(p.t))) continue; if (names.some(n => sq(n) === sq(part.map(x => x.t).join('')))) continue; const p = part.map(x => x.t).join(' ').replace(/[^\p{L}\p{N}'’ -]+/gu, '')
    for (const n of names) { if (sq(n).length < 4 || there.includes(sq(n)) || part.some(x => ending(x.t, n))) continue; const s = Math.max(like(p, n), ear(p, n) * 0.95); if (s >= (part.every(x => x.both) ? agreed : least) && s > (out.get(n)?.s ?? 0)) out.set(n, { s, heard: p, name: n }) }
  }
  const by = new Map(); for (const o of [...out.values()].sort((x, y) => y.s - x.s).slice(0, most)) by.set(o.heard, [...by.get(o.heard) ?? [], o.name]); return [...by].map(([heard, names]) => ({ heard, names }))
}

// “Um” and “uh” go, and “the the”, without a model. But only what is surely no word: in English, and when the second recogniser
// (b: its words) did not hear it. A doubled word needs that it heard the word once: “turn it on on Monday” is right.
// words: [{ t, … }], and at least one of them stays.
const TWICE = /^(the|a|an|i|to|and|of|in|on|is|we|it|my|with|for)$/
function plainly(words, b, lang) {
  const out = [], both = new Set(pairs(words.map(w => w.t), b).map(([i]) => i)), last = words.length - 1; let up = false
  words.forEach((w, i) => {
    const s = sq(w.t), end = /[.!?…]["”’)]*$/.test(w.t), before = out.at(-1), first = !before || /[.!?…]["”’)]*$/.test(before.t)
    if (/^en/i.test(lang ?? '') && filler(w.t, lang) && !both.has(i) && !(s === 'mm' && (!b.length || number(words[i - 1]?.t ?? '')))) {
      if (first) up ||= /^\p{Lu}/u.test(w.t); else if (end) before.t = before.t.replace(/[,;:]$/, '') + w.t.match(/[.!?…]["”’)]*$/)[0]
      else if (/,$/.test(before.t) && out.length > 1 && !/[.!?…]$/.test(out.at(-2).t)) before.t = before.t.slice(0, -1)        // “the, uh, second”, but “So, um, I think”
      return
    }
    if (before && TWICE.test(s) && sq(before.t) === s && !/\p{P}$/u.test(before.t) && (b.length ? !both.has(i) && both.has(i - 1) && (i === last || both.has(i + 1)) : s === 'the')) return void (before.t += /\p{P}+$/u.exec(w.t)?.[0] ?? '')
    out.push(up ? { ...w, t: w.t.replace(/^\p{Ll}/u, c => c.toUpperCase()) } : { ...w }); up = false
  })
  return out.length ? out : words
}

// Does the person take something back at this word? “Three, no, I mean four” does. “I actually like it”, “I am sorry about it”,
// “wait for me” and “no milk” do not, although the same words are in them. It needs something said before it, and mostly a pause.
const STOPS = /[,.;:!?…،؛؟—–-]["”’)]*$/, HINT = /^(no|nope|wait|sorry|actually|rather|correction|scratch|لا|قصدي|اقصد|عفوا|nein)$/
const DAY = /^(mon|tues|wednes|thurs|fri|satur|sun)day$/, MONTH = /^(january|february|march|april|june|july|august|september|october|november|december)$/, LINK = /^(a|an|the|at|in|on|to|for|from|with|of|by|about|my|your|his|her|our|their|this|that)$/
const kin = (a, b) => number(a) !== null && number(b) !== null || [DAY, MONTH].some(r => r.test(sq(a)) && r.test(sq(b)))        // “four hundred, no, five hundred”, “Monday no Tuesday”
export function back(words, i) {
  const s = k => sq(words[k] ?? ''), pause = STOPS.test(words[i - 1] ?? ''), cut = STOPS.test(words[i] ?? ''), said = i > 0 && words.slice(0, i).some((w, k) => !filler(w, 'en') && !HINT.test(s(k))), mean = k => s(k) === 'i' && /^meant?$/.test(s(k + 1)), make = k => s(k) === 'make' && /^(it|that)$/.test(s(k + 1)), more = mean(i + 1) || make(i + 1) || HINT.test(s(i + 1)), after = HINT.test(s(i - 1)), w = s(i)
  if (!said || i >= words.length - 1) return false
  if (mean(i)) return i + 2 < words.length && !/^(it|that|what)$/.test(s(i + 2)) && !/^(what|if|that|when|because|think|thinks|who|how|all|as|where|which|know|and|but)$/.test(s(i - 1)) || after && i + 2 < words.length
  if (make(i)) return pause || after
  // Without a comma after it, “no” takes something back only between two of a kind, or when the person begins the phrase anew:
  // “the red chairs, no the blue chairs”, “in the kitchen, no in the garage”. “We have milk, no the shop is shut” does neither.
  const lately = words.slice(Math.max(0, i - 7), i).map(sq), later = words.slice(i + 1, i + 5).map(sq), anew = LINK.test(later[0] ?? '') && lately.some((x, k) => x === later[0] && (LINK.test(later[1] ?? '') && lately[k + 1] === later[1] || later.slice(1).some(y => y.length > 3 && lately.includes(y, k + 1))))
  if (w === 'no' || w === 'nope' || w === 'لا') return more || after || !/\?\P{L}*$/u.test(words[i - 1]) && (pause && (cut || anew) || !/\.$/.test(words[i]) && kin(words[i - 1], words[i + 1]))        // “Monday? No, Tuesday” is an answer
  if (w === 'wait') return (pause || after) && (cut || more)
  if (w === 'sorry') return (pause || after) && (cut && /^(for|about)$/.test(later[0]) && lately.includes(later[0]) || !/^(about|for|that|i|but|he|she|we|they|if|to\s?hear)$/.test(s(i + 1)))        // “for Laura, sorry, for Nadia”, but not “sorry for the delay”
  if (w === 'actually') return pause && (cut || more)
  if (w === 'rather') return s(i - 1) === 'or' || pause && cut
  if (w === 'scratch') return s(i + 1) === 'that'
  if (w === 'let') return s(i + 1) === 'me' && s(i + 2) === 'rephrase'
  if (w === 'nein') return pause && (cut || s(i + 1) === 'ich' && /^mein/.test(s(i + 2)))
  return w === 'correction' && (pause || cut) || /^(قصدي|اقصد|عفوا)$/.test(w)
}
export const messy = (t, lang) => { const w = split(t); return w.some((x, i) => filler(x, lang) || back(w, i) || i > 0 && sq(x) === sq(w[i - 1]) && !number(x)) }
// Words that are said twice by mistake. Any other that both recognisers heard twice was meant so: “turn it on on Monday”, “very very good”.
const STUTTER = /^(the|a|an|i|we|my|to|and|of|with|for|you|he|she|they|so|but|if|or)$/
// Said, but not with a meaning of its own: these do not count as something that was taken back.
const TAKING = /^(no|nope|wait|sorry|actually|rather|or|i|mean|meant|make|it|that|scratch|correction|let|me|rephrase|لا|قصدي|اقصد|عفوا|nein|ich|meine|und|and|oh)$/

// Which words of the repair may be used? Nothing may come from nowhere, get lost or turn around. Each change is looked at by
// itself, and a bad one stays out: then the words that were heard stand there. Gives { text, refused }, and text is null when
// nothing of it can be used. also, maybe: what else was heard. firm: words that nobody doubted.
// Both heard the same word, and one of them was sure.
export const firm = (joined, heard) => { const w = timed(joined.text, heard?.a), b = heard?.b ?? [], both = new Map(pairs(w.map(x => x.t), b.map(x => x[0]))); return b.length ? w.map((x, i) => both.has(i) && (x.sure >= 0.85 || b[both.get(i)][3] >= 0.9)) : [] }
const SMALL = /^(a|an|the|this|that|these|those)$/
export function mended(after, before, { also = '', maybe = [], names = [], firm = [], lang = null } = {}) {
  const no = why => ({ text: null, refused: [why] }); if (!after?.trim() || /[\n\r<>{}\t]/.test(after)) return no('shape')
  const kept = split(before).map((w, i) => ({ w, firm: !!firm[i] })).filter(k => sq(k.w)), x = kept.map(k => k.w), y = split(after).filter(w => sq(w)), others = [also, ...maybe].filter(Boolean), low = s => s.map(sq).join(' ')
  if (y.length > x.length + 6) return no('longer')
  const heardThere = part => { const s = part.map(sq).join(''); return s.length > 0 && others.some(o => places(split(o), part.join(' ')).length) }, name = part => names.some(n => sq(n) === sq(part.join('')))
  const all = changes(x, y), gone = new Set(all.flatMap(([i, j]) => Array.from({ length: j - i }, (_, k) => i + k))), nots = l => l.filter(turns).map(sq).sort().join(' '), app = w => names.some(n => sq(n) === sq(w)) && capital(w)
  // Was something in this place really taken back? The words that say so are gone too, and there is something that was taken back.
  // That stood before them: of “20 minutes, no, 30 minutes” the 30 stays.
  const taken = (i, j) => { let at = -1; for (let k = i; k < Math.min(j + 3, x.length); k++) if (gone.has(k) && back(x, k)) { at = k; break } return at >= 0 && [...gone].some(k => k < at && k >= at - 8 && !HINT.test(sq(x[k])) && !/^(or|and|oh|und)$/.test(sq(x[k])) && !filler(x[k], lang)) && x.slice(i, j).some(w => !TAKING.test(sq(w)) && !filler(w, lang)) }
  let backs = false, left = []        // left: what was said in the last place that was taken back
  // One place that was changed: null when it may stay, otherwise why not.
  const wrong = ([i, j, p, q]) => {
    const was = x.slice(i, j).filter((w, n) => !filler(w, lang) || kept[i + n].firm || i + n === 0 && /^ا+ه+$/.test(sq(w))), now = y.slice(p, q), a = was.join(' '), z = now.join(' ')
    if (!was.length && !now.length) return null
    // A word said twice in a row, once by mistake.
    if (was.length && !now.length && was.every((w, n) => same(w, x[j + n] ?? '') || same(w, x[i - was.length + n] ?? ''))) return kept.slice(i, j).every(k => k.firm && !STUTTER.test(sq(k.w))) ? `said twice: ${a}` : null
    const took = was.length > 0 && taken(i, j)
    if (!now.length) { if (!took) return `lost: ${a}`; backs = true; left = was; return null }
    if (!was.length && left.length && now.length <= 3 && now.every(w => !weighs(w) && left.some(v => sq(v) === sq(w)))) return null        // “two cakes, actually make it three” is “three cakes”
    if (!was.length) return now.length > 3 || !heardThere(now) ? `added: ${z}` : null
    if (took) { backs = true; left = was; if (now.every(w => was.some(v => same(v, w)))) return null }
    else if (nots(was) !== nots(now) || now.some(w => was.some(v => opposite(v, w)))) return `turned around: ${z}`
    if (kept.slice(i, j).every(k => k.firm)) return `nobody doubted: ${a}`
    if (was.length === 1 && now.length === 1 && SMALL.test(sq(a)) && SMALL.test(sq(z))) return `small word: ${z}`
    if (!heardThere(now) && sq(now.join('')).length > sq(was.join('')).length * 1.6 + 1) return `not heard: ${z}`
    if (was.length === 1 && now.length === 1 && app(now[0]) && !capital(a) && ending(a, z) && !others.some(o => split(o).some(w => sq(w) === sq(z) && capital(w)))) return `an ordinary word: ${a}`
    // What stands there now has to sound like what was heard there, or the other one heard it. For a name this is stricter.
    const wide = x.slice(Math.max(0, i - 1), j + 1).join(' ')
    if (heardThere(now) || like(a, z) >= (name(now) || now.some(w => name([w])) ? 0.55 : 0.45) || name(now) && like(wide, z) >= 0.55) return null
    return now.length < was.length && now.every(w => was.some((v, n) => same(v, w) || like(v, w) >= 0.55 || like(was.slice(n, n + 2).join(' '), w) >= 0.55)) ? null : `not heard: ${z}`
  }
  const out = [], refused = []; let i = 0, j = 0, kept_ = false        // kept_: the repair left these words out, and they stay. Then the next one does not begin the sentence.
  for (const c of [...all, [x.length, x.length, y.length, y.length]]) { while (i < c[0]) { out.push(kept_ && /^\p{Lu}/u.test(y[j]) && /^\p{Ll}/u.test(x[i]) ? y[j].replace(/^\p{Lu}/u, l => l.toLowerCase()) : y[j]); kept_ = false; i++; j++ } if (c[0] === x.length && c[2] === y.length) break; const why = wrong(c); if (why) { refused.push(why); out.push(...x.slice(c[0], c[1])); kept_ = c[2] === c[3] } else out.push(...y.slice(c[2], c[3])); i = c[1]; j = c[3] }
  // Something was taken back, and what the repair puts there instead is refused: then half a sentence would be left.
  if (backs && refused.some(r => r.startsWith('added'))) return no(refused.join('; '))
  // Words that were moved: one half of the change refused, the other taken, and they would stand there twice.
  const often = l => { const m = new Map(); for (const w of l) m.set(sq(w), (m.get(sq(w)) ?? 0) + 1); return m }, ox = often(x), oy = often(y)
  if (refused.length) for (const [w, n] of often(out)) if (n > Math.max(ox.get(w) ?? 0, oy.get(w) ?? 0)) return no(`twice: ${w}`)
  // “not”, “delete” and numbers: exactly those that were there. A number that was taken back may go when another one stands, and a “no” only as part of taking back.
  const count = l => { const m = new Map(); for (const w of l) { const k = number(w) ?? (NOT.test(sq(w)) ? sq(w) : null); if (k) m.set(k, (m.get(k) ?? 0) + 1) } return m }, X = count(x), Y = count(out)
  for (const [k, n] of Y) if (n > (X.get(k) ?? 0)) return no(`new: ${k}`)
  for (const [k, n] of X) { const m = Y.get(k) ?? 0; if (n <= m) continue; if (!backs || (/\d/.test(k) ? ![...Y.keys()].some(v => /\d/.test(v)) : !(/^(no|لا|nein)$/.test(k) && n - m === 1))) return no(`lost: ${k}`) }
  // Where the words that were heard stay, the sentence can begin with a small letter or miss its end.
  let text = out.join(' '); if (refused.length) { if (low(out) === low(x)) return { text: before, refused }; const end = /[.!?]+$/.exec(before)?.[0]; if (end && !/[.!?,;:…]$/.test(text)) text += end }
  if (refused.length && /^\p{Lu}/u.test(after) && /^\p{Ll}/u.test(text)) text = text[0].toUpperCase() + text.slice(1)
  return { text: text || null, refused }
}
