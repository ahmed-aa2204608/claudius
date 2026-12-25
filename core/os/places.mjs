// Which places may be read on Windows. The rules for names of files with keys and passwords are the same everywhere and stand in
// core/files.mjs; here is what a Windows path can hide, what stays closed there, and which folders are too large for one word.
// Everything is worked out from the written path alone, so it can be tested on any system. What is not known is refused.
import { win32 as path } from 'node:path'

const low = p => String(p).normalize('NFC').toLowerCase().replaceAll('/', '\\'), trim = p => low(p).replace(/\\+$/, '')
const under = (p, dir) => p === trim(dir) || p.startsWith(`${trim(dir)}\\`), parts = p => p.split('\\').filter(Boolean)
const DEVICE = /^(?:con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³]|conin\$|conout\$|clock\$)\s*(?:\.|$)/i
// Folders of Windows and of programs, wherever they are: in the own folder, on another disk, or in a backup.
const SHUT = new Set(['appdata', 'application data', 'local settings', 'programdata', 'program files', 'program files (x86)', 'program files (arm)', 'windowsapps', 'system32', 'syswow64', 'winsxs', 'windows.old', 'system volume information', '$recycle.bin', '$windows.~bt', '$windows.~ws', 'onedrivetemp',
  'keychains', '1password', 'bitwarden', 'keepass', 'keepassxc', 'lastpass', 'dashlane', 'nordpass', 'enpass', 'roboform', 'proton pass', 'protonpass', 'personal vault', 'persönlicher tresor', 'coffre-fort', 'coffre-fort personnel', 'almacén personal'])
const BROWSER = new Set(['chrome', 'chrome beta', 'chrome sxs', 'chromium', 'edge', 'edge beta', 'brave-browser', 'vivaldi', 'opera software', 'mozilla', 'firefox']), STORE = new Set(['credentials', 'vault', 'protect', 'crypto', 'systemcertificates'])
const FILES = /^(?:ntuser\.|usrclass\.dat|(?:login data|web data|local state)(?:$|[ .-])|(?:key[34]|cert[89])\.db$|logins(?:-backup)?\.json$|signons\.sqlite$|_netrc$|winscp\.ini$|consolehost_history\.txt$)/i
const USUAL = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']
const CLOUDS = /^(?:onedrive(?: - .*)?|dropbox(?: \(.*\))?|google drive|my drive|icloud ?drive|box|box sync|creative cloud files)$/

export class Places {
  // user, own: the folder of the person and the one of Claudius. roots: folders beside it that are open too. system: the drive with Windows on it.
  // clouds: the folders of OneDrive, as far as they are known before the helper has said it.
  constructor({ user, own, roots, clouds, env = process.env }) {
    Object.assign(this, { user, own, roots: roots ?? [path.join(path.dirname(user), 'Public')], system: low(env.SystemDrive ?? 'C:').slice(0, 2), real: {} })
    this.clouds = this.#good(clouds ?? [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial])
  }
  #good(l) { return [...new Map((l ?? []).filter(p => typeof p === 'string' && p && !this.odd(p) && parts(trim(p)).length > 1).map(p => [trim(p), path.normalize(p).replace(/\\+$/, '')])).values()] }
  // What the helper says about the real places. solve: gives the place without links and short names. An answer for another person does not count.
  know(r, solve = p => p) {
    if (!r?.ok || typeof r.home !== 'string' || trim(solve(r.home)) !== trim(this.user)) return false
    for (const k of USUAL) { const [p] = this.#good([r[k]]); if (p) [this.real[k]] = this.#good([solve(p)]) } this.clouds = this.#good([...this.clouds, ...[r.onedrive ?? []].flat()].map(p => p && solve(p))); return true
  }
  // The folders that are meant by “Documents”: the real one, or, as long as nobody knows it, the usual one and that in OneDrive.
  spots(name) { const r = this.real[name.toLowerCase()]; return r ? [r] : [path.join(this.user, name), ...this.clouds.map(c => path.join(c, name))] }

  // Why this is no path that may even be looked at, or null. Comes before any question to the disk: asking for \\server\share alone sends
  // the name of the person to that server, and a device can hang.
  odd(p) {
    p = String(p).replaceAll('/', '\\')
    if (p.startsWith('\\\\')) return /^\\\\[?.]\\/.test(p) ? 'it is written in a way that goes around the rules of Windows' : 'it is on another computer in the network; the user can copy it to this one'
    if (!/^[a-z]:\\/i.test(p)) return 'its place is not a full path'
    if (p.indexOf(':', 2) >= 0) return 'a second colon in it stands for a hidden part of a file'
    for (const x of parts(p.slice(3))) { if (x === '.' || x === '..') continue
      if (/[. ]$/.test(x)) return 'a dot or a space at the end of a name leads elsewhere on Windows'; if (/[<>"|?*\0-\x1f]/.test(x)) return 'it has signs in it that no name on Windows can have'; if (DEVICE.test(x)) return 'it is the name of a device, not of a file' }
    return null
  }
  // Why this place stays closed, or null. It has to be the real one: no links in it, and no short names such as PROGRA~1.
  closed(at) {
    const odd = this.odd(at); if (odd) return odd; const p = trim(path.normalize(at)), all = parts(p).slice(1), has = d => d && under(p, d)
    if (has(path.join(this.own, 'pasted'))) return null
    if (has(this.own)) return 'it belongs to Claudius itself'
    // Within the folder of the person only what comes behind it counts.
    const mine = has(this.user), root = this.roots.find(has), rest = mine ? parts(p.slice(trim(this.user).length)) : root ? parts(p.slice(trim(root).length)) : all
    if (rest.some(x => x.startsWith('.') || x.startsWith('qh-set-') || /^[^.]{1,6}~\d+(?:\.[^.]{0,3})?$/.test(x))) return 'it is in a hidden or protected place, where programs keep keys and passwords'
    if (rest.some((x, i) => SHUT.has(x) || x === 'user data' && BROWSER.has(rest[i - 1]) || x === 'profiles' && BROWSER.has(rest[i - 1]) || x === 'microsoft' && STORE.has(rest[i + 1])) || !mine && !root && all[0] === 'windows' || FILES.test(rest.at(-1) ?? '')) return 'it is in a place where Windows and programs keep private data'
    if (mine || root || Object.values(this.real).some(has) || this.clouds.some(has)) return null
    // Another disk is open, as on the Mac. On the one with Windows only the folders above are, and not those of other people.
    const people = path.dirname(this.user); return p.slice(0, 2) === this.system || has(people) ? 'only files in your own folders can be read' : null
  }
  // Too much for one word of theirs: a drive, the folder of the person and the usual ones in it, OneDrive, and all that is above one of them.
  broad(at) {
    if (this.odd(at)) return true; const p = trim(path.normalize(at)), all = parts(p), name = all.at(-1); if (all.length < 2) return true
    const homes = [this.user, ...this.clouds, ...this.roots], big = [...homes, ...Object.values(this.real), ...homes.flatMap(h => USUAL.map(d => path.join(h, d)))].map(trim); if (big.some(b => under(b, p))) return true
    const up = trim(path.dirname(p)); return CLOUDS.test(name) && (up === trim(this.user) || all.length === 2) || CLOUDS.test(all.at(-2)) && (USUAL.includes(name) || CLOUDS.test(name)) || all.length === 2 && ['users', ...USUAL].includes(name) || all.at(-2) === 'users'
  }
  // What the person wrote, as full paths, or null when it is not a whole path: C:\a\b.docx, C:/a/b.docx, ~\b.docx, %USERPROFILE%\b.docx.
  whole(s) {
    const m = /^(~|%userprofile%|%onedrive%)(?=[\\/])/i.exec(s); if (m) { const from = m[1].toLowerCase() === '%onedrive%' ? this.clouds[0] : this.user; if (!from) return null; const rest = s.slice(m[0].length), first = /^[\\/](desktop|documents|downloads|pictures|music|videos)(?=[\\/]|$)/i.exec(rest); return first && m[1].toLowerCase() !== '%onedrive%' ? [path.join(this.user, rest), ...this.spots(first[1]).map(d => path.join(d, rest.slice(first[0].length)))] : [path.join(from, rest)] }
    return /^[a-z]:[\\/]/i.test(s) || /^[\\/]{2}/.test(s) ? [s] : null
  }
  // The same for one that begins in a usual folder: Documents\a.docx.
  written(s) { const w = this.whole(s); if (w) return w; const m = /^(desktop|documents|downloads|pictures|music|videos)[\\/]+/i.exec(s); return m ? this.spots(m[1]).map(d => path.join(d, s.slice(m[0].length))) : [path.join(this.user, s)] }
}
