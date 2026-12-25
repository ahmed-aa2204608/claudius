// Work in files through the whole service, with stand-ins for Claude and the screen driver: a job in a file is finished also when
// Claude or Claudius itself ends in the middle of it, nothing comes into the file twice, a pause and Stop hold it, and what stands
// in the file is in no log. Usage: node test/filejobs.mjs
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { word } from '../core/fresh.mjs'
import { Paper } from '../core/paper.mjs'
import { service, until, wait } from './service.mjs'

const checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, good ? '' : extra) }, port = Number(process.env.CLAUDIUS_PORT) || 5157
const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-svc-'))), user = path.join(base, 'user'), docs = path.join(user, 'Documents'); for (const d of ['Documents', 'Desktop', 'Downloads']) mkdirSync(path.join(user, d), { recursive: true })
const file = n => { const at = path.join(docs, n); writeFileSync(at, word({ text: 'Zanzibar.\n\nQuokka.' })); return at }, texts = at => new Paper(readFileSync(at), 'word').list('all').map(p => p.text), lines = at => texts(at).filter(t => /^line /.test(t))
const env = { HOME: user, FAKE_PACE: '6' }; let S = await service({ port, base, env }), bar = await S.bar(), n = 0, from = 0
const said = re => bar.got.slice(n).find(m => m.type === 'said' && re.test(m.text)), tell = text => { n = bar.got.length; from = S.claude().length; return S.post('/tell', { text }) }, idle = async () => { await wait(100); return until(() => ['ready', 'stopped'].includes(bar.state), 20000) }, news = () => S.claude().slice(from), wrote = () => news().filter(x => x.wrote).length
const logs = () => { const d = path.join(base, 'home/logs'); try { return readdirSync(d).map(f => readFileSync(path.join(d, f), 'utf8')).join('') } catch { return '' } }, job = () => { try { return JSON.parse(readFileSync(path.join(base, 'home/job.json'), 'utf8')) } catch { return {} } }
const again = async () => { bar.close(); S.left(); S.child.kill('SIGKILL'); await wait(800); S = await service({ port, base, env }); bar = await S.bar(); await wait(500) }
try {
  const one = file('One.docx'); await tell(`paper 3 in ${one} #1`); ok('a file that is named is changed', await until(() => said(/Done/), 15000) && lines(one).length === 3, JSON.stringify([texts(one), news()])); await idle()
  ok('the log has the steps as done, and nothing that stands in the file', /change_file: insert after 1, One\.docx \(\d+\.\d s\) ok/.test(logs()) && !/FAILED|Zanzibar|Quokka|line \d/.test(logs()), logs()); ok('and it is not sent back', !/Not finished yet/.test(logs()))

  const two = file('Two.docx'); await tell(`paper 4 break 2 in ${two} #2`); ok('Claude ends in the middle: the next one goes on in the same file', await until(() => said(/Done/), 25000) && lines(two).length >= 4, JSON.stringify([texts(two), news()])); await idle(); ok('it knows the file and what was done', news().some(x => /the files? of this job.*Two\.docx|insert after 1 \(Two\.docx\)/.test(x.text ?? '')), JSON.stringify(news()))
  ok('nothing is in it twice', new Set(lines(two)).size === lines(two).length)

  const three = file('Three.docx'); await tell(`paper 30 in ${three} #3`); await until(() => wrote() >= 2, 15000); await again(); const had = lines(three).length, j = job(); ok('Claudius is killed: the job knows its file', j.state === 'working' && j.files?.includes(three) && !/Zanzibar|Quokka/.test(JSON.stringify(j)), JSON.stringify(j)); ok('and what was written last', j.did?.length >= 2, JSON.stringify(j.did))
  await wait(1200); ok('nothing is written before they say so', lines(three).length === had); await tell('Go on with it'); ok('on a yes the file can be reached again', await until(() => lines(three).length > had, 15000), JSON.stringify(news()))
  await S.post('/hearing', { text: 'no, wait' }); await wait(700); const held = lines(three).length; await wait(1500); ok('“no, wait” holds it', lines(three).length === held, `${held} ${lines(three).length}`)
  await S.post('/stop'); await wait(500); const stopped = lines(three).length; await wait(1500); ok('Stop ends it, and the file is whole', lines(three).length === stopped && texts(three).at(-1) === 'Quokka.')

  await idle(); const keys = file('passwords.docx'); await tell(`paper 1 in ${keys} #4`); await until(() => said(/Done/), 15000); await idle(); ok('a file with passwords stays closed, and nobody is sent back to it', !lines(keys).length && news().some(x => x.status === 'error') && !news().some(x => /nothing forbids going on/.test(x.text ?? '')), JSON.stringify(news()))
  ok('no log has anything of the files', !/Zanzibar|Quokka|line \d/.test(logs())); await S.post('/past', { clear: true }); await wait(300); ok('deleted history takes the job and its files along', !job().files?.length, JSON.stringify(job()))
} catch (e) { console.log('ERROR', e.stack, S.out.slice(-2000)); checks.push(false) }
bar.close(); const left = await S.close(); ok('nothing is left running', !left.length, left.join(' | ')); console.log(`filejobs: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
