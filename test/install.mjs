// Installs Claudius into a made-up home, twice. The bar must be built only once, because macOS takes a new build for
// another app and asks for the microphone again. Nothing is opened, and an installed Claudius is not touched. macOS only.
import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-install-'))), from = path.join(base, 'source'), app = path.join(base, 'Applications', 'Claudius.app'), home = path.join(base, 'home'), checks = []
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }, real = path.join(os.homedir(), 'Applications', 'Claudius.app', 'Contents', 'Info.plist'), stamp = f => existsSync(f) ? statSync(f).mtimeMs : 0, before = stamp(real)
const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CLAUDIUS_HOME: home, CLAUDIUS_APP: app, CLAUDIUS_PORT: '4891', QUICKHAND_HOME: path.join(base, 'none'), QUICKHAND_APP: path.join(base, 'None.app') }
const install = (...a) => { const t = Date.now(), r = spawnSync(process.execPath, [path.join(from, 'install.mjs'), ...a], { env, encoding: 'utf8' }); return { said: (r.stdout + r.stderr).trim(), ms: Date.now() - t } }
const print = () => /CDHash=(\w+)/.exec(spawnSync('codesign', ['-dvvv', app], { encoding: 'utf8' }).stderr)?.[1], plist = k => spawnSync('plutil', ['-extract', k, 'raw', path.join(app, 'Contents', 'Info.plist')], { encoding: 'utf8' }).stdout.trim()
try {
  for (const f of ['core', 'panel', 'driver', 'mac', 'start.mjs', 'launch.mjs', 'install.mjs', 'command.md', 'package.json']) cpSync(path.join(src, f), path.join(from, f), { recursive: true, verbatimSymlinks: true, preserveTimestamps: true })
  const one = install(), first = print(), made = stamp(path.join(app, 'Contents', 'MacOS', 'Claudius')), v = JSON.parse(readFileSync(path.join(src, 'package.json'), 'utf8')).version
  ok('installs and builds the bar', first && /^Installed\. Open Claudius/m.test(one.said), `${one.ms} ms ${one.said.slice(-200)}`); ok('with the right version', plist('CFBundleShortVersionString') === v, plist('CFBundleShortVersionString'))
  const two = install(); ok('a second time it stays the same app', print() === first && stamp(path.join(app, 'Contents', 'MacOS', 'Claudius')) === made && /^Installed\. Open Claudius/m.test(two.said), `${two.ms} ms`)
  writeFileSync(path.join(from, 'package.json'), JSON.stringify({ ...JSON.parse(readFileSync(path.join(from, 'package.json'), 'utf8')), version: '9.9.9' })); appendFileSync(path.join(from, 'panel', 'bar.css'), '\n'); install(); ok('also when only other parts changed', print() === first && JSON.parse(readFileSync(path.join(base, 'claude/skills/claudius/.claudius-install.json'), 'utf8')).version === '9.9.9')
  appendFileSync(path.join(from, 'mac', 'Look.swift'), '\nlet changedForTheTest = 1\n'); install(); const next = print(); ok('a change of its own source builds it again', next && next !== first && plist('CFBundleShortVersionString') === '9.9.9')
  appendFileSync(path.join(app, 'Contents', 'MacOS', 'Claudius'), 'x'); install(); ok('so does a damaged app', print() && spawnSync('codesign', ['--verify', '--strict', app]).status === 0)
  install('--remove'); ok('and it can be removed', !existsSync(app) && !existsSync(path.join(base, 'claude/skills/claudius')))
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
ok('the installed Claudius was not touched', stamp(real) === before); rmSync(base, { recursive: true, force: true }); console.log(`install: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
