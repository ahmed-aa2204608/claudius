// How the bar moves: one tablet under the mark (a parachute, called wreath in the code), and the light that writes the answer.
// The size of the tablet follows the state, never the words. It is told once where to go, and a spring brings it there:
// here the page draws that, and the Mac app gets the same goal once, for the glass behind it.
import { Spring, Wreath, clamp } from '/feel.js'

const $ = id => document.getElementById(id), body = document.body, still = matchMedia('(prefers-reduced-motion:reduce)'), S = 56, TOP = 30, TALL = 860        // S: the size of the wreath. TALL: as high as the tablet's clear ground
const shell = window.webkit?.messageHandlers?.claudius, wreath = new Wreath(), g = $('wreath').getContext('2d'), px = Math.max(2, devicePixelRatio || 1) * S; $('wreath').width = $('wreath').height = px; body.classList.toggle('shell', !!shell)
// The Mac app draws the ground of the tablet itself and moves it. Then the page only puts its words in their final place.
const theirs = !!shell && !!window.claudiusDraws; body.classList.toggle('bare', theirs)
const move = (at, bounce = 0.06) => new Spring(at, 0.3, bounce), w = move(56), h = move(28), r = move(14, 0), y = move(96, 0), seen = new Spring(0, 0.12), px_ = new Spring(0, 0.26, 0.15), py_ = new Spring(0, 0.26, 0.15), level = new Spring(0, 0.1)
let rolling = 0, strip = {}, running = false, then = 0, awake = 0, told = '', work = false, pen = null, shut = 0, job = null, count = null, goal = { kind: 'none', w: 56, h: 28, y: 96 }

export function wake(ms = 0) { awake = Math.max(awake, performance.now() + ms); if (rolling) live(); if (!running) { running = true; then = performance.now(); requestAnimationFrame(tick) } }
const nest = () => { const b = $('tips').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 + 19 } }        // where the light hangs, under the canopy

// ---- the tablet: nothing, a small pill, or the full width with a head and perhaps a page
export function shape(next) {
  const was = goal; goal = { ...goal, ...next }; if (goal.kind === 'none') { goal.w = 56; goal.h = 28 }
  if (was.kind === goal.kind && was.w === goal.w && was.h === goal.h && was.y === goal.y && was.page === goal.page) return tell()
  body.dataset.kind = goal.kind; if (theirs) { $('tab').style.transform = `translateY(${goal.y}px)`; return tell() }
  const round = goal.kind === 'full' ? 22 : 14; w.go(goal.w); h.go(goal.h); r.go(round); y.go(goal.y); seen.go(goal.kind === 'none' ? 0 : 1)
  const calm = still.matches || document.hidden, home = goal.kind === 'none' && was.kind !== 'none' && !calm; for (const s of [w, h, y]) s.set(home ? 0.2 : 0.3, home || s === y ? 0 : 0.06)
  if (home) { w.set(0.17); h.go(28); r.go(14); w.go(56); y.go(goal.y - 24); from = Math.max(57, w.at); held = 0.05 } leaving = home
  if (calm) for (const s of [w, h, r, y, seen]) s.jump(s.to)
  if (was.kind === 'none' && goal.kind !== 'none' && !still.matches) { w.jump(Math.min(120, goal.w)).go(goal.w); h.jump(28).go(goal.h); r.jump(14).go(round) }        // it opens out of the wreath
  wake(300); tell()
}
// Put away, it goes back into the wreath: first the words go out while it stands still, then it gets lower and narrower at the
// same time, so that it is never a long bar, up behind the disc. It fades with its width, and nothing is left of it when it is as
// wide as the disc. The Mac app does the same (Ground in mac/Look.swift).
let leaving = false, from = 57, held = 0
function homeward() { const k = (w.at - 56) / (from - 56); seen.jump(clamp(k * 2)); if (k < 0.01) { seen.jump(0); leaving = false } else seen.to = 1 }
export const place = () => goal
export function enter() { if (!still.matches && !theirs) { const { kind } = goal; if (kind !== 'none') { w.jump(56).go(goal.w); h.jump(28).go(goal.h); seen.jump(0).go(1) } $('tips').classList.remove('pop'); void $('tips').offsetWidth; $('tips').classList.add('pop'); wake(400) } }
// Tells the Mac app where the tablet will be, and which other places take clicks. Once for each change, not for each picture.
function tell() {
  if (!shell) return
  const mid = innerWidth / 2, on = goal.kind !== 'none', lights = $('jobs').hidden ? [] : [[mid - 50, 62, 36, 34]]
  const m = { do: 'shape', solid: [[mid - 30, TOP, 60, 60], ...lights], w: Math.max(60, on ? goal.w : 0), h: (on ? goal.y + goal.h : 90) - TOP, body: { kind: goal.kind, page: !!goal.page, drop: body.classList.contains('dropping'), w: goal.w, h: goal.h, y: goal.y } }
  const s = JSON.stringify(m); if (s !== told) { told = s; shell.postMessage(m) }
}
export const repeat = tell

// ---- the wreath
export function mood(m) { clearTimeout(shut); if (m === 'stopped') { m = 'closed'; shut = setTimeout(() => mood('rest'), 900) } if (m !== wreath.mood) { wreath.calm = still.matches; wreath.set(m); wake(900) } }
export function progress(done, all) { const key = `${done}/${all}`; if (count) return void (count.after = [done, all]); if (key !== wreath.key) { wreath.key = key; wreath.progress(done, all); wake(900) } }
export function seal(on) { if (wreath.seal.to !== +on) { wreath.seal.go(+on); wake(600) } }
export function voice(v) { if (level.to !== clamp(v)) { level.go(clamp(v)); wake(300) } }
// The gores go out over the time that is left. A countdown that stands still stays as it is.
export function countdown(left) { if (left === null) { if (!count) return; const a = count.after ?? [0, 0]; count = null; wreath.key = ''; progress(...a) } else { count ??= {}; wreath.count(left); wreath.key = 'count' } wake(900) }
const gone = on => { wreath.away.go(on ? 1 : 0); body.classList.toggle('out', !!on) }        // the light is away, and with it the pointer that leans on the wreath
export function away(on) { work = on; if (on && pen) home(); gone(on || pen); wake(400) }        // the light is out on the screen

// ---- the light writes the first two lines, in 0.3 seconds. The rest comes while it does, and nobody waits for it.
const words = e => [...e.querySelectorAll('s')]
export function write(part, grow) { if (still.matches || body.dataset.kind !== 'full' || document.hidden) return; settle(); job = { part, grow, shown: 0, t: 0, left: 0 }; part.classList.add('writing'); if (!work) { const n = nest(); pen = { t: 0 }; px_.jump(n.x); py_.jump(n.y); $('pen').classList.add('on'); gone(true) } wake(700); setTimeout(() => { if (job?.part !== part) return; const g = !job.open && job.grow; settle(); if (g) g() }, 2600) }        // the time limit is for a window that is not being drawn
export const writes = part => job?.part === part
// The first block was drawn anew because more words arrived: its words are veiled again, except those already written.
export function veil(e) {
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), all = []; while (walk.nextNode()) all.push(walk.currentNode)
  let i = 0; for (const n of all) n.replaceWith(...n.data.split(/(?<=\s)(?=\S)/).map(x => { const s = document.createElement('s'); s.textContent = x; if (i++ < job.shown) s.className = 'on'; return s })); wake(100)
}
export function settle() { const j = job; job = null; j?.part.classList.remove('writing'); if (j) for (const s of words(j.part)) s.replaceWith(s.textContent); home() }
// At the last word the light goes out there and comes on again in the wreath. It never flies back over what can be read.
function home() { if (!pen) return; pen = null; $('pen').classList.remove('on'); gone(work); wake(400) }
function writing(dt) {
  if (pen) pen.t += dt; if (!job) return
  const all = words(job.part); if (!all.length) return
  const top = all[0].offsetTop, line = all.findIndex(s => s.offsetTop > top + 48), end = line < 0 ? all.length : line; job.t += dt
  const back = getComputedStyle(job.part).direction === 'rtl', foot = b => b.bottom - b.height * 0.27        // the line the letters stand on
  if (pen && !job.shown && pen.t < 0.1) { const b = all[0].getBoundingClientRect(); px_.go(back ? b.right : b.left); py_.go(foot(b)); return }
  job.left += dt * end / (job.part.children.length > 1 ? 0.2 : 0.3); while (job.shown < end && job.left >= 1) { job.left -= 1; all[job.shown++].className = 'on' }
  if (!job.rest && (job.since = (job.since ?? 0) + dt) >= 0.12) { job.rest = true; job.grow?.() }        // the tablet makes room at once. What stands below the first lines comes when their last word is there
  // The light runs just ahead of the last letter, over words that are not there yet, and never over one that can be read.
  if (pen) { const next = all[Math.min(end - 1, job.shown)], b = [...next.getClientRects()].at(-1); if (b) { const k = job.shown < end ? job.left : 1, x = back ? b.right - b.width * k - 7 : b.left + b.width * k + 7, at = foot(b); pen.off ??= [px_.at - x, py_.at - at]; const d = pen.off, less = Math.exp(-dt / 0.03); d[0] *= less; d[1] *= less; px_.jump(x + d[0]); py_.jump(at + d[1]) } }
  if (job.shown >= end) { job.left = 0; job.over = (job.over ?? 0) + dt; const more = job.part.children.length > 1; if (more && !job.open || line > 0 || job.last || job.over > 0.5) { const { grow, open } = job; job.open = true; job.part.classList.remove('writing'); if (line > 0 || job.last || more || job.over > 0.5) settle(); if (!open) grow?.() } } else job.over = 0
}
export function last(part) { if (job?.part === part) job.last = true }

// ---- one loop, which stops when nothing moves.
const quiet = [w, h, r, y, seen, level, wreath.open, wreath.away, wreath.off, wreath.fine, wreath.track, wreath.seal, ...wreath.fill]
let drawn = ''
function draw() {        // the ground and the clip follow the same spring, and nothing in the page is laid out again for it
  if (theirs) return
  const wide = Math.max(0, w.at), high = Math.max(0, h.at), c = r.at, key = `${wide.toFixed(1)} ${high.toFixed(1)} ${c.toFixed(1)} ${y.at.toFixed(1)} ${seen.at.toFixed(2)}`; if (key === drawn) return; drawn = key
  const d = $('ground').style; d.width = `${wide.toFixed(1)}px`; d.height = `${high.toFixed(1)}px`; d.borderRadius = `${c.toFixed(1)}px`; d.transform = `translateX(${(-wide / 2).toFixed(2)}px)`
  const side = (640 - wide) / 2; $('clip').style.clipPath = `inset(0 ${side.toFixed(1)}px ${(TALL - high).toFixed(1)}px round ${c.toFixed(1)}px)`; $('tab').style.transform = `translateY(${y.at.toFixed(1)}px)`; $('tab').style.opacity = clamp(seen.at).toFixed(2); $('tab').style.visibility = seen.at < 0.01 && !seen.to ? 'hidden' : 'visible'
}
function tick(now) {
  const alone = !job && !pen && !count && !leaving && performance.now() > awake && quiet.every(s => s.still), lively = ['thinking', 'working', 'asking'].includes(wreath.mood) && !still.matches
  if (alone && !(theirs && lively && !given())) { draw(); paint((now - then) / 1000); running = false; if (lively) roll(); return }
  const dt = Math.min(0.05, (now - then) / 1000) || 0; then = Math.max(then, now); requestAnimationFrame(tick)
  if (leaving && held > 0) held -= dt; else { for (const s of [w, h, r, y, seen]) s.step(dt); if (leaving) homeward() } level.step(dt)
  draw(); writing(dt)
  px_.step(dt); py_.step(dt); if (pen) $('pen').style.transform = `translate(${px_.at}px,${py_.at}px)`
  paint(dt)
}
// While only the mark moves, one turn of it is recorded and the system plays it over and over. That costs next to
// nothing. It is recorded once everything else has come to rest, at 60 pictures a second.
const film = $('roll').firstElementChild, turnKey = () => `${wreath.mood} ${wreath.away.to} ${wreath.key} ${wreath.seal.to}`
// The Mac app plays it even cheaper: it gets the pictures once, 16 in a row, and the display repeats them without either
// program doing anything. Until it has them the page goes on drawing.
const ROW = 16
function given() {
  const key = turnKey(); if (strip.key === key) return strip.ready
  const beat = wreath.beat, n = Math.round(beat * 60), mine = strip = { key, beat, n, from: wreath.t, ready: false }; film.width = px * ROW; film.height = px * Math.ceil(n / ROW); const f = film.getContext('2d')
  for (let i = 0; i < n; i++) { f.setTransform(px / S, 0, 0, px / S, i % ROW * px, Math.floor(i / ROW) * px); f.save(); f.beginPath(); f.rect(0, 0, S, S); f.clip(); f.translate(S / 2, S / 2); wreath.draw(f, S); f.restore(); wreath.step(beat / n) }
  film.toBlob(b => { const r = new FileReader(); r.onload = () => { if (strip === mine) { mine.png = r.result.split(',')[1]; mine.ready = true } }; r.readAsDataURL(b) }); return false
}
export function rolls(key) { if (rolling && strip.key === key) $('tips').classList.add('played') }        // it plays there now, so the page's own picture goes
function roll() {
  if (theirs) { shell.postMessage({ do: 'roll', key: strip.key, beat: strip.beat, n: strip.n, row: ROW, at: ((wreath.t - strip.from) % strip.beat + strip.beat) % strip.beat, ...(strip.png && { png: strip.png }) }); strip.png = null; rolling = performance.now(); return }
  const beat = wreath.beat, n = Math.round(beat * 60), key = turnKey()
  if (strip.key !== key) {
    strip = { key, from: wreath.t }; film.width = px * n; film.height = px; film.style.width = S * n + 'px'; const f = film.getContext('2d')
    for (let i = 0; i < n; i++) { f.setTransform(px / S, 0, 0, px / S, i * px, 0); f.save(); f.beginPath(); f.rect(0, 0, S, S); f.clip(); f.translate(S / 2, S / 2); wreath.draw(f, S); f.restore(); wreath.step(beat / n) }
  }
  film.style.animation = `roll ${beat}s steps(${n}) ${-((wreath.t - strip.from) % beat)}s infinite`; $('tips').classList.add('rolls'); rolling = performance.now()
}
function live() { for (let left = (performance.now() - rolling) / 1000 % wreath.beat; left > 0; left -= 1 / 60) wreath.step(Math.min(left, 1 / 60)); rolling = 0; $('tips').classList.remove('rolls', 'played'); g.canvas.width = px; paint(0); if (theirs) shell.postMessage({ do: 'roll' }) }
function paint(dt) { wreath.step(clamp(dt, 0, 0.05), level.at); g.setTransform(px / S, 0, 0, px / S, 0, 0); g.clearRect(0, 0, S, S); g.translate(S / 2, S / 2); wreath.draw(g, S) }
