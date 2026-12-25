// Runs the whole service for some minutes with stand-ins for Claude and the screen driver, and does to it at random what a day
// does: new words, room talk, stops, pauses, questions, helpers that die or hang, Claude that ends or cannot answer, bars that
// come and go. Then it looks for lost answers, states that do not end, steps done twice or after a stop, presses without a yes,
// growing memory and left-over processes. Usage: [SOAK_PORT=5141] node test/soak.mjs [minutes] [seed]
import { spawnSync } from 'node:child_process'
import { service, until, wait } from './service.mjs'

const minutes = Number(process.argv[2]) || 10, seed = Number(process.argv[3]) || Math.floor(Math.random() * 1e6); let x = seed
const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32 }, any = l => l[Math.floor(rnd() * l.length)], chance = p => rnd() < p
const S = await service({ port: Number(process.env.SOAK_PORT) || 5141, access: 'ask', env: { FAKE_PACE: '0.6', CLAUDIUS_LONG: '60000', CLAUDIUS_REST: '1500' } }), wrong = [], count = {}, up = k => { count[k] = (count[k] ?? 0) + 1 }, bad = (what, more = '') => { wrong.push(what); console.log(`  WRONG ${((Date.now() - t0) / 1000).toFixed(1)} s: ${what} ${more}`) }
const t0 = Date.now(), all = [], mem = [], told = new Map(), calm = []        // calm: times in which nothing may be done
let bar = null, no = 0, stopped = 0, yes = 0, access = 'ask', deaths = 0, died = 0
const join = async () => { bar = await S.bar(); bar.on = m => all.push(m); all.push(...bar.got); up('bars') }
const sent = []; const post = async (p, b) => { const t = Date.now(); sent.push({ at: t, type: `> ${p}`, text: b && JSON.stringify(b) }); try { const r = await S.post(p, b, 15000); if (Date.now() - t > 6000) bad('slow request', `${p} ${Date.now() - t} ms`); return r } catch (e) { bad('no answer from the service', `${p} ${e.message}`); return 0 } }
const tell = async (text, more = {}) => { const n = ++no; told.set(n, { at: Date.now(), text }); up(more.heard ? 'spoken' : 'typed'); const r = await post('/tell', { text: `${text} #${n}`, ...more }); if (r !== 204) bad('words were refused', `${r}: ${text}`); return n }
// Questions are answered as a person would, late, wrongly or not at all.
const person = setInterval(async () => {
  const q = bar?.open; if (!q || q.busy || !bar.live) return; q.busy = true; await wait(450 + rnd() * 500); if (bar?.open !== q) return
  if (q.kind === 'app' || chance(0.6)) { const r = await post('/answer', { id: q.id, reply: 'yes' }); if (r === 204) { yes++; up('yes') } } else if (chance(0.6)) { await post('/answer', { id: q.id, reply: 'no' }); up('no') } else { up('left open'); if (chance(0.5)) await tell('look at something else', { heard: true }) }
  setTimeout(() => { q.busy = false }, 1500)
}, 50)
const memory = () => { const kb = Number(spawnSync('ps', ['-o', 'rss=', '-p', String(S.child.pid)], { encoding: 'utf8' }).stdout); if (kb) mem.push({ at: Date.now() - t0, mb: kb / 1024 }) }
const watch = setInterval(memory, 5000), ROOM = ['did you see the game', 'she comes at eight', 'the soup is good', 'no way', 'what a day', 'we should go home soon'], CHANGE = ['no, use the green one', 'make it bigger', 'actually only two']
const still = async (why, f) => { await f(); const from = Date.now() + 250; await wait(300 + rnd() * 700); calm.push({ why, from, to: Date.now() }) }

const things = {
  more: async () => { up('steers'); await tell(`${any(CHANGE)}, press ${1 + Math.floor(rnd() * 3)}`, chance(0.5) ? { heard: true } : {}) },
  room: async () => { const t = any(ROOM); for (const w of [t.slice(0, 3), t]) await post('/hearing', { text: w }); await tell(t, { heard: true }) },
  stop: async () => { up('stops'); stopped = Date.now(); for (const t of told.values()) t.over = true; const how = any(['button', 'typed', 'said']); await still(`stop, ${how}`, () => how === 'button' ? post('/stop') : how === 'typed' ? post('/tell', { text: 'stop' }) : post('/hearing', { text: 'stop' })); if (how === 'said') { await post('/tell', { text: 'Stop.', heard: true }) } },
  pause: async () => { up('pauses'); await still('pause', () => post('/pause')); await post('/resume') },
  key: async () => { up('key'); await post('/hearing', { held: true }); await wait(rnd() * 600); if (chance(0.5)) await post('/hearing', {}); else await tell('press 1', { heard: true, held: true }) },
  // More than a few deaths a minute, and Claudius leaves the helper alone for a while. That is tried too, but only now and then.
  die: async () => { if (Date.now() - died < (chance(0.03) ? 0 : 13000)) return; died = Date.now(); up('helper dies'); deaths++; S.mode(any(['die-look', 'die-before', 'die-after', 'die-after'])) },
  // The go-between, ended from outside by a signal.
  cut: async () => { if (Date.now() - died < 13000) return; const l = S.left().filter(p => /fake-driver\S* mcp /.test(p)); if (!l.length) return; died = Date.now(); up('go-between dies'); deaths++; for (const p of l) try { process.kill(Number(p.split(' ')[0]), 'SIGKILL') } catch {} },
  hang: async () => { up('app mute'); S.mode('mute') },
  bar: async () => { up('bar gone'); bar.close(); await wait(rnd() * 900); await join() },
  second: async () => { const b = await S.bar(); await wait(rnd() * 400); if (b.live && bar.live && b.open?.id !== bar.open?.id) { await wait(150); if (b.open?.id !== bar.open?.id) bad('two bars show different questions') } b.close(); up('second bar') },
  access: async () => { access = access === 'ask' ? 'full' : 'ask'; await post('/settings', { access }); up('access changed') },
  usage: async () => { await post('/tell', { text: 'How much have I used?' }); up('usage') },
  parts: async () => { await post('/parts', { skip: 1 }) }
}
const START = ['press 4', 'press 12', 'press 20', 'press 9', 'type', 'type', 'long', 'long', 'long', 'look', 'send', 'send', 'send', 'send', 'think 900', 'once press 3', 'press 6']
await join(); console.log(`soak: ${minutes} minutes, seed ${seed}, process ${S.child.pid}`); let rounds = 0, busy = 0, idle = 0
try {
  while (Date.now() - t0 < minutes * 60000 && !S.ended) {
    rounds++; const r = rnd()
    if (r < 0.03) { up('Claude ends'); await tell('crash') } else if (r < 0.08) { up('Claude cannot answer'); const n = await tell(`fail ${any(['limit', 'offline', 'signin', 'other'])}`); told.get(n).fails = true } else if (r < 0.2) {
      // Left to chance, these moments are hit about once in ten minutes: a stop in the middle of a long call, and a helper that dies right after typing.
      const steps = S.presses().length, working = async () => { for (let i = 0; i < 60 && S.presses().length < steps + 2; i++) await wait(50) }
      if (r < 0.15 || Date.now() - died < 13000) { await tell('long'); await working(); await wait(rnd() * 250); await things.stop() } else { died = Date.now(); up('helper dies while typing'); deaths++; S.mode('die-after'); await tell('type') }
    } else await tell(any(START))
    for (let i = Math.floor(rnd() * 5); i > 0; i--) { await wait(rnd() * 700); const what = () => any(['more', 'more', 'room', 'room', 'room', 'stop', 'stop', 'pause', 'pause', 'key', 'die', 'die', 'die', 'cut', 'cut', 'hang', 'bar', 'second', 'access', 'usage', 'parts']); if (bar.state === 'working') busy++; else idle++; const two = chance(0.2) && [what(), what()]; if (two && !two.some(t => ['bar', 'stop', 'pause'].includes(t))) { up('two at once'); await Promise.all(two.map(t => things[t]())) } else await things[what()]() }
    // Now it is left alone. It has to come to an end by itself, with all that was said read and answered.
    if (!bar.live) await join()
    if (!await until(() => ['ready', 'stopped'].includes(bar.state) && !bar.open, 45000)) { bad('it does not come to an end', `state ${bar.state}, question ${bar.open?.title ?? 'none'}, last words ${[...told].slice(-3).map(([n, t]) => `#${n} ${t.text}`).join(' | ')}`); await post('/stop'); await post('/resume'); await until(() => ['ready', 'stopped'].includes(bar.state), 5000) }
    await wait(120); const st = await S.status(); if (st.state !== bar.state && st.state !== 'closed') { await wait(200); if ((await S.status()).state !== bar.state) bad('the bar shows another state', `${st.state} and ${bar.state}`) }
    if (chance(0.15)) { if (bar.got.some(m => m.type === 'next' && m.list.includes('Try again'))) { up('try again'); await post('/tell', { text: 'Try again' }); await wait(100); await until(() => ['ready', 'stopped'].includes(bar.state), 30000) } else if (chance(0.5)) await wait(2200) }        // long enough for the conversation to be shortened
    if (rounds % 25 === 0) { const l = S.left().filter(p => /fake-driver|qh-svc/.test(p)), many = l.filter(p => / serve /.test(p)).length; if (many > 2) bad('too many helpers', String(many)); console.log(`  ${((Date.now() - t0) / 60000).toFixed(1)} min, ${rounds} rounds, ${no} messages, ${S.presses().length} steps done, ${mem.at(-1)?.mb.toFixed(0)} MB, ${l.length} processes, ${wrong.length} wrong`) }
  }
} catch (e) { bad('the test broke off', e.stack) }
if (S.ended) bad('the service ended by itself', `${S.ended} ${S.out.slice(-1500)}`)
clearInterval(person); clearInterval(watch); await wait(600)
// Every message was read by Claude, and answered, unless a stop came after it or Claude itself broke off.
const log = S.claude(), read = new Set(log.flatMap(l => l.read ?? [])), said = all.filter(m => m.type === 'said').flatMap(m => [...m.text.matchAll(/#(\d+)/g)].map(m => m[1])), answers = new Set(said), broke = log.filter(l => /fail|interrupted|error/.test(l.end ?? '')).map(l => l.at), crashes = log.filter(l => /\bcrash\b/.test(l.job ?? '')).map(l => l.at)
// What happened around a moment, so that the cause can be found.
const did = S.presses(), around = (from, to, zero = from) => [...all, ...sent, ...log.map(l => ({ at: l.at, type: `Claude ${l.pid}`, text: JSON.stringify({ ...l, at: undefined, pid: undefined }) })), ...did.map(p => ({ at: p.at, type: 'DONE', text: p.name }))].filter(m => m.at > from && m.at < to && !['words', 'point', 'settings', 'parts', 'doing', 'using', 'step', 'live', 'mode', 'chrome'].includes(m.type)).sort((a, b) => a.at - b.at).map(m => `\n      ${m.at - zero} ms ${m.type} ${String(m.state ?? m.title ?? m.reply ?? m.text ?? '').slice(0, 170)}`).join('')
let lost = 0, unread = 0; for (const [n, t] of told) { if (t.over || t.fails || t.text === 'crash') continue; const after = [...broke, ...crashes].some(at => at >= t.at - 1500 && at - t.at < 60000); if (!read.has(String(n))) { if (!after) { unread++; bad('never reached Claude', `#${n} ${t.text}${around(t.at - 1800, t.at + 1800, t.at)}`) } } else if (!answers.has(String(n)) && !after) { lost++; bad('lost answer', `#${n} ${t.text}${around(t.at - 1500, t.at + 2500, t.at)}`) } }
const texts = did.filter(p => p.text).map(p => p.text), twice = texts.filter((t, i) => texts.indexOf(t) !== i); if (twice.length) bad('typed twice', twice.join())
const asked = log.filter(l => l.call).reduce((n, l) => n + l.steps, 0); if (did.length > asked) bad('more done than was asked for', `${did.length} of ${asked}`)
for (const c of calm) { const late = did.filter(p => p.at > c.from && p.at < c.to); if (late.length) bad(`something was done after ${c.why}`, `${late.map(p => `${p.name} ${p.at - c.from + 250} ms`).join(', ')}${around(c.from - 1200, c.to + 100, c.from - 250)}`) }
const questions = new Map(all.filter(m => m.type === 'ask').map(m => [m.id, m])), agreed = new Set(all.filter(m => m.type === 'answered' && m.reply === 'yes').map(m => m.id)), sends = did.filter(p => p.name === 'Send').length, okayed = [...agreed].filter(id => questions.get(id)?.kind === 'step').length; if (sends > okayed) bad('sent without a yes', `${sends} sent, ${okayed} yes`)
// Memory: the middle of the first quarter after the start against that of the last.
const part = (a, b) => { const l = mem.slice(Math.floor(mem.length * a), Math.ceil(mem.length * b)).map(m => m.mb).sort((a, b) => a - b); return l[l.length >> 1] ?? 0 }, early = part(0.15, 0.4), late = part(0.75, 1); if (late > early * 1.35 + 15) bad('memory grows', `${early.toFixed(0)} to ${late.toFixed(0)} MB`)
bar?.close(); const left = await S.close(); if (left.length) bad('left running', left.join(' | ')); const noise = S.out.replace(/Claudius is ready\.\s*/g, '').trim(); if (noise) bad('the service complained', noise.slice(0, 1500))
console.log(`soak: ${rounds} rounds, ${no} messages (${unread} unread, ${lost} without an answer), ${did.length} steps, ${sends} sent with ${okayed} yes, ${calm.length} stops and pauses watched, ${busy} of ${busy + idle} happenings in the middle of work, memory ${early.toFixed(0)} to ${late.toFixed(0)} MB`); console.log(Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')); const got = log.filter(l => l.got), how = r => got.filter(r).length; console.log(`calls: ${got.length}, done ${how(l => l.status === 'done')}, cut by new words ${how(l => l.status === 'new_instruction')}, stopped ${how(l => l.status === 'stopped')}, broke off with the helper ${how(l => /not known whether/.test(l.note ?? ''))}, helper not there ${how(l => /does not start/.test(l.note ?? ''))}, the rest ${[...new Set(got.filter(l => !['done', 'new_instruction', 'stopped'].includes(l.status) && !/not known whether|does not start/.test(l.note ?? '')).map(l => l.note))].slice(0, 6).join(' / ') || 'none'}`)
const thin = [sends < 3 && 'sent messages', (count.stops ?? 0) < 5 && 'stops', busy < 30 && 'happenings in the middle of work', deaths < 5 && 'deaths of the helper'].filter(Boolean); if (thin.length) console.log(`Too few to judge by: ${thin.join(', ')}`); console.log(wrong.length ? `WRONG: ${wrong.length}` : 'nothing wrong'); process.exit(wrong.length ? 1 : 0)
