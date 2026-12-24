// Pictures go to Claude as pictures. One that slips through as text is hundreds of pages of letters, fills the
// conversation, and Claude Code then stops for 12 to 14 seconds to shorten it. So they are taken out here, wherever they sit.
const MOST = 60000
export function lift(result) {
  const pictures = []
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk).filter(x => x !== undefined)
    if (typeof v === 'string') return v.length > 2000 && /^[A-Za-z0-9+/=]+$/.test(v) ? '(left out)' : v
    if (!v || typeof v !== 'object') return v
    if (typeof v.data === 'string' && v.mimeType) { pictures.push(v); return undefined }
    const o = {}
    for (const [k, x] of Object.entries(v)) { const y = walk(x); if (y !== undefined && !(Array.isArray(y) && Array.isArray(x) && x.length && !y.length)) o[k] = y }
    return o
  }
  const { controls, now, ...rest } = walk(result ?? {}), { controls: after, ...nowRest } = now ?? {}, list = controls ?? after
  let text = JSON.stringify(now ? { ...rest, now: nowRest } : rest) + (list ? `\n${list}` : ''); if (text.length > MOST) text = `${text.slice(0, MOST)}\n(The rest was too long. Use find.)`
  return [{ type: 'text', text }, ...pictures.flatMap(p => [...(p.label ? [{ type: 'text', text: p.label }] : []), { type: 'image', data: p.data, mimeType: p.mimeType }])]
}
