// Starts the practice app with every kind of pop-up. Used by the tests.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms))
export async function board() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-win-')), app = path.join(dir, 'Practice Board.app'), id = 'local.practice.board'; mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true })
  writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleName</key><string>Practice Board</string><key>CFBundleExecutable</key><string>PracticeBoard</string><key>CFBundlePackageType</key><string>APPL</string><key>NSHighResolutionCapable</key><true/><key>Practice</key><string>${dir}</string></dict></plist>`)
  execFileSync('swiftc', ['-swift-version', '5', '-suppress-warnings', path.join(here, 'media/popups.swift'), '-o', path.join(app, 'Contents/MacOS/PracticeBoard')]); execFileSync('codesign', ['--force', '-s', '-', app], { stdio: 'ignore' });   const log = path.join(dir, 'log.txt'), said = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(l => ({ at: +l.split(' ')[0], what: l.split(' ').slice(1).join(' ') })) : []
  execFileSync('open', ['-g', app]); for (let i = 0; i < 100 && !said().some(l => l.what === 'started'); i++) await wait(100)
  await wait(500)
  return { name: 'Practice Board', id, show: async (c, ms = 400) => { rmSync(log, { force: true }); appendFileSync(path.join(dir, 'do.txt'), c + '\n'); await wait(ms) }, said, last: () => said().at(-1)?.what, heard: async want => { for (let i = 0; i < 10 && said().at(-1)?.what !== want; i++) await wait(80); return said().at(-1)?.what === want },
    close: () => { try { execFileSync('pkill', ['-f', path.join(app, 'Contents/MacOS/PracticeBoard')]) } catch {} rmSync(dir, { recursive: true, force: true }) } }
}
