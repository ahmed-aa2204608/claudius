// A short record of what Claudius heard and did, and when, so that a problem can
// be looked up afterwards. It stays on this computer. What was said is written
// down only when it was meant for Claudius; of anything else, only that it was heard.
import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { home } from './place.mjs'
import { save } from './store.mjs'

export class Diary {
  constructor(file = path.join(home, 'diary.log'), most = 3000) {
    this.file = file; try { let old = []; try { old = readFileSync(file, 'utf8').split('\n').filter(Boolean) } catch {} save(file, old.slice(-most).map(l => l + '\n').join('')) } catch { this.file = null }
  }
  note(what, more = '') { if (this.file) try { appendFileSync(this.file, `${new Date().toLocaleString('sv')}.${String(Date.now() % 1000).padStart(3, '0')} ${what}${more ? ` ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}\n`) } catch {} }
}
