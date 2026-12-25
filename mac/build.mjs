// Builds Claudius.app with Apple's own tools (Xcode or its command line tools).
// Usage: node build.mjs [--test] [--again] [output folder]. Test builds take commands and are never installed.
// macOS knows the app, and what it may do, only by the fingerprint of this very build. A new build of the same source is
// another app to it, and it asks for the microphone again. So an app that was made from the same files stays as it is.
// Its version is therefore the one in which this folder last changed.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), test = process.argv.includes('--test')
const out = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) ?? here), app = path.join(out, test ? 'Claudius Test.app' : 'Claudius.app'), inside = path.join(app, 'Contents')
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] }), id = test ? 'local.claudius.test' : 'local.claudius.app'
const value = v => typeof v === 'string' ? `<string>${v}</string>` : v === true ? '<true/>' : `<dict>${Object.entries(v).map(([k, x]) => `<key>${k}</key>${value(x)}`).join('')}</dict>`
const source = createHash('sha256'); for (const f of readdirSync(here, { withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => f.name).sort()) source.update(`${f}\0`).update(readFileSync(path.join(here, f))).update('\0')
const mark = source.digest('hex'), quiet = (cmd, ...args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null } }
if (!process.argv.includes('--again') && quiet('plutil', '-extract', 'ClaudiusSource', 'raw', path.join(inside, 'Info.plist')) === mark && quiet('codesign', '--verify', '--strict', app) !== null) { console.log(app); process.exit(0) }

const version = JSON.parse(readFileSync(path.join(here, '..', 'package.json'), 'utf8')).version, [major, minor, patch] = version.split('.').map(Number)
const info = { ClaudiusSource: mark, CFBundleIdentifier: id, CFBundleName: 'Claudius', CFBundleDisplayName: 'Claudius', CFBundleExecutable: 'Claudius', CFBundleIconFile: 'Claudius', CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: String(major * 1e6 + minor * 1e3 + patch),
  LSMinimumSystemVersion: '14.0', LSApplicationCategoryType: 'public.app-category.productivity', NSHighResolutionCapable: true, NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
  NSMicrophoneUsageDescription: 'Claudius listens only while you hold ⌃⌘ (or ⌥⌘, when dictation is on), or while its microphone button is on. It turns what you say into a request.', NSSpeechRecognitionUsageDescription: 'Claudius turns what you say into text. It uses this Mac’s own recognition when your language supports it.' }

rmSync(app, { recursive: true, force: true }); mkdirSync(path.join(inside, 'MacOS'), { recursive: true }); mkdirSync(path.join(inside, 'Resources'))
writeFileSync(path.join(inside, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${value(info)}</plist>\n`)
const icons = path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-icon-')), 'Claudius.iconset'); mkdirSync(icons)
for (const [name, px] of [16, 32, 128, 256, 512].flatMap(n => [[`${n}x${n}`, n], [`${n}x${n}@2x`, n * 2]])) copyFileSync(path.join(here, `icon-${px}.png`), path.join(icons, `icon_${name}.png`)); copyFileSync(path.join(here, 'asleep.png'), path.join(inside, 'Resources', 'asleep.png'))
run('iconutil', '-c', 'icns', icons, '-o', path.join(inside, 'Resources', 'Claudius.icns')); rmSync(path.dirname(icons), { recursive: true, force: true })
const shim = path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-safe-')), 'Safe.o'); run('clang', '-c', '-fobjc-arc', '-fobjc-arc-exceptions', '-mmacosx-version-min=14.0', path.join(here, 'Safe.m'), '-o', shim)
run('swiftc', shim, '-import-objc-header', path.join(here, 'Safe.h'), '-parse-as-library', '-O', '-swift-version', '5', '-target', `${process.arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macosx14.0`, ...(test ? ['-D', 'TESTING'] : []), path.join(here, 'Claudius.swift'), path.join(here, 'Look.swift'), path.join(here, 'Ear.swift'), path.join(here, 'Dictate.swift'), path.join(here, 'Probe.swift'), '-o', path.join(inside, 'MacOS', 'Claudius'))
run('codesign', '--force', '--sign', '-', '--identifier', id, app); run('codesign', '--verify', '--strict', app)
console.log(app)
