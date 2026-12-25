// How Claudius looks and moves. One idea holds it together: a laurel wreath
// keeps a small light. The light listens, flies out as the pointer, presses,
// writes and draws, and comes home again. Nothing here knows about the app.

export const TONE = {
  ink: '#0d1512', paper: '#f4f7f5',
  leaf: ['#a9efcf', '#3fbf8f', '#0e6b4e'], gold: ['#fff6de', '#ffc857', '#e08a1e'],
  stop: '#ff6a55', ask: '#ffc857', off: ['#9aa8a2', '#6e7c76', '#48544f']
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

// One leaf, from its stem at 0,0 up to its tip at 0,-1. The pointer has the same outline.
function leaf(g, w = 0.3) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w * 0.95, -0.16, w * 1.15, -0.62, 0, -1); g.bezierCurveTo(-w * 1.15, -0.62, -w * 0.95, -0.16, 0, 0) }

// ---------------------------------------------------------------- the wreath
const SIDE = 6, DIM = ['#5b756b', '#3f564d', '#2a3b34']
export class Wreath {
  // open: how far the leaves are spread. lit: how bright the light at home is. away: 1 while the light is out.
  open = new Spring(0.2, 0.55, 0.25); lit = new Spring(0, 0.4); away = new Spring(0, 0.3); gold = new Spring(0, 0.4); off = new Spring(1, 0.5); wave = new Spring(0, 0.5); voice = new Spring(0, 0.12); knock = new Spring(0, 0.25, 0.3)
  each = Array.from({ length: SIDE * 2 }, (_, i) => new Spring(0, 0.4 + (i % SIDE) * 0.05, 0.3)); t = 0; mood = 'rest'
  // How far a task with several steps has come: the leaves light up one by one, clockwise from the gap at the top.
  track = new Spring(0, 0.5); fill = Array.from({ length: SIDE * 2 }, () => new Spring(0, 0.5, 0.3)); now = [0, 0]
  progress(done, all) {
    const on = all > 0, n = SIDE * 2; if (on && this.track.at < 0.01) this.fill.forEach(s => s.jump(0)); this.track.go(on ? 1 : 0); this.now = on ? [done / all * n, min(done + 1, all) / all * n] : [0, 0]; if (on) this.fill.forEach((s, k) => s.go(clamp(done / all * n - k)))
  }
  // Time that runs out: all leaves are lit, and go out one after the other. left: from 1 down to 0.
  count(left) { this.track.go(1); this.now = [0, 0]; this.fill.forEach((s, k) => s.go(clamp(left * SIDE * 2 - k))) }
  // A gold dot in the gap at the top: something is ready to be read.
  seal = new Spring(0, 0.3, 0.2)
  set(mood) {
    this.mood = mood; const go = (open, lit, gold, off, wave) => { this.open.go(open); this.lit.go(lit); this.gold.go(gold); this.off.go(off); this.wave.go(wave) }
    ;({ closed: () => go(0, 0, 0, 1, 0), rest: () => go(0.42, 0.45, 0, 0, 0), listening: () => go(0.8, 1, 0, 0, 0), thinking: () => go(0.62, 0.9, 0, 0, 0.55), working: () => go(0.7, 0.9, 0, 0, 1), asking: () => go(0.8, 1, 1, 0, 0), done: () => go(0.8, 1, 0.85, 0, 0), paused: () => go(0.1, 0.3, 0, 0.35, 0) })[mood]?.()
  }
  // After this many seconds the leaves are back where they were, so one turn can be recorded and played again.
  get beat() { return this.mood === 'asking' ? 1.9 : TAU / 5.2 }
  step(dt, level = 0) {
    this.t += dt; this.voice.go(this.mood === 'listening' ? level : 0)
    if (this.mood === 'asking') { const k = this.t % 1.9; this.knock.go(k < 0.12 || (k > 0.28 && k < 0.4) ? 1 : 0) } else this.knock.go(0)
    for (const s of [this.open, this.lit, this.away, this.gold, this.off, this.wave, this.voice, this.knock, this.track, this.seal, ...this.fill]) s.step(dt)
    this.each.forEach((s, i) => { const n = i % SIDE, ripple = this.wave.at * max(0, sin(this.t * 5.2 - n * 0.62)); s.go(this.open.at + this.voice.at * (0.35 + 0.5 * abs(sin(i * 2.4 + this.t * 7))) + ripple * 0.55); s.step(dt) })
  }
  // Drawn in a square with sides of `size`, its middle at 0,0. `flat` leaves out the glow, for small icons.
  draw(g, size, { flat = false, dark = true } = {}) {
    const R = size * 0.315, L = size * 0.232, tones = i => blend(blend(TONE.leaf[i], TONE.gold[i], this.gold.at), TONE.off[i], this.off.at)
    const full = [tones(0), tones(1), tones(2)], home = 1 - clamp(this.away.at), glow = this.lit.at * home, sway = this.wave.at * home * size * 0.05, x = cos(this.t * 5.2) * sway, y = sin(this.t * 5.2) * sway        // the glow goes where the light goes
    g.save()
    if (!flat && glow > 0.01) { const r = size * (0.36 + 0.08 * this.voice.at + 0.05 * this.knock.at), f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, fade(TONE.gold[1], 0.5 * glow)); f.addColorStop(0.5, fade(TONE.gold[1], 0.16 * glow)); f.addColorStop(1, fade(TONE.gold[1], 0)); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }
    for (const side of [1, -1]) {
      for (let n = 0; n < SIDE; n++) {
        const k = side > 0 ? SIDE - 1 - n : SIDE + n, coming = clamp(min(k + 1, this.now[1]) - max(k, this.now[0])) * (0.3 + 0.3 * sin(this.t * TAU / this.beat)), on = mix(1, max(this.fill[k].at, coming), clamp(this.track.at)), [hi, mid, low] = on > 0.995 ? full : full.map((c, i) => blend(DIM[i], c, on))
        const s = this.each[(side > 0 ? 0 : SIDE) + n].at, a = PI / 2 - side * (0.24 + n * 0.445), along = a - side * PI / 2, big = 1 - 0.32 * pow(n / (SIDE - 1), 1.6), lean = side * (0.24 + 0.5 * s)
        g.save(); g.translate(cos(a) * R, sin(a) * R); g.rotate(along + PI / 2 + lean); const l = L * big * (0.86 + 0.16 * s) * (0.88 + 0.12 * on); g.scale(l, l)
        leaf(g, 0.31); const f = g.createLinearGradient(-0.3, 0, 0.3, 0); f.addColorStop(0, side > 0 ? hi : mid); f.addColorStop(0.5, side > 0 ? mid : hi); f.addColorStop(0.501, side > 0 ? low : mid); f.addColorStop(1, side > 0 ? blend(low, mid, 0.35) : low); g.fillStyle = f; g.fill()
        // The side that faces the light catches a little of it.
        if (glow > 0.01) { g.globalAlpha = 0.34 * glow * clamp(on); g.fillStyle = TONE.gold[0]; g.fill(); g.globalAlpha = 1 }
        g.restore()
      }
    }
    if (this.seal.at > 0.01) light(g, 0, -R * 1.06, size * 0.062 * this.seal.at, clamp(this.seal.at))
    // The light at home. While it is out, only a faint ember marks its place.
    const r = size * (0.098 + 0.03 * this.voice.at + 0.022 * this.knock.at + 0.006 * sin(this.t * TAU / this.beat)) * mix(0.5, 1, clamp(glow * 1.4))
    if (this.off.at < 0.98) light(g, x, y, r, mix(0.16, 1, clamp(glow * 1.6)) * (1 - this.off.at * 0.6))
    g.restore()
  }
}
function light(g, x, y, r, a = 1) { const f = g.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r); f.addColorStop(0, fade(TONE.gold[0], a)); f.addColorStop(0.55, fade(TONE.gold[1], a)); f.addColorStop(1, fade(TONE.gold[2], a)); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }

// --------------------------------------------------------------- the pointer
// The outline as distances from the middle, so that leaf and dot can melt into each other.
const N = 144, MID = 17.5, REST = -0.6        // REST: how it leans when it stands still
const BLADE = (() => {
  const c = document.createElement('canvas').getContext('2d'), p = new Path2D('M0 0 C 2 3.4 8.4 14.6 9.3 21.4 C 9.9 26.2 8.3 30 5.3 29.9 C 3.2 29.800 1.900 27.200 0 27.200 C -1.900 27.200 -3.200 29.800 -5.300 29.900 C -8.300 30 -9.900 26.200 -9.300 21.400 C -8.400 14.600 -2 3.400 0 0 Z')
  return Array.from({ length: N }, (_, i) => { const a = i / N * TAU; let lo = 0, hi = 22; for (let n = 0; n < 16; n++) { const m = (lo + hi) / 2; c.isPointInPath(p, cos(a) * m, MID + sin(a) * m) ? lo = m : hi = m } return lo })
})()
const nice = k => { k = 1 - pow(1 - k, 1.55); return k * k * k * (10 + k * (6 * k - 15)) }       // sets off at once, lands softly

export class Pointer {
  at = { x: 0, y: 0 }; v = { x: 0, y: 0 }; form = new Spring(0, 0.26, 0.28); size = new Spring(0, 0.28, 0.2); tilt = new Spring(REST, 0.32, 0.3); dip = new Spring(1, 0.22, 0.35); tone = new Spring(0, 0.2); ink = TONE.gold[1]; seals = []; out = false; #trip = null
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
  dot(ink = TONE.gold[1]) { this.form.go(0); this.ink = ink; this.tone.go(1) }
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
    // The press leaves the wreath's print for a moment, like a ring in wax.
    for (const s of this.seals) { const k = clamp(s.t / 0.42), e = 1 - pow(1 - k, 3), r = mix(7, 25, e), a = 1 - k * k; g.save(); g.translate(s.x, s.y); for (let i = 0; i < 10; i++) { g.save(); g.rotate(i / 10 * TAU + e * 0.35); g.translate(0, -r); g.rotate(1.15); const l = mix(5, 10.5, e) * (1 - k * 0.35); g.scale(l, l); leaf(g, 0.34); g.fillStyle = fade(s.kind === 'type' ? TONE.gold[1] : TONE.leaf[1], a); g.strokeStyle = fade('#ffffff', a * 0.9); g.lineWidth = 0.22; g.lineJoin = 'round'; g.stroke(); g.fill(); g.restore() } g.restore() }
    if (!this.out) return
    const m = clamp(this.form.at, -0.1, 1.15), speed = hypot(this.v.x, this.v.y), long = calm ? 1 : 1 + min(0.85, speed / 3400), thin = 1 / sqrt(long), head = atan2(this.v.y, this.v.x), z = this.size.at * mix(1, this.dip.at, clamp(m))
    g.save(); g.translate(this.at.x, this.at.y); if (speed > 60) { g.rotate(head); g.scale(long, thin); g.rotate(-head) } g.rotate(this.tilt.at * clamp(m)); g.scale(z, z)
    const cy = MID * clamp(m, 0, 1.1), round = 6.4; g.beginPath(); for (let i = 0; i <= N; i++) { const a = i / N * TAU, r = mix(round, BLADE[i % N], m); g[i ? 'lineTo' : 'moveTo'](cos(a) * r, cy + sin(a) * r) } g.closePath()
    g.shadowColor = 'rgba(4,20,14,.55)'; g.shadowBlur = 8; g.shadowOffsetY = 5; g.strokeStyle = '#fff'; g.lineWidth = mix(2.4, 4.2, clamp(m)); g.lineJoin = 'round'; g.stroke(); g.shadowColor = 'transparent'
    const dot = this.tone.at > 0.01 ? blend(TONE.gold[1], this.ink, this.tone.at) : TONE.gold[1]; g.fillStyle = blend(dot, TONE.leaf[1], clamp(m)); g.fill()
    if (m > 0.05) { g.save(); g.clip(); g.globalAlpha = clamp(m); g.fillStyle = TONE.leaf[2]; g.fillRect(0, -4, 24, 50); const f = g.createLinearGradient(-6, 30, 0, 2); f.addColorStop(0, fade(TONE.gold[1], 0.75)); f.addColorStop(0.55, fade(TONE.gold[1], 0)); g.fillStyle = f; g.fillRect(-20, -4, 20, 50); g.restore() }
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
