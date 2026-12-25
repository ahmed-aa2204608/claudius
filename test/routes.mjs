// What the bar sends for files, earlier talk, helpers, lessons and settings, through the whole service, with stand-ins for Claude
// and the screen driver: each of it has to reach the real code. Usage: node test/routes.mjs
import { service, wait } from './service.mjs'

const checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, good ? '' : extra) }
const S = await service({ port: Number(process.env.CLAUDIUS_PORT) || 5177, access: 'full' })
try {
  const bar = await S.bar(), last = type => bar.got.findLast(m => m.type === type), until = async (f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) { const x = f(); if (x) return x } return null }
  ok('a new bar hears of files, helpers and earlier talk', await until(() => last('files') && last('jobs') && last('past')))
  for (const a of [{ browser: 'separate' }, { browser: 'theirs' }, { countdown: 10 }, { countdown: 'wait' }]) { const [k, v] = Object.entries(a)[0]; ok(`settings: ${k} ${v}`, await S.post('/settings', a) === 204 && await until(() => last('settings')?.[k] === v)) }
  ok('settings: no other countdown', await S.post('/settings', { countdown: 0 }) === 400)
  await S.post('/tell', { text: 'send this #1' }); const q = await until(() => bar.open); ok('with “wait”, a risky step has no time that runs out', q && !q.ms, JSON.stringify(q)); await S.post('/answer', { id: q?.id, reply: 'no' }); await S.post('/stop')
  ok('settings: countdown 4', await S.post('/settings', { countdown: 4 }) === 204); await wait(300); await S.post('/tell', { text: 'send this #2' }); const r = await until(() => bar.open); ok('with 4, it has four seconds', r?.ms === 4000, JSON.stringify(r)); await S.post('/stop'); await wait(300)
  ok('files: one that is not there gives a note', await S.post('/files', { add: ['/nowhere/at-all.txt'] }) === 204 && await until(() => last('note'))); ok('files: all taken back', await S.post('/files', { remove: 'all' }) === 204)
  ok('past: a page', await S.post('/past', { find: 'send' }) === 204 && await until(() => last('past')?.find === 'send' && last('past').list.length))
  ok('lesson: none is there', await S.post('/lesson', { go: 'next' }) === 409)
  ok('jobs: a helper begins', await S.post('/jobs', { start: 'think 60000 #3' }) === 204); const j = await until(() => last('jobs')?.list[0])
  ok('jobs: new words from its row', j && await S.post('/jobs', { id: j.id, tell: 'only the first #4' }) === 204); ok('jobs: Stop from its row', await S.post('/jobs', { id: j?.id, stop: true }) === 204 && await until(() => last('jobs').list[0]?.state === 'stopped'))
  ok('jobs: its row is closed', await S.post('/jobs', { id: j?.id, close: true }) === 204 && await until(() => !last('jobs').list.length)); ok('jobs: one that is not there', await S.post('/jobs', { id: 'none', stop: true }) === 409)
  ok('past: all of it is deleted', await S.post('/past', { clear: true }) === 204 && await until(() => last('past')?.list.length === 0)); bar.close()
} finally { await S.close?.() }
console.log(`routes: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
