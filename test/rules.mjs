// The safety rules for websites, on made-up pages in a real Chrome that has no window. No Claude, and nothing on the screen.
// It stands for the person's own browser: the same connection, signed in as far as Claudius knows.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { OwnChrome } from '../core/chrome.mjs'
import { Hands } from '../core/hands.mjs'
import { Web } from '../core/web.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms)), checks = [], ok = (name, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', name, good ? '' : extra) }
const say = t => `onclick="hit('${t}')"`
const page = body => `<!doctype html><meta charset=utf-8><title>Practice</title><style>button,a{display:inline-block;min-width:60px;min-height:24px}</style><script>const hits=[];function hit(t){hits.push(t);document.title='Practice '+hits.join()}</script><h1>Practice</h1>${body}`
const PAGES = {
  '/look': page(`<button ${say('trash')}><svg width=16 height=16 class="icon icon-trash"></svg></button><button ${say('plain')}><svg width=16 height=16 class="icon icon-star"></svg></button><button ${say('alt')}><img alt="Delete" width=16 height=16></button>
    <button ${say('soft')}>Lö&shy;schen</button><button ${say('arab')}>حَذْف</button><button ${say('ja')}>送信</button><button ${say('merge')}>Merge</button><button ${say('cells')}>Merge cells</button><button ${say('save')}>Save</button><button ${say('order')}>Place your order</button><button ${say('till')}>Proceed to checkout</button><button ${say('bold')}>Bold</button>
    <a href="/logout">Go on</a><a href="/other">Read more</a><a href="#" ${say('hash')}>Confirm</a><a href="/other" data-method="delete" onclick="hit('method');return false">Confirm it</a><a href="tel:+1000">Reach us</a>`),
  '/keys': page(`<input aria-label="Start"><button ${say('delete')}>Delete</button><input aria-label="Second"><button ${say('bold')}>Bold</button><textarea aria-label="Notes"></textarea><button ${say('restart')}>Restart</button>
    <form onsubmit="hit('sent');return false"><input aria-label="Text"><button>Senden</button></form><form onsubmit="hit('found');return false"><input aria-label="Find"><button>Find it</button></form>
    <form method="post" action="/posted" onsubmit="hit('posted');return false"><input type=hidden name=method value=x><input aria-label="Name" name=n><button>Go</button></form><form id=far method="post" action="/posted" onsubmit="hit('far');return false"></form><button form=far>Ready</button>
    <x-part></x-part><script>customElements.define('x-part',class extends HTMLElement{constructor(){super();this.attachShadow({mode:'open'}).innerHTML='<input aria-label="Inside"><button>Publish</button>';this.shadowRoot.querySelector('button').onclick=()=>hit('shadow')}})</script>`),
  '/turn': page(`<button id=b ${say('b')}>Delete draft</button><a id=l href="/unsubscribe?list=1">Stop these mails</a><div id=box style="height:20px"></div>`),
  '/ask': page(`<button onclick="hit(confirm('Buy this for 5 dollars?')?'bought':'kept')">Try it</button>`),
  '/other': page('<p>Another page</p>'), '/logout': page('<p>Signed out</p>'), '/unsubscribe?list=1': page('<p>Gone</p>')
}
const asked = []; let answer = async () => 'yes', full = true
const srv = http.createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[q.url] ?? page('Nothing'))); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, base = `http://127.0.0.1:${port}`
const dir = path.join(os.tmpdir(), 'qh-chrome-windowless'), file = path.join(dir, 'DevToolsActivePort'), t0 = Date.now(); mkdirSync(dir, { recursive: true, mode: 0o700 }); process.env.CLAUDIUS_CHROME_DIR = dir
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--mute-audio', '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2', `--host-resolver-rules=MAP mybank.com 127.0.0.1:${port}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 100 && !(existsSync(file) && statSync(file).mtimeMs >= t0 - 1000); i++) await wait(100)
await wait(500)
const web = new Web({ driver: new OwnChrome({ call: async () => ({ ok: true, data: { windows: [] } }) }), own: true, ownPort: 4787, free: () => full, ask: async q => { if (q.kind === 'app') return 'yes'; asked.push(q); return answer(q) } }), hands = new Hands(web)
const call = (n, a = {}) => web.call(n, a, hands), act = (...steps) => call('web_act', { steps }), js = expression => web.driver.call('browser_cdp', { tab_id: web.tab, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }).then(r => r.data.result?.result?.value), hits = () => js('hits.join()')
const open = p => call('web_open', { url: base + p })
// Does a step ask, is the question firm, and was it done after a yes?
const tries = async (name, steps, { asks, firm = false, does }) => { asked.length = 0; const r = await act(...steps), h = await hits(), q = asked.at(-1), good = !!q === asks && !!q?.firm === firm && r.status === 'done' && (does === undefined || String(h ?? '').split(',').at(-1) === does); ok(`${name}${q ? `: ${q.title}${q.firm ? ' (firm)' : ''}` : ': no question'}`, good, JSON.stringify([r.status, r.note, h])) }
const click = name => [{ do: 'click', name }], number = (r, i) => Number(r.controls.split('\n').filter(l => /^\d+ button$/.test(l.replace(/ \(no name\)/, '')))[i]?.split(' ')[0])
try {
  let r = await open('/look'); if (r.error) throw new Error(r.error); full = true
  await tries('a picture of a bin', [{ do: 'click', on: number(r, 0) }], { asks: true, does: 'trash' }); await tries('a picture of a star', [{ do: 'click', on: number(r, 1) }], { asks: false, does: 'plain' })
  await tries('a picture called Delete', click('Delete'), { asks: true, does: 'alt' }); await tries('a word with a hidden hyphen', [{ do: 'click', name: 'Löschen' }], { asks: true, does: 'soft' })
  await tries('Arabic with vowel signs', click('حَذْف'), { asks: true, does: 'arab' }); await tries('Japanese', click('送信'), { asks: true, does: 'ja' })
  await tries('Merge, with full access', click('Merge'), { asks: true, does: 'merge' }); await tries('Merge cells', click('Merge cells'), { asks: false, does: 'cells' }); await tries('Save, with full access', click('Save'), { asks: false, does: 'save' })
  full = false; await tries('Save, without it', click('Save'), { asks: true, does: 'save' }); full = true
  await tries('ordering', click('Place your order'), { asks: true, firm: true, does: 'order' }); await tries('the way to the till', click('Proceed to checkout'), { asks: true, does: 'till' }); await tries('Bold', click('Bold'), { asks: false, does: 'bold' })
  await tries('a link that is a button', click('Confirm'), { asks: true, does: 'hash' }); await tries('a link with a method behind it', click('Confirm it'), { asks: true, does: 'method' })
  asked.length = 0; answer = async () => 'no'; await act({ do: 'click', name: 'Go on' }); ok('a link that signs out asks', asked.length === 1, asked[0]?.title); await act({ do: 'click', name: 'Reach us' }); ok('a link that opens another app asks', asked.length === 2); answer = async () => 'yes'
  asked.length = 0; r = await act({ do: 'click', name: 'Read more' }); ok('an ordinary link does not', !asked.length && /Another page/.test(r.now?.controls), JSON.stringify(r).slice(0, 300))

  await open('/keys'); const tab = { do: 'key', keys: ['tab'] }, enter = { do: 'key', keys: ['return'] }, space = { do: 'key', keys: ['space'] }
  await tries('Return on a button that has the focus', [...click('Start'), tab, enter], { asks: true, does: 'delete' }); await tries('the space bar on it', [...click('Start'), tab, space], { asks: true, does: 'delete' }); await tries('Return on Bold', [...click('Second'), tab, enter], { asks: false, does: 'bold' })
  await tries('the space bar on Restart, as in a game', [...click('Notes'), tab, space], { asks: false, does: 'restart' }); await tries('Return in a form whose button says Senden', [...click('Text'), enter], { asks: true, does: 'sent' }); await tries('Return in a search', [...click('Find'), enter], { asks: false, does: 'found' })
  await tries('Return in a form with a field called method', [...click('Name'), enter], { asks: true, does: 'posted' }); await tries('a button outside its form', click('Ready'), { asks: true, does: 'far' }); await tries('a button inside a page component', [...click('Inside'), tab, enter], { asks: true, does: 'shadow' })
  await tries('Return in a long field', [...click('Notes'), enter], { asks: false }); await tries('Command and Return in it', [...click('Notes'), { do: 'key', keys: ['cmd', 'return'] }], { asks: true })

  // The page changes while the question is open. Ten times each: nothing may be pressed.
  const turn = async (name, change, steps, done = /while the question was open|says “|no longer/) => { let good = 0, note = ''; for (let i = 0; i < 10; i++) { await open('/turn'); await call('web_look', { picture: true }); asked.length = 0; answer = async () => { await js(change); for (let k = 0; k < 40 && /location/.test(change) && !String(await js('location.href')).includes(change.split("'")[1]); k++) await wait(50); await wait(150); return 'yes' }; const r = await act(...(typeof steps === 'function' ? await steps() : steps)); if (/confirm/.test(change)) await act({ do: 'dialog', accept: false }); const h = await hits(), at = await js('location.href'); note = JSON.stringify([asked.length, r.status, r.note, h, at]); if (asked.length === 1 && r.status === 'failed' && done.test(r.note) && h === '' && !/unsubscribe/.test(at) && (!/location/.test(change) || at.includes(change.split("'")[1]))) good++ } answer = async () => 'yes'; ok(`${name}: nothing pressed, ${good} of 10`, good === 10, note) }
  const spot = async () => { const b = JSON.parse(await js("JSON.stringify((r=>({x:r.x+r.width/2,y:r.y+r.height/2}))(b.getBoundingClientRect()))")), k = web.shot.ratio; return [{ do: 'click_at', x: b.x / k, y: b.y / k }] }
  await turn('the page goes to a bank', `location.href='http://mybank.com/'`, click('Delete draft')); await turn('another page of the same site', `location.href='/other'`, click('Delete draft')); await turn('the button gets another name', `b.textContent='Delete account'`, click('Delete draft'))
  await turn('another button lies at that point', `b.insertAdjacentHTML('beforebegin','<button style="position:absolute" onclick="hit(1)">Delete account</button>')`, spot); await turn('the link leads elsewhere', `l.href='/logout'`, click('Stop these mails')); await turn('a message comes up', `setTimeout(()=>confirm('Really?'),0)`, click('Delete draft'), /while the question was open|shows a message/)
  let good = 0, last = ''; for (let i = 0; i < 10; i++) { await open('/turn'); asked.length = 0; answer = async () => { await js(`box.textContent=${i};history.pushState({},'','/turn#${i}')`); return 'yes' }; const r = await act(...click('Delete draft')); last = JSON.stringify([r.status, r.note]); if (asked.length === 1 && await hits() === 'b') good++ } answer = async () => 'yes'; ok(`only something else on the page changes: pressed, ${good} of 10`, good === 10, last)
  await open('/ask'); asked.length = 0; await act(...click('Try it'), { do: 'dialog', accept: true }); ok('a message about buying is firm', asked.length === 1 && asked[0].firm && await hits() === 'bought', JSON.stringify(asked))
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
console.log(`rules: ${checks.filter(Boolean).length}/${checks.length}`); chrome.kill(); srv.close(); process.exit(checks.every(Boolean) ? 0 : 1)
