// What only a real Claude Code can show: it takes its setup from files, keeps no copy of the conversation, can still
// shorten a long one, and asks before a helper uses a tool. Usage: node test/session.mjs [model]
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Claudius } from '../core/claudius.mjs'
import { PracticeDesk } from '../core/practice.mjs'

// Settings of a Claude Code session that this was started from do not belong here.
for (const k of Object.keys(process.env)) if (/^(CLAUDE|MCP_)/.test(k) && !/^CLAUDE_(CONFIG_DIR$|CODE_(USE_|SKIP_|GIT_BASH|API_KEY_HELPER))/.test(k)) delete process.env[k]
if (process.env.ANTHROPIC_BASE_URL === 'https://api.anthropic.com') delete process.env.ANTHROPIC_BASE_URL
// A temporary folder of its own, so that whatever Claude Code keeps of these sessions can be told apart from everything else.
const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qh-s-'))); process.env.TMPDIR = base
const model = process.argv[2] ?? 'haiku', checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }, wait = ms => new Promise(r => setTimeout(r, ms))
const kept = () => { const all = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'projects'); return existsSync(all) ? readdirSync(all).filter(f => f.includes(path.basename(base).replace(/[^a-z0-9]/gi, '-'))).map(f => path.join(all, f)) : [] }
const turn = (q, text) => new Promise(r => { let words = ''; const w = t => { words += t }; q.session.on('words', w); q.session.once('turnEnd', m => { q.session.off('words', w); r(m.is_error ? `ERROR ${m.result}` : words) }); q.tell(text) })
setTimeout(() => { console.log('ERROR took too long'); process.exit(1) }, 150000).unref()
try {
  process.env.CLAUDIUS_LONG = '1'; process.env.CLAUDIUS_REST = '300'
  const desk = new PracticeDesk({ stepMs: 20 }), q = new Claudius({ driver: desk, model, effort: 'low', instructions: 'My favourite town is Bern.' }); await q.start(); let said = await turn(q, 'What is my favourite town? One word.')
  ok('it knows what is in the setup files', /Bern/.test(said), said)
  const seen = spawnSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8' }).stdout, own = seen.split('\n').find(l => l.trim().startsWith(`${q.session.child.pid} `))
  ok('ps shows neither the key to the hands nor what is remembered', own?.includes('setup.json') && !seen.includes(q.token) && !own.includes('Bern'), `${own?.length} letters`)
  let tidied = null; q.session.on('tidied', t => { tidied = t }); said = await turn(q, 'Move one card to the left tray. Then remember the word “lantern” for later in this talk.'); ok('the hands work', desk.cards.filter(c => c.tray === 'left').length === 1, said.trim().slice(0, 80))
  for (let i = 0; i < 400 && !(tidied && !q.session.busy); i++) await wait(100); ok('a long conversation can still be shortened', tidied, JSON.stringify(tidied))
  said = await turn(q, 'Which word should you remember, and which town do I like? Only the two words.'); ok('and it still knows both parts', /lantern/i.test(said) && /Bern/.test(said), said)
  const files = q.session.dir, gone = new Promise(r => q.session.once('closed', r)); await q.close(); await gone; ok('its setup files are gone', !existsSync(files)); ok('Claude Code kept no copy of the conversation', !kept().length, kept().join())

  // The way a helper will work: built-in tools, in a folder of its own, asking us.
  const cwd = path.join(base, 'own'); mkdirSync(cwd); const asked = [], h = new Claudius({ driver: new PracticeDesk(), model, effort: 'low', job: 'j1', name: 'Notes', attended: false, prompt: 'You write files when asked. Use the Write tool, with the whole path. If it is refused, say so and stop.', session: { cwd, tools: ['Write'], onAsk: ({ tool, input }) => { asked.push([tool, path.basename(input.file_path)]); return /yes\.txt$/.test(input.file_path) } } })
  await h.start(); await turn(h, `Write the word hello into ${path.join(cwd, 'yes.txt')}`); await turn(h, `Write the word hello into ${path.join(cwd, 'no.txt')}`)
  ok('it asks before a tool is used', asked.some(a => a[1] === 'yes.txt') && asked.some(a => a[1] === 'no.txt'), JSON.stringify(asked)); ok('yes lets it write', existsSync(path.join(cwd, 'yes.txt')) && /hello/.test(readFileSync(path.join(cwd, 'yes.txt'), 'utf8'))); ok('no does not', !existsSync(path.join(cwd, 'no.txt')))
  const end = new Promise(r => h.session.once('closed', r)); await h.close(); await end; const left = () => readdirSync(base).some(f => f.startsWith('qh-')); for (let i = 0; i < 30 && left(); i++) await wait(100)        // the small one that checks whether a job is finished ends a moment later
  ok('nothing is left in the temporary folder', !left(), readdirSync(base).join()); ok('and still no copy of a conversation', !kept().length)
  // That this check can fail at all: with keep, there is one.
  const k = new Claudius({ driver: new PracticeDesk(), model, effort: 'low', session: { keep: true } }); await k.start(); await turn(k, 'Say hello.'); const last = new Promise(r => k.session.once('closed', r)); await k.close(); await last
  ok('a helper that has to go on later does keep one', kept().length === 1); for (const f of kept()) rmSync(f, { recursive: true, force: true })
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
rmSync(base, { recursive: true, force: true }); console.log(`session: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) ? 0 : 1)
