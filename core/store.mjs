// Keeps Claudius's own small files. Each is written beside the old one first and then takes its place in one move, so
// that a crash in the middle never leaves half a file. Only this user can read them.
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// A file that is a link, for example into a synced folder, stays one: what it leads to is written.
const real = file => { try { return realpathSync(file) } catch { try { return path.resolve(path.dirname(file), readlinkSync(file)) } catch { return file } } }
export function save(file, what) {
  file = real(file); mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const fresh = `${file}.${randomBytes(4).toString('hex')}.new`
  try { writeFileSync(fresh, typeof what === 'string' ? what : JSON.stringify(what, null, 1), { mode: 0o600 }); renameSync(fresh, file) } catch (e) { rmSync(fresh, { force: true }); throw e }
}
// What is kept there, or something else when there is nothing yet or the file is damaged.
export function load(file, otherwise = null) { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return otherwise } }
