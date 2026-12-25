// Where Claudius keeps its own small files, and how it opens its panel.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { shell } from './os/win.mjs'

const base = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support')
  : process.platform === 'win32' ? process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local') : process.env.XDG_STATE_HOME ?? path.join(os.homedir(), '.local', 'state')
export const home = process.env.CLAUDIUS_HOME ?? path.join(base, 'Claudius')
export const runFile = path.join(home, 'running.json')      // only this user can read it; removed on quit

// Can it work real apps here? On Windows only when the screen driver was put in its place, otherwise it practises.
export const realHere = ({ system = process.platform, root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), there = existsSync } = {}) => system === 'darwin' || system === 'win32' && there(path.join(root, 'driver', 'win', 'cua-driver.exe'))

// On a Mac the bar is its own app, and on Windows the shell program. A second start of that shows the first one. Elsewhere the panel opens in the browser.
export const macApp = process.env.CLAUDIUS_APP ?? path.join(os.homedir(), 'Applications', 'Claudius.app')
export function openPanel(run, browser = false, { system = process.platform, bar = shell(), there = existsSync, start = spawn, link = openLink } = {}) {
  if (system === 'win32' && !browser && there(bar)) { start(bar, [], { stdio: 'ignore', detached: true, cwd: path.dirname(bar) }).on('error', () => link(run)).unref(); return 'bar' }
  if (browser || system !== 'darwin' || !there(macApp)) { link(run); return 'browser' }
  start('open', [macApp], { stdio: 'ignore', detached: true }).on('error', () => link(run)).unref(); return 'bar'
}
// On Windows a program without its folder is looked for in the folder where /claudius was typed first, so it is named in full. And a name
// such as localhost can lead to ::1, where another user of the PC may listen and would get the key, so there the number is used.
export function opener({ port, key }, { system = process.platform, env = process.env } = {}) {
  if (system === 'win32') return [path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [`http://127.0.0.1:${port}/#${key}`]]
  return [system === 'darwin' ? 'open' : 'xdg-open', [`http://localhost:${port}/#${key}`]]
}
export function openLink(run) {
  const [cmd, args] = opener(run)
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}
