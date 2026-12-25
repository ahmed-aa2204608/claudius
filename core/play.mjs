// What a small program can use on a web page: how it looks at a grid of
// squares, what it is told, and where programs that worked are kept.
import path from 'node:path'
import zlib from 'node:zlib'
import { home } from './place.mjs'
import { load, save } from './store.mjs'

export const PROGRAM = { name: 'web_program', description: `Play or work on the open page by yourself at full speed: write a small JavaScript program once, and Claudius runs it, with ten or more steps a second. Use it for every game and puzzle, and for anything that repeats more than about ten times. Never play a game with single web_act calls. The user can stop, pause or steer it at any moment. It runs in a closed room: no page objects, no network, only these.
await key('left') presses a key, as in web_act. Options: key('space', { hold: 200, times: 3 }).
await click('Name') presses a control by name. await click(x, y) presses a point. Options last: { with: ['shift'], double: true, right: true, middle: true, times: 2 }.
await drag(x, y, x2, y2) drags in a straight line. await path([[x, y], …], { smooth: true }) draws one stroke through all points without letting go; smooth makes it a curve. Both take { with: ['shift'] } too.
await scroll('down', 3) scrolls screens; await scroll('up', 3, x, y) turns the wheel over a point, which zooms most maps. await hover(x, y) only points.
await type('Name', 'text') replaces what is in a field.
await read('css selector') gives [{ text, cls, id, x, y, w, h, value, checked, colour, back }] for up to 500 things on the page. x, y is its top left corner, so its middle is x + w / 2, y + h / 2.
If the values on a board are text on the page, take them from read, which is simplest: try that first.
const g = grid(x, y, w, h, rows, cols, start, adds) is for a board that is only drawn, on a canvas; make it before the first move. x, y, w, h are its outer edges, start is the board as you see it in the picture now (rows of values, 0 for empty), and adds lists the values the game itself puts on it, such as [2, 4]. await g.look(should, more) gives the board as rows of values. Always pass should, the board your move must have made, and more, how many new things the game then adds by itself (1 in 2048): it waits until they are there, and learns new values from should. A value it has never seen where nothing should be is null: work out what it is and teach it with g.learn(row, col, value), both from 0. If the board is not what should be there, your move did not count or your rules are wrong: plan again from what it really shows.
await cells(x, y, w, h, rows, cols) is the raw look: rows of { c: '#rrggbb', ink: 0 to 1, mark }, once the picture stands still, or at once with { calm: false } as the last value, for a game that never stands still.
await has('Name') says at once, true or false, whether such a control or such words are on the page. For what comes up only now and then, such as a pop-up, ask if (await has('OK')) before the click, not a click in a try.
await wait(ms). say('short line') tells the user how it is going; use it now and then.
best(state, { moves, play, chance, score, id, ms }) looks ahead and gives the best move, or null when none is left: moves(s) lists moves; play(s, m) gives the new state, or null if that move does nothing; chance(s), if the game adds something by luck, lists [probability, state] pairs; score(s) is a number, higher is better; id(s) is a short text for the state; ms is the time to think, 25 by default.
data is what you give as data. Put there, and not into the code, what differs from one game to the next: the edges of the board, the start board. Then the same program can be used again next time with fresh data, which saves the user many seconds.
memory is an object that is kept for the next run. return a value to end and get it back.
x, y, w and h are points in the latest picture, so look with picture: true first. Take the grid’s outer edges from the picture.
Write it short, but to play well and to the end, with best for thinking ahead; not a fixed pattern of keys. When it is stuck or finished, return what it saw.`,
  inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'The body of an async function.' }, data: { type: 'object', description: 'What the program finds in data, such as { box: [120, 80, 400, 400], start: [[0, 2], [0, 0]] }.' }, seconds: { type: 'integer', description: 'How long it may run. Default 300, up to 900.' }, again: { type: 'boolean', description: 'Run the last program again, with its memory, instead of sending it once more. Use this to go on after an interruption.' }, save: { type: 'string', description: 'Keep it under this name for next time, once it works. With again, keeps the last one.' }, use: { type: 'string', description: 'Run a program that was kept earlier, by its name. Give fresh data with it.' } } } }

// Pictures as Chrome sends them for this: 8 bits, with or without transparency.
export function png(b) {
  let o = 8, w = 0, h = 0, n = 4; const parts = []
  while (o < b.length) { const size = b.readUInt32BE(o), kind = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + size); if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 6 ? 4 : 3 } if (kind === 'IDAT') parts.push(d); o += 12 + size }
  const raw = zlib.inflateSync(Buffer.concat(parts)), s = w * n, out = Buffer.alloc(s * h)
  for (let y = 0; y < h; y++) for (let f = raw[y * (s + 1)], x = 0; x < s; x++) {
    const i = y * s + x, a = x >= n ? out[i - n] : 0, u = y ? out[i - s] : 0, c = x >= n && y ? out[i - s - n] : 0; let p = 0
    if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? u : c }
    out[i] = raw[y * (s + 1) + 1 + x] + p
  }
  return { w, h, n, data: out, at: (x, y) => { const i = (Math.min(h - 1, y | 0) * w + Math.min(w - 1, x | 0)) * n; return [out[i], out[i + 1], out[i + 2]] } }
}

// The one colour of a whole picture, in words, or null when there is more than one. Round corners that let through what is behind do not count.
export function onlyColour({ w, h, n, data }) {
  let a = null; for (let i = 0; i < w * h * n; i += n) { if (n === 4 && data[i + 3] < 250) continue; if (!a) { a = [data[i], data[i + 1], data[i + 2]]; continue } for (let c = 0; c < 3; c++) if (Math.abs(data[i + c] - a[c]) > 6) return null }
  return !a ? 'empty' : a.every(v => v < 16) ? 'black' : a.every(v => v > 239) ? 'white' : 'one plain colour'
}
// And the other way: a picture from plain red, green and blue.
export function toPng(w, h, rgb) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1 } return ~c >>> 0 }, chunk = (kind, d) => { const t = Buffer.concat([Buffer.from(kind, 'latin1'), d]), n = Buffer.alloc(4), e = Buffer.alloc(4); n.writeUInt32BE(d.length); e.writeUInt32BE(zlib.crc32 ? zlib.crc32(t) : crc(t)); return Buffer.concat([n, t, e]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))])
}

// The main colour of each square, and what is drawn on it. 
export const FINE = 10
export function squares(p, rows, cols) {
  const cw = p.w / cols, ch = p.h / rows
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, k) => {
    const x0 = Math.round((k + 0.09) * cw), y0 = Math.round((r + 0.09) * ch), w = Math.max(1, Math.round(cw * 0.82)), h = Math.max(1, Math.round(ch * 0.82)), dots = [], count = new Map()
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = p.at(x0 + i, y0 + j), q = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4); dots.push(c); let m = count.get(q); if (!m) count.set(q, m = [0, 0, 0, 0]); m[0]++; m[1] += c[0]; m[2] += c[1]; m[3] += c[2] }
    const top = [...count.values()].sort((a, b) => b[0] - a[0])[0], main = [1, 2, 3].map(i => Math.round(top[i] / top[0]))
    const ink = dots.map(c => Math.min(1, Math.max(0, Math.max(Math.abs(c[0] - main[0]), Math.abs(c[1] - main[1]), Math.abs(c[2] - main[2])) - 24) / 60))
    // What comes in from the outside is the edge of the square or its neighbour, not the drawing.
    const edge = []; for (let i = 0; i < w; i++) edge.push(i, (h - 1) * w + i); for (let j = 0; j < h; j++) edge.push(j * w, j * w + w - 1)
    while (edge.length) { const i = edge.pop(); if (!(ink[i] > 0)) continue; ink[i] = 0; const x = i % w; if (x) edge.push(i - 1); if (x < w - 1) edge.push(i + 1); if (i >= w) edge.push(i - w); if (i + w < ink.length) edge.push(i + w) }
    const all = ink.reduce((a, b) => a + b, 0) / ink.length
    // Only the drawing itself, from its left edge to its right one and from top to bottom, in small parts from 0 to f.
    // So it is the same drawing wherever it lies in the square, and while it is still growing. First comes its shape: width by height.
    let mark = '', l = w, t = h, x1 = -1, y1 = -1; if (all > 0.012) for (let i = 0; i < ink.length; i++) if (ink[i] > 0.45) { const x = i % w, y = (i / w) | 0; l = Math.min(l, x); x1 = Math.max(x1, x); t = Math.min(t, y); y1 = Math.max(y1, y) }
    if (x1 >= 0) {
      const W = x1 - l + 1, H = y1 - t + 1; mark = Math.max(1, Math.min(255, Math.round(Math.log2(W / H) * 24 + 128))).toString(16).padStart(2, '0')
      for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
        // Exact shares of the dots at the edges of each part.
        const ax = i * W / FINE, bx = (i + 1) * W / FINE, ay = j * H / FINE, by = (j + 1) * H / FINE; let n = 0, sum = 0
        for (let y = Math.floor(ay); y < by; y++) for (let x = Math.floor(ax); x < bx; x++) { const q = (Math.min(bx, x + 1) - Math.max(ax, x)) * (Math.min(by, y + 1) - Math.max(ay, y)); sum += q * ink[(t + y) * w + l + x]; n += q }
        mark += Math.round(sum / n * 15).toString(16)
      }
    }
    return { c: '#' + main.map(v => v.toString(16).padStart(2, '0')).join(''), ink: +all.toFixed(2), mark }
  }))
}

// Did anything change between two pictures of the same size? Gives the box around what did, as parts of the width and height, or null.
export function changes(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return { x: 0, y: 0, w: 1, h: 1 }
  let n = 0, l = a.w, t = a.h, r = -1, d = -1
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const p = a.at(x, y), q = b.at(x, y); if (Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])) < 14) continue; n++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y) }
  return n < 3 ? null : { x: l / a.w, y: t / a.h, w: (r - l + 1) / a.w, h: (d - t + 1) / a.h }        // one or two dots are a cursor that blinks
}

// Runs inside the page: what a selector finds. Nothing is changed there.
export const READ = `(sel,max)=>{const out=[];for(const e of document.querySelectorAll(sel)){if(out.length>=max)break;const r=e.getBoundingClientRect(),s=getComputedStyle(e);out.push({text:String(e.innerText??e.textContent??'').trim().slice(0,200),cls:String(e.className?.baseVal??e.className??'').slice(0,200),id:e.id||'',x:r.x+scrollX,y:r.y+scrollY,w:r.width,h:r.height,value:'value' in e&&typeof e.value!=='object'?String(e.value).slice(0,200):undefined,checked:typeof e.checked==='boolean'?e.checked:undefined,colour:s.color,back:s.backgroundColor,type:e.type||'',autocomplete:e.getAttribute('autocomplete')||'',name:(e.name||'')+' '+(e.id||''),label:(e.getAttribute('aria-label')||'')+' '+(e.placeholder||'')})}return out}`

// Programs that worked are kept, so that the next time starts at once.
const FILE = path.join(home, 'programs.json')
export class Shelf {
  constructor(file = FILE) { this.file = file; const all = load(file); this.all = Array.isArray(all) ? all : [] }
  of(site) { return this.all.filter(p => p.site === site) }
  find(site, name) { return this.of(site).find(p => p.name.toLowerCase() === String(name).trim().toLowerCase()) }
  keep(p) { this.all = [...this.all.filter(o => !(o.site === p.site && o.name.toLowerCase() === p.name.toLowerCase())), p].slice(-60); try { save(this.file, this.all) } catch {} }
}
// Has the whole view moved, as when a map goes somewhere else? box: where the drawing is, in parts of the picture. A shape that was
// added or taken away changes a corner of it, a map that moved changes nearly every part that shows something.
export function shifted(a, b, [bx, by, bw, bh], n = 8) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return false
  const X = i => Math.floor((bx + bw * i / n) * a.w), Y = i => Math.floor((by + bh * i / n) * a.h), far = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 40; let rich = 0, other = 0
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x0 = X(i), y0 = Y(j), p0 = a.at(x0, y0), q0 = b.at(x0, y0); let some = 0, off = 0, all = 0
    for (let y = y0; y < Y(j + 1); y++) for (let x = x0; x < X(i + 1); x++) { const p = a.at(x, y), q = b.at(x, y); all++; if (far(p, p0) || far(q, q0)) some++; if (far(p, q)) off++ }
    if (some > all * .01 || off > all * .5) { rich++; if (off > all * .01) other++ }
  }
  return rich >= 6 && other / rich >= .6
}
