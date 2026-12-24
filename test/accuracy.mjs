// Real Claude, simulated Calculator. Counts wrong presses, with and without a change of plan.
import { Claudius } from '../core/claudius.mjs'
import { Screen } from '../core/screen.mjs'

const sessions = Number(process.argv[2] ?? 5), model = process.argv[3] ?? 'sonnet', wait = ms => new Promise(r => setTimeout(r, ms))
const KEYS = ['Percent', 'Divide', '7', '8', '9', 'Multiply', '4', '5', '6', 'Subtract', '1', '2', '3', 'Add', 'Change Sign', '0', 'Point', 'Equals']
const SIGN = { Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Point: '.' }
class FakeCalculator {
  text = '7777'; pressed = []; snap = 0; live = new Map()
  async permissions() { return {} }
  async call(name, a) {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Calculator', bundle_id: 'com.apple.calculator', running: true }] } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 1, window_id: 2, title: 'Calculator', bounds: { width: 300, height: 500 } }] } }
    if (name === 'launch_app') return { ok: true, data: {}, text: '' }
    if (name === 'get_window_state') {
      this.snap++; await wait(40)
      const e = [{ role: 'AXWindow', label: 'Calculator' }, { role: 'AXScrollArea', label: 'Edit field' }, ...(this.text ? ['Delete', 'Clear'] : ['All Clear']).concat(KEYS).map(label => ({ role: 'AXButton', label, parent_index: 0 })), { role: 'AXToolbar', parent_index: 0 }, { role: 'AXButton', label: 'Show Sidebar', parent_index: 0 }, { role: 'AXButton', label: 'Mode', parent_index: 0 }]
        .map((x, i) => ({ ...x, element_index: i, element_token: `s${this.snap}:${i}`, enabled: true }))
      for (const x of e) this.live.set(x.element_token, x.label)
      return { ok: true, data: { elements: e, observations: [{ value: this.text || '0' }] } }
    }
    const s = a.steps?.[0]; await wait(200)
    if (s?.tool !== 'click') return { ok: false, text: 'This simulation only has buttons.', data: {} }
    const k = this.live.get(s.args.element_token); this.pressed.push(k)
    if (/clear/i.test(k)) this.text = ''
    else if (k === 'Delete') this.text = this.text.slice(0, -1)
    else if (k === 'Equals') { try { this.text = String(Function(`return ${this.text}`)()) } catch { this.text = 'Error' } }
    else this.text += SIGN[k] ?? k
    return { ok: true, data: {}, text: '' }
  }
}
const spell = sum => [...sum.replaceAll(' ', '')].map(c => ({ '+': 'Add', '-': 'Subtract', '*': 'Multiply' })[c] ?? c).concat('Equals')
const words = sum => sum.replace('*', 'times').replace('+', 'plus').replace('-', 'minus'), num = (a, b) => a + Math.floor(Math.random() * (b - a))
const total = { runs: 0, right: 0, presses: 0, wrong: 0, caught: 0, steers: [] }
// Every stretch between clears must be the start of one of the sums asked for.
function wrongPresses(pressed, sums) {
  let bad = 0, part = []; const end = () => { bad += Math.min(...sums.map(s => { const w = spell(s); let i = 0; while (i < part.length && part[i] === w[i]) i++; return part.length - i })); part = [] }
  for (const k of pressed) /clear/i.test(k) ? end() : part.push(k)
  end(); return bad
}
async function session(id) {
  const calc = new FakeCalculator(), q = new Claudius({ model, effort: 'low', driver: ask => new Screen({ driver: calc, ask }) })
  q.on('ask', a => setTimeout(() => q.answer(a.id, 'yes'), 5))      // nothing real is touched here
  const call = q.driver.call.bind(q.driver); q.driver.call = async (...a) => { const r = await call(...a); if (/Nothing was done/.test(r?.note ?? '')) { total.caught++; console.log(`  [${id}] caught: ${r.note.slice(0, 150)}`) } return r }
  await q.start()
  const idle = async () => { await wait(100); const e = Date.now() + 40000; while (q.session.busy && Date.now() < e) await wait(20) }
  for (let i = 0; i < 4; i++) {
    const a = `${num(1e5, 1e9)} ${'+-*'[num(0, 3)]} ${num(1e3, 1e6)}`, b = `${num(100, 9999)} ${'+-*'[num(0, 3)]} ${num(10, 999)}`, steer = i % 2 === 1
    calc.pressed = []; q.tell(`In Calculator, clear it and work out ${words(a)}. Press the buttons one at a time.`)
    if (steer) { const e = Date.now() + 20000; while (calc.pressed.length < 5 && Date.now() < e) await wait(10); const n = calc.pressed.length, t = Date.now(); q.tell(`Change of plan: clear it and work out ${words(b)} instead.`); while (!calc.pressed.slice(n).some(k => /clear/i.test(k)) && Date.now() - t < 15000) await wait(10); total.steers.push(Date.now() - t) }
    await idle()
    const want = steer ? b : a, bad = wrongPresses(calc.pressed, steer ? [a, b] : [a]), ok = calc.text === String(Function(`return ${want}`)())
    total.runs++; total.right += ok; total.presses += calc.pressed.length; total.wrong += bad
    if (!ok || bad) console.log(`  [${id}] ${steer ? a + ' -> ' : ''}${want}: ${ok ? 'right' : 'WRONG, shows ' + calc.text}, ${bad} wrong presses: ${calc.pressed.join(' ')}`)
  }
  q.close()
}
const t0 = Date.now(); await Promise.all(Array.from({ length: sessions }, (_, i) => session(i + 1)))
const s = total.steers.sort((a, b) => a - b)
console.log(`${total.right}/${total.runs} sums right, ${total.wrong} wrong presses out of ${total.presses}, ${total.caught} slips caught before pressing, change of plan took ${s[0]}-${s.at(-1)} ms (middle ${s[s.length >> 1]}), ${Math.round((Date.now() - t0) / 1000)} s`)
process.exit(0)
