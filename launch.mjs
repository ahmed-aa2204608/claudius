// Starts, reopens or stops Claudius. This is what the /claudius command runs.
// It starts the app on its own, so it keeps running after the command ends.
import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sweep } from './core/driver.mjs'
import { home, openPanel, realHere, runFile } from './core/place.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms)), here = path.dirname(fileURLToPath(import.meta.url))
const [what = 'start', ...flags] = process.argv.slice(2)
const read = () => { try { return JSON.parse(readFileSync(runFile, 'utf8')) } catch { return null } }
const ask = (run, where, method = 'GET', body) => fetch(`http://127.0.0.1:${run.port}${where}`, { method, body, headers: { 'x-claudius-key': run.key }, signal: AbortSignal.timeout(4000) }).catch(() => null)
// Only counts as running if the app itself answers with the right key.
async function running() {
  const run = read(); if (!run) return null
  const r = await ask(run, '/status'); if (r?.ok) return { ...run, ...await r.json() }
  if (!alive(run.pid)) rmSync(runFile, { force: true })
  return null
}
const free = port => new Promise(r => { const s = net.createServer().once('error', () => r(false)).listen(port, '127.0.0.1', () => s.close(() => r(true))) })
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
async function stop(run) { await ask(run, '/quit', 'POST'); for (let i = 0; i < 70 && alive(run.pid); i++) await wait(100); return !alive(run.pid) }     // wait until its port is free again

// Settings that belong to the Claude Code session this was typed in. Claudius
// has its own Claude session, which must keep working after that one ends.
function ownEnvironment() {
  const env = { ...process.env }
  if (!env.CLAUDECODE) return env
  for (const k of Object.keys(env)) if (/^(CLAUDE|MCP_)/.test(k) && !/^CLAUDE_(CONFIG_DIR$|CODE_(USE_|SKIP_|GIT_BASH|API_KEY_HELPER))/.test(k)) delete env[k]
  if (env.ANTHROPIC_BASE_URL === 'https://api.anthropic.com') delete env.ANTHROPIC_BASE_URL
  return env
}

const show = run => flags.includes('--no-open') ? null : openPanel(run, flags.includes('--browser'))
async function start() {
  let run = await running()
  if (run?.state === 'closed') { await stop(run); run = null }     // its Claude session ended, so begin again
  if (run) return { run, was: 'open', where: show(run) }
  let port = Number(process.env.CLAUDIUS_PORT ?? 4767); for (let i = 0; i < 20 && !await free(port); i++) port++
  mkdirSync(home, { recursive: true, mode: 0o700 })
  const practice = flags.includes('--practice') || !realHere(), log = path.join(home, 'claudius.log'), out = openSync(log, 'w', 0o600)
  const child = spawn(process.execPath, [path.join(here, 'start.mjs'), '--quiet', '--no-open', ...(practice ? ['--practice'] : [])],
    { cwd: here, detached: true, windowsHide: true, stdio: ['ignore', out, out], env: { ...ownEnvironment(), CLAUDIUS_PORT: String(port) } })
  let ended = null; child.on('exit', c => ended = c ?? 1).on('error', e => ended = e.message); child.unref(); closeSync(out)
  for (let i = 0; i < 200 && ended === null; i++) { await wait(100); run = await running(); if (run?.pid === child.pid) return { run, was: 'started', where: show(run) } }
  throw new Error(`Claudius did not start. ${readFileSync(log, 'utf8').trim().split('\n').slice(-3).join(' ') || 'No reason was given.'}`)
}

try {
  if (what === 'stop') { const run = await running(), left = run ? 0 : sweep(); console.log(!run ? left ? 'Claudius was not running, but part of it was left over. That is closed now.' : 'Claudius was not running.' : await stop(run) ? 'Claudius is closed.' : 'Claudius did not close.') }
  else if (what === 'status') { const run = await running(); console.log(run ? `Claudius is running (${run.state}${run.practice ? ', practice mode' : ''}).` : 'Claudius is not running.') }
  else if (what === 'start') {
    let first = ''; if (flags.includes('--say')) for await (const c of process.stdin) first += c
    const { run, was, where } = await start(), place = { bar: ' Its bar is at the top of the screen.', browser: ' Its panel opened in the browser.' }[where] ?? ''
    console.log(`Claudius ${was === 'open' ? 'was already running' : 'is running'}.${place}`)
    if (run.practice) console.log(realHere() ? 'It is in practice mode, so it cannot touch real apps.' : process.platform === 'win32' ? 'The screen driver is missing, so it opened in practice mode and cannot touch real apps. Run the installer again: node install.mjs' : 'Real app and website control only works on macOS so far, so it opened in practice mode.')
    else if (!run.permissions.control || !run.permissions.see) console.log(process.platform === 'win32' ? 'Claudius cannot see or press anything in apps yet. Close it and start it again.' : 'macOS permission is still needed. Claudius has an "Ask macOS" button for it.')
    if (first.trim()) { const r = await ask(run, '/tell', 'POST', JSON.stringify({ text: first.trim().slice(0, 4000) })); console.log(r?.ok ? 'Your first request was sent.' : 'Your first request could not be sent. Type it in Claudius.') }
  } else { console.log('Use start, stop or status.'); process.exitCode = 1 }
} catch (e) { console.log(e.message); process.exitCode = 1 }
