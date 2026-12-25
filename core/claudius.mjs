// Ties the conversation and the hands together.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { rmSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { LOOK, asks, bySight, offered, opens, sentence, unfinished, unsure } from './closing.mjs'
import { Early } from './early.mjs'
import { inFile } from './filework.mjs'
import { Goals } from './goals.mjs'
import { Hands } from './hands.mjs'
import { Judge, Ledger, undone } from './persist.mjs'
import { ALWAYS, NEXT, PROMPT, instructionsFor, toolFor } from './prompt.mjs'
import { LiveSession } from './session.mjs'
import { Task } from './task.mjs'
import { changes } from './words.mjs'
import { AT, Unwritten } from './unwritten.mjs'

// A longer job is broken into its parts at the start, in the same round as the first step.
const SEVERAL = '(From Claudius: this seems to have several parts. If so, write them down with parts, in the same message as your first step, and mark them done together with the steps that follow. When one is difficult, do the others and come back to it. It is over when each is done.)'
const DEAF = 8000, pictured = r => !!(r?.now?.image ?? r?.image ?? r?.images?.length)
// The main task is one of these. A helper is another, with a job and a name of its own. attended: somebody sees its
// questions at once. seen: a bar is connected that can show them. session: more for its Claude session, such as built-in tools or a folder to work in (see session.mjs).
export class Claudius extends EventEmitter {
  constructor({ driver, model, effort, command, extras = [], instructions = '', suggest = false, free = () => false, attended = true, seen = () => true, job = null, name = '', prompt = PROMPT, session = {}, task = new Task(), countdown = () => 4 }) {
    super(); Object.assign(this, { attended, seen, job, name, prompt, task, countdown })
    this.questions = new Map(); this.lines = []; this.unread = new Set()        // lines: all that was said to the task that runs now. unread: talk in the room that Claude has not read yet
    this.driver = typeof driver === 'function' ? driver(q => this.ask(q)) : driver
    this.hands = new Hands(this.driver); this.did = []; this.hands.on('action', a => { this.did.push(a.message) })        // did: the steps done for the task that runs now
    this.options = { model, effort, command, cwd: os.tmpdir(), ...session }; this.goals = new Goals(); this.extras = [...extras, this.goals]; this.instructions = instructions; this.suggest = suggest; this.news = ''; this.free = free
    // What was tried in this job, and a second look at the end, so that it is not given up early (see persist.mjs).
    this.ledger = new Ledger({ lessons: () => this.#tools().some(t => t.name === 'lesson') }); this.hands.before = s => { this.agreed = false; return this.ledger.stop(s) }; this.hands.after = (s, r) => this.#after(s, r)
    this.judge = new Judge({ make: text => new LiveSession({ command, model: 'haiku', effort: 'low', cwd: os.tmpdir(), systemPrompt: text, allow: [] }) }); this.goals.moves = () => this.ledger.moves; this.goals.steps = () => this.ledger.count; this.goals.shared = this.ledger; this.goals.on('change', v => { this.ledger.parts = v.list; if (v.list.length) this.task.went({ parts: v.list }) })
    this.token = randomBytes(24).toString('hex')
    // Steps that Claude is still writing begin at once, unless the person has just said something.
    this.unwritten = new Unwritten()
    this.early = new Early({ begin: (name, args) => this.#do(name, args), may: () => !this.halted && !this.hands.pendingSteers.size })
    this.driver.on?.('loose', ([key, text]) => this.goals.loose(key, text))
    // On Windows the pipe is open to reading for other users of the computer, but only this user can write to it, and nothing is ever
    // sent before the right token has arrived. So nobody else learns anything there.
    const pipe = `qh-${randomBytes(6).toString('hex')}`
    this.socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\${pipe}` : path.join(os.tmpdir(), pipe)
  }

  async start() {
    this.server = net.createServer(s => this.#bridge(s))
    await new Promise((ok, bad) => this.server.once('error', bad).listen(this.socketPath, ok))
    this.session = new LiveSession({
      ...this.options, systemPrompt: instructionsFor({ base: this.prompt, suggest: this.suggest, always: this.instructions }),
      mcpConfig: { mcpServers: { hands: { command: process.execPath,
        args: [path.join(path.dirname(fileURLToPath(import.meta.url)), 'bridge.mjs')],
        env: { CLAUDIUS_SOCKET: this.socketPath, CLAUDIUS_TOKEN: this.token } } } }
    })
    this.session.on('delivered', id => { this.unread.delete(id); this.hands.steerDelivered(id); this.emit('delivered', id) })
    for (const e of ['message', 'tool', 'piece']) this.session.on(e, (...a) => this.early[e](...a))
    // Claude thinks it is finished. If parts are still open, it is sent back to them.
    this.session.on('turnEnd', m => {
      this.early.lose(); if (this.early.losing) this.early.left().then(t => t && this.tellLater(t))
      if (!m.is_error && !this.halted && this.hands.paused && !this.session.busy) this.parked = m        // looked at when they press Resume
      if (m.is_error || this.halted || this.hands.paused || this.session.busy || this.questions.size) return
      // An honest “it did not work” counts more than the sentence that was written with a step before it.
      if (this.ledger.heard(this.words) && /[\p{L}\p{N}]/u.test(this.words)) this.owed = null
      const show = m.checked ? null : this.ledger.box(this.words ?? '', this.closed); if (show) return this.#goOn(show.send)
      const sure = !m.checked && this.goals.open > 0 && !this.goals.torn && this.ledger.proven(this.words)
      const more = sure || this.ledger.refused || this.ledger.adrift || m.checked || this.ledger.wants(this.words) || this.ledger.theirs(this.words) ? null : this.goals.unfinished(); if (more) return (this.judge.warm(), this.#goOn(more))
      const v = m.checked || this.hands.pendingSteers.size ? null : this.ledger.verdict({ said: this.words, parts: this.goals.count.all, closed: this.closed }); if (v?.send) { if (v.review) this.judge.warm(); return this.#goOn(v.send) }
      if (v?.judge) return this.#check(v.judge, m, sure)
      if (sure) { const open = this.goals.unfinished(); if (open) return this.#goOn(open) }
      if (this.ledger.skipped.length) { this.emit('leftOut', this.ledger.skipped); this.ledger.skipped = [] }
      this.lines = []; this.task.end(); this.driver.finish?.(); this.session.rest()
    })
    this.hands.on('state', s => { if ((s === 'paused') !== !!this.still) { this.still = s === 'paused'; this.ledger[this.still ? 'hold' : 'go']() } const m = this.parked; if (s === 'paused' || !m) return; this.parked = null; if (s === 'running') setImmediate(() => { if (!this.session.busy && !this.halted && !this.hands.paused) this.session.emit('turnEnd', m) }) })
    this.session.on('message', () => { this.ledger.along(this.words); this.words = '' }); this.session.on('words', w => { this.words += w })
    this.session.on('tidied', () => { this.remind = this.session.busy })
    // Claude is gone. Nobody would read what the hands still do, so they stop, and nothing waits for an answer any more.
    for (const e of ['closed', 'problem']) this.session.on(e, () => { this.early.lose(); this.owed = this.checking = null; this.closed = false; this.unread.clear(); this.goals.clear(); this.hands.stop(); this.#dropQuestions() })
    this.session.start()
  }

  // What it said just now stands. A sentence written with an earlier step must not come after it, should a dash be all that follows.
  #goOn(text) { if (/[\p{L}\p{N}]/u.test(this.words ?? '')) this.owed = null; this.emit('goingOn'); this.session.say(text) }
  // Code cannot tell whether this is finished. While a quick Claude looks at it, the turn counts as not over yet. If it is, the end
  // of the turn is told once more, marked as checked.
  // sure: parts of its list are not ticked off, and the file says whether they are done.
  #check(facts, m, sure = false) {
    const mine = this.checking = {}, t0 = Date.now(); this.session.busy = true
    this.judge.ask(facts, this.ledger.big ? 20000 : undefined).catch(() => null).then(async word => {
      if (this.checking === mine && this.hands.paused && !this.halted) await this.hands.ready()        // they paused meanwhile: what comes of it waits for Resume
      if (this.checking !== mine) return; this.checking = null; this.session.busy = false; this.ledger.word = word; const back = this.halted || this.hands.paused ? null : this.ledger.back(word, this.judge.missing); this.emit('judged', { word, missing: this.judge.missing, ms: Date.now() - t0 })
      if (back) return this.#goOn(back.send); if (sure && !this.halted && !this.hands.paused) { if (word === 'DONE') this.goals.settle(); else { const open = this.goals.unfinished(); if (open) return this.#goOn(open) } } this.session.emit('turnEnd', { ...m, checked: true })
    })
  }
  // After each step. What was sent, paid or deleted is written down at once, so that it is not lost with Claude or with this program.
  #after(step, result) { const { agreed } = this; this.agreed = false; this.ledger.went(step, result, agreed); if (!agreed) return; if (!this.ledger.unclear) this.task.over(); this.task.went({ ledger: this.ledger, atOnce: true }) }
  #unchecked() { if (this.checking) { this.checking = null; this.session.busy = false } }

  #bridge(socket) {
    let trusted = false
    socket.on('error', () => {})
    // When Claude is gone while an answer to it is under way, the error comes out here as well, and nobody may fall over it.
    readline.createInterface({ input: socket }).on('error', () => {}).on('line', async line => {
      let m; try { m = JSON.parse(line) } catch { return socket.destroy() }
      if (!trusted) {
        const a = Buffer.from(String(m.token ?? '')), b = Buffer.from(this.token)
        trusted = a.length === b.length && timingSafeEqual(a, b)
        return trusted || socket.destroy()
      }
      const reply = r => socket.writable && socket.write(JSON.stringify({ id: m.id, ...r }) + '\n')
      if (m.method === 'tools') return reply({ result: offered(this.#tools()).map(t => toolFor(t)) })
      const { name, arguments: args = {} } = m.params ?? {}
      // What can only be seen is looked at together with the last step, instead of being believed.
      const look = bySight(sentence(args.closing), name, args); if (look) args.picture = true
      const job = this.early.take(name, args), t0 = job?.at ?? Date.now(), epoch = this.hands.epoch, waited = (Array.isArray(args.steps) ? args.steps : []).reduce((n, s) => n + (s?.do === 'wait' && !s.until ? (s.ms ?? 1000) / 1000 : 0), 0)
      const ahead = job ? Date.now() - t0 : 0, turn = this.ledger.job; if (!job) this.asked = false; this.early.busy(1)
      try {
        // After a message that broke off, the same steps would be done twice. So Claude hears first what was done.
        const left = this.early.losing ? await this.early.left() : null
        if (left && ['act', 'web_act'].includes(name)) return reply({ result: { status: 'failed', note: `${left} Nothing was done now. Look, and go on from there.` } })
        const result = await (job ? job.result : this.#do(name, args)); this.emit('took', { name, args, result, ms: Date.now() - t0, waited, ahead }); if (turn === this.ledger.job) { this.ledger.took(name, args, result); if (/^web_open$/.test(name)) this.task.over() } if (turn === this.ledger.job && !['parts', 'adjust'].includes(name)) this.task.went({ ledger: this.ledger, atOnce: inFile(name) && !!result?.written })        // a row that was put in must not be put in twice
        if (this.remind && result && typeof result === 'object') { this.remind = false; if (this.task.now) result.plan = `The conversation was shortened. This is the job you are on. ${this.task.plan}` }
        if (/act$|^open_app$|^web_open$|^draw$/.test(name)) this.owed = { ok: !result?.error && (!result?.status || result.status === 'done'), text: sentence(args.closing), unfinished: unfinished(args.closing), unseen: look && !pictured(result) }
        else if (this.owed && pictured(result)) this.owed.unseen = false
        // Opening a file that could not be changed is not the job. Steps in the app itself may be another way to do it.
        if (turn === this.ledger.job) this.unwritten.took(name, args, result); if (this.owed) this.owed.unwritten = this.unwritten.words
        const others = name === 'change_file' && result && this.unwritten.why(result[AT]); if (others) result.other_files = `${others[0].toUpperCase()}${others.slice(1)}. Do that another way, or tell the user at the end.`
        if (left && typeof result === 'object') result.earlier = left
        if (sentence(args.closing) && result && typeof result === 'object') this.#close(sentence(args.closing), result, epoch, name, args)
        reply({ result })
      } catch (e) { reply({ error: e.message }) } finally { this.early.busy(-1) }
    })
  }
  #tools() { return [...this.driver.tools, ...this.extras.flatMap(x => x.tools)] }
  #do(name, args) {
    if (args.steps?.flow) this.asked = false; this.ledger.tool = name; const no = this.ledger.first(name, args); if (no) return Promise.resolve(no)
    if (this.closed) { this.closed = false; this.emit('goingOn') }        // it was not finished after all
    return (this.extras.find(x => x.tools.some(t => t.name === name)) ?? this.driver).call(name, args, this.hands)
  }
  // Claude ended with only a dash, although the person has not read yet how it went. With that dash Claude has said that the
  // result is as it should be, so the sentence it had written is shown now.
  owes(words) {
    const o = this.owed; this.owed = null; if (!o || this.halted || !/^[-–—\s]*$/.test(words)) return null
    // Claude wrote that more is to be done, and then nothing more. “Done.” would be a guess.
    if (o.ok && o.unfinished) return 'I did the last step, but I cannot say whether all of it is finished.'
    if (o.unwritten) return o.unwritten
    if (o.ok && o.unseen) return 'I did the steps, but I could not check how it looks.'
    // They have read that something was not done, or a question. That is still how it stands.
    if (o.ok && /^[-–—\s]*$/.test(o.text) && this.ledger.admitted) return null
    return o.ok ? (/^[-–—\s]*$/.test(o.text) ? 'Done.' : o.text.slice(0, 900)) : 'The last step did not work.'
  }
  // Shows the last sentence of the task now, if nothing speaks against it.
  #close(text, result, epoch, name, args) {
    if (!text || /^[-–—\s]*$/.test(text)) return
    const why = this.hands.epoch !== epoch || this.halted || this.hands.pendingSteers.size ? 'the user said something new or stopped' : this.unwritten.why() ? this.unwritten.why() : undone(text) && !this.ledger.refused ? 'your own sentence says that something is left to do. Unless they told you to stop there, or only they may do it, do it now: before a risky press they are asked by itself' : this.ledger.big && !this.ledger.judged && !this.ledger.deeds.length ? 'this job has several parts. Compare their words with what is done, and do what is missing. When all of it is there' : unsure(result, { asked: this.asked && !(this.free() && result.sent), open: this.goals.open, wants: this.wants, text, name, args, only: this.only })
    if (why === LOOK) { result.closing = pictured(result) ? 'Not shown yet, because only the picture can tell whether this is true. Look at it. If all is as you wrote, answer with only a dash, and your sentence is shown. If not, put it right, or say plainly what did not work.' : 'Not shown, because only a picture can tell whether this is true. Look once with picture: true, then go on or tell the user yourself.'; return }
    if (why) { result.closing = `Not shown, because ${why}${why.endsWith('is there') ? ', tell the user yourself.' : '. Read the result, then go on or tell the user yourself.'}`; return }
    result.shown = 'The user has just read your closing sentence. If the result is as it should be, answer with only a dash: -' + (this.suggest ? ' Then the line with ».' : '')
    this.owed = null; this.closed = true; this.emit('closing', text.slice(0, 900))
  }

  // Puts a yes/no question to the user. Only the panel can answer it.
  // With full access there are no questions. A step that sends, pays or deletes
  // waits a few seconds instead, so that the person can still stop it. That is only right while they are watching: with
  // nobody there, and for a question marked firm, such as paying, it waits for a pressed yes however long that takes.
  ask(question) {
    if (this.ledger.settled(question)) return Promise.resolve('no')        // they said no to it a moment ago
    // A no counts for the job it was said in, and only until they say something else.
    const twice = this.ledger.twice(question); if (twice) question = { ...question, firm: true, detail: [twice, question.detail].filter(Boolean).join(' ') }
    const { job, spoke } = this.ledger, heard = r => { if (r === 'yes' && question.kind === 'step' && job === this.ledger.job) { this.ledger.agree(question); this.task.starts(question.title) } if (r === 'no' && job === this.ledger.job && spoke === this.ledger.spoke) { this.ledger.no(question); this.task.went({ ledger: this.ledger, atOnce: true }) } this.agreed ||= r === 'yes' && question.kind === 'step'; return r }
    const free = this.free(); if (free && this.attended && question.kind === 'app' && !question.firm) return Promise.resolve('yes')
    if (question.kind === 'step') this.asked = true
    // Of steps that began early it has to be certain first that Claude really asks for them.
    if (!this.early.open) return this.#put(question, free).then(heard)
    return this.early.certain().then(sure => sure && !this.halted && !this.hands.pendingSteers.size ? this.#put(question, free).then(heard) : 'interrupted')
  }
  #put(question, free) {
    const ms = free && this.attended && !question.firm && this.countdown() > 0 ? this.countdown() * 1000 : undefined        // “wait” is no number: then only a yes counts
    // Something was said in the room while the steps ran, and Claude cannot have read it yet. It may have been “to Bob, I think”.
    // So nothing runs out into a yes now: the hands give back, Claude reads it, and asks for the step again if it still holds.
    if (ms && this.unread.size) { for (const id of this.unread) this.hands.steer(id, true); return Promise.resolve('interrupted') }
    return new Promise(resolve => {
      const id = randomBytes(8).toString('hex'); this.ledger.hold()        // how long they think about it is no time of the job
      this.questions.set(id, r => { this.ledger.go(); resolve(r) }); this.emit('ask', { id, job: this.job, name: this.name, ...question, ms })
      // The countdown waits while everything stands still, for example while the person is talking. It also waits for its
      // turn: only one question is shown at a time, and none may run out before the person has seen it. Nor does it run while no bar is connected that could show it.
      if (ms) { let end = Date.now() + ms; const t = setInterval(() => {
        if (!this.questions.has(id)) return clearInterval(t)
        if (this.questions.keys().next().value !== id || !this.seen()) end = Date.now() + ms
        else if (this.hands.paused || this.held) end = Math.max(end, Date.now() + 2000)
        else if (Date.now() >= end) { clearInterval(t); this.answer(id, 'yes') }
      }, 50) }
    })
  }
  answer(id, reply) {
    const done = this.questions.get(id); if (!done) return false
    this.questions.delete(id); this.emit('answered', { id, reply }); done(reply); return true
  }
  #dropQuestions() { for (const id of [...this.questions.keys()]) this.answer(id, 'interrupted') }

  // Works at any time. While Claude is busy, it steers the running task.
  // sure: it is surely meant for Claudius. With an open microphone that is only so when they said the name. Other talk cuts the
  // work only when it clearly stops or changes something, or when it might be about a question that is open. Otherwise Claude
  // reads it when the steps that run now are done.
  tell(text, { heard = false, held = false, sure = !heard || held, did = '', seen = null, also = '' } = {}) {
    this.#unchecked(); this.parked = null; const busy = this.session.busy, steering = busy && !this.closed, open = steering ? [] : this.lines, done = this.done(), aside = steering && !this.halted && !sure && !did && !changes(text) && !this.questions.size && (!this.hands.paused || this.held); this.halted = this.held = this.closed = false; if (!steering) { this.owed = null; this.unwritten.clear() }      // after the closing sentence, new words are a new task
    if (!busy) this.hands.forget()
    if (steering) this.goals.fresh(); else { this.lines = []; this.did = []; this.goals.clear(); this.driver.begin?.() }
    if (!steering) this.driver.wake?.(text)?.catch?.(() => {})
    if (!aside) { this.wants = asks(text) || (steering && this.wants); this.only = !steering && opens(text) }
    if (steering) { if (!aside) { this.ledger.more(text); this.task.more(text) } } else { this.ledger.begin(text); this.task.begin(text) }
    const said = text; if (heard) text = `(spoken${held ? ' to you' : ''}) ${text}`; if (!did) this.lines.push({ said, text: seen ? `${text} (From Claudius: ${seen.note})` : text, image: seen?.image, aside })
    if (aside) text += '\n(From Claudius: heard in the room while you work, and maybe not meant for you. If it changes or adds to the task, follow it from now on. If not, go on without a word about it.)'
    else if (steering && !did) text += '\n(From Claudius: said while you work on the task. If it can be read as a change to what they want, it is one, not a remark about the screen.)'
    if (did) text += `\n(From Claudius: done already. ${did} Do not do it again.)`
    if (seen) text += `\n(From Claudius: ${seen.note})`
    if (also) text += `\n(From Claudius: also heard. ${also})`
    if (!steering && this.ledger.big) text += `\n${SEVERAL}`
    const news = this.#news({ open, said, done }), id = this.session.say(news ? `${news}\n\n${text}` : text, seen?.image)
    if (aside) this.unread.add(id); else if (busy) this.hands.steer(id)
    this.#dropQuestions()       // new words replace an open question
    this.hands.resume()        // speaking to it also wakes it up
    return { id, steering, aside }
  }
  // A new Claude in place of the one before, with the instructions as they are now. atOnce: the old one hangs, and must not wake up beside it.
  renew(atOnce = false) { this.session.systemPrompt = instructionsFor({ base: this.prompt, suggest: this.suggest, always: this.instructions }); this.unread.clear(); this.hands.forget(); this.session.restart({ atOnce }) }
  // What Claude has to know before the next words. recall: set for a new Claude, tells what was said to the one before.
  #news(how) { const all = [this.recall?.(how), this.news].filter(Boolean).join('\n'); this.recall = null; this.news = ''; return all }
  // The steps that were done for this task, for a Claude that has to go on where another one broke off. The same ones in a row are counted.
  done() {
    const all = []; for (const m of this.did) if (all.at(-1)?.m === m) all.at(-1).n++; else all.push({ m, n: 1 })
    return all.slice(-25).map(({ m, n }) => String(m).slice(0, 80) + (n > 1 ? `, ${n} times` : '')).join('; ')
  }
  // The whole task in the person's own words, with everything that was added to it on the way.
  whole(task = this.lines) {
    const rooms = task.filter(t => t.aside).slice(-5), all = task.filter(t => !t.aside || rooms.includes(t)); if (all.length < 2) return all[0]?.text ?? ''
    return `(From Claudius: this is the whole task, in the order in which it was said. Later words change earlier ones.)\n${all.map((t, i) => `${i + 1}. ${t.aside ? '(heard in the room, maybe not meant for you) ' : ''}${t.text}`).join('\n')}`
  }
  // Gives the task to Claude once more, after it could not answer: all of it, not only the last words. False when there is none.
  again(note) {
    if (!this.lines.length || this.session.busy) return false; this.halted = this.held = this.closed = false; this.owed = null
    this.unread.clear(); this.session.say([this.#news({ open: this.lines, again: true }), this.whole(), this.task.never, note && `(From Claudius: ${note})`].filter(Boolean).join('\n'), this.lines.map(t => t.image).filter(Boolean).slice(-3)); this.hands.resume(); return true
  }
  // Takes up the job that was under way, after Claude or Claudius had to begin anew. knows: Claude still has the conversation.
  // False when there is none.
  takeUp({ knows = false } = {}) {
    const text = this.task.again(knows); if (!text || this.session.busy) return false; this.halted = this.held = this.closed = false; this.owed = null; this.ledger.resume(this.task.now); this.driver.begin?.()
    // What was heard in the room does not stand in the job, and Claude may not have read it yet.
    const room = this.lines.filter(l => l.aside).slice(-5).map(l => `“${l.said}”`).join(', '), steps = this.done()
    this.unread.clear(); this.session.say([this.#news({ open: this.lines, again: true }), text, steps && `(From Claudius: steps that were done for certain, before it broke off: ${steps}. The one after that may be done too.)`, room && `(From Claudius: also heard in the room meanwhile, maybe not meant for you: ${room})`].filter(Boolean).join('\n'), knows ? undefined : this.lines.map(l => l.image).filter(Boolean).slice(-3)); this.hands.resume(); return true
  }
  // The user changed the list of steps by hand. After a step is crossed out, nothing more is done until Claude knows it.
  change(p) {
    if (!this.session.busy) return false
    const r = this.goals.change(p); if (!r) return false
    const id = this.session.say(`(From Claudius: ${r.tell})`); if (r.atOnce) { this.hands.steer(id); this.#dropQuestions() }
    return true
  }
  // Something Claude should know with the next message.
  tellLater(news) { this.news = [this.news, `(${news})`].filter(Boolean).join('\n') }
  // New standing instructions reach a running conversation with the next message.
  instruct(text) { this.instructions = text; this.tellLater(`The user changed their standing instructions. ${text ? `${ALWAYS} ${text.replace(/\n/g, ' / ')}` : 'There are none now.'}`) }
  suggestions(on) { this.suggest = on; this.tellLater(on ? NEXT : 'The user switched off suggestions. End your answers without lines that begin with ».') }
  pause() { this.held = false; this.hands.pause() }
  resume() { this.held = false; this.hands.resume() }
  // The person began to say something like “no, wait”. Hold still until they have finished. Without a task there are no hands to
  // stop, but the time of a question can still run: Claudius asks also for what it does by itself, such as “press Send”.
  hold() { if (this.hands.paused) return; this.held = true; if (this.session.busy) this.hands.pause() }
  letGo() { if (this.held) this.resume() }
  // Everything stands still at once, whatever Claude answers. If it does not even answer to that, it hangs: “deaf” is told then.
  async stop() {
    this.halted = true; this.#unchecked(); this.task.end(); this.held = false; this.unread.clear(); this.goals.clear(); this.driver.finish?.(); this.hands.stop(); this.#dropQuestions(); if (!this.session.busy) return
    this.lines = []; const child = this.session.child, answer = this.session.interrupt(), late = ms => new Promise(r => setTimeout(r, ms, 'late').unref())
    Promise.race([answer, late(DEAF)]).then(r => { if (r === 'late' && this.session.child === child && this.session.alive) this.emit('deaf') }); await Promise.race([answer, late(3000)])
  }
  async close() {
    this.checking = null; this.judge.close(); this.hands.stop(); this.#dropQuestions(); this.session?.close(); this.server?.close(); await this.driver.close?.()
    if (process.platform !== 'win32') rmSync(this.socketPath, { force: true })
  }
}
