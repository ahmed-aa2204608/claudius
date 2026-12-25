// What a hand can do besides pressing: keys held during a press, strokes through many points, turning the wheel, hunting through
// a long list. Here is what these have in common on websites: how a step is written, and the small functions that run in the page.
import { plainKeys } from './guard.mjs'

// Steps that press something, and those that write into something.
export const CLICKS = new Set(['click', 'click_at', 'double_click', 'right_click']), WRITES = new Set(['type', 'set'])
const POINTS = new Set([...CLICKS, 'hover', 'drag', 'scroll']), HELD = { shift: 'shift', cmd: 'cmd', command: 'cmd', meta: 'cmd', alt: 'alt', option: 'alt', opt: 'alt', ctrl: 'ctrl', control: 'ctrl' }
export const BITS = { alt: 1, ctrl: 2, cmd: 4, shift: 8 }, bits = held => (held ?? []).reduce((n, k) => n | BITS[k], 0)
const pair = p => { const [x, y] = Array.isArray(p) ? p : [p?.x, p?.y]; return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null }

// Brings a step into one form: a point given as from, to or path, keys to hold given as with or, by habit, as keys. Gives { wrong }
// for what cannot be meant, so that nothing is left out without a word.
export function tame(step) {
  const s = { ...step }, no = wrong => ({ wrong })
  if (s.do === 'key') s.keys = plainKeys(s.keys)
  let held = s.with === undefined ? [] : [s.with].flat().flatMap(k => String(k).split('+')).map(k => k.trim().toLowerCase()).filter(Boolean)
  if (POINTS.has(s.do) && s.keys?.length) { held = [...held, ...plainKeys(s.keys).map(k => k.toLowerCase())]; delete s.keys }
  const odd = held.find(k => !HELD[k]); if (odd) return no(`“${odd}” cannot be held during a step. with takes shift, cmd, alt and ctrl.`)
  s.with = [...new Set(held.map(k => HELD[k]))]; if (s.with.length && !POINTS.has(s.do)) return no(s.do === 'key' ? 'Put all keys of a shortcut into keys, such as ["cmd","a"].' : `with works for click, double_click, right_click, hover, drag and scroll, not for ${s.do}.`)
  if (s.do === 'key' && s.keys.length && s.keys.every(k => HELD[k.toLowerCase()])) return no(`${s.keys.join(' + ')} alone does nothing here. To hold it while something is pressed or dragged, give that step with: ${JSON.stringify(s.keys.map(k => HELD[k.toLowerCase()]))}.`)
  if (s.do === 'choose' && s.name && s.on === undefined && !String(s.text ?? '').trim()) { s.text = s.name; delete s.name }        // only the option was given
  if (s.do === 'drag') {
    for (const [k, x, y] of [['from', 'x', 'y'], ['to', 'x2', 'y2']]) { const p = typeof s[k] === 'object' && s[k] ? pair(s[k]) : null; if (p) { [s[x], s[y]] = p; delete s[k] } else if (typeof s[k] === 'object') return no(`${k} is a name or a point [x, y].`) }
    if (s.from) { s.name ??= s.from; delete s.from }
    if (s.path !== undefined) {
      const l = Array.isArray(s.path) ? s.path.map(pair) : [], bad = l.findIndex(p => !p); if (bad >= 0) return no(`Point ${bad + 1} of the path is not [x, y].`)
      if (l.length < 2 || l.length > 400) return no('A path needs 2 to 400 points.')
      Object.assign(s, { path: l, x: l[0][0], y: l[0][1], x2: l.at(-1)[0], y2: l.at(-1)[1] }); delete s.name; delete s.on; delete s.to
    } else if (s.smooth) return no('smooth needs a path.')
  }
  const at = Number.isFinite(s.x) && Number.isFinite(s.y), named = !!s.name || s.on !== undefined
  if (s.do === 'click' && at && !named) s.do = 'click_at'
  if (s.do === 'click_at' && named && !at) s.do = 'click'
  if (s.button && !['left', 'middle', 'right'].includes(s.button)) return no('button is left, middle or right.')
  if (s.button === 'right' && ['click', 'click_at'].includes(s.do)) s.do = 'right_click'
  if (s.button === 'middle' && !['click', 'click_at', 'drag'].includes(s.do)) return no(`The middle button works for click and drag, not for ${s.do}.`)
  return { step: s }
}
// Does this step go to a point instead of a name?
export const pointed = s => Number.isFinite(s.x) && Number.isFinite(s.y)

// The way of a stroke through its points, close enough together that no program sees corners. smooth: one curve through all of
// them (Catmull-Rom), and a round one where it ends where it began.
export function way(points, { smooth = false, gap = smooth ? 7 : 12, most = 260 } = {}) {
  const p = points.filter((a, i) => !i || Math.hypot(a[0] - points[i - 1][0], a[1] - points[i - 1][1]) > 0.5); if (p.length < 2) return points.slice(0, 2)
  const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), long = p.slice(1).reduce((n, b, i) => n + far(p[i], b), 0), round = smooth && p.length > 3 && far(p[0], p.at(-1)) < long * 0.04, g = Math.max(gap, long / most), out = [p[0]]
  const at = i => round ? p[(i + p.length - 1) % (p.length - 1)] : p[i] ?? (i < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : [2 * p.at(-1)[0] - p.at(-2)[0], 2 * p.at(-1)[1] - p.at(-2)[1]])
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), p[i], p[i + 1], at(i + 2)], n = Math.max(1, Math.ceil(far(b, c) / g))
    for (let k = 1; k <= n; k++) { const t = k / n; out.push(smooth && k < n ? [0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)) : [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t]) }
  }
  return out
}

// A date or a time in the form a field of that kind takes, or the text as it is.
export function dated(type, text) {
  const t = String(text).trim(), two = n => String(n).padStart(2, '0'); if (type === 'time') { const m = /^(\d{1,2})(?::(\d\d))?\s*(am|pm)?$/i.exec(t); return m ? `${two(m[3] ? Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0) : m[1])}:${m[2] ?? '00'}` : t }
  if (!/^(date|month|datetime-local)$/.test(type) || /^\d{4}-\d\d/.test(t) || !/[a-z]{3}/i.test(t) || !/\d{4}/.test(t)) return t        // 3/4/2027 can mean two days, so it is not guessed
  const d = new Date(t.replace(/(\d)(st|nd|rd|th)\b/i, '$1')); if (isNaN(d)) return t; const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; return type === 'date' ? day : type === 'month' ? day.slice(0, 7) : `${day}T${two(d.getHours())}:${two(d.getMinutes())}`
}
// The day that these words name, as [year, month, day], if they name a whole one.
const DATE_WORDS = /\b(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b|\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b|\d+(st|nd|rd|th)?|\b(of|the)\b|[\s,.\/-]/gi
export const dayOf = text => { if (String(text ?? '').replace(DATE_WORDS, '') || (String(text).match(/\d+/g) ?? []).length < 2) return null; const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(dated('date', String(text).replace(/\b(of|the)\b/gi, ' '))); return m ? m.slice(1).map(Number) : null }
export const number = text => { const m = /-?\d[\d,\u00a0 ]*(?:\.\d+)?/.exec(String(text)); return m ? Number(m[0].replace(/[,\u00a0 ]/g, '')) : NaN }

// Runs in the page ----------------------------------------------------------
const UP = "n=>n.assignedSlot||n.parentElement||(n.getRootNode()||{}).host", DEEP = '(x,y)=>{let e=document.elementFromPoint(x,y);for(let i=0;i<8&&e&&e.shadowRoot;i++){const n=e.shadowRoot.elementFromPoint(x,y);if(!n||n===e)break;e=n}return e}'
// Everything on the page, also inside its own components. And does this scroll from the right?
const EVERY = "(()=>{const l=[],walk=r=>{for(const e of r.querySelectorAll('*')){l.push(e);if(e.shadowRoot)walk(e.shadowRoot)}};walk(document);return l})()"
const RTL = "(e=>[e,...(e===(document.scrollingElement||document.documentElement)?[document.body]:[])].some(n=>n&&getComputedStyle(n).direction==='rtl'))"
const WORDS = "s=>String(s||'').replace(/[\\u00ad\\u200b-\\u200f\\ue000-\\uf8ff]/g,'').replace(/\\s+/g,' ').trim().toLowerCase()"

// The page is mostly one drawing, map or part of another site, which can only be judged by looking at it.
// Gives where it is, in parts of the window. Many maps are put together from square pictures.
export const DRAWING = `(()=>{const W=innerWidth,H=innerHeight;let sum=0,at=null,tiles=0,b=[W,H,0,0];for(const e of document.querySelectorAll('canvas,svg,iframe,embed,object,img')){const r=e.getBoundingClientRect(),x=Math.max(0,r.x),y=Math.max(0,r.y),w=Math.min(W,r.right)-x,h=Math.min(H,r.bottom)-y;if(w<=0||h<=0||(e.checkVisibility&&!e.checkVisibility()))continue
  if(e.tagName==='IMG'){if(Math.abs(r.width-r.height)<2&&r.width>=120&&r.width<=600&&!e.alt&&getComputedStyle(e).position==='absolute'){tiles+=w*h;b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x+w),Math.max(b[3],y+h)]}}else if(w*h>sum){sum=w*h;at=[x,y,w,h]}}
  if(tiles>sum){sum=tiles;at=[b[0],b[1],b[2]-b[0],b[3]-b[1]]}return sum>W*H*.4?[at[0]/W,at[1]/H,at[2]/W,at[3]/H]:null})()`
export const DRAWN = `!!${DRAWING}`
// Is it still loading something, as far as the page says so? In words, by a sign with such a name, or by one that turns without end.
export const BUSY = `(()=>{if(document.readyState!=='complete')return true;for(const e of document.querySelectorAll('[aria-busy=true],[role=progressbar],progress')){const r=e.getBoundingClientRect();if(r.width>0&&r.height>0&&r.bottom>0&&r.y<innerHeight)return true}
  const seen=e=>{const r=e.getBoundingClientRect();return r.width>3&&r.height>3&&r.bottom>0&&r.y<innerHeight&&(!e.checkVisibility||e.checkVisibility({visibilityProperty:true,opacityProperty:true}))};for(const e of [...document.querySelectorAll('[class*=spinner i],[class*=loader i],[class*=loading i],[class*=skeleton i],[class*=shimmer i]')].slice(0,60))if(/(^|[\\s_-])(spinner|loader|loading|skeleton|shimmer)([\\s_-]|$)/i.test(e.getAttribute('class'))&&seen(e)&&(e.textContent||'').trim().length<60)return true
  for(const a of document.getAnimations().slice(0,200)){const e=a.effect&&a.effect.target;if(a.playState==='running'&&e&&a.effect.getTiming().iterations===Infinity&&a.effect.getKeyframes().some(k=>/rotate|turn/.test(k.transform+' '+k.rotate))&&seen(e))return true}return /(^|\\n)\\s*(loading|searching|please wait|one moment)\\b/i.test(String(document.body&&document.body.innerText||'').slice(0,20000))})()`

// Something on the page that carries these words but is no control as far as its code says: plain boxes that work as buttons, rows
// of a list, the label beside a box. how: press needs a sign that it can be pressed, any takes all. Gives the element, or null.
export const WRITTEN = `((q,how)=>{const up=${UP},words=${WORDS},bare=s=>words(s).replace(/[\\s\\u25be\\u25bc\\u25bf\\u203a\\u25b8\\u25b6\\u2304:*\\u2026]+$/,''),want=bare(q);if(!want)return null
  const seen=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&(!e.checkVisibility||e.checkVisibility({visibilityProperty:true}))},hand=e=>getComputedStyle(e).cursor==='pointer'||e.matches('a,button,input,select,textarea,summary,[onclick],[tabindex],[role=button],[role=option],[role=menuitem],[role=tab]')
  const all=[],walk=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)walk(e.shadowRoot);if(!/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|HTML|BODY|HEAD|TITLE|OPTION)$/.test(e.tagName))all.push(e)}};walk(document);if(all.length>30000)return null
  const own=e=>{for(const a of['aria-label','title','alt'])if(bare(e.getAttribute(a))===want)return true;return (e.textContent||'').length<=want.length*3+200&&words(e.textContent).replace(/\\s/g,'').includes(want.replace(/\\s/g,''))&&bare(e.innerText)===want}
  const hits=all.filter(e=>own(e)&&seen(e)),inner=hits.filter(e=>!hits.some(o=>o!==e&&e.contains(o))),press=inner.filter(hand)
  if(press.length===1)return press[0];if(press.length>1)return null;if(inner.length!==1)return null;if(how==='any')return inner[0]
  const tops=n=>{const l=[...n.querySelectorAll('*')].filter(e=>hand(e)&&seen(e));return l.filter(e=>!l.some(o=>o!==e&&o.contains(e)))},within=tops(inner[0]);if(within.length===1)return within[0];if(within.length)return null
  // A label: the one thing beside it that can be used is meant.
  for(let n=inner[0].parentElement,i=0;n&&i<3&&n!==document.body;n=n.parentElement,i++){const l=[...n.querySelectorAll('*')].filter(e=>!inner[0].contains(e)&&hand(e)&&seen(e)),top=l.filter(e=>!l.some(o=>o!==e&&o.contains(e)));if(top.length===1)return top[0];if(top.length)return null}
  return null})`

// Is this button of a row of tools the chosen one? null: it is not on the page any more.
export const CHOSEN = `function(){if(!this.isConnected)return null;const own=e=>e&&(e.checked===true||['aria-pressed','aria-checked','aria-selected'].some(a=>e.getAttribute(a)==='true')||/(^|[\\s_-])(active|selected|checked|pressed|current)([\\s_-]|$)/i.test(e.getAttribute('class')||''));return !!(own(this)||(this.tagName==='LABEL'&&own(this.control)))}`
// Has the page put up a list of things to choose from?
export const OFFERS = `(()=>{for(const e of document.querySelectorAll('[role=listbox] [role=option]')){const r=e.getBoundingClientRect();if(r.width>1&&r.height>1)return true}return false})()`

// Calendars that pages make themselves: a line with a month and a year, and below it the numbers of the days. ask: heads gives the
// months that are shown, day the cell of a day, turn the button to a later (1) or earlier (-1) month.
export const CALENDAR = `((ask,y,m,d)=>{const up=${UP},words=${WORDS},names=[];for(const l of new Set(['en',document.documentElement.lang||'en']))for(const month of['long','short'])try{const f=new Intl.DateTimeFormat(l,{month,timeZone:'UTC'});for(let i=0;i<12;i++)names.push([words(f.format(Date.UTC(2027,i,15))).replace(/\\.$/,''),i+1])}catch{}
  const seen=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&(!e.checkVisibility||e.checkVisibility({visibilityProperty:true}))},all=[],walk=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)walk(e.shadowRoot);all.push(e)}};walk(document);if(all.length>30000)return ask==='heads'?[]:null
  const month=e=>{const c=e.textContent||'';if(c.length>40||!/\\b(19|20)\\d\\d\\b/.test(c)||!seen(e))return null;const t=words(e.innerText),year=/\\b(19|20)\\d\\d\\b/.exec(t);if(!year)return null;const rest=t.replace(year[0],'').replace(/[.,/\\s]+/g,' ').trim(),n=names.find(n=>n[0]===rest);return n?[+year[0],n[1]]:null}
  const leaf=e=>!e.childElementCount&&/^\\s*\\d{1,2}\\s*$/.test(e.textContent||''),days=b=>[...b.querySelectorAll('*')].filter(e=>leaf(e)&&seen(e)),whole=b=>new Set(days(b).map(e=>+e.textContent).filter(n=>n>0&&n<29)).size===28
  let heads=all.map(e=>[e,month(e)]).filter(x=>x[1]);heads=heads.filter(([e])=>!heads.some(([o])=>o!==e&&e.contains(o))).map(([e,[y,m]])=>{let b=up(e);for(let i=0;i<7&&b&&!whole(b);i++)b=up(b);return b&&whole(b)&&b!==document.body&&b!==document.documentElement?{e,y,m,b}:null}).filter(Boolean)
  if(ask==='heads')return heads.map(h=>[h.y,h.m]);if(!heads.length)return null
  const hand='button,a,[role=button],[role=gridcell],[role=option],td,[onclick],[tabindex]'
  if(ask==='day'){const h=heads.find(h=>h.y===y&&h.m===m);if(!h)return null;const n=new Date(y,m,0).getDate(),box=e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}},num=e=>+e.textContent
    // A column that counts up by one from row to row holds the numbers of the weeks. Days go up by as many as there are columns.
    let cells=days(h.b).map(e=>({e,n:num(e),...box(e)}));const cols=[];for(const c of cells){const k=cols.find(k=>Math.abs(k[0].x-c.x)<6);k?k.push(c):cols.push([c])}
    const weeks=new Set(cols.filter(k=>k.length>3&&k.every((c,i)=>!i||Math.abs(c.n-k[i-1].n)<3||Math.abs(c.n-k[i-1].n)>49)).flat()),rest=cells.filter(c=>!weeks.has(c));if(new Set(rest.map(c=>c.n).filter(n=>n>0&&n<29)).size===28)cells=rest
    // Each month is 1 to its last day without a gap. Several months may share one box, in the order of their names, or seven columns each.
    const runs=l=>{const out=[];for(let i=0;i<l.length;i++){if(l[i].n!==1)continue;let k=i;while(l[k+1]&&l[k+1].n===l[k].n+1)k++;if(k-i>=27)out.push(l.slice(i,k+1))}return out},group=heads.filter(o=>o.b===h.b),i=group.indexOf(h)
    let all=runs(cells),run=all.length===group.length?all[i]:null;if(!run&&group.length>1){const left=cols.filter(k=>cells.includes(k[0])).sort((a,b)=>a[0].x-b[0].x),nth=group.map(o=>box(o.e).x).sort((a,b)=>a-b).indexOf(box(h.e).x);if(left.length===group.length*7){const mine=new Set(left.slice(nth*7,nth*7+7).flat()),own=runs(cells.filter(c=>mine.has(c)));if(own.length===1)run=own[0]}}
    if(!run||run.length!==n)return null;const e=run[d-1]&&run[d-1].e;if(!e)return null;const c=e.closest(hand);return c&&h.b.contains(c)&&c!==h.b?c:e}
  // By its name, or else what can be pressed right beside the month.
  const far=y,h=far>0?heads.at(-1):heads[0],r=h.e.getBoundingClientRect(),say=e=>words([e.getAttribute('aria-label'),e.title,e.innerText].filter(Boolean)[0]),like=far>0?/^(go to |move to |show |see )?(the )?next( month)?$|^move forward|^(forward|later|\\u203a|>|\\u2192|\\u25b6|\\u25b8)$/:/^(go to |move to |show |see )?(the )?prev(ious)?( month)?$|^move backward|^(back|earlier|\\u2039|<|\\u2190|\\u25c0|\\u25c2)$/
  for(let b=h.b,i=0;b&&b!==document.body&&i<4;b=up(b),i++){const l=[...b.querySelectorAll('button,a,[role=button],[onclick],[tabindex]')].concat([...b.querySelectorAll('span,div,i,svg')].filter(e=>getComputedStyle(e).cursor==='pointer')).filter(e=>seen(e)&&!/^\\d+$/.test(say(e))),named=l.filter(e=>like.test(say(e)));if(named.length)return named[0]
    const mid=e=>{const q=e.getBoundingClientRect();return{x:q.x+q.width/2,y:q.y+q.height/2,w:q.width}},beside=l.filter(e=>{const q=mid(e);return !e.contains(h.e)&&!h.e.contains(e)&&q.w<80&&q.y>r.y-14&&q.y<r.bottom+14&&(far>0?q.x>r.right:q.x<r.x)}).sort((a,b)=>Math.abs(mid(a).x-r.x)-Math.abs(mid(b).x-r.x));if(beside.length)return beside[0]}
  return null})`

// How a day looks, and all that a calendar changes when a day is taken: its field, its months, the page around it.
export const TAKEN = `function(){const l=[];for(let e=this,i=0;e&&i<3;e=e.parentElement,i++)l.push([...e.attributes].map(a=>a.name+'='+a.value).join());const all=[],walk=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)walk(e.shadowRoot);if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)&&e.type!=='password')all.push(e.value+(e.checked?'!':''))}};walk(document)
  return{own:/(^|[\\s_-])(selected|chosen|active)([\\s_-]|$)/i.test(this.getAttribute('class')||'')||['aria-selected','aria-pressed','aria-checked'].some(a=>this.getAttribute(a)==='true'),looks:JSON.stringify([this.isConnected,this.getClientRects().length,l,all,location.href,String(document.body.innerText)])}}`

// Which area scrolls: the one around a point, or the main one of the page. dx, dy: the way it should go. Gives the element.
// On a page that reads from the right, scrollLeft goes from 0 down to less than nothing. Here it always counts from the left edge.
export const SCROLLER = `((x,y,dx,dy)=>{const up=${UP},deep=${DEEP},page=document.scrollingElement||document.documentElement,rtl=${RTL}
  const goes=(e,ends)=>{const s=getComputedStyle(e),v=dy!==0,o=v?s.overflowY:s.overflowX,room=v?e.scrollHeight-e.clientHeight:e.scrollWidth-e.clientWidth;if(e===page?/hidden|clip/.test(o)||room<2:!/auto|scroll|overlay/.test(o)||room<2)return false;if(ends)return true;const at=v?e.scrollTop:e.scrollLeft+(rtl(e)?room:0);return (v?dy:dx)<0?at>0.5:at<room-1}
  if(x!==null){let first=null;for(let e=deep(x,y);e;e=up(e)){if(e===document.body&&e!==page)continue;if(goes(e))return e;if(!first&&goes(e,true))first=e}return goes(page)?page:first||(goes(page,true)?page:null)}
  if(goes(page)||(goes(page,true)&&(dy?page.scrollHeight-innerHeight>innerHeight*.2:page.scrollWidth-innerWidth>innerWidth*.2)))return page;let best=null,most=0;for(const e of ${EVERY}){if(e.scrollHeight-e.clientHeight<2&&e.scrollWidth-e.clientWidth<2)continue;const r=e.getBoundingClientRect(),w=Math.min(innerWidth,r.right)-Math.max(0,r.x),h=Math.min(innerHeight,r.bottom)-Math.max(0,r.y);if(w>40&&h>40&&w*h>most&&goes(e,true)){best=e;most=w*h}}
  return best||(goes(page,true)?page:null)})`
// Where it stands: how far it is, how far it can go, what one screen of it is, and a free point in its middle.
export const STANDS = `function(){const page=this===(document.scrollingElement||document.documentElement),r=page?{x:0,y:0,right:innerWidth,bottom:innerHeight}:this.getBoundingClientRect(),x=(Math.max(0,r.x)+Math.min(innerWidth,r.right))/2,y=(Math.max(0,r.y)+Math.min(innerHeight,r.bottom))/2;return{top:this.scrollTop,left:this.scrollLeft+(${RTL}(this)?this.scrollWidth-this.clientWidth:0),down:this.scrollHeight-this.clientHeight,across:this.scrollWidth-this.clientWidth,h:this.clientHeight,w:this.clientWidth,x,y,page,name:String(this.getAttribute('aria-label')||'').slice(0,60)}}`
export const PUSH = "function(x,y){this.scrollBy({left:x,top:y,behavior:'instant'});return true}"
// A number in a field that has the focus would change with the wheel. So the focus leaves it first.
export const LETGO = `(()=>{const e=document.activeElement;if(e&&e.tagName==='INPUT'&&e.type==='number')e.blur()})()`

// Looks for words in a scrolling area, moving on by itself for a moment at a time. Long lists often hold only the rows in view, so
// each part has to be looked at. On a page that holds all its text from the start, nothing is written anew on the way: there it only
// goes past everything quickly, one view at a time, in case a part is filled in once it is seen. s: what it did before. Gives where it is, and the words around what it found, in the middle of the view.
export const HUNT = `async function(q,up,ms,s){const norm=${WORDS},esc=t=>t.replace(/[.*+?^$\{}()|[\\]\\\\]/g,'\\\\$&'),want=q.map(norm).filter(Boolean).map(w=>new RegExp('(?<![\\\\p{L}\\\\p{N}])'+esc(w)+'(?![\\\\p{L}\\\\p{N}])','u')),nap=n=>new Promise(r=>setTimeout(r,n)),drawn=()=>new Promise(r=>{requestAnimationFrame(()=>requestAnimationFrame(r));setTimeout(r,70)})
  const has=e=>{const t=norm(e.innerText);return want.some(w=>w.test(t))},all=this.innerText!==undefined?this:document.body,find=()=>{if(!has(all))return null;let e=all;for(;;){const n=[...e.children].find(c=>c.innerText&&has(c));if(!n)return e;e=n}}
  const done=e=>{const page=this===document.scrollingElement;let line=e;while(line.parentElement&&line.parentElement!==this&&norm(line.innerText).length<60&&line.parentElement.getBoundingClientRect().height<90)line=line.parentElement
    const r=line.getBoundingClientRect(),b=page?{y:0,bottom:innerHeight}:this.getBoundingClientRect();if(r.y<b.y+4||r.bottom>b.bottom-4)line.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});return{found:String(line.innerText).replace(/\\s+/g,' ').trim().slice(0,160)}}
  const end=performance.now()+ms;s=s||{start:this.scrollTop,looks:0,round:0,leaps:0};let news=false;const eye=new MutationObserver(()=>news=true);eye.observe(all,{childList:true,characterData:true,subtree:true})
  if(s.still===undefined){const t=norm(all.textContent);s.still=!want.some(w=>w.test(t))&&![...all.querySelectorAll('*')].some(e=>e.shadowRoot)}
  const frame=()=>new Promise(r=>{requestAnimationFrame(r);setTimeout(r,70)});let was=norm(all.innerText).slice(0,4000)
  const settle=async()=>{await drawn();for(let i=0;i<8;i++){const now=norm(all.innerText).slice(0,4000);if(now!==was&&now){was=now;break}await nap(30)}}
  // Rows are often in the order of a number, such as 1 to 2,000. Then it is quicker to work out where the one with that number lies
  // and go there. If it is not there after all, everything is looked through from where the list stood.
  const leap=()=>{const m=q.length===1&&/^(\\D*)(\\d{1,12})(\\D*)$/.exec(norm(q[0]));if(!m)return false;const like=m[1]||m[3]?new RegExp('(?<![\\\\p{L}\\\\p{N}])'+esc(m[1])+'(\\\\d+)'+esc(m[3])+'(?![\\\\p{L}\\\\p{N}])','u'):/^[^\\p{L}\\p{N}]*(\\d+)[^\\p{L}\\p{N}]*$/u,seen=[]
    const w=document.createTreeWalker(all,NodeFilter.SHOW_ELEMENT);for(let n=w.nextNode(),i=0;n&&i<4000;n=w.nextNode(),i++){if(n.childElementCount>3)continue;const t=norm(n.innerText),k=t.length<200&&like.exec(t);if(k)seen.push([+k[1],n.getBoundingClientRect().y])}
    const a=seen[0],b=seen.at(-1);if(!a||a[0]===b[0]||Math.abs(b[1]-a[1])<8)return false;const y=(b[1]-a[1])/(b[0]-a[0]),top=this===document.scrollingElement?0:this.getBoundingClientRect().y;this.scrollTo({top:this.scrollTop+a[1]-top+(+m[2]-a[0])*y-this.clientHeight/2,behavior:'instant'});return true}
  try{for(let first=true;;first=false){const e=first||!s.still||news?find():null;news=false;if(e){await nap(0);const r=done(e);await drawn();return{...s,...r}}
    if(performance.now()>end)return s
    if(s.leaps<4){if(leap()){s.leaps++;s.looks++;await settle();if(!find()&&s.leaps===4){this.scrollTo({top:s.start,behavior:'instant'});await settle()}continue}if(s.leaps){this.scrollTo({top:s.start,behavior:'instant'});await settle()}s.leaps=4}
    const most=this.scrollHeight-this.clientHeight,at=this.scrollTop,last=up?at<=0.5:at>=most-1
    if(last||(s.round&&(up?at<=s.start:at>=s.start))){
      if(!s.round&&!up){s.wait=(s.wait||0)+1;if(s.wait<=12){await nap(100);if(this.scrollHeight-this.clientHeight>most+1)s.wait=0;continue}}        // some lists fetch more once their end is reached
      if(!s.round&&(up?s.start<most-1:s.start>0.5)){s.round=1;this.scrollTo({top:up?most:0,behavior:'instant'});await drawn();continue}
      const l=[...all.innerText.split('\\n')].map(t=>t.trim()).filter(Boolean);return{...s,over:true,lines:l.slice(-3).join(' / ').slice(0,160)}}
    this.scrollBy({top:(up?-1:1)*Math.max(40,this.clientHeight*.85),behavior:'instant'});s.looks++
    // Something was written after all. It may be a list that holds only the rows in view, so a little of the way is gone once more, slowly.
    if(s.still&&s.looks>3){await frame();if(!news)continue;s.still=false;this.scrollBy({top:(up?6:-6)*this.clientHeight,behavior:'instant'})}await settle();if(news)s.still=false}}finally{eye.disconnect()}}`
// A long list that shows only a part of itself, for the hint that there is more in it.
export const LONG = `(()=>{let best=null,most=0;for(const e of ${EVERY}){if(e.scrollHeight<e.clientHeight*2.5||e.clientHeight<100||!/auto|scroll|overlay/.test(getComputedStyle(e).overflowY))continue;const r=e.getBoundingClientRect(),a=r.width*r.height;if(a>most){most=a;best=e}}return best&&most>=innerWidth*innerHeight*.12?best:null})()`
export const MORE = `(e=>e&&{name:String(e.getAttribute('aria-label')||'').slice(0,60)})(${LONG})`

// Do both ends of a drag lie on the same control? Then letting go there presses it. Gives that control.
export const BOTH = control => `((x,y,x2,y2)=>{const up=${UP},deep=${DEEP},holds=(a,b)=>{for(let n=b;n;n=up(n))if(n===a)return true;return false},b=deep(x2,y2);let a=deep(x,y);while(a&&!holds(a,b))a=up(a);if(!a||a===document.body||a===document.documentElement)return null;let c=a;while(c&&!(c.matches&&c.matches(${JSON.stringify(control)})))c=up(c);return c||(getComputedStyle(a).cursor==='pointer'?a:null)})`

// Puts a value into a control of the browser itself, such as a slider or a date, the way the page notices it.
export const PUT = `function(v){const p=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(this),'value');if(this.focus)this.focus();p.set.call(this,v);this.dispatchEvent(new Event('input',{bubbles:true}));this.dispatchEvent(new Event('change',{bubbles:true}));return this.value}`
export const PICK = `function(w){if(this.tagName!=='SELECT')return null;const n=s=>String(s).replace(/\\s+/g,' ').trim().toLowerCase(),l=[...this.options],q=n(w),one=f=>{const m=l.filter(f);return m.length===1?m[0]:null},o=l.find(o=>n(o.text)===q)||l.find(o=>n(o.value)===q)||(q.length>1&&(one(o=>n(o.text).startsWith(q))||one(o=>n(o.text).includes(q))));if(!o)return'';if(o.disabled)return'\\u0000';const p=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value');if(this.multiple)o.selected=true;else p.set.call(this,o.value);if(!this.multiple&&this.selectedOptions[0]!==o)this.selectedIndex=o.index;this.dispatchEvent(new Event('input',{bubbles:true}));this.dispatchEvent(new Event('change',{bubbles:true}));return o.text}`
