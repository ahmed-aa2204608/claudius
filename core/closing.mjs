// The last sentence of a task. Claude writes it together with the steps that finish the task, and the person
// reads it the moment those steps have worked, instead of after another round to Claude.
const WITH = new Set(['act', 'web_act', 'open_app', 'web_open', 'draw'])
const ABOUT = { type: 'string', description: 'If this call finishes the whole task: the sentence or two the user should read once it has worked, such as “The timer is set for ten minutes.” It is shown at once. Empty if more has to be done after this call, if the user wants to know something that only the result can tell, or if it pays, publishes or deletes. If it sends a message, write it: it is shown only once the message can be seen to have gone out.' }

// Did they ask to be told something? Then only the result can answer it. A sentence written before the result was there would
// be a guess, however sure it sounds. Too many matches only cost the time that the closing sentence saves.
const ASKS = /\?|\b(tell|say|read|explain|describe|summar\w+|find out|look (up|for|at)|search|research|watch|compare|count|list|recommend|suggest|check|see (if|whether|what)|what|which|who|whose|when|where|why|how|whether|is there|are there|do (i|we) have|give me|let me know)\b/i
export const asks = text => ASKS.test(String(text))

// Was opening something all they asked for? Only then is a task finished when it is open.
const OPENS = /^\W*(?:(?:hey|hi|ok|okay|please|now|just|claudius|can you|could you|would you|will you|i want you to|i need you to)\W+)*(?:open|launch|start|go to|show|bring up|pull up|switch to|visit)\b/i, MORE = /\b(and|then|after|afterwards|so that|to (?!the\b|my\b)|with|write|add|send|find|play|click|press|type)\b|[,;:]|[.!?]\s+\S/i
export const opens = text => { const t = String(text).trim(), m = OPENS.exec(t); return !!m && !MORE.test(t.slice(m[0].length)) }

// Does the sentence claim more than this call can have done? Claude sometimes writes it one call too early.
const flat = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
function early(text, name, args, result, only) {
  if (/open/.test(name) && !only) return 'this call only opened something, and more was asked for'
  if (name === 'act' && /\b(sent|posted|replied|messaged|delivered)\b/i.test(text) && !/\b(not|n[’']t|never|without)\b/i.test(text) && !result.sent) return 'the message cannot be seen to have gone out yet'
  const there = ` ${flat(JSON.stringify([args.steps, args.app, args.url, args.file, result]))} `
  for (const [, q] of text.matchAll(/[“"«]([^”"»]{2,80})[”"»]/g)) if (flat(q) && !there.includes(flat(q))) return `“${q}” has not been typed yet and is not to be seen`
  return null
}

// Claude at times writes “empty” in its own way: two quotes, a dash or the word itself. That is not something to show.
export const sentence = text => { const t = String(text ?? '').replace(/^["'”\s]*>\s*/, '').trim().replace(/^(["“'])([^"“”]*)["”']$/, '$2').trim(); return /[\p{L}\p{N}]/u.test(t) && !/^[(\[<]?(empty|none|null|n\/?a|no closing|undefined)[)\]>.]?$/i.test(t) ? t : '' }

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
  const soon = text && early(text, name, args, result, only); if (soon) return soon
  const lines = String(now.controls ?? '').split('\n'), told = result.now ? lines : lines.filter(l => /^· (alert|dialog)/i.test(l))        // of a page that was just opened, only what it says in front
  if (lines.some(l => /^· alertdialog/i.test(l)) || (told.length <= 60 && told.some(l => TROUBLE.test(l)))) return 'the result may show a problem'
  return null
}

// Claude is asked to answer with a dash then. If it says the same once more, that is not shown twice.
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const repeats = (words, closing) => { const a = plain(words), b = plain(closing); return !!b && (b.startsWith(a) || a === b) }
