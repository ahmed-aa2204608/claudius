// One long-lived Claude Code conversation. Messages can be sent at any time,
// including while Claude is working.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { MISSING, TOO_OLD, claudeCode, endTree, old, startOf } from './os/claude.mjs'
import { helper } from './os/win.mjs'

// tools: built-in tools of Claude Code that it may have, none by default. allow: what it may use without asking.
// onAsk({ tool, input, signal }): decides about everything else; true, or { input } to change it, allows, anything else is a
// no, and { message } says why. command: claude is looked for where it is installed; anything else is started as it is, as in tests. keep: Claude Code keeps a copy of the conversation, so that it can be taken up again.
export class LiveSession extends EventEmitter {
  constructor({ command = 'claude', model = 'sonnet', effort = 'low', systemPrompt, mcpConfig, cwd, tools = [], allow = ['mcp__hands'], keep = false, onAsk = null, system = process.platform, windows = helper, find = claudeCode }) {
    super()
    Object.assign(this, { command, model, effort, systemPrompt, mcpConfig, cwd, tools, allow, keep, onAsk, system, windows, find }); this.asked = new Map()
    this.busy = false; this.size = 0        // how long the conversation is, in tokens
    this.controls = new Map(); this.waiting = new Set()        // messages that Claude has not begun with yet
  }

  // Every program on this computer can read a command line. So what is private, the key to the hands and what the person
  // asked to be remembered, goes into a folder that only this user can open, and is gone when the session is.
  #setup() {
    // After a crash such a folder is left over. The next session takes it away, going by the process number in its name.
    for (const f of readdirSync(os.tmpdir())) { const pid = Number(/^qh-set-(\d+)-/.exec(f)?.[1]); if (pid) try { process.kill(pid, 0) } catch (e) { if (e.code === 'ESRCH') try { rmSync(path.join(os.tmpdir(), f), { recursive: true, force: true }) } catch {} } }
    const dir = this.dir = mkdtempSync(path.join(os.tmpdir(), `qh-set-${process.pid}-`)), tidy = () => { process.off('exit', tidy); try { rmSync(dir, { recursive: true, force: true }) } catch {} }
    process.on('exit', tidy); const put = (name, text) => { const f = path.join(dir, name); writeFileSync(f, text, { mode: 0o600 }); return f }
    return { tidy, mcp: put('setup.json', JSON.stringify(this.mcpConfig ?? { mcpServers: {} })), prompt: put('prompt.txt', this.systemPrompt ?? '') }
  }

  // resume: with the conversation of the one before, which only is there when copies are kept.
  start(resume = null) {
    const { system, windows } = this, code = this.command === 'claude' ? this.find({ system }) : startOf(this.command, { system })
    if (!code) { this.child = null; this.#over(); setImmediate(() => this.emit('problem', MISSING)); return }
    const files = this.#setup()
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--include-partial-messages', '--replay-user-messages', '--restricted', '--strict-mcp-config', ...(this.keep ? resume ? ['--resume', resume] : [] : ['--no-session-persistence']),
      '--mcp-config', files.mcp, '--tools', this.tools.join(','), ...(this.allow.length ? ['--allowedTools', this.allow.join(',')] : []),
      ...(this.onAsk ? ['--permission-mode', 'manual', '--permission-prompt-tool', 'stdio'] : []),
      '--model', this.model, '--effort', this.effort, '--system-prompt-file', files.prompt]
    // Windows says at once, and not later as an event, that a file is no program.
    let child; try { child = this.child = spawn(code.file, [...code.first, ...args], { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      env: { ...process.env, MCP_TOOL_TIMEOUT: '86400000' } }) } catch (e) { files.tidy(); this.child = null; this.#over(); setImmediate(() => this.emit('problem', e.message)); return }   // a paused task may wait a long time
    // On Windows the helper sees to it that Claude and what it starts end with us, however we end. Each has a name of its own there, because several run at once.
    if (system === 'win32' && child.pid) { const name = `claude ${child.pid}`; windows.keep(name, 'hold', { pid: child.pid, children: true }); child.once('exit', () => windows.forget(name)) }
    child.stdin.on('error', () => {})        // it may end just while something is written to it
    child.on('error', e => { files.tidy(); if (this.child !== child) return; this.#over(); this.emit('problem', e.message) })
    let last = '', heard = false; child.stderr.on('data', d => { last = (last + d).slice(-600); this.emit('log', String(d)) })
    // One that refuses our options ends before its first word. Its reason can come a moment after its end, so that is waited for.
    child.on('exit', code => { files.tidy(); const over = () => { if (this.child !== child) return; this.#over(); if (code && !heard && TOO_OLD.test(last)) { this.child = null; return this.emit('problem', old(system)) } this.emit('closed', code, last.trim()) }
      if (!code || heard) return over(); const late = setTimeout(over, 400); child.stderr.once('end', () => { clearTimeout(late); over() }) })
    readline.createInterface({ input: child.stdout }).on('line', l => {
      if (this.child !== child) return
      let m; try { m = JSON.parse(l) } catch { return }
      heard = true; this.#handle(m)
    })
  }

  // Nobody answers any more: whoever still waits for something is let go.
  #over() { this.busy = this.tidying = this.next = false; this.size = 0; this.waiting.clear(); clearTimeout(this.resting); for (const a of this.asked.values()) a.abort(); this.asked.clear(); for (const done of this.controls.values()) done(null); this.controls.clear() }
  // A new Claude in place of one that ended or cannot go on. It knows nothing of the conversation before.
  // atOnce: the old one hangs, so it is ended at once. knows: the new one takes up the kept conversation instead.
  restart({ atOnce = false, knows = false } = {}) { const old = this.child; this.child = null; this.#over(); if (old?.pid && old.exitCode === null && old.signalCode === null) { old.stdin.end(); const end = how => endTree(old, how, { system: this.system }), hard = () => end('SIGKILL'); process.once('exit', hard); old.once('exit', () => process.off('exit', hard)); if (atOnce) hard(); else { setTimeout(end, 2000).unref(); setTimeout(hard, 4000).unref() } } const id = knows && this.keep ? this.id : null; this.id = null; this.start(id) }        // one that hangs does not hear a polite request
  get alive() { return !!this.child?.pid && this.child.exitCode === null && this.child.signalCode === null }

  #write(m) { if (this.child?.stdin.writable) this.child.stdin.write(JSON.stringify(m) + '\n') }

  // A long conversation has to be shortened now and then, and Claude cannot answer for some 12 seconds while that happens.
  // So it is done when nobody is waiting: some time after a task, when the conversation has become long.
  rest() {
    clearTimeout(this.resting); if (this.size < (Number(process.env.CLAUDIUS_LONG) || 120000)) return
    this.resting = setTimeout(() => { if (!this.busy && this.alive) { this.tidying = this.busy = true; this.#write({ type: 'user', message: { role: 'user', content: '/compact' }, parent_tool_use_id: null }) } }, Number(process.env.CLAUDIUS_REST) || 25000); this.resting.unref()
  }

  // With a picture, or several, if there are any.
  say(text, picture) {
    clearTimeout(this.resting); if (this.tidying) this.next = true       // comes right after the shortening
    const uuid = randomUUID()
    this.busy = true; this.waiting.add(uuid); const pictures = [picture ?? []].flat()
    this.#write({ type: 'user', uuid, message: { role: 'user', content: pictures.length ? [{ type: 'text', text }, ...pictures.map(p => ({ type: 'image', source: { type: 'base64', media_type: p.mimeType, data: p.data } }))] : text }, parent_tool_use_id: null,
      client_composed: true, priority: 'next', origin: { kind: 'human' } })
    return uuid
  }

  interrupt() {
    if (!this.alive) return Promise.resolve(null)
    const request_id = randomUUID(); this.waiting.clear()
    return new Promise(resolve => {
      this.controls.set(request_id, resolve)
      this.#write({ type: 'control_request', request_id, request: { subtype: 'interrupt', cancel_queued: true } })
    })
  }

  // Takes effect from the next thing Claude writes. The conversation goes on.
  setModel(model) { this.model = model; if (this.alive) this.#write({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'set_model', model } }) }

  close() { this.child?.stdin.end() }

  // Claude Code asks whether a tool may be used. Without an answer the session would stand still for good, so there always is one.
  async #permit(id, { tool_name: tool, input = {} }) {
    const stop = new AbortController(); this.asked.set(id, stop); let r
    try { r = await this.onAsk?.({ tool, input, signal: stop.signal }) } catch (e) { r = { message: e.message } }
    if (!this.asked.delete(id) || stop.signal.aborted) return        // taken back meanwhile
    const yes = r === true || !!r?.input
    this.#write({ type: 'control_response', response: { subtype: 'success', request_id: id, response: yes ? { behavior: 'allow', updatedInput: r.input ?? input } : { behavior: 'deny', message: r?.message ?? 'The user did not allow this.' } } })
  }

  #handle(m) {
    this.emit('raw', m)
    if (m.type === 'system' && m.subtype === 'compact_boundary') { const c = m.compact_metadata ?? m.compactMetadata ?? {}; this.size = c.post_tokens ?? c.postTokens ?? 0; this.emit('tidied', { ms: c.duration_ms ?? c.durationMs ?? 0, before: c.pre_tokens ?? c.preTokens ?? 0 }) }
    if (m.type === 'assistant' && !m.parent_tool_use_id && m.message?.usage) { const u = m.message.usage; this.size = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) }
    if (m.type === 'system' && m.subtype === 'init') { if (this.keep) this.id = m.session_id ?? null; this.emit('ready', m) }
    else if (m.type === 'system' && m.subtype === 'api_retry') this.emit('trying', m)        // Claude cannot be reached, and Claude Code tries again by itself
    else if (m.type === 'rate_limit_event') this.emit('usage', m.rate_limit_info ?? {})
    else if (m.type === 'user' && m.isReplay) { this.waiting.delete(m.uuid); this.emit('delivered', m.uuid) }
    else if (m.type === 'control_response') {
      const id = m.response?.request_id; this.controls.get(id)?.(m.response); this.controls.delete(id)
    } else if (m.type === 'control_request') {
      if (m.request?.subtype === 'can_use_tool') this.#permit(m.request_id, m.request)
      else this.#write({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'Not supported' } })
    } else if (m.type === 'control_cancel_request') { this.asked.get(m.request_id)?.abort(); this.asked.delete(m.request_id)
    } else if (m.type === 'stream_event' && !this.tidying) {
      const e = m.event
      if (e.type === 'message_start') { this.emit('thinking'); if (!m.parent_tool_use_id) this.emit('message') }
      if (e.type === 'content_block_start' && e.content_block.type === 'tool_use') this.emit('tool', e.content_block.id, e.content_block.name.replace(/^mcp__hands__/, ''))
      if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta') this.emit('piece', e.delta.partial_json)
      if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') this.emit('words', e.delta.text)
      if (e.type === 'content_block_stop') this.emit('wordsEnd')
    } else if (m.type === 'result') { const quiet = this.tidying; this.busy = !!(quiet && this.next) || this.waiting.size > 0; this.tidying = this.next = false; if (!quiet) this.emit('turnEnd', m) }
  }
}
