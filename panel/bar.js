// The bar that hangs from the top of the screen. The Mac app shows this page in
// a window that stays on top. It also works in an ordinary browser window.
// Replies are text only. Nothing here makes a sound.
import { after, away as lightAway, bare, enter, fit, fresh, mood, progress, settle, voice as sounds, wake, wider, write } from '/look.js'

const $ = id => document.getElementById(id)
const key = location.hash.slice(1) || sessionStorage.getItem('claudius') || ''
if (location.hash) { sessionStorage.setItem('claudius', key); history.replaceState(null, '', '/bar') }
const shell = window.webkit?.messageHandlers?.claudius, toShell = m => shell?.postMessage(m)
const labels = { connecting: 'Starting', ready: 'Ready', working: 'Working', paused: 'Paused', stopped: 'Stopped', closed: 'Closed' }
let state = 'connecting', live = false, draft = null, asking = null, using = null, step = '', small = false, unseen = false, practice = false, hint = 'Tell it what to do', busyTold = null
let voice = 'off', heard = '', loud = false, clean = false, wanted = false, away = false          // voice: off or open. loud: something else is playing sound
let parts = { done: 0, all: 0, list: [] }, listed = false, calm = false, near = true, resting = 0, proud = 0          // listed: the steps are shown. calm: left alone, so only a few words. near: the mouse or the keyboard is with it. proud: just finished, until then

const post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'x-claudius-key': key }, body: body && JSON.stringify(body) }).catch(() => null)
  if (!r?.ok && path !== '/attending') note('That did not go through. Claudius may have closed.')
  return !!r?.ok
}
function note(text) { $('note').textContent = text; $('note').hidden = !text }
function record(kind, text) { const p = document.createElement('p'); p.className = kind; p.dir = 'auto'; p.textContent = text; $('log').append(p); while ($('log').children.length > 200) $('log').firstChild.remove(); $('log').scrollTop = 1e6 }

function show() {
  const busy = ['working', 'paused'].includes(state), hearing = byKey || voice === 'open' && !!heard
  document.body.dataset.state = hearing ? 'listening' : asking ? 'asking' : state
  document.body.dataset.size = small && !byKey ? 'small' : 'open'; document.body.classList.toggle('tight', (small && !byKey || calm) && !hearing); document.body.classList.toggle('unseen', unseen)
  if (away && !busy && voice !== 'off') quiet()            // out of sight and nothing to do: the microphone goes off too
  $('short').textContent = asking ? asking.ms ? 'About to act' : 'Needs your answer' : unseen ? 'Replied' : state === 'working' ? [parts.all > 1 && `${parts.done} of ${parts.all}`, using ?? 'Working'].filter(Boolean).join(' · ') : labels[state]
  $('askme').textContent = voice === 'open' ? loud ? 'Say “Claudius” first' : 'Listening' : !$('reply').hidden && $('said').children.length ? 'Done' : ''
  document.body.classList.toggle('alone', document.body.classList.contains('tight') && state === 'ready' && !asking && !unseen && !$('askme').textContent)        // nothing to say: only the wreath, with the pointer leaning on it
  const doing = byKey ? spoken || 'Listening. Let go to send.' : hearing ? heard : asking ? $('short').textContent : state === 'paused' ? 'Paused. Resume, or tell it something new.'
    : state === 'working' ? [using && `Working in ${using}`, step].filter(Boolean).join(' · ') || 'Thinking' : state === 'closed' ? 'Claudius is closed.'
    : voice === 'open' ? loud ? 'Something is playing sound. Say “Claudius” first, then what you want.' : `${state === 'stopped' ? 'Stopped. ' : ''}Listening. Just talk.` : state === 'stopped' ? 'Stopped. Tell it what to do next.'
    : practice && state === 'ready' ? 'Practice mode. It cannot touch real apps.' : ''
  const line = $('doing').firstElementChild, busyLook = !hearing && !asking && state === 'working'; if (line.textContent !== doing) { line.textContent = doing; line.classList.remove('new'); if (!hearing) { void line.offsetWidth; line.classList.add('new') } } $('doing').hidden = !doing
  document.body.classList.toggle('busy', busyLook); document.body.classList.toggle('waits', !busy && !hearing && !asking)
  $('pause').hidden = $('stop').hidden = !busy; $('pause').firstElementChild.textContent = state === 'paused' ? 'Resume' : 'Pause'; $('pause').classList.toggle('on', state === 'paused')
  $('text').placeholder = busy ? voice === 'open' ? loud && !clean ? 'Say “Claudius”, then the change' : 'Say or type a change any time' : 'Change the plan any time' : hint
  for (const id of ['text', 'mic', 'open', 'rules']) $(id).disabled = state === 'closed'
  $('again').hidden = state !== 'closed' || !shell; if (state === 'closed' && shell) $('more').hidden = false
  $('ask').hidden = !asking; $('mic').classList.toggle('on', voice !== 'off'); $('mic').classList.toggle('deaf', voice === 'open' && loud); if (voice === 'off' && !byKey) sounds(0)
  menu(!$('more').hidden); mood(hearing ? 'listening' : asking ? 'asking' : state === 'working' ? using || step ? 'working' : 'thinking' : state === 'paused' ? 'paused' : state === 'stopped' && voice === 'off' ? 'stopped' : ['closed', 'connecting'].includes(state) ? 'closed' : proud > performance.now() ? 'done' : voice === 'open' && !loud ? 'listening' : 'rest'); steps(busy); fit()
  if (busy !== busyTold) toShell({ do: 'busy', on: busyTold = busy })       // so that Esc twice can stop it from any app
}
// The steps of a longer task: the leaves show how many are done, and the list lets you skip one, put it back or add one.
function steps(busy) {
  const { done, all, list } = parts, many = list.length > 1, now = busy ? list.findIndex(p => p.state === 'open') : -1; if (!many) listed = false
  const shows = many && (busy || proud > performance.now()); progress(shows ? done : 0, shows ? all : 0)
  $('count').hidden = !many || !busy && !listed; $('count').textContent = `${done} of ${all}`; $('count').setAttribute('aria-expanded', listed); $('count').setAttribute('aria-label', `${done} of ${all} steps done`); $('steps').hidden = !listed; $('add').hidden = !busy
  list.forEach((p, i) => {
    let li = $('list').children[i]; if (!li) { li = document.createElement('li'); li.innerHTML = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></i><span dir="auto"><b></b></span><button type="button"></button>'; $('list').append(li) }
    const s = i === now ? 'now' : p.state, [, line, b] = li.children, text = line.firstChild; if (li.dataset.state !== s) { li.dataset.state = s; if (s === 'now') li.scrollIntoView({ block: 'nearest' }) } if (text.textContent !== p.text) text.textContent = p.text
    b.hidden = !busy || !['open', 'now', 'skipped'].includes(s); b.textContent = s === 'skipped' ? 'Put back' : 'Skip'; b.setAttribute('aria-label', `${b.textContent} step ${i + 1}`)
  })
  while ($('list').children.length > list.length) $('list').lastChild.remove()
}
$('list').onclick = e => { const b = e.target.closest('button'), n = b ? [...$('list').children].indexOf(b.parentNode) + 1 : 0; if (n) post('/parts', parts.list[n - 1]?.state === 'skipped' ? { back: n } : { skip: n }) }
$('add').onsubmit = async e => { e.preventDefault(); const t = $('addText').value.trim(); if (t && await post('/parts', { add: t })) { $('addText').value = ''; $('list').scrollTop = 1e6 } }
$('addText').onkeydown = e => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); if ($('addText').value) $('addText').value = ''; else { listed = false; $('text').focus(); show() } }        // only leaves the list; the work goes on
$('count').onclick = () => { listed = !listed; show() }

// Left alone, the bar draws back to a few words. A click, the shortcut or your voice opens it again; the mouse passing over it does not.
function rest() { clearTimeout(resting); if (shell && !near && !calm) resting = setTimeout(() => { if (near || byKey || $('text').value || $('addText').value || !$('more').hidden) return; calm = true; show() }, ['working', 'paused'].includes(state) ? 1200 : 5000) }
const unfold = () => { calm = false; setSmall(false); rest() }

const menu = on => { $('more').hidden = !on; $('menu').setAttribute('aria-expanded', on); document.body.classList.toggle('menu', on); wake(450) }
const typed = () => { document.body.classList.toggle('typed', !!$('text').value); fit() }
const setSmall = s => { small = s; if (!s) unseen = false; show() }

// The person's own choices: colours and size of the text, speed, model.
function wear(s) {
  const css = document.documentElement.style, plain = s.text === s.plain.text && s.back === s.plain.back && s.size === s.plain.size
  for (const [name, value] of [['--ink', s.text], ['--bg', s.back]]) s.text === s.plain.text && s.back === s.plain.back ? css.removeProperty(name) : css.setProperty(name, value)
  document.body.classList.toggle('own', !(s.text === s.plain.text && s.back === s.plain.back)); document.body.dataset.text = s.size; $('plain').hidden = plain
  for (const id of ['speed', 'model', 'patience']) for (const b of $(id).children) { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', b.value === s[id]) }
  if (document.activeElement !== $('rules')) $('rules').value = s.instructions
  $('full').checked = s.access === 'full'; $('own').checked = s.own; $('open').checked = s.listen; $('show').checked = s.show; $('suggest').checked = s.suggest; if (!s.suggest) next([]); $('offer').hidden = !!s.access || practice
  toShell({ do: 'colours', back: s.back, text: s.text }); toShell({ do: 'patience', seconds: s.wait })
  wanted = s.listen
}
for (const id of ['speed', 'model', 'patience']) $(id).onclick = e => { const b = e.target.closest('button'); if (b) post('/settings', { [id]: b.value }) }
$('full').onchange = () => post('/settings', { access: $('full').checked ? 'full' : 'ask' })
$('own').onchange = () => post('/settings', { own: $('own').checked })
$('show').onchange = () => post('/settings', { show: $('show').checked })
$('suggest').onchange = () => post('/settings', { suggest: $('suggest').checked })
$('open').onchange = () => { post('/settings', { listen: wanted = $('open').checked }); if (wanted) talk(); else quiet() }
$('offerYes').onclick = () => post('/settings', { access: 'full' }); $('offerNo').onclick = () => post('/settings', { access: 'ask' })
$('retry').onclick = () => post('/chrome')
$('copy').onclick = async () => { const text = 'chrome://inspect/#remote-debugging'; if (shell) toShell({ do: 'copy', text }); else await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy address' }, 1500) }
const CHROME = { setup: 'One thing to switch on in Chrome first:', asking: 'Chrome is asking for permission. Press Allow there.', on: 'Connected. Claudius works in a window of your Chrome.', refused: 'Chrome did not let Claudius in.', closed: 'Chrome was closed. Claudius connects again when it needs it.' }
function chrome(s) { $('chrome').hidden = !CHROME[s]; $('chromeText').textContent = CHROME[s] ?? ''; $('chromeSteps').hidden = $('copy').hidden = s !== 'setup'; $('retry').hidden = !['refused', 'closed'].includes(s) }
$('rules').onchange = () => post('/settings', { instructions: $('rules').value })
$('plain').onclick = () => post('/settings', { plain: true })

const when = t => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
function usage(m) {
  const all = [['5-hour limit', m.hours], ['weekly limit', m.week]].filter(([, x]) => x)
  $('usage').hidden = !all.length; $('usage').textContent = all.length ? `Claude usage: ${all.map(([n, x]) => `${Math.round(x.used * 100)}% of the ${n}`).join(', ')}.${m.hours?.resets ? ` The 5-hour limit resets at ${when(m.hours.resets)}.` : ''}` : ''
}

function paragraph() { const p = document.createElement('p'); p.dir = 'auto'; $('said').append(p); if ($('reply').hidden) { $('reply').hidden = false; $('reply').dataset.new = '1' } return p }
// What it suggests to do next. A click says exactly the words on the button.
function next(list) {
  $('next').replaceChildren(...list.map(t => { const b = document.createElement('button'); b.className = 'quiet'; b.dir = 'auto'; b.textContent = t; b.onclick = () => { next([]); tell(t) }; return b })); $('next').hidden = !list.length
  if (list.length && !$('reply').hidden) wider($('next')); wake(450)
}
function handle(m) {
  if (m.type === 'live') { live = true; if (!$('log').children.length) hint = practice ? 'Try: sort the cards by colour' : 'Try: look up the Eiffel Tower on Wikipedia'; if (shell && wanted && !away) talk(); show() }
  if (m.type === 'mode') { practice = m.practice; show() }
  if (m.type === 'settings') wear(m)
  if (m.type === 'usage') usage(m)
  if (m.type === 'chrome') chrome(m.state)
  if (m.type === 'state') { if (state === 'working' && m.state === 'ready') { proud = performance.now() + 1500; setTimeout(show, 1550) } state = m.state; if (state !== 'working') step = ''; show(); rest() }
  if (m.type === 'using') { using = m.name; show() }
  if (m.type === 'doing') { step = m.text; show() }
  if (m.type === 'step') { step = m.text; record('step', m.text); show() }
  if (m.type === 'marks') { $('wipe').hidden = !m.marks.length; if (m.marks.length && $('reply').hidden) { $('reply').hidden = false; bare() } else if (!$('said').children.length) $('reply').hidden = true; wake(450); toShell({ do: 'marks', marks: m.marks }) }
  if (m.type === 'point') toShell({ do: 'point', ...m })
  if (m.type === 'silenced') toShell({ do: 'keepQuiet' })
  if (m.type === 'cut') { heard = ''; toShell({ do: 'listen', on: true, cut: true }); show() }        // an order that was carried out already
  if (m.type === 'ignored') { const t = `Not sure you meant me: “${m.text}”. While something plays sound, say “Claudius” first.`; note(t); setTimeout(() => { if ($('note').textContent === t) note('') }, 6000) }
  if (m.type === 'raised') toShell({ do: 'raised' })
  if (m.type === 'parts') { parts = m; show() }
  if (m.type === 'ask') {
    asking = m; $('askTitle').textContent = m.title; $('askDetail').textContent = m.detail; $('ask').classList.toggle('soon', !!m.ms); $('ask').style.setProperty('--time', `${m.ms}ms`); for (const e of $('askYes').children) e.textContent = m.ms ? 'Do it now' : m.kind === 'app' ? 'Allow' : 'Yes, do it'; $('askNo').textContent = m.ms ? "Don't" : m.kind === 'app' ? "Don't allow" : 'No'; setSmall(false)
    if (m.ms) { const end = performance.now() + m.ms, tick = () => { if (asking !== m) return; $('askTitle').textContent = `${m.title.replace(/\?$/, '')} in ${Math.max(1, Math.ceil((end - performance.now()) / 1000))} s`; setTimeout(tick, 200) }; tick() }
    toShell({ do: 'show' }) }
  if (m.type === 'answered' && asking?.id === m.id) { asking = null; show() }
  if (m.type === 'permissions') { const left = [!m.control && 'Accessibility', !m.see && 'Screen Recording'].filter(Boolean); $('permit').hidden = !left.length; $('permitLeft').textContent = left.length ? `Still needed: ${left.join(' and ')}.` : '' }
  if (m.type === 'next' && $('said').children.length) after(() => next(m.list))
  if (m.type === 'user') { proud = 0; if (!m.steering) { listed = false; parts = { done: 0, all: 0, list: [] } } hint = 'Tell it what to do'; draft = null; next([]); fresh(); $('said').replaceChildren(); $('you').textContent = m.text; $('reply').hidden = true; if (live && state !== 'closed') menu(false); note(''); record('user', m.text) }
  if (m.type === 'note') { note(m.text); record('note', m.text) }
  if (m.type === 'words' || m.type === 'said') {
    draft ??= paragraph(); write(draft, m.text, m.type === 'said')
    if (m.type === 'said') { draft = null; record('said', m.text); if (small) { unseen = true; show() } }
  }
  if (m.type === 'quit' && m.why) { state = 'closed'; show(); toShell({ do: 'bye' }) }
}
async function connect() {
  const r = await fetch(shell ? '/events?draws=1' : '/events', { headers: { 'x-claudius-key': key } }).catch(() => null)
  if (r?.ok) {
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = ''
    try { for (;;) { const { value, done } = await reader.read(); if (done) break; const l = (rest + value).split('\n'); rest = l.pop(); for (const p of l) if (p) handle(JSON.parse(p)) } } catch {}
  }
  state = 'closed'; asking = null; quiet(); toShell({ do: 'marks', marks: [] }); show()
}

const tell = async (text, heard = false, more) => { draft = null; return post('/tell', { text, heard, loud: heard && loud, clean: heard && clean, ...more }) }
$('form').onsubmit = async e => { e.preventDefault(); const t = $('text').value.trim(); if (t && await tell(t)) { $('text').value = ''; typed() } }
$('text').oninput = typed
$('pause').onclick = () => post(state === 'paused' ? '/resume' : '/pause')
const stop = () => { draft = null; if (['working', 'paused'].includes(state)) post('/stop') }
$('stop').onclick = stop
$('wipe').onclick = () => post('/wipe')
$('clear').onclick = () => { next([]); fresh(); draft = null; $('said').replaceChildren(); $('reply').hidden = true; note(''); show() }
$('askYes').onclick = () => asking && post('/answer', { id: asking.id, reply: 'yes' })
$('askNo').onclick = () => asking && post('/answer', { id: asking.id, reply: 'no' })
$('permitGo').onclick = () => post('/permit')
$('menu').onclick = () => { settle(); menu($('more').hidden); $('log').scrollTop = 1e6 }
$('quit').onclick = () => { if (shell) toShell({ do: 'quit' }); else post('/quit') }
$('again').onclick = () => toShell({ do: 'restart' })
$('hot').onclick = () => { $('hot').textContent = 'Press the new keys'; toShell({ do: 'shortcut' }) }
$('short').onclick = $('askme').onclick = () => { if (parts.list.length > 1 && state !== 'ready') listed = true; unfold(); $('text').focus() }

// The wreath shrinks or opens the bar, and moves it when dragged.
let from = null, moved = false
$('tips').onpointerdown = e => { from = [e.screenX, e.screenY]; moved = false; $('tips').setPointerCapture(e.pointerId); toShell({ do: 'grab' }) }
$('tips').onpointermove = e => { if (from && (moved ||= Math.hypot(e.screenX - from[0], e.screenY - from[1]) > 4)) toShell({ do: 'move' }) }
$('tips').onpointerup = $('tips').onpointercancel = () => { if (from && moved) toShell({ do: 'drop' }); from = null }
$('tips').onclick = () => { if (!moved) { if (document.body.classList.contains('tight')) { unfold(); $('text').focus() } else setSmall(true) } moved = false }

// Talking to it. The microphone stays open: just talk, also while it works. Each
// thing you say is sent when you have finished. The Mac app does the listening;
// a browser uses its own recognition.
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition; let rec = null, since = 0
// ⌃⌘ held down: it listens until you let go, whatever the microphone does otherwise. Work stands still meanwhile.
let byKey = false, spoken = '', holds = Promise.resolve()
function heldDown(m) {
  if (!m.done) { if (!byKey) { byKey = true; heard = ''; note(''); holds = post('/hearing', { held: true }) } spoken = m.text; return show() }
  const t = m.text.trim(); byKey = false; spoken = ''
  if (m.error) note(m.error); else if (!t && !m.dropped) note('I heard no words. Hold ⌃⌘ while you talk.')
  holds.then(async () => { if (!t) post('/hearing', { text: '' }); else if (!await tell(t, true, { held: true, after: m.after, loud: !!m.loud, at: m.at }) && !$('text').value) { $('text').value = t; typed() } })
  if (wanted && live && !away) talk()
  show()
}
function heardIt(m) {
  if (m.held) return heldDown(m)
  if (voice === 'off' && !(byKey && m.level !== undefined)) return
  if (m.level !== undefined) return sounds(m.level)
  if (m.loud !== undefined) loud = m.loud
  if (m.clean !== undefined) clean = m.clean
  if (m.mic) post('/mic', { mic: m.mic })        // for the diary
  if (m.error) note(m.error)
  if (m.text === undefined) return show()
  const was = heard; heard = m.text
  if (m.done) { const t = heard.trim(); heard = ''; if (!m.more) voice = 'off'; if (t) tell(t, true); else if (was) post('/hearing', { text: '' }) }
  else if (heard && heard !== was) post('/hearing', { text: heard, loud, clean })        // “no, wait” holds it before the sentence is over, and “stop the video” works at once
  show()
}
function talk() {
  if (state === 'closed' || voice !== 'off') return
  note(''); voice = 'open'; heard = ''; loud = false; show()
  if (shell) return toShell({ do: 'listen', on: true })
  if (!Recognition) { voice = 'off'; show(); return note('This browser cannot listen. Type instead.') }
  rec = new Recognition(); rec.interimResults = true; rec.continuous = true; rec.lang = navigator.language || 'en-US'
  rec.onresult = e => { const r = e.results[e.results.length - 1]; heardIt({ text: r[0].transcript, done: r.isFinal, more: true }) }
  rec.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) note(e.error === 'not-allowed' ? 'Allow the microphone for this page to talk.' : `Voice input failed: ${e.error}`) }
  rec.onend = () => { if (voice === 'open') heardIt({ text: heard, done: true }) }; try { rec.start() } catch { voice = 'off'; show() }
}
const endTalk = () => { if (voice === 'off') return; if (shell) toShell({ do: 'listen', on: false, send: true }); else try { rec?.stop() } catch {} }
function quiet() { if (voice === 'off') return; voice = 'off'; if (heard) post('/hearing', { text: '' }); heard = ''; loud = false; toShell({ do: 'listen', on: false }); try { rec?.abort() } catch {} show() }      // drops what was heard so far
const swap = () => { if (voice !== 'off') { quiet(); $('text').focus() } else talk() }       // between talking and typing
// A click switches it on or off. Held down while it was off, it listens until you let go.
$('mic').onpointerdown = e => { $('mic').setPointerCapture(e.pointerId); since = 0; if (voice === 'open') quiet(); else { since = performance.now(); talk() } }
$('mic').onpointerup = $('mic').onpointercancel = () => { if (since && performance.now() - since > 500) endTalk(); since = 0 }
$('mic').onkeydown = e => { if (['Enter', ' '].includes(e.key) && !e.repeat) { e.preventDefault(); voice === 'off' ? talk() : quiet() } }

addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'd' && (e.metaKey || e.ctrlKey) && !shell) { e.preventDefault(); return swap() }
  if (e.key !== 'Escape') return
  e.preventDefault()
  if (['working', 'paused'].includes(state)) stop(); else if ($('text').value) { $('text').value = ''; typed() } else if (heard) { quiet(); talk() } else setSmall(true)        // drops half a sentence, and goes on listening
})
addEventListener('contextmenu', e => { if (shell) e.preventDefault() })
addEventListener('hashchange', () => { if (location.hash) location.reload() })

// Called by the Mac app.
window.native = {
  heard: heardIt, stop, swap, attending: on => { near = on; clearTimeout(resting); rest(); post('/attending', { on }) }, wipe: () => { post('/wipe') },
  focus: () => { unfold(); $('text').focus() },
  shown: () => { if (away) enter(); away = false; if (state === 'closed') toShell({ do: 'restart' }); else if (wanted && live && !byKey) talk() },
  hidden: () => { away = true; show() },
  keys: (text, hot) => { $('keys').textContent = text; $('hot').textContent = hot ?? ''; $('hotRow').hidden = $('talkRow').hidden = !hot },
  light: lightAway, room: h => { document.documentElement.style.setProperty('--room', `${h}px`); wake(100) },
  note
}
if (!shell) $('keys').textContent = 'Esc stops it'
show(); toShell({ do: 'hello' }); connect()
