// A throwaway Chrome that stands in for the person's own one in tests. It is
// started ready for a connection, so Chrome does not ask, and has an empty profile.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const wait = ms => new Promise(r => setTimeout(r, ms))
export const spareFolder = () => mkdtempSync(path.join(os.tmpdir(), 'qh-chrome-'))
export async function spareChrome(...pages) {
  const dir = pages[0]?.dir ?? spareFolder(); if (pages[0]?.dir) pages.shift(); process.env.CLAUDIUS_CHROME_DIR = dir
  execFileSync('open', ['-n', '-g', '-a', 'Google Chrome', '--args', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--use-mock-keychain', ...(pages.length ? pages : ['about:blank'])])
  for (let i = 0; i < 100 && !existsSync(path.join(dir, 'DevToolsActivePort')); i++) await wait(100)
  await wait(900)
  return { dir, pid: Number(spawnSync('pgrep', ['-o', '-f', `Google Chrome --user-data-dir=${dir}`], { encoding: 'utf8' }).stdout.trim()), close() { spawnSync('pkill', ['-f', dir]); spawnSync('sleep', ['0.6']); try { rmSync(dir, { recursive: true, force: true }) } catch {} } }
}
