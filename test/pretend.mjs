#!/usr/bin/env node
// Stands in for Claude Code in tests of the whole service, so that they need no account and no network. A message with a line
// “TOOL name {json}” calls that tool of the hands and says what came back. Anything else is only repeated: “I heard: …”.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import readline from 'node:readline'

const arg = n => process.argv[process.argv.indexOf(n) + 1], out = m => process.stdout.write(JSON.stringify(m) + '\n'), { command, args, env } = JSON.parse(readFileSync(arg('--mcp-config'), 'utf8')).mcpServers.hands
const hands = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map(); let next = 1
readline.createInterface({ input: hands.stdout }).on('line', l => { const m = JSON.parse(l); waiting.get(m.id)?.(m.result); waiting.delete(m.id) })
const ask = (method, params) => new Promise(r => { const id = next++; waiting.set(id, r); hands.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
await ask('initialize', { protocolVersion: '2025-06-18' }); out({ type: 'system', subtype: 'init' })
for await (const l of readline.createInterface({ input: process.stdin })) {
  const m = JSON.parse(l); if (m.type !== 'user') continue; out({ ...m, isReplay: true }); const text = [m.message.content].flat().map(c => c.text ?? c).join(' '), call = /^TOOL (\w+) (\{.*\})$/m.exec(text)
  const say = call ? (await ask('tools/call', { name: call[1], arguments: JSON.parse(call[2]) })).content.map(c => c.text ?? `<${c.type}>`).join('\n') : `I heard: ${text}`
  for (const event of [{ type: 'message_start' }, { type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: say } }, { type: 'content_block_stop' }]) out({ type: 'stream_event', event }); out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1 })
}
hands.kill(); process.exit(0)
