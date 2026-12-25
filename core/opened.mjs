// Is a file open in a program right now? Then the program holds its own version, and its next save would write over whatever is
// changed here, or lose what the person typed. Nothing is asked of the program itself: Office and LibreOffice put a small file
// beside one that is open, and the system knows which program has which file open.
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { helper } from './os/win.mjs'

const run = (cmd, args, ms = 4000) => new Promise(ok => execFile(cmd, args, { timeout: ms, maxBuffer: 1 << 24 }, (e, out) => ok(String(out ?? ''))))
export const APPS = [{ id: 'com.microsoft.Excel', name: 'Microsoft Excel', of: /\.(?:xlsx|xlsm|xltx|csv)$/i }, { id: 'com.microsoft.Powerpoint', name: 'Microsoft PowerPoint', of: /\.(?:pptx|pptm|ppsx)$/i }, { id: 'com.microsoft.Word', name: 'Microsoft Word', of: /\.(?:docx|docm|dotx)$/i }, { id: 'org.libreoffice.script', name: 'LibreOffice', of: /./, process: 'soffice' }, { id: 'com.apple.iWork.Pages', name: 'Pages', of: /\.docx$/i }, { id: 'com.apple.iWork.Numbers', name: 'Numbers', of: /\.(?:xlsx|csv)$/i }, { id: 'com.apple.iWork.Keynote', name: 'Keynote', of: /\.pptx$/i }, { id: 'com.apple.TextEdit', name: 'TextEdit', of: /\.(?:txt|md|docx)$/i }]
// Programs that only look through files for a moment, for the search, a preview or a backup.
const PASSING = /^(?:mds|mdworker|mdwrite|quicklook|qlmanage|bird|fileprov|cloudd|backupd|xprotect|syspolic|node|claude|lsof|finder|dropbox|onedrive|google ?drive|box|spotlight|com\.apple)/i
// { app } or null. When only a mark beside the file says so, while its program does not run on this Mac: { app, who, away } on a disk that others
// use too, where somebody may be working on it right now, or { app, who, left } elsewhere, where it was most likely left behind by a crash.
const SHARED = /^\/Volumes\/|\/Library\/(?:CloudStorage|Mobile Documents)\//
// The name in such a mark: its length, then its letters.
function owner(f) { try { const b = readFileSync(f), n = b[0]; if (/\.~lock/.test(f)) return b.toString('utf8').split(',')[1]?.trim() || null; return n > 0 && n < 55 ? b.toString('latin1', 1, 1 + n).replace(/[^\p{L}\p{N} .@_-]/gu, '').trim() || null : null } catch { return null } }
// look stands in for the commands of a Mac, so whoever gives it wants the Mac's way. ask: a question to the Windows helper.
export async function opened(at, { look, shared, clouds = [], system = look ? 'darwin' : process.platform, ask = (q, a) => helper.ask(q, a) } = {}) {
  if (system === 'win32') return await held(at, { ask, shared: shared ?? { test: p => ONLINE.test(p) || clouds.some(c => p.toLowerCase().startsWith(`${c.toLowerCase()}\\`)) } }); look ??= run; shared ??= SHARED
  const dir = path.dirname(at), name = path.basename(at), running = async () => (await look('/bin/ps', ['-axo', 'comm='])).split('\n').map(l => path.basename(l.trim()))
  const office = [`~$${name}`, `~$${name.slice(2)}`].map(n => path.join(dir, n)).find(f => existsSync(f)), libre = [path.join(dir, `.~lock.${name}#`)].find(f => existsSync(f)); let mark = null
  if (office || libre) { const now = await running(), app = office ? APPS.slice(0, 3).find(a => a.of.test(name) && now.includes(a.name)) : now.includes('soffice') ? APPS[3] : null; if (app) return { app: app.name }; const f = office ?? libre, fresh = Date.now() - statSync(f).mtimeMs < 864e5; mark = { app: office ? APPS.slice(0, 3).find(a => a.of.test(name))?.name ?? 'Microsoft Office' : 'LibreOffice', who: owner(f), [shared.test(f) && fresh ? 'away' : 'left']: true } }
  const l = await look('/usr/sbin/lsof', ['-F', 'pc', '--', at]), names = [...l.matchAll(/^c(.*)$/gm)].map(m => m[1].replace(/\\x20/g, ' ')).filter(n => !PASSING.test(n)); if (!names.length) return mark
  return { app: APPS.find(a => a.name.startsWith(names[0]) || a.process === names[0])?.name ?? names[0] }
}

// The document in the window in front, as { at, app }, or null. windows() gives what the screen driver sees: [{ app_name, pid, title, z_index }].
// Its place is what the program has open under that name. A title alone could be anything, so it has to be found as a file as well.
export async function inFront(windows, { look, folders = [], system = look ? 'darwin' : process.platform, ask = (q, a) => helper.ask(q, a) } = {}) {
  if (system === 'win32') return await ahead(await windows(), { folders, ask }); look ??= run
  const l = (await windows()).filter(w => w.title && APPS.some(a => a.name === w.app_name)).sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0)), w = l[0]; if (!w) return null; const said = w.title.normalize('NFC').replace(/\s+[-–—]\s+(?:LibreOffice \w+|Microsoft \w+|Word|Excel|PowerPoint|Saved.*|Edited.*|Read-Only.*|Compatibility Mode.*)$/i, '').trim(), fits = f => { const n = path.basename(f).normalize('NFC'); return !/^(?:~\$|\.~lock)/.test(n) && (n === said || path.basename(n, path.extname(n)) === said || said.startsWith(`${n} `)) && /\.(?:docx|docm|dotx|xlsx|xlsm|xltx|pptx|pptm|ppsx|csv|txt|md)$/i.test(n) }
  const open = (await look('/usr/sbin/lsof', ['-a', '-p', String(Number(w.pid)), '-F', 'n'])).split('\n').filter(s => s[0] === 'n').map(s => s.slice(1)), own = [...new Set(open.filter(f => path.isAbsolute(f) && fits(f)))]; if (own.length === 1) return { at: own[0], app: w.app_name }
  // Some programs read the file once and let go of it. The mark beside it still tells.
  const q = said.replace(/["\\*?]/g, ''); if (own.length || q.length < 2) return null; const found = (await look('/usr/bin/mdfind', [`kMDItemFSName == "${q}"cd || kMDItemFSName == "${q}.*"cd`])).split('\n').filter(f => f && fits(f)), marked = found.filter(f => { const d = path.dirname(f), n = path.basename(f); return existsSync(path.join(d, `~$${n}`)) || existsSync(path.join(d, `~$${n.slice(2)}`)) || existsSync(path.join(d, `.~lock.${n}#`)) }); return marked.length === 1 ? { at: marked[0], app: w.app_name } : null
}

// ---- the same on Windows
const EXES = { 'winword.exe': 'Microsoft Word', 'excel.exe': 'Microsoft Excel', 'powerpnt.exe': 'Microsoft PowerPoint', 'soffice.bin': 'LibreOffice', 'soffice.exe': 'LibreOffice' }, exeOf = x => path.win32.basename(String(x?.exe ?? '')).toLowerCase()
const IDLE = /^(?:searchindexer|searchprotocolhost|searchfilterhost|msmpeng|mpdefendercoreservice|onedrive|onedrive\.sync\.service|filecoauth|filesynchelper|dropbox|googledrivefs|icloud.*|explorer|node|claude|claudius|cua-driver)\.exe$/, ONLINE = /\\(?:OneDrive[^\\]*|Dropbox|Google Drive|My Drive|iCloud ?Drive)\\/i
// Besides what opened gives: { app, unsure }, when Windows could not say it, or when Office may hold a file of OneDrive that it opened
// through the net: then it works on the version there, and nothing on this computer has to show it.
async function held(at, { ask, shared }) {
  const name = path.win32.basename(at), dir = at.slice(0, at.length - name.length), kind = APPS.slice(0, 3).find(a => a.of.test(name)), r = await ask('holders', { path: at }); if (!r?.ok || !Array.isArray(r.list)) return { app: null, unsure: true }
  const by = r.list.filter(x => !IDLE.test(exeOf(x))), app = by.map(x => EXES[exeOf(x)]).find(Boolean) ?? (by.length ? String(by[0].name || by[0].exe || 'another program') : null); if (app) return { app }
  const office = [`~$${name}`, `~$${name.slice(2)}`].map(n => dir + n).find(f => existsSync(f)), libre = existsSync(`${dir}.~lock.${name}#`) ? `${dir}.~lock.${name}#` : null, f = office ?? libre, online = shared.test(at); if (!f && !(kind && online)) return null
  const now = await ask('running'); if (!now?.ok || !Array.isArray(now.list)) return { app: null, unsure: true }; const has = a => now.list.some(x => EXES[exeOf(x)] === a)
  if (f) { const a = office ? kind?.name ?? 'Microsoft Office' : 'LibreOffice'; if (has(a)) return { app: a }; let fresh = true; try { fresh = Date.now() - statSync(f).mtimeMs < 864e5 } catch {} return { app: a, who: owner(f), [online && fresh ? 'away' : 'left']: true } }
  return has(kind.name) ? { app: kind.name, unsure: true } : null
}
// The document in front, found by its name in the usual folders. It counts only when that very window's program has the file open.
async function ahead(list, { folders, ask }) {
  const w = list.filter(w => w.title && /^(?:winword|excel|powerpnt|soffice|(?:microsoft )?(?:word|excel|powerpoint)|libreoffice)/i.test(path.win32.basename(String(w.app_name ?? '')))).sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0))[0]; if (!w) return null
  const said = w.title.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/(?:\s+[-–—]\s+(?:LibreOffice \w+|(?:Microsoft )?(?:Word|Excel|PowerPoint)|Saved.*|Read-Only.*|Compatibility Mode.*|AutoRecovered.*))+$/i, '').trim().toLowerCase(), hits = []; if (said.length < 2) return null
  for (const d of new Set(folders)) { let l = []; try { l = readdirSync(d) } catch {} for (const n of l) { const x = n.normalize('NFC').toLowerCase(); if (!/^(?:~\$|\.)/.test(n) && (x === said || path.win32.basename(x, path.win32.extname(x)) === said) && APPS.slice(0, 3).some(a => a.of.test(n))) hits.push(path.join(d, n)) } }
  const own = []; for (const at of hits.slice(0, 12)) { const r = await ask('holders', { path: at }), h = r?.ok && Array.isArray(r.list) && r.list.find(x => Number(x.pid) === Number(w.pid)); if (h) own.push({ at, app: EXES[exeOf(h)] ?? w.app_name }) } return own.length === 1 ? own[0] : null
}
