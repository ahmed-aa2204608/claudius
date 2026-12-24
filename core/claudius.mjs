// Ties the conversation and the hands together.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { rmSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { asks, offered, opens, sentence, unsure } from './closing.mjs'
import { Early } from './early.mjs'
import { Goals } from './goals.mjs'
import { Hands } from './hands.mjs'
import { ALWAYS, NEXT, PROMPT, instructionsFor } from './prompt.mjs'
import { LiveSession } from './session.mjs'

const COUNTDOWN = 4000
// The main task is one of these. A helper is another, with a job and a name of its own. attended: somebody sees its
// questions at once. seen: a bar is connected that can show them. session: more for its Claude session, such as built-in tools or a folder to work in (see session.mjs).
export class Claudius extends EventEmitter {
  constructor({ driver, model, effort, command, extras = [], instructions = '', suggest = false, free = () => false, attended = true, seen = () => true, job = null, name = '', prompt = PROMPT, session = {} }) {
    super(); Object.assign(this, { attended, seen, job, name, prompt })
    this.questions = new Map()
    this.driver = typeof driver === 'function' ? driver(q => this.ask(q)) : driver
    this.hands = new Hands(this.driver)
    this.options = { model, effort, command, cwd: os.tmpdir(), ...session }; this.goals = new Goals(); this.extras = [...extras, this.goals]; this.instructions = instructions; this.suggest = suggest; this.news = ''; this.free = free
    this.token = randomBytes(24).toString('hex')
    // Steps that Claude is still writing begin at once, unless the person has just said something.
    this.early = new Early({ begin: (name, args) => this.#do(name, args), may: () => !this.halted && !this.hands.pendingSteers.size })
    this.driver.on?.('loose', ([key, text]) => this.goals.loose(key, text))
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
    this.session.on('delivered', id => { this.hands.steerDelivered(id); this.emit('delivered', id) })
    for (const e of ['message', 'tool', 'piece']) this.session.on(e, (...a) => this.early[e](...a))
    // Claude thinks it is finished. If parts are still open, it is sent back to them.
    this.session.on('turnEnd', m => {
      this.early.lose(); if (this.early.losing) this.early.left().then(t => t && this.tellLater(t))
      if (m.is_error || this.halted || this.hands.paused || this.session.busy || this.questions.size) return
      const more = this.goals.unfinished(); if (more) { this.emit('goingOn'); this.session.say(more) } else { this.driver.finish?.(); this.session.rest() }
    })
    this.session.start()
  }

  #bridge(socket) {
    let trusted = false
    socket.on('error', () => {})
    readline.createInterface({ input: socket }).on('line', async line => {
      let m; try { m = JSON.parse(line) } catch { return socket.destroy() }
      if (!trusted) {
        const a = Buffer.from(String(m.token ?? '')), b = Buffer.from(this.token)
        trusted = a.length === b.length && timingSafeEqual(a, b)
        return trusted || socket.destroy()
      }
      const reply = r => socket.writable && socket.write(JSON.stringify({ id: m.id, ...r }) + '\n')
      if (m.method === 'tools') return reply({ result: offered(this.#tools()) })
      const { name, arguments: args = {} } = m.params ?? {}
      const job = this.early.take(name, args), t0 = job?.at ?? Date.now(), epoch = this.hands.epoch, waited = (Array.isArray(args.steps) ? args.steps : []).reduce((n, s) => n + (s?.do === 'wait' && !s.until ? (s.ms ?? 1000) / 1000 : 0), 0)
      const ahead = job ? Date.now() - t0 : 0; if (!job) this.asked = false; this.early.busy(1)
      try {
        // After a message that broke off, the same steps would be done twice. So Claude hears first what was done.
        const left = this.early.losing ? await this.early.left() : null
        if (left && ['act', 'web_act'].includes(name)) return reply({ result: { status: 'failed', note: `${left} Nothing was done now. Look, and go on from there.` } })
        const result = await (job ? job.result : this.#do(name, args)); this.emit('took', { name, ms: Date.now() - t0, waited, ahead })
        if (/act$|^open_app$|^web_open$|^draw$/.test(name)) this.owed = { ok: !result?.error && (!result?.status || result.status === 'done'), text: sentence(args.closing) }
        if (left && typeof result === 'object') result.earlier = left
        if (sentence(args.closing) && result && typeof result === 'object') this.#close(sentence(args.closing), result, epoch, name, args)
        reply({ result })
      } catch (e) { reply({ error: e.message }) } finally { this.early.busy(-1) }
    })
  }
  #tools() { return [...this.driver.tools, ...this.extras.flatMap(x => x.tools)] }
  #do(name, args) {
    if (args.steps?.flow) this.asked = false
    if (this.closed) { this.closed = false; this.emit('goingOn') }        // it was not finished after all
    return (this.extras.find(x => x.tools.some(t => t.name === name)) ?? this.driver).call(name, args, this.hands)
  }
  // Claude ended with only a dash, although the person has not read yet how it went. With that dash Claude has said that the
  // result is as it should be, so the sentence it had written is shown now.
  owes(words) {
    const o = this.owed; this.owed = null; if (!o || this.halted || !/^[-–—\s]*$/.test(words)) return null
    return o.ok ? (/^[-–—\s]*$/.test(o.text) ? 'Done.' : o.text.slice(0, 900)) : 'The last step did not work.'
  }
  // Shows the last sentence of the task now, if nothing speaks against it.
  #close(text, result, epoch, name, args) {
    if (!text || /^[-–—\s]*$/.test(text)) return
    const why = this.hands.epoch !== epoch || this.halted || this.hands.pendingSteers.size ? 'the user said something new or stopped' : unsure(result, { asked: this.asked && !(this.free() && result.sent), open: this.goals.open, wants: this.wants, text, name, args, only: this.only })
    if (why) { result.closing = `Not shown, because ${why}. Read the result, then go on or tell the user yourself.`; return }
    result.shown = 'The user has just read your closing sentence. If the result is as it should be, answer with only a dash: -' + (this.suggest ? ' Then the line with ».' : '')
    this.owed = null; this.closed = true; this.emit('closing', text.slice(0, 900))
  }

  // Puts a yes/no question to the user. Only the panel can answer it.
  // With full access there are no questions. A step that sends, pays or deletes
  // waits a few seconds instead, so that the person can still stop it. That is only right while they are watching: with
  // nobody there, and for a question marked firm, such as paying, it waits for a pressed yes however long that takes.
  ask(question) {
    const free = this.free(); if (free && this.attended && question.kind === 'app' && !question.firm) return Promise.resolve('yes')
    if (question.kind === 'step') this.asked = true
    // Of steps that began early it has to be certain first that Claude really asks for them.
    if (!this.early.open) return this.#put(question, free)
    return this.early.certain().then(sure => sure && !this.halted && !this.hands.pendingSteers.size ? this.#put(question, free) : 'interrupted')
  }
  #put(question, free) {
    return new Promise(resolve => {
      const id = randomBytes(8).toString('hex'), ms = free && this.attended && !question.firm ? COUNTDOWN : undefined
      this.questions.set(id, resolve); this.emit('ask', { id, job: this.job, name: this.name, ...question, ms })
      // The countdown waits while everything stands still, for example while the person is talking. It also waits for its
      // turn: only one question is shown at a time, and none may run out before the person has seen it. Nor does it run while no bar is connected that could show it.
      if (ms) { let end = Date.now() + ms; const t = setInterval(() => {
        if (!this.questions.has(id)) return clearInterval(t)
        if (this.questions.keys().next().value !== id || !this.seen()) end = Date.now() + ms
        else if (this.hands.paused) end = Math.max(end, Date.now() + 2000)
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
  tell(text, { heard = false, held = false, did = '', seen = null } = {}) {
    const busy = this.session.busy, steering = busy && !this.closed; this.halted = this.held = this.closed = false; if (!steering) this.owed = null      // after the closing sentence, new words are a new task
    if (steering) this.goals.fresh(); else { this.goals.clear(); this.driver.begin?.() }
    if (!steering) this.driver.wake?.(text)?.catch?.(() => {})
    this.wants = asks(text) || (steering && this.wants); this.only = !steering && opens(text)
    if (heard) text = `(spoken${held ? ' to you' : ''}) ${text}`
    if (steering && !did) text += '\n(From Claudius: said while you work on the task. If it can be read as a change to what they want, it is one, not a remark about the screen.)'
    if (did) text += `\n(From Claudius: done already. ${did} Do not do it again.)`
    if (seen) text += `\n(From Claudius: ${seen.note})`
    const id = this.session.say(this.news ? `${this.news}\n\n${text}` : text, seen?.image); this.news = ''
    if (busy) this.hands.steer(id)
    this.#dropQuestions()       // new words replace an open question
    this.hands.resume()        // speaking to it also wakes it up
    return { id, steering }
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
  // The person began to say something like “no, wait”. Hold still until they have finished.
  hold() { if (this.hands.paused || !this.session.busy) return; this.held = true; this.hands.pause() }
  letGo() { if (this.held) this.resume() }
  async stop() { this.halted = true; this.held = false; this.goals.clear(); this.driver.finish?.(); this.hands.stop(); this.#dropQuestions(); if (this.session.busy) await this.session.interrupt() }
  async close() {
    this.hands.stop(); this.#dropQuestions(); this.session?.close(); this.server?.close(); await this.driver.close?.()
    if (process.platform !== 'win32') rmSync(this.socketPath, { force: true })
  }
}
