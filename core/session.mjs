// One long-lived Claude Code conversation. Messages can be sent at any time,
// including while Claude is working.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import readline from 'node:readline'

export class LiveSession extends EventEmitter {
  constructor({ command = 'claude', model = 'sonnet', effort = 'low', systemPrompt, mcpConfig, cwd }) {
    super()
    Object.assign(this, { command, model, effort, systemPrompt, mcpConfig, cwd })
    this.busy = false; this.size = 0        // how long the conversation is, in tokens
    this.controls = new Map(); this.waiting = new Set()        // messages that Claude has not begun with yet
  }

  start() {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--include-partial-messages', '--replay-user-messages', '--restricted', '--strict-mcp-config',
      '--mcp-config', JSON.stringify(this.mcpConfig), '--tools', '', '--allowedTools', 'mcp__hands',
      '--model', this.model, '--effort', this.effort, '--system-prompt', this.systemPrompt]
    this.child = spawn(this.command, args, { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, MCP_TOOL_TIMEOUT: '86400000' } })   // a paused task may wait a long time
    this.child.on('error', e => this.emit('problem', e.message))
    this.child.on('exit', code => { this.busy = false; this.emit('closed', code) })
    this.child.stderr.on('data', d => this.emit('log', String(d)))
    readline.createInterface({ input: this.child.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l) } catch { return }
      this.#handle(m)
    })
  }

  #write(m) { this.child.stdin.write(JSON.stringify(m) + '\n') }

  // A long conversation has to be shortened now and then, and Claude cannot answer for some 12 seconds while that happens.
  // So it is done when nobody is waiting: some time after a task, when the conversation has become long.
  rest() {
    clearTimeout(this.resting); if (this.size < (Number(process.env.CLAUDIUS_LONG) || 120000)) return
    this.resting = setTimeout(() => { if (!this.busy && this.child?.exitCode === null) { this.tidying = this.busy = true; this.#write({ type: 'user', message: { role: 'user', content: '/compact' }, parent_tool_use_id: null }) } }, Number(process.env.CLAUDIUS_REST) || 25000); this.resting.unref()
  }

  // With a picture, if there is one.
  say(text, picture) {
    clearTimeout(this.resting); if (this.tidying) this.next = true       // comes right after the shortening
    const uuid = randomUUID()
    this.busy = true; this.waiting.add(uuid)
    this.#write({ type: 'user', uuid, message: { role: 'user', content: picture ? [{ type: 'text', text }, { type: 'image', source: { type: 'base64', media_type: picture.mimeType, data: picture.data } }] : text }, parent_tool_use_id: null,
      client_composed: true, priority: 'next', origin: { kind: 'human' } })
    return uuid
  }

  interrupt() {
    const request_id = randomUUID(); this.waiting.clear()
    return new Promise(resolve => {
      this.controls.set(request_id, resolve)
      this.#write({ type: 'control_request', request_id, request: { subtype: 'interrupt', cancel_queued: true } })
    })
  }

  // Takes effect from the next thing Claude writes. The conversation goes on.
  setModel(model) { this.model = model; if (this.child?.exitCode === null) this.#write({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'set_model', model } }) }

  close() { this.child?.stdin.end() }

  #handle(m) {
    this.emit('raw', m)
    if (m.type === 'system' && m.subtype === 'compact_boundary') { const c = m.compact_metadata ?? m.compactMetadata ?? {}; this.size = c.post_tokens ?? c.postTokens ?? 0; this.emit('tidied', { ms: c.duration_ms ?? c.durationMs ?? 0, before: c.pre_tokens ?? c.preTokens ?? 0 }) }
    if (m.type === 'assistant' && !m.parent_tool_use_id && m.message?.usage) { const u = m.message.usage; this.size = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) }
    if (m.type === 'system' && m.subtype === 'init') this.emit('ready', m)
    else if (m.type === 'rate_limit_event') this.emit('usage', m.rate_limit_info ?? {})
    else if (m.type === 'user' && m.isReplay) { this.waiting.delete(m.uuid); this.emit('delivered', m.uuid) }
    else if (m.type === 'control_response') {
      const id = m.response?.request_id; this.controls.get(id)?.(m.response); this.controls.delete(id)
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
