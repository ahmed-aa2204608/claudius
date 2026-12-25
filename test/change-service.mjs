// Plain sentences to the whole service, with the real Claude and files that are handed over. No window opens; the files are made up.
//   node test/change-service.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Book } from '../core/cells.mjs'
import * as fresh from '../core/fresh.mjs'
import { Paper } from '../core/paper.mjs'
import { Zip } from '../core/zip.mjs'
import { story, wordFile } from './change-text.mjs'
import { room } from './room.mjs'

const r = await room({ pretend: false, settings: { model: process.argv[2] ?? 'quick', history: false } }), dir = path.join(r.base, 'files'); mkdirSync(dir); let bad = 0
const texts = (at, kind = 'word') => new Paper(readFileSync(at), kind).list('all').map(p => p.text), book = at => new Book(Zip.open(readFileSync(at)))
try {
  const s = await r.start(), say = async (what, files, check) => { if (files.length) await s.post('/files', { add: files }); const t = Date.now(), said = (await s.tell(what, 240000)); let ok, why = ''; try { ok = check() } catch (e) { ok = false; why = e.message } if (!ok) bad++; console.log(`${ok ? 'good' : 'BAD '} ${((Date.now() - t) / 1000).toFixed(1)} s  “${what}”\n     ${JSON.stringify(said).slice(0, 700)} ${why}`) }
  const put = (n, b) => { const at = path.join(dir, n); writeFileSync(at, b); return at }, tale = story({ words: 5000, seed: 31 }), a = put('Tale.docx', wordFile(tale.paras)), was = texts(a), want = new Map(tale.paras.map(p => [p.was, p.now]))
  await say('Change all the pronouns in this file from male to female.', [a], () => texts(a).every((t, i) => t === (want.get(was[i]) ?? was[i])))
  await say('No, put it back the way it was.', [], () => texts(a).every((t, i) => t === was[i]))
  const rows = [['Order', 'Region', 'Amount'], ...Array.from({ length: 24 }, (_, i) => [`A${100 + i}`, ['North', 'South', 'East'][i % 3], (i * 37) % 200 + 10.5])], b = put('Orders.xlsx', fresh.book({ sheets: [{ name: 'Orders', rows }] }))
  await say('Add a column with 19 percent tax on each amount, then make a new sheet with the total amount for each region and a bar chart of it.', [b], () => { const k = book(b), o = k.sheets[0], sum = {}; for (const x of rows.slice(1)) sum[x[1]] = (sum[x[1]] ?? 0) + x[2]; if (Math.abs(o.get(2, 4).v - rows[1][2] * 0.19) > 0.006 || o.get(25, 4)?.f === undefined) return false; const n = k.sheets[1], got = {}; for (const row of n.rows.values()) got[row.cells.get(1)?.v] = row.cells.get(2)?.v; return Object.entries(sum).every(([q, v]) => Math.abs(got[q] - v) < 0.01) && k.zip.names.some(x => /charts\/chart/.test(x)) })
  await say('Show the largest amounts first and make every amount over 150 bold.', [], () => { const o = book(b).sheets[0], l = Array.from({ length: 24 }, (_, i) => o.get(i + 2, 3)); return l.every((x, i) => !i || l[i - 1].v >= x.v) && l.every(x => !!o.book.styles.about(x.s).bold === x.v > 150) })
  const c = put('Talk.pptx', fresh.deck({ slides: [{ title: 'Bees in the city', subtitle: 'A short talk' }, { title: 'Why bees', body: ['They pollinate', 'They calm people'] }, { title: 'Thank you', body: 'Questions?' }] }))
  await say('Add a slide before the last one about what you need to start: a hive, a suit, and patience. Give it speaker notes too.', [c], () => { const p = new Paper(readFileSync(c), 'deck'), n = p.parts.filter(x => x.slide === 3).flatMap(x => x.list.map(q => [x.where, q.text])); return p.slides.length === 4 && /hive/i.test(JSON.stringify(n)) && n.some(([w, t]) => w === 'notes' && t.length > 10) && texts(c, 'deck').includes('Thank you') })
  const d = put('Letter.docx', fresh.word({ text: '# Offer\n\nDear customer,\n\nwe offer you 12 chairs for 480 dollars. The price is valid until 1 March.\n\n## Delivery\n\nWe deliver within three weeks.\n\nKind regards' }))
  await say('In the letter, make the price 520 dollars, put a table with the item, the number and the price after the first paragraph of text, and add page numbers at the bottom.', [d], () => { const p = new Paper(readFileSync(d), 'word'), t = p.list('all').map(x => x.text).join('\n'); return /520 dollars/.test(t) && !/480/.test(t) && /<w:tbl>/.test(p.parts[0].xml) && p.parts.some(x => x.where === 'footer') })
  await s.quit()
} finally { r.close() }
process.exitCode = bad ? 1 : 0
