// Is there a check on this page that asks whether somebody is a robot? Claudius never answers one. But many ordinary pages only
// say that such a check watches over them (“This site is protected by reCAPTCHA …”), explain one, or have a link to it, and there
// everything goes on as usual. So the bare word counts for nothing: what counts is a control that is the check, or words that ask
// the person to pass it.
export const REFUSED = 'That is a robot check. Claudius never answers one, only the user may. Go around it: the lists and menus of this site, or another site.'

// The words on the control itself.
const SELF = /\b(?:not a (?:ro)?bot|kein (?:ro)?bot(?:er)?|pas un robot|no soy un robot|non sono un robot|não sou um robô)\b|لست (?:روبوت|برنامج)|\bi(?: am|['’]m) (?:a )?human\b|\b(?:verify|confirm|prove)\b.{0,20}\bhuman\b|\bpress (?:and|&|\+) hold\b|\bhold to (?:confirm|verify)\b|не робот|ロボットではありません|我不是机器人/i
const WORD = /captcha|turnstile/i, ABOUT = /^\W*(?:what|why|how|about|learn|more|read|help|who|when)\b|\b(?:protected by|privacy|terms|policy|explained|settings|plug-?in|docs|documentation|pricing)\b/i
// name: what a control is called. role: what it is, if that is known. A link with only the word in it leads to an explanation.
export const robotName = (name, role = '') => { const n = String(name ?? ''); return SELF.test(n) && !ABOUT.test(n) || WORD.test(n) && !ABOUT.test(n) && !['link', 'heading'].includes(role) }
// An embedded part of a page that belongs to a maker of such checks. frame: its address, title and name.
export const robotFrame = f => !!f && /recaptcha|hcaptcha|captcha|challenges\.cloudflare|turnstile|arkoselabs|funcaptcha|perimeterx|px-cdn|datadome/i.test([f.src, f.title, f.name].join(' '))

const PUZZLE = String.raw`\b(?:select|click|tap|choose|pick) (?:on )?(?:all|each|every)(?: of)?(?: the)? (?:squares?|images?|pictures?|tiles?|boxes)\b[^.!?\n]{0,12}\b(?:with|contain\w*|show\w*|match\w*|that|where)\b`
// Words that ask somebody to pass it now.
const ASKS = new RegExp([
  String.raw`\b(?:verify|verifying|confirm|prove|make sure|check(?:ing)? (?:if|that|whether)|show us|ensure)\b[^.!?\n]{0,30}\b(?:you|you['’]re|this)\b[^.!?\n]{0,20}\b(?:human|not a (?:ro)?bot)\b`, String.raw`\bunusual traffic\b`, String.raw`\bare you (?:a )?(?:human|(?:ro)?bot)\b`,
  String.raw`\b(?:made|done|sent) by a human\b`, PUZZLE, String.raw`\bpress (?:and|&|\+) hold\b`,
  String.raw`\b(?:complete|solve|pass|answer|finish) (?:the|this) (?:re|h)?captcha\b`, String.raw`\bsecurity check to (?:access|continue|proceed)\b`,
  String.raw`\b(?:bestätigen|beweisen)\b[^.!?\n]{0,40}\b(?:mensch|kein roboter)\b`, String.raw`\bvous n['’]êtes pas un robot\b`, String.raw`\bno eres un robot\b`, 'أنك (?:لست|إنسان)'
].join('|'), 'i')
const LETTERS = /\b(?:type|enter|write|copy) (?:in )?(?:the )?(?:characters?|letters?|words?|digits?|numbers?|text|code)\b[^.!?\n]{0,30}\b(?:in|from|on)\b[^.!?\n]{0,12}\b(?:image|picture)\b|\b(?:type|enter) (?:the|this) (?:re|h)?captcha\b/i
const PICTURES = new RegExp(PUZZLE, 'i')
const LINE = /^(\d+) (\S+) "([^"]*)"/

// What a reading of a page or window shows. part: it is only a bit of it, such as what is new.
// Gives null, or { wall, letters, pictures }. wall: the check stands in the way of everything, so presses at a point and the keys
// that press something could answer it as well. Otherwise it is one control of an ordinary page, such as a form.
export function robotIn(at, { find = false } = {}) {
  const lines = String(at?.controls ?? '').split('\n'), items = lines.map(l => LINE.exec(l)).filter(Boolean), box = items.some(([, , role, name]) => robotName(name, role))
  // Text of the page, without its links and buttons. Long pages speak about such checks, short ones are one.
  const text = [at?.page ?? at?.window ?? '', ...lines.filter(l => !/^\d/.test(l)), at?.text ?? '', at?.popup ?? ''].join('\n'), front = `${at?.popup ?? ''}\n${lines.filter(l => /^· (?:alert)?dialog\b/.test(l)).join('\n')}`
  const letters = LETTERS.test(text), asks = ASKS.test(text) || letters, bare = SELF.test(text), others = items.filter(([, , role, name]) => role !== 'heading' && !robotName(name, role)).length
  if (!box && (find || !(asks || bare))) return null
  const short = text.length < 1500 && others <= 25, wall = ASKS.test(front) || LETTERS.test(front) || asks && short || (box || bare) && text.length < 1500 && others <= 2
  return box || wall ? { wall, letters: wall && letters, pictures: wall && PICTURES.test(text) } : null
}
