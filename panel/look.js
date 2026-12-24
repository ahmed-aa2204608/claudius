// How the bar moves: its size, the wreath above it, and the light that writes the reply.
// It never holds anything up: words that wait are shown faster, not later.
import { Spring, Wreath, clamp } from '/feel.js'

const $ = id => document.getElementById(id), body = document.body, still = matchMedia('(prefers-reduced-motion:reduce)'), WIDE = 600, S = 56        // S: the size of the wreath
const shell = window.webkit?.messageHandlers?.claudius, wreath = new Wreath(), g = $('wreath').getContext('2d'), px = Math.max(2, devicePixelRatio || 1) * S; $('wreath').width = $('wreath').height = px; body.classList.toggle('shell', !!shell)
const wide = new Spring(46, 0.36, 0.16), tall = new Spring(26, 0.3, 0.1), bw = new Spring(60, 0.32, 0.08), bh = new Spring(46, 0.3, 0.08), x = new Spring(0, 0.1), y = new Spring(0, 0.12), level = new Spring(0, 0.1)
let rolling = 0, strip = {}, running = false, last = 0, awake = 0, told = '', work = false, pen = null, shut = 0, jobs = []

export function wake(ms = 0) { awake = Math.max(awake, performance.now() + ms); if (rolling) live(); if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick) } }
const ruler = (text, kind = '') => { $('ruler').className = kind; $('ruler').textContent = text; return Math.ceil($('ruler').getBoundingClientRect().width) }
const nest = () => { const r = $('tips').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }

// ---- the bar takes the size of what it shows: a few small words while it is left alone, or all of it
export function fit() {
  const small = body.classList.contains('tight'), doing = $('doing').hidden || body.classList.contains('typed') && body.dataset.state !== 'listening' ? '' : $('doing').textContent
  const row = [...$('pill').querySelectorAll('button')].filter(b => b.offsetParent).reduce((n, b) => n + b.offsetWidth + 6 + parseFloat(getComputedStyle(b).marginLeft), 0) + (small ? $('stop').offsetParent ? 17 : 24 : 24), most = WIDE - row
  const need = small ? ($('short').offsetWidth || $('askme').offsetWidth) + 2 : ruler(doing || $('text').value || $('text').placeholder) + 14
  $('doing').classList.toggle('long', !small && need > most); tall.go(small ? 26 : 46); wide.go(row + (small ? need : clamp(need, body.dataset.size === 'small' ? 60 : 250, most))); if (still.matches) { wide.jump(wide.to); tall.jump(tall.to) }
  wake(450)
}
export function enter() { if (!still.matches) { wide.jump(30); tall.jump(26); $('tips').classList.remove('pop'); void $('tips').offsetWidth; $('tips').classList.add('pop'); fit() } }        // it opens out of the wreath
new ResizeObserver(() => { bh.go($('page').offsetHeight); wake(450) }).observe($('page')); { const o = new ResizeObserver(() => wake(450)); for (const e of $('bar').children) o.observe(e) }

// ---- the wreath
export function mood(m) { clearTimeout(shut); if (m === 'stopped') { m = 'closed'; shut = setTimeout(() => mood('rest'), 900) } if (m !== wreath.mood) { wreath.set(m); wake(900) } }
export function progress(done, all) { const key = `${done}/${all}`; if (key !== wreath.key) { wreath.key = key; wreath.progress(done, all); wake(900) } }
export function voice(v) { level.go(clamp(v)); wake(300) }
const gone = on => { wreath.away.go(on ? 1 : 0); body.classList.toggle('out', !!on) }        // the light is away, and with it the pointer that leans on the wreath
export function away(on) { work = on; if (on && pen) home(true); gone(on || pen); wake(400) }        // the light is out on the screen

// ---- the light writes. The place of the text is fixed first, so that nothing jumps while you read.
const cost = s => 0.034 + 0.004 * s.length + (/[.,:!?؟،]\s*$/.test(s) ? 0.06 : 0)
export function write(p, text, last) {
  let j = jobs.find(o => o.p === p); if (!j) { settle(); const first = $('reply').dataset.new === '1'; j = { p, all: [], shown: 0, credit: 0, text: '' }; jobs = [j]; if (first) { delete $('reply').dataset.new; bw.jump(60); bh.jump(46) } }
  j.text = text; j.last = last; const words = text.split(/(?<=\s)(?=\S)/); while (j.all.length > words.length) j.all.pop().remove(); j.shown = Math.min(j.shown, j.all.length)
  words.forEach((w, i) => { let s = j.all[i]; if (!s) { s = document.createElement('s'); p.append(s); j.all.push(s) } if (s.textContent !== w) s.textContent = w })
  const line = Math.max(...text.split('\n').slice(0, 40).map(l => ruler(l, 'said'))) + 38, you = $('you').textContent ? Math.min(ruler($('you').textContent), 420) + 52 : 0; page(clamp(Math.max(line, you), 150, 560))
  if (still.matches || body.dataset.size === 'small' || body.classList.contains('menu')) return end(j)
  if (last) setTimeout(() => { if (jobs.includes(j)) end(j) }, 2600)        // also when this window is not being drawn
  if (!pen && !work && !j.shown) { const n = nest(); pen = { t: 0 }; x.jump(n.x); y.jump(n.y); $('pen').classList.add('on'); gone(true); j.credit = -0.12 }
  wake(100)
}
const page = w => { const n = Math.max(w, parseFloat($('page').style.width) || 0); if ($('page').style.width !== n + 'px') $('page').style.width = n + 'px'; bw.go(n); if (still.matches) bw.jump(n) }
// Makes room for something beside the text, such as a row of buttons.
export function wider(e) { const was = e.style.width; e.style.width = 'max-content'; const w = e.offsetWidth; e.style.width = was; page(clamp(w + 36, 150, 560)) }
export function fresh() { later = null; settle(); $('page').style.width = ''; $('reply').dataset.new = '1' }        // a new request: the next reply starts small again
export function bare() { if (!$('page').style.width) { page(168); bw.jump(168); bh.jump($('page').offsetHeight) } }        // only buttons, no text
let later = null
export function after(f) { later = f; if (!jobs.length) done() }        // once everything is written
function done() { const f = later; later = null; f?.() }
function end(j) { j.p.textContent = j.text; jobs = jobs.filter(o => o !== j); if (j.last !== false || !jobs.length) home(); if (!jobs.length) done() }
export function settle() { for (const j of jobs) j.p.textContent = j.text; jobs = []; home(); done() }
function home(now) { if (!pen) return; if (now || !$('pill').offsetParent || still.matches) { pen = null; $('pen').classList.remove('on'); gone(work) } else pen.back = 0; wake(400) }
function writing(dt) {
  const j = jobs[0]; if (pen) pen.t += dt; if (!j) return
  const left = j.all.slice(j.shown).reduce((n, s) => n + cost(s.textContent), 0), box = $('said'), low = box.scrollHeight - box.scrollTop - box.clientHeight < 60; j.credit += dt * Math.max(1, left / 0.9)
  while (j.shown < j.all.length && j.credit >= cost(j.all[j.shown].textContent)) { j.credit -= cost(j.all[j.shown].textContent); j.all[j.shown++].classList.add('on') }
  if (j.shown === j.all.length) { j.credit = Math.min(j.credit, 0); if (j.last && (j.after = (j.after ?? 0) + dt) > 0.14) return end(j) }
  if (low) box.scrollTop = 1e6
  const s = j.all[Math.max(0, j.shown - 1)]; if (!pen || !s) return
  if (!j.shown) { const r = $('page').getBoundingClientRect(); x.go(r.left + 16); return y.go(r.top + 42) }
  const r = [...s.getClientRects()].at(-1); if (!r) return; const rtl = getComputedStyle(j.p).direction === 'rtl', b = box.getBoundingClientRect(); x.go(rtl ? r.left - 9 : r.right + 7); y.go(clamp(r.top + r.height / 2, b.top + 8, b.bottom - 8))
}

// ---- one loop, which stops when nothing moves.
const settled = [wide, tall, bw, bh, level, wreath.open, wreath.away, wreath.off, wreath.track, ...wreath.fill]
function tick(t) {
  const alone = !jobs.length && !pen && performance.now() > awake && settled.every(s => s.still), lively = ['thinking', 'working', 'asking'].includes(wreath.mood) && !still.matches
  if (alone) { paint((t - last) / 1000); running = false; if (lively) roll(); return }
  const dt = Math.min(0.05, (t - last) / 1000) || 0; last = Math.max(last, t); requestAnimationFrame(tick)
  for (const s of [wide, tall, bw, bh, level]) s.step(dt)
  if (still.matches) { bw.jump(bw.to); bh.jump(bh.to) }
  writing(dt); if (pen?.back !== undefined) { const n = nest(); x.go(n.x); y.go(n.y); if ((pen.back += dt) > 0.3 || Math.hypot(x.at - n.x, y.at - n.y) < 6) home(true) }
  x.step(dt); y.step(dt); if (pen) $('pen').style.transform = `translate(${x.at}px,${y.at}px)`
  $('pill').style.width = wide.at.toFixed(2) + 'px'; $('pill').style.height = tall.at.toFixed(2) + 'px'; $('reply').style.width = bw.at.toFixed(1) + 'px'; $('reply').style.height = bh.at.toFixed(1) + 'px'
  paint(dt); shapes()
}
// While only the leaves ripple, one turn of it is recorded and the system plays it over and over. That costs next to nothing.
const film = $('roll').firstElementChild
function roll() {
  const beat = wreath.beat, n = Math.round(beat * 30), key = `${wreath.mood} ${wreath.away.to} ${wreath.key}`
  if (strip.key !== key) {
    strip = { key, from: wreath.t }; film.width = px * n; film.height = px; film.style.width = S * n + 'px'; const f = film.getContext('2d')
    for (let i = 0; i < n; i++) { f.setTransform(px / S, 0, 0, px / S, i * px, 0); f.save(); f.beginPath(); f.rect(0, 0, S, S); f.clip(); f.translate(S / 2, S / 2); wreath.draw(f, S); f.restore(); wreath.step(beat / n) }
  }
  film.style.animation = `roll ${beat}s steps(${n}) ${-((wreath.t - strip.from) % beat)}s infinite`; $('tips').classList.add('rolls'); rolling = performance.now()
}
function live() { for (let left = (performance.now() - rolling) / 1000 % wreath.beat; left > 0; left -= 1 / 60) wreath.step(Math.min(left, 1 / 60)); rolling = 0; $('tips').classList.remove('rolls'); g.canvas.width = px; paint(0) }
function paint(dt) { wreath.step(clamp(dt, 0, 0.05), level.at); g.setTransform(px / S, 0, 0, px / S, 0, 0); g.clearRect(0, 0, S, S); g.translate(S / 2, S / 2); wreath.draw(g, S) }
// Tells the Mac app where the shapes are: glass goes behind them, and only they take clicks.
function shapes() {
  if (!shell) return
  const own = body.classList.contains('own'), all = [...$('bar').children].filter(e => e.offsetParent && (e.id !== 'pill' || !body.classList.contains('alone'))), fading = $('pill').offsetParent && body.classList.contains('alone') && +getComputedStyle($('pill')).opacity > 0.02 ? [$('pill')] : [], at = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(n => Math.round(n * 10) / 10) }, low = all.at(-1)
  const m = { do: 'shape', glass: [...all, ...fading].filter(e => e.classList.contains('glass') && !own).map(e => [...at(e), e.id === 'pill' ? Math.round(tall.at * 5) / 10 : e.id === 'tips' ? 30 : 22, +getComputedStyle(e).opacity]), solid: all.map(at), w: Math.round(Math.max(all.some(e => e.id === 'pill') ? wide.to : 0, ...all.filter(e => e.id !== 'pill').map(e => e.id === 'reply' ? bw.to : e.offsetWidth))), h: Math.round(low.id === 'reply' ? low.offsetTop + bh.to - 30 : low.offsetTop + (low.id === 'pill' ? tall.to : low.offsetHeight) - 30) }
  const s = JSON.stringify(m); if (s !== told) { told = s; shell.postMessage(m) }
}
