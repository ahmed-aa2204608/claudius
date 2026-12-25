// Changing words in a long Word file with the real Claude, on made-up texts whose truth is known. Counts what was missed, wrong, or not asked for.
//   node test/change-live.mjs [he she] [words] [seed]
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EITHER, story, wordFile } from './change-text.mjs'

const [from = 'he', to = 'she', words = '50000', seed = '7'] = process.argv.slice(2), dir = mkdtempSync(path.join(os.tmpdir(), 'qh-change-')); process.env.CLAUDIUS_HOME = path.join(dir, 'home')
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Paper } = await import('../core/paper.mjs'), { bones, KINDS } = await import('../core/runs.mjs')
try {
  for (const d of ['Documents', 'Downloads', 'Desktop']) mkdirSync(path.join(dir, 'user', d), { recursive: true }); const at = path.join(dir, 'user/Documents/Story.docx'), text = story({ from, to, words: Number(words), seed: Number(seed) }), old = wordFile(text.paras, { seed: Number(seed) }); writeFileSync(at, old)
  const files = new Files({ user: path.join(dir, 'user') }), change = new Change({ files }); files.give([at]); let cost; change.on('cost', c => { cost = c }); const t = Date.now(), r = await change.call('change_file', { file: 'f1', steps: [{ do: 'pronouns', from, to }] }), ms = Date.now() - t; if (r.error) throw new Error(r.error)
  const now = readFileSync(at), P = new Paper(now, 'word'), O = new Paper(old, 'word'), read = p => p.list('all').map(q => q.text), a = read(P), before = read(O), truth = new Map(); for (const p of text.paras) truth.set(p.was, p.now)
  let either = 0, missed = 0, wrong = 0, extra = 0, off = []; const tok = s => s.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}\s]/gu) ?? []
  before.forEach((b, i) => { const want = truth.get(b) ?? b, x = tok(b), y = tok(a[i]), z = tok(want); if (y.length !== z.length) { wrong++; off.push([want, a[i]]); return } z.forEach((w, k) => { if (y[k] === w) return; if (EITHER.test(x.slice(0, k).join(' ')) && x[k + 1] === 'work' && y[k] !== x[k]) { either++; return } if (x[k] === w) extra++; else if (y[k] === x[k]) missed++; else wrong++; off.push(`${x.slice(Math.max(0, k - 6), k).join(' ')} [${x[k]} → ${y[k]}, right: ${w}] ${x.slice(k + 1, k + 6).join(' ')}`) }) })
  const same = O.parts.every((p, i) => bones(p.was, KINDS.word) === bones(P.parts[i].was, KINDS.word)) && O.zip.names.filter(n => !O.parts.some(p => p.name === n)).every(n => O.zip.bytes(n).equals(P.zip.bytes(n)))
  console.log(JSON.stringify({ from, to, words: text.words, pages: Math.round(text.words / 500), places: text.places, seconds: ms / 1000, missed, wrong, notAsked: extra, eitherWay: either, everythingElseSame: same, ...cost, said: r.did, leftOnPurpose: r.left_on_purpose?.places.length ?? 0, notDecided: r.not_decided?.places.length ?? 0 }, null, 1)); if (off.length) console.log(off.slice(0, 25)); if (process.env.KEEP) writeFileSync(process.env.KEEP, now)
  process.exitCode = missed || wrong || extra || !same ? 1 : 0
} finally { rmSync(dir, { recursive: true, force: true }) }
