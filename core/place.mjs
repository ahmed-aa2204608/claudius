// Where Claudius keeps its own small files, and how it opens its panel.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support')
  : process.platform === 'win32' ? process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local') : process.env.XDG_STATE_HOME ?? path.join(os.homedir(), '.local', 'state')
export const home = process.env.CLAUDIUS_HOME ?? path.join(base, 'Claudius')
export const runFile = path.join(home, 'running.json')      // only this user can read it; removed on quit

// On a Mac the bar is its own app. Elsewhere the panel opens in the browser.
export const macApp = process.env.CLAUDIUS_APP ?? path.join(os.homedir(), 'Applications', 'Claudius.app')
export function openPanel(run, browser = false) {
  if (browser || process.platform !== 'darwin' || !existsSync(macApp)) { openLink(run); return 'browser' }
  spawn('open', [macApp], { stdio: 'ignore', detached: true }).on('error', () => openLink(run)).unref(); return 'bar'
}
export function openLink({ port, key }) {
  const link = `http://localhost:${port}/#${key}`
  const [cmd, args] = process.platform === 'darwin' ? ['open', [link]] : process.platform === 'win32' ? ['explorer', [link]] : ['xdg-open', [link]]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}
