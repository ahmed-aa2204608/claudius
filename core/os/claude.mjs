// Finding Claude Code, and ending it for certain. On a Mac it is simply called claude. On Windows its own installer does not
// change the PATH, so it is looked for where that puts it. The one from npm is a .cmd file, which cannot be started without a
// shell, and a shell would read our arguments anew. So the program behind it is started instead.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const MISSING = 'Claude Code was not found on this PC. Install it from https://claude.com/claude-code, open PowerShell, type claude and sign in once.'
// An older Claude Code does not know the options that keep it to our tools. It is never started without them: it has to be updated first.
export const TOO_OLD = /unknown option|argument '[^']*' is invalid/i
export const old = (system = process.platform) => `The Claude Code on this ${system === 'win32' ? 'PC' : 'Mac'} is too old for Claudius. Open ${system === 'win32' ? 'PowerShell' : 'Terminal'}, type claude update and wait until it is done.`
export const knowsUs = help => /--restricted\b/.test(help) && /"manual"|\bmanual\b/.test(help)
// The folders to look in. The variable is called Path on Windows, and a copy of the environment is strict about that. The folder with
// the start links of Store apps is left out: what is called claude.exe there can be the desktop app.
const folders = env => String(env.PATH ?? env[Object.keys(env).find(k => /^path$/i.test(k))] ?? '').split(';').map(d => d.trim().replace(/^"|"$/g, '')).filter(d => d && !/\\Microsoft\\WindowsApps\\?$/i.test(d))
// { file, first, at }: the program, what comes before our own arguments, and the folder where it was found. Null when there is none.
export function claudeCode({ system = process.platform, env = process.env, home = os.homedir(), there = existsSync, read = f => readFileSync(f, 'utf8'), node = process.execPath } = {}) {
  if (system !== 'win32') return { file: 'claude', first: [], at: '' }
  const w = path.win32, dirs = [w.join(home, '.local', 'bin'), ...folders(env)]
  for (const d of dirs) if (w.isAbsolute(d) && there(w.join(d, 'claude.exe'))) return { file: w.join(d, 'claude.exe'), first: [], at: d }
  for (const d of [...dirs, ...(env.APPDATA ? [w.join(env.APPDATA, 'npm')] : [])]) {
    if (!w.isAbsolute(d) || !there(w.join(d, 'claude.cmd'))) continue
    let text; try { text = read(w.join(d, 'claude.cmd')) } catch { continue }
    // npm writes the place of the program into it, seen from its own folder: "%dp0%\node_modules\...\cli.js". Node itself can stand there too.
    for (const [, rest] of text.matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+\.(?:exe|[cm]?js))"/gi)) { const f = w.join(d, rest); if (/(?:^|\\)node\.exe$/i.test(rest) || !there(f)) continue; return /\.exe$/i.test(f) ? { file: f, first: [], at: d } : { file: node, first: [f], at: d } }
  }
  return null
}
// A command that was given, as in tests. A script needs Node in front of it on Windows.
export const startOf = (command, { system = process.platform, node = process.execPath } = {}) => system === 'win32' && /\.[cm]?js$/i.test(command) ? { file: node, first: [command] } : { file: command, first: [] }

// Ends a program together with what it started. On Windows its children would stay behind, and every signal is a hard stop there.
export function endTree(child, how, { system = process.platform, run = spawn } = {}) {
  const plain = () => { try { child.kill(how) } catch {} }
  if (system !== 'win32' || !child.pid) return plain()
  if (child.exitCode !== null || child.signalCode) return        // its number may belong to something else by now
  try { run(path.win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', plain).on('exit', c => { if (c) plain() }) } catch { plain() }
}
