// The practice window: builds it in a temporary folder, opens it, reads what arrived in it, and closes it.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms))
export const NAME = 'Practice Pad'
export function build() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-pad-')), app = path.join(dir, `${NAME}.app`), bin = path.join(app, 'Contents/MacOS'); mkdirSync(bin, { recursive: true })
  execFileSync('swiftc', ['-O', '-swift-version', '5', '-suppress-warnings', path.join(here, 'pad.swift'), '-o', path.join(bin, 'pad')])
  writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>org.example.practicepad</string><key>CFBundleName</key><string>${NAME}</string><key>CFBundleExecutable</key><string>pad</string><key>CFBundlePackageType</key><string>APPL</string><key>NSHighResolutionCapable</key><true/></dict></plist>`)
  execFileSync('codesign', ['-s', '-', '--force', app], { stdio: 'ignore' })
  return { dir, app, remove: () => rmSync(dir, { recursive: true, force: true }) }
}
export async function open(pad, ...how) {
  const log = path.join(pad.dir, `log-${Date.now()}`); execFileSync('open', ['-g', '-n', '-a', pad.app, '--args', log, ...how])
  const all = () => { try { return readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) } catch { return [] } }
  for (let i = 0; i < 60 && !all().length; i++) await wait(100); if (!all().length) throw new Error('The practice window did not open.')
  const pid = Number(execFileSync('pgrep', ['-f', log], { encoding: 'utf8' }).split('\n')[0]); let from = all().length; await wait(400)
  return { pid, all, fresh: () => { const l = all().slice(from); from += l.length; return l }, close: () => { try { process.kill(pid) } catch {} } }
}
