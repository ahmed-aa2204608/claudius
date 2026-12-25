// Spoken words that act at once, without waiting for Claude.
import { letters } from '../panel/talk.js'
// How "Claudius" is heard. The last three are also ordinary names or words, so they count only at the start of a sentence, with a pause after them.
const HEY = String.raw`(?:(?:hey|hi|ok|okay|yo)[\s,]+)?`, SURE = String.raw`cl(?:au|aw|o)d(?:ius|ious|eus|ias)(?:['’]?s)?`, LIKE = String.raw`(?:claudi[ao](?=[,.!?])|claude,\s+yes)`, END = String.raw`\b[\s,.!?:]*`
const ARABIC = String.raw`(?:يا\s+)?كلا?ودي?و?س(?![\p{L}\p{M}])[\s,.!?:،؟]*`        // the same name as an Arabic recogniser writes it
const NAME = new RegExp(`^\\s*(?:${HEY}(?:${SURE}|${LIKE})${END}|${ARABIC})`, 'iu'), ANYWHERE = new RegExp(`(?:^|[\\s,.!?])${HEY}${SURE}${END}|(?:^|[.!?]\\s*)${HEY}${LIKE}${END}|(?:^|[\\s,.!?،؟])${ARABIC}`, 'giu')
const bare = t => letters(t).toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\b(please|now|um+|uh+|okay|ok|just|hey|man|bro)\b/g, ' ').replace(/(^| )(?:من فضلك|لو سمحت|رجاء|الان)(?= |$)/g, ' ').replace(/\s+/g, ' ').trim()

// Was it said to Claudius by name? Gives what follows the name, or null.
export function named(text) { const m = NAME.exec(String(text ?? '')); return m ? String(text).slice(m[0].length).trim() : null }
// The same while other voices are heard too: the name can come after words from a video. The last one counts.
export function called(text) { text = String(text ?? ''); let at = -1; for (const m of text.matchAll(ANYWHERE)) at = m.index + m[0].length; return at < 0 ? null : text.slice(at).trim() }

// What is playing, and what to do with it.
const THING = "(?:(?:the|this|that|its|it's|your|my) )?(?:whole )?(?:youtube )?(?:video|movie|film|clip|show|music|song|playback|player|ad|advert)s?", SOUND = "(?:(?:the|this|that|its|your|my|all|all the) )?(?:(?:video|movie|clip|music)(?:'s)? )?(?:audio|sound|sounds|volume|noise|music)", OF = '(?: (?:of|on|from|in|for) (?:the |this |that )?(?:video|movie|film|clip|youtube|browser|tab|it))?'
// Buttons that everybody knows. Claudius presses them itself, so that nobody has to wait for them.
const AD = "(?:(?:the|this|that|these|those|all|all the|my) )?(?:youtube )?(?:ads?|adds?|adverts?|advertisements?|commercials?)(?: (?:on|in|from|before) (?:the |this |that )?(?:youtube|video|clip|it))?", POP = "(?:(?:the|this|that|its|any|my) )?(?:little |annoying |stupid )?(?:cookie |cookies )?(?:pop ?ups?(?: (?:window|message|thing))?|dialog(?:ue)?(?: box)?|banner|overlay|bubble|notice|prompt|modal)"
const QUICK = [
  ['skip', `(?:skip|close|dismiss|remove|get rid of|pass|exit)(?: over)? ${AD}`],
  ['dismiss', `(?:close|dismiss|exit|remove|hide|get rid of|cancel|x out)(?: out)?(?: of)? ${POP}`]
].map(([k, r]) => [k, new RegExp(`^(?:(?:can|could|would) you )?(?:${r})(?: for me)?$`), new RegExp(`(?:^| )(?:${r})(?= |$)`)])
export const quick = kind => QUICK.some(([k]) => k === kind)
// “Press not now”, “click on the continue button”: the name of the button, or null. Only a whole phrase.
export function pressed(text) {
  const t = String(named(text) ?? text ?? '').toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:please|okay|ok|now|just|and|then|no|yes|so) )+|(?: please| now(?<!not now)| man)+$/g, ''), m = /^(?:(?:can|could|would) you )?(?:please )?(?:click|press|tap|hit|push)(?: on)?(?: the)? (.+?)(?: (?:button|link|icon))?(?: for me)?$/.exec(t); if (!m) return null
  return m[1].split(' ').length > 5 || /^(it|that|this|there|here|something|anything|one|again|a |an |play|pause|enter|return|escape|space|tab|up|down|left|right|any |every|all )|\b(and|then|until|when|if|times?|twice|key|keys)\b/.test(m[1]) ? null : m[1]
}
const MEDIA = [
  ['unmute', `(?:unmute|un mute)(?: it| that| ${THING}| ${SOUND})?${OF}|(?:turn|switch|put) ${SOUND}${OF} (?:back )?on(?: again)?|(?:turn|switch|put)(?: back)? on ${SOUND}${OF}|(?:sound|audio) (?:back )?on`],
  ['mute', `mute(?: it| that| ${THING}| ${SOUND})?${OF}|(?:turn|switch|shut) off ${SOUND}${OF}|shut down ${SOUND}${OF}|(?:turn|switch|shut) ${SOUND}${OF} off|(?:close|kill|cut|stop|silence|remove|end|disable) ${SOUND}${OF}|(?:sound|audio) off|(?:be |keep )?quiet|silence|shut up`],
  ['shut', `(?:close|exit|quit|shut|get rid of) ${THING}`],
  ['halt', `(?:stop|pause|halt|end|freeze|turn off|shut off) (?:playing |watching )?${THING}|(?:stop|pause) (?:playing|watching)(?: it| that| this)?|pause (?:it|that|this)`],
  ['play', `(?:play|resume|continue|start|unpause) ${THING}(?: again)?|unpause(?: it)?|(?:play|resume) (?:it|again)`]
].map(([k, r]) => [k, new RegExp(`^(?:(?:can|could|would) you )?(?:${r})$`), new RegExp(`(?:^| )(?:${r})(?= |$)`)])
export const media = kind => MEDIA.some(([k]) => k === kind)

// A whole phrase that is only an order: to stop, wait or go on, or about what is playing.
// In Arabic only the plain words for stop, wait and go on. “لا توقف” can also mean “do not stop”, so a “no” before it goes only with a comma.
const AR = [['stop', /^(?:(?:توقف|توقفي|قف|قفي|اوقف|اوقفي|وقف|الغ|الغي|الغاء|كفى|يكفي)(?: (?:هذا|ذلك|كل شيء|المهمة|العمل|عن العمل))?(?: |$))+$/], ['pause', /^(?:(?:انتظر|انتظري|استنى|مهلا|لحظة|دقيقة|ثانية|توقف موقتا)(?: (?:واحدة|قليلا|من فضلك))?(?: |$))+$/], ['resume', /^(?:تابع|تابعي|استمر|استمري|واصل|اكمل|كمل)(?: (?:العمل|المهمة|هذا))?$/]]
export function order(text) {
  const said = String(named(text) ?? text ?? ''), ar = bare(said.replace(/^\s*(?:لا|كلا)\s*[،,.!]\s*/u, '')), arabic = AR.findLast(([, re]) => re.test(ar)); if (arabic) return arabic[0]
  const t = bare(said).replace(/^(?:no|yo|and|then|so|well|oh|ah) (?=\S)/, '').replace(/^((?:\S+ ){0,4}\S+?)(?: \1)+$/, '$1')        // “stop, stop, stop” is one order
  if (/^(stop|cancel|abort)( (it|that|this|everything|working|the task|stop))*$/.test(t)) return 'stop'
  if (/^(wait|pause|hold on|hold it|hang on|one (second|moment|sec|minute)|give me a (second|moment|minute)|wait (a )?(second|moment|minute|wait))( (a|one) (second|moment|minute))?$/.test(t)) return 'pause'
  if (/^(continue|resume|go on|carry on|keep going|go ahead)( (with )?(it|that|working))?$/.test(t)) return 'resume'
  return [...QUICK, ...MEDIA].find(([, whole]) => whole.test(t))?.[0] ?? null
}

// An order inside words that go on, because a video is talking as well. Only what can hardly mean anything
// else: an order that names what is playing, or a last sentence that is nothing but an order.
export function spotted(text) {
  const all = String(text ?? ''), last = all.split(/[.!?…]+/).map(s => s.trim()).filter(Boolean).at(-1) ?? ''
  const own = order(last); if (own) return own
  const t = bare(all); let found = null, at = -1
  for (const [k, , inside] of [...QUICK, ...MEDIA]) { if (k === 'play' || k === 'unmute') continue; for (const m of t.matchAll(new RegExp(inside.source, 'g'))) if (m[0].trim().split(' ').length > 2 && m.index > at && !/(?:^| )(?:don't|dont|not|never|to|can't|cannot|couldn't|won't|didn't|i|we|they|he|she|who|which)$/.test(t.slice(0, m.index))) { at = m.index; found = k } }
  return found
}

// What people say before the word that matters: “oh, stop”, “you should stop”, “sorry, not that one”.
const LEAD = /^(?:(?:oh|ah|er|hmm+|well|so|and|but|sorry|yeah|look|you (?:should|can|must|have to|need to)|(?:can|could|would|will) you|i (?:said|told you to)|make it(?= stop)) )+(?=\S)/
const lean = text => bare(named(text) ?? text).replace(LEAD, '')
// The start of a phrase that means: hold still, I am changing something.
export function urgent(text) { if (/^(?:لا|كلا|توقف|توقفي|قف|قفي|اوقف|وقف|انتظر|انتظري|استنى|مهلا|لحظة|الغ|الغي|ليس هذا|ليس هكذا)(?= |$)/.test(bare(named(text) ?? text))) return true; return /^(no|nope|not|stop|wait|hold|pause|cancel|abort|quit|enough|that's enough|don't|do not|hang on|actually)\b/.test(lean(text)) }
// With an open microphone, all talk in the room is heard. Only words that clearly stop or change the task cut the work.
// Everything else reaches Claude as well, but the work goes on meanwhile. In doubt it counts as a change. What is missed here
// does no harm: before a step that cannot be taken back, Claude reads all that was said (see #put in claudius.mjs).
const IDLE = /^(no (way|idea|problem|worries|wonder|doubt|one|kidding|big deal)|not (?:really|sure|bad|again|funny|me|anymore|any more|necessarily|much|many|even|always|often|everyone|everybody|at all|that i know)|don't (know|worry|you|mind me|get me)|wait till|hold my|stop by)\b/
const CHANGE = /^(change|undo|redo|revert|go back|start over|start again|never ?mind|forget (it|that|about)|scratch that|leave (it|that|this|the)|skip (it|that|this|the)|(?:delete|erase|remove|send) (?:it|that|this|them)|make (it|them|that|this)|use|only (the|this|that|\d+|one|two|three|four|five|ten)|(?:that's|that is|this is) (?:not|(?:the |a )?wrong)|(?:it's|it is) (?:the |a )?wrong|(?:the |a )?wrong|(?:it's |that's )?enough|i want|i don't want|i didn't (mean|say|want))\b/
// “To Bob, not to Ann”, also without the comma, as speech recognition often writes it. “It is not here” is something else.
const INSTEAD = /[,;–—-]\s*(?:but )?not (?:(?:to|for|from|in|on|at|with|the|a) )*[\p{L}\p{N}'’]+(?: [\p{L}\p{N}'’]+)?[\s.!]*$/iu, SWAP = /^(?:send|write|give|use|take|put|pick|choose|make|draw|click|press|open|move|add|type|the|to|for|in|on|with|at)\b.* (?!(?:is|are|was|were|am|be|do|does|did|has|have|had|can|could|will|would|should|may|might|must|why|if|or|it's|that's|he's|she's|i'm|we're|they're|try) )\S+ not \S+(?: \S+)?$/
export function changes(text) {
  const raw = String(named(text) ?? text ?? ''), t = lean(text), long = t.split(' ').length
  if (IDLE.test(t)) return false
  if (urgent(t) || CHANGE.test(t) || /^i said\b/.test(bare(raw))) return true
  if (/^(do|use|take|try|play|go|make|put|pick|choose|write|open|draw|send|the|with)\b.*\binstead$/.test(t)) return true
  if (long <= 10 && (INSTEAD.test(raw) && !/\b(?:hope|think|guess|why|if|or)\b[^,;]*[,;–—-]\s*(?:but )?not\b/i.test(raw) || SWAP.test(t))) return true
  // “I mean Bob”, “to Bob, I mean”. “I mean, it was fun” is only a way of speaking.
  if (/^i meant? (?!it\b|he\b|she\b|they\b|we\b|you\b|i\b|come\b|what\b|why\b|who\b|how\b|yeah\b|really\b|seriously\b)/.test(t) && long <= 6 || / i meant?$/.test(t)) return true
  return /^(?:the|that|this) (?:\S+ ){0,2}one$/.test(t)
}

// “How much have I used?” Claude Code tells the figures with each answer, so nobody has to be asked.
const LIMITS = '(?:claude )?(?:(?:5|five) hour |weekly |week )?(?:claude )?(?:limits?|usage|quota|plan|allowance)'
const USED = new RegExp(`^(?:(?:can|could) you )?(?:(?:tell|show) me )?(?:how much (?:claude |usage )?(?:have i|did i|i have|i)(?: already)? used?(?: up)?|how much (?:of )?(?:my |the )?${LIMITS} (?:have i|did i|is|do i have|i have|i)(?: already)? (?:used|use|left|gone)(?: up)?|(?:what(?:'s| is) )?my (?:current )?(?:claude )?(?:usage|limits?)|how much (?:claude|usage|quota) (?:do i have|have i got|is) left|(?:how )?close am i to (?:my|the) ${LIMITS})(?: (?:today|this week|so far|already|(?:of|from) (?:my |the )?(?:claude|${LIMITS})|on claude|with claude|now))*$`)
export const usageAsked = text => USED.test(bare(named(text) ?? text))
const share = (p, name) => p && `${Math.round(p.used * 100)}% of your ${name} limit${p.resets ? `, which opens again ${when(p.resets)}` : ''}`
export function when(seconds, now = new Date()) {
  const d = new Date(seconds * 1000), time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); if (d.toDateString() === now.toDateString()) return `at ${time}`
  return `on ${d.toLocaleDateString('en', { weekday: 'long' })} at ${time}`
}
export function usageSaid(u) { const all = [share(u?.hours, '5-hour'), share(u?.week, 'weekly')].filter(Boolean); return all.length ? `You have used ${all.join(', and ')}.` : 'I do not know that yet. Claude Code tells me with its next answer.' }
// “Try again”, after Claude could not answer.
export const retried = text => /^(?:try|do) (?:it |that |this )?(?:once more|again)$|^retry$|^again$/.test(bare(named(text) ?? text))

// “Remember that I like short answers”, “from now on answer in Arabic”, “forget that I like short answers”: what to keep or
// to drop, in the person's own words. Null for anything else: a reminder for a certain time, a question, “remember that video”.
const CLAUSE = /^(?:i|i['’]?(?:m|ve|d|ll)|my|me|we|our|you|your|he|his|she|her|they|their|it|it['’]?s|its|the|a|an|when|whenever|if|for|in|on|at|all|any|every|everything|always|never|no|don['’]?t|do|only|there|to always|to never|\p{Lu}\S*)(?=\s)/u
const TIMED = /\b(tomorrow|today|tonight|this (?:morning|afternoon|evening|week)|next (?:week|month|\w+day)|in (?:\d+|a|an|a few|two|three|five|ten) (?:minutes?|hours?|days?))\b/i
export const SECRET = /\b(?:pass ?(?:word|code|phrase)|pin(?: code| number)?|cvv|cvc|(?:security|access|login) code|(?:credit |debit |bank )?card number|iban|(?:api|secret|private) key|seed phrase)s?\b.{0,40}?(?:\b(?:is|are)\b|[:=]|\d)|(?:\d[ -]?){13,19}/i
export function kept(text) {
  const all = String(named(text) ?? text ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:(?:please|okay|ok|also|and|so|hey|yes|no)[\s,]+)+/i, '').replace(/^(?:can|could|would) you (?:please )?(?=remember|forget|keep)/i, '')
  const tidy = s => { s = s.replace(/^[\s,.:;-]+/, '').replace(/[\s,;]*(?:,? please)?[\s.!]*$/i, '').trim(); return s && s[0].toUpperCase() + s.slice(1) }
  if (/\?$/.test(all) || all.length > 600) return null
  let m = /^(?:always )?(?:remember|keep in mind|don['’]?t forget)\b[\s,:]*(that\b[\s,:]*)?(.+)$/i.exec(all)
  if (m) { const s = m[2]; return (m[1] ? CLAUSE.test(s) : /^(?:i|i['’]?(?:m|ve|d|ll)|my|we|our|always|never|to always|to never)\s/i.test(s)) && s.split(' ').length > 2 && !TIMED.test(s) ? { add: tidy(s.replace(/^to (?=always|never)/i, '')) } : null }
  m = /^(?:from now on|from here on|going forward|in (?:the )?future)\b[\s,:]*(.+)$/i.exec(all); if (m) return m[1].split(' ').length > 1 ? { add: tidy(m[1]) } : null
  m = /^(?:forget|stop remembering)\b[\s,:]*(?:that\b[\s,:]*)?(.+)$/i.exec(all); return m && m[1].split(' ').length > 1 ? { drop: tidy(m[1]) } : null
}

// What Claudius does at once by itself: the volume of the computer, and opening an app or a website. Only whole phrases.
const COUNT = { zero: 0, five: 5, ten: 10, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, 'seventy five': 75, eighty: 80, ninety: 90, 'a hundred': 100, 'one hundred': 100, hundred: 100, half: 50, 'half way': 50, halfway: 50, max: 100, maximum: 100, full: 100, minimum: 5 }
const NUM = `(\\d{1,3}|${Object.keys(COUNT).sort((a, b) => b.length - a.length).join('|')})`, HOW = '(?: (a little bit|a little|a bit|slightly|a lot|much))?(?: more)?', IT = '(?:it|this|that)'
const VOL = "(?:(?:the|my|this) )?(?:(?:mac|computer|laptop|system)(?:'s)? )?(?:volume|sound|audio)(?: (?:of|on) (?:the|my|this) (?:mac|computer|laptop))?", MOVE = '(?:set|turn|put|change|bring|make|get)'
const SET = [`(?:${MOVE} )?${VOL}(?: level)?(?: up| down)?(?: to| at)? ${NUM}(?: per ?cent)?(?: volume)?`, `(?:${MOVE} )?${NUM}(?: per ?cent)? volume`, `${MOVE} ${IT} (?:up |down )?(?:to )?${NUM} per ?cent`]
const MORE = [`${MOVE} up ${VOL}${HOW}`, `(?:${MOVE} )?${VOL} up${HOW}`, `${MOVE} ${IT} up${HOW}`, `(?:increase|raise) ${VOL}${HOW}`, `(?:make ${IT} )?(?:a (?:little|bit) )?louder`], LESS = [`${MOVE} down ${VOL}${HOW}`, `(?:${MOVE} )?${VOL} down${HOW}`, `${MOVE} ${IT} down${HOW}`, `(?:decrease|reduce|lower) ${VOL}${HOW}`, `(?:make ${IT} )?(?:a (?:little|bit) )?(?:quieter|softer)`]
const ASKED = /^(?:(?:please|okay|ok|now|just|and|then|no|yes|so|hey) )+|(?: please| now| man| for me| again)+$/g
const PLACE = /\s+(?:in|on|with|using)\s+(?:(?:(?:a|another|the)\s+)?new\s+(?:browser\s+)?(?:tab|window)|(?:(?:the|my)\s+)?(?:(?:web|default|own|normal|usual)\s+)*browser|(?:my\s+)?((?:google\s+)?chrome|safari|firefox|(?:microsoft\s+)?edge|brave|arc|vivaldi|opera))$/i, tidyName = s => s.replace(/^the\s+/i, '').replace(/\s+(?:app|application|web ?site|site|home ?page)$/i, '').trim()
export function direct(text) {
  const raw = String(named(text) ?? text ?? '').replace(/[’]/g, "'").trim(), t = raw.toLowerCase().replace(/%/g, ' percent ').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(ASKED, '').replace(/^(?:can|could|would) you (?:please )?/, '')
  const whole = list => { for (const r of list) { const m = new RegExp(`^(?:${r})$`).exec(t); if (m) return m } return null }, loose = new RegExp(`^${MOVE} ${IT} `).test(t)
  let m = whole(SET); if (m) { const n = m.slice(1).find(x => x !== undefined), to = COUNT[n] ?? Number(n); return to <= 100 ? { kind: 'volume', to, loose } : null }
  for (const [list, way] of [[MORE, 1], [LESS, -1]]) if ((m = whole(list))) return { kind: 'volume', by: way * (/little|bit|slightly/.test(t) ? 6 : /lot|much/.test(t) ? 30 : 15), loose }
  m = /^(?:(?:please|okay|ok|now|just|and|then|so|hey)[\s,]+)*(?:(?:can|could|would) you )?(?:please )?(?:open(?: up)?|launch|start(?: up)?|switch to|go to|bring up)\s+(.+?)[\s.!?,]*(?:(?:please|now|for me|again)[\s.!?]*)*$/i.exec(raw); if (!m) return null
  // “Open my Gmail”, “open YouTube in Chrome”, “… in a new tab”: said about a site, this is only where it opens anyway.
  const tail = PLACE.exec(m[1]), plain_ = tidyName(tail ? m[1].slice(0, tail.index) : m[1]), mine = plain_.replace(/^my\s+/i, '')
  if ((tail || mine !== plain_) && siteFor(mine)) return { kind: 'open', what: mine, ...(tail?.[1] && { where: tail[1].toLowerCase().replace(/^google /, '') }) }
  const what = tidyName(m[1]); if (/^(?:my|the)?\s*(?:web ?)?browser$/i.test(what)) return { kind: 'open', what: 'browser' }
  return !what || what.split(/\s+/).length > 4 || /^(?:it|that|this|these|those|there|here|my|your|a|an|new|another|first|second|third|last|next|one)\b|\b(?:and|then|with|in|on|from|to|for)\b/i.test(what) ? null : { kind: 'open', what }
}
const SITES = { youtube: 'www.youtube.com', google: 'www.google.com', gmail: 'mail.google.com', googlemaps: 'www.google.com/maps', googledrive: 'drive.google.com', googledocs: 'docs.google.com', googlesheets: 'sheets.google.com', googlecalendar: 'calendar.google.com', googletranslate: 'translate.google.com', googlenews: 'news.google.com', github: 'github.com', gitlab: 'gitlab.com', wikipedia: 'www.wikipedia.org', reddit: 'www.reddit.com', netflix: 'www.netflix.com', amazon: 'www.amazon.com', ebay: 'www.ebay.com', linkedin: 'www.linkedin.com', twitter: 'x.com', facebook: 'www.facebook.com', instagram: 'www.instagram.com', tiktok: 'www.tiktok.com', whatsappweb: 'web.whatsapp.com', chatgpt: 'chatgpt.com', stackoverflow: 'stackoverflow.com', hackernews: 'news.ycombinator.com', bbc: 'www.bbc.com', cnn: 'www.cnn.com', spotifyweb: 'open.spotify.com', notion: 'www.notion.so', figma: 'www.figma.com', canva: 'www.canva.com', trello: 'trello.com', pinterest: 'www.pinterest.com', twitch: 'www.twitch.tv', booking: 'www.booking.com', airbnb: 'www.airbnb.com', imdb: 'www.imdb.com' }
export const plainName = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
// The address of a well-known site, or of one that was named with its ending.
export function siteFor(what) {
  const s = String(what).toLowerCase().trim().replace(/\s+dot\s+/g, '.')
  return Object.hasOwn(SITES, plainName(s)) ? `https://${SITES[plainName(s)]}` : /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|io|ai|dev|app|co|edu|gov|tv|me|info|news|qa|ae|sa|uk|co\.uk|de|fr|eu|us|ca|in)$/.test(s) ? `https://${s}` : null
}

// Do these words point at something: “what is this”, “click that”, “move it here”?
export function points(text) {
  return /\b(?:this|these|here)\b(?! (?:week|month|year|morning|afternoon|evening|time|weekend|song|minute|second)\b)|\b(?:what(?:'s| is| does| are| was)?|who(?:'s| is)?|click|press|open|close|read|explain|translate|copy|use|like|on|at|of|to|with|about|see|select|move|drag|delete|fix|not) (?:that|those)\b|\bover there\b|\b(?:mouse|cursor|pointer|pointing)\b|\bam i looking at\b/i.test(String(text ?? '').replace(/[’]/g, "'"))
}

// Is this about the page they have open: “what does this page say?”, “summarize this article”, “is there a phone number on this tab?”
// Whether a page really is in front is seen afterwards, so a phrase too many does no harm.
const PAGE = '(?:web ?)?(?:page|tab|site|article|post|thread|story|recipe|listing|review)s?', TAB = new RegExp(`\\b(?:this|current|open|my) (?:(?:current|open|whole|entire|long|web|browser|chrome) )*${PAGE}\\b|\\b(?:page|tab|site|article) (?:(?:that|which) )?(?:i['’]?m on|i am on|i have open|i['’]?m reading|i am reading|i['’]?m looking at|i am looking at|in front)\\b|\\bwhat am i reading\\b|\\bthe (?:web ?)?(?:page|site|article) (?:about|say|says|mean|means)\\b[\\s.!?]*$|\\b(?:what|which|where|who|how|does|is|are|summari[sz]e|read|explain|translate)\\b.*\\b(?:on|in|does|of) the (?:web ?)?(?:page|tab|site|article)\\b|^(?:(?:can|could|would) you )?(?:please )?(?:summari[sz]e|sum up|tl;?dr)(?: (?:this|it|that))?(?: for me)?[\\s.!?]*$`, 'i')
export const aboutTab = text => { const t = String(named(text) ?? text ?? '').replace(/[’]/g, "'").trim(); return !/^(?:close|open (?:a|another|the) )/i.test(t) && TAB.test(t) }
// Will it need a browser soon? Then that is made ready while they still talk.
export const aboutWeb = text => aboutTab(text) || /\b(?:web ?(?:page|site)?s?|online|browser|chrome|google|search|look up|url|link|tabs?)\b|\b[a-z0-9-]+\.(?:com|org|net|io|ai|dev|app)\b/i.test(String(text ?? '')) || !!direct(text)?.what && !!siteFor(direct(text).what)

// Only a greeting, thanks or an “OK”: there is nothing to suggest after that.
const SMALL = /^(?:(?:hi|hey|hello|good (?:morning|afternoon|evening|night|day)|(?:many )?thanks(?: a lot| so much)?|thank you(?: very much| so much)?|ok(?:ay)?|great|perfect|nice|cool|good(?: job)?|well done|bye|goodbye|that(?: i|')s all(?: for now)?|there|claudius|all good|no|yes|got it)[\s,.!]*)+$/i
export const small = text => SMALL.test(String(text).trim().replace(/’/g, "'"))
// The next steps that Claude suggests stand on a last line of their own, each after a ».
export function apart(text) {
  const at = String(text).search(/(?:^|\n)[ \t]*»/); if (at < 0) return { text: String(text), next: [] }
  return { text: text.slice(0, at).replace(/\n\s*[-–—]\s*$/, '').trimEnd(), next: [...new Set(text.slice(at).split(/[»\n]/).map(s => s.replace(/^[\s\d.)•-]+|[\s.]+$/g, '').trim()).filter(s => s.length > 1 && s.length <= 60 && s.split(/\s+/).length <= 8))].slice(0, 3) }
}
