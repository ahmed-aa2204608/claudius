// A made-up story of any length for trying out changes of words, together with the truth: how it has to read afterwards.
// {S} he, {O} him, {D} his before a noun, {P} his alone, {R} himself. A capital comes by itself at the beginning of a sentence.
import { Links, HEAD } from '../core/parts.mjs'
import { esc } from '../core/xml.mjs'
import { Zip } from '../core/zip.mjs'

const FORMS = { he: { S: 'he', O: 'him', D: 'his', P: 'his', R: 'himself' }, she: { S: 'she', O: 'her', D: 'her', P: 'hers', R: 'herself' } }
const LINES = `When the {thing} arrived, {S} put it on {D} desk and wrote to {who}.
{S} had never seen {place} before, and it surprised {O}.
Nobody told {O} that the {thing} was already sold.
{who} asked {O} whether the {thing} was {P}.
The {thing} on the left was {P}; the other one belonged to {who}.
{S} washed the {thing} {R}, because {who} was late again.
"I saw {O} near {place}," said {who}, "and {S} did not look well."
It was {D} own idea to sell the {thing}.
{who} gave {O} the keys, and {S} thanked {who2} for it.
After dinner {S} told {who} about {D} years in {place}.
A friend of {P} from {place} brought the {thing} back.
They waited for {O} at {place} until it was dark.
{D} brother, who lived near {place}, repaired the {thing} for {O}.
What {S} wanted most was to be left alone with {D} work.
{who} liked {O}, but {D} jokes were hard to bear.
If the {thing} breaks, {S} will have to buy a new one for {who}.
{S}'s not the sort of person who forgets a {thing}.
{S}'d rather walk to {place} than ask {who} for help.
The letter was addressed to {O} and to {who}.
{who} looked at {O}. {D} hands were cold, and so was the {thing}.
Without {O} the work at {place} would have stopped.
The doctor examined {O} twice and then sent {O} home.
{who} trusted {D} judgment more than {who2} did.
{S} hurt {R} while carrying the {thing} up the stairs.
Between {who} and {O} there was never a bad word.
Let {O} rest; the {thing} can wait.
{who} watched {O} work and learned from {O}.
{S} paid for the {thing}, although the mistake was not {P}.
They made {O} captain because {S} knew {place} best.
{who} took {O} home and made {O} tea.
The dog followed {O} everywhere, even to {place}.
Is this {thing} {P}, or does it belong to {who}?
{D} mother called {O} every evening from {place}.
{who} saw {D} name on the list and called {O} at once.
The story that {S} told {who} was not {D} best.
{S} looked at {D} watch, at {who}, and then at the {thing}.
Of all the houses in {place}, {P} was the smallest.
It cost {O} three weeks to repair the {thing}.
{who} wanted {O} to stay in {place} for the winter.
"Give {O} the {thing}," whispered {who2}.
The prize was {P} by right, as {who} admitted.
{S} read the report to {who}, who found {O} rather boring.
As for {O}, the {thing} was the last thing on {D} mind.
{who} had known {O} since {D} first day at school.
The children drew {O} with a {thing} in {D} hand.
Neither {who} nor {S} could explain why the {thing} was missing.
{S} blamed {R} for what had happened at {place}.
Everything {S} owned fitted into one {thing}.
{who} let {O} drive, although {D} eyes were tired.
What became of {O} after {place}, nobody knows.
{S} went to {D} garden and sat there with {D} brother.
{who} bought a {thing} for {D} own room, and one for {O}.`.split('\n')
// Sentences without anything to change, some of them traps: words that hold the letters inside, counterparts, other languages, titles.
const QUIET = `The {thing} stood in {place} for many years, and hardly anybody noticed it.
{who} and {who2} spent the summer in {place} and wrote long letters to each other.
The heater in the hall made more noise than the {thing}.
There were three ways to reach {place}, and all of them were slow.
This {thing} is the oldest in {place}; the history of it fills a small book.
The rain had stopped, and the streets of {place} smelled of wet dust.
{who} sold the {thing} to a museum, where the other pieces from {place} are kept.
Then the bell rang, and the whole theatre went quiet.
In {place} the shops close early, except on Thursdays.
The chef at the hotel in {place} had a {thing} exactly like this one.
It took {who} an hour to find the right {thing} among so many others.
They themselves had built the bridge that leads to {place}.`.split('\n')
export const TRAPS = { he: ['Each visitor must bring his or her own {thing}.', 'The balloon was filled with He, a gas that is lighter than air.', 'Whoever loses a {thing} should say so before he/she leaves {place}.'], she: ['Each visitor must bring his or her own {thing}.', 'Whoever loses a {thing} should say so before he/she leaves {place}.'] }
const THINGS = 'lamp,ladder,clock,violin,suitcase,boat,mirror,map,camera,bicycle,typewriter,teapot,umbrella,carpet,telescope,piano,engine,painting,radio,saddle,lantern,compass,chair,printer,kettle'.split(','), PLACES = 'the old harbour,Lisbon,the station,Bergen,the market,Tangier,the north shore,Zagreb,the mill,Kyoto,the lighthouse,Quito,the upper valley,Tartu,the museum,Galway,the border,Muscat,the river,Valletta'.split(','), PEOPLE = 'Alma,Bruno,Celia,Dario,Edith,Farid,Greta,Hugo,Ines,Jonas,Klara,Leo,Mona,Nils,Olga,Pavel,Rosa,Samir,Tilda,Ugo'.split(',')
export const chance = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

// Places that a careful reader can take either way (“watched her work”): both answers are right, and the test counts them apart.
export const EITHER = /watched$/

// { paras: [{ was, now, head }], places }: about so many words. from and to: he or she.
export function story({ words = 50000, from = 'he', to = 'she', seed = 7, quiet = 0.45, traps = 6 } = {}) {
  const r = chance(seed), pick = l => l[Math.floor(r() * l.length)], big = s => s.replace(/^(["“]?)(\p{L})/u, (_, q, c) => q + c.toUpperCase()), paras = []; let n = 0, places = 0, chapter = 0; const say = (line, who, who2, side) => { const F = FORMS[side]; return line.replace(/(^|[.?!]\s+|^")?\{([SODPR])\}/g, (_, a, k) => { const w = F[k]; return a === undefined ? w : a + big(w) }) }
  const fill = line => { const who = pick(PEOPLE); let who2 = pick(PEOPLE); while (who2 === who) who2 = pick(PEOPLE); const slots = { thing: pick(THINGS), place: pick(PLACES), who, who2 }; return line.replace(/\{(thing|place|who2?)\}/g, (_, k) => slots[k]) }
  const every = Math.floor(words / (traps * TRAPS[from].length || 1)); let next = every / 2, t = 0
  while (n < words) {
    if (paras.length % 40 === 0) paras.push({ was: `Chapter ${++chapter}`, now: `Chapter ${chapter}`, head: true }); const was = [], now = []; for (let k = 3 + Math.floor(r() * 5); k--;) { const trap = traps && n > next, line = fill(trap ? TRAPS[from][t++ % TRAPS[from].length] : r() < quiet ? pick(QUIET) : pick(LINES)); if (trap) next += every; places += (line.match(/\{[SODPR]\}/g) ?? []).length; was.push(big(say(line, '', '', from))); now.push(big(say(line, '', '', to))); n += line.split(' ').length } paras.push({ was: was.join(' '), now: now.join(' ') })
  }
  return { paras, places, words: n }
}

// The same as a Word file, cut into pieces like one that was written over months: looks that change in the middle of a word, links,
// notes, a table, fields, comments, a header.
export function wordFile(paras, { seed = 3 } = {}) {
  const r = chance(seed), z = new Zip(), W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', T = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'; z.set('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`)
  const L = new Links(z), M = 'word/document.xml'; L.put(M, '', `${T}document.main+xml`); L.add('', 'officeDocument', M); const LOOK = ['', '', '', '<w:rPr><w:b/></w:rPr>', '<w:rPr><w:i/></w:rPr>', '<w:rPr><w:color w:val="C00000"/></w:rPr>', '<w:rPr><w:highlight w:val="yellow"/></w:rPr>']; let notes = '', id = 0, comments = '', body = ''; const rel = []
  const run = (t, look) => `<w:r w:rsidR="00${(id++ % 4096).toString(16).toUpperCase().padStart(6, '0')}">${look}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
  const cut = (t, note) => { let out = '', at = 0; while (at < t.length) { const n = r() < 0.6 ? 200 + r() * 400 : 1 + r() * 30, end = Math.min(t.length, at + Math.ceil(n)), look = LOOK[Math.floor(r() * LOOK.length)], one = run(t.slice(at, end), look); const k = note ? 1 : r(); if (k < 0.02) { const i = L.add(M, 'hyperlink', `https://example.com/${rel.push(1)}`, { out: true }); out += `<w:hyperlink r:id="${i}">${one}</w:hyperlink>` } else if (k < 0.04) { const c = comments.split('</w:comment>').length; comments += `<w:comment w:id="${c}" w:author="A"><w:p><w:r><w:t>Really?</w:t></w:r></w:p></w:comment>`; out += `<w:commentRangeStart w:id="${c}"/>${one}<w:commentRangeEnd w:id="${c}"/><w:r><w:commentReference w:id="${c}"/></w:r>` } else out += (k < 0.08 ? '<w:proofErr w:type="spellStart"/>' : k < 0.1 ? `<w:bookmarkStart w:id="${900 + id}" w:name="m${id}"/><w:bookmarkEnd w:id="${900 + id}"/>` : '') + one; at = end } return out }
  let foot = 1; paras.forEach((p, i) => { if (p.head) body += `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${run(p.was, '')}</w:p>`; else if (i % 37 === 5) { const k = ++foot; notes += `<w:footnote w:id="${k}"><w:p><w:r><w:footnoteRef/></w:r>${cut(p.was, true)}</w:p></w:footnote>`; p.note = true; body += `<w:p>${run('See the note', '')}<w:r><w:footnoteReference w:id="${k}"/></w:r></w:p>` } else if (i % 53 === 7) body += `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr><w:tc><w:p>${run('Remark', '<w:rPr><w:b/></w:rPr>')}</w:p></w:tc><w:tc><w:p>${cut(p.was)}</w:p></w:tc></w:tr></w:tbl>`; else body += `<w:p>${cut(p.was)}</w:p>` })
  z.set(M, `${HEAD}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`)
  L.put('word/footnotes.xml', `${HEAD}<w:footnotes ${W}>${notes}</w:footnotes>`, `${T}footnotes+xml`); L.add(M, 'footnotes', 'word/footnotes.xml'); L.put('word/comments.xml', `${HEAD}<w:comments ${W}>${comments}</w:comments>`, `${T}comments+xml`); L.add(M, 'comments', 'word/comments.xml')
  L.put('word/styles.xml', `${HEAD}<w:styles ${W}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>`, `${T}styles+xml`); L.add(M, 'styles', 'word/styles.xml'); return z.save()
}
