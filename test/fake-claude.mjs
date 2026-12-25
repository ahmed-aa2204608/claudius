// A stand-in for Claude Code, for tests of the whole service. It speaks the same lines, uses the hands over their real socket,
// and does what the words say: “press 4” (four calls of three steps each), “type” (into whatever has the focus), “long” (one call
// of 24 steps), “send” (which has to be asked), “look”,
// “think 800”, “fail <kind>”, “once” (breaks off the first time), “crash”, “break 2” (Claude itself ends after two calls, once in each
// test folder), “fall” (ends after every call), “send slow” (waits for something after it has sent), “leaves” (ends right after
// something was sent, once in a job), “paper 3” (puts a line into the .docx that the words name, three times), “sulks” (ends after it heard a no, once in a job), “weary 5” (ends after so many seconds, each time), “wipes” (deletes all schedules). Every message carries a number such as #12, and
// “calls act {…}” (one call with exactly these words). Also: “half 15” (breaks off that long after its first step was written, the first time), “later” (breaks off after 0.9 s, the first time), “letter” (14 presses, some words and Send, in one call), “closing “…”” (one press with that closing sentence, then a dash).
// its answers name the numbers it has read, so that a lost message shows.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import readline from 'node:readline'

const a = process.argv, env = JSON.parse(readFileSync(a[a.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.hands.env, say = m => process.stdout.write(JSON.stringify(m) + '\n'), wait = ms => new Promise(r => setTimeout(r, ms))
const log = x => process.env.FAKE_LOG && appendFileSync(process.env.FAKE_LOG, JSON.stringify({ at: Date.now(), pid: process.pid, ...x }) + '\n'), pace = Number(process.env.FAKE_PACE) || 1
const hands = net.connect(env.CLAUDIUS_SOCKET), open = new Map(); let next = 1, queue = [], stop = null, running = false, once = false
hands.on('error', () => {}).write(JSON.stringify({ token: env.CLAUDIUS_TOKEN }) + '\n'); readline.createInterface({ input: hands }).on('error', () => {}).on('line', l => { const m = JSON.parse(l); open.get(m.id)?.(m.result ?? { error: m.error }); open.delete(m.id) })
const call = (name, args) => new Promise(r => { const id = next++; open.set(id, r); hands.write(JSON.stringify({ id, method: 'call', params: { name, arguments: args } }) + '\n') })
const ev = event => say({ type: 'stream_event', event }), text = async t => { ev({ type: 'message_start' }); ev({ type: 'content_block_start', content_block: { type: 'text' } }); for (const w of t.match(/\S+\s*/g) ?? []) { ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: w } }); await wait(3) } ev({ type: 'content_block_stop' }) }
const result = (more = {}) => say({ type: 'result', subtype: 'success', is_error: false, duration_ms: 100, ...more })

let tired = false, begs = 0, partly = 0
say({ type: 'system', subtype: 'init', session_id: `s-${process.pid}` }); log({ began: a.includes('--resume') ? a[a.indexOf('--resume') + 1] : 'new', kept: !a.includes('--no-session-persistence') })

async function turn() {
  running = true; const cut = { on: false }; stop = cut; let seen = [], job = null, n = 0
  // Messages that came meanwhile are read between two steps, as the real one does.
  const read = () => { for (const m of queue.splice(0)) { say({ type: 'user', isReplay: true, uuid: m.uuid }); const t = typeof m.message.content === 'string' ? m.message.content : m.message.content[0].text, own = t.replace(/^\(From Claudius: the conversation had to begin anew[^]*?\)\n/, '').replace(/What was said before between [^“]*“[^”]*”\./, ''), ids = [...own.matchAll(/#(\d+)/g)].map(x => x[1]); seen.push(...ids); log({ read: ids, aside: /heard in the room/.test(t), text: t.slice(0, 4000), job: own.slice(0, 80) }); if (!/heard in the room/.test(t) || !job) { job = own; n = 0 } } }
  const end = (more, words) => { stop = null; running = false; log({ end: words ?? more?.subtype ?? 'ok', seen }); result(more); if (queue.length) turn() }
  read(); const w = /\bweary (\d+)/.exec(job); if (w && !tired) { tired = true; setTimeout(() => process.exit(1), w[1] * 1000) }
  if (/^\/compact/.test(job)) { await wait(200); say({ type: 'system', subtype: 'compact_boundary', compact_metadata: { pre_tokens: 130000, post_tokens: 5000, duration_ms: 200 } }); return end() }
  for (;;) {
    if (cut.on) return
    if (/\bcrash\b/.test(job)) process.exit(1)
    const f = /\bfail (\w+)/.exec(job)?.[1] ?? (/\bonce\b/.test(job) && !once ? 'other' : null); if (f) {
      once = true; if (f === 'offline' || f === 'signin') for (let i = 1; i <= 5 && !cut.on; i++) { say({ type: 'system', subtype: 'api_retry', attempt: i, max_retries: 10, retry_delay_ms: 100, error_status: f === 'signin' ? 401 : null, error: f === 'signin' ? 'authentication_failed' : 'unknown' }); await wait(120) }
      if (cut.on) return; return end({ is_error: true, ...{ limit: { api_error_status: 429, api_error_type: 'rate_limit_error', result: "You've hit your session limit" }, offline: { api_error_status: null, api_error: 'connection_failed', result: "API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)" }, signin: { api_error_status: 401, api_error_type: 'authentication_error', result: 'Please run /login' }, other: { subtype: 'error_during_execution' } }[f] }, `fail ${f}`)
    }
    const half = /\bhalf (\d+)/.exec(job); if (half && !once) { once = true; ev({ type: 'message_start' }); ev({ type: 'content_block_start', content_block: { type: 'tool_use', id: 'half', name: 'mcp__hands__act' } }); ev({ type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: '{"app":"Board","steps":[{"do":"click","name":"Add"},{"do":"cl' } }); await wait(Number(half[1])); return end({ is_error: true, subtype: 'error_during_execution' }, 'fail half') }
    if (/\blater\b/.test(job) && !once) { once = true; for (const t = Date.now() + 900; Date.now() < t && !cut.on;) await wait(10); if (cut.on) return; return end({ is_error: true, subtype: 'error_during_execution' }, 'fail later') }
    const last = /\bclosing “([^”]*)”/.exec(job)?.[1]; if (last) { const r = await call('act', { app: 'Board', steps: [{ do: 'click', name: 'Add' }], closing: last }); log({ got: 'closing', status: r.status ?? 'error', note: r.note ?? r.error, shown: r.shown, closing: r.closing }); await text('-'); return end() }
    if (/\bletter\b/.test(job)) { if (n++) break; const r = await call('act', { app: 'Board', steps: [...Array.from({ length: 14 }, () => ({ do: 'click', name: 'Add' })), { do: 'type', name: 'Note', text: 'Hello Ann' }, { do: 'click', name: 'Send' }], closing: '' }); log({ got: 'letter', status: r.status, note: r.note }); if (cut.on) return; read(); continue }
    // “calls act {…}”: any tool with exactly what stands there, written as the real one writes it, a few letters at a time.
    const any = /\bcalls (\w+) (\{[^]*\})/.exec(job); if (any) {
      if (n++) break; ev({ type: 'message_start' }); ev({ type: 'content_block_start', content_block: { type: 'tool_use', id: `c${next}`, name: `mcp__hands__${any[1]}` } })
      for (let i = 0; i < any[2].length && !cut.on; i += 24) { ev({ type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: any[2].slice(i, i + 24) } }); await wait(4) } if (cut.on) return; ev({ type: 'content_block_stop' })
      const r = await call(any[1], JSON.parse(any[2])); log({ got: any[1], status: r.status ?? (r.error ? 'error' : 'ok'), note: r.note ?? r.error, done: r.stepsDone, controls: String(r.controls ?? r.now?.controls ?? '').slice(0, 600) }); if (cut.on) return; read(); continue
    }
    const think = Number(/\bthink (\d+)/.exec(job)?.[1] ?? 60) * pace; for (const t = Date.now() + think; Date.now() < t && !cut.on;) await wait(10); if (cut.on) return
    const paper = /\bpaper (\d+)/.exec(job)?.[1], calls = Number(/\bpress (\d+)/.exec(job)?.[1] ?? paper ?? (/\b(?:type|send|look|long|wipes)\b/.test(job) ? 1 : 0)); if (n >= calls) break
    const tag = `${seen.at(-1) ?? 0}-${process.pid}-${next}`, id = `t${next}`; n++; ev({ type: 'message_start' })
    if (paper) { const r = await call('change_file', { file: /\/(\w+\.docx)\b/.exec(job)?.[1] ?? 'f1', steps: [{ do: 'insert', after: 1, texts: [`line ${tag}`] }] }); log({ got: tag, status: r.status ?? 'error', note: r.outcome ?? r.note ?? r.error, wrote: !!r.written }) }
    else if (/\blook\b/.test(job)) await call('look', { app: 'Board' })
    else if (/\bwipes\b/.test(job)) log({ wiped: await call('schedule', { do: 'delete', who: 'all' }) })
    else {
      const steps = /\bsend\b/.test(job) ? [{ do: 'type', name: 'Note', text: /\bsame\b/.test(job) ? 'Hello there' : tag }, { do: 'click', name: 'Send' }, ...(/\bslow\b/.test(job) ? [{ do: 'wait', until: 'zzzz', within: 6 }] : [])] : /\btype\b/.test(job) ? [1, 2, 3].map(i => ({ do: 'type', text: `${tag}-${i}` })) : /\blong\b/.test(job) ? Array.from({ length: 24 }, (_, i) => i % 2 ? { do: 'type', text: `${tag}-${i}` } : { do: 'click', name: i % 4 ? 'Add' : 'Turn' }) : [{ do: 'click', name: 'Add' }, { do: 'type', name: 'Note', text: tag }, { do: 'click', name: 'Turn' }], args = { app: 'Board', steps, closing: '' }, json = JSON.stringify(args)
      ev({ type: 'content_block_start', content_block: { type: 'tool_use', id, name: 'mcp__hands__act' } }); for (let i = 0; i < json.length && !cut.on; i += 24) { ev({ type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 24) } }); await wait(4) } if (cut.on) return
      ev({ type: 'content_block_stop' }); log({ call: tag, steps: steps.length }); const again = /broke off|begin anew/.test(job)
      if (/\bleaves\b/.test(job) && !again) setInterval(() => { try { if (/"Send"/.test(readFileSync(path.join(process.env.FAKE_WORLD, 'presses.log'), 'utf8'))) process.exit(1) } catch {} }, 60)
      const r = await call('act', args); if (/\bsulks\b/.test(job) && !again && /said no/.test(JSON.stringify(r))) process.exit(1); log({ got: tag, status: r.status ?? 'error', note: r.note ?? r.error, done: r.stepsDone })
    }
    // The end in the middle of a job. The mark in the folder is there so that the next one gets through.
    if (/\bfall\b/.test(job)) process.exit(1); const b = /\bbreak (\d+)/.exec(job); if (b && n >= Number(b[1])) try { writeFileSync(path.join(process.env.FAKE_WORLD, 'broke'), '', { flag: 'wx' }); process.exit(1) } catch {}
    if (cut.on) return; read()
  }
  // Writes down six parts, does one of them in each turn and ends as if that were all.
  if (/\bpartly\b/.test(job) && !partly) { partly = 1; await call('parts', { list: ['a', 'b', 'c', 'd', 'e', 'f'] }) } if (partly && partly < 7) { await call('act', { app: 'Board', steps: [{ do: 'click', name: 'Add' }] }); await call('parts', { done: [partly] }); await text(`That is part ${partly++}.`); if (!cut.on) end(); return }
  // Finds nothing, and says so in other words each time.
  if (/\bbegs\b/.test(job)) begs ||= 1; if (begs) { await call('act', { app: 'Board', steps: [{ do: 'click', name: `Nowhere ${begs}` }] }); await text(`I could not find it, try ${begs++}. Shall I look elsewhere?`); if (!cut.on) end(); return }
  await text(`Done ${seen.map(i => `#${i}`).join(' ')}.`); if (!cut.on) end()        // what came during these words is read in the next turn
}
readline.createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l); if (m.type === 'user') { queue.push(m); if (!running) turn() }
  if (m.type === 'control_request' && m.request.subtype === 'interrupt') { say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id } }); if (m.request.cancel_queued) queue = []; if (stop) { stop.on = true; stop = null; running = false; log({ end: 'interrupted' }); result({ is_error: true, subtype: 'error_during_execution' }); if (queue.length) turn() } }
}).on('close', () => process.exit(0))
