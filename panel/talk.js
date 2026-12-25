// Short words that mean the same to the bar and to the service, in English and Arabic: yes, no, stop. And how dictated words are
// put between those that are there already. The page and the service both read this file, so that they never differ.

// Letters without their signs: “توقّف” and “توقف”, “أجل” and “اجل” are the same word.
export const letters = t => String(t ?? '').normalize('NFKD').replace(/[\p{M}\p{Cf}ـ]/gu, '')
const whole = t => letters(t).replace(/’/g, "'").replace(/[.!؟?،,]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/ (?:please|من فضلك|لو سمحت)$/, '')
export const isYes = t => /^(?:yes|yeah|yep|ok|okay|sure|go ahead|do it|allow|allow it|نعم|اجل|ايوه|ايوا|موافق|موافقة|حسنا|اسمح|اسمح به|افعلها|افعل ذلك)$/.test(whole(t))
export const isNo = t => /^(?:no|nope|don't|do not|no thanks|no thank you|don't allow|don't allow it|لا|كلا|لا شكرا|لا تفعل|لا تفعلها|لا تسمح|لا ترسل|لا ترسلها|غير موافق|لست موافقا)$/.test(whole(t))
export const isStop = t => /^(?:stop|توقف|توقفي|قف|قفي|اوقف|اوقفها|اوقفه)$/.test(whole(t))

// Recognition begins every sentence with a capital and ends it with a full stop. In the middle of a sentence neither is right.
// Only words that are surely no name lose their capital: “Anna” stays, and so do “May” and “Will”.
const PLAIN = new Set(`a an the this that these those there here and or but so because if when while where who what which how why as than then also too
at by for from in into of off on onto out over to until up with without about after before between during since under
he she it we you they his her its our your their my me him them us he's she's it's we're you're they're that's there's we'll you'll they'll we've you've they've
is are was were be been am do does did don't doesn't didn't has have had can can't could won't would should must might not no yes maybe
all any both each every few many more most much some such one two three four five six seven eight nine ten
just only again always never now soon still already very really quite please thanks today tomorrow yesterday tonight
let make take give go come get put see look ask tell send call bring keep open close write read say think`.split(/\s+/))
const CLOSERS = /["'”’»)\]]+$/, wide = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/        // Chinese, Japanese and Thai are written without spaces
// before, after: what stands on both sides of the cursor. Where nobody knows it, they are empty. cut: spaces and new lines at the
// end of before cannot be seen. A comma is then mostly the end of a greeting, with a new line after it.
export function fits(text, before = '', after = '', { cut = false } = {}) {
  const line = before.split(/[\n\r\u2028\u2029]/).at(-1), end = line.trimEnd().replace(CLOSERS, '').at(-1) ?? '', inside = (cut ? /[\p{L}\p{N}]/u : /[\p{L}\p{N},;]/u).test(end) || end === '-' || end === '–' || end === '—'
  if (inside) text = text.replace(/^\p{Lu}[\p{Ll}'’]*(?!['’\p{L}\p{N}])/u, w => PLAIN.has(w.toLowerCase().replace(/’/g, "'")) ? w[0].toLowerCase() + w.slice(1) : w)
  if (/^[ \t]*\p{Ll}/u.test(after)) text = text.replace(/(?<=[\p{L}\p{N}])\.$/u, '')        // the sentence goes on after it
  const last = before.at(-1) ?? '', space = last && !/[\s([{“„«‘/@#\u00bf\u00a1]/.test(last) && !/["']/.test(last) && !(wide.test(last) && wide.test(text[0] ?? '')) && !/^[\s.,;:!?)\]}،؛؟]/.test(text)
  return `${space ? ' ' : ''}${text}${/^[\p{L}\p{N}]/u.test(after) && !wide.test(after[0]) ? ' ' : ''}`
}
