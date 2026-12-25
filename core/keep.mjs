// The way back. Before a file of the person is changed, its old version is put aside in Claudius' own folder, where only this
// user can read it. It stays there for 30 days, 1 GB at most, and one word brings it back.
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { accessSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { helper } from './os/win.mjs'
import { home } from './place.mjs'
import { load, save } from './store.mjs'
import { say } from './xml.mjs'

const DAY = 864e5, SWAP = fileURLToPath(new URL('./swapfile.js', import.meta.url)), sum = b => createHash('sha256').update(b).digest('hex')
export const markOf = at => { const s = lstatSync(at); return `${s.ino}/${s.mtimeMs}/${s.size}` }
export class Keep {
  constructor({ dir = path.join(home, 'before'), days = 30, room = 1024 ** 3, system = process.platform, windows = helper } = {}) { Object.assign(this, { dir, days, room, system, windows }) }
  // The versions that are there, newest first.
  get all() { let l = []; try { l = readdirSync(this.dir) } catch { return [] } return l.map(n => ({ id: n, ...load(path.join(this.dir, n, 'about.json'), null) })).filter(x => x.at && x.when).sort((a, b) => b.when - a.when || (b.id < a.id ? -1 : 1)) }
  #tidy() { let sum = 0; for (const x of this.all) { const f = path.join(this.dir, x.id, 'old'); let n = 0; try { n = statSync(f).size } catch {} sum += n; if (Date.now() - x.when > this.days * DAY || sum > this.room) rmSync(path.join(this.dir, x.id), { recursive: true, force: true }) } }

  // bytes: the new version. mark: the file as it was when it was read; if somebody else changed it meanwhile, nothing is written.
  // One after the other: between the look at the file and the new version in its place nobody else may come.
  async put(at, bytes, more = {}) { const before = this.lane, mine = (async () => { try { await before } catch {} return await this.#put(at, bytes, more) })(); this.lane = mine; return await mine }
  async #put(at, bytes, { mark, what = '' } = {}) {
    if (mark && markOf(at) !== mark) throw say('Somebody changed the file in the meantime, so nothing was written. Start again from what is in it now.')
    try { accessSync(at, constants.W_OK) } catch { throw say(this.system === 'win32' ? 'The file is locked against changes. The user can unlock it in File Explorer: right-click, Properties, Read-only. Or send it again with copy: true.' : 'The file is locked against changes. The user can unlock it in Finder: File, Get Info, Locked. Or send it again with copy: true.') }
    const old = readFileSync(at), id = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`, box = path.join(this.dir, id); mkdirSync(box, { recursive: true, mode: 0o700 }); copyFileSync(at, path.join(box, 'old'), constants.COPYFILE_FICLONE); if (sum(readFileSync(path.join(box, 'old'))) !== sum(old)) { rmSync(box, { recursive: true, force: true }); throw say('The old version could not be kept, so nothing was written.') }
    save(path.join(box, 'about.json'), { at, name: path.basename(at), when: Date.now(), what: String(what).slice(0, 300), now: sum(bytes) })
    try { await this.#swap(at, bytes); if (sum(readFileSync(at)) !== sum(bytes)) throw new Error('differs') } catch (e) { try { if (!existsSync(at) || ![sum(old), sum(bytes)].includes(sum(readFileSync(at)))) copyFileSync(path.join(box, 'old'), at) } catch {} let as = null; try { as = sum(readFileSync(at)) } catch {} if (as !== sum(old)) throw say(`The new version could not be put in place, and the file is not as it was. Its old version is safe here: ${path.join(box, 'old')}`); rmSync(box, { recursive: true, force: true }); throw e.say ? e : say(`The new version could not be put in place${e.message ? ` (${e.message.slice(0, 120)})` : ''}. The file is as it was.`) }
    this.#tidy(); return id
  }
  async #swap(at, bytes) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-new-')), from = path.join(dir, path.basename(at)); try { writeFileSync(from, bytes, { mode: 0o600 })
      if (this.system === 'win32' && this.windows.there()) return await this.#replace(at, bytes)
      if (this.system === 'darwin') { const r = await new Promise(ok => execFile('/usr/bin/osascript', ['-l', 'JavaScript', SWAP, at, from], { timeout: 60000 }, (e, out) => ok(e ? 'failed' : String(out).trim()))); if (r !== 'ok') throw new Error(r) }
      else { const near = `${at}.${randomBytes(4).toString('hex')}.new`; try { writeFileSync(near, bytes, { mode: statSync(at).mode & 0o777 }); renameSync(near, at) } catch (e) { rmSync(near, { force: true }); throw e } }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
  // Windows changes the two files in one move, and the rights stay (ReplaceFile). The new one has to lie on the same disk for that, so it
  // stands beside the old one for a moment. When no answer comes, the file itself tells whether it was done; it is never tried twice.
  async #replace(at, bytes) {
    const near = `${at}.${randomBytes(4).toString('hex')}.new`; try { writeFileSync(near, bytes, { flag: 'wx' }); const r = await this.windows.ask('replace', { at, from: near }, 30000); if (r?.ok) return; let now = null; try { now = readFileSync(at) } catch {} if (!now?.equals(bytes)) throw new Error(String(r?.why ?? 'Windows did not do it')) } finally { rmSync(near, { force: true }) }
  }
  // Brings the last old version of a file back. When the file was changed by somebody else since, the old one is put beside it.
  async undo(at) {
    let x = this.all.find(x => x.at === at && !x.done)
    // It was renamed or put elsewhere since: then the same content tells which one it was, and nothing stands in the old place any more.
    if (!x && existsSync(at)) { const now = sum(readFileSync(at)); x = this.all.find(x => !x.done && x.now === now && path.extname(x.at).toLowerCase() === path.extname(at).toLowerCase() && !existsSync(x.at)) } if (!x) return null; const f = path.join(this.dir, x.id, 'old'), old = readFileSync(f), done = () => { const { id, ...about } = x; save(path.join(this.dir, id, 'about.json'), { ...about, done: true }) }
    if (existsSync(at) && sum(readFileSync(at)) === x.now) { const id = await this.put(at, old, { what: 'undo' }); const o = path.join(this.dir, id, 'about.json'); save(o, { ...load(o, {}), done: true }); done(); return { at, what: x.what, when: x.when } }
    const to = beside(at, 'before'); writeFileSync(to, old, { flag: 'wx' }); done(); return { at: to, beside: true, what: x.what, when: x.when }
  }
}
// A free name next to a file, or in a folder: “Report (changed).docx”, “Report (changed 2).docx”.
export function beside(at, word) { const e = path.extname(at), b = at.slice(0, at.length - e.length); for (let i = 1; ; i++) { const f = `${b} (${word}${i > 1 ? ` ${i}` : ''})${e}`; if (!existsSync(f)) return f } }
export function free(folder, name) { const e = path.extname(name), b = path.basename(name, e); for (let i = 1; ; i++) { const f = path.join(folder, `${b}${i > 1 ? ` ${i}` : ''}${e}`); if (!existsSync(f)) return f } }
