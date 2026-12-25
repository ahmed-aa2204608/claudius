// Changing Word, Excel and PowerPoint files, without Claude: letters go where they belong, and everything else stays the same.
import assert from 'node:assert/strict'
import test from 'node:test'
import { after, apply, bones, differ, KINDS, paragraphs } from '../core/runs.mjs'
import { attr, give, sound } from '../core/xml.mjs'
import { Zip } from '../core/zip.mjs'

const doc = body => `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`
// A repeatable dice, so that a failure can be seen again.
const dice = seed => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
// A text cut into pieces at random places, each with a look of its own.
const cutUp = (text, r) => { let s = ''; for (let i = 0; i < text.length;) { let n = 1 + Math.floor(r() * 7); if (/[\ud800-\udbff]/.test(text[i + n - 1])) n++; const t = text.slice(i, i + n).replace(/&/g, '&amp;').replace(/</g, '&lt;'); s += `<w:r>${r() < 0.4 ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t${/^\s|\s$/.test(t) ? ' xml:space="preserve"' : ''}>${t}</w:t></w:r>`; i += n } return `<w:p>${s}</w:p>` }

test('200 texts cut up at random: a change lands on its letters, nothing else moves, and changing it back gives the same file', () => {
  const r = dice(7), text = 'He said “AT&T < him” & left his 🙂 coat; himself, he’d say.'
  for (let k = 0; k < 200; k++) {
    const xml = doc(cutUp(text, r)), [p] = paragraphs(xml); assert.equal(p.text, text); const a = Math.floor(r() * text.length), from = /[\udc00-\udfff]/.test(text[a]) ? a - 1 : a; let to = Math.min(text.length, from + 1 + Math.floor(r() * 12)); if (/[\udc00-\udfff]/.test(text[to] ?? '')) to++
    const put = ['she', 'a longer thing & <more>', '', ' x ', '🙃'][k % 5], now = apply(xml, [{ p, from, to, put }]), [q] = paragraphs(now)
    assert.equal(q.text, text.slice(0, from) + put + text.slice(to)); assert.equal(bones(now), bones(xml)); assert.ok(sound(now)); if (put) assert.equal(paragraphs(apply(now, [{ p: q, from, to: from + put.length, put: text.slice(from, to) }]))[0].text, text)
  }
})
test('a word that is half bold stays half bold, and only its letters change', () => {
  const xml = doc('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>h</w:t></w:r><w:r><w:t>is</w:t></w:r><w:r><w:t xml:space="preserve"> coat</w:t></w:r></w:p>'), [p] = paragraphs(xml)
  assert.equal(apply(xml, [{ p, from: 0, to: 3, put: 'her' }]), xml.replace('>is<', '>er<'))
  assert.equal(apply(xml, [{ p, from: 0, to: 3, put: 'the' }]), xml.replace('>h<', '>t<').replace('>is<', '>he<'))
})
test('deleted and moved text, orders of a field, and other people’s marks are not text; both copies of a text box change', () => {
  const box = t => `<w:txbxContent><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:txbxContent>`, xml = doc(`<w:p><w:r><w:t>one </w:t></w:r><w:del w:id="1"><w:r><w:delText>he </w:delText></w:r></w:del><w:moveFrom w:id="2"><w:r><w:t>he moved</w:t></w:r></w:moveFrom><w:r><w:fldChar w:fldCharType="begin"/><w:instrText> PAGE he </w:instrText></w:r><w:r><mc:AlternateContent><mc:Choice>${box('he')}</mc:Choice><mc:Fallback>${box('he')}</mc:Fallback></mc:AlternateContent></w:r><w:r><w:t>two</w:t><w:tab/><w:t>three</w:t></w:r></w:p>`)
  const l = paragraphs(xml); assert.deepEqual(l.map(p => p.text), ['one two\tthree', 'he']); const now = apply(xml, [{ p: l[1], from: 0, to: 2, put: 'she' }, { p: l[0], from: 8, to: 13, put: '3' }]); assert.equal(now.match(/>she</g).length, 2); assert.match(now, /<w:t>3<\/w:t>/); assert.match(now, /delText>he /); assert.match(now, /he moved/)
  assert.throws(() => apply(xml, [{ p: l[0], from: 6, to: 9, put: 'x' }]), /gap/)
})
test('as a tracked change the old words stay readable, and the look goes along', () => {
  const xml = doc('<w:p><w:r><w:rPr><w:i/></w:rPr><w:t>the man took his coat</w:t></w:r></w:p>'), [p] = paragraphs(xml), now = apply(xml, [{ p, from: 13, to: 16, put: 'her', whole: true }], { track: { who: 'Claudius', when: '2026-01-01T00:00:00Z', id: 900 } })
  assert.ok(sound(now)); assert.equal(paragraphs(now)[0].text, 'the man took her coat'); assert.match(now, /<w:del w:id="900" w:author="Claudius"[^>]*><w:r><w:rPr><w:i\/><\/w:rPr><w:delText xml:space="preserve">his<\/w:delText>/); assert.match(now, /<w:ins w:id="901"[^>]*><w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">her</)
})
test('the difference of two texts, put back in, gives the new one', () => {
  const r = dice(3), words = 'the a grey colour cat sat on, his mat. 12 & é'.split(' '); for (let k = 0; k < 200; k++) { const make = () => Array.from({ length: 1 + Math.floor(r() * 12) }, () => words[Math.floor(r() * words.length)]).join(' '), a = make(), b = make(), p = { text: a }; assert.equal(after(p, differ(a, b)), b) }
})
test('an archive made for mischief, or a damaged one, is refused', () => {
  const z = new Zip(); z.set('a.xml', '<a/>'); z.set('b.xml', 'x'.repeat(5000)); const good = z.save(); assert.deepEqual(Zip.open(good).names, ['a.xml', 'b.xml']); assert.equal(Zip.open(good).text('b.xml').length, 5000)
  const lie = Buffer.from(good), at = lie.lastIndexOf('b.xml') - 46; lie.writeUInt32LE(100, at + 24); assert.throws(() => Zip.open(lie).text('b.xml'), /damaged/); const locked = Buffer.from(good); locked.writeUInt16LE(1, at + 8); assert.throws(() => Zip.open(locked), /password/)
  const twice = Buffer.from(good); twice.write('a.xml', at + 46); assert.throws(() => Zip.open(twice), /damaged/); const out = new Zip(); out.set('../a', 'x'); assert.throws(() => Zip.open(out.save()), /damaged/)
  assert.throws(() => Zip.open(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)])), /password/); assert.throws(() => Zip.open(Buffer.from('hello, this is not an archive at all')), /damaged/); assert.throws(() => paragraphs('<!DOCTYPE x [<!ENTITY a "b">]><w:p/>'), /does not belong/)
})
test('values of a tag are read and set', () => { assert.equal(attr('<a b="1 &amp; 2" cb="3"/>', 'b'), '1 & 2'); assert.equal(give('<a b="1"/>', 'b', '"'), '<a b="&quot;"/>'); assert.equal(give('<a/>', 'c', 'x'), '<a c="x"/>'); assert.equal(give('<a c="x">', 'c', null), '<a>') })
