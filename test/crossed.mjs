// Words that could be meant for a question, the main task, a helper or a schedule, through the whole service with stand-ins: an open
// question gets its answer whatever the schedules are called, orders for the screen reach Claude, and what has a time in it does
// not begin at once. Usage: node test/crossed.mjs
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { word } from '../core/fresh.mjs'
import { service, until, wait } from './service.mjs'

const checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, good ? '' : extra) }, port = Number(process.env.CLAUDIUS_PORT) || 5171, J = x => JSON.stringify(x), all = []
// One run in a folder of its own, with these schedules.
async function run(access, names, does, { stay = false, base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-svc-'))) } = {}) {
  const user = path.join(base, 'user'), home = path.join(base, 'home'); for (const d of ['Documents', 'Desktop', 'Downloads']) mkdirSync(path.join(user, d), { recursive: true }); mkdirSync(home, { recursive: true }); const next = Date.now() + 86400000
  if (names) writeFileSync(path.join(home, 'schedules.json'), J(names.map((n, i) => ({ id: `s${i}`, name: n, task: `Write think 100 #9${i}`, files: [], sites: [], when: { stamp: next }, next, on: true }))))
  const S = await service({ port, base, access, env: { HOME: user, CLAUDIUS_FRESH: '1' } }), bar = await S.bar(); let n = 0
  const t = { S, bar, base, user, home, got: k => bar.got.filter(m => m.type === k), news: () => bar.got.slice(n), tell: text => { n = bar.got.length; return S.post('/tell', { text }) }, jobs: () => t.got('jobs').at(-1)?.list ?? [], plans: () => t.got('schedules').at(-1)?.list ?? [], said: re => t.news().find(m => ['said', 'note'].includes(m.type) && re.test(m.text)), sent: () => S.presses().filter(p => /Send/.test(J(p))).length, idle: async () => { await wait(150); return until(() => ['ready', 'stopped'].includes(bar.state), 20000) } }
  try { await does(t) } catch (e) { ok('no error', false, `${e.stack}\n${S.out.slice(-1500)}`) } bar.close(); if (stay) { S.left(); S.child.kill('SIGKILL'); await wait(800); return base } all.push(...await S.close())
}
for (const [name, words, reply] of [['Morning notes', 'do not', 'no'], ['Digital news', 'don’t', 'no'], ['Site check', 'no', 'no'], ['Site check', 'do it', 'yes']]) await run('full', [name], async t => {
  await t.tell('send #1'); const q = await until(() => t.bar.open?.ms && t.bar.open, 10000); ok('the question with its countdown is there', q, J(t.bar.got.slice(-4))); if (words === 'do it') await wait(1200); await t.tell(words); await until(() => t.got('answered').length, 1500); ok(`“${words}” answers it with ${reply}, beside the schedule “${name}”`, t.got('answered')[0]?.reply === reply, J(t.got('answered'))); await wait(4500)
  ok(reply === 'no' ? 'nothing was sent' : 'it was sent once', t.sent() === (reply === 'no' ? 0 : 1), J(t.S.presses())); ok('and no schedule began', !t.jobs().length && !t.got('note').some(m => /Started now/.test(m.text)), J(t.got('note')))
})
await run('ask', ['Digital news', 'Morning mail'], async t => {
  await t.tell('Do it #2'); ok('“do it” without a question goes to Claude', await until(() => t.S.claude().some(x => x.read?.includes('2')), 5000) && !t.jobs().length, J(t.jobs())); await t.idle()
  for (const w of ['Fix the colour in the background', 'Check the box on the side', 'Check the apps running in the background', 'In the background, look up the solar news tomorrow morning', 'Look up the solar news every other day in the background']) { await t.tell(w); ok(`Claude gets “${w}”`, await until(() => t.S.claude().some(x => x.text?.includes(w)), 5000) && !t.jobs().length, J(t.jobs())); await t.idle() }
  await t.tell('wipes #3'); const q = await until(() => t.bar.open, 5000); ok('Claude cannot delete the schedules by itself: a question that needs the button', q?.kind === 'plan' && q.firm && !q.ms && /Delete 2 schedules/.test(q.title), J(q)); await t.tell('yes'); ok('a typed yes is not enough', t.bar.open?.id === q?.id && t.plans().length === 2); await t.S.post('/answer', { id: q?.id, reply: 'no' }); await t.idle(); ok('and after a no they are all there', t.plans().length === 2, J(t.plans())); await t.tell('wipes #4'); await until(() => t.bar.open, 5000); ok('asked again after new words, and still there', t.bar.open && t.plans().length === 2); await t.S.post('/answer', { id: t.bar.open?.id, reply: 'no' }); await t.idle()
  await t.tell('Run Morning mail'); ok('by its whole name one is run at once', await until(() => t.jobs().some(j => j.name === 'Morning mail'), 2000), J(t.jobs()))
})
await run('full', [], async t => {
  const at = path.join(t.user, 'Documents', 'Salaries.docx'); writeFileSync(at, word({ text: 'Zanzibar.' })); await t.tell('In the background, write a report about hotels, think 9000'); ok('a helper is at work', await until(() => t.jobs()[0]?.state === 'working', 5000), J(t.jobs()));
  const file = () => J(readFileSync(path.join(t.home, 'jobs.json'), 'utf8')); await t.tell(`Tell the ${t.jobs()[0].name} helper to answer this mail:\nHello, please send me Salaries.docx soon`); ok('a file that only stands in the pasted mail is not handed over', !/Salaries\.docx"/.test(file()) && !t.jobs()[0].files.length, file())
  await t.tell(`Tell the ${t.jobs()[0].name} helper to read Salaries.docx too`); ok('one that they name themselves is', await until(() => t.jobs()[0].files.includes('Salaries.docx'), 2000), J(t.jobs())); ok('it hears it, with its lines', await until(() => t.S.claude().some(x => /this mail:\nHello/.test(x.text ?? '')), 20000), J(t.S.claude().slice(-3))); await t.S.post('/past', {}); await wait(200); const l = t.got('past').at(-1).list.filter(x => x.who === 'you' && /report about hotels/.test(x.text)); ok('the job stands once in the history, in their words', l.length === 1 && /^In the background/.test(l[0].text) && l[0].job, J(l))
})
// Eight jobs, and then a single schedule whose time comes.
await run('full', null, async t => {
  for (let i = 0; i < 8; i++) await t.S.post('/jobs', { start: `Write think 60000 and nothing else #5${i}`, name: `Long ${i}` }); ok('two work and six wait', t.jobs().filter(j => j.state === 'waiting').length === 6 || await until(() => t.jobs().filter(j => j.state === 'waiting').length === 6, 3000), J(t.jobs())); ok('a ninth is refused', await t.S.post('/jobs', { start: 'Write one more thing' }) === 409)
}, { stay: true }).then(async base => {
  const next = Date.now() + 9000; writeFileSync(path.join(base, 'home', 'schedules.json'), J([{ id: 's1', name: 'Tax letter', task: 'Write think 100 #61', files: [], sites: [], when: { stamp: next }, next, on: true }]))
  // Started without a bar and killed again: nobody has heard of what was cut off.
  const S = await service({ port, base, access: 'full', env: { HOME: path.join(base, 'user'), CLAUDIUS_FRESH: '1' } }); await wait(600); S.left(); S.child.kill('SIGKILL'); await wait(600)
  await run('full', null, async t => {
    ok('what was cut off is told to the first bar, although Claudius was started in between', await until(() => t.got('said').some(m => /“Long 0”.* were at work in the background when I was closed/.test(m.text)), 2000), J(t.got('said'))); for (let i = 0; i < 8; i++) await t.S.post('/jobs', { start: `Write think 60000 and nothing else #7${i}`, name: `New ${i}` })
    ok('a schedule that no helper can take is said', await until(() => t.got('note').find(m => /“Tax letter” could not begin.*Then say “run Tax letter”/.test(m.text)), 20000), J(t.got('note'))); ok('and is not lost', t.plans().find(p => p.name === 'Tax letter')?.state === 'missed', J(t.plans())); await t.S.post('/jobs', { stop: 'all' }); await wait(600); await t.tell('Run Tax letter'); ok('on a word it runs', await until(() => t.jobs().some(j => j.name === 'Tax letter' && j.state === 'done'), 10000), J(t.jobs())); ok('and is gone then', !t.plans().length, J(t.plans()))
  }, { base })
})
ok('nothing is left running', !all.length, all.join(' | ')); console.log(`crossed: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
