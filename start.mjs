// Starts Claudius and its control panel. The panel is served to this computer only.
//
// What the bar is told, one line of JSON each, is { type, ... }. Most types are plain where they are sent, with send(...).
// These belong to several parts, so their form is fixed here. A bar that does not know a type leaves it out.
//   ask      { id, kind, title, detail, ms?, firm?, job, name }   one question at a time, see core/questions.mjs. ms: it runs out into
//            a yes. firm: only the button counts. job and name: the helper that asks; job is null for the main task. kind: 'plan' is
//            about a schedule: a new one, or one that Claude wants to change without the person's own word. 'search': a helper wants
//            to search the web, and its job may hold something from the person's files or apps
//   answered { id, reply: 'yes' | 'no' | 'interrupted' }
//   jobs     { list: [{ id, name, state, step, done, all, result, plan, at, files }] }   all helpers, the oldest first, whenever one of
//            them changes, at most four times a second. state: waiting, working, paused, asking, done, failed or stopped. step: what it
//            does now. done, all: parts, all is 0 without a list. result: its last words, several lines, when it is over. plan: the id
//            of its schedule, or null. at: when it was asked for. files: names of the files that the person gave for it
//   schedules { list: [{ id, name, task, when, next, state, files, sites, last }] }   all of them, whenever one changes. when: in words,
//            “every weekday at 9:00 in the morning”. next: milliseconds, or null. state: on, paused, or missed: a single one that did
//            not run, because its time went by or no helper was free. It can still be run. last: { at, state }, or null; state: working, done, failed, stopped or missed
//   files    { list: [{ id, name, size }] }   what the person gave, and has not sent along yet
//   lesson   { title, at, all, say }   the step of a lesson, from 1. at: 0 when the lesson is over
//   past     { find, list: [{ at, who, text, job }], more }   earlier talk, newest first. more: there is still older talk. at: when,
//            and the name of the line. who: you, claudius or helper. A bar gets the newest page as soon as it connects
//   lane     { lane: 'theirs' | 'fast' | 'separate', why }   where websites open now, and one line that says why, if there is a reason
//
// What the bar sends for files and earlier talk. All with POST, the key in x-claudius-key, and JSON. The answer is 204, and what is
// new comes as a message, to every bar:
//   /files   { add: ['/full/path', ...] }   hands files over. They go along with the next request, twenty at most.   -> files
//            Those that may not be read are left out, and a note says why.                                          -> note
//            { remove: id } or { remove: 'all' }   takes back what has not been sent along yet                       -> files
//   /past    { find?, before? }   a page of earlier talk: with all these words, and older than this at               -> past
//            { remove: at, find? }   deletes the request that this line belongs to, with its answers, also those still to come. 404: not there  -> past
//            { clear: true }   deletes all of it. 500: something is still there, and a note says so                  -> past
//   /settings { history: false }   from now on nothing is kept. What is there stays until it is deleted
//             { countdown: 4 | 10 | 'wait' }   seconds before a risky step is done by itself with full access, or never
//             { log: false }   from now on no step is written down, and Claude Code keeps no copy of the next conversation
//   /jobs    { start: 'the job', name? }   hands a job to a helper, with the files that wait. 409: not possible, a note says why   -> jobs
//            { tell: id, text }   new words for one of them. One that is over takes the job up again                      -> jobs
//            { pause | resume | stop | again | remove: id }   again: takes up one that is over. remove: takes one that is over
//            out of the list. All but again also with 'all'. 409: there was nothing to do                                -> jobs
//            The bar's rows also send { id, tell: 'new words' }, { id, stop: true } and { id, close: true }
//   /schedules { pause | resume | delete | run: id or 'all' }   run: now, once. 409: there was nothing to do              -> schedules
//            A new one comes about only by asking for it in words, and then as a question with kind: 'plan' and firm: true
//   /stop    { all: true }   ends all helpers too. Without it only the main task ends; when that is idle, helpers are held still
//   /lesson  { go: 'next' | 'end' }   the person has done this step, or wants no more of it. 409: there is no lesson          -> lesson
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { Background } from './core/background.mjs'
import { PracticeDesk } from './core/practice.mjs'
import { Claudius } from './core/claudius.mjs'
import { repeats } from './core/closing.mjs'
import { sounds } from './core/persist.mjs'
import { apart, called, direct, kept, media, named, order, points, aboutTab, pressed, quick, retried, spotted, urgent, usageAsked, usageSaid, small } from './core/words.mjs'
import { sayOf as whatToSay, trouble, trying } from './core/trouble.mjs'
import { forSystem } from './core/prompt.mjs'
import { Diary } from './core/diary.mjs'
import { ScreenDriver } from './core/driver.mjs'
import { Change } from './core/change.mjs'
import { Files } from './core/files.mjs'
import { Log, faults } from './core/log.mjs'
import { Past, secret } from './core/past.mjs'
import { Questions } from './core/questions.mjs'
import { Reach } from './core/reach.mjs'
import { reading } from './core/reading.mjs'
import { Attention, TakeoverWatch } from './core/takeover.mjs'
import { Field } from './core/field.mjs'
import { Names, corrected } from './core/names.mjs'
import { Speech } from './core/speech.mjs'
import { isNo, isYes } from './panel/talk.js'
import { home, openLink, opener, runFile } from './core/place.mjs'
import { MISSING, old } from './core/os/claude.mjs'
import { helper, isWindows } from './core/os/win.mjs'
import { MODELS, PLAIN, Settings, connects } from './core/settings.mjs'
import { save } from './core/store.mjs'
import { Task } from './core/task.mjs'

// “node start.mjs faults” only reads the logs of the last days, and says where things went wrong.
if (process.argv[2] === 'faults') { console.log(faults()); process.exit(0) }

const port = Number(process.env.CLAUDIUS_PORT ?? 4767)
const key = randomBytes(24).toString('hex')
const practice = process.argv.includes('--practice')
const desk = practice ? new PracticeDesk() : null
const screenDriver = practice ? null : new ScreenDriver()
if (screenDriver) try { await screenDriver.start() } catch (e) { console.error(e.message); screenDriver.close(); process.exit(1) }
const sayOf = (...a) => forSystem(whatToSay(...a))
const settings = new Settings(isWindows ? { browser: 'separate' } : {}), viewers = new Set(), canDraw = new Set()        // canDraw: the bar app, which can draw on the screen
const free = () => settings.now.access === 'full', past = new Past({ on: () => settings.now.history }), given = new Files()        // given: the files the person hands over or names
const log = new Log({ on: () => settings.now.log }), jobFile = path.join(home, 'job.json'), task = new Task({ file: jobFile, on: () => settings.now.history, secret: (t, how) => secret(t, how) || log.knows(t), files: () => given.job }); let left = Task.left(jobFile)        // left: what it was at when it was closed
const change = new Change({ files: given, windows: async () => { const r = await screenDriver?.call('list_windows', { on_screen_only: true }); if (r && !r.ok) throw new Error(r.text); return r?.data.windows ?? [] } })        // changes Word, Excel and PowerPoint files, and makes new ones
// Helpers and schedules, which work beside the main task.
const side = new Background({ main: () => app, send: (...a) => send(...a), note: (...a) => diary.note(...a), given, past, log, change, settings, port, model: () => process.env.CLAUDIUS_MODEL ?? MODELS[settings.now.model], secret: t => secret(t, { person: true }) || log.knows(t), talk: o => lately(6, o) })
const app = new Claudius({ free, countdown: () => settings.now.countdown, seen: () => viewers.size > 0, driver: desk ?? (ask => new Reach({ driver: screenDriver, ask, ownPort: port, draws: () => canDraw.size > 0, shows: () => settings.now.show, speed: () => settings.now.speed, browser: () => settings.now.browser, free, ...(process.env.CLAUDIUS_FRESH ? { profile: null } : { helper: async () => { const d = new ScreenDriver(); await d.start(); return d } }) })), model: process.env.CLAUDIUS_MODEL ?? MODELS[settings.now.model], effort: 'low', extras: [settings, past, given, change, ...(practice ? [] : side.extras)], task, session: { keep: settings.now.log }, instructions: settings.now.instructions, suggest: settings.now.suggest })
app.hands.gap = () => settings.gap
const diary = new Diary(process.env.CLAUDIUS_DIARY); diary.note('started', practice ? 'practice' : '')
const history = [], version = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')).version
let state = 'ready', speaking = 0        // speaking: when the person began with what they are saying now

// kept: the line in the history that these words have already, when a helper got them.
const send = (type, data = {}, kept) => {
  if (type === 'user') data = { at: Date.now(), ...data }        // the history shows when it was
  const line = JSON.stringify({ type, ...data }) + '\n'
  if (['user', 'said', 'note', 'mended'].includes(type)) {
    const at = ['note', 'mended'].includes(type) ? null : kept !== undefined ? kept : past.add(type === 'user' ? 'you' : data.job ? 'helper' : 'claudius', data.text + (data.files?.length ? `\n(with ${data.files.join(', ')})` : ''), { job: data.job, more: data.steering })
    history.push({ line, at }); if (history.length > 200) history.shift()
  }
  if (type === 'user' && data.text) log.asked(data.text, { more: data.steering }); if (type === 'said' && data.text) log.said(data.text)
  if (!queued) setImmediate(flush); queued += line
}
// What happens in the same moment goes out in one piece. The Mac's web view can hold back the last of several
// pieces until something else arrives, so an empty line follows, which the bar ignores.
let queued = '', after = null
const flush = () => { const all = queued; queued = ''; if (!all) return; for (const v of viewers) v.write(all); clearTimeout(after); after = setTimeout(() => { for (const v of viewers) v.write('\n') }, 40) }
// The last things that were said, on one line. own: only those of the person.
const lately = (n, { own = false } = {}) => history.map(l => JSON.parse(l.line)).filter(m => (m.type === 'user' || m.type === 'said' && !own) && m.text).slice(-n).map(m => `${m.type === 'user' ? 'User' : 'You'}: ${m.text.replace(/\s+/g, ' ').slice(0, 300)}`).join(' / ')
const setState = s => { if (s !== state) { state = s; send('state', { state }) } }

const questions = new Questions(q => send('ask', q)); let using = null, allowed_ = practice ? { control: true, see: true } : await screenDriver.permissions()
const look = () => ({ ...settings.now, own: connects(settings.now), wait: settings.wait, plain: PLAIN }); let marks = [], usage = null, warned = 0
settings.on('change', (now, old) => {
  send('settings', look())
  if (now.model !== old.model && !process.env.CLAUDIUS_MODEL) app.session.setModel(MODELS[now.model])
  if (now.instructions !== old.instructions) app.instruct(now.instructions)
  if (now.suggest !== old.suggest) app.suggestions(now.suggest); if (now.log !== old.log) app.session.keep = now.log        // counts from the next conversation on
  if (now.access === 'full') questions.allowApps()
  if (old.access === 'full' && now.access !== 'full') app.driver.forget?.()
  if (connects(now) !== connects(old)) { useOwn(connects(now)); app.tellLater(connects(now) ? 'The user switched on the fast connection to their own Chrome. Once Chrome has let Claudius in, games, programs and drawing by hand work there too.' : 'The user switched off the fast connection to their own Chrome. The web tools work as before, but games, programs and drawing by hand open in the separate Claudius browser.') }
  if (now.browser !== old.browser) app.tellLater(now.browser === 'theirs' ? 'The user wants websites to open in their own browser from now on.' : 'The user wants websites to open in the separate Claudius browser from now on, not in their own.')
})
// The person's own Chrome. Switching it on connects at once, while they are there to press Allow in Chrome.
let chrome = 'off', looking = null
const useOwn = async on => {
  clearInterval(looking); app.driver.useOwn?.(on); if (!on || !app.driver.chrome) return
  await app.driver.chrome.connect(); const until = Date.now() + 900000
  looking = setInterval(() => { if (Date.now() > until || chrome !== 'setup') clearInterval(looking); else app.driver.chrome.connect() }, 1500); looking.unref()
}
// Spoken words: names, the repair, and dictation into a field. asked: the last messages. Names are taken only from typed ones: a misheard name would otherwise be expected from then on.
let dictated = { text: '', at: 0 }        // what was dictated in the last minutes, to learn from a correction. Kept only here
const words_ = new Names({ driver: screenDriver, avoid: () => null }), asked = [], speech = new Speech({ names: words_, field: screenDriver && new Field({ driver: screenDriver, ownPort: port }), said: () => asked.filter(a => !a.heard).map(a => a.text), tell: send, note: (k, t) => diary.note(k, t), wrote: (t, was) => { dictated = { text: was ? dictated.text.replace(was, () => t) : [Date.now() - dictated.at < 180000 ? dictated.text : '', t].join(' ').trim().slice(-2000), at: Date.now() } } })
const remember = (text, heard, was) => { const a = was && asked.findLast(x => x.text === was); if (a) a.text = text; else if (!was) { asked.push({ text, heard, at: Date.now() }); if (asked.length > 6) asked.shift() } }
const learnFrom = (text, heard) => { const last = asked.at(-1); if (last?.heard && Date.now() - last.at < 180000) for (const g of words_.learn(text, last.text, !heard)) diary.note('learned', `${g.heard} -> ${g.word}`) }
app.driver.on('chrome', s => { chrome = s; send('chrome', { state: s }) })
if (connects(settings.now)) useOwn(true)        // once, at the start. Until Chrome has let it in, websites work without that connection.
let lane = null; app.driver.on('lane', l => { lane = l; send('lane', l); if (l.why) send('step', { text: l.why }) })
app.driver.on('doing', text => send('doing', { text })); given.on('doing', text => send('doing', { text })); change.on('doing', text => send('doing', { text })); given.on('change', list => send('files', { list }))
app.driver.on('lesson', m => { send('lesson', m); if (m.at) { send('step', { text: `Your turn: ${m.say}` }); log.note(`lesson, step ${m.at} of ${m.all}: ${m.say}`) } }); app.driver.on('point', p => send('point', p)); app.driver.on('raised', () => send('raised'))
app.on('judged', ({ word, ms }) => diary.note('looked whether it is finished', `${word ?? 'no answer'}, ${ms} ms`)); app.on('took', t => log.step(t))
change.on('cost', c => diary.note('worked in a file', `${c.calls} questions to Claude side by side, ${(c.ms / 1000).toFixed(1)} s`))
app.ledger.given = () => given.job.length > 0
app.on('goingOn', () => { log.note('Not finished yet, so it goes on.'); send('step', { text: 'Not finished yet, going on' }); if (state === 'ready') setState('working') })
// After a no, the other steps that need a yes are not asked about any more in that job. They may have been something else.
app.on('leftOut', list => send('note', { text: `Left out after your no: ${list.slice(0, 3).join('; ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}. Tell me if you want that after all.` }))
app.goals.on('change', c => send('parts', c))
app.driver.on('marks', m => { marks = m; send('marks', { marks }) })
desk?.on('change', () => send('desk', desk.observe()))
app.driver.on('using', name => { using = name; send('using', { name }) })
app.driver.on('using', n => n && diary.note('using', n))
// What took long, without what it was about, so that a slow moment can be explained afterwards.
app.on('took', ({ name, ms, waited, ahead }) => { if (ahead > 300) diary.note('ahead', `${name} began ${(ahead / 1000).toFixed(1)} s before Claude had written all of it`); if (ms > 4000) diary.note('slow', `${name} took ${(ms / 1000).toFixed(1)} s${waited ? `, of which ${waited.toFixed(1)} s of waiting that Claude asked for` : ''}`) })
app.hands.on('action', a => { if (!practice) send('step', { text: a.message }) })
const answered = a => send('answered', a); questions.of(app, answered)        // helpers join with the same line, see core/background.mjs
const reads = reading(app, questions)        // the bar's own hold, for somebody who reads or types under a question

// If the person starts using the app Claudius is working in, it holds still.
const attention = new Attention()
const watch = new TakeoverWatch(async (id, pid) => !app.driver.handling && [id, pid].includes(app.driver.active ?? 0) && !await app.driver.busyElsewhere?.() && attention.used(() => [id, pid].includes(app.driver.active ?? 0) && !app.hands.paused && !questions.mine, () => {
  app.pause(); send('note', { text: `You started using ${using}, so I paused. Press Resume when you want me to carry on.` })
}))
if (!practice) watch.start()
app.hands.on('state', s => { if (s === 'paused') setState('paused'); else if (s === 'stopped') setState('stopped'); else setState(app.session.busy ? 'working' : 'ready') })

await app.start(); if (!practice) side.attach(questions, answered)
let chat = false, words = ''
// A dash alone means that Claude heard something that was not meant for it.
const nothing = t => /^[-–—\s]*$/.test(t)
// The next steps it suggests are taken out of the text at once, and shown as buttons when the task is over.
let steps = [], told = '', closing = '', last = '', rounds = [], round = []        // rounds: what it said before it was sent back
const offer = () => { if (steps.length && !chat && state === 'ready' && settings.now.suggest) send('next', { list: steps }); steps = [] }
// The closing sentence came with the last steps. The person reads it now, and what Claude still adds only if it is something else.
const close = t => { const { text, next } = apart(t); closing = text.trim(); send('said', { text: closing }); steps = next }
app.on('closing', t => { close(t); setState('ready'); offer(); diary.note('did', 'showed the closing line with the last step') })
// Sent back, Claude often says once more in other words that it cannot go on or what it needs. Then only the last of these stays.
const replaced = (old, now) => {
  const says = t => { const s = sounds(t); return s.giving || s.asking }, end = now.at(-1); if (!end || !says(end)) return [...old, ...now]
  for (const t of old.filter(t => says(t) && t.length < 400)) { const i = history.findLastIndex(h => { const m = JSON.parse(h.line); return m.type === 'said' && m.text === t }); if (i >= 0) history.splice(i, 1); send('unsaid', { text: t }) }
  return [...old.filter(t => !says(t) || t.length >= 400), ...now]
}
const again = t => nothing(t) || closing && repeats(t, closing)
app.session.on('words', w => { words += w; const { text } = apart(words); if (text !== told && !again(text)) send('words', { text: told = text }) })
app.session.on('message', () => { last = '' })
app.session.on('wordsEnd', () => { const { text, next } = apart(words); last += text; if (!again(text)) { send('said', { text: text.trim() }); round.push(text.trim()) } if (words.trim()) steps = next; words = told = '' })
app.session.on('turnEnd', m => {
  if (!m.is_error) { rounds = replaced(rounds, round); round = []; if (!app.session.busy) rounds = [] } else rounds = round = []
  const owed = m.is_error || app.session.busy ? null : app.owes(last); if (owed) close(owed)
  if (!app.session.busy) { const how = app.ledger.outcome({ said: last || closing, halted: app.halted, error: m.is_error }); log.end(how, how === 'broke' ? String(m.subtype ?? '') : app.ledger.sent ? `sent back ${app.ledger.sent} time${app.ledger.sent > 1 ? 's' : ''}` : '') }
  closing = ''; diary.note('turn ended', m.is_error ? m.subtype : `after ${((m.duration_ms ?? 0) / 1000).toFixed(1)} s`)
  if (app.session.busy) return
  if (m.is_error && (gaveUp || !app.halted)) { const t = trouble(m, { resets: opensAt }), kind = gaveUp ?? t.kind; gaveUp = null; if (m.result) diary.note('Claude said', String(m.result).slice(0, 200)); return failed(kind, sayOf(kind, opensAt)) }
  if (!m.is_error) ends = []
  if (app.hands.paused) return
  broken = null; if (state !== 'stopped') setState('ready')
  offer()
})
// Claude could not answer. One plain sentence says what is wrong and what to do, with a button to try again. If nothing was
// done yet and the reason may be gone already, it is tried once more without a word.
let broken = null, gaveUp = null, opensAt = null, worked = false, again_ = false, shaky = false, ends = []
const failed = (kind, say) => {
  // Not while everything stands still: only the person ends a pause, or what they are just saying.
  if (kind === 'other' && !worked && !again_ && !app.hands.paused && app.again()) { again_ = true; diary.note('did', 'asked Claude once more, because it broke off before anything was done'); return setState('working') }
  if (shaky) { shaky = false; send('note', { text: '' }) }
  broken = { kind }; steps = []; diary.note('Claude could not go on', kind); send('said', { text: say }); setState('ready'); send('next', { list: ['Try again'] })
}
const retry = text => {
  const kind = broken?.kind; if (!kind || working()) return false; send('user', { text })
  if (kind === 'signin' || !app.session.alive) renew()        // a Claude that was signed out does not notice that this has changed
  const done = app.done(); if (!app.again(worked ? `your last answer broke off, and some steps may be done already. ${done ? `Done for certain, before it broke off: ${done}. The one after that may be done too. ` : ''}Look at how it is now, and go on from there without doing anything twice.` : null)) return false
  broken = null; again_ = true; acted.at = 0; diary.note('told', 'try again'); setState('working'); return true
}
app.on('took', () => { worked = true }); app.hands.on('action', () => { worked = true }); app.early.on('began', () => { worked = true })        // also a step that has only begun: it may still be done
// While Claude Code tries to reach Claude by itself, the person hears why nothing happens. Waiting does not help someone who is signed out.
app.session.on('trying', m => {
  const t = trying(m); if (!t || app.halted) return; if (t.hopeless && !gaveUp) { gaveUp = t.kind; app.session.interrupt(); return }
  if (t.say && !shaky) { shaky = true; diary.note('no answer from Claude', t.kind); send('note', { text: t.say }) }
})
app.session.on('message', () => { if (shaky) { shaky = false; send('note', { text: '' }) } })
const renew = atOnce => { app.renew(atOnce); app.recall = before; if (given.known) app.tellLater(given.known) }
// The last things that were said, for a new Claude that knows nothing of them. A task that was not finished is not among them: it
// is given in full, either as the task itself, when it is tried again, or as something that the new words may belong to.
const before = ({ open, said, done = '', again = false }) => {
  const known = new Set([...open.map(t => t.said), said]), all = history.map(l => JSON.parse(l.line)).filter(m => m.text && (m.type === 'said' || m.type === 'user' && !known.has(m.text) && !retried(m.text))).slice(-8)
  const last = all.map(m => `${m.type === 'user' ? 'User' : 'You'}: ${m.text.replace(/\s+/g, ' ').slice(0, 300)}`), left = again ? '' : app.whole(open)
  return `(From Claudius: the conversation had to begin anew, so you do not remember it. ${last.length ? `What was said last, for you to know, not to be done again: ${last.join(' / ')}` : ''}${left ? ` Not finished, because it broke off: “${left.replace(/\s+/g, ' ').slice(0, 6000)}”${done ? ` Steps that were done for it: ${done}.` : ''} If the new words belong to that, go on with it. If not, leave it.` : ''})`
}
// Claude did not even answer to Stop. A new one takes its place, and gets what was said since then.
app.on('deaf', () => {
  if (quitting) return; diary.note('Claude Code does not answer', 'a new one is started'); renew(true); if (!app.lines.length) return
  if (app.hands.paused || !app.again()) stands(sayOf('other')); else { again_ = true; setState('working') }
})
// Claude Code reports how much of the plan's limits is used. Say so in good time.
app.session.on('usage', u => {
  const part = p => p && { used: p.utilization ?? 0, resets: p.resetsAt }, w = u.unifiedWindows ?? {}
  usage = { hours: part(w.five_hour), week: part(w.seven_day) }; send('usage', usage)
  const top = Math.max(usage.hours?.used ?? 0, usage.week?.used ?? 0), step = [0.95, 0.8, 0.5].find(x => top >= x) ?? 0
  opensAt = u.status === 'rejected' ? u.resetsAt ?? null : null        // whether that stops Claude shows at the end of the turn, and is said once, there
  if (u.status !== 'rejected' && step > warned) send('note', { text: `You have used ${Math.round(top * 100)}% of your ${top === usage.hours?.used ? '5-hour' : 'weekly'} Claude limit.` })
  warned = step
})
app.session.on('tidied', ({ ms, before }) => diary.note('conversation shortened', `${(ms / 1000).toFixed(1)} s, it had ${Math.round(before / 1000)}k`))
// There is no dead end here: without a running Claude Code, new words and “Try again” start one.
const stands = say => { broken = { kind: 'other' }; send('said', { text: say }); setState('ready'); send('next', { list: ['Try again'] }) }
app.session.on('problem', p => { diary.note('Claude Code did not start', p); stands([MISSING, old()].includes(p) ? `${p} Then press “Try again”.` : 'Claude Code could not be started. Check that it is installed, then press “Try again”.') })
// Claude Code ended by itself. A new one takes its place, unless that happens again and again.
let busy_ = false, stood = false; app.session.prependListener('closed', () => { busy_ = working(); stood = app.hands.paused || !!app.held })        // before the hands stop, which changes the state and ends a pause
app.session.on('closed', (code, last) => {
  if (quitting) return; if (code && last) diary.note('Claude Code said', last.split('\n').at(-1).slice(0, 200)); const was = busy_, now = Date.now(); ends = [...ends.filter(t => now - t < 300000), now]; diary.note('Claude Code ended', String(code)); words = told = ''
  if (ends.length > 3) { log.end('broke', 'Claude ended several times'); return stands(forSystem('Claude ended several times in a row. Open Terminal and type claude to see what it says, then press “Try again”.')) }
  // In the middle of a job, it is taken up where it stood. Claude Code still has the conversation, if copies of it are kept.
  log.note(`Claude Code ended (${code}).`); if (was && !stood && !app.halted && task.fall()) {        // only the person ends a pause
    const knows = task.falls === 1 && settings.now.log && !!app.session.id; if (knows) app.session.restart({ knows }); else renew(); if (app.takeUp({ knows })) { diary.note('did', `took the job up again${knows ? '' : ', with a new Claude'}`); send('step', { text: 'Claude broke off, going on' }); return setState('working') }
  } else renew()
  if (was) { log.end('broke', 'Claude ended'); stands(sayOf('other')) } else if (state !== 'stopped') setState('ready')
})
// The helper that works the screen is gone and cannot be started, or macOS may not allow it any more. The card with the
// button comes back, and goes again by itself as soon as all is well.
let checked = 0
const lost = down => { if (quitting || Date.now() - checked < 5000) return; checked = Date.now(); if (down) { allowed_ = { control: false, see: false }; send('permissions', allowed_) } checkPermissions(true) }
screenDriver?.on('revived', () => { diary.note('did', 'started the screen helper again'); if (!allowed_.control) send('note', { text: '' }) }); screenDriver?.on('down', why => { diary.note('the screen helper does not start', why); send('note', { text: 'The part of Claudius that works the screen does not start. I keep trying. If this stays, close Claudius and start it again.' }); lost(true) }); screenDriver?.on('refused', () => lost(false))

// The page has to know the system before it draws its first word, so on Windows that stands in the page itself.
const dressed = (name, data) => isWindows && name.endsWith('.html') ? String(data).replace('<html ', '<html data-system="win32" ') : data
const allowed = req => {
  const a = Buffer.from(String(req.headers['x-claudius-key'] ?? '')), b = Buffer.from(key)
  return a.length === b.length && timingSafeEqual(a, b)
}
const files = { '/': ['index.html', 'text/html'], '/panel.css': ['panel.css', 'text/css'], '/panel.js': ['panel.js', 'text/javascript'],
  '/bar': ['bar.html', 'text/html'], '/bar.css': ['bar.css', 'text/css'], '/bar.js': ['bar.js', 'text/javascript'],
  '/look.js': ['look.js', 'text/javascript'], '/feel.js': ['feel.js', 'text/javascript'], '/glass.js': ['glass.js', 'text/javascript'], '/wreath.js': ['wreath.js', 'text/javascript'],
  '/answer.js': ['answer.js', 'text/javascript'], '/words.js': ['words.js', 'text/javascript'], '/talk.js': ['talk.js', 'text/javascript'], '/icon.png': ['icon.png', 'image/png'] }

let holding = null
// Orders that act at once. What is said to stop, pause, silence or close something does not wait for Claude.
let soon = null, soonFor = null, heardNo = 0, stilled = { at: 0, r: null }
const PLAIN_WORDS = { mute: 'Mute it', unmute: 'Turn the sound on', halt: 'Stop the video', shut: 'Close the video', play: 'Play it', stop: 'Stop', pause: 'Pause', skip: 'Skip the ad', dismiss: 'Close the pop-up' }
const cut = () => { clearTimeout(soon); soon = soonFor = null; send('cut') }        // the bar drops the phrase: it has been dealt with
const working = () => ['working', 'paused'].includes(state)
const GO_ON = /^(?:(?:yes|yeah|yep|yup|sure|ok(?:ay)?|please|ja|oui|sí|si|نعم|أيوه|اي)(?: |$))*(?:(?:please )?(?:go on|carry on|continue|go ahead|do it|do that|do|keep going|finish it|resume)(?: with (?:it|that))?)?(?: please| thanks| thank you)?$/i        // a yes to the question whether to go on
let acted = { o: null, at: 0 }
async function act(o, text, loud, sure = false) {
  // The same words can arrive once more, before the bar has dropped them. That is not a second order.
  if (o === acted.o && Date.now() - acted.at < 4000) return true
  const was = acted; acted = { o, at: Date.now() }; const did = await perform(o, text, loud, sure); if (!did) acted = was; return did
}
// “Skip the ad”, “close the pop-up”, “press not now”: Claudius presses it itself. An advert that cannot be skipped yet is
// waited for. False when there is nothing it could mean, and then Claude gets the words.
let pressing = 0
// The advert may play in the person's own browser, where Claudius cannot tell that it is the one making the sound. Skipping
// presses nothing but the player's own Skip button, so these words count without the name.
const skipOnly = text => spotted(text) === 'skip' ? 'skip' : null
function press(kind, name, text) {
  const mine = ++pressing, t0 = Date.now(); let shown = false
  if (kind === 'press') app.ledger.anew()        // they name the button themselves: an earlier no to it is over, and they are asked again
  const show = () => { if (shown) return; shown = true; if (working()) app.letGo(); else send('user', { text }) }
  return new Promise(taken => {
    const asks = () => { show(); taken(true) }; app.once('ask', asks)
    Promise.resolve(app.driver.quick?.(kind, { name: name ?? '', still: () => pressing === mine && !quitting, say: t => { show(); send('step', { text: t }); taken(true) } })).catch(() => null).then(r => {
      app.off('ask', asks); if (!r) return taken(false)
      // It broke off in the middle of the press. Claude gets the words, and has to know that it may be done already.
      if (r.unknown) {
        diary.note('did', `${kind}: broke off, so it is not known whether it was done`)
        app.tellLater(`From Claudius: at “${text.slice(0, 80)}” Claudius pressed it itself, and that broke off. It is not known whether it was done. Look first, and do it only if it was not.`)
        if (shown) { const say = 'That broke off, so I do not know whether it was done. Please have a look.'; send(working() ? 'step' : 'said', { text: say }) }
        return taken(false)
      }
      diary.note('did', `${kind}: ${r.did} after ${((Date.now() - t0) / 1000).toFixed(1)} s`); show()
      if (!working()) { send('said', { text: r.did }); app.tellLater(`Since your last message the user said “${text.slice(0, 80)}”, and Claudius did that itself: ${r.did}`) }
      else if (kind === 'press') { const { steering } = app.tell(text, { heard: true, did: r.did }); send('user', { text, steering }) } else send('step', { text: r.did })
      taken(true)
    })
  })
}
// Work in the background: a job for a helper, or an order to one or about a schedule. Done at once and without Claude, while the
// main task goes on. False when the words are about something else.
function beside(text, sure) {
  if (practice) return false; const busy = working(), r = side.words(text, { sure }); if (!r) return false
  if (r.all && !(r.did || busy)) return false; diary.note('did', 'something with helpers or schedules')
  if (r.all === 'stop' && busy) { pressing++; send('user', { text }); if (r.did) send('note', { text: r.did }); app.stop().catch(e => console.error(e.message)); return true }
  if (r.all === 'pause' && busy) { app.held = false; app.pause() } else app.letGo(); if (r.all === 'resume' && state === 'paused') app.resume()
  if (busy) r.did && send('note', { text: r.did }); else { send('user', { text }, r.line); if (r.did) send('said', { text: r.did }) } return true
}
async function perform(o, text, loud, sure = false) {
  const d = app.driver
  if (o === 'stop' && /\b(?:everything|all)\b/i.test(text) && beside(text, sure)) return true
  if (quick(o)) return press(o, null, text)
  if (media(o)) {
    const r = await d.media?.(o, { loud, sure }) ?? (o === 'halt' && Date.now() - stilled.at < 15000 ? stilled.r : null); if (!r) return false; stilled.at = 0
    diary.note('did', `${o}: ${r.did}`); if (r.mac && o === 'mute') send('silenced')
    if (working() && r.watched && ['halt', 'shut'].includes(o)) { const { steering } = app.tell(text, { heard: true, did: r.did }); send('user', { text, steering }); setState('working') }        // it was watching that video
    else if (working()) { app.letGo(); send('step', { text: r.did }) } else { send('user', { text }); send('said', { text: r.did }) }
    return true
  }
  if (['stop', 'pause'].includes(o)) pressing++
  if (o === 'stop' && working()) { diary.note('did', 'stop'); send('user', { text }); app.stop().catch(e => console.error(e.message)); return true }
  if (o === 'pause' && working()) { diary.note('did', 'pause'); app.held = false; app.pause(); return true }
  if (o === 'resume' && state === 'paused') { diary.note('did', 'resume'); app.resume(); return true }
  const held = working() || practice ? null : o === 'resume' ? side.release() : await d.sounding?.() ? null : side.hold(); if (held) { send('user', { text }); send('said', { text: held }); return true }        // only helpers are at work
  if (!working() && (o === 'resume' || await d.sounding?.())) return perform(o === 'resume' ? 'play' : 'halt', text, loud)
  return false
}
// “Remember that ...” and “forget that ...”. Kept at once, in the person's own words.
function keep(k, text) {
  const r = settings.keep(k); if (!r) return false
  if (r.no) { app.letGo(); send('note', { text: r.no }); return true }        // what must not be kept is not written down anywhere
  diary.note('did', k.add ? 'remember' : 'forget')
  if (working()) { const { steering } = app.tell(text, { did: `${r.did} Go by it from now on, also in this task.` }); send('user', { text, steering }) } else { send('user', { text }); send('said', { text: r.did }) }
  return true
}
// The volume, and opening an app or a well-known site, without Claude. False when Claude has to do it.
async function straight(d, text) {
  const t0 = Date.now(), epoch = app.hands.epoch, report = r => { diary.note('did', `${d.kind}: ${r.did} after ${((Date.now() - t0) / 1000).toFixed(1)} s`); app.tellLater(`Since your last message the user said “${text.slice(0, 80)}”, and Claudius did that itself: ${r.did}`); return true }
  if (d.kind === 'volume') {
    if (d.loose && working()) return false; const r = await app.driver.volume?.(d); if (!r) return false
    if (working()) { app.letGo(); send('step', { text: r.did }) } else { send('user', { text }); send('said', { text: r.did }) } return report(r)
  }
  if (working() || questions.mine || !free() || !app.driver.launch) return false        // while it works, “open ...” changes the task
  let began = false; const r = await app.driver.launch(d.what, app.hands, () => { began = true; send('user', { text }); setState('working'); send('doing', { text: `Opening ${d.what}` }) }, d.where).catch(() => null)
  if (app.hands.epoch !== epoch) return true        // stopped meanwhile
  if (began && !app.session.busy) setState('ready'); if (!r) return began ? 'shown' : false
  if (!began) send('user', { text }); send('said', { text: r.did }); return report(r)
}
app.hands.on('state', s => { if (s === 'stopped' || (s === 'paused' && !app.held)) app.driver.still?.() })        // what it is watching stands still as well
const server = http.createServer(async (req, res) => {
  // Refuse other host names, so a web page cannot reach the panel by DNS tricks.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return res.writeHead(403).end()
  const url = new URL(req.url, 'http://localhost')
  if (req.method === 'GET' && files[url.pathname]) {
    const [name, type] = files[url.pathname]
    return res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'" }).end(dressed(name, await readFile(new URL(`./panel/${name}`, import.meta.url))))
  }
  if (!allowed(req)) return res.writeHead(401).end()
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
    if (!practice) side.heard(); if (queued) flush(); for (const h of history) res.write(h.line)
    res.write([{ type: 'mode', practice, version }, { type: 'state', state }, { type: 'permissions', ...allowed_ }, { type: 'using', name: using }, { type: 'parts', ...app.goals.view }, { type: 'settings', ...look() }, { type: 'chrome', state: chrome }, lane && { type: 'lane', ...lane }, usage && { type: 'usage', ...usage }, { type: 'marks', marks }, desk && { type: 'desk', ...desk.observe() }, questions.first && { type: 'ask', ...questions.first }, ...(practice ? [] : side.state), { type: 'files', list: given.list }, { type: 'past', ...past.page() }, app.driver.lesson?.now && { type: 'lesson', ...app.driver.lesson.now }, left && { type: 'user', text: left.asked[0], at: left.at }, left && { type: 'said', text: 'I was closed in the middle of this. Shall I go on?' }, { type: 'live' }, left && { type: 'next', list: ['Go on with it'] }].filter(Boolean).map(m => JSON.stringify(m) + '\n').join(''))
    if (url.searchParams.has('draws')) canDraw.add(res)
    viewers.add(res); return req.on('close', () => { viewers.delete(res); canDraw.delete(res); if (viewers.size) return; attention.bar(false); if (reads.on) { reads.free(); app.letGo() } })        // nobody reads any more, and no time runs while no bar is there
  }
  if (req.method === 'GET' && url.pathname === '/status') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ state: app.session.alive ? state : 'closed', practice, permissions: allowed_, watching: viewers.size, helpers: side.jobs.open.length }))
  if (req.method !== 'POST') return res.writeHead(404).end()
  const json = o => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o))
  let body = ''; const most = ['/tell', '/write', '/heard'].includes(url.pathname) ? 400000 : 20000        // spoken words come with the time of each one
  for await (const c of req) { body += c; if (body.length > most) return res.writeHead(413).end() }
  if (url.pathname === '/tell') {
    let text = '', heard = false, loud = false, clean = false, alone = false, held = false, after = NaN, at = null, byName = false, details = null; try { const b = JSON.parse(body); at = b.at; details = b.words; text = String(b.text ?? '').trim(); heard = b.heard === true; loud = b.loud === true; clean = b.clean === true; held = heard && b.held === true; after = b.after } catch {}
    clearTimeout(soon); soon = soonFor = null; let now = null; const began = speaking; if (heard) speaking = 0
    // What Claudius does by itself can take longer than the bar waits for an answer, such as a slow website. An empty line now
    // and then says that it is at work, but not for ever. Once the words are dealt with, nothing is held for them any more.
    const beat = setInterval(() => { for (const v of viewers) v.write('\n') }, 1500), tired = setTimeout(() => clearInterval(beat), 60000)
    res.once('close', () => { clearInterval(beat); clearTimeout(tired); if (!working()) app.letGo() })
    if (heard) {
      const name = loud && !held ? called(text) : named(text), mine = loud && !held && await app.driver.sounding?.()
      // While other sound plays, only this counts: what is said to it by name, an order it can act on, and, when the
      // microphone hears no other sound, whatever is said while it works.
      if (name !== null) { byName = true; text = name; if (!text) { app.letGo(); return res.writeHead(204).end() } }
      else if (loud && !held) {        // with the key held down, everything is meant for it
        now = order(text) ?? (working() || mine ? spotted(text) : skipOnly(text)); alone = now === 'skip' && !working()
        if (!now && !(clean && working()) && !(direct(text)?.by < 0)) {        // “volume down” is no harm, whoever says it
          diary.note('ignored', `${text.split(/\s+/).length} words, no name, while other sound plays`); app.letGo(); if (working() && text.length < 90) send('ignored', { text }); return res.writeHead(204).end() }
      }
    }
    if (!text) return res.writeHead(400).end()
    if (held) { clearTimeout(holding); if (Number.isFinite(after)) diary.note('by key', `${Math.round(after)} ms after letting go`) }
    // In a lesson, these words mean that this step is done.
    if (app.driver.lesson?.now && !questions.mine && /^(?:ok(?:ay)?,? )?(?:done|next(?: step| one)?|i did(?: it)?|i['’]?m done|it['’]?s done|finished|ready)[.!]?$/i.test(text)) { app.letGo(); app.driver.lesson.press('next'); return res.writeHead(204).end() }
    // An open question comes before everything else: “do it” and “do not” are the answer to it.
    const yes = isYes(text)
    const question = questions.mine
    if (question && yes && (question.firm || heard && !question.ms)) { app.letGo(); send('note', { text: `To say yes, press the button.${held || !heard ? '' : ' While I keep listening, a voice from somewhere else could be mistaken for yours.'}` }); return res.writeHead(204).end() }
    // A yes counts for this question only if it stood there when the yes was begun. Another one may have made way a moment ago.
    // Words reach us some time after they are begun, and are over only after a silence. Nobody reads and types within a second.
    if (question && yes && !questions.stood(!heard ? Date.now() - 1000 : began ? began - (held ? 300 : 700) : Date.now() - settings.wait * 1000)) { app.letGo(); send('note', { text: `Another question came up just now. ${heard ? 'Say' : 'Type'} yes again if you mean this one.` }); return res.writeHead(204).end() }
    if (question && yes) { send('user', { text }); app.letGo(); app.answer(question.id, 'yes'); return res.writeHead(204).end() }
    // Without a task there is nothing to stop or to pause but the question itself. Then “stop” and “no, wait” are a no as well.
    if (question && (isNo(text) || !working() && ['stop', 'pause'].includes(order(text)))) { send('user', { text }); app.letGo(); app.answer(question.id, 'no'); return res.writeHead(204).end() }
    // While it is open, only what names helpers or schedules is about those.
    if ((!question || /\b(?:helpers?|schedules?|scheduled|everything|meanwhile|in the background|on the side)\b/i.test(text)) && beside(text, !heard || held || byName)) return res.writeHead(204).end()
    // The job it was at when it was closed. Only the person takes it up again.
    const back = !!left; if (left) {
      const t = left, plain = text.replace(/[.,!]+/g, ' ').replace(/\s+/g, ' ').trim(); left = null; side.saw = true; const its = given.again(t.files); if (its) app.tellLater(its)
      if (plain && GO_ON.test(plain) && !working() && !questions.mine) { task.take(t); if (app.takeUp()) { send('user', { text }); setState('working'); return res.writeHead(204).end() } }
      // Anything else is for Claude, which hears what the question was: “yes, but only the first two”, “no, leave it”.
      const was = new Task(); was.take(t); app.tellLater(`From Claudius: it was closed in the middle of a job, and the user was just asked whether to go on with it. What they say now may be the answer to that, or something new. Go on with the job only if they want it. The job: ${was.plan}`)
    }
    const sure = !heard || held || byName        // surely meant for it
    // A few words act at once, without waiting for Claude.
    const command = now ?? order(text); if (held && command && !['stop', 'pause'].includes(command)) app.letGo()
    if (command && await act(command, now ? PLAIN_WORDS[now] ?? text : text, loud, sure)) return res.writeHead(204).end()
    if (broken && retried(text) && retry(text)) return res.writeHead(204).end()
    if (usageAsked(text)) { const did = usageSaid(usage); diary.note('did', 'told how much of the limit is used'); if (working()) { app.letGo(); send('step', { text: did }) } else { send('user', { text }); send('said', { text: did }); app.tellLater(`Since your last message the user asked how much of their Claude limit they have used, and Claudius said: ${did}`) } return res.writeHead(204).end() }
    // Orders went by the words as they were heard. From here on the names count that the second recogniser heard better.
    const spoke = held && details && !now ? speech.request(text, details) : null; if (spoke) text = spoke.text
    const memo = sure ? kept(text) : null; if (memo && keep(memo, text)) return res.writeHead(204).end()
    // “No, I said Krita” after dictation is for the word list. Claude has not seen what was dictated, so it could do nothing with it.
    const slip = sure && !question && dictated.at > Math.max(Date.now() - 180000, asked.at(-1)?.at ?? 0) ? corrected(text, dictated.text) : null
    if (slip && !words_.add(slip.word, slip.heard)) {
      const did = `From now on I listen for “${slip.word}”, not “${slip.heard}”.`; diary.note('learned', `${slip.heard} -> ${slip.word}`); dictated.text = dictated.text.replaceAll(slip.heard, () => slip.word)
      if (working()) { app.letGo(); send('step', { text: did }) } else { send('user', { text }); send('said', { text: did }) } return res.writeHead(204).end()
    }
    const self = command ? null : direct(text), done = self && await straight(self, text); if (done === true) return res.writeHead(204).end()
    // There was no advert. The words may have come from the video itself, so they do not start anything.
    if (alone) { diary.note('ignored', '“skip the ad” while other sound plays, and no advert was found'); app.letGo(); return res.writeHead(204).end() }
    if (now && quick(now)) text = PLAIN_WORDS[now]              // without what else was heard around it
    const button = questions.mine ? null : pressed(text); if (held && button) app.letGo(); if (button && await press('press', button, text)) return res.writeHead(204).end()
    if (heard && !working() && ['stop', 'pause', 'resume'].includes(command)) return res.writeHead(204).end()           // there is nothing to stop
    if (stilled.at && !command && Date.now() - stilled.at < 15000 && !stilled.r?.watched) app.driver.media?.('play')        // “stop” was only the beginning of something else
    stilled.at = acted.at = 0; diary.note(working() ? 'steered' : 'told', `${text.split(/\s+/).length} words`); let shown = done === 'shown', seen = null
    // “What does this page say?”: the page in front of them goes along, so that Claude can answer at once.
    if (!working() && settings.now.browser === 'theirs' && aboutTab(text) && app.driver.tab) {
      if (!shown) { shown = true; send('user', { text }) } setState('working'); const t = Date.now(), epoch = app.hands.epoch; seen = await app.driver.tab(); if (app.hands.epoch !== epoch) return res.writeHead(204).end()
      if (seen) diary.note('did', `read the page in front, ${Date.now() - t} ms`)
    }
    // “What is this?”: they point at something with the mouse. Claude gets a picture of that spot together with the words.
    if (!seen && held && Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) && points(text) && app.driver.under) {
      const t = Date.now(); if (!shown && !working()) { shown = true; send('user', { text }) }; if (settings.now.show) { send('point', { x: at[0], y: at[1], ms: 160 }); send('point', { gone: true }) }
      seen = await app.driver.under(at, free()); if (seen) side.saw = true; if (seen) diary.note('did', `looked where the mouse pointed${seen.image ? '' : ', without a picture'}, ${Date.now() - t} ms`)
    }
    // Files that wait go along with it, and so do those it names, if it was surely said by the person.
    const wait = given.list.map(f => f.name), { waiting } = given, heard_ = sure ? given.hear(text) : [], along = given.along(heard_); if (along) app.tellLater(along)
      if (!app.session.alive) renew()
    const { steering, aside } = app.tell(text, { heard, held, sure, seen, also: spoke?.also }); if (!aside) given.begins([...waiting, ...heard_], { more: steering || back, sure }); if (!aside) chat = small(text); if (!steering) { worked = again_ = false; broken = null }; if (!shown) send('user', { text, steering, ...(wait.length && { files: wait }) }); if (along) log.note(`with ${[...new Set([...wait, ...heard_.map(f => f.name)])].map(n => `“${n}”`).join(', ')}`); setState('working')
    if (spoke) speech.polish(spoke, text).then(t => t && remember(t, true, text)).catch(() => {}); if (!aside) { learnFrom(text, heard); remember(text, heard) }
  } else if (url.pathname === '/names') {        // the Mac app asks as soon as the key is down: which names are likely now?
    return json({ names: await speech.begin() })
  } else if (url.pathname === '/write') {        // dictation into the field with the cursor
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} if (!settings.now.dictate || state === 'closed') { speech.drop(); return res.writeHead(403).end() }
    if (b.begin) return json(await speech.start({ own: b.own === true }))
    if (b.dropped) speech.drop(); else if (b.piece) speech.piece(b.piece); else return json({ ok: (await speech.finish(b.text, b.words))?.ok === true })
  } else if (url.pathname === '/heard') {        // spoken words that are for a helper: only joined, with the names that are likely now
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} return json({ text: speech.request(String(b.text ?? '').trim(), b.words).text })
  } else if (url.pathname === '/words') {        // the person's own words, for recognition
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} const no = b.add ? words_.add(b.add) : b.drop ? words_.drop(b.drop) ? null : 'That is not in the list.' : null; return json({ list: words_.own.map(o => o.word), ...(no && { no }) })
  } else if (url.pathname === '/hearing') {
    // What is being said right now. “No, wait” holds everything at once; the rest of the sentence says what to do instead.
    let b = {}; try { b = JSON.parse(body) } catch {}
    // The key is down: everything stands still until it is let go. The time limit is only for the case that this never arrives.
    if (b.held === true && b.ask !== undefined) { clearTimeout(holding); reads.hold(b.ask); holding = setTimeout(() => { reads.free(); app.letGo() }, 150000); return res.writeHead(204).end() }
    // again: still the same hold, said once more before the time limit. The speaking did not begin anew.
    if (b.held === true && b.again) { speaking ||= Date.now(); clearTimeout(holding); app.hold(); holding = setTimeout(() => app.letGo(), 150000); return res.writeHead(204).end() }
    if (b.held === true) { speaking = Date.now(); speech.mender.ready(); if (state !== 'working') app.driver.wake?.(); ++heardNo; clearTimeout(soon); soon = soonFor = null; clearTimeout(holding); app.hold(); holding = setTimeout(() => app.letGo(), 150000); return res.writeHead(204).end() }
    const text = String(b.text ?? ''), loud = b.loud === true, mineNo = ++heardNo; clearTimeout(holding)
    if (text && state !== 'working') app.driver.wake?.(text)
    if (!text) speaking = 0; else speaking ||= Date.now()
    if (!text) { if (b.ask !== undefined) reads.free(b.ask); app.letGo(); clearTimeout(soon); soon = soonFor = null }
    else {
      const name = loud ? called(text) : named(text), mine = loud && !!await app.driver.sounding?.()
      const question = questions.mine
      // Any words hold the countdown of an open question, with a task or without: it must not run out into a yes while they are saying “stop” or “no”.
      if ((!loud || name !== null || b.clean) && (question?.ms || state === 'working' && urgent(name ?? text))) app.hold()
      if (app.held) holding = setTimeout(() => app.letGo(), 12000)
      // An order is carried out as soon as it is clear that nothing more follows, not when the microphone thinks the sentence is over.
      const o = question ? null : name !== null ? order(name) : loud ? working() || mine || b.clean ? spotted(text) : skipOnly(text) : order(text)
      if (mineNo === heardNo && o !== soonFor && !(o && o === acted.o && Date.now() - acted.at < 4000)) {
        clearTimeout(soon); soonFor = o; const said = name ?? text
        // Whatever comes after “stop”, the work and what is playing stand still at once.
        if (['stop', 'pause'].includes(o) && state === 'working') { app.hold(); clearTimeout(holding); holding = setTimeout(() => app.letGo(), 12000) }
        if (['stop', 'halt', 'shut', 'pause'].includes(o) && (mine || !loud && await app.driver.sounding?.())) { const r = await app.driver.media?.('halt'); if (r) { stilled = { at: Date.now(), r }; diary.note('did', 'held what was playing') } }
        if (o && o !== 'resume' && mineNo === heardNo) soon = setTimeout(async () => { soonFor = null; if (await act(o, name !== null || !loud ? said : PLAIN_WORDS[o] ?? said, loud)) cut() }, media(o) || quick(o) ? 350 : 800)
      }
    }
  } else if (url.pathname === '/files') {
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} if (!Array.isArray(b.add) && typeof b.remove !== 'string') return res.writeHead(400).end()
    if (b.add) { const no = given.give(b.add); if (no) send('note', { text: no }) } else given.drop(b.remove)
  } else if (url.pathname === '/past') {
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} const show = o => send('past', past.page(o))
    if (b.clear === true) { try { past.clear(); diary.forget(); log.clear(); side.forget(); if (!working()) task.forget(); left = null; history.length = asked.length = 0; dictated = { text: '', at: 0 } } catch (e) { send('note', { text: `Not all of it could be deleted: ${e.code ?? e.message}` }); show(); return res.writeHead(500).end() } diary.note('did', 'deleted the history'); show() }
    else if (b.remove !== undefined) { const gone = past.remove(b.remove); if (!gone.length) return res.writeHead(404).end(); for (let i = history.length; i--;) if (gone.includes(history[i].at)) history.splice(i, 1); show({ find: b.find }) }
    else show({ find: b.find, before: b.before })
  } else if (url.pathname === '/mic') { let m = {}; try { m = JSON.parse(body) } catch {} diary.note('microphone', String(m.mic ?? '').slice(0, 80)) }
  else if (url.pathname === '/attending') { let a = {}; try { a = JSON.parse(body) } catch {} attention.bar(a.on === true) }
  else if (url.pathname === '/settings') { let a = {}; try { a = JSON.parse(body) } catch {} if (settings.change(a)) return res.writeHead(400).end() }
  else if (url.pathname === '/chrome') { if (connects(settings.now)) useOwn(true) }          // try again
  else if (url.pathname === '/parts') { let p = {}; try { p = JSON.parse(body) ?? {} } catch {} if (!app.change(p)) return res.writeHead(409).end(); if (p.add) given.hear(p.add); diary.note('did', p.add ? 'added a step, by hand' : p.back ? 'put a step back, by hand' : 'crossed out a step, by hand') }
  else if (url.pathname === '/lesson') { let b = {}; try { b = JSON.parse(body) ?? {} } catch {} if (!['next', 'end'].includes(b.go) || !app.driver.lesson?.press(b.go)) return res.writeHead(409).end() }
  else if (url.pathname === '/wipe') app.driver.marks?.clear()
  else if (url.pathname === '/pause') app.pause()
  else if (url.pathname === '/resume') app.resume()
  else if (url.pathname === '/stop') {
    let b = {}; try { b = JSON.parse(body) ?? {} } catch {} diary.note('did', 'stop, by button or key'); pressing++
    if (b.all === true) side.jobs.stop('all'); else if (!working()) { const did = side.hold(); if (did) send('note', { text: did }) } await app.stop()
  }
  else if (['/jobs', '/schedules'].includes(url.pathname) && !practice) { let b = {}; try { b = JSON.parse(body) ?? {} } catch {} return res.writeHead(side.route(url.pathname, b)).end() }
  else if (url.pathname === '/quit') { res.writeHead(204).end(); return quit('Claudius is closed. Type /claudius in Claude Code to start it again.') }
  else if (url.pathname === '/answer') {
    let a = {}; try { a = JSON.parse(body) } catch {}
    if (!['yes', 'no'].includes(a.reply) || questions.answer(String(a.id), a.reply) === false) return res.writeHead(409).end()
  } else if (url.pathname === '/permit' && !practice) { if (!isWindows) { askedMac = true; await screenDriver.askMac() } checkPermissions() }
  else if (url.pathname === '/reset') { if (!desk) return res.writeHead(404).end(); if (app.session.busy) return res.writeHead(409).end(); desk.reset() }
  else return res.writeHead(404).end()
  res.writeHead(204).end()
})
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Claudius may already be running.` : e.message); app.close(); process.exit(1) })
server.listen(port, '127.0.0.1', () => {
  save(runFile, { pid: process.pid, port, key })     // lets /claudius find it again
  console.log(process.argv.includes('--quiet') ? 'Claudius is ready.' : `Claudius is ready: ${opener({ port, key })[1][0]}`)
  if (!process.argv.includes('--no-open')) openLink({ port, key })
})
let checking = false, askedMac = false
async function checkPermissions(anew = false) {
  if (checking || practice) return
  checking = true
  if (anew) try { const p = await screenDriver.permissions(); if (p.control !== allowed_.control || p.see !== allowed_.see) { allowed_ = p; send('permissions', p) } } catch (e) { console.error(e.message) }
  for (let i = 1; !(allowed_.control && allowed_.see); i++) {
    await new Promise(r => setTimeout(r, 1500))
    try {
      if (askedMac && i % 4 === 0) await screenDriver.restart()      // a running copy does not notice new screen access
      const p = await screenDriver.permissions()
      if (p.control !== allowed_.control || p.see !== allowed_.see) { allowed_ = p; send('permissions', p) }
    } catch (e) { console.error(e.message) }
  }
  await screenDriver.doneAsking(); checking = false
}
if (!allowed_.control || !allowed_.see) checkPermissions()
let quitting = false
async function quit(why) {
  if (quitting) return
  quitting = true; if (typeof why === 'string') send('quit', { why })
  try { if (JSON.parse(readFileSync(runFile, 'utf8')).pid === process.pid) rmSync(runFile, { force: true }) } catch {}
  speech.close(); watch.close(); await Promise.race([side.close().then(() => app.close()), new Promise(r => setTimeout(r, 4000))])
  if (queued) flush(); clearTimeout(after); for (const v of viewers) v.end()                       // let the last message reach the panel
  setTimeout(() => { server.closeAllConnections(); helper.close(); process.exit(0) }, 250)
}
process.on('SIGINT', () => quit('')); process.on('SIGTERM', () => quit(''))
// Windows has no polite request to end: SIGTERM is a hard stop there, so closing goes through /quit. A closed console window still says so first.
if (isWindows) for (const s of ['SIGHUP', 'SIGBREAK']) process.on(s, () => quit(''))

// With the panel closed nobody can see or answer it, so it does not stay on for long.
const patience = Number(process.env.CLAUDIUS_IDLE_MS ?? 600000); let alone = Date.now()
setInterval(() => {
  if (viewers.size || side.jobs.busy || (app.session.busy && !app.hands.paused && !questions.mine)) alone = Date.now()
  else if (Date.now() - alone > patience) quit('')
}, Math.min(5000, patience / 4)).unref()
