// The Windows installer, in made-up folders and with stand-ins for everything that would touch Windows. Nothing is fetched.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { DRIVER, Setup } from '../core/os/setup.mjs'

const sum = d => createHash('sha256').update(d).digest('hex')
function world(t, { shell = true, dotnet = true, signed = 'Valid|CN="Cua AI, Inc.", O="Cua AI, Inc."', claude = { file: 'c', first: [], at: 'C:\\claude' }, link = true, env = {}, help = '--restricted "manual"' } = {}) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'qh-setup-')); t.after(() => rmSync(base, { recursive: true, force: true }))
  const at = (...p) => path.join(base, ...p), put = (f, text) => { mkdirSync(path.dirname(at(f)), { recursive: true }); writeFileSync(at(f), text) }, did = [], said = []
  for (const f of ['core/a.mjs', 'panel/bar.html', 'start.mjs', 'launch.mjs', 'install.mjs', 'win/Claudius.csproj']) put(`source/${f}`, 'one'); put('source/package.json', '{"version":"1.0.0"}'); put('source/command.md', 'node "${CLAUDE_SKILL_DIR}/app/launch.mjs" start')
  if (shell) put('source/win/app/Claudius.exe', 'bar one')
  const run = (file, args, o = {}) => {
    const name = path.win32.basename(file); did.push([name, ...args].join(' ')); const good = { status: 0, stdout: '', stderr: '' }
    if (args.at(-1) === '--help') return { ...good, stdout: help }
    if (name === 'dotnet') { if (!dotnet) return { error: new Error('ENOENT') }; if (args[0] === 'publish') { const out = args[args.indexOf('-o') + 1]; mkdirSync(out, { recursive: true }); writeFileSync(path.join(out, 'Claudius.exe'), 'built') } return good }
    if (name === 'tar.exe') { const box = path.join(args.at(-1), 'inner'); mkdirSync(box); writeFileSync(path.join(box, 'cua-driver.exe'), 'driver'); writeFileSync(path.join(box, 'part.dll'), 'x'); return good }
    if (name === 'powershell.exe' && o.env.CLAUDIUS_FILE) { assert.ok(existsSync(o.env.CLAUDIUS_FILE)); return { ...good, stdout: `${signed}\r\n` } }
    if (name === 'powershell.exe') { if (link) writeFileSync(o.env.CLAUDIUS_LINK, o.env.CLAUDIUS_EXE); return good }
    return good
  }
  const zip = Buffer.from('a zip'), make = more => new Setup({ from: at('source'), env: { SystemRoot: 'C:\\Windows', ...env }, node: '/node/node.exe', home: at('home'), user: at('user'), local: at('local'), claude: () => claude, patience: 300, run, get: async u => { did.push(u); return { ok: true, arrayBuffer: async () => zip } }, log: m => said.push(m), ...more })
  const kept = DRIVER.x64[1], arm = DRIVER.arm64[1]; DRIVER.x64[1] = DRIVER.arm64[1] = sum(zip); t.after(() => { DRIVER.x64[1] = kept; DRIVER.arm64[1] = arm })
  return { at, put, did, said, make, run, read: f => readFileSync(at(f), 'utf8'), to: f => `local/Programs/Claudius/${f}`, link: at('user', 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Claudius.lnk') }
}

test('a first installation puts everything in its place', async t => {
  const w = world(t); await w.make().install()
  assert.equal(w.read(w.to('win/app/Claudius.exe')), 'bar one'); assert.equal(w.read(w.to('driver/win/part.dll')), 'x'); assert.equal(w.read(w.to('driver/win/cua-driver.sha256')).trim(), sum('driver'))
  const s = JSON.parse(w.read('home/setup.json')); assert.deepEqual(Object.keys(s), ['node', 'launcher', 'path']); assert.equal(s.launcher, w.at(w.to('launch.mjs'))); assert.ok(s.path.startsWith('C:\\claude;')); assert.ok(s.path.includes('C:\\Windows\\System32;'))
  assert.ok(existsSync(w.link)); assert.match(w.said.at(-1), /^Installed\. Open Claudius from the Start menu/); assert.ok(w.read('user/.claude/skills/claudius/SKILL.md').includes('Programs/Claudius/launch.mjs" start'))
  assert.deepEqual(readdirSync(w.at('local/Programs')), ['Claudius']); assert.ok(!existsSync(w.at(w.to('unpack')))); assert.ok(!w.did.some(d => /CurrentVersion\\Run/.test(d)), 'nothing starts at sign-in')
})
test('what was open before an update is open again after it, and nothing else is opened', async t => {
  const w = world(t), opened = [], open = f => opened.push(f), run = (f, args, o) => { if (args.at(-1) === 'stop') rmSync(w.at('home/running.json'), { force: true }); return w.run(f, args, o) }
  await w.make({ open, run }).install(); await w.make({ open, run }).install(); assert.deepEqual(opened, [])
  w.put('home/running.json', JSON.stringify({ pid: process.pid })); await w.make({ open, run }).install(); assert.deepEqual(opened, [w.at(w.to('win/app/Claudius.exe'))]); assert.equal(w.said.at(-1), 'Installed, and Claudius is open again.')
})
test('the driver fits the processor', async t => { const w = world(t, { env: { PROCESSOR_ARCHITECTURE: 'AMD64', PROCESSOR_ARCHITEW6432: 'ARM64' } }); await w.make().install(); assert.ok(w.did.some(d => d.endsWith('windows-arm64.zip'))) })
test('an update closes the old one politely, keeps settings and the driver', async t => {
  const w = world(t); await w.make().install(); w.put('home/settings.json', 'mine'); w.put('source/core/a.mjs', 'two'); w.put(w.to('core/gone.mjs'), 'old'); w.did.length = 0; await w.make().install()
  assert.equal(w.read(w.to('core/a.mjs')), 'two'); assert.ok(!existsSync(w.at(w.to('core/gone.mjs')))); assert.equal(w.read('home/settings.json'), 'mine'); assert.ok(!w.did.some(d => /^https/.test(d)), 'the driver is not fetched twice')
  const quit = w.did.findIndex(d => d === 'Claudius.exe quit'), stop = w.did.findIndex(d => /launch\.mjs stop$/.test(d)); assert.ok(quit >= 0 && stop > quit)
})
test('a driver that was changed is fetched anew', async t => { const w = world(t); await w.make().install(); w.put(w.to('driver/win/cua-driver.exe'), 'other'); w.did.length = 0; await w.make().install(); assert.ok(w.did.some(d => /^https/.test(d))); assert.equal(w.read(w.to('driver/win/cua-driver.exe')), 'driver') })
test('when something fails the old one stays', async t => {
  const w = world(t); await w.make().install(); w.put('source/core/a.mjs', 'two'); const setup = w.read('home/setup.json'), old = () => { assert.equal(w.read(w.to('core/a.mjs')), 'one'); assert.equal(w.read('home/setup.json'), setup); assert.deepEqual(readdirSync(w.at('local/Programs')), ['Claudius']) }
  w.put(w.to('driver/win/cua-driver.exe'), 'other'); const right = DRIVER.x64[1]; DRIVER.x64[1] = 'wrong'; await assert.rejects(w.make().install(), /checksum.*not changed/); old(); DRIVER.x64[1] = right
  await assert.rejects(w.make({ get: async () => ({ ok: false, status: 404 }) }).install(), /could not be fetched: 404.*not changed/); old()
  // It fails after the two have changed places: where setup.json belongs, nothing can be written.
  const s = w.make(); s.setup = w.at('source/package.json/setup.json'); await assert.rejects(s.install(), /old one is back/); old()
})
test('one that does not close is left alone', async t => {
  const w = world(t); await w.make().install(); w.put('home/running.json', JSON.stringify({ pid: process.pid, port: 1, key: 'k' })); w.put('source/core/a.mjs', 'two')
  await assert.rejects(w.make().install(), /still running/); await assert.rejects(w.make().remove(), /still running/); assert.equal(w.read(w.to('core/a.mjs')), 'one')
})
test('an unsigned driver, a missing Claude Code, a missing builder and a foreign folder stop it', async t => {
  for (const [o, why] of [[{ signed: 'NotSigned|' }, /not validly signed \(NotSigned\)/], [{ signed: '' }, /no answer/], [{ claude: null }, /Claude Code was not found on this PC/], [{ shell: false, dotnet: false }, /\.NET SDK is needed/]]) { const w = world(t, o); await assert.rejects(w.make().install(), why); assert.ok(!existsSync(w.at('local/Programs/Claudius'))); assert.ok(!existsSync(w.at('local/Programs/Claudius.new'))); assert.ok(!existsSync(w.at('home/setup.json'))) }
  const w = world(t); w.put(w.to('mine.txt'), 'x'); await assert.rejects(w.make().install(), /something else/); await assert.rejects(w.make().remove(), /not put there/); assert.equal(w.read(w.to('mine.txt')), 'x')
})
test('without a finished bar it is built', async t => { const w = world(t, { shell: false }); await w.make().install(); assert.equal(w.read(w.to('win/app/Claudius.exe')), 'built') })
test('without the entry in the Start menu it says where it is', async t => { const w = world(t, { link: false }); await w.make().install(); assert.match(w.said.at(-1), /could not be made/) })
test('removing takes everything but the settings', async t => {
  const w = world(t); await w.make().install(); w.put('home/settings.json', 'mine'); await w.make().remove()
  for (const f of [w.at('local/Programs/Claudius'), w.at('home/setup.json'), w.link, w.at('user/.claude/skills/claudius')]) assert.ok(!existsSync(f), f); assert.equal(w.read('home/settings.json'), 'mine')
})

test('a Claude Code that is too old is named before anything is changed', async t => {
  const w = world(t, { help: '(choices: "acceptEdits", "default")' }); await assert.rejects(w.make().install(), /too old for Claudius.*claude update.*Nothing was changed/); assert.equal(existsSync(w.to('')), false)
})
