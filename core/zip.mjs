// Zip archives, which is what Word, Excel and PowerPoint files are. Everything stays in memory, and nothing is ever unpacked
// onto the disk. Parts that were not changed keep their very bytes. Archives made for mischief are refused.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import { say } from './xml.mjs'

const MB = 1024 * 1024, ONE = 150 * MB, ALL = 400 * MB, BAD = 'The file is damaged, or it is no ordinary file of its kind, so it was not touched.'
export class Zip {
  constructor(parts = []) { this.parts = parts; this.by = new Map(parts.map(p => [p.name, p])) }
  // one, all: how much a part, and all of them, may hold. Whoever only reads some named parts limits each of those instead (see bytes).
  static open(b, { one = ONE, all = ALL } = {}) {
    if (b.length > 8 && b.readUInt32BE(0) === 0xd0cf11e0) throw say('The file is protected with a password, or it is of the old kind (.doc, .xls, .ppt). The user can open it in its app and save it as .docx, .xlsx or .pptx without a password.')
    let e = b.length - 22; for (const low = Math.max(0, e - 65535); e >= low && b.readUInt32LE(e) !== 0x06054b50; e--); if (e < 0 || b.readUInt32LE(e) !== 0x06054b50) throw say(BAD)
    const n = b.readUInt16LE(e + 10), parts = [], names = new Set(); let at = b.readUInt32LE(e + 16), sum = 0; if (n > 20000 || n === 65535 || at === 0xffffffff) throw say('The file is too large to change here.')
    try {
      for (let i = 0; i < n; i++) {
        if (b.readUInt32LE(at) !== 0x02014b50) throw say(BAD); const flags = b.readUInt16LE(at + 8), how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), full = b.readUInt32LE(at + 24), nl = b.readUInt16LE(at + 28), lo = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + nl)
        if (flags & 1) throw say('The file is protected with a password. The user can open it and save it without one.'); if (![0, 8].includes(how) || b.readUInt32LE(lo) !== 0x04034b50) throw say(BAD)
        if (names.has(name.toLowerCase()) || /^\/|\\|\0|(?:^|\/)\.\.(?:\/|$)/.test(name)) throw say(BAD); names.add(name.toLowerCase()); if (full > one || (sum += full) > all) throw say('The file is too large to change here.')
        const from = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28); if (from + size > b.length) throw say(BAD)
        parts.push({ name, flags: flags & 0x800, how, when: b.subarray(at + 12, at + 16), crc: b.readUInt32LE(at + 16), full, raw: b.subarray(from, from + size), rights: b.readUInt32LE(at + 38) }); at += 46 + nl + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32)
      }
    } catch (x) { throw x.say ? x : say(BAD) }
    return new Zip(parts)
  }
  has(name) { return this.by.has(name) }
  get names() { return this.parts.map(p => p.name) }
  bytes(name, most = Infinity) {
    const p = this.by.get(name); if (!p) return null; if (p.full > most) throw say('A part of the file is too large to read here.'); let d; try { d = p.how ? inflateRawSync(p.raw, { maxOutputLength: Math.max(1, p.full) }) : p.raw } catch { throw say(BAD) }
    if (d.length !== p.full || crc32(d) !== p.crc) throw say(BAD); return d
  }
  // How a part is to be read here, while the archive keeps what it had.
  view(name, text) { (this.views ??= new Map()).set(name, text) }
  text(name) { if (this.views?.has(name)) return this.views.get(name); const b = this.bytes(name); if (!b) return ''; if (b[0] === 0xff && b[1] === 0xfe || b[0] === 0xfe && b[1] === 0xff) throw say('The file is written in a way that cannot be changed here.'); return b.toString('utf8') }
  set(name, data) { this.views?.delete(name)
    data = Buffer.isBuffer(data) ? data : Buffer.from(data); const how = /\.(?:png|jpe?g|gif)$/i.test(name) ? 0 : 8, p = { name, flags: 0x800, how, when: Buffer.from([0, 0, 0x21, 0x5d]), crc: crc32(data), full: data.length, raw: how ? deflateRawSync(data) : data, rights: 0 }, was = this.by.get(name)
    if (was) Object.assign(was, p, { when: was.when, rights: was.rights }); else { this.parts.push(p); this.by.set(name, p) }
  }
  remove(name) { this.by.delete(name); this.parts = this.parts.filter(p => p.name !== name) }
  copy() { return new Zip(this.parts.map(p => ({ ...p }))) }
  save() {
    const out = [], dir = []; let at = 0
    for (const p of this.parts) { const n = Buffer.from(p.name), h = Buffer.alloc(30), c = Buffer.alloc(46)
      h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(p.flags, 6); h.writeUInt16LE(p.how, 8); p.when.copy(h, 10); h.writeUInt32LE(p.crc, 14); h.writeUInt32LE(p.raw.length, 18); h.writeUInt32LE(p.full, 22); h.writeUInt16LE(n.length, 26)
      c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); h.copy(c, 8, 6, 28); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(p.rights, 38); c.writeUInt32LE(at, 42); out.push(h, n, p.raw); dir.push(c, n); at += 30 + n.length + p.raw.length }
    const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(this.parts.length, 8); e.writeUInt16LE(this.parts.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, d, e])
  }
}
