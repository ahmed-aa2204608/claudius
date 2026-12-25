// The closed room where a small program that Claude wrote runs. It has no files,
// no network and no other programs: it can only ask Claudius to press, look or
// wait, one line of text at a time, and Claudius decides each time.
import readline from 'node:readline'
import vm from 'node:vm'

const room = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } })
// Only plain text goes in and out, so nothing from outside can be reached from inside.
const enter = vm.runInContext(`'use strict'; (post => {
  const waiting = new Map(), text = JSON.stringify, parse = JSON.parse, E = Error, P = Promise; let next = 1
  const send = m => { let t; try { t = text(m) } catch { return false } try { post(t) } catch { } return true }
  const ask = (call, args) => new P((yes, no) => { const id = next++; waiting.set(id, [yes, no]); if (!send({ id, call, args })) no(new E('Only plain values can be used here.')) })
  // Forgetting await is the commonest slip. Then what looks like a list is only a promise of one, and everything after it goes wrong
  // without a word. So the first use of it says what is missing.
  const late = (name, p) => { const no = () => { throw new E(name + ' needs await in front of it: await ' + name + '(…).') }; return new Proxy(p, { get: (t, k) => k === 'then' || k === 'catch' || k === 'finally' ? t[k].bind(t) : typeof k === 'symbol' && k !== Symbol.iterator && k !== Symbol.toPrimitive ? t[k] : no(), ownKeys: no, has: no }) }
  let acts = 0, first = null; const act = (call, a) => { acts++; return first ? first.then(() => ask(call, a)) : ask(call, a) }        // no move before the board was seen as it is
  const api = { key: (...a) => act('key', a), click: (...a) => act('click', a), type: (...a) => act('type', a), drag: (...a) => act('drag', a), path: (...a) => act('path', a), scroll: (...a) => act('scroll', a), hover: (...a) => act('hover', a), read: (...a) => late('read', ask('read', a)), cells: (...a) => late('cells', ask('cells', a)), has: (...a) => ask('has', a), wait: ms => ask('wait', [ms]), say: t => { send({ say: String(t) }) } }
  // Looks ahead: your moves, then what luck may add, deeper and deeper until the time is up.
  api.best = (state, { moves, play, chance, score, id = s => text(s), ms = 25 }) => {
    const end = Date.now() + ms, LATE = {}; let seen, n = 0
    const mine = (s, d) => {
      if (!(++n & 63) && Date.now() > end) throw LATE
      if (d <= 0) return score(s)
      const k = id(s) + '/' + d, was = seen.get(k); if (was !== undefined) return was
      let top = -Infinity; for (const m of moves(s)) { const t = play(s, m); if (t) top = Math.max(top, luck(t, d - 1)) }
      if (top === -Infinity) top = score(s) - 1e6        // no move is left: the end
      seen.set(k, top); return top
    }
    const luck = (s, d) => {
      if (!chance || d <= 0) return mine(s, d)
      const all = chance(s); if (!all || !all.length) return mine(s, d)
      let sum = 0, p = 0; for (const [q, t] of all) { sum += q * mine(t, d); p += q } return sum / p
    }
    const list = moves(state).map(m => ({ m, s: play(state, m), v: 0 })).filter(o => o.s); if (!list.length) return null
    for (let d = 0; d < 30 && list.length > 1; d++) {
      seen = new Map()
      try { const v = list.map(o => luck(o.s, d)); list.forEach((o, i) => { o.v = v[i] }); list.sort((a, b) => b.v - a.v) } catch (e) { if (e !== LATE) throw e; break }
      if (Date.now() > end) break
    }
    return list[0].m
  }
  // A board that is only drawn. It knows a square by its colour and its drawing. What a new one means
  // it learns from what the program says should be there.
  api.grid = (x, y, w, h, rows, cols, start, adds = []) => {
    const mem = () => ((globalThis.memory.looks ??= {})[rows + 'x' + cols] ??= []), empty = v => v === 0 || v === '' || v === null || v === undefined
    const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), far = (a, b) => { const p = rgb(a), q = rgb(b); return Math.max(...p.map((v, i) => Math.abs(v - q[i]))) }
    // How different two drawings are, 0 to 1: first their shape, then what is where.
    const apart = (a, b) => {
      if (a === b) return 0
      if (!a || !b) return 1
      let off = 0, any = 0; for (let i = 2; i < a.length; i++) { const u = parseInt(a[i], 16), v = parseInt(b[i], 16); off += Math.abs(u - v); any += Math.max(u, v) }
      return Math.min(1, off / (any || 1) + Math.abs(parseInt(a.slice(0, 2), 16) - parseInt(b.slice(0, 2), 16)) / 60)
    }
    const near = q => mem().filter(l => far(l.c, q.c) <= 9)
    const know = q => { let top, d = 1; for (const l of near(q)) { const e = apart(l.mark, q.mark) + far(l.c, q.c) / 90; if (e < d) { d = e; top = l } } return d < 0.62 ? top : undefined }
    // Can this be that value? Its colour is enough when no other value has the same one, so a square that is still growing counts too.
    const fits = (q, v) => { const l = near(q); return l.some(o => o.v === v || (empty(o.v) && empty(v))) && (l.every(o => o.v === v || (empty(o.v) && empty(v))) || know(q)?.v === v) }
    const learn = (q, v) => { mem().push({ v, c: q.c, mark: q.mark }) }
    const shot = calm => api.cells(x, y, w, h, rows, cols, { calm })
    let last = null, acted = acts, opening = null
    // What the start board looks like is taken now, before the program makes its first move.
    if (!mem().length && start) { opening = shot(true).then(q => q, () => null); const mine = first = opening.then(() => { if (first === mine) first = null }) }
    return {
      // The board as rows of values. should: what your move must have made. more: how many new things the game adds to it.
      look: (should, more = 0) => late('g.look', (async () => {
        // A move that was never pressed cannot show. Waiting for it would go on for ever.
        const none = should && acts === acted, unmoved = () => { if (none) throw new E('Nothing was pressed since the last look, so the board cannot show your move. Press it first, such as await key(m), then look.') }; acted = acts
        const t0 = Date.now(); let was = '', still = t0
        if (!mem().length) {
          if (!start || start.length !== rows || start.some(r => r.length !== cols)) throw new E('Give grid the board as you see it in the picture: ' + rows + ' rows of ' + cols + ' values, 0 for an empty square.')
          const q = await opening ?? await shot(true)
          q.forEach((r, i) => r.forEach((s, k) => { const l = know(s); if (!l) learn(s, start[i][k]); else if (l.v !== start[i][k]) throw new E('The board does not fit the picture: row ' + (i + 1) + ', column ' + (k + 1) + ' looks like ' + text(l.v) + ', but ' + text(start[i][k]) + ' was given. Check the edges of the grid and the values.') }))
        }
        for (;;) {
          const q = last = await shot(false), v = q.map(r => r.map(s => know(s))), now = text(q); if (now !== was) { was = now; still = Date.now() }
          const calm = Date.now() - still, all = v.every(r => r.every(Boolean)), out = () => v.map(r => r.map(l => l ? l.v : null))
          if (should) {
            // Everything is where it must be, and as much was added as the game adds: no need to wait longer.
            const added = []; let wrong = 0; q.forEach((r, i) => r.forEach((s, k) => { if (fits(s, should[i][k])) return; const a = empty(should[i][k]) ? adds.filter(a => fits(s, a)) : []; if (a.length === 1) added.push([i, k, a[0]]); else if (all && empty(should[i][k]) && !adds.length) added.push([i, k, v[i][k].v]); else wrong++ }))
            if (!wrong && added.length === more && (more || calm > 60)) { const o = should.map(r => [...r]); for (const [i, k, a] of added) o[i][k] = a; return o }
          }
          if (calm > (should ? 250 : 60)) {
            unmoved(); const o = out(); v.forEach((r, i) => r.forEach((l, k) => {
              if (l || !should) return
              const again = know(q[i][k]); if (again) { o[i][k] = again.v; return }
              // Something new in a free place: it is the one thing the game adds that was not seen yet.
              const left = adds.filter(a => !mem().some(l => l.v === a)), is = !empty(should[i][k]) ? should[i][k] : left.length === 1 ? left[0] : null
              if (is !== null) { learn(q[i][k], is); o[i][k] = is }
            })); return o
          }
          if (Date.now() - t0 > 2500) { unmoved(); return out() }
        }
      })()),
      // What the square at this row and column (from 0) shows is worth this.
      learn: (r, k, value) => { if (last) learn(last[r][k], value) }
    }
  }
  for (const k in api) Object.defineProperty(globalThis, k, { value: api[k] })
  Object.defineProperty(globalThis, 'console', { value: { log: api.say } })
  return {
    data: t => { Object.defineProperty(globalThis, 'data', { value: parse(t), configurable: true }) },
    memory: t => { Object.defineProperty(globalThis, 'memory', { value: parse(t), configurable: true }) },
    answer: t => { const m = parse(t), w = waiting.get(m.id); waiting.delete(m.id); if (w) m.error === undefined ? w[0](m.result) : w[1](new E(m.error)) },
    watch: p => p.then(v => { text(v); if (!send({ done: v === undefined ? null : v, memory: globalThis.memory })) throw new E('memory may only hold plain values.') }).catch(e => send({ failed: String(e && e.message || e), at: String(e && e.stack || ''), memory: globalThis.memory }) || send({ failed: String(e && e.message || e) }))
  }
})`, room)(t => { process.stdout.write(t + '\n') })

readline.createInterface({ input: process.stdin }).on('line', line => {
  const m = JSON.parse(line)
  if (m.code === undefined) return enter.answer(line)
  enter.memory(JSON.stringify(m.memory ?? {})); enter.data(JSON.stringify(m.data ?? {}))
  try { enter.watch(new vm.Script(`(async () => { 'use strict'\n${m.code}\n})()`, { filename: 'program', lineOffset: -1 }).runInContext(room)) }
  catch (e) { process.stdout.write(JSON.stringify({ failed: String(e.message), at: String(e.stack), memory: m.memory ?? {} }) + '\n') }
}).on('close', () => process.exit(0))
