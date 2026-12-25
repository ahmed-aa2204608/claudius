// What the person says about work in the background: handing something to a helper, and an order to one of them or to a schedule.
// These act at once, without Claude, so that the talk with Claudius itself goes on as if nothing had happened. Only what is
// clear is taken here. Everything else reaches Claude, which has tools for the same.
import { named, plainName } from './words.mjs'
import { siteOf } from './guard.mjs'

const POLITE = /^(?:(?:and|also|ok|okay|please|now|so|well|hey|yes|no|then)[\s,]+)+/i, ASK = /^(?:(?:can|could|would|will) you\s+(?:please\s+)?|(?:please|i want you to|i['’]?d like you to|let['’]?s)\s+)/i
const bare = text => String(named(text) ?? text ?? '').trim().replace(POLITE, '').replace(ASK, ''), tidy = text => bare(String(named(text) ?? text ?? '').replace(/\s+/g, ' '))
// Work that a helper can do: with websites, a search, and files. Not opening, playing or pressing something in front of the person.
const WORK = /^(?:find|search|look (?:up|for|into|at)|research|write|draft|collect|gather|compare|check|summari[sz]e|translate|read|go through|prepare|count|work out|put together|make (?:me )?(?:an? |the )?(?:\w+ )?(?:list|file|table|document|spreadsheet|summary|overview|report|note|presentation)|create (?:me )?(?:an? )?(?:\w+ )?(?:list|file|table|document|spreadsheet|summary|overview|report|presentation)|change (?:all|every|the \w+ in)|fix|proofread)\b/i
// “In the background” and “on the side” are also places in a picture, on a slide or in a form. The others only ever mean: beside this.
const PLACE = 'in the background|on the side', BESIDE = 'meanwhile|in the mean ?time|as a side job|with a helper'
const FRONT = new RegExp(`^(?:(${PLACE})|${BESIDE}|while (?:you|we|i)(?:['’]re| are|['’]m| am)? (?:at it|doing (?:that|this)|busy(?: with (?:that|this))?))\\b[\\s,:]*(.+)$`, 'i')
const GIVEN = /^(?:(?:have|let|get|tell|ask|use|start|send) (?:a|another|the other|one of the|your) helpers? (?:to )?|start a helper (?:that|who|which|for|on)\s+)(.+)$/i
const BACK = new RegExp(`^(.+?)[\\s,]+(?:(${PLACE})|${BESIDE})[\\s.!?]*$`, 'i')
// Any word of time sends it to Claude: at a time or again and again it is a schedule, and that needs a question first. Beginning
// at once would be wrong, and going to Claude with something that is no schedule costs only two seconds.
const NUMBER = '(?:\\d+|an?|half an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|sixty|ninety|a few|a couple of|some)', DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?', SPAN = '(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weekdays?|workdays?|weeks?|weekends?|months?|quarters?|years?|mornings?|afternoons?|evenings?|nights?|noons?)'
const TIMED = new RegExp([`\\b(?:every|each)\\s+(?:(?:other|single|second|third|fourth|few|couple of|${NUMBER})\\s+)?(?:${SPAN}|${DAY})\\b`, `\\b(?:once|twice|times)\\s+(?:an?|every|per|each)\\s+${SPAN}\\b`, `\\b(?:in|after|within)\\s+(?:about\\s+|around\\s+)?${NUMBER}\\s+${SPAN}\\b`, `\\b${DAY}\\b`, `\\b(?:this|next)\\s+${SPAN}\\b`,
  '\\b(?:tomorrow|tonight|later|midnight|hourly|daily|nightly|weekly|fortnightly|monthly|quarterly|yearly|annually|regularly|repeatedly|whenever|until|as soon as|from now on|again and again|half past|quarter (?:past|to)|keep (?:checking|watching|looking|an eye))\\b', '\\b(?:in a (?:while|bit|moment)|in the (?:morning|afternoon|evening))\\b',
  '(?<!\\blook(?:ing)? )\\bat (?:about |around |exactly |the latest )?(?:\\d|noon|lunch|night|half|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\\b)', "\\b\\d{1,2}(?:[:.]\\d\\d)? ?(?:am|pm|a\\.m|p\\.m|o['’]clock)\\b", '\\b(?:[01]?\\d|2[0-3]):[0-5]\\d\\b', '\\b(?:before|after|by) (?:lunch|dinner|breakfast|work|noon|the meeting|\\d)', '\\bon (?:the )?\\d'].join('|'), 'i')
// Words that name a file or a website to work with. And things that one sees in front of oneself.
const FILE = /(?:^|[\s"“'(])~?\/\S|\.(?:docx?|docm|xlsx?|xlsm|pptx?|pdf|csv|tsv|txt|md|rtf|pages|numbers|key)\b/i, EDIT = /^(?:fix|change|proofread)\b/i
const SEEN = /\b(?:colou?rs?|texts?|words?|titles?|headings?|captions?|labels?|pictures?|images?|photos?|box(?:es)?|check ?box(?:es)?|buttons?|slides?|logos?|shapes?|icons?|lines?|arrows?|layers?|columns?|windows?|tabs?|apps?|programs?|process(?:es)?|fields?|forms?|people|persons?|faces?|m[ae]n|wom[ae]n|dogs?|cats?|sky|walls?|objects?|notes?|comments?|panel|menu|sidebar|music|songs?|videos?)\b/i
// Is it surely work for a helper, although “in the background” may be a place? last: these words came at the end, where they mostly are one.
function apart(job, last) {
  if (FILE.test(job) || sites(job).length) return !(EDIT.test(job) && SEEN.test(job)); if (SEEN.test(job) || EDIT.test(job) || /^(?:count\b|write (?!an?\b|me\b))/i.test(job)) return false
  return !last || !/^(?:make|create|put together|prepare)\b/i.test(job) && !/^(?!look up|look into|search|research)\S+(?: (?:for|at|through|out))? (?:the|this|that|these|those|my|your|his|her|its|all|every|it|them)\b/i.test(job) && (!/^write\b/i.test(job) || /\b(?:report|summary|essay|letter|e-?mail|article|story|document|overview|poem|speech|proposal|plan|guide|review|file|paper|list)\b/i.test(job))
}
// “Meanwhile, find three quiet hotels”: the job, in the person's own words, or null.
export function sidework(text) {
  const all = tidy(text); if (!all || all.length > 6000) return null
  for (const re of [FRONT, GIVEN, BACK]) {
    const m = re.exec(all); if (!m) continue; const last = re === BACK, job = m[last || re === GIVEN ? 1 : 2].replace(POLITE, '').replace(ASK, '').trim(), place = re !== GIVEN && m[last ? 2 : 1]
    return WORK.test(job) && !TIMED.test(all) && job.split(' ').length > 2 && (re === GIVEN || (place ? apart(job, last) : !EDIT.test(job) || FILE.test(job))) ? job[0].toUpperCase() + job.slice(1) : null
  }
  return null
}
// A short name for a job, from its own words: “Find three quiet hotels in Lisbon and …” is “three quiet hotels in Lisbon”.
export function titled(task) {
  const s = tidy(task).split(/[.](?=\s|$)|[:;\n(“"]|,? (?:and|then|with|for me)\b|,/)[0].replace(/^(?:find|search(?: (?:on )?(?:the (?:web|internet|net)|online))?(?: for)?|look (?:up|for|into|at)|research|write|draft|collect|gather|check|make|create|prepare|put together|go through|read)(?: out| me)?\s+/i, '').replace(/^(?:an?|the|all|some|every)\s+/i, '').replace(/~?\/\S*\//g, '').trim()
  const words = (s || tidy(task) || 'Job').split(' ').slice(0, 6); while (words.length > 1 && /^(?:in|on|of|the|a|an|to|for|at|from|by)$/i.test(words.at(-1))) words.pop(); const t = words.join(' ').slice(0, 40).trim(); return t[0].toUpperCase() + t.slice(1)
}

// Names are compared by whole words, “hotel” like “hotels”. Parts of words do not count: “it” stands in “Digital news” and in “Site
// check”. In scripts that do not put spaces between words, a part has to do.
const FILL = /^(?:the|an?|my|your|ones?|for|about|with|of|in|on|to|up|and|or|it|its|this|that|these|those|so|now|then|again|please|helpers?|jobs?|schedules?|scheduled)$/, stem = w => w === 'news' || w.length < 4 ? w : w.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1')
const wordsOf = s => String(s ?? '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(x => x && !FILL.test(x)).map(stem), stands = (name, w) => /^[\p{Script=Latin}\p{M}\p{N}]+$/u.test(w) ? wordsOf(name).includes(w) : String(name).toLowerCase().includes(w)
export const shared = (text, name) => wordsOf(name).filter((w, i, l) => l.indexOf(w) === i && stands(text, w)).length
const whole = (name, said) => { const s = plainName(said), a = wordsOf(name), b = wordsOf(said); return !!s && (plainName(name) === s || a.length > 0 && a.join(' ') === b.join(' ')) }
// The one that is meant among several names: { one }, { several } when it could be more than one, or null.
export function meant(list, said) {
  if (!plainName(said)) return null; const same = list.filter(x => x.id === said || whole(x.name, said)); if (same.length === 1) return { one: same[0] }
  const w = wordsOf(said); if (!w.length) return null; const fit = same.length ? same : list.filter(x => w.every(y => stands(x.name, y))); return fit.length === 1 ? { one: fit[0] } : fit.length ? { several: fit } : null
}
const DOES = { stop: 'stop', cancel: 'stop', end: 'stop', kill: 'stop', abort: 'stop', quit: 'stop', pause: 'pause', hold: 'pause', resume: 'resume', continue: 'resume', unpause: 'resume', 'go on with': 'resume', 'carry on with': 'resume', restart: 'again', 'try again with': 'again', remove: 'remove', dismiss: 'remove' }
const VERB = Object.keys(DOES).join('|'), ALL = '(?:everything|all of (?:it|them)|it all|(?:all|both)(?: (?:of )?(?:the |my |your )?(?:jobs|helpers|tasks|work))?)', PLAN = { stop: 'pause', pause: 'pause', hold: 'pause', resume: 'resume', continue: 'resume', start: 'resume', 'switch on': 'resume', 'switch off': 'pause', delete: 'delete', remove: 'delete', cancel: 'delete', drop: 'delete', forget: 'delete', run: 'run', do: 'run' }
// An order to a helper or about a schedule: { do, of: 'jobs' | 'plans', who: id | 'all' | 'everything', text }, { ask } when it is not
// clear which one is meant, or null when it is about something else. jobs and plans: what there is, each with id and name.
export function order(text, { jobs = [], plans = [] } = {}) {
  const raw = tidy(text).replace(/[\s.!?]+$/, '').replace(/(?:,? (?:please|now|for me))+$/i, ''), t = raw.toLowerCase().replace(/[’]/g, "'"), open = jobs.filter(j => !j.over); let m
  if (!t || raw.length > 600) return null
  const which = (list, said, of, act, more = {}) => { const r = said ? meant(list, said) : list.length === 1 ? { one: list[0] } : list.length ? { several: list } : null; return !r ? null : r.one ? { do: act, of, who: r.one.id, ...more } : { ask: `Which one? ${r.several.slice(0, 4).map(x => `“${x.name}”`).join(', ')}.` } }
  if ((m = new RegExp(`^(${VERB}) ${ALL}$`).exec(t))) { const act = DOES[m[1]]; if (act === 'remove') return null; const helpers = /helpers/.test(t); return helpers && !open.length ? null : ['stop', 'pause', 'resume'].includes(act) ? { do: act, of: 'jobs', who: helpers ? 'all' : 'everything' } : null }
  if ((m = new RegExp(`^(${VERB}) (?:the |your |my )?helpers$`).exec(t)) && open.length && ['stop', 'pause', 'resume'].includes(DOES[m[1]])) return { do: DOES[m[1]], of: 'jobs', who: 'all' }
  // Schedules
  if (/^(?:what(?:'s| is| do i have| have i got| are)?|show(?: me)?|list|which|are there|do i have)\b.*\b(?:schedules?|scheduled|planned)\b/.test(t) && t.split(' ').length < 9) return { do: 'list', of: 'plans' }
  if (plans.length) {
    if ((m = /^(stop|pause|hold|resume|continue|start|switch on|switch off|delete|remove|cancel|drop|forget|run|do) (?:all (?:of )?)?(?:the |my |your )?(.*?) ?(schedules?|scheduled jobs?)$/.exec(t))) { const many = /s$/.test(m[3]) && !m[2]; return PLAN[m[1]] === 'run' && many ? null : many ? { do: PLAN[m[1]], of: 'plans', who: 'all' } : which(plans, m[2], 'plans', PLAN[m[1]]) }
    // “Do it” is a yes, “do the website” and “run the numbers” are work. Without the word schedule only “run” with the complete name begins one.
    if ((m = /^run (.+)$/.exec(t))) { const l = plans.filter(p => whole(p.name, m[1])); if (l.length) return which(l, l.length > 1 ? m[1] : '', 'plans', 'run') }
  }
  if (!jobs.length) return null
  if (/^(?:what(?:'s| is| are| do)?|how(?:'s| is| are| far)?|show(?: me)?|list|where)\b.*\bhelpers?\b/.test(t) && t.split(' ').length < 10) return { do: 'list', of: 'jobs' }
  // The lines stay as they are: what follows on further ones was often pasted, and names of files in it are not the person's words.
  if ((m = /^(?:tell|ask) (?:the |my |your )?(?:([^\n]+?) )?helpers? (?:to |that |about )?([^]+)$/i.exec(bare(text)))) return which(open, m[1], 'jobs', 'tell', { text: m[2][0].toUpperCase() + m[2].slice(1).replace(/[\s.!?]+$/, '') })
  if ((m = new RegExp(`^(${VERB}) (?:the |my |your |that )?(.*?) ?(helper|background job|job in the background)?$`).exec(t)) && (m[2] || m[3])) {
    const act = DOES[m[1]], list = act === 'again' || act === 'remove' ? jobs.filter(j => j.over) : act === 'resume' && !open.some(j => plainName(j.name) === plainName(m[2])) ? jobs : open
    // One that is over is only a card. “Remove Lisbon” and “continue with the hotels” are more likely about what is in front of the person.
    const over = l => m[3] ? l : l.filter(j => !j.over || whole(j.name, m[2])), r = m[3] || !/^(?:it|that|this|the video|video|music|playing.*)$/.test(m[2]) ? which(over(list), m[2], 'jobs', act) : null; return r?.do === 'resume' && jobs.find(j => j.id === r.who)?.over ? { ...r, do: 'again' } : r
  }
  return null
}

// The websites that the person names in their own words. A helper need not ask about those. What follows on further lines was
// often pasted, so it does not count, and neither do addresses of people and names of files. A site that they do not want is left
// out: “never open x.com”, “ignore x.com”, “x.com is not to be used”. In doubt one is left out as well, because then it is only asked about.
const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])', NOT = new RegExp(`${L}(?:not|never|none|nothing|nowhere|no(?!\\s*,)|avoid\\w*|ignor\\w+|except|excluding|exclude|without|skip\\w*|block\\w*|forbid\\w*|forbidden|banned|leave out|stay away|keep away|keep off|other than|rather than|instead of|apart from|anything but|cannot|nicht|nie|niemals|kein\\p{L}*|ohne|außer|jamais|sans|sauf|pas|nunca|sin|لا|ليس|بدون|إلا|ما عدا)${R}|n['’]t${R}`, 'iu'), AGAIN = /(?<!\banything )\bbut\b|,\s*(?:only|instead)\b/i
const AFTER = /^\S*\s*(?:(?:and|or) \S+\s+)?(?:(?:is|are|was|must|may|can|should|shall|will|has to|have to)\b[^,;]{0,60}?(?:\b(?:not|never|avoided|ignored|skipped|excluded|blocked|forbidden|banned|off[- ]limits|left out)\b|n['’]t\b)|(?:is|are|must|may|can|should|wo|ca)n['’]t\b)/i
const unwanted = (part, at, end) => { const before = part.slice(0, at), parts = before.split(AGAIN); return NOT.test(parts.at(-1)) || AFTER.test(part.slice(end)) }
export function sites(text) {
  const out = new Set(), no = new Set()
  for (const t of [text].flat()) for (const part of String(t ?? '').trim().split(/[\r\n\u2028\u2029]/)[0].slice(0, 2000).replace(/\b(e\.g|i\.e|etc|vs)\.(?=\s)/gi, '$1').split(/[.!?;](?=\s|$)/)) for (const m of part.matchAll(/\bhttps?:\/\/[^\s"'“”<>)]+|(?<![\w@./~-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?=\/|[\s,.;:!?)'”"]|$)(?!@)/gi)) {
    const [whole] = m; if (!/^https?:/i.test(whole) && /\.(?:pdf|docx?|docm|dotx|xlsx?|xlsm|pptx?|csv|tsv|txt|md|rtf|png|jpe?g|gif|heic|json|html?|mjs|js|py|zip|mp4|mov|pages|numbers|key)$/i.test(whole)) continue
    const s = siteOf(/^https?:/i.test(whole) ? whole.replace(/[.,;:!?]+$/, '') : `https://${whole}`); if (s) (unwanted(part, m.index, m.index + whole.length) ? no : out).add(s)
  }
  return [...out].filter(s => !no.has(s)).slice(0, 10)
}
