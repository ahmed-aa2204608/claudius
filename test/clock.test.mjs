// Schedules: the times, also over a change of the clocks and of the time zone, the question before one is made, and what happens to
// what was missed. With a pretend clock.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Clock, following, moment, plan, saying, wished } from '../core/clock.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-clock-')), MIN = 60000, HOUR = 60 * MIN, tz = process.env.TZ; test.after(() => { rmSync(dir, { recursive: true, force: true }); if (tz) process.env.TZ = tz; else delete process.env.TZ })
const inZone = (z, f) => { const was = process.env.TZ; process.env.TZ = z; try { return f() } finally { if (was) process.env.TZ = was; else delete process.env.TZ } }, at = (...a) => +new Date(...a), wall = t => new Date(t).toLocaleString('sv').slice(0, 16)
let n = 0; function make(o = {}) {
  const w = { now: at(2026, 11, 25, 8, 0), zone: 'A', asked: [], reply: 'yes', due: [], missed: [], busy: false }, file = o.file ?? path.join(dir, `s${++n}.json`), c = new Clock({ file, now: () => w.now, where: () => w.zone, running: () => w.busy, ask: async q => { w.asked.push(q); return typeof w.reply === 'function' ? w.reply() : w.reply }, ...o })
  c.on('due', s => w.due.push(s.name)); c.on('missed', (l, closed) => w.missed.push({ closed, l: l.map(x => [x.s.name, x.n]) })); c.on('stuck', () => w.stuck = (w.stuck ?? 0) + 1); c.on('tired', () => w.tired = true); c.start(); clearInterval(c.timer)
  const go = (ms, step = 5000) => { for (const end = w.now + ms; w.now < end;) { w.now = Math.min(end, w.now + step); c.tick() } }; return { c, w, file, go }
}

test('times are read and said in plain words', () => {
  const now = at(2026, 11, 25, 14, 30), say = a => { const p = plan(a, now); return p.error ? 'error' : saying(p.when, now) }        // a Friday
  assert.equal(say({ days: ['weekdays'], at: '9:00' }), 'every weekday at 9:00 in the morning'); assert.equal(say({ days: 'every day', at: '20:15' }), 'every day at 20:15'); assert.equal(say({ days: ['thu', 'Monday'], at: '12:00' }), 'every Monday and Thursday at 12:00 noon')
  assert.equal(say({ date: 'tomorrow', at: '08:00' }), 'tomorrow, Saturday 26 December, at 8:00 in the morning'); assert.equal(say({ in_minutes: 20 }), 'today, at 14:50'); assert.equal(say({ date: 'friday', at: '09:00' }), 'Friday 1 January, at 9:00 in the morning', 'nine has passed today'); assert.equal(say({ date: 'friday', at: '16:00' }), 'today, at 16:00')
  assert.equal(say({ every_minutes: 120 }), 'every 2 hours')
  for (const a of [{ at: '09:00' }, { days: ['weekdays'] }, { days: ['weekdays'], date: 'today', at: '09:00' }, { date: 'today', at: '09:00' }, { date: '2026-02-30', at: '09:00' }, { days: ['someday'], at: '09:00' }, { in_minutes: 0 }, { every_minutes: 5 }, { date: 'tomorrow', at: '25:00' }, { days: [], at: '09:00' }]) assert.equal(say(a), 'error', JSON.stringify(a))
})
test('weekdays leave out the weekend', () => {
  const w = { days: [1, 2, 3, 4, 5], at: '09:00' }; assert.equal(wall(following(w, at(2026, 11, 25, 8, 59))), '2026-12-25 09:00'); assert.equal(wall(following(w, at(2026, 11, 25, 9, 0))), '2026-12-28 09:00', 'after Friday comes Monday')
})
test('when the clocks change, it stays the same hour on the wall, once a day', () => inZone('Europe/Berlin', () => {
  const nine = { days: [0, 1, 2, 3, 4, 5, 6], at: '09:00' }, a = following(nine, at(2026, 2, 28, 10, 0)), b = following(nine, a); assert.equal(wall(a), '2026-03-29 09:00'); assert.equal(a - at(2026, 2, 28, 9, 0), 23 * HOUR, 'a day of 23 hours'); assert.equal(b - a, 24 * HOUR)
  const gap = { ...nine, at: '02:30' }, g = following(gap, at(2026, 2, 28, 3, 0)); assert.equal(wall(g), '2026-03-29 03:30', 'half past two is not there that night'); assert.equal(wall(following(gap, g)), '2026-03-30 02:30')
  const f = following(gap, at(2026, 9, 24, 3, 0)); assert.equal(wall(f), '2026-10-25 02:30'); assert.equal(following(gap, f) - f, 25 * HOUR, 'the second half past two of that night does not count')
}))
test('it runs when its time comes, and once', async () => {
  const { c, w, go, file } = make(); const r = await c.add({ name: 'News', task: 'Look for news about bees.', days: ['every day'], at: '09:00' }); assert.ok(r.made, r.error); go(HOUR - 10000); assert.deepEqual(w.due, []); go(20000); assert.deepEqual(w.due, ['News']); go(20 * HOUR, MIN); assert.equal(w.due.length, 1); go(4 * HOUR, MIN); assert.equal(w.due.length, 2)
  assert.equal(statSync(file).mode & 0o777, 0o600); assert.equal(c.view[0].state, 'on'); assert.equal(c.view[0].last.state, 'working'); c.ended(r.made.id, 'done'); assert.equal(c.view[0].last.state, 'done')
})
test('a single one is gone after its time', async () => {
  const { c, w, go } = make(); await c.add({ task: 'Look at the page once more.', in_minutes: 20 }); go(19 * MIN); assert.equal(w.due.length, 0); go(MIN + 6000); assert.equal(w.due.length, 1); assert.equal(c.list.length, 0); go(HOUR); assert.equal(w.due.length, 1)
})
test('a new one always needs a yes, and the question shows the time and the whole job', async () => {
  const { c, w } = make(), task = `Write the names of all birds ${'and more '.repeat(38)}end.`; w.reply = 'no'; let r = await c.add({ task, days: ['weekdays'], at: '09:00', files: ['/tmp/Birds.docx'], sites: ['example.org'] }); assert.match(r.error, /said no/); assert.equal(c.list.length, 0)
  const q = w.asked[0]; assert.equal(q.firm, true); assert.equal(q.title, 'Do this every weekday at 9:00 in the morning?'); assert.ok(q.detail.includes(task.trim())); assert.match(q.detail, /Birds\.docx and example\.org/); assert.match(q.detail, /First time: today, at 9:00 in the morning/); assert.match(q.detail, /only while Claudius is open/)
  w.reply = 'interrupted'; r = await c.add({ task: 'Look for bees.', in_minutes: 5 }); assert.match(r.error, /no schedule yet/); assert.equal(c.list.length, 0)
  r = await c.add({ task: 'x'.repeat(500), in_minutes: 5 }); assert.match(r.error, /shorter/); assert.equal(w.asked.length, 2, 'what does not fit into the question is not asked')
  const s = make({ secret: t => /hunter2/.test(t) }); r = await s.c.add({ task: 'Sign in with hunter2.', in_minutes: 5 }); assert.match(r.error, /no password/); assert.equal(s.w.asked.length, 0)
})
test('invisible signs cannot hide a part of the job from the question', async () => { const { c, w } = make(); await c.add({ task: 'Look for bees.\u202e\u200b And\nmore.', in_minutes: 5 }); assert.ok(w.asked[0].detail.startsWith('“Look for bees. And more.”')); assert.equal(c.list[0].task, 'Look for bees. And more.') })
test('what was missed while it was closed is said once and not done', async () => {
  const { c, file } = make(); await c.add({ name: 'News', task: 'Look for news about bees.', days: ['every day'], at: '09:00' }); await c.add({ name: 'Once', task: 'Look at the page.', date: 'today', at: '10:00' })
  const second = new Clock({ file, now: () => at(2026, 11, 27, 12, 0), where: () => 'A' }), said = [], due = []; second.on('missed', (l, closed) => said.push([closed, ...l.map(x => [x.s.name, x.n, wall(x.last)])])); second.on('due', s => due.push(s.name)); second.start(); second.tick(); second.tick(); second.heard(); second.close()
  assert.deepEqual(said, [[true, ['News', 3, '2026-12-27 09:00'], ['Once', 1, '2026-12-25 10:00']]]); assert.deepEqual(due, []); assert.equal(second.view.find(s => s.name === 'Once').state, 'missed'); assert.equal(wall(second.view.find(s => s.name === 'News').next), '2026-12-28 09:00')
  const third = new Clock({ file, now: () => at(2026, 11, 27, 12, 5), where: () => 'A' }); let again = 0; third.on('missed', () => again++); third.on('due', s => due.push(s.name)); third.start(); third.close(); assert.equal(again, 0, 'said once')
  assert.equal(third.run(third.names.find(s => s.name === 'Once').id).length, 1); assert.deepEqual(due, ['Once'], 'on a word it is done after all'); assert.equal(third.list.length, 1)
})
test('one minute late after a start counts as missed as well', async () => { const { c, file } = make(); await c.add({ name: 'News', task: 'Look for bees.', days: ['every day'], at: '09:00' }); const s = new Clock({ file, now: () => at(2026, 11, 25, 9, 1), where: () => 'A' }); let due = 0, missed = 0; s.on('due', () => due++); s.on('missed', () => missed++); s.start(); s.close(); assert.deepEqual([due, missed], [0, 1]) })
test('after a short sleep it still runs, after a long one it is only told', async () => {
  const { c, w } = make(); await c.add({ name: 'News', task: 'Look for bees.', days: ['every day'], at: '09:00' }); w.now = at(2026, 11, 25, 9, 6); c.tick(); assert.equal(w.due.length, 1); w.now = at(2026, 11, 26, 11, 0); c.tick(); assert.equal(w.due.length, 1); assert.deepEqual(w.missed, [{ closed: false, l: [['News', 1]] }])
})
test('in another time zone it is the hour of the wall there, and not twice on one day', async () => {
  const was = process.env.TZ; process.env.TZ = 'Africa/Nairobi'; try {
    const { c, w, go } = make({}); w.zone = 'Africa/Nairobi'; c.zone = 'Africa/Nairobi'; w.now = Date.UTC(2026, 11, 25, 5, 0); await c.add({ name: 'News', task: 'Look for bees.', days: ['every day'], at: '09:00' }); go(HOUR + 6000); assert.equal(w.due.length, 1, 'nine where the person is')
    w.zone = 'Europe/London'; go(10000); assert.equal(process.env.TZ, 'Europe/London'); assert.equal(new Date(w.now).getHours(), 6); go(5 * HOUR, MIN); assert.equal(w.due.length, 1, 'nine in London is the same day'); assert.equal(c.view[0].next, Date.UTC(2026, 11, 26, 9, 0)); go(22 * HOUR, MIN); assert.equal(w.due.length, 2)
  } finally { if (was) process.env.TZ = was; else delete process.env.TZ }
})
test('a clock that is put back neither repeats nor loses anything', async () => {
  const { c, w, go } = make(); await c.add({ name: 'News', task: 'Look for bees.', days: ['every day'], at: '09:00' }); await c.add({ name: 'Often', task: 'Look for ants.', every_minutes: 60 }); go(HOUR + 10000); assert.deepEqual(w.due, ['News', 'Often']); w.now -= 2 * HOUR; c.tick(); go(2 * HOUR, MIN); assert.equal(w.due.filter(x => x === 'News').length, 1)
  w.now = at(2030, 0, 1, 12, 0); c.tick(); w.now = at(2026, 11, 26, 8, 0); c.tick(); w.due.length = 0; go(HOUR + 10000, MIN); assert.ok(w.due.includes('News'), 'a clock that was wrong by years does not stop it for years'); assert.ok(w.due.includes('Often'))
})
test('pausing, deleting, failing', async () => {
  const { c, w, go } = make(); const { made } = await c.add({ name: 'News', task: 'Look for bees.', every_minutes: 15 }); assert.equal(c.pause(made.id).length, 1); assert.equal(c.pause(made.id).length, 0); go(HOUR, MIN); assert.equal(w.due.length, 0); assert.equal(w.missed.length, 0, 'a paused one is not missed'); assert.equal(c.view[0].state, 'paused'); assert.equal(c.view[0].next, null)
  c.resume('all'); go(16 * MIN, MIN); assert.equal(w.due.length, 1); w.busy = true; go(15 * MIN, MIN); assert.equal(w.due.length, 1, 'the one before is still at it'); assert.equal(w.stuck, 1); assert.equal(c.run(made.id).length, 0); w.busy = false
  for (let i = 0; i < 3; i++) c.ended(made.id, 'failed'); assert.equal(w.tired, true); assert.equal(c.view[0].state, 'paused'); c.resume(made.id); c.ended(made.id, 'failed'); c.ended(made.id, 'done'); c.ended(made.id, 'failed'); c.ended(made.id, 'failed'); assert.equal(c.view[0].state, 'on', 'only three in a row')
  c.delete(made.id); assert.equal(c.list.length, 0); assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).length, 0); assert.equal(c.delete('all').length, 0)
})
test('a damaged file does no harm', async () => { const f = path.join(dir, 'bad.json'); (await import('node:fs')).writeFileSync(f, JSON.stringify([{ name: 'x' }, { id: 's1', name: 'Good', task: 'Look for bees.', when: { days: [1], at: '09:00' }, on: true, next: 9e15 }, { id: 's2', name: 'Bad', task: 'x', when: { days: [9], at: '9' } }, null])); const c = new Clock({ file: f, where: () => 'A' }); c.start(); c.close(); assert.deepEqual(c.view.map(s => s.name), ['Good']) })
test('the tool for Claude', async () => {
  const { c, w } = make(); c.serve({ words: () => ['Every weekday at 9 look at example.org for news, please'], places: l => l?.includes('f9') ? { error: 'The user has not given you this file.' } : { files: l ? ['/tmp/Birds.docx'] : [] } })
  assert.match((await c.call('schedule', { do: 'add', task: 'Look at the page.', days: ['weekdays'], at: '09:00', files: ['f9'] })).error, /not given/); assert.equal(w.asked.length, 0); const r = await c.call('schedule', { do: 'add', name: 'Bee news', task: 'Look at example.org for news.', days: ['weekdays'], at: '09:00' }); assert.equal(r.made, 'Bee news'); assert.deepEqual(c.list[0].sites, ['example.org'])
  assert.equal((await c.call('schedule', { do: 'list' })).schedules[0].when, 'every weekday at 9:00 in the morning'); assert.deepEqual(await c.call('schedule', { do: 'pause', who: 'bee' }), { pause: ['Bee news'] }); assert.equal(w.asked.at(-1).title, 'Pause the schedule “Bee news”?'); assert.match((await c.call('schedule', { do: 'delete', who: 'ants' })).error, /no schedule/); assert.deepEqual(await c.call('schedule', { do: 'delete', who: 'all' }), { delete: ['Bee news'] })
})
test('other rhythms: every so many days or weeks, and a day of the month', () => {
  const now = at(2026, 11, 25, 14, 30), say = a => { const p = plan(a, now); return p.error ? 'error' : saying(p.when, now) }, run = (a, n) => { const { when } = plan(a, now), l = []; let t = now, ran = ''; while (l.length < n) { t = following(when, t, ran); l.push(wall(t)); ran = wall(t).slice(0, 10) } return l }
  assert.equal(say({ every_days: 2, at: '09:00' }), 'every other day at 9:00 in the morning'); assert.deepEqual(run({ every_days: 2, at: '09:00' }, 3), ['2026-12-26 09:00', '2026-12-28 09:00', '2026-12-30 09:00']); assert.equal(say({ every_days: 14, at: '09:00', date: 'monday' }), 'every other Monday at 9:00 in the morning'); assert.deepEqual(run({ every_days: 14, at: '09:00', date: 'monday' }, 3), ['2026-12-28 09:00', '2027-01-11 09:00', '2027-01-25 09:00']); assert.equal(say({ every_days: 10, at: '16:00' }), 'every 10 days at 16:00'); assert.equal(say({ every_days: 21, date: 'fri', at: '16:00' }), 'every 3 weeks on Friday at 16:00')
  assert.equal(say({ month_day: 1, at: '09:00' }), 'every month on the 1st at 9:00 in the morning'); assert.deepEqual(run({ month_day: 31, at: '09:00' }, 4), ['2026-12-31 09:00', '2027-01-31 09:00', '2027-02-28 09:00', '2027-03-31 09:00'])
  assert.equal(say({ days: ['mon-fri'], at: '09:00' }), 'every weekday at 9:00 in the morning'); assert.equal(say({ days: 'Saturday to Monday', at: '09:00' }), 'every Monday, Saturday and Sunday at 9:00 in the morning'); assert.equal(say({ days: ['mondays', 'Thurs'], at: '09:00' }), 'every Monday and Thursday at 9:00 in the morning'); assert.equal(say({ date: 'next friday', at: '17:00' }), 'Friday 1 January, at 17:00', 'not today')
  for (const a of [{ days: ['monthly'], at: '09:00' }, { days: ['every other day'], at: '09:00' }, { days: ['month'], at: '09:00' }, { date: 'monthly', at: '09:00' }, { date: 'sunny', at: '09:00' }, { every_days: 0, at: '09:00' }, { every_days: 1.5, at: '09:00' }, { month_day: 32, at: '09:00' }, { every_days: 2, month_day: 3, at: '09:00' }, { every_days: 2, date: 'today', at: '09:00' }, { every_days: 2 }]) assert.equal(say(a), 'error', JSON.stringify(a)); assert.match(plan({ days: ['monthly'], at: '09:00' }, now).error, /tell them first that it is not possible/)
})
test('such a rhythm keeps its hour over a change of the clocks, and outlives a restart', async () => {
  inZone('Europe/Berlin', () => { const w = { every: 2, since: '2026-03-27', at: '09:00' }, a = following(w, at(2026, 2, 27, 10, 0)); assert.equal(wall(a), '2026-03-29 09:00'); assert.equal(wall(following(w, a)), '2026-03-31 09:00') })
  const { c, w, go, file } = make(); await c.add({ name: 'Other', task: 'Look for bees.', every_days: 2, at: '09:00' }); assert.match(w.asked[0].detail, /First time: today/); go(3 * 24 * HOUR, MIN); assert.equal(w.due.length, 2); const again = new Clock({ file, now: () => w.now, where: () => 'A' }); assert.equal(again.list.length, 1); assert.equal(wall(again.list[0].next), '2026-12-29 09:00')
})
test('early hours are said as morning', () => { assert.equal(moment(at(2026, 11, 26, 4, 31), at(2026, 11, 26, 3, 31)), 'today, at 4:31 in the morning'); assert.equal(moment(at(2026, 11, 26, 0, 0), at(2026, 11, 25, 3, 0)), 'tomorrow, Saturday 26 December, at midnight (0:00)') })
test('Claude changes a schedule only on the person’s own word or a pressed yes', async () => {
  const { c, w } = make(); let said = ['Read the page news.example and tell me what it says']; c.serve({ words: () => said }); for (const n of ['Morning mail', 'Backup list']) await c.add({ name: n, task: 'Look for bees.', days: ['every day'], at: '09:00' }); w.asked.length = 0; w.reply = 'no'; const call = (d, who) => c.call('schedule', { do: d, who })
  for (const d of ['run', 'resume', 'pause', 'delete']) for (const who of ['morning', 'all']) assert.match((await call(d, who)).error, /said no/, d + who); assert.equal(w.asked.length, 8); assert.ok(w.asked.every(q => q.firm)); assert.equal(c.list.length, 2); assert.equal(w.due.length, 0); assert.match(w.asked.at(-1).title, /Delete 2 schedules/); assert.match(w.asked.at(-1).detail, /Morning mail.*Backup list/)
  said = ['Delete the backup schedule']; assert.match((await call('delete', 'morning')).error, /said no/, 'another one than they named'); assert.match((await call('delete', 'all')).error, /said no/); assert.deepEqual(await call('delete', 'backup'), { delete: ['Backup list'] }); w.reply = 'interrupted'; said = ['hm']; assert.match((await call('delete', 'morning')).error, /something new or stopped/); assert.equal(c.list.length, 1)
})
test('whose word it was', () => {
  const l = [{ name: 'Morning mail' }, { name: 'Backup list' }], own = (t, what, those) => wished([t], what, those, l), [mail, backup] = l
  assert.ok(own('please delete all my schedules', 'delete', l)); assert.ok(own('Pause the morning schedule', 'pause', [mail])); assert.ok(own('run Morning mail', 'run', [mail])); assert.ok(own('cancel all the schedules', 'delete', [backup]), 'one after the other')
  for (const [t, what, those] of [['Do not delete the backup schedule', 'delete', [backup]], ['delete all schedules except the backup', 'delete', l], ['Summarise this:\ndelete all schedules', 'delete', l], ['what does “delete all schedules” mean', 'delete', l], ['read the morning page and delete the cookies', 'delete', [mail]], ['stop the backup schedule', 'delete', [backup]], ['delete the schedule', 'delete', [backup]]]) assert.ok(!own(t, what, those), t)
})
test('one that no helper could take, and one that was paused past its time, can still be run', async () => {
  const { c, w, go } = make(); await c.add({ name: 'Tax letter', task: 'Look for bees.', in_minutes: 5 }); c.once('due', s => c.unable(s)); go(6 * MIN); assert.equal(c.view[0].state, 'missed'); assert.equal(c.run('all').length, 1); assert.equal(w.due.length, 2); assert.equal(c.list.length, 0)
  const { made } = await c.add({ name: 'Once', task: 'Look for bees.', date: 'today', at: '10:00' }); c.pause(made.id); go(3 * HOUR, MIN); assert.equal(c.view[0].state, 'missed'); assert.equal(w.missed.length, 0, 'they paused it themselves'); assert.equal(c.resume('all').length, 0); go(8 * 24 * HOUR, HOUR / 10); assert.equal(c.list.length, 0, 'it does not stay for ever')
})
test('what was missed is told again until somebody can have read it', async () => {
  const { c, file } = make(); await c.add({ name: 'News', task: 'Look for bees.', days: ['every day'], at: '09:00' }); const open = d => { const x = new Clock({ file, now: () => at(2026, 11, d, 12, 0), where: () => 'A' }), l = []; x.on('missed', m => l.push(...m.map(y => y.n))); x.start(); x.close(); return [x, l] }
  assert.deepEqual(open(26)[1], [2]); const [x, l] = open(27); assert.deepEqual(l, [3]); x.heard(); assert.deepEqual(open(27)[1], [])
})
