import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { LiveSession } from '../core/session.mjs'
import { load, save } from '../core/store.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (f()) return true; return false }
const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-session-')); test.after(() => rmSync(dir, { recursive: true, force: true }))
// A stand-in for claude: writes down how it was started, and asks once whether it may use a tool.
const fake = path.join(dir, 'claude'); writeFileSync(fake, `#!${process.execPath}
const fs=require('fs'),a=process.argv.slice(2),at=n=>a[a.indexOf(n)+1],say=m=>console.log(JSON.stringify(m));let out={args:a,setup:fs.readFileSync(at('--mcp-config'),'utf8'),prompt:fs.readFileSync(at('--system-prompt-file'),'utf8'),modes:[at('--mcp-config'),at('--system-prompt-file')].map(f=>(fs.statSync(f).mode&0o777).toString(8))}
fs.writeFileSync(process.env.QH_OUT,JSON.stringify(out));say({type:'control_request',request_id:'a1',request:{subtype:'can_use_tool',tool_name:'Write',input:{file_path:'x'}}});say({type:'control_request',request_id:'a2',request:{subtype:'something_new'}})
if(process.env.QH_CANCEL)say({type:'control_cancel_request',request_id:'a1'})
require('readline').createInterface({input:process.stdin}).on('line',l=>fs.appendFileSync(process.env.QH_OUT+'.said',l+'\\n')).on('close',()=>process.exit(0))
`, { mode: 0o755 })
let n = 0
async function open(options = {}, env = {}) {
  const out = path.join(dir, `out${++n}`); Object.assign(process.env, { QH_OUT: out, ...env })
  const s = new LiveSession({ command: fake, systemPrompt: 'the user lives in Bern', mcpConfig: { mcpServers: { hands: { command: 'x', env: { CLAUDIUS_TOKEN: 'verysecret' } } } }, cwd: dir, ...options }); s.start()
  for (const k of Object.keys(env)) delete process.env[k]
  const said = () => { try { return readFileSync(`${out}.said`, 'utf8').trim().split('\n').map(l => JSON.parse(l)) } catch { return [] } }
  assert.ok(await until(() => said().length >= (options.fewer ?? 2)), 'every question gets an answer'); return { s, said, ...JSON.parse(readFileSync(out, 'utf8')) }
}
const over = async s => { const gone = new Promise(r => s.once('closed', r)); s.close(); await gone }

test('the key to the hands and what the user wants remembered are in private files, not in the command line', async () => {
  const { s, args, setup, prompt, modes } = await open(), line = args.join(' ')
  assert.ok(!line.includes('verysecret') && !line.includes('Bern')); assert.match(setup, /verysecret/); assert.match(prompt, /Bern/); assert.deepEqual(modes, ['600', '600'])
  const at = args[args.indexOf('--mcp-config') + 1], folder = path.dirname(at); assert.equal(statSync(folder).mode & 0o777, 0o700); assert.ok(existsSync(at)); await over(s); assert.ok(!existsSync(folder), 'and they are gone afterwards')
})
test('a session keeps no copy and has no tools but the hands, unless a helper wants otherwise', async () => {
  let { s, args } = await open(); const after = (a, n) => a[a.indexOf(n) + 1]
  assert.ok(args.includes('--no-session-persistence') && args.includes('--restricted') && args.includes('--strict-mcp-config') && !args.includes('--permission-prompt-tool')); assert.equal(after(args, '--tools'), ''); assert.equal(after(args, '--allowedTools'), 'mcp__hands'); await over(s);
  ({ s, args } = await open({ tools: ['Read', 'Write'], allow: ['mcp__hands', 'Read'], keep: true, onAsk: () => true }))
  assert.ok(!args.includes('--no-session-persistence')); assert.equal(after(args, '--tools'), 'Read,Write'); assert.equal(after(args, '--allowedTools'), 'mcp__hands,Read'); assert.equal(after(args, '--permission-prompt-tool'), 'stdio'); assert.ok(args.includes('--restricted')); await over(s)
})
test('a question about a tool is always answered: without anybody to decide it is a no', async () => {
  const answer = said => said().find(m => m.response?.request_id === 'a1')?.response.response
  let r = await open(); assert.equal(answer(r.said).behavior, 'deny'); assert.equal(r.said().find(m => m.response.request_id === 'a2').response.subtype, 'error'); await over(r.s)
  const got = []; r = await open({ onAsk: q => { got.push([q.tool, q.input.file_path]); return true } }); assert.deepEqual(got, [['Write', 'x']]); assert.deepEqual(answer(r.said), { behavior: 'allow', updatedInput: { file_path: 'x' } }); await over(r.s)
  r = await open({ onAsk: () => ({ input: { file_path: 'y' } }) }); assert.equal(answer(r.said).updatedInput.file_path, 'y'); await over(r.s)
  r = await open({ onAsk: () => ({ message: 'Only in its own folder.' }) }); assert.deepEqual(answer(r.said), { behavior: 'deny', message: 'Only in its own folder.' }); await over(r.s)
  for (const no of [() => false, () => undefined, () => 'yes', () => { throw new Error('broken') }]) { r = await open({ onAsk: no }); assert.equal(answer(r.said).behavior, 'deny'); await over(r.s) }
})
test('a question that is taken back gets no late answer', async () => {
  let gone = false, say; const r = await open({ fewer: 1, onAsk: ({ signal }) => new Promise(ok => { say = ok; signal.onabort = () => { gone = true } }) }, { QH_CANCEL: '1' })
  assert.ok(await until(() => gone)); say(true); await wait(80); assert.ok(!r.said().some(m => m.response?.request_id === 'a1')); await over(r.s)
})
test('a program that does not exist leaves no files behind', async () => {
  const s = new LiveSession({ command: path.join(dir, 'nothing'), systemPrompt: '', mcpConfig: {} }), told = new Promise(r => s.once('problem', r)); s.start(); await told; assert.ok(!existsSync(s.dir))
})
test('what a crash left over is taken away, and what others still use is not', async () => {
  const old = mkdtempSync(path.join(os.tmpdir(), 'qh-set-999999-')), used = mkdtempSync(path.join(os.tmpdir(), `qh-set-${process.pid}-`)); const { s } = await open(); assert.ok(!existsSync(old)); assert.ok(existsSync(used)); rmSync(used, { recursive: true }); await over(s)
})
test('small files are replaced in one move and are private', () => {
  const f = path.join(dir, 'new', 'x.json'); assert.equal(load(f, 7), 7); save(f, { a: 1 }); save(f, { a: 2 }); assert.deepEqual(load(f), { a: 2 }); assert.equal(statSync(f).mode & 0o777, 0o600); assert.deepEqual(readdirSync(path.dirname(f)), ['x.json'])
  save(f, 'half {'); assert.deepEqual(load(f, {}), {}); const loop = {}; loop.loop = loop; assert.throws(() => save(f, loop)); assert.equal(readFileSync(f, 'utf8'), 'half {'); assert.equal(readdirSync(path.dirname(f)).length, 1)
})
