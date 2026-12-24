// Starts Claudius and its control panel. The panel is served to this computer only.
//
// What the bar is told, one line of JSON each, is { type, ... }. Most types are plain where they are sent, with send(...).
// These belong to several parts, so their form is fixed here. A bar that does not know a type leaves it out.
//   ask      { id, kind, title, detail, ms?, firm?, job, name }   one question at a time, see core/questions.mjs. ms: it runs out into
//            a yes. firm: only the button counts. job and name: the helper that asks; job is null for the main task.
//   answered { id, reply: 'yes' | 'no' | 'interrupted' }
//   jobs     { list: [{ id, name, state, step, done, all, result }] }   all helpers, whenever one of them changes. state: waiting,
//            working, paused, asking, done, failed or stopped
//   files    { list: [{ id, name, size }] }   what the person gave, and has not sent along yet
//   lesson   { title, at, all, say }   the step of a lesson, from 1. at: 0 when the lesson is over
//   past     { find, list: [{ at, who, text, job }], more }   earlier talk, newest first. more: there is still older talk
//   lane     { lane: 'theirs' | 'fast' | 'separate', why }   where websites open now, and one line that says why, if there is a reason
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import { PracticeDesk } from './core/practice.mjs'
import { Claudius } from './core/claudius.mjs'
import { repeats } from './core/closing.mjs'
import { apart, called, direct, kept, media, named, order, points, pressed, quick, spotted, urgent, small } from './core/words.mjs'
import { Diary } from './core/diary.mjs'
import { ScreenDriver } from './core/driver.mjs'
import { Questions } from './core/questions.mjs'
import { Reach } from './core/reach.mjs'
import { Attention, TakeoverWatch } from './core/takeover.mjs'
import { openLink, runFile } from './core/place.mjs'
import { MODELS, PLAIN, Settings, connects } from './core/settings.mjs'
import { save } from './core/store.mjs'

const port = Number(process.env.CLAUDIUS_PORT ?? 4767)
const key = randomBytes(24).toString('hex')
const practice = process.argv.includes('--practice')
const desk = practice ? new PracticeDesk() : null
const screenDriver = practice ? null : new ScreenDriver()
if (screenDriver) try { await screenDriver.start() } catch (e) { console.error(e.message); screenDriver.close(); process.exit(1) }
const settings = new Settings(), viewers = new Set(), canDraw = new Set()        // canDraw: the bar app, which can draw on the screen
const free = () => settings.now.access === 'full'
const app = new Claudius({ free, seen: () => viewers.size > 0, driver: desk ?? (ask => new Reach({ driver: screenDriver, ask, ownPort: port, draws: () => canDraw.size > 0, shows: () => settings.now.show, speed: () => settings.now.speed, free, ...(process.env.CLAUDIUS_FRESH ? { profile: null } : { helper: async () => { const d = new ScreenDriver(); await d.start(); return d } }) })), model: process.env.CLAUDIUS_MODEL ?? MODELS[settings.now.model], effort: 'low', extras: [settings], instructions: settings.now.instructions, suggest: settings.now.suggest })
app.hands.gap = () => settings.gap
const diary = new Diary(process.env.CLAUDIUS_DIARY); diary.note('started', practice ? 'practice' : '')
const history = []
let state = 'ready', speaking = 0        // speaking: when the person began with what they are saying now

const send = (type, data = {}) => {
  const line = JSON.stringify({ type, ...data }) + '\n'
  if (['user', 'said', 'note'].includes(type)) { history.push(line); if (history.length > 200) history.shift() }
  if (!queued) setImmediate(flush); queued += line
}
// What happens in the same moment goes out in one piece. The Mac's web view can hold back the last of several
// pieces until something else arrives, so an empty line follows, which the bar ignores.
let queued = '', after = null
const flush = () => { const all = queued; queued = ''; for (const v of viewers) v.write(all); clearTimeout(after); after = setTimeout(() => { for (const v of viewers) v.write('\n') }, 40) }
const setState = s => { if (s !== state) { state = s; send('state', { state }) } }

const questions = new Questions(q => send('ask', q)); let using = null, allowed_ = practice ? { control: true, see: true } : await screenDriver.permissions()
const look = () => ({ ...settings.now, own: connects(settings.now), wait: settings.wait, plain: PLAIN }); let marks = [], usage = null, warned = 0
settings.on('change', (now, old) => {
  send('settings', look())
  if (now.model !== old.model && !process.env.CLAUDIUS_MODEL) app.session.setModel(MODELS[now.model])
  if (now.instructions !== old.instructions) app.instruct(now.instructions)
  if (now.suggest !== old.suggest) app.suggestions(now.suggest)
  if (now.access === 'full') questions.allowApps()
  if (old.access === 'full' && now.access !== 'full') app.driver.forget?.()
  if (connects(now) !== connects(old)) { useOwn(connects(now)); app.tellLater(connects(now) ? 'The user switched on “Use my own Chrome”. The web tools now work in a window of their own Chrome, and chrome_tabs shows their open tabs.' : 'The user switched off “Use my own Chrome”. The web tools use the separate Claudius browser again.') }
})
// The person's own Chrome. Switching it on connects at once, while they are there to press Allow in Chrome.
let chrome = 'off', looking = null
const useOwn = async on => {
  clearInterval(looking); app.driver.useOwn?.(on); if (!on || !app.driver.chrome) return
  await app.driver.chrome.connect(); const until = Date.now() + 900000
  looking = setInterval(() => { if (Date.now() > until || chrome !== 'setup') clearInterval(looking); else app.driver.chrome.connect() }, 1500); looking.unref()
}
app.driver.on('chrome', s => { chrome = s; send('chrome', { state: s }) })
if (connects(settings.now)) { app.driver.useOwn?.(true); app.tellLater('The user has “Use my own Chrome” switched on.') }
app.driver.on('doing', text => send('doing', { text }))
app.driver.on('point', p => send('point', p)); app.driver.on('raised', () => send('raised'))
app.on('goingOn', () => { send('step', { text: 'Not finished yet, going on' }); if (state === 'ready') setState('working') })
app.goals.on('change', c => send('parts', c))
app.driver.on('marks', m => { marks = m; send('marks', { marks }) })
desk?.on('change', () => send('desk', desk.observe()))
app.driver.on('using', name => { using = name; send('using', { name }) })
app.driver.on('using', n => n && diary.note('using', n))
// What took long, without what it was about, so that a slow moment can be explained afterwards.
app.on('took', ({ name, ms, waited, ahead }) => { if (ahead > 300) diary.note('ahead', `${name} began ${(ahead / 1000).toFixed(1)} s before Claude had written all of it`); if (ms > 4000) diary.note('slow', `${name} took ${(ms / 1000).toFixed(1)} s${waited ? `, of which ${waited.toFixed(1)} s of waiting that Claude asked for` : ''}`) })
app.hands.on('action', a => { if (!practice) send('step', { text: a.message }) })
const answered = a => send('answered', a); questions.of(app, answered)        // helpers join with the same line

// If the person starts using the app Claudius is working in, it holds still.
const attention = new Attention()
const watch = new TakeoverWatch(async (id, pid) => [id, pid].includes(app.driver.active ?? 0) && !await app.driver.busyElsewhere?.() && attention.used(() => [id, pid].includes(app.driver.active ?? 0) && !app.hands.paused && !questions.mine, () => {
  app.pause(); send('note', { text: `You started using ${using}, so I paused. Press Resume when you want me to carry on.` })
}))
if (!practice) watch.start()
app.hands.on('state', s => { if (s === 'paused') setState('paused'); else if (s === 'stopped') setState('stopped'); else setState(app.session.busy ? 'working' : 'ready') })

await app.start()
let chat = false, words = ''
// A dash alone means that Claude heard something that was not meant for it.
const nothing = t => /^[-–—\s]*$/.test(t)
// The next steps it suggests are taken out of the text at once, and shown as buttons when the task is over.
let steps = [], told = '', closing = '', last = ''
const offer = () => { if (steps.length && !chat && state === 'ready' && settings.now.suggest) send('next', { list: steps }); steps = [] }
// The closing sentence came with the last steps. The person reads it now, and what Claude still adds only if it is something else.
const close = t => { const { text, next } = apart(t); closing = text.trim(); send('said', { text: closing }); steps = next }
app.on('closing', t => { close(t); setState('ready'); offer(); diary.note('did', 'showed the closing line with the last step') })
const again = t => nothing(t) || closing && repeats(t, closing)
app.session.on('words', w => { words += w; const { text } = apart(words); if (text !== told && !again(text)) send('words', { text: told = text }) })
app.session.on('message', () => { last = '' })
app.session.on('wordsEnd', () => { const { text, next } = apart(words); last += text; if (!again(text)) send('said', { text: text.trim() }); if (words.trim()) steps = next; words = told = '' })
app.session.on('turnEnd', m => {
  const owed = m.is_error || app.session.busy ? null : app.owes(last); if (owed) close(owed)
  closing = ''; diary.note('turn ended', m.is_error ? m.subtype : `after ${((m.duration_ms ?? 0) / 1000).toFixed(1)} s`)
  if (app.hands.paused || app.session.busy) return
  if (m.is_error && m.subtype !== 'error_during_execution') send('note', { text: `Claude could not finish: ${m.result ?? m.subtype}` })
  if (state !== 'stopped') setState('ready')
  offer()
})
// Claude Code reports how much of the plan's limits is used. Say so in good time.
app.session.on('usage', u => {
  const part = p => p && { used: p.utilization ?? 0, resets: p.resetsAt }, w = u.unifiedWindows ?? {}
  usage = { hours: part(w.five_hour), week: part(w.seven_day) }; send('usage', usage)
  const top = Math.max(usage.hours?.used ?? 0, usage.week?.used ?? 0), step = [0.95, 0.8, 0.5].find(x => top >= x) ?? 0
  if (u.status === 'rejected') send('note', { text: `Your Claude usage limit is reached.${u.resetsAt ? ` It resets at ${new Date(u.resetsAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''}` })
  else if (step > warned) send('note', { text: `You have used ${Math.round(top * 100)}% of your ${top === usage.hours?.used ? '5-hour' : 'weekly'} Claude limit.` })
  warned = step
})
app.session.on('tidied', ({ ms, before }) => diary.note('conversation shortened', `${(ms / 1000).toFixed(1)} s, it had ${Math.round(before / 1000)}k`))
app.session.on('problem', p => send('note', { text: `Could not start Claude Code: ${p}` }))
app.session.on('closed', () => { if (quitting) return; setState('closed'); send('note', { text: 'The Claude session ended. Type /claudius in Claude Code to start again.' }) })

const allowed = req => {
  const a = Buffer.from(String(req.headers['x-claudius-key'] ?? '')), b = Buffer.from(key)
  return a.length === b.length && timingSafeEqual(a, b)
}
const files = { '/': ['index.html', 'text/html'], '/panel.css': ['panel.css', 'text/css'], '/panel.js': ['panel.js', 'text/javascript'],
  '/bar': ['bar.html', 'text/html'], '/bar.css': ['bar.css', 'text/css'], '/bar.js': ['bar.js', 'text/javascript'],
  '/look.js': ['look.js', 'text/javascript'], '/feel.js': ['feel.js', 'text/javascript'], '/wreath.js': ['wreath.js', 'text/javascript'] }

let holding = null
// Orders that act at once. What is said to stop, pause, silence or close something does not wait for Claude.
let soon = null, soonFor = null, heardNo = 0, stilled = { at: 0, r: null }
const PLAIN_WORDS = { mute: 'Mute it', unmute: 'Turn the sound on', halt: 'Stop the video', shut: 'Close the video', play: 'Play it', stop: 'Stop', pause: 'Pause', skip: 'Skip the ad', dismiss: 'Close the pop-up' }
const cut = () => { clearTimeout(soon); soon = soonFor = null; send('cut') }        // the bar drops the phrase: it has been dealt with
const working = () => ['working', 'paused'].includes(state)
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
  const show = () => { if (shown) return; shown = true; if (working()) app.letGo(); else send('user', { text }) }
  return new Promise(taken => {
    const asks = () => { show(); taken(true) }; app.once('ask', asks)
    Promise.resolve(app.driver.quick?.(kind, { name: name ?? '', still: () => pressing === mine && !quitting, say: t => { show(); send('step', { text: t }); taken(true) } })).catch(() => null).then(r => {
      app.off('ask', asks); if (!r) return taken(false)
      diary.note('did', `${kind}: ${r.did} after ${((Date.now() - t0) / 1000).toFixed(1)} s`); show()
      if (!working()) { send('said', { text: r.did }); app.tellLater(`Since your last message the user said “${text.slice(0, 80)}”, and Claudius did that itself: ${r.did}`) }
      else if (kind === 'press') { const { steering } = app.tell(text, { heard: true, did: r.did }); send('user', { text, steering }) } else send('step', { text: r.did })
      taken(true)
    })
  })
}
async function perform(o, text, loud, sure = false) {
  const d = app.driver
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
  let began = false; const r = await app.driver.launch(d.what, app.hands, () => { began = true; send('user', { text }); setState('working'); send('doing', { text: `Opening ${d.what}` }) }).catch(() => null)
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
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'" }).end(await readFile(new URL(`./panel/${name}`, import.meta.url)))
  }
  if (!allowed(req)) return res.writeHead(401).end()
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
    if (queued) flush(); for (const h of history) res.write(h)
    res.write([{ type: 'mode', practice }, { type: 'state', state }, { type: 'permissions', ...allowed_ }, { type: 'using', name: using }, { type: 'parts', ...app.goals.view }, { type: 'settings', ...look() }, { type: 'chrome', state: chrome }, usage && { type: 'usage', ...usage }, { type: 'marks', marks }, desk && { type: 'desk', ...desk.observe() }, questions.first && { type: 'ask', ...questions.first }, { type: 'live' }].filter(Boolean).map(m => JSON.stringify(m) + '\n').join(''))
    if (url.searchParams.has('draws')) canDraw.add(res)
    viewers.add(res); return req.on('close', () => { viewers.delete(res); canDraw.delete(res); if (!viewers.size) attention.bar(false) })
  }
  if (req.method === 'GET' && url.pathname === '/status') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ state, practice, permissions: allowed_, watching: viewers.size }))
  if (req.method !== 'POST') return res.writeHead(404).end()
  let body = ''
  for await (const c of req) { body += c; if (body.length > 20000) return res.writeHead(413).end() }
  if (url.pathname === '/tell') {
    let text = '', heard = false, loud = false, clean = false, alone = false, held = false, after = NaN, at = null, byName = false; try { const b = JSON.parse(body); at = b.at; text = String(b.text ?? '').trim(); heard = b.heard === true; loud = b.loud === true; clean = b.clean === true; held = heard && b.held === true; after = b.after } catch {}
    clearTimeout(soon); soon = soonFor = null; let now = null; const began = speaking; if (heard) speaking = 0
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
    if (state === 'closed') return res.writeHead(409).end()
    const yes = /^(yes|yeah|yep|ok|okay|sure|go ahead|do it|allow|allow it)[.!]?$/i.test(text)
    const question = questions.mine
    if (question && yes && (question.firm || heard && !question.ms)) { app.letGo(); send('note', { text: `To say yes, press the button.${held || !heard ? '' : ' While I keep listening, a voice from somewhere else could be mistaken for yours.'}` }); return res.writeHead(204).end() }
    // A yes counts for this question only if it stood there when the yes was begun. Another one may have made way a moment ago.
    // Words reach us some time after they are begun, and are over only after a silence. Nobody reads and types within a second.
    if (question && yes && !questions.stood(!heard ? Date.now() - 1000 : began ? began - (held ? 300 : 700) : Date.now() - settings.wait * 1000)) { app.letGo(); send('note', { text: `Another question came up just now. ${heard ? 'Say' : 'Type'} yes again if you mean this one.` }); return res.writeHead(204).end() }
    if (question && yes) { send('user', { text }); app.answer(question.id, 'yes'); return res.writeHead(204).end() }
    if (question && /^(no|nope|don['’]?t|do not|no thanks|don['’]?t allow( it)?)[.!]?$/i.test(text)) { send('user', { text }); app.letGo(); app.answer(question.id, 'no'); return res.writeHead(204).end() }
    const sure = !heard || held || byName        // surely meant for it
    // A few words act at once, without waiting for Claude.
    const command = now ?? order(text); if (held && command && !['stop', 'pause'].includes(command)) app.letGo()
    if (command && await act(command, now ? PLAIN_WORDS[now] ?? text : text, loud, sure)) return res.writeHead(204).end()
    const memo = sure ? kept(text) : null; if (memo && keep(memo, text)) return res.writeHead(204).end()
    const self = command ? null : direct(text), done = self && await straight(self, text); if (done === true) return res.writeHead(204).end()
    // There was no advert. The words may have come from the video itself, so they do not start anything.
    if (alone) { diary.note('ignored', '“skip the ad” while other sound plays, and no advert was found'); app.letGo(); return res.writeHead(204).end() }
    if (now && quick(now)) text = PLAIN_WORDS[now]              // without what else was heard around it
    const button = questions.mine ? null : pressed(text); if (held && button) app.letGo(); if (button && await press('press', button, text)) return res.writeHead(204).end()
    if (heard && !working() && ['stop', 'pause', 'resume'].includes(command)) return res.writeHead(204).end()           // there is nothing to stop
    if (stilled.at && !command && Date.now() - stilled.at < 15000 && !stilled.r?.watched) app.driver.media?.('play')        // “stop” was only the beginning of something else
    stilled.at = acted.at = 0; diary.note(working() ? 'steered' : 'told', text); let shown = done === 'shown', seen = null
    // “What is this?”: they point at something with the mouse. Claude gets a picture of that spot together with the words.
    if (held && Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) && points(text) && app.driver.under) {
      const t = Date.now(); if (!shown && !working()) { shown = true; send('user', { text }) }; if (settings.now.show) { send('point', { x: at[0], y: at[1], ms: 160 }); send('point', { gone: true }) }
      seen = await app.driver.under(at, free()); if (seen) diary.note('did', `looked where the mouse pointed${seen.image ? '' : ', without a picture'}, ${Date.now() - t} ms`)
    }
    chat = small(text); const { steering } = app.tell(text, { heard, held, seen }); if (!shown) send('user', { text, steering }); setState('working')
  } else if (url.pathname === '/hearing') {
    // What is being said right now. “No, wait” holds everything at once; the rest of the sentence says what to do instead.
    let b = {}; try { b = JSON.parse(body) } catch {}
    // The key is down: everything stands still until it is let go. The time limit is only for the case that this never arrives.
    if (b.held === true) { speaking = Date.now(); if (state !== 'working') app.driver.wake?.(); ++heardNo; clearTimeout(soon); soon = soonFor = null; clearTimeout(holding); app.hold(); holding = setTimeout(() => app.letGo(), 150000); return res.writeHead(204).end() }
    const text = String(b.text ?? ''), loud = b.loud === true, mineNo = ++heardNo; clearTimeout(holding)
    if (text && state !== 'working') app.driver.wake?.(text)
    if (!text) speaking = 0; else speaking ||= Date.now()
    if (!text) { app.letGo(); clearTimeout(soon); soon = soonFor = null }
    else {
      const name = loud ? called(text) : named(text), mine = loud && !!await app.driver.sounding?.()
      const question = questions.mine
      if (state === 'working' && !question && (!loud || name !== null || b.clean) && urgent(name ?? text)) app.hold()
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
  } else if (url.pathname === '/mic') { let m = {}; try { m = JSON.parse(body) } catch {} diary.note('microphone', String(m.mic ?? '').slice(0, 80)) }
  else if (url.pathname === '/attending') { let a = {}; try { a = JSON.parse(body) } catch {} attention.bar(a.on === true) }
  else if (url.pathname === '/settings') { let a = {}; try { a = JSON.parse(body) } catch {} if (settings.change(a)) return res.writeHead(400).end() }
  else if (url.pathname === '/chrome') { if (connects(settings.now)) useOwn(true) }          // try again
  else if (url.pathname === '/parts') { let p = {}; try { p = JSON.parse(body) ?? {} } catch {} if (!app.change(p)) return res.writeHead(409).end(); diary.note('did', p.add ? 'added a step, by hand' : p.back ? 'put a step back, by hand' : 'crossed out a step, by hand') }
  else if (url.pathname === '/wipe') app.driver.marks?.clear()
  else if (url.pathname === '/pause') app.pause()
  else if (url.pathname === '/resume') app.resume()
  else if (url.pathname === '/stop') { diary.note('did', 'stop, by button or key'); pressing++; await app.stop() }
  else if (url.pathname === '/quit') { res.writeHead(204).end(); return quit('Claudius is closed. Type /claudius in Claude Code to start it again.') }
  else if (url.pathname === '/answer') {
    let a = {}; try { a = JSON.parse(body) } catch {}
    if (!['yes', 'no'].includes(a.reply) || questions.answer(String(a.id), a.reply) === false) return res.writeHead(409).end()
  } else if (url.pathname === '/permit' && !practice) { askedMac = true; await screenDriver.askMac(); checkPermissions() }
  else if (url.pathname === '/reset') { if (!desk) return res.writeHead(404).end(); if (app.session.busy) return res.writeHead(409).end(); desk.reset() }
  else return res.writeHead(404).end()
  res.writeHead(204).end()
})
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Claudius may already be running.` : e.message); app.close(); process.exit(1) })
server.listen(port, '127.0.0.1', () => {
  save(runFile, { pid: process.pid, port, key })     // lets /claudius find it again
  console.log(process.argv.includes('--quiet') ? 'Claudius is ready.' : `Claudius is ready: http://localhost:${port}/#${key}`)
  if (!process.argv.includes('--no-open')) openLink({ port, key })
})
let checking = false, askedMac = false
async function checkPermissions() {
  if (checking || practice) return
  checking = true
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
  watch.close(); await Promise.race([app.close(), new Promise(r => setTimeout(r, 4000))])
  if (queued) flush(); clearTimeout(after); for (const v of viewers) v.end()                       // let the last message reach the panel
  setTimeout(() => { server.closeAllConnections(); process.exit(0) }, 250)
}
process.on('SIGINT', () => quit('')); process.on('SIGTERM', () => quit(''))

// With the panel closed nobody can see or answer it, so it does not stay on for long.
const patience = Number(process.env.CLAUDIUS_IDLE_MS ?? 600000); let alone = Date.now()
setInterval(() => {
  if (viewers.size || (app.session.busy && !app.hands.paused && !questions.mine)) alone = Date.now()
  else if (Date.now() - alone > patience) quit('')
}, Math.min(5000, patience / 4)).unref()
