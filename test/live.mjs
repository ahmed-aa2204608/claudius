// Runs a real Claude Code conversation against the pretend desk.
import { PracticeDesk } from '../core/practice.mjs'
import { Claudius } from '../core/claudius.mjs'

const model = process.argv[2] ?? 'sonnet', effort = process.argv[3] ?? 'low'
const wait = ms => new Promise(r => setTimeout(r, ms))
const desk = new PracticeDesk({ stepMs: 450 })
const q = new Claudius({ driver: desk, model, effort })
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(2).padStart(6)
const log = (...a) => console.log(at(), ...a)
const actions = []; let modelCalls = 0, line = ''
q.hands.on('action', a => { actions.push(a); log('  hand:', a.message) })
q.on('delivered', () => log('  (message delivered)'))
await q.start()
q.session.on('ready', m => log('ready', m.model, 'tools', m.tools?.join(','), 'auth', m.apiKeySource))
q.session.on('thinking', () => modelCalls++)
q.session.on('words', w => line += w)
q.session.on('wordsEnd', () => { if (line.trim()) log('says:', line.trim()); line = '' })
q.session.on('problem', p => log('PROBLEM', p))
q.session.on('log', p => log('stderr', p.trim().slice(0, 300)))
q.session.on('closed', c => log('closed', c))
const turnEnd = () => new Promise(r => q.session.once('turnEnd', m => { log('turn end', m.subtype, `api ${m.duration_api_ms}ms`, m.is_error ? String(m.result).slice(0, 200) : ''); r(m) }))
const until = async (f, ms = 60000) => { const s = Date.now(); while (!f()) { if (Date.now() - s > ms) throw new Error('timed out'); await wait(10) } }
const checks = []; const check = (n, ok, extra = '') => { checks.push(ok); log(ok ? 'PASS' : 'FAIL', n, extra) }

try {
  log('--- 1. start, then pause and resume')
  let end = turnEnd(), s = Date.now()
  q.tell('Sort all the cards into trays by colour: teal left, amber middle, plum right.')
  await until(() => actions.length >= 1); log(`first action after ${Date.now() - s} ms`)
  await until(() => actions.length >= 3)
  q.pause(); log('PAUSE'); await wait(600); const held = actions.length, calls = modelCalls
  await wait(2500); check('nothing moved while paused', actions.length === held)
  s = Date.now(); q.resume(); log('RESUME'); await until(() => actions.length > held)
  check('resume continued without asking Claude again', modelCalls === calls, `${Date.now() - s} ms to next action`)

  log('--- 2. steer while it is working')
  await until(() => actions.length >= 6)
  const before = actions.length; s = Date.now()
  q.tell('Change of plan: put every card that is still on the desk in the left tray, whatever its colour.'); log('STEER')
  await until(() => actions.length > before + 1 || !q.session.busy)
  const moved = actions.slice(before).filter(a => a.at - s > 460)
  log(`first action under the new instruction after ${moved[0] ? moved[0].at - s : '?'} ms`)
  await end; if (q.session.busy) await turnEnd()
  check('new instruction followed', moved.length > 0 && moved.every(a => a.step.to === 'left'))
  check('finished cards were left alone', actions.slice(0, before).every(a => desk.cards.find(c => c.id === a.step.card).tray === a.step.to))
  check('desk is clear', desk.cards.every(c => c.tray))

  log('--- 3. stop, then carry on')
  desk.reset(); actions.length = 0; end = turnEnd()
  q.tell('I put all the cards back on the desk. Sort them by shape: circles left, squares middle, stars right.')
  await until(() => actions.length >= 3); s = Date.now()
  await q.stop(); log(`STOP took ${Date.now() - s} ms`); await end
  await wait(500); const n = actions.length; await wait(3000)
  check('nothing moved after stop', actions.length === n); log('busy?', q.session.busy)
  end = turnEnd(); q.tell('OK, carry on where you left off.'); await end
  const want = { circle: 'left', square: 'middle', star: 'right' }
  check('carried on and finished correctly', desk.cards.every(c => c.tray === want[c.shape]))
  check('did not redo finished cards', new Set(actions.map(a => a.step.card)).size === actions.length, `${actions.length} moves for 12 cards`)
} catch (e) { log('ERROR', e.message); checks.push(false) }
log(`${checks.filter(Boolean).length}/${checks.length} checks passed`)
q.close(); setTimeout(() => process.exit(checks.every(Boolean) ? 0 : 1), 800)
