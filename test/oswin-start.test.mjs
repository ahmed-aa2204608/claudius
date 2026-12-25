// Starting on Windows, tried with stand-ins: where Claude Code is, what holds it, and which panel opens.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { MISSING, claudeCode, endTree, knowsUs, old, startOf } from '../core/os/claude.mjs'
import { openPanel, realHere } from '../core/place.mjs'
import { LiveSession } from '../core/session.mjs'

const home = 'C:\\Users\\Test', look = (files, env = {}, text = '') => claudeCode({ system: 'win32', env, home, there: f => files.includes(f), read: () => text, node: 'N' })
test('Claude Code is found where its installer puts it, then on the PATH', () => {
  const own = `${home}\\.local\\bin\\claude.exe`, other = 'D:\\tools\\claude.exe'
  assert.equal(look([own, other], { Path: 'D:\\tools' }).file, own); assert.equal(look([other], { Path: 'C:\\x;"D:\\tools"' }).file, other)
  assert.equal(look([other], { Path: '.;tools' }), null); assert.equal(look([`${home}\\AppData\\Local\\Microsoft\\WindowsApps\\claude.exe`], { PATH: `${home}\\AppData\\Local\\Microsoft\\WindowsApps` }), null)
  assert.deepEqual(claudeCode({ system: 'darwin' }), { file: 'claude', first: [], at: '' })
})
test('behind the .cmd of npm the program itself is started', () => {
  const dir = 'C:\\npm', cmd = `${dir}\\claude.cmd`, js = `${dir}\\node_modules\\@anthropic-ai\\claude-code\\cli.js`, exe = `${dir}\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe`
  const shim = f => `@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n)\r\nendLocal & "%_prog%"  "%dp0%\\${f.slice(dir.length + 1)}" %*\r\n`
  assert.deepEqual(look([cmd, js, `${dir}\\node.exe`], { PATH: dir }, shim(js)), { file: 'N', first: [js], at: dir }); assert.deepEqual(look([cmd, exe], { PATH: dir }, shim(exe)), { file: exe, first: [], at: dir })
  assert.equal(look([cmd], { PATH: dir }, shim(js)), null, 'a leftover without its program'); assert.deepEqual(startOf('C:\\a.mjs', { system: 'win32', node: 'N' }), { file: 'N', first: ['C:\\a.mjs'] })
})
test('the Claude that runs is held by the helper, and let go when it ends', async () => {
  const did = [], windows = { keep: (...a) => did.push(a), forget: n => did.push(n) }
  const s = new LiveSession({ system: 'win32', windows, find: () => ({ file: process.execPath, first: ['-e', 'process.stdin.resume()', '--'] }) }); s.start(); const { pid } = s.child, over = new Promise(r => s.once('closed', r))
  assert.deepEqual(did, [[`claude ${pid}`, 'hold', { pid, children: true }]]); s.close(); await over; assert.equal(did[1], `claude ${pid}`)
})
test('a missing Claude Code is said, and nothing falls over', async () => {
  const s = new LiveSession({ system: 'win32', find: () => null }), said = new Promise(r => s.once('problem', r)); s.start(); s.say('hello'); assert.equal(await said, MISSING); assert.equal(s.alive, false); s.close()
})
test('on Windows a program ends with all that it started', () => {
  const did = [], run = (f, a) => { did.push([path.win32.basename(f), ...a].join(' ')); return new EventEmitter() }, child = { pid: 7, exitCode: null, kill: h => did.push(h) }
  endTree(child, 'SIGKILL', { system: 'win32', run }); endTree({ ...child, exitCode: 0 }, 'SIGKILL', { system: 'win32', run }); endTree(child, 'SIGTERM', { system: 'darwin', run }); assert.deepEqual(did, ['taskkill.exe /PID 7 /T /F', 'SIGTERM'])
})
test('real work needs the driver, and the bar is the shell program', () => {
  assert.ok(realHere({ system: 'darwin' })); assert.ok(!realHere({ system: 'linux', there: () => true })); assert.ok(realHere({ system: 'win32', root: 'r', there: f => f === path.join('r', 'driver', 'win', 'cua-driver.exe') })); assert.ok(!realHere({ system: 'win32', there: () => false }))
  const did = [], child = Object.assign(new EventEmitter(), { unref() {} }), o = { system: 'win32', bar: 'B', there: () => true, start: f => { did.push(f); return child }, link: () => did.push('link') }
  assert.equal(openPanel({}, false, o), 'bar'); child.emit('error'); assert.equal(openPanel({}, true, o), 'browser'); assert.equal(openPanel({}, false, { ...o, there: () => false }), 'browser'); assert.deepEqual(did, ['B', 'link', 'link', 'link'])
})

test('a Claude Code that does not know our options is named as too old, once, and is not started without them', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-old-')), file = path.join(dir, 'old.mjs'); writeFileSync(file, "process.stderr.write(\"error: unknown option '--restricted'\\n\"); process.exitCode = 1\n")
  const make = body => { if (body) writeFileSync(file, body); return new LiveSession({ command: process.execPath, find: () => ({ file: process.execPath, first: [file] }), systemPrompt: '', mcpConfig: {} }) }
  const run = async body => { const s = make(body); s.command = 'claude'; const got = []; s.on('problem', p => got.push(['problem', p])); s.on('closed', (c, last) => got.push(['closed', c, last])); s.start(); for (let i = 0; i < 100 && !got.length; i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 450)); return got }
  assert.deepEqual(await run(), [['problem', old()]]); assert.deepEqual(await run("process.stderr.write(\"error: option '--permission-mode <mode>' argument 'manual' is invalid. Allowed choices are plan.\\n\"); process.exitCode = 1\n"), [['problem', old()]])
  assert.deepEqual(await run("process.stderr.write('something else'); process.exitCode = 3\n"), [['closed', 3, 'something else']])
  assert.deepEqual(await run("console.log(JSON.stringify({ type: 'system' })); process.stderr.write('unknown option in a tool'); process.exitCode = 1\n"), [['closed', 1, 'unknown option in a tool']]); rmSync(dir, { recursive: true, force: true })
  assert.match(old('win32'), /PowerShell/); assert.match(old('darwin'), /Terminal/)
  assert.ok(knowsUs('--restricted  x (choices: "acceptEdits", "manual")')); assert.ok(!knowsUs('(choices: "acceptEdits", "default")')); assert.ok(!knowsUs(''))
})

test('a file that is no program is reported like one that is missing, and nothing private stays behind', async () => {
  const s = new LiveSession({ find: () => ({ file: 'bad\0name', first: [] }), systemPrompt: 'private', mcpConfig: {} }), told = new Promise(r => s.once('problem', r)); assert.doesNotThrow(() => s.start()); assert.ok(await told); assert.equal(s.alive, false); assert.equal(existsSync(s.dir), false)
})
