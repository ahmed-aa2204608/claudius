// Pictures of the real Mac window with its real glass, on grounds of its own. Nothing else on the screen is in them.
// All of them take about seven minutes, so ask for some at a time.
// Usage: node design/window.mjs <folder with "Claudius Test.app"> <folder for the pictures> [only these states, or -] [only these looks]
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { real, wait } from '../test/real.mjs'
import { sheet, stage } from '../test/stage.mjs'

const [app, out, some, looks] = process.argv.slice(2), only = some === '-' ? null : some, look_ = l => !looks || looks.split(',').includes(l); if (!out) { console.log('Where is the app, and where should the pictures go?'); process.exit(1) } mkdirSync(out, { recursive: true })
const STEPS = ['Look up the flights on Thursday', 'Compare the three prices', 'Check the luggage rules', 'Tell me what it costs'], begin = [{ type: 'user', text: 'Find the cheapest flight on Thursday' }, { type: 'state', state: 'working' }], work = [...begin, { type: 'using', name: 'Chrome' }, { type: 'doing', text: 'Pressing “Search”' }], parts = done => ({ type: 'parts', done, all: 4, list: STEPS.map((text, i) => ({ text, state: i < done ? 'done' : 'open' })) }), done = text => [...work, { type: 'said', text }, { type: 'state', state: 'ready' }]
const TABLE = 'Sun Air is the cheapest, at 420.\n\n| Airline | Leaves | Price | Luggage |\n|---|---|---|---|\n| Sun Air | 08:10 | 420 | 23 kg |\n| Blue Wing | 11:45 | 455 | 23 kg |\n| Coastal | 19:20 | 480 | 30 kg |\n\n[All flights](https://www.example.com/flights)', ASK = { type: 'ask', id: 'q', kind: 'step', ms: 60000, title: 'Press “Send message”?', detail: 'On example.com. Text: “The table is booked for Thursday at 19:30.”' }
const JOBS = { type: 'jobs', list: [{ id: 1, name: 'Hotel prices', step: 'Reading example.com', state: 'working', done: 1, all: 3 }, { id: 2, name: 'Holiday list', state: 'done', result: 'I put 12 days in the list.' }] }, folded = b => b.js(`(document.body.dataset.kind==='full'&&document.getElementById('tips').click(),1)`)
// Each: what the service says, what is done then, and what the page remembers.
const STATES = {
  rest: { then: folded }, ready: {}, 'working-small': { say: [...work, parts(1)], then: folded }, working: { say: [...work, parts(1)] }, steps: { say: [...work, parts(1)], then: b => b.click('#count') }, paused: { say: [...work, parts(1), { type: 'state', state: 'paused' }] }, question: { say: [...work, ASK] }, answer: { say: [...done('It opens at nine.'), { type: 'next', list: ['Remind me at eight', 'Show Friday as well'] }] }, table: { say: done(TABLE) },
  tasks: { say: [JOBS], then: b => b.click('#jobs') }, settings: { then: b => b.js(`(native.open('settings'),1)`) }, voice: { then: async b => { await b.js(`(native.open('settings'),document.querySelector('#tabs [value=voice]').click(),1)`) } }, drop: { say: [{ type: 'files', list: [] }], then: b => b.js('(native.drag(true),1)') }, files: { say: [{ type: 'files', list: [{ id: 1, name: 'prices.csv', size: 1200 }, { id: 2, name: 'garden.jpg', size: 2400000 }] }] }, start: { start: { settings: { access: null } }, kept: { first: '1' } }
}
const LOOKS = { 'dark-white': {}, 'dark-colour': {}, 'dark-dark': {}, 'light-white': { theme: 'light' }, 'light-colour': { theme: 'light' }, 'light-dark': { theme: 'light' }, 'arabic-colour': { lang: 'ar' }, 'arabic-white': { theme: 'light', lang: 'ar' } }, OTHER = { 'older-white': { CLAUDIUS_OLD_GLASS: '1' }, 'older-colour': { CLAUDIUS_OLD_GLASS: '1' }, 'solid-colour': { CLAUDIUS_EYES: 'solid' }, 'sharp-white': { CLAUDIUS_EYES: 'sharp' } }, FEW = ['rest', 'ready', 'working-small', 'question', 'table', 'settings']
const all = {}, one = async (b, look, name) => {
  const s = STATES[name], ground = look.split('-')[1]; await b.fresh(s.start, { ...LOOKS[look], ...s.kept }); await b.js('(native.attending(true),native.focus(),1)'); if (s.say) b.say(...s.say); await wait(700); if (s.then) await s.then(b); await wait(1300)
  const f = path.join(out, `${look}-${name}.png`); await b.photo(ground, f, 560); (all[look] ??= []).push([name, f])
}
const wanted = n => !only || only.split(',').includes(n)
if (Object.keys(LOOKS).some(look_)) { const b = await real(app, { env: { CLAUDIUS_ALONG: '0.3' } }); for (const look of Object.keys(LOOKS).filter(look_)) for (const n of Object.keys(STATES).filter(wanted)) if (['dark-white', 'dark-colour', 'light-white'].includes(look) || only || FEW.includes(n)) await one(b, look, n); await b.close() }
for (const [look, env] of Object.entries(OTHER).filter(([l]) => look_(l))) { const b = await real(app, { env: { ...env, CLAUDIUS_ALONG: '0.3' } }); for (const n of FEW.filter(wanted)) await one(b, look, n); await b.close() }
const s = await stage(); for (const [look, items] of Object.entries(all)) { await sheet(s, path.join(out, `sheet-${look}.png`), items.map(([n, f]) => [n, readFileSync(f)]), { columns: 3, wide: 460, high: 379 }); console.log(look, items.length) } await s.close(); process.exit(0)
