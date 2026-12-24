// Builds Claudius.app with Apple's own tools (Xcode or its command line tools).
// Usage: node build.mjs [--test] [output folder]. Test builds take commands and are never installed.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), test = process.argv.includes('--test')
const out = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) ?? here), app = path.join(out, test ? 'Claudius Test.app' : 'Claudius.app'), inside = path.join(app, 'Contents')
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] }), id = test ? 'local.claudius.test' : 'local.claudius.app'
const value = v => typeof v === 'string' ? `<string>${v}</string>` : v === true ? '<true/>' : `<dict>${Object.entries(v).map(([k, x]) => `<key>${k}</key>${value(x)}`).join('')}</dict>`
const info = { CFBundleIdentifier: id, CFBundleName: 'Claudius', CFBundleDisplayName: 'Claudius', CFBundleExecutable: 'Claudius', CFBundleIconFile: 'Claudius', CFBundlePackageType: 'APPL', CFBundleShortVersionString: '0.13.0', CFBundleVersion: '12',
  LSMinimumSystemVersion: '14.0', LSApplicationCategoryType: 'public.app-category.productivity', NSHighResolutionCapable: true, NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
  NSMicrophoneUsageDescription: 'Claudius listens only while its microphone button is on, to turn what you say into a request.', NSSpeechRecognitionUsageDescription: 'Claudius turns what you say into text. It uses this Mac’s own recognition when your language supports it.' }

rmSync(app, { recursive: true, force: true }); mkdirSync(path.join(inside, 'MacOS'), { recursive: true }); mkdirSync(path.join(inside, 'Resources'))
writeFileSync(path.join(inside, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${value(info)}</plist>\n`)
const icons = path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-icon-')), 'Claudius.iconset'); mkdirSync(icons)
run('swift', path.join(here, 'icon.swift'), icons); run('iconutil', '-c', 'icns', icons, '-o', path.join(inside, 'Resources', 'Claudius.icns')); rmSync(path.dirname(icons), { recursive: true, force: true })
const shim = path.join(mkdtempSync(path.join(os.tmpdir(), 'qh-safe-')), 'Safe.o'); run('clang', '-c', '-fobjc-arc', '-fobjc-arc-exceptions', '-mmacosx-version-min=14.0', path.join(here, 'Safe.m'), '-o', shim)
run('swiftc', shim, '-import-objc-header', path.join(here, 'Safe.h'), '-parse-as-library', '-O', '-swift-version', '5', '-target', `${process.arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macosx14.0`, ...(test ? ['-D', 'TESTING'] : []), path.join(here, 'Claudius.swift'), path.join(here, 'Look.swift'), path.join(here, 'Ear.swift'), '-o', path.join(inside, 'MacOS', 'Claudius'))
run('codesign', '--force', '--sign', '-', '--identifier', id, app); run('codesign', '--verify', '--strict', app)
console.log(app)
