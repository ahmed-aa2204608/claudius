// How Claudius looks and moves. One idea holds it together: an open parachute
// carries a small round light. The light listens, flies out as the pointer, presses,
// writes and draws, and comes home again. (In the code the mark is still called the wreath, as it once was one.) Nothing here knows about the app.

export const TONE = {
  ink: '#0d1512', paper: '#f4f7f5',
  // leaf: the clay orange of the mark. gold: something waits for the person. fine: done.
  leaf: ['#f0a184', '#d97757', '#a84e31'], gold: ['#fff6de', '#ffc857', '#e08a1e'], fine: ['#b9f3d8', '#55cf9f', '#2b9068'], body: ['#ffffff', '#fff1e6', '#f2c4aa'],
  stop: '#ff6b86', ask: '#ffc857', off: ['#a8a19d', '#7f7773', '#574f4b']
}
const { PI, sin, cos, hypot, min, max, abs, atan2, sqrt, pow } = Math, TAU = PI * 2
export const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
export const blend = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(mix(v, y[i], clamp(k))).toString(16).padStart(2, '0')).join('') }
const fade = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})` }

// A spring, set the way Apple sets them: how long it feels, and how much it
// bounces. A new target keeps the speed it already has, so it never jerks.
export class Spring {
  constructor(at = 0, time = 0.35, bounce = 0) { this.at = this.to = at; this.v = 0; this.set(time, bounce) }
  set(time, bounce = 0) { this.k = pow(TAU / time, 2); this.c = 4 * PI * (1 - bounce) / time; return this }
  go(to) { this.to = to; return this }
  jump(at) { this.at = this.to = at; this.v = 0; return this }
  step(dt) { for (let n = max(1, Math.ceil(dt / 0.004)), h = dt / n; n--;) { this.v += (this.k * (this.to - this.at) - this.c * this.v) * h; this.at += this.v * h } if (abs(this.to - this.at) < 1e-4 && abs(this.v) < 1e-3) { this.at = this.to; this.v = 0 } return this.at }
  get still() { return this.at === this.to && this.v === 0 }
}

// ---------------------------------------------------------------- the mark
// The canopy is seen a little from below. HEM: where its gores meet at the lower edge, from the middle (0) to the sides (1).
// All sizes are parts of the side of the square. mac/icon.swift and App.asleep in mac/Claudius.swift draw the same shape.
const HEM = [-1, -0.68, -0.24, 0.24, 0.68, 1], GORES = 5, SHADE = [2, 1, 0, 1, 2], DIM = ['#6d5349', '#55403a', '#3c2c27'], BODY = 0.335, HANG = -0.06
export class Wreath {
  // open: how far the canopy is spread. lit: how bright the light under it is. away: 1 while the light is out.
  open = new Spring(0.2, 0.55, 0.25); lit = new Spring(0, 0.4); away = new Spring(0, 0.3); gold = new Spring(0, 0.4); fine = new Spring(0, 0.4); off = new Spring(1, 0.5); wave = new Spring(0, 0.5); voice = new Spring(0, 0.12); knock = new Spring(0, 0.25, 0.3)
  each = Array.from({ length: GORES }, (_, i) => new Spring(0, 0.4 + i * 0.05, 0.3)); t = 0; mood = 'rest'; calm = false        // calm: the system asks for less movement
  // How far a task with several steps has come: the gores light up one by one, from the left.
  track = new Spring(0, 0.5); fill = Array.from({ length: GORES }, () => new Spring(0, 0.5, 0.3)); now = [0, 0]
  progress(done, all) {
    const on = all > 0, n = GORES; if (on && this.track.at < 0.01) this.fill.forEach(s => s.jump(0)); this.track.go(on ? 1 : 0); this.now = on ? [done / all * n, min(done + 1, all) / all * n] : [0, 0]; if (on) this.fill.forEach((s, k) => s.go(clamp(done / all * n - k)))
  }
  // Time that runs out: all gores are lit, and go out one after the other. left: from 1 down to 0.
  count(left) { this.track.go(1); this.now = [0, 0]; this.fill.forEach((s, k) => s.go(clamp(left * GORES - k))) }
  // A gold dot beside the canopy: something is ready to be read.
  seal = new Spring(0, 0.3, 0.2)
  set(mood) {
    this.mood = mood; const go = (open, lit, gold, off, wave, fine = 0) => { this.open.go(open); this.lit.go(lit); this.gold.go(gold); this.off.go(off); this.wave.go(this.calm ? 0 : wave); this.fine.go(fine) }
    ;({ closed: () => go(0, 0, 0, 1, 0), rest: () => go(0.42, 0.62, 0, 0, 0), listening: () => go(0.8, 1, 0, 0, 0), thinking: () => go(0.62, 0.9, 0, 0, 0.55), working: () => go(0.7, 0.9, 0, 0, 1), asking: () => go(0.8, 1, 1, 0, 0), done: () => go(0.8, 1, 0, 0, 0, 1), paused: () => go(0.1, 0.3, 0, 0.45, 0) })[mood]?.()
  }
  // After this many seconds the mark is back where it was, so one turn can be recorded and played again.
  get beat() { return 1.9 }
  step(dt, level = 0) {
    this.t += dt; this.voice.go(this.mood === 'listening' ? level : 0)
    if (this.mood === 'asking' && !this.calm) { const k = this.t % 1.9; this.knock.go(k < 0.12 || (k > 0.28 && k < 0.4) ? 1 : 0) } else this.knock.go(0)
    for (const s of [this.open, this.lit, this.away, this.gold, this.fine, this.off, this.wave, this.voice, this.knock, this.track, this.seal, ...this.fill]) s.step(dt)
    this.each.forEach((s, i) => { s.go(this.open.at + this.voice.at * (0.5 + (this.calm ? 0 : 0.5 * abs(sin(i * 2.4 + this.t * 5)))) + this.wave.at * 0.5 * max(0, sin(this.t * TAU / this.beat - i * 0.62))); s.step(dt) })
  }
  // Drawn in a square with sides of `size`, its middle at 0,0. `flat` leaves out the glow, for small icons.
  draw(g, size, { flat = false } = {}) {
    const all = (c, i) => blend(blend(blend(c, TONE.gold[i], this.gold.at), TONE.fine[i], this.fine.at), TONE.off[i], this.off.at), full = [0, 1, 2].map(i => all(TONE.leaf[i], i)), skin = [0, 1, 2].map(i => all(TONE.body[i], i))
    const p = this.t * TAU / this.beat, wave = this.wave.at, home = 1 - clamp(this.away.at), glow = this.lit.at * home, turn = wave * 0.2 * sin(p), x = -sin(turn) * (BODY - HANG), y = HANG + cos(turn) * (BODY - HANG) + 0.012 * this.knock.at
    const W = 0.3 + 0.088 * this.open.at + 0.03 * this.voice.at + 0.01 * wave * sin(p * 2), top = -0.345 - 0.05 * this.open.at - 0.02 * this.voice.at + 0.03 * this.knock.at, hem = HEM.map(f => [f * W, 0.025 - 0.1 * (1 - f * f)])
    g.save(); g.scale(size, size); g.rotate(-wave * 0.05 * sin(p - 0.5))
    if (!flat && glow > 0.01) { const r = 0.36 + 0.08 * this.voice.at + 0.05 * this.knock.at, f = g.createRadialGradient(0, 0.06, 0, 0, 0.06, r), c = full[1]; f.addColorStop(0, fade(c, 0.42 * glow)); f.addColorStop(0.5, fade(c, 0.14 * glow)); f.addColorStop(1, fade(c, 0)); g.fillStyle = f; g.beginPath(); g.arc(0, 0.06, r, 0, TAU); g.fill() }
    g.strokeStyle = full[1]; g.lineWidth = 0.03; g.lineCap = 'round'; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(s * W * 0.965, 0.022); g.lineTo(x, y) } g.stroke()
    for (let k = 0; k < GORES; k++) {
      const coming = clamp(min(k + 1, this.now[1]) - max(k, this.now[0])) * (this.calm ? 0.3 : 0.3 + 0.3 * sin(p)), on = mix(1, max(this.fill[k].at, coming), clamp(this.track.at)), c = SHADE[k], [a, b] = hem[k], [d, e] = hem[k + 1], up = (0.05 + 0.03 * this.each[k].at) * min(1, (d - a) / (0.44 * W))
      g.beginPath(); g.moveTo(a, b); g.bezierCurveTo(a, b + (top - b) * 0.56, a * 0.56, top, 0, top); g.bezierCurveTo(d * 0.56, top, d, e + (top - e) * 0.56, d, e); g.quadraticCurveTo((a + d) / 2, (b + e) / 2 - up, a, b); g.closePath()
      g.fillStyle = g.strokeStyle = on > 0.995 ? full[c] : blend(DIM[c], full[c], on); g.fill(); g.lineWidth = 0.004; g.lineJoin = 'round'; g.stroke()        // the thin line closes the seam between two gores
    }
    if (this.seal.at > 0.01) light(g, 0.315, -0.315, 0.062 * this.seal.at, clamp(this.seal.at), TONE.gold)
    // The light under the canopy. While it is out, only a faint ember marks its place.
    const r = (0.08 + 0.024 * this.voice.at + 0.014 * this.knock.at) * mix(0.6, 1, clamp(glow * 1.4))
    light(g, x, y, r, this.off.at > 0.98 ? 1 : mix(0.2, 1, max(clamp(glow * 1.6), clamp(this.off.at) * home)), skin)
    g.restore()
  }
}
function light(g, x, y, r, a, tone) { const f = g.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r); f.addColorStop(0, fade(tone[0], a)); f.addColorStop(0.55, fade(tone[1], a)); f.addColorStop(1, fade(tone[2], a)); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }

// --------------------------------------------------------------- the pointer
// The outline as distances from the middle, so that pointer and dot can melt into each other.
const N = 144, MID = 17.5, REST = -0.6        // REST: how it leans when it stands still
const BLADE = (() => {
  const c = document.createElement('canvas').getContext('2d'), p = new Path2D('M0 0 C 2 3.4 8.4 14.6 9.3 21.4 C 9.9 26.2 8.3 30 5.3 29.9 C 3.2 29.800 1.900 27.200 0 27.200 C -1.900 27.200 -3.200 29.800 -5.300 29.900 C -8.300 30 -9.900 26.200 -9.300 21.400 C -8.400 14.600 -2 3.400 0 0 Z')
  return Array.from({ length: N }, (_, i) => { const a = i / N * TAU; let lo = 0, hi = 22; for (let n = 0; n < 16; n++) { const m = (lo + hi) / 2; c.isPointInPath(p, cos(a) * m, MID + sin(a) * m) ? lo = m : hi = m } return lo })
})()
const nice = k => { k = 1 - pow(1 - k, 1.55); return k * k * k * (10 + k * (6 * k - 15)) }       // sets off at once, lands softly

export class Pointer {
  at = { x: 0, y: 0 }; v = { x: 0, y: 0 }; form = new Spring(0, 0.26, 0.28); size = new Spring(0, 0.28, 0.2); tilt = new Spring(REST, 0.32, 0.3); dip = new Spring(1, 0.22, 0.35); tone = new Spring(0, 0.2); ink = TONE.leaf[1]; seals = []; out = false; #trip = null
  // Appears where the light lives and grows out of it.
  leave(from) { if (this.out) return; this.out = true; this.at = { ...from }; this.v = { x: 0, y: 0 }; this.form.jump(0); this.size.jump(0.5).go(1); this.tone.jump(0) }
  // Flies there in a slight arc. The time depends on the distance and is short: it must never hold up the work.
  fly(to, ms) {
    const from = { ...this.at }, d = hypot(to.x - from.x, to.y - from.y); ms ??= d < 5 ? 0 : min(300, 140 + d * 0.17)
    const bow = min(70, d * 0.13) * (to.x >= from.x ? -1 : 1), n = d ? { x: -(to.y - from.y) / d, y: (to.x - from.x) / d } : { x: 0, y: 0 }
    return new Promise(done => { this.#trip?.done(false); this.#trip = { from, to: { ...to }, t: 0, ms: ms / 1000, mid: { x: (from.x + to.x) / 2 + n.x * bow * (to.x >= from.x ? 1 : -1), y: (from.y + to.y) / 2 + n.y * bow * (to.x >= from.x ? 1 : -1) }, done } })
  }
  put(x, y) { this.v = { x: 0, y: 0 }; this.#trip = null; this.at = { x, y } }
  leafy() { this.form.go(1); this.tone.go(0) }
  dot(ink = TONE.leaf[1]) { this.form.go(0); this.ink = ink; this.tone.go(1) }
  press(kind = 'press') { this.dip.at = 0.74; this.dip.v = 0; this.dip.go(1); this.seals.push({ x: this.at.x, y: this.at.y, t: 0, kind }) }
  home() { this.out = false }
  step(dt) {
    const t = this.#trip, was = { ...this.at }
    if (t) { t.t += dt; const k = t.ms ? clamp(t.t / t.ms) : 1, e = nice(k), i = 1 - e; this.at = { x: i * i * t.from.x + 2 * i * e * t.mid.x + e * e * t.to.x, y: i * i * t.from.y + 2 * i * e * t.mid.y + e * e * t.to.y }; if (k >= 1) { this.#trip = null; t.done(true) } }
    if (dt > 0) { const f = 1 - pow(0.0001, dt * 6); this.v.x = mix(this.v.x, (this.at.x - was.x) / dt, f); this.v.y = mix(this.v.y, (this.at.y - was.y) / dt, f) }
    this.tilt.go(REST + clamp(this.v.x / 5200, -0.42, 0.42))
    for (const s of [this.form, this.size, this.tilt, this.dip, this.tone]) s.step(dt)
    for (const s of this.seals) s.t += dt; this.seals = this.seals.filter(s => s.t < 0.5)
  }
  draw(g, calm = false) {
    // A press leaves a ring for a moment, which grows and gets thinner.
    for (const s of this.seals) { const k = clamp(s.t / 0.42), e = 1 - pow(1 - k, 3), a = 1 - k * k, wide = mix(4.5, 1.5, e); g.save(); g.beginPath(); g.arc(s.x, s.y, mix(7, 25, e), 0, TAU); g.strokeStyle = fade('#ffffff', a * 0.9); g.lineWidth = wide + 2; g.stroke(); g.strokeStyle = fade(s.kind === 'type' ? TONE.gold[1] : TONE.leaf[1], a); g.lineWidth = wide; g.stroke(); g.restore() }
    if (!this.out) return
    const m = clamp(this.form.at, -0.1, 1.15), speed = hypot(this.v.x, this.v.y), long = calm ? 1 : 1 + min(0.85, speed / 3400), thin = 1 / sqrt(long), head = atan2(this.v.y, this.v.x), z = this.size.at * mix(1, this.dip.at, clamp(m))
    g.save(); g.translate(this.at.x, this.at.y); if (speed > 60) { g.rotate(head); g.scale(long, thin); g.rotate(-head) } g.rotate(this.tilt.at * clamp(m)); g.scale(z, z)
    const cy = MID * clamp(m, 0, 1.1), round = 6.4; g.beginPath(); for (let i = 0; i <= N; i++) { const a = i / N * TAU, r = mix(round, BLADE[i % N], m); g[i ? 'lineTo' : 'moveTo'](cos(a) * r, cy + sin(a) * r) } g.closePath()
    g.shadowColor = 'rgba(24,12,6,.55)'; g.shadowBlur = 8; g.shadowOffsetY = 5; g.strokeStyle = '#fff'; g.lineWidth = mix(2.4, 4.2, clamp(m)); g.lineJoin = 'round'; g.stroke(); g.shadowColor = 'transparent'
    const dot = this.tone.at > 0.01 ? blend(TONE.leaf[1], this.ink, this.tone.at) : TONE.leaf[1]; g.fillStyle = blend(dot, TONE.leaf[1], clamp(m)); g.fill()
    if (m > 0.05) { g.save(); g.clip(); g.globalAlpha = clamp(m); g.fillStyle = TONE.leaf[2]; g.fillRect(0, -4, 24, 50); const f = g.createLinearGradient(-6, 30, 0, 2); f.addColorStop(0, fade(TONE.leaf[0], 0.75)); f.addColorStop(0.55, fade(TONE.leaf[0], 0)); g.fillStyle = f; g.fillRect(-20, -4, 20, 50); g.restore() }
    g.restore()
  }
}

// ------------------------------------------------------------------- the ink
// A stroke drawn by hand: it swells in the middle, thins at the ends and is never quite straight.
const hum = (s, t) => sin(t * 2.1 + s) * 0.6 + sin(t * 4.7 + s * 2.3) * 0.4
export function loop(r, seed = 1, room = 8) {        // round a thing, a little past where it began
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, a = r.w / 2 + room + 5, b = r.h / 2 + room + 2, n = 110, pts = [], q = clamp(0.84 - r.w / max(1, r.h) * 0.035, 0.55, 0.84)
  for (let i = 0; i <= n; i++) { const k = i / n, t = -2.05 + k * TAU * 1.09, c = cos(t), s = sin(t), grow = 0.985 + 0.07 * k + 0.022 * hum(seed, t); pts.push([cx + Math.sign(c) * pow(abs(c), q) * a * grow, cy + Math.sign(s) * pow(abs(s), q) * b * grow - 1.5 + k * 3 + 0.05 * c * r.h]) }
  return [pts]
}
export function arrow(from, to, seed = 1) {
  const dx = to.x - from.x, dy = to.y - from.y, d = hypot(dx, dy) || 1, bow = d * 0.16 * (dx * dy > 0 ? -1 : 1), c = { x: (from.x + to.x) / 2 - dy / d * bow, y: (from.y + to.y) / 2 + dx / d * bow }, pts = [], shake = min(0.8, d / 260)
  for (let i = 0; i <= 40; i++) { const k = i / 40, j = 1 - k; pts.push([j * j * from.x + 2 * j * k * c.x + k * k * to.x + hum(seed, k * 6) * shake, j * j * from.y + 2 * j * k * c.y + k * k * to.y + hum(seed + 2, k * 6) * shake]) }
  const t = atan2(to.y - c.y, to.x - c.x), h = min(13, 6 + d * 0.06), wing = s => [to.x + cos(t + s * 2.55) * h, to.y + sin(t + s * 2.55) * h]
  return [pts, [wing(1), [to.x, to.y], wing(-1)]]
}
export function under(r, seed = 1) { return [Array.from({ length: 41 }, (_, i) => { const k = i / 40; return [mix(r.x - 2, r.x + r.w + 3, k), r.y + r.h + 4 - sin(k * PI) * 1.6 + hum(seed, k * 5) * 0.9] })] }

export class Ink {
  constructor(strokes, colour, wide = 2.8) { this.colour = colour; this.wide = wide; this.alpha = new Spring(1, 0.25); this.strokes = strokes.map(p => { const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, at, long: at.at(-1) } }); this.long = this.strokes.reduce((a, s) => a + s.long, 0); this.done = 0 }
  start() { const [x, y] = this.strokes[0].p[0]; return { x, y } }
  // Where the pen is once `done` of the whole length is drawn.
  pen() { let left = this.done; for (const s of this.strokes) { if (left <= s.long) { const i = max(1, s.at.findIndex(a => a >= left)), k = clamp((left - s.at[i - 1]) / ((s.at[i] - s.at[i - 1]) || 1)); return { x: mix(s.p[i - 1][0], s.p[i][0], k), y: mix(s.p[i - 1][1], s.p[i][1], k) } } left -= s.long } const [x, y] = this.strokes.at(-1).p.at(-1); return { x, y } }
  draw(g, halo) {
    let left = this.done; g.save(); g.globalAlpha = clamp(this.alpha.at)
    for (const s of this.strokes) {
      if (left <= 0) break; const upto = min(left, s.long), l = [], r = []; left -= s.long
      for (let i = 0; i < s.p.length; i++) {
        const last = s.at[i] >= upto, k = last && i ? clamp((upto - s.at[i - 1]) / ((s.at[i] - s.at[i - 1]) || 1)) : 1, a = s.p[max(0, i - 1)], b = s.p[i], x = i ? mix(a[0], b[0], k) : b[0], y = i ? mix(a[1], b[1], k) : b[1], c = s.p[min(s.p.length - 1, i + 1)], t = atan2(c[1] - a[1], c[0] - a[0])
        const here = min(s.at[i], upto), w = this.wide / 2 * (0.42 + 0.58 * pow(sin(PI * clamp(0.08 + here / s.long * 0.84)), 0.6)) * (1 + 0.1 * hum(3, here * 0.03)); l.push([x + sin(t) * w, y - cos(t) * w]); r.push([x - sin(t) * w, y + cos(t) * w]); if (last) break
      }
      if (l.length < 2) continue; g.beginPath(); l.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); r.reverse().forEach(q => g.lineTo(...q)); g.closePath()
      g.lineJoin = 'round'; g.strokeStyle = halo; g.lineWidth = 2.4; g.stroke(); g.fillStyle = g.strokeStyle = this.colour; g.lineWidth = 0.9; g.stroke(); g.fill()
    }
    g.restore()
  }
}
