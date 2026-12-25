// What the other parts have to know about work in files (core/change.mjs): which tools do it, what a call did in a few words, why
// it did not work, and what else can be done then. The ledger of a job, its file and the log all speak about it with these
// words, and none of them ever gets a text, a number or a formula that stands in a file.
import { clip } from './pick.mjs'

export const inFile = name => /^(?:outline|change|make)_file$/.test(name)

// Numbers of paragraphs and slides, and cells: where something was done. The name of a sheet can be a word nobody is to see.
const place = v => { const s = (Array.isArray(v) ? v.join(', ') : String(v ?? '')).replace(/(?:'[^']*'|[^,!]*)!/g, ''); return s.length <= 60 && /^(?:[\d\s,.:$–-]|\b[A-Z]{1,3}(?=[\d$:\s,]|$)|\b(?:start|end|all)\b)+$/.test(s) && /[\dA-Z]|start|end|all/.test(s) ? s.trim() : '' }
function brief(s) {
  const does = String(s?.do ?? '').slice(0, 20), how = ['add', 'copy', 'move', 'remove', 'rename', 'insert', 'clear', 'off'].find(k => s?.[k] !== undefined && s[k] !== false)
  if (does === 'pronouns') return `pronouns ${[s.from, s.to].map(w => /^\p{L}{1,8}$/u.test(w ?? '') ? w : '…').join(' to ')}`
  const n = how && ['copy', 'move', 'remove'].includes(how) && does === 'slide' ? place(s[how]) : '', at = place(s?.at ?? s?.slide ?? s?.where), after = place(s?.after)
  return [does, how, n, at && at !== n && at, after && `after ${after}`].filter(Boolean).join(' ')
}
// What a call was about: { what, place }.
export function told(name, args = {}, result = {}) {
  const steps = Array.isArray(args.steps) ? args.steps : [], file = clip(name === 'make_file' ? result.name ?? args.name : result.file ?? args.file, 80) || 'a file'
  const what = name === 'make_file' ? 'make a new file' : name === 'outline_file' ? `look at its parts${place(args.at) ? ` ${place(args.at)}` : ''}` : args.undo ? 'bring the old version back' : `${args.try ? 'only try: ' : ''}${steps.slice(0, 6).map(brief).join(', ')}${steps.length > 6 ? ` and ${steps.length - 6} more` : ''}${args.copy ? ', in a copy' : ''}`
  return { what: clip(what, 240) || 'change', place: file }
}
// How much was done, for the check at the end of a turn. Only what comes before the examples.
export const amount = r => clip([...(Array.isArray(r.did) ? r.did : []).slice(0, 10).map(d => clip(String(d).split(/, such as |: “/)[0], 90)), r.left_on_purpose && `${r.left_on_purpose.places?.length ?? 'some'} places left on purpose, as is right`, r.not_decided && `${r.not_decided.places?.length ?? 'some'} places not decided`].filter(Boolean).join('; '), 700)

// Why it did not work. The first that fits counts.
const WHY = [
  ['private', /(?:is|are) protected against|file is locked|(?:macOS|Windows) does not let/i],        // only their own hand can change that
  ['closed', /stays closed|has not given you|cannot be read: |is not made: |protected with a password|not given to you by the user|did not speak of a document/i],        // a rule, or their own lock: nobody looks for a way around it
  ['away', /open on another computer/i], ['open', /” is open in /i], ['signed', /is signed/i],
  ['again', /in the meantime|Claude could not|took too long|did not answer|could not be seen/i],
  ['app', /\bin (?:the|its) app\b|work in the app|\bin (?:Excel|Word|PowerPoint)(?: itself)?\b/i]
]
export const whyNot = text => WHY.find(([, re]) => re.test(text))?.[0] ?? 'step'
export const SAID = { closed: 'it stays closed', private: 'only for the user', away: 'open on another computer', open: 'open in a program', signed: 'it is signed', again: 'it broke off', app: 'only the app can do it', step: 'the step did not fit' }
const LOOK = 'outline_file, for the numbers and names as they are now', SMALL = 'fewer steps in one call', OTHER = 'another kind of step that leads to the same'
export const ways = why => ({
  open: [`what the answer said: close its window with ${process.platform === 'win32' ? 'Ctrl' : 'Cmd'}+W, save there only if it asks, and send the same call again`, 'copy: true, which leaves the open one alone'], signed: ['copy: true'], again: ['the same call once more', LOOK, SMALL], app: ['this one step in the app itself, and the others with change_file after its window is closed', OTHER]
})[why] ?? [LOOK, OTHER, SMALL, 'the app itself, closed again afterwards']

// A sentence of the tools without what it quotes from the file: names of columns and sheets, words, values, formulas. The name of
// a sheet has up to 31 signs and no quotation marks around it, so rather a word too much goes than half a name stays.
export const bare = text => String(text).replace(/[“"][^”"]*[”"]/g, '“…”').replace(/\((?!\w+\))[^)]*\)?/g, '(…)').replace(/[^“”!]{1,33}!(?=\$?[A-Z]{1,3}\$?\d)/g, ' …!').replace(/No row has .*? in that column/, 'No row has that in that column').replace(/: [^]*$/, ': …')
