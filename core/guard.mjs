// Safety rules. They run in code on every action, whatever the model decides.

const BLOCKED = [
  [/1password|bitwarden|lastpass|dashlane|keepass|enpass|nordpass|protonpass|proton\.pass|keychain|com\.apple\.passwords/i, 'it holds passwords'],
  [/com\.apple\.(systempreferences|systemsettings|securityagent|localauthentication)|system settings/i, 'it can change security settings'],
  [/usernotificationcenter|coreservicesuiagent|universalaccessauthwarn|\btccd\b|loginwindow/i, 'macOS itself is asking the user something there'],
  [/com\.apple\.terminal|iterm|warp|ghostty|alacritty|kitty|wezterm|hyper\.is|com\.microsoft\.vscode|\bcursor\b|jetbrains|xcode|script ?editor|automator|shortcuts/i, 'it can run commands'],
  [/anthropic|claude|claudius|quickhand|trycua/i, 'it could approve its own requests there'],
  [/safari|chrome|chromium|firefox|microsoft\.edge|brave|\bopera\b|vivaldi|company\.thebrowser|duckduckgo|tor browser/i, 'the web tools have their own browser for websites'],
  [/\b(bank|banking|wallet|coinbase|binance|kraken|metamask|ledger live|trezor|revolut|paypal|robinhood|etoro|trading ?212|tradingview|metatrader|interactive ?brokers)\b/i, 'it handles money']
]
// The user's own browser may be watched after they say yes, never used.
export const watchOnly = app => blockedReason(app) === 'the web tools have their own browser for websites'
// Where not even a picture is taken when the user points at something.
export const unseen = app => /passwords|money|asking the user/.test(blockedReason(app) ?? '')
export function blockedReason(app) {
  const id = `${app.bundle_id ?? ''} ${app.name ?? ''}`
  return BLOCKED.find(([re]) => re.test(id))?.[1] ?? null
}

const RISKY = /\b(send|reply all|submit|post|publish|share|tweet|pay|buy|purchase|check ?out|place order|order now|book now|subscribe|donate|transfer|delete|erase|remove|trash|empty|discard|don['’]?t save|revert|overwrite|replace|reset|format|uninstall|install|sign|agree|accept|authori[sz]e|allow|grant|unsubscribe|leave|block|quit|shut ?down|restart|log ?out|sign ?out)\b/i
const MESSAGING = /mail|outlook|messages|mobilesms|whatsapp|telegram|slack|mattermost|rocket\.?chat|teams|discord|signal|messenger|zoom|facetime|spark|thunderbird|webex/i
const MODS = { command: 'cmd', control: 'ctrl', option: 'alt' }
const chord = keys => keys.map(k => MODS[k.toLowerCase()] ?? k.toLowerCase())

// Apps in which Return sends something to someone.
export const messages = app => MESSAGING.test(`${app.bundle_id ?? ''} ${app.name ?? ''}`)

// Names that only nearly match are never enough for one of these.
export const risky = label => RISKY.test(label ?? '')

// Returns a short description of what needs the user's yes, or null.
export function needsYes(step, label, app, view = { text: '', dialog: false }) {
  const messaging = messages(app)
  if (step.risky) return step.risky
  if (step.do === 'click' && RISKY.test(label ?? '')) return `Press “${label}”`
  // A plain OK can mean anything, so read what is around it.
  if (step.do === 'click' && /^(ok|okay|yes|continue|confirm|proceed|done|next)$/i.test((label ?? '').trim()) && RISKY.test(view.text)) return `Press “${label}” (“${view.text.match(RISKY)[0]}” is mentioned in this window)`
  if (step.do === 'click' && !label && messaging) return 'Press a button that has no name'
  if (step.do === 'drag' && RISKY.test(step.dropOn ?? '')) return `Drag “${label || 'this'}” to “${step.dropOn}”`
  if (step.do === 'click_at') return messaging ? 'Click a spot on the screen it cannot name' : null
  if (step.do === 'menu') { const hit = step.path?.find(p => RISKY.test(p)); if (hit) return `Choose “${step.path.join(' › ')}”` }
  if (step.do === 'key') {
    const k = chord(step.keys ?? []), main = k.at(-1), cmd = k.includes('cmd')
    if (messaging && ['return', 'enter'].includes(main)) return 'Press Return, which may send the message'
    if (messaging && cmd && k.includes('shift') && main === 'd') return 'Send the message'
    if (['return', 'enter', 'space'].includes(main) && view.dialog && RISKY.test(view.text)) return 'Confirm this dialog with the keyboard'
    if (cmd && ['delete', 'backspace'].includes(main)) return 'Delete with the keyboard'
    if (cmd && ['q', 'w'].includes(main)) return main === 'q' ? `Quit ${app.name}` : null
  }
  if (step.do === 'type' && messaging && /[\r\n]/.test(step.text ?? '')) return 'Type a message with a line break, which may send it'
  return null
}

export const isSecret = el => /secure|password|passcode/i.test(`${el?.role ?? ''} ${el?.subrole ?? ''} ${el?.label ?? ''}`)

// Websites -----------------------------------------------------------------
const SITES = [
  [/(^|\.)(1password|bitwarden|lastpass|dashlane|keepersecurity|nordpass)\.|^passwords?\.|^pass\.proton\.me$/, 'it holds passwords'],
  [/bank|(^|\.)(paypal|venmo|wise|revolut|stripe|coinbase|binance|kraken|robinhood|etoro|schwab|fidelity|vanguard|chase|wellsfargo|hsbc|barclays|citi|citibank|americanexpress|westernunion|cash|tradingview|metamask|plaid|payoneer|qnb|cbq|qib|sc)\.(com|co|net|org|app|io|me|uk|qa|eu|us)/, 'it handles money'],
  [/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/, 'it could approve its own requests there'],
  [/^(myaccount\.google\.com|account\.apple\.com|appleid\.apple\.com|account\.microsoft\.com|mysignins\.microsoft\.com|accountscenter\.\w+\.com)$/, 'it controls account security'],
  [/^(chromewebstore\.google\.com|chrome\.google\.com)$/, 'it installs browser add-ons'],
  [/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/, 'it is a device on your network']
]
export function siteOf(address) {
  let u; try { u = new URL(address) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null
  return u.host.toLowerCase().replace(/^www\./, '').replace(/\.(?=$|:)/, '')
}
// In the person's own Chrome these pages could sign Claudius in, or change who has access.
const IDENTITY = /^(accounts\.google\.com|admin\.google\.com|login\.microsoftonline\.com|login\.live\.com|(entra|portal|admin)\.(microsoft|azure)\.com|([\w-]+\.)*console\.aws\.amazon\.com|.+\.(okta|onelogin|auth0|jamfcloud)\.com)$/
export function blockedSite(address, ownPort, own = false) {
  const site = siteOf(address)
  if (!site) return 'only ordinary web addresses can be opened'
  if (/^(localhost|127\.\d+\.\d+\.\d+|[\w.-]+\.localhost)(:|$)/.test(site) && ownPort && site.endsWith(`:${ownPort}`)) return 'it could approve its own requests there'
  return SITES.find(([re]) => re.test(site.replace(/:\d+$/, '')))?.[1] ?? (own && IDENTITY.test(site) ? 'it controls sign-ins' : null)
}

const WEB_RISKY = /\b(sign ?up|register|create (an )?account|apply|book|reserve|confirm|comment|reply|follow|unfollow|like|vote|upload|invite|download|export|save changes|connect|add (friend|card|payment))\b/i
const FILE = /\.(dmg|pkg|exe|msi|zip|rar|7z|tar|gz|iso|app|apk|deb|rpm|jar|bat|cmd|ps1|sh|scr|vbs|docm|xlsm)([?#]|$)/i
// Extra care where the person is signed in: these change something in their name.
const AS_YOU = /\b(save|update|merge|approve|reject|decline|deploy|archive|sign ?out|log ?out|turn (on|off)|enable|disable|invite|rsvp|schedule|react|change|create|edit)\b/i
// facts: what the page itself says about the control (a form it submits, where a link goes).
export function needsYesOnWeb(step, label, site, view, facts = {}) {
  const asked = needsYes(step, label, { name: site, bundle_id: site }, view)
  if (asked) return asked
  if (step.do === 'click' && facts.url && FILE.test(facts.url)) return `Download from “${label || 'this link'}”`
  if (step.do === 'click' && WEB_RISKY.test(label) && !['link', 'textbox', 'searchbox', 'combobox'].includes(facts.role)) return `Press “${label}”`
  if (step.do === 'click' && facts.submits) return `Submit this form with “${label || 'a button without a name'}”`
  if (step.do === 'key' && /^(return|enter)$/i.test(step.keys?.at(-1) ?? '') && facts.submits) return `Submit this form${facts.submitLabel ? ` (“${facts.submitLabel}”)` : ''}`
  if (facts.signedIn && step.do === 'click' && AS_YOU.test(label) && !['link', 'textbox', 'searchbox', 'combobox', 'tab'].includes(facts.role)) return `Press “${label}”`
  if (facts.signedIn && step.do === 'key' && facts.long && /^(return|enter)$/i.test(step.keys?.at(-1) ?? '')) return 'Press Return, which may send or post this'
  if (step.do === 'dialog') return step.accept && facts.kind !== 'alert' ? 'Say OK to the message on this page' : null
  return null
}

// Things only the person should fill in.
export function privateField({ type = '', autocomplete = '', name = '', label = '' }) {
  if (/password/i.test(type) || /password/i.test(autocomplete)) return 'a password field'
  if (/\bcc-|one-time-code/i.test(autocomplete)) return /cc-/i.test(autocomplete) ? 'a payment card field' : 'a one-time code field'
  const t = `${name} ${label}`
  if (/pass(word|code|phrase)|\bpin\b/i.test(t)) return 'a password field'
  if (/card.?(number|no\b)|\bcvv|\bcvc|security code|\biban\b|account number|routing number|sort code/i.test(t)) return 'a payment field'
  if (/one.?time|\botp\b|verification code|2fa|authenticat(or|ion) code/i.test(t)) return 'a one-time code field'
  if (/passport|national id|social security|\bssn\b|\bqid\b|id number/i.test(t)) return 'an identity number field'
  return null
}
