// When Claude cannot answer: what is wrong, and what the person can do about it, in one plain sentence.
// Claude Code gives the reason in the end result of a turn, and while it is still trying, in its api_retry messages.
import { when } from './words.mjs'

const SAY = {
  offline: 'There is no connection to Claude. Check your internet, then press “Try again”.',
  signin: `Claude Code is signed out. Open ${process.platform === 'win32' ? 'PowerShell' : 'Terminal'}, type claude, sign in with /login, then press “Try again”.`,
  credit: 'Your Claude account has no credit left. Add some there, then press “Try again”.',
  busy: 'Claude has too much to do right now. Wait a minute, then press “Try again”.',
  other: 'Claude broke off in the middle. Press “Try again” to go on.'
}
export function kindOf({ status = null, error = '', code = '', text = '' } = {}) {
  const all = `${error} ${code} ${text}`
  if (status === 429 || /rate_limit|(?:usage|session|weekly|5-hour) limit|hit your .{0,20}limit|limit (?:is )?reached/i.test(all)) return 'limit'
  if (status === 401 || /authentication_(?:failed|error)|no_credential|not logged in|run \/login|oauth token|invalid api key/i.test(all)) return 'signin'
  if (/billing_error|credit balance/i.test(all)) return 'credit'
  if (/connection_failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|can[’']t reach|connection (?:error|refused)|unable to connect|fetch failed/i.test(all)) return 'offline'
  if (status >= 500 || /overloaded|server_error/i.test(all)) return 'busy'
  return 'other'
}
// The end of a turn that went wrong. resets: when the limit opens again, in seconds, if that is known.
export function trouble(m, { resets = null } = {}) {
  const kind = kindOf({ status: m.api_error_status, error: m.api_error_type, code: m.api_error, text: m.result }); return { kind, say: sayOf(kind, resets) }
}
export const sayOf = (kind, resets = null) => kind !== 'limit' ? SAY[kind] : resets && resets * 1000 > Date.now() ? `Your Claude limit is used up. It opens again ${when(resets)}. Press “Try again” then.` : 'Your Claude limit is used up for now. Wait a while, then press “Try again”.'
// Claude Code tries again by itself, up to three minutes long. The person should not look at a silent bar for that time.
// A missing connection has no status there. Gives what to tell them, and whether waiting any longer is of no use.
export function trying({ attempt, error_status: status, error }) {
  if (attempt < 3) return null; const kind = status === null || status === undefined ? 'offline' : kindOf({ status, error })
  return { kind, hopeless: kind === 'signin' && attempt >= 4, say: { offline: 'There is no connection to Claude. Check your internet. I keep trying.', busy: 'Claude has too much to do right now. I keep trying.', limit: 'Claude takes no more requests for the moment. I keep trying.' }[kind] ?? null }
}
