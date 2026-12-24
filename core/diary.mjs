// A short record of what Claudius heard and did, and when, so that a problem can
// be looked up afterwards. It stays on this computer. What was said is written
// down only when it was meant for Claudius; of anything else, only that it was heard.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { home } from './place.mjs'

export class Diary {
  constructor(file = path.join(home, 'diary.log'), most = 3000) {
    this.file = file; try { mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); let old = []; try { old = readFileSync(file, 'utf8').split('\n').filter(Boolean) } catch {} writeFileSync(file, old.slice(-most).map(l => l + '\n').join(''), { mode: 0o600 }) } catch { this.file = null }
  }
  note(what, more = '') { if (this.file) try { appendFileSync(this.file, `${new Date().toLocaleString('sv')}.${String(Date.now() % 1000).padStart(3, '0')} ${what}${more ? ` ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}\n`) } catch {} }
}
