// The bar at the top of the screen: the wreath, and one tablet under it. The Mac app shows this page in a window that
// stays on top. It also works in an ordinary browser window. Everything is a page inside the tablet, one at a time.
// Replies are text only. Nothing here makes a sound.
import { aloud, build, headline, parse, address, roomy, rtl, words } from '/answer.js'
import { Spring } from '/feel.js'
import { fits, isNo, isStop, isYes } from '/talk.js'
import { away as lightAway, countdown, enter, last, mood, place, progress, repeat, rolls, seal, settle, shape, veil, voice as sounds, wake, write, writes } from '/look.js'
import { dots, dress, keyed, onWindows, phrase, plain, question, speak, stepping, t } from '/words.js'

const $ = id => document.getElementById(id), root = document.documentElement, body = document.body, now = () => performance.now(), put = (e, text) => { if (e.textContent !== text) e.textContent = text }, hide = (id, on) => { if ($(id).hidden !== !!on) $(id).hidden = !!on }
const key = location.hash.slice(1) || sessionStorage.getItem('claudius') || ''
if (location.hash) { sessionStorage.setItem('claudius', key); history.replaceState(null, '', '/bar') }
const shell = window.webkit?.messageHandlers?.claudius, toShell = m => shell?.postMessage(m)
const kept = { get: k => { try { return localStorage.getItem(`claudius.${k}`) } catch { return null } }, set: (k, v) => { try { v === null ? localStorage.removeItem(`claudius.${k}`) : localStorage.setItem(`claudius.${k}`, v) } catch {} } }        // only how it looks and how far the first start came

// ---- what is going on
let state = 'connecting', live = false, practice = false, using = null, step = '', over = null, ended = false, proud = 0        // over: the app the person began to use, so that it paused. proud: just finished, until then
let parts = { done: 0, all: 0, list: [] }, asks = [], fault = null, note = null, lesson = null, jobs = [], marks = 0, allowed = { control: true, see: true }, chromeIs = 'off', settings = null, canFiles = false
let entry = null, entries = [], past = [], viewing = null, draft = null, offers = [], cleared = true, stale = false, scrolled = false, files = [], dropping = false        // entry: the request now, with its answer. stale: what stands there was said before the person changed the task. scrolled: they have moved this answer themselves
let page = null, first = 0, mending = false, listed = false, small = false, calm = false, near = true, touched = true, unseen = false, away = false, resting = 0, backTo = null, news = []        // backTo: the page an older answer was opened from. news: helpers that ended and were not looked at yet. page: opened by hand. first: page of the first start. small: closed by hand. calm: left alone
let voice = 'off', heard = '', loud = false, clean = false, wanted = false, byKey = false, spoken = '', writing = null, holds = Promise.resolve(), acting = null        // acting: stop, pause or resume was pressed, and the service has not answered yet. voice: off or open. loud: something else is playing sound. byKey: ⌃⌘ are held
const busy = () => ['working', 'paused'].includes(state), half = () => !!fault && (fault.act === 'again' || limited()) && !!entry?.parts.length && !cleared, missing = () => !onWindows() && !practice && !(allowed.control && allowed.see), current = () => asks[0] ?? null, counting = () => !!current()?.ms, cut = (s, n) => s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s

// A service that takes a message and never answers counts as one that refused it. A request may take longer, as long as anything comes from it: while it is busy with one, it sends an empty line now and then.
const SLOW = { '/permit': 60000, '/quit': 15000 }; let newsAt = 0
const post = async (path, body, quiet) => {
  const c = new AbortController(), at = now(), watch = setInterval(() => { if (now() - (path === '/tell' ? Math.max(at, newsAt) : at) > (SLOW[path] ?? 5000)) c.abort() }, 250)
  const r = await fetch(path, { method: 'POST', headers: { 'x-claudius-key': key }, body: body && JSON.stringify(body), signal: c.signal }).catch(() => null); clearInterval(watch)
  if (!r?.ok && !quiet && path !== '/attending' && state !== 'closed') tellThem({ key: 'notDone' }); else if (r?.ok && !quiet && note?.key === 'notDone') { note = null; show() }
  return !!r?.ok
}

// What a screen reader says, each thing once. The region is emptied in between, so that the same words are heard a second time.
function announce(text, id = 'tell') { if (!live || !text) return; const e = $(id); (e.all ??= []).push(text); e.textContent = ''; clearTimeout(e.soon); e.soon = setTimeout(() => { e.textContent = e.all.join(' '); e.all = [] }, 60) }

// ---- which page is shown, and whether the tablet is open. A question comes first, and what needs the person is never hidden.
function shown() {
  if (current()) return 'ask'
  if (fault?.front && !half()) return 'fault'        // when part of it was done and said, the fault is a line above that
  if (page) return page
  if ((first || mending) && state !== 'closed') return 'start'
  if (fault && !half()) return 'fault'
  if (lesson) return 'lesson'
  if (listed && busy() && parts.list.length > 1) return 'steps'
  return !cleared && (entry?.parts.length || marks || stale) || entry?.shows && busy() ? 'answer' : null
}
const begun = () => parts.done > 0 || !!step || state === 'paused'        // the first step has really started. Before that “1 of 4” would stand beside “Thinking”
const titled = p => ['history', 'tasks', 'more', 'settings'].includes(p)
const folded = () => (small || calm) && !byKey && writing === null && !counting() && !dropping
// What stands in the small pill, and what its button does. Null when there is nothing to say.
function few() {
  const many = parts.all > 1 && busy() && begun() ? t('of', Math.min(parts.done + 1, parts.all), parts.all) : ''
  if (state === 'closed') return { text: t('closed'), go: shell ? 'start' : 'tryAgain', act: again }
  const work = busy(); if (current()) return { text: t('needsAnswer'), go: 'show', gold: true, act: unfold, stop: work }
  if (note?.key === 'notSent') return { text: t('notSentPill'), go: 'show', gold: true, act: unfold, stop: work }
  if (first && !fault) return { text: t('start'), go: 'show', act: unfold }
  if (state === 'paused') return { text: t('paused'), go: 'resume', gold: true, act: resume, stop: true }        // a task that stands still can always go on from here
  // Words that found no place would otherwise be lost without anybody knowing.
  if (now() - copiedAt < 1500) return { text: t('copied'), stop: work }
  if (saved) return { text: t('notWritten'), go: 'copy', act: () => fromPill(copySaved), stop: work }
  if (note?.key === 'better') return { text: t('betterPill'), go: 'copy', act: () => fromPill(note.act), stop: work }
  if (fault) return { ...(limited() ? { text: t(fault.args?.[0] ? 'limitPill' : 'limitPillOnly', fault.args?.[0]) } : { text: t('needsFix'), gold: true }), go: 'show', act: () => { fault.front = true; unfold() }, stop: work }
  if (missing()) return { text: t('needsFix'), go: 'show', gold: true, act: () => { mending = true; unfold() }, stop: work }
  if (lesson) return { text: t('lessonOf', lesson.at, lesson.all), go: 'show', act: unfold, stop: work }
  const needy = jobs.find(j => JOB(j.state) === 'asking'); if (needy) return { text: t('jobNeeds', cut(named(needy), 14)), go: 'show', gold: true, act: () => { small = calm = false; open('tasks') }, stop: work }
  if (news.length) { const j = jobs.find(j => j.id === news[0]), good = JOB(j?.state) === 'done'; if (j) return { text: t(good ? 'jobDone' : 'jobStuck', cut(j.name || t('background'), 22)), go: good && j.result ? 'read' : 'show', act: () => { small = calm = false; good && j.result ? result(j) : open('tasks') }, stop: work } }
  if (state === 'working') { const app = using ? cut(using, 24 - (many ? many.length + 3 : 0)) : ''; return { text: app || many ? dots(app || t('working'), many) : t(step ? 'working' : 'thinking'), stop: true } }
  if (unseen) return { text: t('done'), go: 'read', act: read }
  if (voice === 'open') return { text: t(loud ? 'sayName' : 'listening') }
  if (state === 'connecting') return { text: t('starting') }
  return null
}
function doing(hearing) {
  if (byKey) return spoken || (meant ? t('letGoTell', meant.name || t('background')) : t('letGo')); if (writing !== null) return writing || t('letGoWrite'); if (hearing) return heard
  if (state === 'closed') return t(shell ? ended ? 'ended' : 'isClosed' : ended || tries > 2 ? 'endedPlain' : 'reconnect'); if (state === 'connecting') return t('starting'); if (dropping) return t('drop')
  if (acting === 'stop' && busy()) return t('stopping'); if (current()) return current().job ? t('tellTo', current().name || t('background')) : t('waiting'); if (onWay?.heard) return onWay.text; if (onWay?.slow) return t('sending'); if (acting === 'pause' && state === 'working') return t('pausing')
  if (state === 'paused') return over ? t('pausedFor', over) : t('paused'); if (state === 'working') return step ? stepping(step) : t('thinking')
  if (voice === 'open') return t(loud ? 'nameFirst' : 'justTalk'); if (state === 'stopped') return t('stoppedNext'); return ''
}
function hint() {
  if (files.length && !busy()) return t(files.length > 1 ? 'withAll' : 'withIt')
  if (first === 5) return t('typeHere'); if (practice) return t('practice'); if (!shell) return t('askPlain')
  const n = +(kept.get('hint') ?? 0), day = new Date().toDateString(); if (!first && kept.get('first') === 'done' && n < (settings?.dictate || onWindows() ? 3 : 4) && kept.get('hintDay') !== day && entries.length > 0) { kept.set('hintDay', day); kept.set('hint', n + 1) }        // four hints after the first start, one a day. The last one is about dictation
  return kept.get('hintDay') === day && !first ? t(`hint${kept.get('hint')}`) : t('ask')
}

function pill(f) { put($('short'), f?.text ?? t(state === 'stopped' ? 'stopped' : 'ready')); hide('pillGo', !f?.go); if (f?.go) { put($('pillGo'), t(f.go)); $('pillGo').classList.toggle('gold', !!f.gold) } hide('pillStop', !f?.stop) }
let shownPage = null, saidAt = 0, saying = 0, stage = '', stageAt = 0, pillSoon = 0, waysOn = false
function show() {
  const had = document.activeElement        // before anything is hidden: what is hidden loses the keyboard at once
  const p = shown(), hearing = byKey || writing !== null || voice === 'open' && !!heard, work = busy(), title = titled(p), closed = state === 'closed', ghost = passing(`${state}${title}${hearing}${!!current()}${!!onWay?.heard}`)
  if (away && !work && voice !== 'off') quiet()            // out of sight and nothing to do: the microphone goes off too
  if (!work) over = null; if (voice === 'off' && !byKey && writing === null) sounds(0)
  const look = hearing ? 'listening' : current() ? 'asking' : state; if (body.dataset.state !== look) body.dataset.state = look
  const f = few(), kind = !folded() ? 'full' : f ? 'pill' : 'none', cls = (n, on) => body.classList.toggle(n, !!on), typed = !!$('text').value
  cls('paged', p); cls('typed', typed); cls('asks', !!current()); cls('first', p === 'start' && first !== 5); cls('trying', p === 'start' && first === 5); if (body.classList.contains('dropping') !== dropping) { cls('dropping', dropping); repeat() }
  // the small pill. Its words are kept up to date also while it cannot be seen. When it makes room for the tablet, they go out as they are.
  clearTimeout(pillSoon); if (kind !== 'full' || place().kind !== 'pill') pill(f); else pillSoon = setTimeout(() => pill(few()), 90)
  for (const [id, is] of [['stop', 'stop'], ['pillStop', 'stop'], ['pause', 'pause'], ['resume', 'resume']]) $(id).classList.toggle('dim', acting === is)
  // the head
  hide('title', !title); if (title) put($('title'), t(p === 'more' ? 'menu' : p)); hide('form', title); hide('close', !title); hide('readIt', !(title || viewing) || !unseen); hide('files', !files.length || title)
  const some_ = parts.list.length > 1 && work, many = some_ && begun(), came = $('count').hidden && many && !title; hide('count', title || !many); if (came && !ghost && !still.matches) $('count').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: document.querySelector('.ghost') ? 80 : 0, fill: 'backwards' }); if (many) { const n = Math.min(parts.done + 1, parts.all); put($('count'), t('of', n, parts.all)); $('count').setAttribute('aria-expanded', p === 'steps'); $('count').setAttribute('aria-label', t('stepOf', n, parts.all)) } if (!some_) listed = false
  const asks_now = !!current(); hide('go', title || !typed || closed); hide('mic', title || typed || closed || asks_now || state === 'paused' && !hearing); hide('clock', title || work || typed || asks_now || closed); hide('resume', state !== 'paused' || asks_now && !stopped_()); hide('pause', state !== 'working' || asks_now); hide('stop', !work); hide('again', title || !closed); put($('again'), t(shell ? 'startAgain' : 'tryAgain')); hide('menu', title || asks_now); $('menu').setAttribute('aria-expanded', p === 'more')        // Stop has the last place, so it never moves while the others come and go
  $('mic').classList.toggle('on', voice !== 'off'); $('mic').classList.toggle('deaf', voice === 'open' && loud); $('mic').setAttribute('aria-pressed', voice !== 'off'); $('text').disabled = closed && !typed; $('text').readOnly = closed        // what was being written can still be read and copied
  const words = doing(hearing), rests = !work && !hearing && !current() && !closed && !onWay, own = hearing ? 'hear' : `${!!onWay?.heard}${state}${acting}${current()?.id ?? ''}${!!current()?.read}`
  hide('doing', !words); cls('says', words); cls('rests', rests); $('doing').classList.toggle('soft', rests || closed); if (!words || !$('hint').keyed) { const h = hint(); keyed($('hint'), h); if ($('text').placeholder !== h) $('text').placeholder = h } $('doing').classList.toggle('wraps', state === 'paused' && !!over)
  // While it works the words change at most every 0.4 seconds, and it is always the newest that show.
  clearTimeout(saying); if (own !== stage) stageAt = now(); const wait = own === stage && state === 'working' && !hearing && now() - stageAt > 60 ? 400 - (now() - saidAt) : 0; stage = own
  if (words && words !== $('doing').textContent) { if (wait > 0) saying = setTimeout(show, wait); else { const e = $('doing').firstElementChild; put(e, words); saidAt = now(); cls('long', hearing && e.offsetWidth > $('doing').offsetWidth) } }
  const tip = work && !hearing && !current() ? words : ''; if ($('text').title !== tip) $('text').title = tip        // in full, when it does not fit
  // Somebody who types while it works learns the first few times what the two ways to send do.
  const two = typed && work && !title && !current() && !closed; if (!two) waysOn = false; else if (!waysOn && +(kept.get('ways') ?? 0) < 5) { waysOn = true; kept.set('ways', +(kept.get('ways') ?? 0) + 1) } hide('ways', !waysOn); if (waysOn) keyed($('ways'), t('ways'))
  // the page
  if (closed !== show.closed) offline(show.closed = closed); if (p === 'steps') steps(); if (p === 'ask') asking(); if (p === 'fault') mend(); if (p === 'start') starting(); if (p === 'answer') foot(); if (p === 'lesson') teach(); line(p); queue(); ghost?.()
  const from = shownPage; if (p !== shownPage) { turn(p); if (p === 'settings') cutRows() }        // the rows are cut again when it is known how much room there is
  const w = p === 'answer' && (viewing ?? entry)?.wide ? 640 : 480; if (kind !== place().kind || p !== place().page || Math.min(w, innerWidth - 16) !== place().w || kind === 'pill') fit(kind, w, p)
  if (p !== from) land(p, from, had); if (p === 'start') startSays(); soften()
  // the wreath
  mood(hearing ? 'listening' : current() ? 'asking' : state === 'working' ? using || step ? 'working' : 'thinking' : state === 'paused' ? 'paused' : state === 'stopped' && voice === 'off' ? 'stopped' : ['closed', 'connecting'].includes(state) || fault && !limited() ? 'closed' : proud > now() ? 'done' : voice === 'open' && !loud ? 'listening' : 'rest')
  if (first) progress(0, 0); else { const some = parts.list.length > 1 && (work || proud > now()); progress(some ? parts.done : 0, some ? parts.all : 0) }
  seal(unseen && !work); const status = byKey || hearing ? t('listening') : current() ? t('needsAnswer') : `${f?.text ?? t(state === 'stopped' ? 'stopped' : 'ready')}`; $('tips').setAttribute('aria-label', t('wreath', status)); $('tips').setAttribute('aria-expanded', kind === 'full')
  const needs = !!(fault || state === 'paused'); if (needs && !show.needs && away) toShell({ do: 'show' }); show.needs = needs        // hidden, it comes back for an error or a pause (a question and an end do it below), and never takes the keyboard
  if (work !== show.told) toShell({ do: 'busy', on: show.told = work })       // so that Esc twice can stop it from any app
  if (counting() !== !!show.counts) toShell({ do: 'counts', on: show.counts = counting() })        // while time runs, the bar cannot be hidden either
  keepPlace()
}
// When the head changes, what leaves it fades out while the new things come, so that it is never empty. What stays does not move.
const HEAD = ['title', 'count', 'hint', 'doing', 'go', 'mic', 'clock', 'resume', 'pause', 'menu', 'stop', 'again', 'readIt', 'close'], heads = () => new Map(HEAD.map(id => { const e = $(id); return [id, e.hidden || e.closest('[hidden]') || id === 'hint' && (!$('doing').hidden || $('text').value) || id === 'doing' && $('text').value && !body.matches('[data-state=listening]') ? null : ['title', 'doing', 'hint'].includes(id) ? e.textContent : id === 'count' ? id : `${id} ${$('head').offsetWidth - e.offsetLeft}`] }))        // a sign that moves goes out where it was and comes in where it is now
let headIs = ''; const born = {}, WORDS = ['title', 'doing', 'hint']        // born: since when each part of the head has been what it is
function passing(key) {
  if (key === headIs) return null; headIs = key; if (place().kind !== 'full' || still.matches || document.hidden) return null
  const head = $('head'), was = heads(), old = head.cloneNode(true), w = head.offsetWidth; old.querySelector('textarea').value = $('text').value
  return () => {
    // Only what a person has seen fades out. Two changes in one moment therefore take the old things away together.
    const is = heads(), at = now(), gone = HEAD.filter(id => was.get(id) && was.get(id) !== is.get(id) && at - (born[id] ?? -1e9) > 60), over = gone.some(id => WORDS.includes(id)) || !!document.querySelector('.ghost')
    for (const id of HEAD) if (is.get(id) !== was.get(id)) { born[id] = at; if (is.get(id)) (id === 'doing' ? $(id).firstElementChild : $(id)).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, delay: over && WORDS.includes(id) ? 80 : 60, fill: 'backwards' }) }
    if (!gone.length) return
    for (const id of [...HEAD, 'text']) if (!gone.includes(id)) { const e = old.querySelector('#' + id); if (e && !(id === 'text')) e.style.visibility = 'hidden'; else if (e) e.style.color = 'transparent' }
    old.classList.add('ghost'); old.inert = true; old.setAttribute('aria-hidden', 'true'); old.style.cssText = `width:${w}px;margin-left:${-w / 2}px`; head.after(old); along(old); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' }); setTimeout(() => old.remove(), 80)
    $('head').classList.add('turns'); clearTimeout(passing.over); passing.over = setTimeout(() => $('head').classList.remove('turns'), 100)        // the caret waits until the old words are gone
  }
}
// The keyboard never falls out of the bar. When the thing it was on goes away, it goes to what took its place: Resume for Pause,
// the next line in a list, the answer that was opened, and otherwise the field. A click beside everything lets go of it.
let hadIt = null; const SWAPS = { pause: 'resume', resume: 'pause', askNo: 'text', askYes: 'text', older: 'newer', newer: 'older' }, READS = ['pillGo', 'noteGo', 'readIt', 'halfGo'], stops = box => [...box.querySelectorAll('button:not([hidden]):not(:disabled),input:not([hidden]):not(:disabled)')], there = e => !!e?.isConnected && !e.disabled && !e.closest('[hidden],[inert]') && (!e.closest('#full') || place().kind === 'full') && (!e.closest('#pill') || place().kind === 'pill')
addEventListener('focusin', e => { if (e.target.closest('.ghost')) return; const box = e.target.closest('#files,#told,#names,#taskList,#queue,#log,#next,#list'); hadIt = { e: e.target, box, i: box ? stops(box).indexOf(e.target) : -1 }; if (e.target !== $('tips')) $('tips').classList.remove('quietly') })
addEventListener('pointerdown', () => setTimeout(() => { if (document.activeElement === body && there(hadIt?.e)) hadIt = null }), true)
function keepPlace() {
  if (!hadIt || !document.hasFocus() || there(hadIt.e)) return; const a = document.activeElement; if (a && a !== body && a !== hadIt.e && there(a)) return
  const { e, box, i } = hadIt, all = there(box) ? stops(box) : []; let to = place().kind !== 'full' ? $('tips') : null
  to ??= there($(SWAPS[e.id])) ? $(SWAPS[e.id]) : all.length ? all[Math.min(Math.max(0, i), all.length - 1)] : box?.id === 'told' && there($('rules')) ? $('rules') : box?.id === 'names' && there($('newName')) ? $('newName') : shownPage === 'answer' && (READS.includes(e.id) || e.classList.contains('result')) ? $('said') : null
  to ??= [$('text'), $('again'), $('close'), shownPage === 'start' ? $('startGo') : null, $('tips')].find(there); if (to === $('tips')) to.classList.add('quietly'); to?.focus({ preventScroll: true }); if (to === $('text')) to.setSelectionRange(to.value.length, to.value.length)
}
// One page goes out, the other comes in. Afterwards the page before a question is there again, just as it was.
function turn(p) {
  const old = shownPage && $(shownPage), w = $('full').offsetWidth; shownPage = p
  if (old && now() - old.since < 60) old.hidden = true        // it was never seen, because more news came at once
  else if (old) { old.style.cssText = `width:${w}px;left:50%;right:auto;margin-left:${-w / 2}px`; old.classList.add('out'); old.inert = true; clearTimeout(old.going); old.going = setTimeout(() => { old.classList.remove('out'); old.hidden = true; old.style.cssText = '' }, 80) }        // it keeps its width until it is gone, so that its words never move
  if (p) { const e = $(p); clearTimeout(e.going); e.classList.remove('out'); e.style.cssText = ''; e.inert = false; e.hidden = false; e.since = now() }
}
// An answer that makes room for the next request fades out as a whole, as a copy, while the page itself is ready for new words.
function echo() {
  const e = $('answer'); if (!live || shownPage !== 'answer' || place().kind !== 'full' || still.matches || document.hidden) return
  const old = e.cloneNode(true), at = $('said').scrollTop, w = $('full').offsetWidth; old.style.cssText = `width:${w}px;left:50%;right:auto;margin-left:${-w / 2}px`; old.classList.add('out'); for (const f of old.querySelectorAll('.fresh')) f.classList.remove('fresh'); old.inert = true; old.setAttribute('aria-hidden', 'true'); e.after(old); old.querySelector('#said').scrollTop = at; setTimeout(() => old.remove(), 80)
  e.since = now(); $('you').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 80, fill: 'backwards' })
}
// Where the keyboard goes when the page changes. A question gets it at the safe button, but never takes it from somebody who has
// the caret in a field: the next space bar would press that button. If the field goes away with its page, its words go on in the
// main field meanwhile. Afterwards everything is back where it was. Only when the bar has the keyboard at all.
let before_ = null, lent = null, byTab = false
function lend(e) { lent = { e, was: $('text').value }; $('text').value = e.value; const at = [e.selectionStart, e.selectionEnd]; grow(); show(); $('text').focus({ preventScroll: true }); $('text').setSelectionRange(...at) }
function giveBack() { const { e, was } = lent, s = $('text').value, at = [$('text').selectionStart, $('text').selectionEnd]; lent = null; if (e.isConnected) { e.value = s; $('text').value = was } else $('text').value = [was, s].filter(Boolean).join('\n'); grow(); return { e: e.isConnected ? e : $('text'), at } }
const fieldOf = e => e?.matches?.('input:not([type=checkbox]),textarea') ? e : null, seen = e => !!e?.isConnected && !!e.offsetParent && !e.closest('[inert]')
function land(p, from, had) {
  if (p === 'ask' && from !== 'ask') { const f = fieldOf(had); before_ = { e: had, at: f && [f.selectionStart, f.selectionEnd] } }
  if (p === 'ask' && from !== 'ask') { byTab = false; const f = fieldOf(had); if (f && f !== $('text')) lend(f) }
  const back = p !== 'ask' && lent ? giveBack() : null; if (back) { before_ = back; show() }
  if (!document.hasFocus()) return
  if (p === 'ask') { if (document.activeElement !== $('text')) $('askNo').focus({ preventScroll: true, focusVisible: false }) }
  else if (from === 'ask') { const b = before_; before_ = null; if (!back && document.activeElement === $('text') && $('text').value) return; const e = seen(b?.e) && b.e !== document.body ? b.e : $('text'); if (!e.disabled && seen(e)) { e.focus({ preventScroll: true }); if (b?.at && e === b.e) try { e.setSelectionRange(...b.at) } catch {} } }
}
// Where a page has more above or below, it fades out there. An answer that can be moved can also be moved with the keyboard.
let softening = false
function edges(e) {
  const wide = e.classList.contains('slide'), all = wide ? e.scrollWidth : e.scrollHeight, part = wide ? e.clientWidth : e.clientHeight, at = Math.abs(wide ? e.scrollLeft : e.scrollTop), runs = all > part + 1
  e.classList.toggle('up', runs && at > 1); e.classList.toggle('down', runs && all - part - at > 1)
  if (wide || ['said', 'askQuote', 'askTop'].includes(e.id)) { const name = e.tagName === 'PRE' ? 'wideCode' : 'wideTable'; e.tabIndex = runs ? 0 : -1; runs ? e.setAttribute('role', 'region') : e.removeAttribute('role'); if (wide) runs ? e.setAttribute('aria-label', t(name)) : e.removeAttribute('aria-label') }
  if (e.id === 'askQuote') hide('askRead', !runs || all - part - at < 2)
}
function soften() { if (softening || !shownPage) return; softening = true; requestAnimationFrame(() => { softening = false; const p = shownPage && $(shownPage); if (p) for (const e of p.querySelectorAll('.scroll,.slide')) edges(e); if (shownPage === 'answer') caption(); if (shownPage === 'steps') follow() }) }
addEventListener('scroll', e => { if (e.target.matches?.('.scroll,.slide')) { edges(e.target); if (shownPage === 'steps') follow() } }, { passive: true, capture: true })
// The size: 480 or 640 wide, as high as the page. Asked of the page once for each change of state. A page never grows past the
// lower edge of the screen: whatever stands above it takes from its height, and then it scrolls.
const LEAN = (() => { const s = new Spring(0, 0.3, 0.06).go(1), all = [1]; for (let i = 0; i < 24; i++) all.push(1 - s.step(1 / 60)); return all })()        // how the edge of the tablet travels, for words that go along with it
let floor = 0, begins_ = false, movedAt = -1e9        // begins_: a new answer starts. movedAt: when something above the page last pushed it up or down
function fit(kind = place().kind, w, p = shownPage) {
  w = Math.min(w ?? (p === 'answer' && (viewing ?? entry)?.wide ? 640 : 480), innerWidth - 16); const y = 96; $('jobs').hidden = !jobs.length
  if (kind === 'pill') return shape({ kind, w: Math.ceil($('pill').offsetWidth), h: 28, y, page: null })
  if (kind === 'none') return shape({ kind, y, page: null })
  const was = parseFloat($('full').style.width), before = place(); if (was !== w) $('full').style.width = `${w}px`
  if (was && was !== w && before.kind === 'full' && !still.matches) lean((w - was) / 2, p)
  fitFiles(); const above = [$('head'), $('ways'), $('files'), $('note'), $('queue')].reduce((n, e) => n + e.offsetHeight, 0); if (p && p === fit.page && above !== fit.above) movedAt = now(); fit.page = p; fit.above = above; const most = Math.max(160, Math.min(p === 'settings' ? 480 : 420, room - y - above - 16)); if (fit.most !== most) { fit.most = most; $('pages').style.setProperty('--most', `${most}px`); if (p === 'settings') cutRows() }
  let high = 0; if (p) { if (p === 'answer' && !draft) snap($('said')); if (p === 'ask') snap($('askQuote')); high = $(p).offsetHeight }
  // An answer that is being written grows three lines at a time, and never gets lower on the way, also not than what stood there
  // before it. It takes its own height when it is complete, or when nothing new has come for a moment.
  if (p === 'answer' && draft && !viewing) { if (before.page !== 'answer' || begins_) { begins_ = false; floor = Math.min(before.page ? before.h - above : 0, most) } if (!draft.calm) high = Math.min(most, 112 + Math.ceil(Math.max(0, high - 112) / 66) * 66); floor = high = draft.calm ? high : Math.max(floor, high) }
  shape({ kind, w, h: above + high, y, page: p })
}
// In a tablet that gets wider or narrower, the words travel with its edge instead of jumping to it: what stands at the start comes
// from the old start, what stands at the end from the old end. A copy of the head that fades out meanwhile travels along.
let leans = { s: 0, at: -1e9 }; const TRIP = (LEAN.length - 1) * 1000 / 60, travel = (e, x) => e?.animate(LEAN.map(k => ({ transform: `translateX(${(x * k).toFixed(1)}px)` })), { duration: TRIP })
function along(head) { const t = now() - leans.at; if (t < TRIP) for (const e of head.children) { const a = travel(e, ['title', 'count', 'form'].includes(e.id) ? leans.s : -leans.s); a.currentTime = t } }
function lean(d, p) {
  const s = root.dir === 'rtl' ? -d : d, go = travel; leans = { s, at: now() }; along($('head')); for (const id of ['ways', 'files', 'note', 'queue', p]) if (id && !$(id).hidden) go($(id), id === 'answer' ? $('answer').dir === 'rtl' ? -d : d : s)
}
// Text that does not fit ends in the middle of a line, under the fade, so that it is clear that it goes on.
function snap(e) {
  e.style.maxHeight = ''; if (e.offsetParent === null || e.scrollHeight <= e.clientHeight + 1 || e.scrollTop > 1) return; const top = e.getBoundingClientRect().top, end = e.clientHeight
  for (const b of e.id === 'askQuote' ? [e] : e.querySelectorAll('p,li,td,pre')) { const r = b.getBoundingClientRect(), css = getComputedStyle(b), line = parseFloat(css.lineHeight), from = r.top - top + parseFloat(css.paddingTop), n = Math.floor((end - from) / line - 0.5); if (r.top - top < end && (b === e || r.bottom - top > end) && n >= 1) { e.style.maxHeight = `${Math.round(from + (n + 0.5) * line)}px`; return } }
}
const still = matchMedia('(prefers-reduced-motion:reduce)'); let room = shell ? 820 : Math.min(860, innerHeight - 8); { const o = new ResizeObserver(() => { if (place().kind !== 'none') fit() }); for (const e of [$('head'), $('ways'), $('files'), $('note'), $('queue'), $('pill'), ...$('pages').children]) o.observe(e) } addEventListener('resize', () => { if (!shell) room = Math.min(860, innerHeight - 8); fit() })

// ---- opening, closing, being left alone
// Left alone, the bar draws back to a few words. Not while something is typed, chosen with the mouse, or being read.
function rest() {
  clearTimeout(resting); if (!shell || near || calm || small) return
  const read = shownPage === 'answer' && entry ? partsOf(entry).reduce((n, s) => n + s.length, 0) * 65 : 0
  resting = setTimeout(() => {
    if (near || byKey || writing !== null || calm || small || $('text').value || shownPage === 'steps' && $('addText').value || files.length || !getSelection().isCollapsed || page || first || mending || current() || fault && !limited() || lesson || dropping) return near || byKey || calm || small ? null : rest()        // not now, so it looks again later
    if (shownPage === 'answer' && !busy() && !touched) unseen = true        // nobody was there to read it, so it says so
    calm = true; show()
  }, (busy() ? 2500 : 8000) + read)
}
const unfold = () => { small = calm = false; if (!page) unseen = false; if (current()) arm(); show(); rest() }
function fold() { if (counting()) return; page = viewing = backTo = null; mending = false; small = true; $('text').blur(); show() }
function read() { const other = viewing; page = viewing = backTo = null; unseen = false; cleared = false; if (other) draw(); unfold(); $('said').scrollTop = 0 }
let openedAt = -1e9
function open(p) {
  if (current()) return unfold(); openedAt = now(); if (fault) fault.front = false; if (page === p) return shut(); viewing = backTo = null; page = p; small = calm = false; if (p === 'history') { $('find').value = ''; if (sought) post('/past', { find: '' }, true); past_() } if (p === 'tasks') { news = []; tasks() } if (p === 'settings') tab(kept.get('tab') ?? 'general'); show()
  const e = { more: () => $('toHistory'), history: () => $('find').hidden ? $('log').querySelector('button') : $('find'), settings: () => $('tabs').querySelector('[aria-selected=true]') }[p]?.()        // in the tasks the first button is Stop, so there it is the title
  if (document.hasFocus()) (e ?? $('title')).focus({ focusVisible: false, preventScroll: true })
}
function shut(all) {        // from an older answer back to the row it was opened from, unless everything is to go
  const x = viewing; if (!all && x && page === 'answer' && backTo) { page = backTo; viewing = backTo = null; page === 'history' ? past_() : tasks(); show(); const e = page === 'history' ? [...$('log').querySelectorAll('button')].find(b => b.x === x) : $('taskList').querySelector(`[data-id="${CSS.escape(x.job)}"] .result`); return void e?.focus({ preventScroll: true }) }
  page = viewing = backTo = null; draw(); unseen = false; show(); rest(); if (first || mending) $('startTitle').focus({ preventScroll: true, focusVisible: false }); else if (!$('text').disabled) $('text').focus()
}
const press = (id, f) => { $(id).onclick = f }
press('pillGo', () => few()?.act?.()); press('pillStop', () => stop()); press('close', () => shut()); press('goBack', () => shut()); press('fold', () => fold()); press('readIt', read); press('clock', () => open('history')); press('menu', () => open('more')); press('toHistory', () => { page = null; open('history') }); press('toTasks', () => { page = null; open('tasks') }); press('toSettings', () => { page = null; open('settings') }); press('toDictate', () => { page = null; kept.set('tab', 'voice'); open('settings') }); press('jobs', () => open('tasks'))
press('count', () => { listed = !listed; page = null; show() }); press('quit', () => { if (shell) toShell({ do: 'quit' }); else post('/quit') })
$('pill').onclick = e => { if (!e.target.closest('button')) { if (parts.list.length > 1 && busy()) listed = true; unfold(); $('text').focus() } }

// ---- a line that leaves by itself, and what needs mending
// Without a button it has its time. That stands still while the line cannot be seen, or somebody is at it with the mouse or the
// keyboard. The pages with a title show only what belongs to them, and nothing from the task.
const PAGED = ['notDone', 'nameLong', 'keyTaken', 'keyNeeds', 'noRoom', 'noSecrets', 'chromeAsking']
function tellThem(n) {
  note = n?.key || n?.text ? n : null; clearInterval(tellThem.clock); if (!note) return show(); const words = phrase(note); let left = n.ms ?? (n.go ? 0 : Math.max(8000, words.length * 90))
  if (left) tellThem.clock = setInterval(() => { if (note !== n) return clearInterval(tellThem.clock); const e = $('note'); if (e.hidden || line.on !== n || place().kind !== 'full' || e.matches(':hover') || e.contains(document.activeElement)) return; if ((left -= 250) <= 0) { note = null; show() } }, 250)
  announce(words); show()
}
function line(p) {
  const titled_ = titled(p), j = !titled_ && !current() ? jobs.find(j => j.id === news[0]) : null, good = JOB(j?.state) === 'done', broken = !titled_ && !['ask', 'answer'].includes(p) && half() ? why(fault) : null, needy = !titled_ && !current() ? jobs.find(j => JOB(j.state) === 'asking') : null
  const n = line.on = state === 'closed' && (p === 'settings' || $('text').value && !titled_) ? { key: p === 'settings' ? 'closedSet' : 'wordsKept', stays: true }
    : broken ? { text: [phrase(fault), broken.text && t(broken.text)].filter(Boolean).join(' '), go: broken.go && ACTS[broken.go][0], act: broken.go && ACTS[broken.go][1], gone: () => { fault = null } }
    : note && (!titled_ || PAGED.includes(note.key)) ? note : titled_ ? null
    : saved ? { key: 'wordsHere', go: 'copy', act: () => copySaved(), gone: () => keepSaved('') }
    : missing() && !mending && !first && p !== 'start' && state !== 'closed' ? { key: 'macMissing', go: 'show', act: () => { mending = true; show() }, stays: true }
    : needy ? { key: 'jobNeeds', args: [named(needy)], go: 'show', gold: true, act: () => open('tasks'), stays: true }
    : j ? { key: good ? 'jobDone' : 'jobStuck', args: [named(j)], go: good && j.result ? 'read' : 'show', act: () => good && j.result ? result(j) : open('tasks'), gone: () => { news = news.filter(id => id !== j.id) } } : null
  hide('note', !n); if (!n) return
  keyed($('note').firstElementChild, phrase(n)); hide('noteGo', !n.go); $('noteGo').classList.toggle('gold', !!n.gold); if (n.go) put($('noteGo'), t(n.go)); $('noteGo').onclick = () => { const f = n.act; if (note === n) note = null; f?.(); show() }; hide('noteX', !!n.stays); $('noteX').onclick = () => { n.gone?.(); if (note === n) note = null; show() }
}
// The limit of the plan is not a fault: nothing can be mended, and it is over at a certain time.
let limitOver = 0; const limited = () => ['limit', 'limitOnly'].includes(fault?.key)
function untilClock(s) { const m = /^(\d{1,2}):(\d{2})\s*(?:([ap])\.?m\.?)?$/i.exec(s ?? ''); if (!m) return 0; const d = new Date(), h = m[3] ? +m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0) : +m[1]; d.setHours(h, +m[2], 5, 0); return (d - Date.now() + 864e5) % 864e5 }
// Something the service or the Mac app said in a sentence.
function word(text) {
  const n = plain(text); if (entry && ['over', 'fault'].includes(n.kind)) did(phrase(n))
  if (n.kind === 'over') { over = n.args[0]; return show() }
  if (n.kind === 'closed') { ended = true; return show() }
  if (n.kind === 'fault') { fault = { ...n, front: true }; const ms = untilClock(n.args[0]); if (ms) fault.args = [clockTime((Date.now() + ms - 5000) / 1000)]; if (entry && n.act === 'again') entry.failed = true; if (half() && page) { page = viewing = backTo = null; draw() } const text = why(fault).text; announce([phrase(fault), text && t(text)].filter(Boolean).join(' '), 'alarm'); clearTimeout(limitOver); if (limited() && ms) limitOver = setTimeout(() => { if (limited()) { fault = null; show() } }, ms); return show() }
  tellThem(n.act === 'shortcut' ? { ...n, go: 'another', act: learn } : n)
}
const ACTS = { again: ['tryAgain', () => { const a = entry ? whole_(entry) : ''; fault = null; if (a) tell(a) }], keep: ['keepGoing', () => { fault = null; tell(t('keepSay')) }], teach: ['showMe', () => { fault = null; tell(t('showSay')) }], restart: ['tryAgain', () => again()], privacy: ['openSettings', () => { toShell({ do: 'privacy', pane: 'microphone' }); fault = null }], chrome: ['tryAgain', () => { fault = null; post('/chrome') }] }
// Why it did not work, as far as that is known, and what helps. What was half done goes on from there and does not start again:
// the first half could happen twice. Where this Mac does not let me, I show how the person does it.
function why(f) {
  const m = f.more ?? '', some = !!(entry?.acted || entry?.parts.length)        // what went wrong is in the list of what was done too, but it is no step
  if (f.key === 'unfinished') return /permission|not (?:allowed|permitted)|access (?:is )?denied/i.test(m) ? { text: 'barred', go: 'teach' } : some ? { text: /max_turns/.test(m) ? 'tooLong' : 'didKept', go: 'keep', other: 'teach' } : { text: 'nothingYet', go: 'again' }
  if (f.key === 'noStart') return { text: /ENOENT|not found/i.test(m) ? 'noClaude' : /log ?in|sign ?in|\bauth|\b401\b|credential/i.test(m) ? 'signIn' : 'mayWork', go: 'restart' }
  return { text: { chromeNo: 'chromeNoText', micOff: 'micOffText' }[f.key], go: f.act, other: f.key === 'chromeNo' ? 'apart' : null }
}
function mend() {
  const { text, go, other } = why(fault), act = ACTS[go], usable = act && (shell || !['restart', 'privacy'].includes(go))
  put($('faultTitle'), phrase(fault)); hide('faultText', !text); if (text) put($('faultText'), t(text)); put($('faultGo'), t(usable ? act[0] : 'ok')); $('faultGo').onclick = () => { if (usable) act[1](); else fault = null; show() }
  hide('faultMore', !other); if (other) put($('faultMore'), t(other === 'apart' ? 'apart' : ACTS[other][0])); $('faultMore').onclick = () => { if (other === 'apart') { choose({ browser: 'separate' }); fault = null } else ACTS[other][1](); show() }
  hide('faultCopy', !fault.more); $('faultCopy').onclick = () => copy(fault.more, $('faultCopy'))
}
press('faultX', () => { fault = null; show() })
const again = () => { if (shell) { ended = false; toShell({ do: 'restart' }) } else comeBack(true) }; press('again', again)

// ---- the answer
// One entry for one task: what was asked, what was changed on the way, what it did, and what it said last. old: what it had said
// before the last change. That counts only as long as nothing new has come.
const fresh = ask => ({ ask, at: null, parts: [], old: null, then: [], did: [], acted: false, shows: false, wide: false, stopped: false, failed: false }), partsOf = x => x.parts.length ? x.parts : x.old ?? [], whole_ = x => [x.ask, ...x.then].filter(Boolean).join('\n')
function did(s) { const all = entry?.did; if (!all || !s || all.at(-1) === s) return; all.push(s); if (all.length > 50) all.shift() }
function pushText(text, final) {
  if (!entry) entries.push(entry = fresh('')); if (!draft) { const e = document.createElement('div'); e.className = 'part'; e.model = []; draft = { e, at: now(), n: entry.parts.length }; entry.parts.push(''); cleared = false }
  entry.parts[draft.n] = text; const d = draft, blocks = parse(text, final), begins = !d.e.parentNode
  if (begins && !viewing) {        // a new part: what was said before it steps back
    if (!final && text.length <= 90 && now() - d.at < 120) { clearTimeout(d.soon); d.soon = setTimeout(() => { if (draft === d) pushText(entry.parts[d.n], false) }, 120); return }        // a moment to see whether it is a short answer
    if (stale) { stale = false; $('said').replaceChildren() } if (entry.parts.length < 2) begins_ = true
    for (const o of $('said').children) { o.classList.remove('big'); o.classList.add('before') }
  }
  // It gets the wide tablet before its first words show, or for a table when it is complete. In between, no line may break anew.
  if (roomy(blocks)) { if (begins && entry.parts.length < 2 || final && blocks.some(b => b.kind === 'table')) entry.wide = true; else if (!entry.wide) entry.narrow = true }
  if (begins && !viewing) {
    $('said').append(d.e); if (calm && !page) unfold(); if (page && page !== 'answer') unseen = true
    if (live && shownPage !== 'ask' && !page) { show(); write(d.e, () => { show(); fit() }) }
  }
  if (!viewing) lay(d.e, blocks); clearTimeout(d.rests); d.calm = false; if (!final) d.rests = setTimeout(() => { if (draft === d) { d.calm = true; fit() } }, 400)
  if (final) { clearTimeout(d.soon); last(d.e); draft = null }
  if (d.e.previousElementSibling && $('said').scrollHeight > $('said').clientHeight + 4 && !d.moved && !scrolled) { d.moved = true; $('said').scrollTop = d.e.offsetTop - $('said').offsetTop }        // the new part begins at the top
  show(); if (final) fit()
}
// It said the same once more in other words, so the older one goes.
function unsaid(text) { const i = entry?.parts.indexOf(text) ?? -1; if (i < 0 || entry.parts.length < 2 || draft?.n === i) return; entry.parts.splice(i, 1); if (draft && draft.n > i) draft.n--; if (!viewing) { draw(); show(); fit() } }
// Draws only the blocks that changed.
function lay(e, blocks) {
  const big = headline(blocks) && e.big !== false; if (!big && blocks.length) e.big = false; e.classList.toggle('big', big && !e.classList.contains('before')); e.classList.toggle('led', blocks.length > 1 && headline(blocks.slice(0, 1)) && !e.classList.contains('before'))
  blocks.forEach((b, i) => { const m = JSON.stringify(b); if (e.model[i] === m) return; const n = build(b), old = e.children[i]; if (old) old.replaceWith(n); else { if (i || !writes(e)) n.classList.add('fresh'); e.append(n) } e.model[i] = m; if (!i && writes(e)) veil(n) })
  while (e.children.length > blocks.length) { e.lastChild.remove(); e.model.pop() }
}
function draw() {        // an answer from before, or the one of now, as a whole
  settle(); const x = viewing ?? entry; scrolled = false; stale = !viewing && !!x && !x.parts.length && !!x.old; $('you').classList.remove('open'); if (draft && !viewing) draft.e = Object.assign(document.createElement('div'), { className: 'part', model: [] }); $('said').replaceChildren(...(x ? partsOf(x) : []).map((s, i, all) => { const e = draft && !viewing && i === draft.n ? draft.e : Object.assign(document.createElement('div'), { className: 'part', model: [] }); if (i < all.length - 1 || stale) e.classList.add('before'); const b = parse(s); lay(e, b); if (roomy(b) && !x.narrow) x.wide = true; return e }), ...(viewing && x.did.length ? [doings(x)] : [])); $('said').scrollTop = 0
}
// What it did for an older answer, and where it stopped: folded away, one line for each step.
function doings(x) {
  const e = document.createElement('div'), b = document.createElement('button'), ol = document.createElement('ul'); e.className = 'did'; b.type = 'button'; b.className = 'chip'; b.textContent = t('whatIDid', x.did.length); b.setAttribute('aria-expanded', false); ol.hidden = true
  ol.append(...x.did.map(s => { const li = document.createElement('li'); li.dir = 'auto'; li.textContent = stepping(s); return li })); b.onclick = () => { ol.hidden = !ol.hidden; b.setAttribute('aria-expanded', !ol.hidden); fit(); soften(); if (!ol.hidden) b.scrollIntoView({ block: 'nearest' }) }; e.append(b, ol); return e
}
// The line above the answer: what was asked. One that is too long opens with a click, and then it can be chosen and copied.
const day_ = d => new Date(d).toDateString(), hour = d => new Date(d).toLocaleTimeString(tag(), { hour: 'numeric', minute: '2-digit' })
const when = at => day_(at) === day_(Date.now()) ? hour(at) : day_(at) === day_(Date.now() - 864e5) ? `${t('yesterday')}, ${hour(at)}` : new Date(at).toLocaleDateString(tag(), { day: 'numeric', month: 'short' })
const asks_for = x => [x.ask, ...x.then.map(s => t('thenAsk', s))].filter(Boolean).join(' · ')
const asks_short = x => x.then.length ? [x.ask && cut(x.ask, 26), t('thenAsk', x.then.at(-1))].filter(Boolean).join(' · ') : x.ask        // in one line the newest change counts, so the first words make room for it
function caption() { const e = $('you'), open = e.classList.contains('open'), long = open || e.full !== e.brief || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2; if (long === (e.tabIndex === 0) && e.getAttribute('aria-expanded') === (long ? String(open) : null)) return; e.tabIndex = long ? 0 : -1; if (long) { e.setAttribute('role', 'button'); e.setAttribute('aria-expanded', open) } else { e.removeAttribute('role'); e.removeAttribute('aria-expanded') } }
$('you').onclick = () => { if ($('you').tabIndex || !getSelection().isCollapsed) return; const e = $('you'); caps(e, e.classList.toggle('open') ? e.full : e.brief); e.scrollTop = 0; caption(); fit() }
$('you').onkeydown = e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); $('you').click() } }
// What was just changed is the part to look at, so it stands out for a moment.
function caps(e, text, x) { if (e.textContent === text) return; const end = x?.then?.length && now() - (x.thenAt ?? -1e9) < 1000 ? t('thenAsk', x.then.at(-1)) : ''; if (!end || !text.endsWith(end)) return void (e.textContent = text); const b = document.createElement('b'); b.className = 'lit'; b.textContent = end; e.replaceChildren(text.slice(0, -end.length), b) }
// What was asked, above the answer. It is there as soon as it was asked, before there is anything to say.
function heading() {
  const x = viewing ?? entry, said_ = f => x ? [viewing && x.at && when(x.at), f(x)].filter(Boolean).join(' · ') : '', line = said_(asks_for), brief = said_(asks_short), e = $('you'); e.full = line; e.brief = brief; caps(e, e.classList.contains('open') ? line : brief, !viewing && x); if (e.title !== line) e.title = line; $('answer').classList.toggle('noask', !line)
}
function foot() {
  heading()
  const x = viewing ?? entry, all = everything(), i = all.indexOf(x), text = x ? partsOf(x).join('\n\n') : ''; hide('goBack', !(viewing && backTo)); $('answer').dir = rtl(text || x?.ask || '') ? 'rtl' : text ? 'ltr' : root.dir
  const turns = !!viewing && i >= 0 && all.length > 1; hide('older', !turns); hide('newer', !turns); $('older').disabled = i <= 0; $('newer').disabled = i >= all.length - 1; hide('repeat', !viewing || !x.ask || !!x.job); put($('repeat'), t(busy() ? 'againAfter' : 'again')); $('answer').classList.toggle('alone', !text && !marks)
  // It was not finished: that comes first, then what there is so far, and the button that goes on.
  const part = !viewing && half(), w = part && why(fault), act = w && ACTS[w.go]; hide('sofar', !part); hide('halfGo', !act); $('said').classList.toggle('plain', part); if (part) { put($('halfTitle'), fault.key === 'unfinished' ? t('notYet') : phrase(fault)); hide('halfText', !w.text); if (w.text) put($('halfText'), t(w.text)) } if (act) { put($('halfGo'), t(act[0])); $('halfGo').onclick = () => { if (now() - movedAt > 400) act[1](); show() } } hide('copy', !text); hide('wipe', !marks || !!viewing)
  const writes_ = !!draft && !viewing || !!$('said').querySelector('.writing'); $('answer').classList.toggle('unfinished', writes_); hide('next', !!viewing || writes_); hide('answerFoot', !(viewing ? x?.ask && !x.job : offers.length && !writes_ || marks || act))        // the buttons come when the answer is complete
}
function next(list) { offers = list.slice(0, 3); if (shownPage === 'answer') foot(); $('next').replaceChildren(...offers.map(s => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dir = 'auto'; b.textContent = b.title = s; b.onclick = () => { if (now() - movedAt < 400) return; next([]); tell(s); keepPlace() }; return b })) }        // a click says exactly the words on the button. When a line above has just pushed it away, the click was meant for something else
// The long parts count as answer, the short ones before the last only said what it was doing.
const whole = x => partsOf(x).filter((s, i, a) => i === a.length - 1 || s.length > 160).map(s => words(parse(s))).join('\n\n')
async function copy(text, b) { if (!text) return; if (shell) toShell({ do: 'copy', text }); else try { await navigator.clipboard.writeText(text) } catch { return } const was = b.innerHTML, icon = b.classList.contains('icon'); if (b.dataset.did) return; b.dataset.did = 1; if (icon) { b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'; b.classList.add('did') } else b.textContent = t('copied'); put($('tell'), t('copied')); setTimeout(() => { b.innerHTML = was; b.classList.remove('did'); delete b.dataset.did }, 1200) }
press('copy', () => copy(whole(viewing ?? entry ?? fresh('')), $('copy'))); press('wipe', () => post('/wipe'))
press('clear', () => { if (viewing) return shut(true); settle(); if (half()) fault = null; next([]); cleared = true; if (entry) entry.shows = false; stale = false; if (marks) post('/wipe'); note = null; page = null; show(); $('text').focus() })
press('repeat', () => { const a = whole_(viewing); viewing = page = backTo = null; draw(); if (busy()) { waiting.push(a); keep() } show(); if (!busy()) tell(a) }); const turnTo = d => { const all = everything(), x = all[all.indexOf(viewing ?? entry) + d]; if (!x) return; viewing = x === entry ? null : x; page = viewing ? 'answer' : null; if (!viewing) cleared = false; draw(); show() }; press('older', () => turnTo(-1)); press('newer', () => turnTo(1))
build.copies = (text, b) => copy(text, b)
// A link opens only when the person clicks it, in the browser they use, and only if it is an ordinary address.
$('said').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const u = address(a.href); if (!u) return; if (shell) toShell({ do: 'open', url: u.href }); else window.open(u.href, '_blank', 'noopener,noreferrer') })
$('said').addEventListener('scroll', () => { if (near) touched = true }, { passive: true }); for (const e of ['wheel', 'touchmove', 'pointerdown']) $('said').addEventListener(e, () => { scrolled = true }, { passive: true }); $('said').addEventListener('grew', () => { fit(); soften() }); addEventListener('pointermove', () => { touched = true }, { passive: true })

// ---- the steps of a longer task: the leaves show how many are done, and the list lets you skip one, put it back or add one
function steps() {
  const { list } = parts, here = list.findIndex(p => p.state === 'open'); $('steps').dir = list.filter(p => rtl(p.text)).length * 2 > list.length ? 'rtl' : list.length ? 'ltr' : root.dir
  const now_ = $('list').children[at_], track = here !== at_ && shownPage === 'steps' && now_ ? inView(now_) : shownPage !== 'steps'; at_ = here
  list.forEach((p, i) => {
    let li = $('list').children[i]; if (!li) { li = document.createElement('li'); li.innerHTML = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><span dir="auto"><b></b></span><small class="only"></small><button type="button"></button>'; $('list').append(li) }
    const s = i === here ? 'now' : p.state, [, line, says, b] = li.children; if (li.dataset.state !== s) { li.dataset.state = s; if (s === 'now') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); put(says, s === 'done' ? t('isDone') : s === 'skipped' ? t('skipped') : s === 'stuck' ? t('stuck') : '') } put(line.firstChild, p.text)
    const has = ['open', 'now', 'skipped'].includes(s); if (b.hidden === has) b.hidden = !has; const w = t(s === 'skipped' ? 'putBack' : 'skip'); if (b.textContent !== w || !b.hasAttribute('aria-label')) { put(b, w); b.setAttribute('aria-label', t(s === 'skipped' ? 'backStep' : 'skipStep', i + 1)) }
  })
  while ($('list').children.length > list.length) $('list').lastChild.remove()
  one(document.activeElement?.closest?.('#list button')); if (track && here >= 0) requestAnimationFrame(() => { const e = $('list').children[at_], box = $('list').parentNode; if (e && !inView(e)) box.scrollTop = e.offsetTop - box.offsetTop - box.clientHeight / 2; follow() })
}
// The list follows the step it is on, as long as the person has that one in view. Otherwise a button brings them back to it.
let at_ = -1
const inView = e => { const box = $('list').parentNode, top = e.offsetTop - box.offsetTop - box.scrollTop; return top + e.offsetHeight > 12 && top < box.clientHeight - 12 }
function follow() { const e = $('list').children[at_], out = !!e && !inView(e); hide('backTo', !out); if (out) put($('backTo'), t('backTo', at_ + 1)) }
press('backTo', () => { const e = $('list').children[at_]; e?.scrollIntoView({ block: 'center' }); follow(); e?.querySelector('button')?.focus({ preventScroll: true, focusVisible: false }) })
// One stop for Tab, arrows inside.
const skips = () => [...$('list').querySelectorAll('button:not([hidden])')], one = b => { const all = skips(), at = b && all.includes(b) ? b : $('list').children[at_]?.querySelector('button:not([hidden])') ?? all[0]; for (const x of all) { const n = x === at ? 0 : -1; if (x.tabIndex !== n) x.tabIndex = n } }
$('list').addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], all = skips(), i = all.indexOf(document.activeElement); if (!d || i < 0) return; e.preventDefault(); e.stopPropagation(); const n = all[Math.max(0, Math.min(all.length - 1, i + d))]; one(n); n.focus() })
$('list').onclick = e => { const b = e.target.closest('button'), n = b ? [...$('list').children].indexOf(b.parentNode) + 1 : 0; if (n) post('/parts', parts.list[n - 1]?.state === 'skipped' ? { back: n } : { skip: n }) }
$('addText').send = () => $('add').requestSubmit(); $('add').onsubmit = async e => { e.preventDefault(); const s = $('addText').value.trim(); if (s && await post('/parts', { add: s })) { $('addText').value = ''; $('list').parentNode.scrollTop = 1e6 } }
// What was asked for “after this” waits in line, and is sent when the task is done. A line under the head shows it as long as
// it waits. After a stop, a fault or a new start nothing goes by itself any more: it stays, with a button that sends it.
let waiting = [], left = []; try { left = JSON.parse(sessionStorage.getItem('claudius.after')) ?? [] } catch {}
let going = null        // on its way to the service. It counts as waiting until it has arrived
function keep() { const all = [...left, ...(going ? [going] : []), ...waiting]; all.length ? sessionStorage.setItem('claudius.after', JSON.stringify(all)) : sessionStorage.removeItem('claudius.after') }
function halt() { if (waiting.length) { left.push(...waiting); waiting = []; keep() } }
let queued = '', allQueued = false
function queue() {
  const all = [...left.map((s, i) => ({ s, i, from: left })), ...waiting.map((s, i) => ({ s, i, from: waiting }))], away = !all.length || ['ask', 'start', 'fault'].includes(shown()); hide('queue', away); const key = JSON.stringify([left, waiting, state === 'closed', root.lang, allQueued]); if (key === queued) return; queued = key; if (all.length < 4) allQueued = false; $('queue').classList.toggle('all', allQueued)
  const chip = (words, f, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = words; if (label) b.dir = 'ltr'; if (label) b.setAttribute('aria-label', label); b.onclick = f; return b }, foot = [all.length > 3 && chip(allQueued ? t('showLess') : t('andMore', all.length - 3), () => { allQueued = !allQueued; show() }, allQueued ? '' : t('showAll', all.length)), left.length > 1 && chip(t('removeAll'), () => { left = []; waiting = []; keep(); show() })].filter(Boolean)
  const rows = all.slice(0, allQueued ? undefined : 3).flatMap(({ s, i, from }) => {
    const e = document.createElement('div'), w = document.createElement('span'), x = document.createElement('button'), old = from === left, more = from.length > 1; w.dir = more ? 'auto' : root.dir; w.textContent = w.title = more ? s : t(old ? 'stillThere' : 'then', s); x.type = 'button'; x.className = 'icon'; x.title = t('notAfter'); x.setAttribute('aria-label', `${t('notAfter')}: ${s}`); x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>'; x.onclick = () => { from.splice(i, 1); keep(); show() }
    if (more) { const k = document.createElement('em'); k.textContent = i + 1; e.append(k) } e.append(w)
    if (old && state !== 'closed') { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t('doIt'); b.onclick = () => { left.splice(i, 1); if (busy()) waiting.push(s); keep(); show(); if (!busy()) tell(s) }; e.append(b) }
    e.append(x); if (!more || i) return [e]; const h = document.createElement('h3'); h.textContent = t(old ? 'stillHead' : 'afterHead'); return [h, e]        // several have one heading, and their order is their number
  }); $('queue').replaceChildren(...rows); if (foot.length) { const e = document.createElement('div'); e.append(...foot); $('queue').append(e) }
}
const goOnSoon = () => { clearTimeout(goOn.timer); goOn.timer = setTimeout(goOn, 700) }
function goOn() { if (state !== 'ready' || !waiting.length || current() || going) return; if (fault) { halt(); return show() } going = waiting.shift(); tell(going, false, null, true).finally(() => { going = null; keep(); show() }) }

// ---- questions. The safe answer stands first, and Return alone never says yes.
// A yes counts only if the press began when this question had stood there for a moment. The second click of a double click, or a
// key that is still held, was meant for something else. A no may come at once.
let asked = null, clock = 0, armed = 0, pressed = 0
const arm = () => { armed = now() + 600; $('ask').classList.add('early'); clearTimeout(arm.timer); arm.timer = setTimeout(() => $('ask').classList.remove('early'), 600) }, early = () => now() < armed || pressed > 0 && pressed < armed && now() - pressed < 5000
addEventListener('pointerdown', () => { pressed = now() }, true); addEventListener('keydown', e => { if (!e.repeat) pressed = now() }, true); for (const e of ['pointerup', 'pointercancel', 'keyup']) addEventListener(e, () => setTimeout(() => { pressed = 0 }), true)
// Whoever types or reads gets the time for it: everything stands still, as while they hold the keys to talk. Typing ends five
// seconds after the last key, or when they leave the bar: a forgotten draft holds nothing. After reading it waits for a press.
let typedAt = -1e9, idle = 0; const TYPES = 5000, writes_ = () => now() - typedAt < TYPES && near
function typing(s) { typedAt = s ? now() : -1e9; clearTimeout(idle); const q = current(); if (!q?.ms || q.read) return; if (!s) return letGo(); hold(q); idle = setTimeout(letGo, TYPES) }
function letGo() { const q = current(); if (q?.held && !q.read) { release(q); below() } }
addEventListener('input', e => { if (fieldOf(e.target)) typing(e.target.value) })
// Everything that tells the service what is being said goes through here. The end of ⌃⌘, or words the microphone drops, let go of
// everything there. Somebody who still reads or types under a question must not lose their time by that, so it is said again.
let freed = -1e9
function hearing(text, more) { if (!text) freed = now(); return post('/hearing', { text, ...more }, true).then(() => { if (byKey) post('/hearing', { held: true, again: true }, true); again_() }) }
function again_() { const q = current(); if (q?.held || q?.talks) post('/hearing', { held: true, ask: q.id }, true) }
function hold(q, read) {
  if (!q?.ms || q.sent || q.read) return; if (read) { q.read = true; asked = null }
  if (!q.held) { q.held = true; again_(); q.beat = setInterval(() => { if (q.held && current() === q) again_() }, 100000) } if (read) show(); else below()        // said again now and then, because the service lets go by itself after a while
}
function release(q) { if (!q?.held) return; q.held = false; clearInterval(q.beat); hearing('', { ask: q.id }) }        // if they dictate at the same moment, it is said again at once
// Somebody who dictates into another app does not look here either, so the time stands still for them too, until their words are
// written. That is apart from typing and reading: the end of one must not end the other.
function talks() { const q = current(); if (writing === null || !q?.ms || q.talks || q.sent) return; q.talks = true; again_(); below() }
function talked() { for (const q of asks) if (q.talks) { q.talks = false; if (!q.held) hearing('', { ask: q.id }) } }
function drop(q) { if (q.talks && !q.held) hearing('', { ask: q.id }); q.talks = false; release(q) }        // the question is gone, whatever held it
// The person has paused the whole task, and the time of the question with it.
const stopped_ = () => state === 'paused' && !!current() && !current().held && !current().talks && !byKey && !heard && now() - freed > 500
// Title and second line. As long as the time stands still, the title does not count: it asks, and the line below says why nothing happens.
let secs = 0
function below() {
  const q = current(); if (!q?.words) return; const { head, count, where } = q.words, types = q.held && !q.read, stands = q.ms && !q.read && stopped_(), n = asks.length - 1, more = n > 0 ? n === 1 ? t('oneMore') : t('moreAsks', n) : ''
  const line = [types ? t('heldTyping') : q.talks && !q.read ? t('heldTalking') : stands ? t('heldPaused') : '', where].filter(Boolean).join(' · '); put($('askTitle'), q.ms && !q.read && !types && !q.talks && !stands && secs ? count(secs) : head); put($('askDetail'), line); hide('askDetail', !line); $('ask').classList.toggle('held', !!(types || q.talks || stands)); hide('askMore', !more); put($('askMore'), more)
  if (q.stands !== !!stands) { q.stands = !!stands; $('resume').hidden = state !== 'paused' || !stands }
}
function asking() {
  const q = current(), again = asked?.id === q.id; if (asked === q) return below(); const next = asked && !again; asked = q; secs = 0; const { head, say, where, quote, yes, no } = q.words = question(q)
  put($('askQuote'), quote); hide('askBox', !quote); if (!quote) hide('askRead', true); $('ask').dir = root.dir
  put($('askYes').querySelector('span'), t(yes)); put($('askNo').firstElementChild, t(no)); $('ask').classList.toggle('soon', !!q.ms && !q.read); hide('askWho', !q.name); if (q.name) put($('askWho'), t('asksFor', q.name)); below()
  if (!again) { arm(); $('ask').classList.toggle('sent', !!q.sent); $('askQuote').scrollTop = $('askTop').scrollTop = 0; if (next && !still.matches) $('ask').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); announce([q.name && t('asksFor', q.name), q.ms ? say(Math.round(q.ms / 1000)) : head, where, quote].filter(Boolean).map(s => /[.!?؟…]$/.test(s) ? s : `${s}.`).join(' '), 'alarm') }        // heard once, not every second
  clearInterval(clock); $('ask').style.setProperty('--left', 1); if (!q.ms || q.read) return countdown(null)
  let left = q.ms, was = now()
  const tick = () => { if (current() !== q || q.read) return clearInterval(clock); const at = now(), stands = state === 'paused' || byKey || !!heard && (!loud || clean) || q.held || q.talks; if (stands) left = Math.max(left, Math.min(q.ms, 2000)); else left -= at - was; was = at; const k = Math.max(0, left / q.ms); secs = Math.max(1, Math.ceil(left / 1000)); below(); $('ask').style.setProperty('--left', k.toFixed(3)); countdown(k) }        // it stands still while the person talks or has paused it, as the real one does. Words from a film are not the person's
  clock = setInterval(tick, 50); tick(); if (writes_()) typing('x'); talks(); requestAnimationFrame(() => { if (current() === q && [$('askQuote'), $('askTop')].some(e => e.offsetParent && e.scrollHeight > e.clientHeight + 4)) hold(q, true) })        // what does not fit has to be read first
}
function answered(id) { for (const a of asks) if (a.id === id || id === null) drop(a); asks = id === null ? [] : asks.filter(a => a.id !== id); if (asked?.id === id || !asks.length) { if (!asks.length) asked = null; clearInterval(clock); countdown(null) } if (['pressYes', 'another2'].includes(note?.key)) note = null; show(); rest(); if (!asks.length) goOnSoon() }
// The service says which question is to be shown now, also when another one was here before: that one of the main task comes before
// one of a helper. The one that has to step back is sent again when it is its turn.
function asksNow(m) {
  const was = current(), same = asks.find(a => a.id === m.id); if (was && was !== same) { drop(was); was.read = false } if (same) { drop(same); m.sent = same.sent; m.read = same === was && same.read }
  asks = [m, ...asks.filter(a => a !== same)]; small = calm = false; toShell({ do: 'show' })
}
async function reply(r, e) {
  const q = current(); if (!q || q.sent || e?.detail > 1 || early() && (r === 'yes' || e?.detail === 0)) return
  q.sent = r; $('ask').classList.add('sent'); const back = () => { if (q.sent && current() === q) { q.sent = null; $('ask').classList.remove('sent') } }; setTimeout(back, 2000); if (!await post('/answer', { id: q.id, reply: r })) back()
}
press('askYes', e => reply('yes', e)); press('askNo', e => reply('no', e)); for (const e of ['wheel', 'touchmove', 'pointerdown']) for (const id of ['askQuote', 'askTop']) $(id).addEventListener(e, () => { if ($(id).tabIndex === 0) hold(current(), true) }, { passive: true })
// Somebody who goes on typing means the field, not the button that has just got the keyboard. The space bar presses it only for
// those who went there themselves.
addEventListener('keydown', e => { if (e.key === 'Tab') byTab = true; if (shownPage !== 'ask' || !['askNo', 'askYes'].includes(document.activeElement?.id) || e.metaKey || e.ctrlKey || e.key.length !== 1 || e.key === ' ' && byTab || $('text').disabled) return; if (e.key === ' ') e.preventDefault(); $('text').focus({ preventScroll: true }) }, true)
addEventListener('keyup', e => { if (e.key === ' ' && !byTab && ['askNo', 'askYes'].includes(document.activeElement?.id)) e.preventDefault() }, true)

// ---- history
const everything = () => [...past.filter(p => !entries.some(e => e.ask === p.ask && partsOf(e).at(-1) === partsOf(p).at(-1)))].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).concat(entries.filter(e => e.ask || partsOf(e).length))        // what was said since the start keeps the order it came in, also when nobody knows the time
// Earlier talk comes as single lines, newest first. Each request gets the answers that followed it, also those of a helper.
let hasPast = false, sought = '', older = false, asks_ = 0
function before(m) {
  const add = [], open = new Map(), more = (m.find ?? '') === sought && older === 'asked' ? past : []; hasPast = true; sought = m.find ?? ''; older = !!m.more
  for (const l of [...m.list].reverse()) { const job = l.job ?? ''; if (['step', 'note'].includes(l.who)) { open.get(job)?.did.push(l.text); continue } if (['you', 'user', 'person'].includes(l.who)) { const was = open.get(job); if (l.steering && was) { was.then.push(l.text); if (was.parts.length) was.old = was.parts; was.parts = []; continue } const x = { ...fresh(l.text), at: +new Date(l.at) }; open.set(job, x); add.push(x) } else if (l.text) { let x = open.get(job); if (!x) { x = { ...fresh(''), at: +new Date(l.at) }; open.set(job, x); add.push(x) } x.parts.push(l.text) } } hide('pastRow', false)
  past = [...add, ...more]; if (page === 'history') past_()
}
const tag = () => root.lang === 'ar' ? 'ar-u-nu-latn' : []
const oneLine = s => words(parse(s)).split('\n').find(l => l.trim())?.replace(/\t/g, ' · ') ?? ''
function past_() {
  const all = everything(), q = $('find').value.trim().toLowerCase(), some = all.filter(x => !q || `${asks_for(x)} ${partsOf(x).join(' ')}`.toLowerCase().includes(q)).reverse(), today = day_(Date.now()), before = day_(Date.now() - 864e5); let group = null; hide('find', all.length < 6 && !q && !older)
  const nothing = document.createElement('p'); nothing.className = 'none'; nothing.textContent = t(all.length ? 'noFind' : 'noHistory')
  $('log').replaceChildren(...(some.length ? some.flatMap(x => {
    const g = !x.at || day_(x.at) === today ? 'today' : day_(x.at) === before ? 'yesterday' : 'earlier', b = document.createElement('button'), a = document.createElement('b'), l = document.createElement('span'), w = document.createElement('em'), out = []; b.type = 'button'; a.dir = l.dir = 'auto'; a.textContent = x.ask || t('noAnswer'); l.textContent = [x.then.length && t('thenAsk', x.then.at(-1)), partsOf(x).length ? oneLine(partsOf(x).at(-1)) : t(x.stopped ? 'wasStopped' : x.failed ? 'couldNot' : x === entry && busy() ? 'working' : 'noAnswer')].filter(Boolean).join(' · ')
    w.textContent = x.at ? g === 'earlier' ? when(x.at) : hour(x.at) : ''; w.dir = root.dir; const mark = document.createElement('em'); mark.textContent = partsOf(x).length ? x.stopped ? t('wasStopped') : x.failed ? t('couldNot') : '' : ''; b.append(a, w, l, mark); b.x = x; b.onclick = () => { backTo = 'history'; viewing = x; page = 'answer'; draw(); show(); if (document.hasFocus()) $('goBack').focus({ focusVisible: false }) }
    if (g !== group) { group = g; const h = document.createElement('h3'); h.textContent = t(g); out.push(h) } return [...out, b]
  }) : [nothing]))
  if (older) { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = t('showOlder'); b.onclick = () => { older = 'asked'; b.disabled = true; post('/past', { find: sought, before: past[0]?.at }, true) }; $('log').append(b) }
  oneRow()
}
// One stop for Tab, arrows inside. From the search field ↓ goes to the first row, and Return opens it.
const rowsOf = () => [...$('log').querySelectorAll('button')], oneRow = b => { const all = rowsOf(), at = b ?? all[0]; for (const x of all) x.tabIndex = x === at ? 0 : -1 }
$('history').addEventListener('keydown', e => {
  const all = rowsOf(), i = all.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (e.isComposing) return
  if (e.target === $('find') && e.key === 'Enter' && all[0]?.x) { e.preventDefault(); return all[0].click() } if (!d || !all.length || i < 0 && d < 0) return
  e.preventDefault(); e.stopPropagation(); if (i + d < 0) return void (!$('find').hidden && $('find').focus()); const b = all[Math.min(all.length - 1, i + d)]; oneRow(b); b.focus()
})
let counts_ = 0; $('find').oninput = () => { $('log').scrollTop = 0; past_(); clearTimeout(counts_); if ($('find').value.trim()) counts_ = setTimeout(() => { const n = $('log').querySelectorAll('button:not(.chip)').length; announce(n > 1 ? t('found', n) : t(n ? 'foundOne' : 'noFind')) }, 700); if (!hasPast) return; clearTimeout(asks_); asks_ = setTimeout(() => post('/past', { find: $('find').value.trim() }, true), 250) }

// ---- tasks in the background: what each does now, a field to change it, Stop, and its result
const JOB = s => s === 'failed' ? 'stuck' : ['asking', 'done', 'stopped', 'waiting', 'paused'].includes(s) ? s : 'working', OVER = ['done', 'stuck', 'stopped']
const SAYS = { done: 'done', stuck: 'stuck', stopped: 'didStop', asking: 'needsAnswer', waiting: 'soon', paused: 'paused' }, named = j => j.name || t('background')
function result(j) { news = news.filter(id => id !== j.id); backTo = 'tasks'; viewing = { ...fresh(named(j)), parts: [String(j.result)], job: String(j.id) }; page = 'answer'; draw(); show(); if (document.hasFocus()) $('goBack').focus({ focusVisible: false }) }
function tasks() {
  $('jobs').replaceChildren(...jobs.slice(0, 3).map(j => { const i = document.createElement('i'); i.className = JOB(j.state); return i })); const all = jobs.map(j => t('jobIs', named(j), t(SAYS[JOB(j.state)] ?? 'working'))).join(', '); $('jobs').setAttribute('aria-label', all); $('jobs').title = all
  const box = $('taskList'), none = document.createElement('p'); none.className = 'none'; none.textContent = t('noTasks'); if (!jobs.length) return box.replaceChildren(none)
  const had = new Map([...box.querySelectorAll('.job')].map(e => [e.dataset.id, e]))
  const rows = [...jobs].sort((a, b) => (JOB(b.state) === 'asking') - (JOB(a.state) === 'asking')).map(j => {        // what needs the person stands first
    const id = String(j.id); let e = had.get(id); if (!e) {
      e = document.createElement('div'); e.className = 'job'; e.dataset.id = id; e.innerHTML = '<div><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><div class="who"><b dir="auto"></b><span dir="auto"></span></div><button type="button"></button></div><button type="button" class="result"><span dir="auto"></span><em></em></button><div class="steer"><input dir="auto" autocomplete="off" maxlength="2000"><button type="button" class="icon key"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div>'; const [top, shows, steer] = e.children, input = steer.firstChild
      top.lastChild.onclick = () => { if (now() - openedAt < 600) return; const x = jobs.find(x => String(x.id) === id); if (state === 'closed') return helpers(jobs.filter(j => j !== x)) ?? show(); post('/jobs', OVER.includes(JOB(x?.state)) ? { id: x.id, close: true } : { id: x.id, stop: true }) }
      input.send = async () => { const s = input.value.trim(), x = jobs.find(x => String(x.id) === id); if (s && x && await post('/jobs', { id: x.id, tell: s })) input.value = '' }
      input.onkeydown = k => { if (k.key !== 'Enter' || k.isComposing) return; k.preventDefault(); input.send() }; steer.lastChild.onclick = () => { input.send(); input.focus() }
      shows.onclick = () => result(jobs.find(x => String(x.id) === id))
    }
    const s = JOB(j.state), over = OVER.includes(s), says = SAYS[s], [top, shows, steer] = e.children, input = steer.firstChild, name = named(j), many = j.all > 1; e.dataset.state = s; put(top.children[1].firstChild, name); const line = s === 'done' && j.result ? '' : says ? t(says) : dots(many && t('of', Math.min(j.done + 1, j.all), j.all), j.step ? stepping(j.step) : t('thinking')); put(top.children[1].lastChild, line); top.children[1].lastChild.hidden = !line; e.classList.toggle('endless', !many); if (many) e.style.setProperty('--part', Math.max(0.06, (j.done ?? 0) / j.all))
    const b = top.lastChild; if (b.dataset.over !== String(over)) { b.dataset.over = over; b.className = over ? 'icon' : 'chip'; b.innerHTML = over ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>' : '' } if (!over) put(b, t('stop')); const what = t(over ? 'closeTask' : 'stopTask', name); if (b.title !== what) { b.title = what; b.setAttribute('aria-label', what) }
    steer.hidden = over; steer.lastChild.title = t('send'); steer.lastChild.setAttribute('aria-label', t('send')); input.placeholder = t('steer'); input.setAttribute('aria-label', `${t('steer')}: ${name}`); shows.hidden = !j.result; if (j.result) { put(shows.firstChild, words(parse(j.result))); put(shows.lastChild, t('read')) } return e
  })
  for (const e of [...box.children]) if (!rows.includes(e)) e.remove(); rows.forEach((r, i) => { if (box.children[i] !== r) box.insertBefore(r, box.children[i] ?? null) })        // the others are not touched, so that a field being typed in stays
}

// All helpers, whenever one of them changes. One that ended by itself is said once, and stays in the small pill until it was looked at.
function helpers(list) {
  const was = new Map(jobs.map(j => [j.id, JOB(j.state)])); jobs = list; news = news.filter(id => jobs.some(j => j.id === id))
  if (live) for (const j of jobs) { const s = JOB(j.state); if (['done', 'stuck'].includes(s) && was.has(j.id) && was.get(j.id) !== s) { announce(t(s === 'done' ? 'jobDone' : 'jobStuck', named(j))); if (page !== 'tasks' || small || calm || away) news.push(j.id); if (away) { small = true; toShell({ do: 'show' }) } } }
  tasks(); fit()
}

// ---- a lesson: one thing at a time
function teach() { put($('lessonStep'), [lesson.title, t('of', lesson.at, lesson.all)].filter(Boolean).join(' · ')); put($('lessonText'), lesson.say); const s = lesson.after === undefined ? '' : oneLine(entry && partsOf(entry).slice(lesson.after).at(-1) || ''); hide('lessonSaid', !s || s === lesson.say); put($('lessonSaid'), s) }        // what it says meanwhile is not lost
press('lessonNext', () => post('/lesson', { go: 'next' })); press('lessonEnd', () => { lesson = null; show(); post('/lesson', { go: 'end' }) })

// ---- first start: one page at a time, and nothing is asked of macOS before its page
const startPage = () => first || 2
function starting() {
  const n = startPage(), T = { 1: ['hello', 'helloText', 'start'], 2: ['permit', 'permitText', 'openSettings'], 3: ['whenAsk', 'whenText', 'goOn'], 4: ['webs', 'websText', 'goOn'], 5: ['tryIt', shell ? 'tryText' : 'tryPlain', 'tryWords'] }[n]
  put($('startTitle'), t(T[0])); keyed($('startText'), t(T[1])); put($('startGo'), t(T[2])); put($('startLater'), t(n === 5 ? 'finish' : 'later')); hide('startTop', !first); hide('startBack', n < 2); if (first) put($('startStep'), t('pageOf', n)); $('start').setAttribute('aria-label', first ? t('pageOf', n) : t(T[0])); hide('startMac', n !== 2); if (!first && !mending) startTold = 0; hide('startAsk', n !== 3); hide('startWriteRow', n !== 5 || !shell || onWindows()); hide('startRisk', n !== 3 || choice !== 'full'); ticks()
}
function ticks() { for (const [ids, on] of [[['startControl', 'macControl'], allowed.control], [['startSee', 'macSee'], allowed.see]]) for (const id of ids) { $(id).classList.toggle('done', !!on); $(id).classList.toggle('now', !on && (id.endsWith('Control') || allowed.control)); put($(id).lastElementChild, t(on ? 'on' : 'waitsYou')) } hide('macRow', !missing()) }
function goTo(n) { if (!first) { mending = false; return show() } if (n === 2 && !missing()) n = 3; if (n > 5) { first = 0; kept.set('first', 'done') } else { first = n; kept.set('first', n) } show(); if (first === 5) $('text').focus() }
let choice = 'ask'; const pick = v => { choice = v; for (const b of $('startAsk').children) { b.setAttribute('aria-checked', b.value === v); b.tabIndex = b.value === v ? 0 : -1 } }; pick('ask')
press('startGo', () => { const n = startPage(); if (n === 5) { $('text').value = t('tryWords'); typed(); return $('text').focus() } if (n === 2) return post('/permit'); if (n === 3) choose({ access: choice, listen: false }); goTo(n + 1) })
// “Later” goes on without the permission on its page, and on the others it puts the whole thing aside: the small pill still says “Start”.
press('startLater', () => { const n = startPage(); if (first && ![2, 5].includes(n)) return fold(); goTo(n + 1) }); press('startBack', () => { first = Math.max(1, first - 1); if (first === 2 && !missing()) first = 1; kept.set('first', first); show() }); press('macGo', () => post('/permit'))

// A new page is said once, and the keyboard goes to its title.
let startTold = 0
function startSays() { const n = startPage(); if (!live || startTold === n) return; startTold = n; const title = $('startTitle').textContent; announce(`${first ? `${t('pageOf', n)}. ` : ''}${/[.?!؟]$/.test(title) ? title : `${title}.`} ${$('startText').textContent}`); if (document.hasFocus() && n !== 5 && !fieldOf(document.activeElement)?.value) $('startTitle').focus({ preventScroll: true, focusVisible: false }) }

// ---- the person's own choices
const bright = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 }, dim = matchMedia('(prefers-color-scheme:light)')
const isOwn = s => !!s?.plain && !(s.text === s.plain.text && s.back === s.plain.back)
function theme() {
  const s = settings, own = isOwn(s), wish = own ? 'own' : kept.get('theme') ?? 'auto', light = own ? bright(s.back) : wish === 'light' || wish === 'auto' && dim.matches
  root.classList.toggle('light', light); root.classList.toggle('dark', !light); for (const [name, value] of [['--ink', s?.text], ['--ground', s?.back]]) own ? root.style.setProperty(name, value) : root.style.removeProperty(name)
  body.classList.toggle('own', own); mark('theme', wish); $('theme').lastElementChild.hidden = !own; toShell({ do: 'theme', light, own, back: own ? s.back : light ? '#f8fbf9' : '#101815', ink: own ? s.text : light ? '#101815' : '#f3f7f5' })
}
dim.addEventListener('change', theme)
const mark = (id, v) => { for (const b of $(id).children) { const on = b.value === String(v); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1 } if (![...$(id).children].some(b => b.tabIndex === 0)) $(id).firstElementChild.tabIndex = 0 }
function wear(s) {
  settings = s; root.dataset.text = s.size; for (const id of ['speed', 'model', 'patience', 'size']) mark(id, s[id]); mark('grant', s.access ?? 'ask')
  const known = s.browser !== undefined, browser = s.browser ?? (s.own ? 'theirs' : 'separate'); mark('browser', browser); $('own').checked = known ? !!s.fast : !!s.own; hide('ownRow', known && browser !== 'theirs')        // an older service knows only “my own Chrome”
  const full = s.access === 'full', counts = s.countdown !== undefined; hide('countRow', !counts); if (counts) mark('countdown', s.countdown || 'wait'); hide('countdown', !full); put($('countHelp'), t(full ? 'countHelp' : 'countAsk')); hide('whenHelp', counts); put($('whenHelp'), t(full ? 'whenFullHelp' : 'whenAskHelp'))        // only with “Just do it” does time run
  $('open').checked = s.listen; $('show').checked = s.show; $('suggest').checked = s.suggest; $('dictate').checked = $('startWrite').checked = !!s.dictate; hide('waitRow', !s.listen && shell); if (!s.suggest) next([]); told(); theme(); wanted = s.listen
  toShell({ do: 'colours', back: s.back, text: s.text }); toShell({ do: 'patience', seconds: s.wait }); toShell({ do: 'dictate', on: !!s.dictate })
  if (!practice && !first && !live) { const at = +kept.get('first') || 0; if (!s.access) goTo_(Math.min(at || 1, 3)); else if (at > 3) goTo_(at); else kept.set('first', 'done') } show()        // somebody who has chosen before does not start again
}
const goTo_ = n => { first = n; small = calm = false; kept.set('first', n) }
const choose = async a => { if (state === 'closed') { if (settings) wear(settings); return false } const ok = await post('/settings', a); if (!ok && settings) wear(settings); return ok }        // refused: everything shows again what is true
// What the service keeps cannot be changed while it is closed.
function offline(off) { for (const e of document.querySelectorAll(':is(#speed,#model,#size,#patience,#grant,#countdown,#browser,#told) button,#own,#show,#suggest,#open,#dictate,#startWrite,#rules,#clearLog,#newName,#names button')) e.disabled = off }
function group(id, f) {        // one stop for Tab, arrows inside
  $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.value) })
  $(id).addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const all = [...$(id).children].filter(b => !b.hidden), n = all[(all.indexOf(document.activeElement) + (root.dir === 'rtl' && /Left|Right/.test(e.key) ? -d : d) + all.length) % all.length]; n.focus(); n.click() })
}
for (const id of ['speed', 'model', 'patience', 'size', 'countdown']) group(id, v => choose({ [id]: v === '4' || v === '10' ? +v : v })); group('grant', v => choose({ access: v })); group('startAsk', v => { pick(v); show() })
group('browser', v => choose(settings.browser === undefined ? { own: v === 'theirs' } : { browser: v })); group('theme', v => { if (v === 'own') return; kept.set('theme', v); if (isOwn(settings)) choose({ plain: true, size: settings.size }); theme() }); group('tabs', v => tab(v))
function tab(v) { kept.set('tab', v); for (const b of $('tabs').children) { const on = b.value === v; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(b.value).hidden = !on } $('general').parentNode.scrollTop = 0; ticks(); cutRows(); soften(); if (v === 'access') reveal(); if (v === 'memory' && settings) names() }
// What is still to be done in Chrome comes into view as a whole.
function reveal() { if (chromeIs === 'setup' && page === 'settings') requestAnimationFrame(() => $('chrome').scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' })) }
// When not all rows fit, the edge falls into the middle of one, so that it is clear that there is more.
function cutRows() { const box = $('general').parentNode; box.style.maxHeight = ''; if ($('settings').hidden || !box.offsetParent || box.scrollHeight <= box.clientHeight + 1) return; const top = box.getBoundingClientRect().top, mids = [...box.querySelectorAll('.set,li,#rulesForm')].filter(e => e.offsetParent).map(e => { const b = e.getBoundingClientRect(); return b.top + b.height / 2 - top }).filter(y => y <= box.clientHeight); if (mids.length) box.style.maxHeight = `${Math.round(mids.at(-1))}px` }
$('own').onchange = () => choose(settings.browser === undefined ? { own: $('own').checked } : { fast: $('own').checked }); $('show').onchange = () => choose({ show: $('show').checked }); for (const id of ['dictate', 'startWrite']) $(id).onchange = () => choose({ dictate: $(id).checked }); $('suggest').onchange = () => choose({ suggest: $('suggest').checked }); $('open').onchange = () => { choose({ listen: wanted = $('open').checked }); if (wanted) talk(); else quiet() }
$('login').onchange = () => toShell({ do: 'login', on: $('login').checked }); $('speech').onchange = () => toShell({ do: 'speech', id: $('speech').value })
$('lang').onchange = () => { kept.set('lang', $('lang').value); tongue(); show() }
const learn = () => { keyed($('hot'), t('newKeys')); toShell({ do: 'shortcut' }) }; press('hot', learn)
// What the person told it: their own lines, one by one.
const lines = () => (settings?.instructions ?? '').split('\n').map(l => l.trim()).filter(Boolean)
function told() { const all = lines(), none = document.createElement('li'); none.className = 'none'; none.textContent = t('toldNone'); $('told').replaceChildren(...(all.length ? all.map((l, i) => { const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button'); s.dir = 'auto'; s.textContent = l; b.type = 'button'; b.className = 'icon'; b.setAttribute('aria-label', t('forget', l)); b.title = t('remove'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>'; b.onclick = () => choose({ instructions: lines().filter((_, n) => n !== i).join('\n') }); b.disabled = state === 'closed'; li.append(s, b); return li }) : [none])) }
// The names that recognition listens for: taught here, or learned when the person corrected one. An older service has no list.
let nameList = null
async function names(change) {
  const r = await fetch('/words', { method: 'POST', headers: { 'x-claudius-key': key }, body: JSON.stringify(change ?? {}), signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json() : null).catch(() => null)
  if (Array.isArray(r?.list)) { nameList = r.list; named_() } else if (change) tellThem({ key: 'notDone' }); hide('namesBox', !nameList); if (r?.no) tellThem({ key: /password/.test(r.no) ? 'noSecrets' : 'nameLong' }); if (page === 'settings') { cutRows(); soften() } return !!r && !r.no
}
function named_() {
  const none = document.createElement('li'); none.className = 'none'; none.textContent = t('namesNone')
  $('names').replaceChildren(...(nameList.length ? nameList.map(n => { const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button'); s.dir = 'auto'; s.textContent = n; b.type = 'button'; b.className = 'icon'; b.title = t('remove'); b.setAttribute('aria-label', t('dropName', n)); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>'; b.onclick = () => names({ drop: n }); b.disabled = state === 'closed'; li.append(s, b); return li }) : [none]))
}
$('newName').send = () => $('namesForm').requestSubmit(); $('namesForm').onsubmit = async e => { e.preventDefault(); const s = $('newName').value.trim(); if (s && await names({ add: s })) $('newName').value = '' }
const ROOM = 2000        // letters the service keeps. More would be cut in the middle of a sentence
$('rules').send = () => $('rulesForm').requestSubmit(); $('rulesForm').onsubmit = async e => { e.preventDefault(); const s = $('rules').value.trim(); if (s && [...lines(), s].join('\n').length > ROOM) return tellThem({ key: 'noRoom' }); if (s && await choose({ instructions: [...lines(), s].join('\n') })) $('rules').value = '' }
press('clearLog', async () => { const b = $('clearLog'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('clearSure'); announce(t('clearSay')); const back = () => { clearTimeout(b.back); b.onblur = null; if (b.dataset.sure) { delete b.dataset.sure; b.textContent = t('clearHistory') } }; b.back = setTimeout(back, 10000); b.onblur = back; return } delete b.dataset.sure; if (!await post('/past', { clear: true })) { b.textContent = t('clearHistory'); return } past = []; entries = busy() && entry ? [entry] : []; if (!busy()) { entry = null; cleared = true; $('said').replaceChildren() } b.textContent = t('cleared'); announce(t('cleared')); setTimeout(() => { b.textContent = t('clearHistory') }, 4000) })        // it says so only when the service has done it
const ADDRESS = 'chrome://inspect/#remote-debugging'; press('copyChrome', () => copy(ADDRESS, $('copyChrome'))); press('retry', () => post('/chrome')); press('apart', () => choose(settings.browser === undefined ? { own: false } : { browser: 'separate' }))
function chrome(s) {
  const was = chromeIs; chromeIs = s; const say = { setup: 'chromeSetup', asking: 'chromeAsking', on: 'chromeOn', refused: 'chromeNo', closed: 'chromeClosed' }[s]; hide('chrome', !say); if (say) put($('chromeText'), t(say)); hide('chromeSteps', s !== 'setup'); put($('ownHelp'), t(s === 'setup' ? 'oneStep' : 'fasterHelp')); hide('retry', !['refused', 'closed'].includes(s)); hide('apart', s !== 'refused')
  if (note?.key === 'chromeAsking' && s !== 'asking') note = null; if (fault?.act === 'chrome' && s !== 'refused') fault = null; if (!live || page === 'settings') { show(); if (s !== was) reveal(); return }
  if (s === 'asking') tellThem({ key: 'chromeAsking' }); else if (s === 'refused' && was !== s) { fault = { key: 'chromeNo', act: 'chrome', other: 'apart', front: true }; show() } else show()
}
const clockTime = s => new Date(s * 1000).toLocaleTimeString(tag(), { hour: 'numeric', minute: '2-digit' })
function usage(m) { const h = m.hours, w = m.week, n = x => Math.round(x.used * 100); put($('usage'), h || w ? t('usage', [h && (h.resets ? t('usageHours', n(h), clockTime(h.resets)) : t('usageHoursOnly', n(h))), w && t('usageWeek', n(w))].filter(Boolean).join(' · ')) : ''); if (shownPage === 'settings') { cutRows(); soften() } }
let theirKeys = null, lastUsage = null
function tongue() { const l = speak(kept.get('lang') ?? 'auto'); root.lang = l; root.dir = l === 'ar' ? 'rtl' : 'ltr'; $('lang').value = kept.get('lang') ?? 'auto'; dress(document); put($('ownHelp'), t(chromeIs === 'setup' ? 'oneStep' : 'fasterHelp')); startTold = 0; shortcuts(); if (lastUsage) usage(lastUsage); if (settings) told(); if (nameList) named_(); toShell({ do: 'names', words: { toggle: t('toggleBar'), stop: t('stopTaskNow'), swap: t('swapTalk'), quit: t('quit') } }); for (const e of $('speech').querySelectorAll('[data-words]')) e[e.tagName === 'OPTGROUP' ? 'label' : 'textContent'] = t(e.dataset.words); asked = null; $('hint').keyed = null; if (page === 'history') past_(); tasks(); ticks() }
function shortcuts() { const k = theirKeys ?? (shell && onWindows() ? { text: '', hot: 'Ctrl+Alt+Space' } : null); keyed($('keys'), k || !shell ? t('escape', /⌃⌥Esc/.test(k?.text ?? '') ? t('or', '⌃⌥Esc') : '') : ''); keyed($('hot'), k?.hot ?? ''); hide('hotRow', !k?.hot); hide('talkRow', !shell) }

// ---- what the service says
function handle(m) {
  if (m.type === 'live') { live = true; if (state !== 'paused') over = null; if (shell && wanted && !away && !first) talk(); rest() }
  if (m.type === 'mode') { practice = m.practice; if (m.version) put($('version'), `Claudius ${m.version}`) }
  if (m.type === 'settings') wear(m)
  if (m.type === 'usage') usage(lastUsage = m)
  if (m.type === 'chrome') chrome(m.state)
  if (m.type === 'state') stateIs(m.state)
  if (m.type === 'using') using = m.name
  if (m.type === 'doing' || m.type === 'step') step = String(m.text ?? ''); if (m.type === 'step') { did(step); if (entry && step) entry.acted = true }
  if (m.type === 'marks') { m.marks ??= []; marks = m.marks.length; if (marks && !entry?.parts.length) cleared = false; toShell({ do: 'marks', marks: m.marks }) }
  if (m.type === 'point') toShell({ do: 'point', ...m })
  if (m.type === 'silenced') toShell({ do: 'keepQuiet' })
  if (m.type === 'mended') mended(m)
  if (m.type === 'dictated') dictated(m)
  if (m.type === 'cut') { heard = ''; toShell({ do: 'listen', on: true, cut: true }) }        // an order that was carried out already
  if (m.type === 'ignored') tellThem({ key: 'meantMe', args: [m.text], go: 'yesDo', act: () => tell(m.text), ms: 10000 })
  if (m.type === 'raised') toShell({ do: 'raised' })
  if (m.type === 'parts') { parts = { done: 0, all: 0, ...m, list: m.list ?? [] }; howFar() }
  if (m.type === 'ask') asksNow(m)
  if (m.type === 'answered') answered(m.id)
  if (m.type === 'permissions') { const was = allowed; allowed = { control: m.control, see: m.see }; if (shownPage === 'start') for (const k of ['control', 'see']) if (allowed[k] && !was[k]) announce(`${t('isOn', t(k))}.`); if (!missing()) { mending = false; if (first === 2) goTo(3) } ticks() }
  if (m.type === 'next' && entry?.parts.length) next(m.list ?? [])
  if (m.type === 'user') user(m)
  if (m.type === 'note') word(m.text)
  if ((m.type === 'words' || m.type === 'said') && m.text) pushText(m.text, m.type === 'said')
  if (m.type === 'unsaid') unsaid(m.text)
  if (m.type === 'said' && live && !busy()) sayOnce()
  if (m.type === 'jobs') helpers(m.list ?? [])
  if (m.type === 'past') before({ ...m, list: m.list ?? [] })
  if (m.type === 'files') { if (!canFiles) toShell({ do: 'files', on: canFiles = true }); files = m.list ?? []; chips() }
  if (m.type === 'lesson') { const was = lesson?.at; lesson = m.at > 0 ? { ...m, say: String(m.say ?? ''), after: entry ? partsOf(entry).length : 0 } : null; if (lesson && lesson.at !== was) { small = calm = false; announce(lesson.say); if (away) toShell({ do: 'show' }) } }        // a new step is never missed. The keyboard stays where it is
  if (m.type === 'lane' && m.lane === 'separate' && settings?.browser === 'theirs') tellThem({ ...(m.why ? { text: m.why } : { key: 'laneSeparate' }), ms: 10000 })
  if (m.type === 'quit' && m.why) { stateIs('closed'); toShell({ do: 'bye' }) }
  show()
}
// The misheard words of a request are right now: in the line above the answer, in a change on the way, and in the line that told of it.
function mended({ was, text }) {
  for (const x of [...entries].reverse()) { const i = x.then.lastIndexOf(was); if (i >= 0) x.then[i] = text; else if (x.ask === was) x.ask = text; else continue; if (x === (viewing ?? entry)) heading(); break }
  if (note?.key === 'changed' && note.args[0] === cut(was, 60)) note.args = [cut(text, 60)]; if (page === 'history') past_()
}
// How far a longer task is, for somebody who cannot see the leaves: at a quarter, half and three quarters, and never often.
let far = { at: -1e9, k: 0 }
function howFar() { const k = parts.all > 3 ? Math.floor(parts.done * 4 / parts.all) : 0; if (!live || !busy() || k <= far.k || k > 3 || now() - far.at < 30000) return; far = { at: now(), k }; announce(t('of', parts.done, parts.all)) }
function stateIs(s) {
  const was = state; state = s; if (was !== s) { acting = null; clearTimeout(act.slow); if (note?.key === 'noReact') note = null; if (s === 'closed' && live) cutOff(was); if (['stopped', 'closed'].includes(s)) announce(s === 'closed' ? `${t('isClosed')}.` : t('stopped'), s === 'closed' ? 'alarm' : 'tell'); if (s === 'paused') setTimeout(() => { if (state === 'paused' && !byKey && !current()) announce(over ? t('pausedFor', over) : t('paused')) }, 400) } if (s !== 'working') step = ''; if (s === 'working') { fault = null; if (was === 'paused') note = null; again_() } if (was === 'closed' || was === 'connecting') ended = false
  if (s === 'closed') helpers(jobs.map(j => OVER.includes(JOB(j.state)) ? j : { ...j, state: 'stopped', step: '' }))        // none of them works without the service
  if (s === 'stopped') { if (entry) entry.stopped = true; $('said').querySelector('.writing') && settle(); draft = null } if (['stopped', 'closed'].includes(s)) halt()        // Stop means all of it. What was in line is not lost, but it no longer goes by itself
  if (['working', 'paused'].includes(was) && s === 'ready') {        // a task can also end while it stands still, when its last words came just then
    proud = now() + 1500; setTimeout(show, 1550); touched = near; draft = null; const has = entry?.parts.length
    if (has && !cleared) { if (small || away) unseen = true; else if (page && (page !== 'answer' || viewing)) unseen = true; calm = false } if (away) { small = true; toShell({ do: 'show' }) }        // the wreath comes back without taking the keyboard
    sayOnce(); goOnSoon()
  }
  if (was !== s) rest()        // the same news again is not a reason to stay open longer
}
// It closed in the middle of something. Nobody should have to guess what became of that.
function cutOff(was) {
  const q = current(); if (q?.ms && !q.read && !q.held && !q.talks && !q.sent) return tellThem({ key: 'closedAsk', ms: 0 })
  const a = ['working', 'paused'].includes(was) && entry?.ask ? whole_(entry) : ''; if (a) tellThem({ key: 'cutOff', args: [cut(a.replace(/\n/g, ' · '), 44)], go: 'again', act: () => { left.push(a); keep() } })        // it waits in line until Claudius is there again
}
// A finished answer is read out once by a screen reader, not word by word.
function sayOnce() { const x = entry, s = x?.parts.at(-1); if (s && x.told !== s) { x.told = s; announce(aloud(parse(s))) } }
function user(m) {
  const mine = onWay; onWay = null; proud = 0; if (!m.steering) { listed = false; parts = { done: 0, all: 0, list: [] }; far.k = 0; far.at = -1e9 }
  // When the task is changed midway, what was said so far stays, stepped back, until something new comes. The caption above it
  // shows that the change was heard, and only where that cannot be seen a line says it.
  const change = !!m.steering && live, keeps = change && !cleared && !viewing && !!(entry?.parts.length || stale), wide = keeps && entry.wide; settle(); draft = null; next([]); scrolled = false
  if (keeps) for (const o of $('said').children) { o.classList.remove('big', 'led'); o.classList.add('before') } else { echo(); $('said').replaceChildren() }
  if (m.steering && entry?.ask) { entry.then.push(m.text); entry.thenAt = now(); entry.shows = live; if (entry.parts.length) entry.old = entry.parts; entry.parts = []; entry.wide = !!wide; entry.narrow = entry.stopped = entry.failed = false } else { entry = { ...fresh(m.text), at: m.at ?? (live ? Date.now() : null) }; if (wide) entry.wide = true; entry.shows = live && (!!mine?.heard || m.text.length > 60); entries.push(entry); if (entries.length > 200) entries.shift() } $('you').classList.remove('open'); if (!viewing) heading(); stale = keeps; cleared = !keeps; unseen = false; fault = null; note = null; if (change) { const n = { key: 'changed', args: [cut(m.text, 60)], ms: 2500 }; if (viewing || shown() === 'answer' && !folded()) announce(phrase(n)); else tellThem(n) }
  if (viewing || live && page === 'more') { viewing = null; page = backTo = null } if (live && first) { if (first === 5) kept.set('first', 'done'); first = 0 } if (page === 'history') past_()
}
async function connect() {
  const r = await fetch(shell ? '/events?draws=1' : '/events', { headers: { 'x-claudius-key': key } }).catch(() => null)
  if (r?.ok) {
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = ''
    try { for (;;) { const { value, done } = await reader.read(); if (done) break; newsAt = now(); const l = (rest + value).split('\n'); rest = l.pop(); for (const p of l) if (p) try { handle(JSON.parse(p)) } catch (e) { console.warn(`Not understood: ${p.slice(0, 200)}`, e) } } } catch (e) { console.error(e) }        // one odd message does not close the bar
  }
  if (state !== 'closed') stateIs('closed'); answered(null); quiet(); toShell({ do: 'marks', marks: [] }); show(); if (!shell) comeBack()
}
// In a browser window nobody starts the service again, so the page looks for it, sooner first and then every ten seconds. When it
// is there, the page begins anew: that way nothing is shown twice. What was being written is kept.
let tries = 0, later = 0
async function comeBack(at_once) {
  clearTimeout(later); if (!at_once) await new Promise(r => { later = setTimeout(r, [1, 2, 5, 10][Math.min(tries, 3)] * 1000) }); tries++; show()
  const r = await fetch('/status', { headers: { 'x-claudius-key': key } }).catch(() => null); if (r?.ok) return location.reload(); comeBack()
}

// ---- asking
// Words that did not arrive are never lost: they come back into the field, or stand in line when something else is in it.
// What was said stays in the head until the service has it, so that nobody has to guess what was heard. Typed words that take long say so.
let onWay = null
const tell = async (text, heard = false, more, inLine) => {
  draft = null; const mine = onWay = { text, heard }, slow = setTimeout(() => { mine.slow = true; if (onWay === mine) show() }, 300); if (heard) show()
  const ok = await post('/tell', { text, heard, loud: heard && loud, clean: heard && clean, ...more }, true); clearTimeout(slow); if (!ok && onWay === mine) onWay = null; else setTimeout(() => { if (onWay === mine) { onWay = null; show() } }, 250)
  if (ok) { if (note?.key === 'notSent') note = null; if (note?.key === 'notDone') note = null; return true }
  const put_ = !inLine && !$('text').value && !lent; if (put_) { $('text').value = text; typed(null) } else { left.push(text); keep() }
  if (state !== 'closed') tellThem({ key: 'notSent', go: 'tryAgain', act: () => { if (put_ && $('text').value.trim() === text) { $('text').value = ''; typed() } else { const i = left.indexOf(text); if (i < 0) return; left.splice(i, 1); keep() } tell(text, false, null, !put_) } }); else show()
  return false
}
$('form').onsubmit = e => { e.preventDefault(); send(false) }
async function send(later) {
  const s = $('text').value.trim(); if (!s) return; if (lent) { const { e } = lent; giveBack(); show(); return e.send?.() }        // it was written for another field
  const q = later ? null : whom === undefined ? asker() : whom; wiped = ''; if (q) { $('text').value = ''; typed(); return forHelper(q, s) }
  $('text').value = ''; typed(); if (later && busy()) { kept.set('ways', 5); waiting.push(s); keep(); return show() }
  await tell(s)        // the field is empty at once, so that a second Return sends nothing. If it does not arrive, the words come back
}
// Under the question of a helper, words are for that helper and never for the main task, typed or spoken. Spoken words belong to
// the question that stood there when they were begun (meant): another one may have come up or stepped in front meanwhile.
let meant = null, whom; const asker = () => current()?.job ? current() : null
async function forHelper(q, s, heard_) {
  if (isYes(s)) return tellThem({ key: 'pressYes' })
  if (isNo(s)) return current()?.id === q.id ? reply('no') : asks.some(a => a.id === q.id) && post('/answer', { id: q.id, reply: 'no' })
  if (heard_ && isStop(s) && busy()) return stop()        // said aloud, it always stops what is going on in front of the person
  return toHelper(q, heard_?.a ? await better(s, heard_) : s)
}
// The same words, with the names that the second recogniser knew. If that takes too long, as they were heard.
const better = async (text, words) => { try { const r = await fetch('/heard', { method: 'POST', headers: { 'x-claudius-key': key }, body: JSON.stringify({ text, words }), signal: AbortSignal.timeout(1000) }); return (await r.json()).text || text } catch { return text } }
async function toHelper(q, s) {
  if (await post('/jobs', { id: q.job, tell: s }, true)) return tellThem({ key: 'toldJob', args: [q.name || t('background'), cut(s, 60)], ms: 5000 })
  if (!$('text').value) { $('text').value = s; typed(q) } else { left.push(s); keep() } tellThem({ key: 'notSent', go: 'tryAgain', act: () => { if ($('text').value.trim() === s) { $('text').value = ''; typed() } else { const i = left.indexOf(s); if (i < 0) return; left.splice(i, 1); keep() } toHelper(q, s) } })
}
// Esc empties the field. One Esc too many must not cost a long request: ↑, ⌘Z and for a while a button bring it back.
let wiped = '', wipedTo
function wipe_() { const s = $('text').value; wipedTo = whom; $('text').value = ''; if (note?.key === 'wiped') note = null; typed(); wiped = s; if (s.length > 40) tellThem({ key: 'wiped', go: 'putBack', act: unwipe, ms: 10000 }) }
function unwipe() { if (!wiped) return; const e = $('text'); e.value = [wiped, e.value].filter(Boolean).join('\n'); wiped = ''; if (note?.key === 'wiped') note = null; typed(wipedTo); e.focus(); e.setSelectionRange(e.value.length, e.value.length); grow() }
// The field grows to five lines, and scrolls after that.
function grow() { const e = $('text'); e.style.height = ''; const line = parseFloat(getComputedStyle(e).lineHeight), most = 22 + 5 * line, h = e.value.includes('\n') || e.scrollHeight > e.offsetHeight + 1 ? Math.min(e.scrollHeight, most) : 0; if (h) e.style.height = `${h}px`; const runs = e.scrollHeight > most + 1; e.style.overflowY = runs ? 'auto' : ''; e.classList.toggle('runs', runs); if (runs && e.selectionEnd === e.value.length) e.scrollTop = e.scrollHeight; slides(); if (lent) return; e.value ? sessionStorage.setItem('claudius.draft', e.value) : sessionStorage.removeItem('claudius.draft') }
const slides = () => { const e = $('text'), runs = e.classList.contains('runs'); e.classList.toggle('up', runs && e.scrollTop > 1); e.classList.toggle('down', runs && e.scrollHeight - e.clientHeight - e.scrollTop > 1) }; $('text').addEventListener('scroll', slides, { passive: true })
// Typed words belong to whoever stood there when they were begun, too: whom. Somebody who is writing to Claudius does not notice at
// once that a helper asks something meanwhile.
function typed(to) { grow(); if (!$('text').value) letGo(); if (!lent) whom = !$('text').value ? undefined : to !== undefined ? to : whom === undefined ? asker() : whom; show() }
$('text').oninput = () => typed()
$('text').onkeydown = e => {
  if (e.isComposing) return
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); if (!$('text').value.trim() && files.length) return void $('files').querySelector('.ideas button')?.focus(); send(e.altKey) }
  if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !$('text').value && wiped) { e.preventDefault(); e.stopPropagation(); return unwipe() }
  if (e.key === 'ArrowUp' && !$('text').value && wiped) { e.preventDefault(); return unwipe() }
  if (e.key === 'ArrowUp' && !$('text').value) { const x = entries.findLast(x => x.ask) ?? past.at(-1), a = x?.then.at(-1) ?? x?.ask; if (a) { e.preventDefault(); $('text').value = a; typed(); $('text').setSelectionRange(a.length, a.length) } }
}
// The button shows at once that it was pressed. If the service refuses, it is as before.
// Stop always sends again, and when nothing happens it says so.
async function act(what) {
  if (acting === what && what !== 'stop') return; const mine = act.now = {}; acting = what; show(); clearTimeout(act.slow)
  if (what === 'stop') act.slow = setTimeout(() => { if (busy()) tellThem({ key: 'noReact', ...(shell && { go: 'startAgain', act: again }), ms: 0 }) }, 3000)
  const at = now(), ok = await post(`/${what}`, undefined, what === 'stop'); if (ok) await new Promise(r => setTimeout(r, 4000)); else if (what === 'stop' && busy() && now() - at < 2500) { clearTimeout(act.slow); tellThem({ key: 'notDone' }) }
  if (act.now === mine && acting === what) { acting = null; show() }
}
const pause = () => act('pause'), resume = () => { over = null; act('resume') }; press('pause', pause); press('resume', resume)
const stop = () => { draft = null; if (busy()) act('stop') }; press('stop', stop)

// ---- files. Only where they are goes to the service, never what is in them. The service keeps the list, and sends them along with the next request.
const size = n => n > 1e6 ? `${(n / 1e6).toFixed(n > 1e7 ? 0 : 1)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1000))} KB` : '', sort = f => /\.(png|jpe?g|heic|gif|webp|tiff?)$/i.test(f.name) ? 'picture' : /\.(csv|xlsx?|numbers|tsv)$/i.test(f.name) ? 'sheet' : 'text'
function give(list) { dropping = false; if (!canFiles || list.some(f => !f.path)) return tellThem({ key: 'noFiles' }); if (files.length + list.length > 20) tellThem({ key: 'tooMany' }); small = calm = false; show(); $('text').focus(); const add = list.slice(0, 20 - files.length); if (add.length) post('/files', { add: add.map(f => f.path) }) }
const KIND = { picture: 'M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500zM4.500 17l4.500-5 3.500 3.500L15 13l4.500 4.500M15.500 8.500h.01', sheet: 'M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500zM4 10h16M4 15h16M10 4v16', text: 'M6 5.500A1.500 1.500 0 0 1 7.500 4H14l4 4v10.500a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 6 18.500zM9.500 12h5M9.500 15.500h5' }        // what is in a file never comes to this page, so there is a sign and no small picture
function chips() {
  const kind = files.length && sort(files[0]), [what, sum, table] = files.length > 1 ? ['whatsInAll', 'sumUpAll', 'intoTableAll'] : ['whatsIn', 'sumUp', 'intoTable'], ideas = files.length && !busy() ? { picture: [what, 'upload'], sheet: [sum, table], text: [sum, table, 'upload'] }[kind] : [], row = all => { const e = document.createElement('div'); e.append(...all); return e }
  $('files').replaceChildren(row(files.map(f => { const e = document.createElement('span'), b = document.createElement('b'), s = document.createElement('small'), x = document.createElement('button'); e.className = f.name.length > 18 ? 'file' : 'file short'; e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${KIND[sort(f)]}"/></svg>`; b.title = f.name; const at = Math.max(0, f.name.length - 9), first = document.createElement('span'), last_ = document.createElement('span'); first.textContent = f.name.slice(0, at); last_.textContent = f.name.slice(at); b.dir = rtl(f.name) ? 'rtl' : 'ltr'; b.append(first, last_); s.textContent = size(f.size); s.dir = 'ltr'; x.type = 'button'; x.setAttribute('aria-label', t('file', f.name)); x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>'; x.onclick = () => post('/files', { remove: f.id }); e.append(b, s, x); return e })), ...(ideas.length ? [row(ideas.map(k => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t(k); b.onclick = () => { $('text').value = t(k); send(false) }; return b }))] : [])); if (ideas.length) $('files').lastChild.className = 'ideas'; fitFiles.key = ''; if (files.length < 3) allFiles = false
}
// More files than there is room for stay in one row: first the names get shorter, then the sizes go, and then “+2” holds the rest.
let allFiles = false
function fitFiles() {
  const box = $('files').firstElementChild; if ($('files').hidden || !box) return; const all = [...box.querySelectorAll('.file')], one = all.length > 3 || all.length > 1 && body.classList.contains('paged'), key = [all.length, one, allFiles, $('full').style.width, root.dataset.text, root.lang].join(); if (key === fitFiles.key) return; fitFiles.key = key
  box.querySelector('.more')?.remove(); box.className = one ? allFiles ? 'every' : 'one' : ''; for (const e of all) e.hidden = false; if (!one) return
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip more'; b.onclick = () => { allFiles = !allFiles; show(); fit() }; if (allFiles) { b.textContent = t('showLess'); return box.append(b) }
  const room = $('full').offsetWidth - 32, wide = n => all.slice(0, n).reduce((w, e) => w + e.offsetWidth + 8, -8); for (const c of ['tight', 'bare']) if (wide(all.length) > room) box.classList.add(c)
  if (wide(all.length) <= room) return; box.classList.remove('tight'); box.classList.add('some'); b.dir = 'ltr'; b.textContent = t('andMore', all.length); box.append(b); const its = b.offsetWidth + 8; let n = all.length - 1; while (n > 1 && wide(n) + its > room) n--; for (const e of all.slice(n)) e.hidden = true; b.textContent = t('andMore', all.length - n); b.setAttribute('aria-label', t('showAll', all.length))
}
addEventListener('dragover', e => { if ([...e.dataTransfer?.types ?? []].includes('Files')) { e.preventDefault(); if (!dropping) { dropping = true; show() } } }); addEventListener('dragleave', e => { if (!e.relatedTarget && dropping) { dropping = false; show() } }); addEventListener('drop', e => { e.preventDefault(); if (dropping) give([...e.dataTransfer.files].map(f => ({ name: f.name, size: f.size }))) })

// ---- the wreath opens or closes the tablet, and moves the bar when it is dragged. A right click opens the menu.
let from = null, moved = false
$('tips').onpointerdown = e => { if (e.button) return; from = [e.screenX, e.screenY]; moved = false; $('tips').setPointerCapture(e.pointerId); wake(300); toShell({ do: 'grab' }) }
$('tips').onpointermove = e => { if (from && (moved ||= Math.hypot(e.screenX - from[0], e.screenY - from[1]) > 4)) toShell({ do: 'move' }) }
$('tips').onpointerup = $('tips').onpointercancel = () => { if (from && moved) toShell({ do: 'drop' }); from = null }
$('tips').onclick = () => { if (!moved) { if (place().kind === 'full') fold(); else { unfold(); focus() } } moved = false }
// The Mac shows a menu of its own there. In a browser it is the page of the tablet.
const MENU = { open: () => { unfold(); focus() }, fold: () => fold(), history: () => { page = null; open('history') }, tasks: () => { page = null; open('tasks') }, settings: () => { page = null; open('settings') }, pause: () => pause(), resume: () => resume(), stop: () => stop(), quit: () => toShell({ do: 'quit' }) }
$('tips').oncontextmenu = e => {
  e.preventDefault(); if (!window.claudiusDraws || !shell) { if (page !== 'more') { page = null; open('more') } return }
  const item = (id, words, off = false) => ({ id, text: t(words), off }), asks = !!current()
  toShell({ do: 'menu', items: [place().kind === 'full' ? item('fold', 'foldIt', counting()) : item('open', 'openIt'), item('history', 'history', asks), ...(jobs.length ? [item('tasks', 'tasks', asks)] : []), item('settings', 'settings', asks), {}, state === 'paused' ? item('resume', 'resume') : item('pause', 'pause', state !== 'working'), item('stop', 'stop', !busy()), {}, item('quit', 'quit')] })
}
function focus() { if (!$('form').hidden && !body.classList.contains('first')) $('text').focus(); else if (shownPage === 'start') $('startGo').focus({ focusVisible: false }); else $('close').focus({ focusVisible: false }) }

// ---- Talking to it. The microphone stays open: just talk, also while it works. Each thing you say is sent when you have
// finished. The Mac app does the listening; a browser uses its own recognition.
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition; let rec = null, since = 0
// ⌃⌘ held down: it listens until you let go, whatever the microphone does otherwise. Work stands still meanwhile.
let keyAgain = 0        // when the service last heard that the keys are down. It lets go by itself after 150 seconds
function heldDown(m) {
  if (!m.done) { if (!byKey) { byKey = true; meant = asker(); heard = ''; note = null; if (fault?.key === 'micOff') fault = null; keyAgain = now(); holds = post('/hearing', { held: true }) } if (now() - keyAgain > 100000) { keyAgain = now(); post('/hearing', { held: true, again: true }, true) } if (m.text !== undefined) spoken = m.text; if (m.level !== undefined) sounds(m.level); return show() }
  const s = m.text.trim(), q = meant; byKey = false; spoken = ''; meant = null
  if (s && !q) onWay = { text: s, heard: true }; if (m.error) word(m.error); else if (!s && !m.dropped) tellThem({ key: 'noWords', ms: 10000 })
  holds.then(async () => { if (!s || q) hearing(''); if (s && q) forHelper(q, s, m.words ?? {}); else if (s) { const asks_now = !!current(); await tell(s, true, { held: true, after: m.after, loud: !!m.loud, at: m.at, words: m.words }); if (asks_now) hearing('') } })        // a spoken yes or no does not let go by itself
  if (wanted && live && !away && !first) talk()
  show(); rest()
}
// Dictation into another app: here the words are only shown. The Mac app passes them on, and the service says what became of them.
let written = 0, saidAgain = 0, down = false        // down: the keys are still held
// Words that found no place wait here until they are copied or put away. A new request or another line does not cost them.
let saved = sessionStorage.getItem('claudius.saved') ?? '', copiedAt = -1e9        // copiedAt: when they were copied from the small pill, which then says so
const keepSaved = s => { saved = s; s ? sessionStorage.setItem('claudius.saved', s) : sessionStorage.removeItem('claudius.saved') }        // the page can begin anew, for example when Claudius starts again
const fromPill = f => { f(); note = null; copiedAt = now(); setTimeout(show, 1550); show() }
function copySaved() { toShell({ do: 'copy', text: saved }); keepSaved(''); tellThem({ key: 'copied', ms: 1500 }) }
function wrote() { writing = null; talked(); show(); rest() }
// The cursor is in the bar's own field: the words go there, as if they had been typed. Nothing is sent.
function putIn(text) {
  const at = document.activeElement, e = fieldOf(at) && seen(at) && !at.disabled && !at.readOnly ? at : $('text'); if (e.disabled || e.readOnly) return false
  if (e !== at) e.focus({ preventScroll: true }); const before = e.value.slice(0, e.selectionStart ?? e.value.length), after = e.value.slice(e.selectionEnd ?? e.value.length); if (text.split(/\s+/).length <= 3) text = text.replace(/(?<=[\p{L}\p{N}])\.$/u, ''); text = fits(text, before, after)
  if (!document.execCommand('insertText', false, text)) { e.setRangeText(text, e.selectionStart, e.selectionEnd, 'end'); e.dispatchEvent(new Event('input', { bubbles: true })) } return true
}
function dictating(m) {
  clearTimeout(written); if (!m.done) {
    // What the open microphone had heard by then belongs to the dictation, and is no order any more.
    if (!down) { down = true; saidAgain = now(); if (note?.key !== 'better') note = null; if (heard) { heard = ''; meant = null; hearing('') } if (fault?.key === 'micOff') fault = null }
    if (m.text !== undefined) writing = m.text; talks(); if (now() - saidAgain > 100000) { saidAgain = now(); again_() } return show()        // the service lets go by itself after a while
  }
  const s = m.text.trim(); down = false; writing = s || null; if (!s) talked(); if (s && state === 'closed') { show(); return dictated({ state: 'kept', text: s }) } if (m.error) word(m.error); else if (!s && !m.dropped) tellThem({ key: 'noWordsWrite', ms: 10000 })
  if (s) written = setTimeout(() => dictated({ state: 'kept', text: s }), 15000); show(); rest()        // no answer: at least they can be copied
}
function dictated(m) {
  const take = () => { toShell({ do: 'copy', text: m.text }); tellThem({ key: 'copied', ms: 1500 }) }, why = m.why ? phrase(plain(m.why)) : ''
  if (m.stop || m.state === 'gone') { clearTimeout(written); wrote() }        // a password field: nothing of it stays here
  if (m.state === 'gone') return
  if (m.state === 'no') return tellThem({ text: m.stop ? why : `${why} ${t('orCopy')}`, ms: 6000 })
  if (m.state === 'better') return tellThem({ key: 'better', args: [m.text], go: 'copy', act: take, ms: 12000 })
  if (m.state === 'mending') { if (writing !== null && !down) writing = m.text; return }
  clearTimeout(written); if (m.state === 'yours') { if (!down) wrote(); if (putIn(m.text)) return; m.state = 'kept' }
  if (writing !== null && !down) { writing = m.text; written = setTimeout(wrote, m.state === 'typed' ? 1400 : 0) }        // down: the next sentence has begun already, and that one shows
  if (m.state === 'kept') { keepSaved([saved, m.text].filter(Boolean).join('\n')); if (why) tellThem({ text: `${why} ${t('wordsHere')}`, go: 'copy', act: copySaved, gone: () => keepSaved(''), ms: 20000 }); else { announce(t('wordsHere')); show() } }
}
function heardIt(m) {
  if (m.write) return dictating(m); if (m.held) return heldDown(m)
  if (voice === 'off' && !((byKey || writing !== null) && m.level !== undefined)) return
  if (m.level !== undefined) return sounds(m.level)
  if (m.loud !== undefined) loud = m.loud
  if (m.clean !== undefined) clean = m.clean
  if (m.mic) post('/mic', { mic: m.mic })        // for the diary
  if (m.error) word(m.error)
  if (m.text === undefined) return show()
  const was = heard; heard = m.text; if (!was && heard) meant = asker()
  if (m.done) {
    const s = heard.trim(), q = meant; heard = ''; meant = null; if (!m.more) voice = 'off'
    if (s && q) { hearing(''); loud && !clean ? tellThem({ key: 'meantMe', args: [s], go: 'yesDo', act: () => forHelper(q, s, {}), ms: 10000 }) : forHelper(q, s, {}) } else if (s) tell(s, true); else if (was) hearing('')
  } else if (heard && heard !== was) hearing(heard, { loud, clean })        // “no, wait” holds it before the sentence is over, and “stop the video” works at once
  show()
}
function talk() {
  if (state === 'closed' || voice !== 'off') return
  note = null; if (fault?.key === 'micOff') fault = null; voice = 'open'; heard = ''; loud = false; show()
  if (shell) return toShell({ do: 'listen', on: true })
  if (!Recognition) { voice = 'off'; return tellThem({ key: 'noVoiceHere' }) }
  rec = new Recognition(); rec.interimResults = true; rec.continuous = true; rec.lang = navigator.language || 'en-US'
  rec.onresult = e => { const r = e.results[e.results.length - 1]; heardIt({ text: r[0].transcript, done: r.isFinal, more: true }) }
  rec.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) tellThem({ key: e.error === 'not-allowed' ? 'micOff' : 'micFail' }) }
  rec.onend = () => { if (voice === 'open') heardIt({ text: heard, done: true }) }; try { rec.start() } catch { voice = 'off'; show() }
}
const endTalk = () => { if (voice === 'off') return; if (shell) toShell({ do: 'listen', on: false, send: true }); else try { rec?.stop() } catch {} }
function quiet() { if (voice === 'off') return; voice = 'off'; if (heard) hearing(''); heard = ''; loud = false; toShell({ do: 'listen', on: false }); try { rec?.abort() } catch {} show() }      // drops what was heard so far
const swap = () => { if (voice !== 'off') { quiet(); $('text').focus() } else talk() }       // between talking and typing
// A click switches it on or off. Held down while it was off, it listens until you let go.
$('mic').onpointerdown = e => { $('mic').setPointerCapture(e.pointerId); since = 0; if (voice === 'open') quiet(); else { since = now(); talk() } }
$('mic').onpointerup = $('mic').onpointercancel = () => { if (since && now() - since > 500) endTalk(); since = 0 }
$('mic').onkeydown = e => { if (['Enter', ' '].includes(e.key) && !e.repeat) { e.preventDefault(); voice === 'off' ? talk() : quiet() } }

// ---- keys
// A button that is held down with Return or the space bar is pressed once, and not again and again.
addEventListener('keydown', e => { if (e.repeat && ['Enter', ' '].includes(e.key) && e.target.closest?.('button')) { e.preventDefault(); e.stopPropagation() } }, true)
addEventListener('keydown', e => {
  touched = true; const k = e.key.toLowerCase(), cmd = onWindows() ? e.ctrlKey && !e.altKey : e.metaKey || !shell && e.ctrlKey, on = f => { e.preventDefault(); f() }
  if (cmd && k === 'd' && (!shell || onWindows())) return on(swap)        // on the Mac the app sees to that key. Ctrl with Alt is AltGr on Windows, which only writes
  if (e.repeat && (e.key === 'Escape' || cmd && e.key === 'Enter')) return e.preventDefault()        // a key that is held counts once
  if (cmd && e.key === 'Enter' && current()) return on(() => reply('yes'))
  if (cmd && k === '.') return on(() => state === 'paused' ? resume() : state === 'working' && pause())
  if (['PageUp', 'PageDown'].includes(e.key) && shownPage && (!e.target.closest?.('.scroll'))) { const box = [...$(shownPage).querySelectorAll('.scroll')].find(x => x.offsetParent && x.scrollHeight > x.clientHeight + 1); if (box) return on(() => { scrolled = true; if (shownPage === 'ask') hold(current(), true); box.scrollBy({ top: (e.key === 'PageDown' ? 0.9 : -0.9) * box.clientHeight }) }) }
  if (shownPage === 'ask' && document.activeElement === $('askQuote') && ['ArrowDown', 'ArrowUp', ' ', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) hold(current(), true)
  if (cmd && k === 'y') return on(() => { if (!current()) { small = calm = false; open('history') } })
  if (cmd && k === ',') return on(() => { if (!current()) { small = calm = false; open('settings') } })
  if (cmd && e.shiftKey && k === 'c') return on(() => { const x = viewing ?? entry; if (x) copy(whole(x), $('copy')) })
  if (cmd && (e.code === 'BracketLeft' || e.code === 'BracketRight')) return on(() => { if (!current()) turnTo(e.code === 'BracketLeft' ? -1 : 1) })
  if (page === 'more' && ['ArrowDown', 'ArrowUp'].includes(e.key)) return on(() => { const all = [...$('more').children].filter(b => !b.hidden); all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus() })
  if (e.key !== 'Escape' || e.isComposing) return
  on(() => {        // one thing at a time: no to a question, close what is open, clear the field, and only then stop. At the end it closes the tablet
    const p = shownPage, mine = document.activeElement, work = busy(); if (work) toShell({ do: 'escaped' }); if (current()) return reply('no')
    if (byKey || down) return; if (writing !== null) return wrote()        // it was for what is being said, and the Mac app has dropped that. After letting go it only takes the line away
    if (fieldOf(mine) && mine !== $('text') && mine.value) { mine.select(); document.execCommand('delete'); if (mine.value) mine.value = ''; if (mine === $('find')) mine.oninput(); return } if (page) return shut(); if (first) return fold(); if (mending) { mending = false; return show() }
    if (p === 'steps') { listed = false; show(); return $('text').focus() } if (fault && (p === 'fault' || half())) { if (p === 'fault' && !small && fault.act && !limited()) return fold(); fault = null; return show() } if (p === 'lesson') return fold()
    if (dropping) { dropping = false; return show() } if ($('text').value && state !== 'closed') return wipe_(); if (work) return stop()
    if (files.length) post('/files', { remove: 'all' }); else if (heard) { quiet(); talk() } else fold()
  })
})
addEventListener('contextmenu', e => { if (shell) e.preventDefault() })
addEventListener('hashchange', () => { if (location.hash) location.reload() })

// ---- called by the Mac app
window.native = {
  heard: heardIt, stop, swap, attending: on => { near = on; if (on) touched = true; else letGo(); clearTimeout(resting); rest(); post('/attending', { on }) }, wipe: () => { post('/wipe') },
  focus: () => { unfold(); focus() },
  shown: () => { if (away) { enter(); if (current()) arm() } away = false; if (state === 'closed') toShell({ do: 'restart' }); else if (wanted && live && !byKey && writing === null && !first) talk() },
  hidden: () => { away = true; if (counting()) toShell({ do: 'show' }); show() },        // time that runs is never out of sight
  keys: (text, hot) => { theirKeys = { text, hot }; shortcuts() },
  light: lightAway, rolls, room: h => { room = h; fit() },
  note: word, open, files: give, drag: on => { dropping = on; show() },
  // Only an app that knows these calls them, and then their rows appear in Settings.
  login: on => { $('login').checked = on; hide('loginRow', false) },
  // The Mac's own language first, then those that work on this Mac alone, then the others.
  languages: (list, at) => {
    const some = here => list.filter(l => !!l.here === here).map(l => new Option(l.name, l.id, false, l.id === at)), pack = (words, all) => { const g = document.createElement('optgroup'); g.dataset.words = words; g.label = t(words); g.append(...all); return g }, near = some(true), far = some(false)
    const same = new Option(t('asMac'), '', false, !at); same.dataset.words = 'asMac'; $('speech').replaceChildren(same, ...(near.length ? [pack('onMac', near)] : []), ...(far.length ? [pack('viaApple', far)] : [])); hide('speechRow', false)
  },
  // The voice file on Windows. While it comes, the line can be put away, and only comes back when the person wants to talk.
  voice: m => {
    const get = on => () => toShell({ do: 'voice', on }), again = { go: 'tryAgain', act: get(true) }, n = { missing: { key: 'voiceGet', go: 'getIt', act: get(true) }, getting: { key: 'voiceGetting', args: [`${m.percent}%`], go: 'cancel', act: get(false) }, unpacking: { key: 'voiceUnpacks', ms: 180000 }, here: { key: 'voiceHere', ms: 10000 }, net: { key: 'voiceNet', ...again }, broken: { key: 'voiceBroken', ...again }, room: { key: 'voiceRoom', ...again } }[m.state]; if (!n) return
    if (m.state === 'getting' && note?.key === n.key) { note = n; return show() } if (m.state === 'unpacking' && !m.asked && note?.key !== 'voiceGetting' || m.state === 'getting' && !m.asked) return; tellThem(n)
  },
  picked: id => MENU[id]?.(),
  eyes: m => { body.classList.toggle('solid', !!m.solid); body.classList.toggle('sharp', !!m.sharp) }
}
tongue(); theme(); hide('talkRow', !shell); hide('writeRow', !shell || onWindows()); hide('toDictate', !shell || onWindows()); tab('general'); { const s = sessionStorage.getItem('claudius.draft'); if (s) { $('text').value = s; typed() } } show(); toShell({ do: 'hello' }); connect()
