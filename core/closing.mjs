// The last sentence of a task. Claude writes it together with the steps that finish the task, and the person
// reads it the moment those steps have worked, instead of after another round to Claude.
const WITH = new Set(['act', 'web_act', 'open_app', 'web_open', 'draw'])
const ABOUT = { type: 'string', description: 'If this call finishes the whole task: the sentence or two the user should read once it has worked, such as “The timer is set for ten minutes.” It is shown at once. Empty if more has to be done after this call, if the user wants to know something that only the result can tell, or if it pays, publishes or deletes. If it sends a message, write it: it is shown only once the message can be seen to have gone out.' }

// Did they ask to be told something? Then only the result can answer it. A sentence written before the result was there would
// be a guess, however sure it sounds. Too many matches only cost the time that the closing sentence saves.
const ASKS = /\?|\b(tell|say|read|explain|describe|summar\w+|find out|look (up|for|at)|search|research|watch|compare|count|list|recommend|suggest|check|see (if|whether|what)|what|which|who|whose|when|where|why|how|whether|is there|are there|do (i|we) have|give me|let me know)\b/i
// “Can you open my notes app?” is an order, and speech recognition writes that question mark by itself. “Can you hear me?” is not.
const POLITE = /^\W*(?:(?:hey|hi|ok|okay|please|now|so|and|then|claudius)\W+)*(?:can|could|would|will) you (?:(?:please|just|now|quickly|also) )*(?!(?:hear|see|understand|speak|know|think|guess|believe|work|still|even|really|be|have|remember|handle|like|rather|mind|help)\b)/i
export const asks = text => { const t = String(text), m = POLITE.exec(t); return ASKS.test(m ? t.slice(m[0].length).replace(/\?(?=\s*(?:please|thanks|thank you)?[\s.!?]*$)/i, '') : t) }

// Was opening something all they asked for? Only then is a task finished when it is open.
const OPENS = /^\W*(?:(?:hey|hi|ok|okay|please|now|just|claudius|can you|could you|would you|will you|i want you to|i need you to)\W+)*(?:open|launch|start|go to|show|bring up|pull up|switch to|visit)\b/i, MORE = /\b(and|then|after|afterwards|so that|to (?!the\b|my\b)|with|write|add|send|find|play|click|press|type)\b|[,;:]|[.!?]\s+\S/i
export const opens = text => { const t = String(text).trim(), m = OPENS.exec(t); return !!m && !MORE.test(t.slice(m[0].length)) }

// Does the sentence claim more than this call can have done? Claude sometimes writes it one call too early.
const flat = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// Words that say what kind of thing it is, not which one.
const COMMON = new Set('the a an your my is are was now already all open opened just i ve have it its this that you re there here s up in on of with and or to for at by from app application apps window page website web site tab conversation chat channel folder file document message dm project board view screen new ready browser launched brought pulled switched went showing front then claudius'.split(' '))
const OPENED = /\b(?:is|are|[’'](?:s|re)) (?:now |already )?(?:open(?:ed)?|up|showing|on (?:your |the )?screen|in front)\b|\bI(?:[’']ve| have)?(?: just)? (?:opened|brought up|pulled up|switched to|went to|launched)\b|^\W*(?:(?:now|just|and|then) )*(?:opened|showing|brought up|pulled up|switched to|went to|launched)\b|\b(?:here|there)(?: is|[’']s| are)\b|\byou(?:[’']re| are) (?:now )?(?:in|on|at)\b/i
const telling = part => part.split(/[^\p{L}\p{N}]+/u).filter(w => w && !COMMON.has(w.toLowerCase())), names = part => telling(part).filter(w => /^[\p{Lu}\p{N}]/u.test(w))
// “... is open” has to be seen: its name stands in the title of the window or page, in a heading, or in the row that is selected now.
// Whole words only: “Ann” is not in “Channel”. Of the address counts what is really open, not what was asked for, and nothing
// after a question mark: a page to sign in often carries the address of the page that was wanted there.
function shut(text, name, args, result) {
  const now = result.now ?? result, lines = String(now.controls ?? '').split('\n')
  for (const part of text.split(/[.!?;]\s+|,\s+|\s+(?:and|so)\s+/)) {
    if (!OPENED.test(part)) continue
    if (/act$/.test(name) && !now.controls && !now.gone?.length) return 'nothing changed in the window'
    const seen = ` ${flat([now.window, now.page, String(now.address ?? '').replace(/\?[^#]*/, ''), args.app, args.file, ...lines.filter(l => /^\d+ heading\b|\(selected\)/.test(l))].join(' '))} `, there = w => seen.includes(` ${flat(w)} `), who = names(part), what = who.length ? who : telling(part), lacks = what.find(w => !there(w))
    if (lacks && !there(what.join(''))) return `“${lacks.slice(0, 60)}” does not stand in the title of what is open now`
  }
  return null
}
// Drawings, pins, zoomed maps and things chosen at a point: the list of controls does not tell whether that worked. So a
// picture comes along with the result, and the sentence waits until Claude has seen it.
const SIGHT = /\b(?:pin(?:s|ned)?|markers?|drew|drawn?|drawing|painted|sketch(?:ed)?|circled?|lined up|aligned|shapes?|arrows?|strokes?|rotated|resized|zoomed|cent(?:er|re)d|colou?red|on the map)\b/i, CHOSEN = /\b(?:selected|highlighted|marked|ticked)\b/i
const pointed = s => typeof s?.x === 'number' || ['drag', 'click_at', 'draw'].includes(s?.do) || (Array.isArray(s?.path) && typeof s.path[0] === 'object')
export const LOOK = 'whether it looks right can only be seen'
export function bySight(text, name, args = {}, result = null) {
  if (!text || !['act', 'web_act'].includes(name)) return false; const steps = Array.isArray(args.steps) ? args.steps : args.steps?.list ?? []
  if (SIGHT.test(text) || steps.some(pointed)) return true
  if (!CHOSEN.test(text) || !result) return CHOSEN.test(text)
  // What was chosen in an ordinary list can be read there.
  const lines = flat(String((result.now ?? result).controls ?? '')), who = names(text); return !who.length || !who.every(w => lines.includes(flat(w)))
}
function early(text, name, args, result, only) {
  if (/open/.test(name) && !only) return 'this call only opened something, and more was asked for'
  if (name === 'act' && /\b(sent|posted|replied|messaged|delivered)\b/i.test(text) && !/\b(not|n[’']t|never|without)\b/i.test(text) && !result.sent) return 'the message cannot be seen to have gone out yet'
  const closed = shut(text, name, args, result); if (closed) return closed
  const there = ` ${flat(JSON.stringify([args.steps, args.app, args.url, args.file, result]))} `
  for (const [, q] of text.matchAll(/[“"«]([^”"»]{2,80})[”"»]/g)) if (flat(q) && !there.includes(flat(q))) return `“${q}” has not been typed yet and is not to be seen`
  return null
}

// Claude at times writes “empty” in its own way: two quotes, a dash or the word itself. That is not something to show.
// Nor is a word about work that still goes on (“I have not finished yet, so no closing message.”): that is not an ending. But what
// says why something was not done, or could not be, is one, and an honest one.
const NOT_YET = /^(?:(?:I (?:have not|haven[’']t|am not)|I[’']m not|it is not|not) (?:yet )?(?:finished|done)(?: yet)?|(?:there is |so )?no closing (?:message|sentence|line)(?: yet)?)(?=\s*(?:$|[.,;:!–—-]|so\b|and\b|because\b))[\s.,;:!–—-]*(?:(?:so|and|then)\b[\s,]*)*/i
const NEXT_UP = /^(?:(?:now|next|first|then),? )?(?:I[’']m going to|I am going to|I[’']ll|I will|let me) (?:now |first |just |quickly |also )*(?:check(?! (?:back|in|out)\b)|look(?! (?:after|forward)\b)|verify|confirm|see (?:if|whether|what|how|that))\b/i
// “Not finished yet” with nothing after it but more of the same.
const going = t => { if (NEXT_UP.test(t)) return true; const m = NOT_YET.exec(t); if (!m) return false; const rest = t.slice(m[0].length).trim(); return !rest || going(rest) }
const tidied = text => String(text ?? '').replace(/^["'”\s]*>\s*/, '').trim().replace(/^(["“'])([^"“”]*)["”']$/, '$2').trim()
export const unfinished = text => going(tidied(text))
export const sentence = text => { const t = tidied(text); return /[\p{L}\p{N}]/u.test(t) && !going(t) && !/^[(\[<]?(empty|none|null|n\/?a|no closing|undefined)[)\]>.]?$/i.test(t) ? t : '' }

export const offered = tools => tools.map(t => WITH.has(t.name) ? { ...t, inputSchema: { ...t.inputSchema, required: [...t.inputSchema.required ?? [], 'closing'], properties: { ...t.inputSchema.properties, closing: ABOUT } } } : t)

// What speaks against showing it now, or null. Steps that were carried out are not always steps that worked,
// so anything on the screen that looks like a problem is left to Claude.
const TROUBLE = /\b(error|invalid|incorrect|failed|failure|denied|expired|unable|unavailable|went wrong|try again|not (found|valid|available|allowed|saved|sent)|(could|can|did|was|is|does)(n['’]t| not)|cannot|please (enter|fill|select|choose|check|correct)|required)\b/i
export function unsure(result, { asked = false, open = 0, wants = false, text = '', name = '', args = {}, only = false } = {}) {
  if (!result || result.error || (result.status && result.status !== 'done')) return 'not everything worked'
  const now = result.now ?? result; if (now.error || result.now?.error) return 'the result could not be read'
  if (asked) return 'the user had to be asked'
  if (open) return 'parts of the task are still open'
  if (wants) return 'they asked to be told something, and that has to come from the result'
  if (now.popup) return 'something popped up'
  if (result.still_empty) return 'rows beside what was written are still empty (see still_empty)'
  if (bySight(text, name, args, result)) return LOOK
  if (now.judge) return 'only the picture shows whether it worked'
  const soon = text && early(text, name, args, result, only); if (soon) return soon
  const lines = String(now.controls ?? '').split('\n'), told = result.now ? lines : lines.filter(l => /^· (alert|dialog)/i.test(l))        // of a page that was just opened, only what it says in front
  if (lines.some(l => /^· alertdialog/i.test(l)) || (told.length <= 60 && told.some(l => TROUBLE.test(l)))) return 'the result may show a problem'
  return null
}

// Claude is asked to answer with a dash then. If it says the same once more, that is not shown twice.
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const repeats = (words, closing) => { const a = plain(words), b = plain(closing); return !!b && (b.startsWith(a) || a === b) }
