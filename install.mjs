// Adds the /claudius command to Claude Code for this user, with its own copy
// of the app. On a Mac it also builds the bar and puts Claudius in this user's
// Applications folder. On Windows it puts the whole app into this user's Programs folder. Run again to update. Use --remove to take it all away.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { home, macApp } from './core/place.mjs'
import { save } from './core/store.mjs'

const from = path.dirname(fileURLToPath(import.meta.url))
if (process.platform === 'win32') {        // a way of its own, see core/os/setup.mjs
  const { Setup } = await import('./core/os/setup.mjs'), away = process.argv.slice(2).some(a => /^(?:--)?remove$/.test(a)), setup = new Setup({ from }); process.chdir(os.homedir())        // the folder it stands in could not be moved
  try { await (away ? setup.remove() : setup.install()); process.exit(0) } catch (e) { console.error(e.message); process.exit(1) }
}
const to = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'skills', 'claudius')
const mark = path.join(to, '.claudius-install.json'), app = path.join(to, 'app'), fresh = path.join(to, 'app.new')
// The same app under its earlier name. Its settings come along, and it makes room once this one is in place.
const was = { home: process.env.QUICKHAND_HOME ?? path.join(path.dirname(home), 'Quickhand'), app: process.env.QUICKHAND_APP ?? path.join(path.dirname(macApp), 'Quickhand.app'), skill: path.join(path.dirname(to), 'quickhand') }
const fail = m => { console.error(m); process.exit(1) }

if (existsSync(to) && !existsSync(mark)) fail(`There is already something else at ${to}. Nothing was changed.`)
if (path.resolve(from) === path.resolve(app)) { if (!process.argv.includes('--remove')) fail('Run the installer from the source folder, not from the installed copy.') }
if (existsSync(path.join(app, 'launch.mjs'))) spawnSync(process.execPath, [path.join(app, 'launch.mjs'), 'stop'], { stdio: 'inherit' })     // close a running copy first
const mac = process.platform === 'darwin', which = c => (process.env.PATH ?? '').split(path.delimiter).filter(d => !d.includes('rm-guard')).map(d => path.join(d, c)).find(existsSync)
const isApp = (where, id) => { try { return execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', path.join(where, 'Contents', 'Info.plist')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === id } catch { return false } }, ours = () => isApp(macApp, 'local.claudius.app')
if (mac && existsSync(macApp) && !ours()) fail(`There is already a different app at ${macApp}. Nothing was changed.`)
if (mac && existsSync(macApp)) spawnSync('pkill', ['-f', path.join(macApp, 'Contents', 'MacOS', 'Claudius')])
if (process.argv.includes('--remove')) {
  if (mac && ours()) rmSync(macApp, { recursive: true, force: true })
  rmSync(to, { recursive: true, force: true }); rmSync(path.join(home, 'app.json'), { force: true }); console.log('Claudius and the /claudius command were removed.'); process.exit(0)
}

if (existsSync(path.join(was.skill, 'app', 'launch.mjs'))) spawnSync(process.execPath, [path.join(was.skill, 'app', 'launch.mjs'), 'stop'], { stdio: 'ignore' })
mkdirSync(home, { recursive: true, mode: 0o700 }); for (const f of ['settings.json', 'programs.json', 'diary.log']) if (existsSync(path.join(was.home, f)) && !existsSync(path.join(home, f))) cpSync(path.join(was.home, f), path.join(home, f), { preserveTimestamps: true })
mkdirSync(to, { recursive: true }); rmSync(fresh, { recursive: true, force: true }); mkdirSync(fresh)
for (const item of ['core', 'panel', 'driver', 'start.mjs', 'launch.mjs', 'install.mjs', 'package.json']) cpSync(path.join(from, item), path.join(fresh, item), { recursive: true, verbatimSymlinks: true, preserveTimestamps: true })
if (process.platform === 'darwin') try { execFileSync('codesign', ['--verify', '--deep', '--strict', path.join(fresh, 'driver', 'CuaDriver.app')]) } catch { rmSync(fresh, { recursive: true, force: true }); fail('The screen driver was damaged while copying. Nothing was installed.') }
rmSync(app, { recursive: true, force: true }); renameSync(fresh, app)
writeFileSync(path.join(to, 'SKILL.md'), readFileSync(path.join(from, 'command.md')))
writeFileSync(mark, JSON.stringify({ installed: new Date().toISOString(), version: JSON.parse(readFileSync(path.join(from, 'package.json'))).version }))
const makeRoom = () => {
  if (mac && isApp(was.app, 'local.quickhand.app')) { spawnSync('pkill', ['-f', path.join(was.app, 'Contents', 'MacOS', 'Quickhand')]); rmSync(was.app, { recursive: true, force: true }) }
  if (existsSync(path.join(was.skill, '.quickhand-install.json'))) rmSync(was.skill, { recursive: true, force: true })
}
if (!mac) { makeRoom(); console.log('Installed. Type /claudius in Claude Code.'); process.exit(0) }

// The bar: built here, on this Mac, so nothing has to be downloaded. One that was made from the same source stays (see mac/build.mjs).
const node = which('node') ?? process.execPath, claude = which('claude'); if (!claude) fail('Claude Code was not found, so the app could not be set up.')
mkdirSync(home, { recursive: true, mode: 0o700 })
const search = [...new Set([path.dirname(claude), path.dirname(node), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(':')
save(path.join(home, 'app.json'), { node, launcher: path.join(app, 'launch.mjs'), path: search })
try {
  mkdirSync(path.dirname(macApp), { recursive: true })
  execFileSync(process.execPath, [path.join(from, 'mac', 'build.mjs'), path.dirname(macApp)], { stdio: ['ignore', 'ignore', 'pipe'] })
  makeRoom()
  console.log('Installed. Open Claudius from Applications or Spotlight, or type /claudius in Claude Code.')
} catch (e) { console.log(`The /claudius command is installed, but the bar could not be built, so it will use the browser panel. ${String(e.stderr ?? e.message).trim().split('\n').slice(-3).join(' ')}`) }
