// A short record of what Claudius heard and did, and when, so that a problem can
// be looked up afterwards. It stays on this computer. What was said is not in
// here: only that something was said, and when. The words are in core/past.mjs.
import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { home } from './place.mjs'
import { save } from './store.mjs'

export class Diary {
  constructor(file = path.join(home, 'diary.log'), most = 3000) {
    this.file = file; try { let old = []; try { old = readFileSync(file, 'utf8').split('\n').filter(Boolean) } catch {} save(file, old.slice(-most).map(l => l + '\n').join('')) } catch { this.file = null }
  }
  // Earlier versions wrote down the requests as well. When the person deletes what was said, those go too.
  forget() { if (!this.file) return; let all = ''; try { all = readFileSync(this.file, 'utf8') } catch { return } let mine = false; save(this.file, all.split('\n').filter(l => { const m = /^\d{4}-\d\d-\d\d \S+ (\S+)/.exec(l); if (m) mine = ['told', 'steered'].includes(m[1]); return l && m && !mine }).map(l => l + '\n').join('')) }
  note(what, more = '') { if (this.file) try { appendFileSync(this.file, `${new Date().toLocaleString('sv')}.${String(Date.now() % 1000).padStart(3, '0')} ${what}${more ? ` ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}\n`) } catch {} }
}
