// Small MCP server that Claude Code starts. It holds no logic: each call is
// passed over a private local socket to the app, which owns the hands.
import net from 'node:net'
import readline from 'node:readline'
import { lift } from './lift.mjs'

const { CLAUDIUS_SOCKET, CLAUDIUS_TOKEN } = process.env
const app = net.connect(CLAUDIUS_SOCKET)
const waiting = new Map()
let next = 1
app.on('error', () => process.exit(1))
app.on('close', () => process.exit(0))
app.write(JSON.stringify({ token: CLAUDIUS_TOKEN }) + '\n')
readline.createInterface({ input: app }).on('line', l => {
  const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id)
})
const ask = (method, params) => new Promise(r => {
  const id = next++; waiting.set(id, r); app.write(JSON.stringify({ id, method, params }) + '\n')
})
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')

readline.createInterface({ input: process.stdin }).on('line', async line => {
  let m; try { m = JSON.parse(line) } catch { return }
  if (m.id === undefined) return
  if (m.method === 'initialize') return send({ id: m.id, result: {
    protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'hands', version: '0.5.0' } } })
  if (m.method === 'ping') return send({ id: m.id, result: {} })
  if (m.method === 'tools/list') { const r = await ask('tools'); return send({ id: m.id, result: { tools: r.result } }) }
  if (m.method === 'tools/call') {
    const r = await ask('call', m.params)
    const result = r.result ?? { error: r.error }, content = lift(result)
    return send({ id: m.id, result: { content, isError: !!result.error } })
  }
  send({ id: m.id, error: { code: -32601, message: 'Not supported' } })
}).on('close', () => process.exit(0))
