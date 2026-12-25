// Talking to Excel, PowerPoint and Word themselves, for a file that is open there: save it, close its window, and open it again after
// the change. macOS asks the person once for each program whether Claudius may do that. Claudius never brings that question up by
// itself: this way is off until it is switched on, and then it first looks, without asking, whether the permission is there.
// On Windows this way does not exist yet: there the document is closed first, and then the file itself is changed (see CLOSE).
import { execFile } from 'node:child_process'
import { say } from './xml.mjs'

export const CLOSE = 'On Windows Claudius cannot speak with Word, Excel or PowerPoint about an open document yet. What works: the document is closed there, and then Claudius changes the file itself.'
const APPS = { 'Microsoft Excel': ['com.microsoft.Excel', 'workbooks'], 'Microsoft PowerPoint': ['com.microsoft.Powerpoint', 'presentations'], 'Microsoft Word': ['com.microsoft.Word', 'documents'] }
// 0: allowed. -1743: turned down. -1744: the person was not asked yet. -600: the program does not run.
const MAY = `ObjC.import('Foundation'); ObjC.import('CoreServices'); ObjC.bindFunction('AEDeterminePermissionToAutomateTarget', ['int', ['void *', 'unsigned int', 'unsigned int', 'bool']]); function run([id]) { const d = $.NSAppleEventDescriptor.descriptorWithBundleIdentifier(id); return String($.AEDeterminePermissionToAutomateTarget(d.aeDesc, 0x2a2a2a2a, 0x2a2a2a2a, false)) }`
// Older programs write places as Disk:Users:name:file.
const TALK = `function run([app, list, at, what]) { const A = Application(app), last = at.split('/').pop().normalize('NFC'), docs = A[list](), tidy = s => { s = String(s).normalize('NFC'); return s.includes('/') ? s : '/' + s.split(':').slice(1).join('/') }, hit = docs.filter(d => { try { const f = tidy(d.fullName()); return f === at.normalize('NFC') || f.split('/').pop() === last && at.normalize('NFC').endsWith(f) } catch (e) { return false } }); if (hit.length !== 1) return JSON.stringify({ found: hit.length }); const d = hit[0], saved = !!d.saved(); if (what === 'close') { if (!saved) d.save(); if (!d.saved()) return JSON.stringify({ found: 1, saved: false }); d.close({ saving: 'no' }) } return JSON.stringify({ found: 1, saved }) }`
const osa = (script, args) => new Promise((ok, bad) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, ...args], { timeout: 30000 }, (e, out) => e ? bad(new Error('failed')) : ok(String(out).trim())))
export class Live {
  constructor({ system = process.platform, on = () => false, run = osa, open = (id, at) => new Promise(ok => execFile('/usr/bin/open', ['-g', '-b', id, at], ok)) } = {}) { Object.assign(this, { on: system === 'win32' ? () => false : on, run, open }) }
  async may(app) { const a = APPS[app]; if (!a || !this.on()) return false; try { return await this.run(MAY, [a[0]]) === '0' } catch { return false } }
  // Saves the file in its program and closes its window. Gives a function that opens it again, or null when this way is not there.
  async aside(app, at) {
    if (!await this.may(app)) return null; const [id, list] = APPS[app]; let r; try { r = JSON.parse(await this.run(TALK, [app, list, at, 'close'])) } catch { return null }
    if (r.found !== 1) return null; if (r.saved === false) { try { r = JSON.parse(await this.run(TALK, [app, list, at, 'look'])) } catch { r = {} } if (r.found) throw say(`${app} could not save the file, so nothing was changed. The user can look there; it may be asking something.`) } return () => this.open(id, at)
  }
}
