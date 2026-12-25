// The panel in an ordinary browser window, for practice and for computers without the Mac bar.
import { address, build, parse, rtl } from '/answer.js'
import { onWindows, phrase, plain, question, t } from '/words.js'

const $ = id => document.getElementById(id)
const key = location.hash.slice(1) || sessionStorage.getItem('claudius') || ''
if (location.hash) { sessionStorage.setItem('claudius', key); history.replaceState(null, '', '/') }
const labels = { connecting: 'Connecting', ready: 'Ready', working: 'Working. Talk any time to change course.', paused: 'Paused. It remembers where it was.', stopped: 'Stopped. Tell it what to do next.', closed: 'Closed' }
let state = 'connecting', live = false, draft = null, asking = null, using = null, practice = true

const post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'x-claudius-key': key }, body: body && JSON.stringify(body) }).catch(() => null)
  if (!r?.ok) line('note', t(path === '/tell' ? 'notSent' : 'notDone'))
  return !!r?.ok
}
function line(kind, text) {
  $('talk').querySelector('.empty')?.remove()
  const p = document.createElement(kind === 'said' ? 'div' : 'p'); p.className = kind; p.textContent = text
  $('talk').append(p); $('talk').scrollTop = 1e6; return p
}
// An answer is built from text only, as in the bar.
function said(text, final) { draft ??= line('said', ''); draft.replaceChildren(...parse(text, final).map(build)); draft.dir = rtl(text) ? 'rtl' : 'ltr'; $('talk').scrollTop = 1e6; const d = draft; if (final) draft = null; return d }
$('talk').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const u = address(a.href); if (u) window.open(u.href, '_blank', 'noopener,noreferrer') })
const showStatus = () => { $('status').textContent = asking && state === 'working' ? 'Waiting for your answer' : using && state === 'working' ? `Working in ${using}. Talk any time to change course.` : labels[state] }
function showAsk(q) {
  asking = q; $('ask').hidden = !q; showStatus()
  if (!q) return
  const { head, count, where, quote, yes, no } = question(q); $('askTitle').textContent = head; $('askDetail').textContent = [where, quote && `“${quote}”`].filter(Boolean).join(' ')
  if (q.ms) { const end = performance.now() + q.ms, tick = () => { if (asking !== q) return; $('askTitle').textContent = (count ?? (() => head))(Math.max(1, Math.ceil((end - performance.now()) / 1000))); setTimeout(tick, 200) }; tick() }
  $('askYes').textContent = t(yes); $('askNo').textContent = t(no)
}
function setState(s) {
  state = s; document.body.dataset.state = s; showStatus()
  $('pause').textContent = s === 'paused' ? 'Resume' : 'Pause'
  $('pause').disabled = !['working', 'paused'].includes(s); $('stop').disabled = !['working', 'paused'].includes(s)
  $('reset').disabled = ['working', 'paused', 'closed'].includes(s)
  for (const id of ['text', 'send', 'mic', 'quit']) $(id).disabled = s === 'closed'
  if (s === 'closed') showAsk(null)
}

const shapes = { circle: '<circle cx="12" cy="12" r="10"/>', square: '<rect x="3" y="3" width="18" height="18" rx="3"/>', star: '<path d="M12 1l3.2 7.2 7.8.8-5.900 5.200 1.700 7.700L12 18l-6.800 3.900 1.700-7.700L1 9l7.800-.8z"/>' }
function drawDesk({ trays, cards }) {
  $('trays').replaceChildren(...['desk', ...trays.filter(t => t !== 'desk')].map(t => {
    const d = document.createElement('div'); d.className = t === 'desk' ? 'tray wide' : 'tray'
    d.innerHTML = `<b>${t === 'desk' ? 'On the desk' : t[0].toUpperCase() + t.slice(1)}</b><div></div>`
    for (const c of cards.filter(c => c.tray === t)) d.lastChild.insertAdjacentHTML('beforeend', `<svg class="card ${c.colour}" viewBox="0 0 24 24" role="img" aria-label="${c.colour} ${c.shape}">${shapes[c.shape]}</svg>`)
    return d
  }))
}
function handle(m) {
  if (m.type === 'live') { live = true; if (!$('talk').children.length) line('empty', practice ? 'Try: “Sort the cards by colour.” Then change your mind halfway.' : 'Try: “Open Wikipedia and find when the Eiffel Tower was finished.” Then change your mind halfway.') }
  if (m.type === 'state') setState(m.state)
  if (m.type === 'mode') { practice = m.practice; document.querySelector('.desk').hidden = !practice }
  if (m.type === 'quit' && m.why) line('note', m.why)
  if (m.type === 'desk') drawDesk(m)
  if (m.type === 'using') { using = m.name; showStatus() }
  if (m.type === 'step') line('step', m.text)
  if (m.type === 'doing') $('status').textContent = m.text
  if (m.type === 'ask') showAsk(m)
  if (m.type === 'answered' && asking?.id === m.id) showAsk(null)
  if (m.type === 'permissions') { const left = [!m.control && 'Accessibility', !m.see && 'Screen Recording'].filter(Boolean); $('permit').hidden = !left.length || onWindows(); $('permitLeft').textContent = left.length ? `Still needed: ${left.join(' and ')}.` : '' }
  if (m.type === 'next') { const d = line('next', ''); d.append(...m.list.map(t => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => tell(t); return b })); $('talk').scrollTop = 1e6 }
  if (m.type === 'user') { $('talk').querySelector('.next')?.remove(); line('user', m.text) }
  if (m.type === 'note') line('note', phrase(plain(m.text)))
  if (m.type === 'words') said(m.text, false)
  if (m.type === 'said') { const d = said(m.text, true); d.said = m.text }
  if (m.type === 'unsaid') [...$('talk').children].findLast(e => e.said === m.text)?.remove()
}
async function listen() {
  const r = await fetch('/events', { headers: { 'x-claudius-key': key } }).catch(() => null)
  if (!r?.ok) { setState('closed'); return line('note', 'Type /claudius in Claude Code to open this panel.') }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = ''
  try { for (;;) {
    const { value, done } = await reader.read(); if (done) break
    const parts = (rest + value).split('\n'); rest = parts.pop(); for (const p of parts) if (p) handle(JSON.parse(p))
  } } catch {}
  setState('closed')
}

const tell = text => { draft = null; return post('/tell', { text }) }
$('form').onsubmit = async e => { e.preventDefault(); const t = $('text').value.trim(); if (t && await tell(t)) $('text').value = '' }
$('pause').onclick = () => post(state === 'paused' ? '/resume' : '/pause')
$('stop').onclick = () => { draft = null; post('/stop') }
$('askYes').onclick = () => asking && post('/answer', { id: asking.id, reply: 'yes' })
$('askNo').onclick = () => asking && post('/answer', { id: asking.id, reply: 'no' })
$('quit').onclick = () => post('/quit')
$('permitGo').onclick = () => post('/permit')
$('reset').onclick = () => post('/reset')

// Voice in: hold to talk. Uses on-device recognition when the browser has it.
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
let listening = false, rec = null
async function startTalk() {
  if (listening || !Recognition) return
  listening = true; $('mic').classList.add('on'); $('mic').textContent = 'Listening'
  $('hearing').hidden = false; $('hearing').textContent = 'Listening'
  const lang = navigator.language || 'en-US'; let heard = ''
  rec = new Recognition(); rec.lang = lang; rec.continuous = true; rec.interimResults = true
  try { if (await Recognition.available?.({ langs: [lang], processLocally: true }) === 'available') rec.processLocally = true } catch {}
  rec.onresult = e => { heard = [...e.results].map(r => r[0].transcript).join(' ').trim(); $('hearing').textContent = heard }
  rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') line('note', e.error === 'not-allowed' ? 'Allow the microphone for this page to talk.' : `Voice input failed: ${e.error}`) }
  rec.onend = () => { listening = false; $('mic').classList.remove('on'); $('mic').textContent = 'Hold to talk'; $('hearing').hidden = true; if (heard) tell(heard) }
  if (!listening) return
  try { rec.start() } catch { rec.onend() }
}
const endTalk = () => { if (listening) try { rec?.stop() } catch {} }
if (!Recognition) { $('mic').disabled = true; $('mic').textContent = 'No voice input here'; $('mic').title = 'Open this page in Chrome, Edge or Safari to talk' }
$('mic').onpointerdown = e => { $('mic').setPointerCapture(e.pointerId); startTalk() }
$('mic').onpointerup = $('mic').onpointercancel = endTalk

const typing = e => e.target instanceof HTMLInputElement || (e.code === 'Space' && e.target instanceof HTMLButtonElement)
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('stop').disabled) { e.preventDefault(); return $('stop').click() }
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) { if (e.code === 'Space' && listening) e.preventDefault(); return }
  if (e.code === 'Space' && state !== 'closed') { e.preventDefault(); startTalk() }
  if (e.key === 'p' && !$('pause').disabled) $('pause').click()
})
addEventListener('keyup', e => { if (e.code === 'Space' && listening) { e.preventDefault(); endTalk() } })
addEventListener('blur', endTalk)
addEventListener('hashchange', () => { if (location.hash) location.reload() })     // an old panel tab given a new link starts afresh
setState('connecting'); listen()
