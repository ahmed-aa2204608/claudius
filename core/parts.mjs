// The parts of an Office file point at each other: which slide is which part, which picture belongs to it, of what kind a
// part is. This keeps those lists right when a part comes or goes.
import { all, attr, quoted, say } from './xml.mjs'
import path from 'node:path/posix'

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', TYPES = '[Content_Types].xml'
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', kindOf = type => type?.split('/').at(-1) ?? ''
export const relsOf = part => part ? `${path.dirname(part)}/_rels/${path.basename(part)}.rels`.replace(/^\.\//, '') : '_rels/.rels'
export class Links {
  constructor(zip) { this.zip = zip }
  // What a part points at: [{ id, kind, to, out }]. out: a place outside the file.
  of(part) { const x = this.zip.text(relsOf(part)); return x ? all(x, 'Relationship').map(e => { const t = attr(e.tag, 'Target') ?? '', out = attr(e.tag, 'TargetMode') === 'External'; return { id: attr(e.tag, 'Id'), kind: kindOf(attr(e.tag, 'Type')), out, to: out ? t : t.startsWith('/') ? t.slice(1) : path.normalize(path.join(part ? path.dirname(part) : '', t)) } }) : [] }
  main() { const m = this.of('').find(l => l.kind === 'officeDocument'); if (!m || !this.zip.has(m.to)) throw say('The file is no Word, Excel or PowerPoint file, or it is damaged.'); return m.to }
  first(part, kind) { return this.of(part).find(l => l.kind === kind && !l.out)?.to ?? null }
  add(part, kind, to, { out = false, type = `${R}/${kind}` } = {}) {
    const f = relsOf(part), x = this.zip.text(f) || `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`, used = new Set(all(x, 'Relationship').map(e => attr(e.tag, 'Id'))); let n = used.size + 1; while (used.has(`rId${n}`)) n++
    const place = out ? to : path.relative(part ? path.dirname(part) : '.', to), one = `<Relationship Id="rId${n}" Type="${type}" Target="${quoted(place)}"${out ? ' TargetMode="External"' : ''}/>`
    this.zip.set(f, /<\/Relationships>/.test(x) ? x.replace('</Relationships>', () => `${one}</Relationships>`) : x.replace(/\/>\s*$/, () => `>${one}</Relationships>`)); return `rId${n}`
  }
  drop(part, id) { const f = relsOf(part), x = this.zip.text(f), e = all(x, 'Relationship').find(e => attr(e.tag, 'Id') === id); if (e) this.zip.set(f, x.slice(0, e.at) + x.slice(e.end)) }
  type(part) { const x = this.zip.text(TYPES), own = all(x, 'Override').find(e => attr(e.tag, 'PartName') === `/${part}`); return own ? attr(own.tag, 'ContentType') : attr(all(x, 'Default').find(e => attr(e.tag, 'Extension')?.toLowerCase() === part.split('.').at(-1).toLowerCase())?.tag ?? '', 'ContentType') }
  // A new part, with its kind.
  put(part, data, type) { this.zip.set(part, data); let x = this.zip.text(TYPES); const ext = part.split('.').at(-1).toLowerCase(); if (this.type(part) === type) return part
    if (/^image\//.test(type)) x = x.replace(/(<Types[^>]*>)/, (_, a) => `${a}<Default Extension="${ext}" ContentType="${type}"/>`); else x = x.replace('</Types>', () => `<Override PartName="/${part}" ContentType="${type}"/></Types>`); this.zip.set(TYPES, x); return part }
  take(part) { this.zip.remove(part); this.zip.remove(relsOf(part)); const x = this.zip.text(TYPES), e = all(x, 'Override').find(e => attr(e.tag, 'PartName') === `/${part}`); if (e) this.zip.set(TYPES, x.slice(0, e.at) + x.slice(e.end)) }
  // A name that is still free: xl/charts/chart3.xml
  free(pattern) { let n = 1; while (this.zip.has(pattern.replace('#', n))) n++; return pattern.replace('#', n) }
}
export { HEAD }
